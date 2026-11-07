// Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026).
// Portado também do gateway do projeto anterior do autor (2026).
//
// Gateway entre a API de aplicação e o Fabric. Regras desta versão:
//   - escuta apenas em 127.0.0.1 e exige token de serviço (timingSafeEqual); não há CORS, porque o
//     navegador nunca fala com o gateway;
//   - uma única identidade Fabric (Org1MSP) assina as transações; quem assina o CONTEÚDO são os DIDs;
//   - valida forma, canonicalização e assinatura contra o DID do ledger antes de submeter;
//   - erros do chaincode são mapeados pelo código `CC_*`, nunca por trecho de mensagem;
//   - sem rotas legadas: as rotas /asset, /assets e /transferAsset do Loffi foram removidas (o chaincode
//     `basic` usa new Date(), não determinístico).
//
//   - fala SOMENTE HTTPS (RNF03), com certificado de uma CA local do projeto (./custody.sh up a gera); a API valida
//     o certificado com essa CA. Sem mTLS: a autenticação do cliente é o token de serviço.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const express = require('express');
const { lerConfig, validarConfig } = require('./config');
const { conectarFabric } = require('./fabric');
const { ErroGateway, requisicaoInvalida, traduzirErro } = require('./erros');
const v = require('./validacao');

const LIMITE_CORPO = '64kb';

function digest(texto) {
  return crypto.createHash('sha256').update(texto, 'utf8').digest();
}

/** Compara os digests (tamanho fixo), então nem o comprimento do token vaza por tempo. */
function tokenConfere(informado, esperado) {
  return esperado.length > 0 && crypto.timingSafeEqual(digest(informado), digest(esperado));
}

function criarAutenticacaoDeServico(serviceToken) {
  return (req, res, next) => {
    const cabecalho = req.get('authorization') || '';
    const informado = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7) : '';
    if (!tokenConfere(informado, serviceToken)) {
      return res.status(401).json({ codigo: 'GW_NAO_AUTENTICADO', mensagem: 'Credencial de serviço inválida.' });
    }
    return next();
  };
}

function exigirJson(req, res, next) {
  if (req.method === 'POST' && !req.is('application/json')) {
    return res.status(415).json({ codigo: 'GW_CONTENT_TYPE', mensagem: 'Content-Type deve ser application/json.' });
  }
  return next();
}

