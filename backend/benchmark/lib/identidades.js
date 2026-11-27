// Autoria: Lucas Barros Mota (2026)
// Identidades SINTÉTICAS e descartáveis do benchmark (existem só no canal de benchmark) e a montagem de operações
// assinadas com os builders de PRODUÇÃO (api/src/domain/envelopeAssinado.js e comandosDid.js), para que a carga meça o
// mesmo contrato que a API usa. As chaves são Ed25519 recém-geradas, guardadas em gerado/identidades.json (0600,
// git-ignorado, em base64 de PKCS8, sem PEM) e pertencem ao canal em que foram criadas.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { multikeyDeChavePublica, assinarCanonico } = require('../../shared/ed25519.cjs');
const { montarEnvelopeDeOperacao } = require('../../api/src/domain/envelopeAssinado');
const {
  montarComandoDeRegistro, montarComandoDeAtivacao, montarCredencialDePermissao,
} = require('../../api/src/domain/comandosDid');

const NOME_DO_ARQUIVO = 'identidades.json';
const PERMISSAO_SOMENTE_DONO = 0o600;

const PAPEIS = Object.freeze({
  // O chaincode exige o sufixo "#auth-1" na chave do administrador e "#key-1" nas demais (ver wallet/src/servico.js).
  admin: { metodoDid: 'did:legal:admin', perfil: 'ADMIN', sufixoDaChave: 'auth-1' },
  coletor: { metodoDid: 'did:legal:delegate', perfil: 'COLETOR', sufixoDaChave: 'key-1' },
  central: { metodoDid: 'did:legal:custodian', perfil: 'CUSTODIA', sufixoDaChave: 'key-1' },
});

function gerarIdentidade(papel, sufixo = crypto.randomBytes(4).toString('hex')) {
  const { metodoDid } = PAPEIS[papel];
  const did = `${metodoDid}:bench-${papel}-${sufixo}`;
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    papel, did, keyId: `${did}#${PAPEIS[papel].sufixoDaChave}`, perfil: PAPEIS[papel].perfil,
    publicKeyMultibase: multikeyDeChavePublica(publicKey),
    privateKey,
  };
}

/** Conjunto novo (admin, coletor e central) com o mesmo sufixo, para ser reconhecível no ledger. */
function gerarIdentidadesDoBenchmark() {
  const sufixo = crypto.randomBytes(4).toString('hex');
  return { admin: gerarIdentidade('admin', sufixo), coletor: gerarIdentidade('coletor', sufixo), central: gerarIdentidade('central', sufixo) };
}

// ---------------------------------------------------------------------------------------------- comandos e VC

const assinar = (identidade, valor) => assinarCanonico(valor, identidade.privateKey);

/** [comandoJson, assinatura] de RegistrarDidV2Pendente: prova de posse assinada pela chave do próprio titular. */
function argumentosDeRegistro(titular, relogio) {
  const comando = montarComandoDeRegistro({
    did: titular.did, metodoDid: PAPEIS[titular.papel].metodoDid, keyId: titular.keyId, publicKeyMultibase: titular.publicKeyMultibase,
  }, relogio);
  return [JSON.stringify(comando), assinar(titular, comando)];
}

/** [comandoJson, keyId, assinatura] de AtivarDidV2, assinada pelo administrador. */
function argumentosDeAtivacao(admin, titular, relogio) {
  const comando = montarComandoDeAtivacao({ actorDid: admin.did, subjectDid: titular.did, expectedDocumentVersion: 1 }, relogio);
  return [JSON.stringify(comando), admin.keyId, assinar(admin, comando)];
}

/**
 * VC de permissão do titular, assinada pelo administrador (mesma forma de `proof` da wallet: servico.assinarCredencial).
 * `cargo` é opcional: quando informado, entra no credentialSubject (o chaincode novo o aceita; o antigo o ignora).
 */
function emitirCredencialDePermissao({ admin, titular, cargo }, relogio = {}) {
  const { credencial } = montarCredencialDePermissao({ emissorDid: admin.did, titularDid: titular.did, perfilCodigo: titular.perfil }, relogio);
  if (cargo !== undefined && credencial.credentialSubject.cargo === undefined) credencial.credentialSubject.cargo = cargo;
  const agora = relogio.agora ?? (() => new Date());
  return {
    ...credencial,
    proof: {
      type: 'CustodyChainEd25519Signature2026',
      created: agora().toISOString(),
      proofPurpose: 'assertionMethod',
      verificationMethod: admin.keyId,
      canonicalization: 'custodychain-json-c14n-v1',
      proofValue: assinar(admin, credencial),
    },
  };
}

/** Operação completa (envelope + assinatura) pronta para RegistrarOperacaoAssinadaV1; UUID, nonce e janela novos a cada chamada. */
function assinarOperacao(identidade, operation, payload, relogio = {}) {
  const envelope = montarEnvelopeDeOperacao({ operation, payload, signerDid: identidade.did, keyId: identidade.keyId, ...relogio });
  return { ...envelope, signature: assinar(identidade, envelope) };
}

// ---------------------------------------------------------------------------------------------- persistência

const caminhoDoArquivo = (pastaGerada) => path.join(pastaGerada, NOME_DO_ARQUIVO);

function serializarIdentidade({ privateKey, ...resto }) {
  return { ...resto, privateKeyPkcs8Base64: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
}

function desserializarIdentidade({ privateKeyPkcs8Base64, ...resto }) {
  return { ...resto, privateKey: crypto.createPrivateKey({ key: Buffer.from(privateKeyPkcs8Base64, 'base64'), format: 'der', type: 'pkcs8' }) };
}

/** Grava com modo 0600; o conteúdo pertence ao `canal` e só pode ser lido para ele. */
function salvarIdentidades(pastaGerada, { canal, identidades, ativoDeLeitura = null, preparadoEm = null }) {
  fs.mkdirSync(pastaGerada, { recursive: true });
  const conteudo = {
    canal, preparadoEm, ativoDeLeitura,
    identidades: Object.fromEntries(Object.entries(identidades).map(([papel, identidade]) => [papel, serializarIdentidade(identidade)])),
  };
  const destino = caminhoDoArquivo(pastaGerada);
  fs.writeFileSync(destino, JSON.stringify(conteudo, null, 2), { mode: PERMISSAO_SOMENTE_DONO });
  fs.chmodSync(destino, PERMISSAO_SOMENTE_DONO);
  return destino;
}

/** Devolve null se não existe; lança se pertence a OUTRO canal (identidade de um canal nunca vale em outro). */
function carregarIdentidades(pastaGerada, canalEsperado) {
  const destino = caminhoDoArquivo(pastaGerada);
  if (!fs.existsSync(destino)) return null;
  const conteudo = JSON.parse(fs.readFileSync(destino, 'utf8'));
  if (conteudo.canal !== canalEsperado) {
    throw new Error(`${NOME_DO_ARQUIVO} pertence ao canal "${conteudo.canal}", não a "${canalEsperado}". Apague gerado/ ou use o canal correto.`);
  }
  return {
    ...conteudo,
    identidades: Object.fromEntries(Object.entries(conteudo.identidades).map(([papel, identidade]) => [papel, desserializarIdentidade(identidade)])),
  };
}

module.exports = {
  PAPEIS, gerarIdentidadesDoBenchmark, argumentosDeRegistro, argumentosDeAtivacao, emitirCredencialDePermissao, assinarOperacao,
  salvarIdentidades, carregarIdentidades,
};