function criarApp({ ledger, serviceToken, mspId = 'Org1MSP', registrarErro = console.error }) {
  const app = express();
  app.disable('x-powered-by');

  const resolverDid = async (did) => JSON.parse(await ledger.avaliar('ResolverDid', did));
  const rota = (manipulador) => async (req, res) => {
    try {
      await manipulador(req, res);
    } catch (erro) {
      const { status, corpo } = traduzirErro(erro);
      if (!(erro instanceof ErroGateway) && status >= 500) {
        registrarErro(`gateway: falha no ledger (${req.method} ${req.route?.path}): ${String(erro?.message).slice(0, 300)}`);
      }
      res.status(status).json(corpo);
    }
  };
  const parametro = (valor, padrao, nome) => {
    if (typeof valor !== 'string' || !padrao.test(valor)) throw requisicaoInvalida(`Parâmetro inválido: ${nome}.`);
    return valor;
  };
  const corpoComTextos = (corpo, campos) => {
    for (const campo of campos) v.exigir(v.ehTexto(corpo?.[campo]), `Campo obrigatório inválido: ${campo}.`);
  };

  app.get('/saude', (_req, res) => {
    res.json({ status: ledger.conectado ? 'conectado' : 'desconectado', mspId });
  });

  // Autenticar antes de interpretar o corpo: requisição sem credencial não gasta parsing.
  app.use(criarAutenticacaoDeServico(serviceToken));
  app.use(express.json({ limit: LIMITE_CORPO }));
  app.use(exigirJson);

  // ---- identidade
  app.post('/v2/bootstrap/admin', rota(async (req, res) => {
    corpoComTextos(req.body, ['did', 'verificationMethodId', 'publicKeyMultibase']);
    const { did, verificationMethodId, publicKeyMultibase } = req.body;
    const documento = await ledger.submeter('BootstrapAdminDid', did, verificationMethodId, publicKeyMultibase);
    res.status(201).json(JSON.parse(documento));
  }));

  app.get('/v2/governanca/identidades', rota(async (_req, res) => {
    res.json(JSON.parse(await ledger.avaliar('ConsultarGovernancaIdentidadesV1')));
  }));

  app.get('/v2/dids/:did', rota(async (req, res) => {
    res.json(await resolverDid(parametro(req.params.did, v.PADRAO_DID, 'did')));
  }));

  app.post('/v2/dids/pending', rota(async (req, res) => {
    const { command, signature } = req.body;
    v.validarComandoDid(command, 'CustodyChainDidRegistration');
    v.verificarProva(command, signature, command.publicKeyMultibase);
    const documento = await ledger.submeter('RegistrarDidV2Pendente', JSON.stringify(command), signature);
    res.status(201).json(JSON.parse(documento));
  }));

  app.post('/v2/dids/:did/activate', rota(async (req, res) => {
    const { command, keyId, signature } = req.body;
    v.validarComandoDid(command, 'CustodyChainDidActivation');
    v.exigir(command.subjectDid === parametro(req.params.did, v.PADRAO_DID, 'did') && v.ehTexto(keyId),
      'Prova de ativação DID inválida.');
    const administrador = await resolverDid(command.actorDid);
    const metodo = v.localizarChave(administrador, keyId, 'capabilityInvocation',
      'A chave não possui capacidade para ativar identidades.');
    v.verificarProva(command, signature, metodo.publicKeyMultibase);
    const documento = await ledger.submeter('AtivarDidV2', JSON.stringify(command), keyId, signature);
    res.json(JSON.parse(documento));
  }));

  app.post('/v2/dids/:did/rotate-key', rota(async (req, res) => {
    const { command, currentKeyProof, newKeyProof } = req.body;
    v.validarComandoDid(command, 'CustodyChainDidKeyRotation');
    v.exigir(command.subjectDid === parametro(req.params.did, v.PADRAO_DID, 'did')
      && command.algorithm === 'Ed25519' && command.canonicalization === 'custodychain-json-c14n-v1'
      && currentKeyProof?.keyId === command.currentKeyId
      && newKeyProof?.keyId === command.newVerificationMethod?.id,
    'Provas de rotação DID inválidas.');
    const documento = await resolverDid(command.subjectDid);
    const metodoAtual = documento.verificationMethod?.find((metodo) => metodo.id === command.currentKeyId);
    v.exigir(metodoAtual, 'A chave atual não existe no documento DID.');
    v.verificarProva(command, currentKeyProof.signature, metodoAtual.publicKeyMultibase);
    v.verificarProva(command, newKeyProof.signature, command.newVerificationMethod.publicKeyMultibase);
    const resultado = await ledger.submeter('RotacionarChaveDidV2', JSON.stringify(command),
      currentKeyProof.signature, newKeyProof.signature);
    res.json(JSON.parse(resultado));
  }));

  app.post('/v2/dids/:did/recover-key', rota(async (req, res) => {
    const { command, adminKeyId, adminSignature, candidateSignature } = req.body;
    v.validarComandoDid(command, 'CustodyChainDidKeyRecovery');
    v.exigir(command.subjectDid === parametro(req.params.did, v.PADRAO_DID, 'did') && v.ehTexto(adminKeyId),
      'Provas de recuperação DID inválidas.');
    const administrador = await resolverDid(command.actorDid);
    const chaveAdmin = v.localizarChave(administrador, adminKeyId, 'capabilityInvocation',
      'A chave administrativa não possui capacidade para recuperar identidade.');
    v.verificarProva(command, adminSignature, chaveAdmin.publicKeyMultibase);
    v.verificarProva(command.recoveryRequest, candidateSignature,
      command.recoveryRequest?.newVerificationMethod?.publicKeyMultibase);
    const resultado = await ledger.submeter('RecuperarChaveDidV2', JSON.stringify(command),
      adminKeyId, adminSignature, candidateSignature);
    res.json(JSON.parse(resultado));
  }));

  app.post('/v2/dids/:did/revocations', rota(async (req, res) => {
    const { command, keyId, signature } = req.body;
    v.validarComandoDid(command, 'CustodyChainDidRevocation');
    v.exigir(command.subjectDid === parametro(req.params.did, v.PADRAO_DID, 'did') && v.ehTexto(keyId),
      'Prova de revogação DID inválida.');
    const administrador = await resolverDid(command.actorDid);
    const metodo = v.localizarChave(administrador, keyId, 'capabilityInvocation',
      'A chave não possui capacidade para revogar identidades.');
    v.verificarProva(command, signature, metodo.publicKeyMultibase);
    const resultado = await ledger.submeter('RevogarDidV2Assinado', JSON.stringify(command), keyId, signature);
    res.json(JSON.parse(resultado));
  }));

  // ---- credencial de permissão
  app.post('/v2/credenciais/permissao', rota(async (req, res) => {
    const { credential } = req.body;
    v.validarVcPermissao(credential);
    const emissor = await resolverDid(credential.issuer);
    const metodo = v.localizarChave(emissor, credential.proof.verificationMethod, 'assertionMethod',
      'A chave do emissor não possui capacidade assertionMethod para emitir VC.');
    v.verificarProvaVc(credential, metodo.publicKeyMultibase);
    const credencialId = await ledger.submeter('EmitirCredencialPermissaoV2', JSON.stringify(credential));
    res.status(201).json({ credencialId });
  }));

  app.post('/v2/credenciais/:credencialId/revogar', rota(async (req, res) => {
    const { command, keyId, signature } = req.body;
    v.validarComandoDid(command, 'CustodyChainCredentialRevocation');
    v.exigir(command.credentialId === parametro(req.params.credencialId, v.PADRAO_IDENTIFICADOR, 'credencialId')
      && v.ehTexto(keyId), 'Prova de revogação de VC inválida.');
    const emissor = await resolverDid(command.issuerDid);
    const metodo = v.localizarChave(emissor, keyId, 'assertionMethod',
      'A chave do emissor não possui capacidade assertionMethod para revogar VC.');
    v.verificarProva(command, signature, metodo.publicKeyMultibase);
    const resultado = await ledger.submeter('RevogarCredencialV2', JSON.stringify(command), keyId, signature);
    res.json(JSON.parse(resultado));
  }));

  app.get('/v2/credenciais/:credencialId/verificar', rota(async (req, res) => {
    const id = parametro(req.params.credencialId, v.PADRAO_IDENTIFICADOR, 'credencialId');
    res.json(JSON.parse(await ledger.avaliar('VerificarCredencial', id)));
  }));

  app.get('/v2/credenciais/:credencialId', rota(async (req, res) => {
    const id = parametro(req.params.credencialId, v.PADRAO_IDENTIFICADOR, 'credencialId');
    res.json(JSON.parse(await ledger.avaliar('ObterCredencial', id)));
  }));

  // ---- operações assinadas e histórico
  app.post('/v2/operacoes', rota(async (req, res) => {
    const { operation } = req.body;
    v.validarOperacaoAssinada(operation);
    const signatario = await resolverDid(operation.signerDid);
    const metodo = signatario.verificationMethod?.find((item) => item.id === operation.keyId);
    v.exigir(metodo, 'A chave do signatário não existe no documento DID.');
    const { signature, ...semAssinatura } = operation;
    v.verificarProva(semAssinatura, signature, metodo.publicKeyMultibase);
    // C1: o recibo (txId e bloco) acompanha o operationId; a API trata os campos novos como opcionais.
    const { resultado: operationId, txId, bloco } = await ledger.submeterComRecibo('RegistrarOperacaoAssinadaV1', JSON.stringify(operation));
    res.status(201).json({ operationId, txId, bloco });
  }));

  app.get('/v2/operacoes/:operationId', rota(async (req, res) => {
    const id = parametro(req.params.operationId, v.PADRAO_IDENTIFICADOR, 'operationId');
    res.json(JSON.parse(await ledger.avaliar('ObterOperacaoAssinadaV1', id)));
  }));

  // ---- ativos (vestígios) no ledger
  app.get('/v2/ativos/:assetRef', rota(async (req, res) => {
    const assetRef = parametro(req.params.assetRef, v.PADRAO_ASSET_REF, 'assetRef');
    res.json(JSON.parse(await ledger.avaliar('LerAtivo', assetRef)));
  }));

  // Identificador numérico = histórico legado (HIST); uuid = índice AOP do ativo da Fatia 3.
  app.get('/v2/ativos/:assetRef/historico', rota(async (req, res) => {
    const { assetRef } = req.params;
    if (typeof assetRef === 'string' && v.PADRAO_ASSET_REF.test(assetRef)) {
      res.json(JSON.parse(await ledger.avaliar('HistoricoDoAtivo', assetRef)));
      return;
    }
    const id = parametro(assetRef, v.PADRAO_ID_NUMERICO, 'assetRef');
    res.json(JSON.parse(await ledger.avaliar('HistoricoRegistro', id)));
  }));

  app.use((_req, res) => {
    res.status(404).json({ codigo: 'GW_ROTA_INEXISTENTE', mensagem: 'Rota inexistente.' });
  });
  // eslint-disable-next-line no-unused-vars -- Express identifica o tratador de erros pela aridade 4.
  app.use((erro, _req, res, _next) => {
    const malformado = erro?.type === 'entity.parse.failed' || erro?.type === 'entity.too.large';
    res.status(malformado ? 400 : 500).json({
      codigo: malformado ? 'GW_REQUISICAO_INVALIDA' : 'GW_ERRO_INTERNO',
      mensagem: malformado ? 'Corpo da requisição inválido.' : 'Erro interno do gateway.',
    });
  });

  return app;
}

/** Servidor HTTPS para o `app`; chave e certificado vêm de arquivos (a chave nunca é registrada em log). */
function criarServidorHttps(app, { certificado, chave }) {
  return https.createServer({ cert: fs.readFileSync(certificado), key: fs.readFileSync(chave), minVersion: 'TLSv1.2' }, app);
}

async function iniciar() {
  const config = lerConfig();
  validarConfig(config);
  const ledger = await conectarFabric(config);
  const app = criarApp({ ledger, serviceToken: config.serviceToken, mspId: config.mspId });
  const servidor = criarServidorHttps(app, { certificado: config.tlsServidorCertPath, chave: config.tlsServidorKeyPath });
  servidor.listen(config.port, config.host, () => {
    console.log(`Gateway CustodyChain em https://${config.host}:${config.port} (canal=${config.channelName}, chaincode=${config.chaincodeName})`);
  });
  const encerrar = () => {
    servidor.close();
    ledger.fechar();
    process.exit(0);
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}

if (require.main === module) {
  iniciar().catch((erro) => {
    console.error('Falha ao iniciar o gateway:', erro.message);
    process.exit(1);
  });
}

module.exports = { criarApp, criarServidorHttps, tokenConfere };
