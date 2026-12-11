// Autoria: Lucas Barros Mota (2026)
// Wallet, gateway/ledger e banco FALSOS (em memória) + servidor real da API sobre eles, com relógio falso.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { criarApp } = require('../src/http/app');
const { criarCasosDeUsoDeSessao } = require('../src/application/sessao');
const { criarCasosDeUsoDeUsuarios } = require('../src/application/usuarios');
const { criarCasosDeUsoDeTrocaDeSenha } = require('../src/application/trocaDeSenha');
const { criarCasosDeUsoDeOperacoes } = require('../src/application/operacoes');
const { criarCasosDeUsoDeVestigios } = require('../src/application/vestigios');
const { criarCasosDeUsoDeCustodia } = require('../src/application/custodia');
const { criarCasosDeUsoDeAnexos } = require('../src/application/anexos');
const { criarCasosDeUsoDoArquivo } = require('../src/application/arquivo');
const { criarCasosDoVerificador } = require('../src/application/verificador');
const { criarCasosDeVinculos } = require('../src/application/vinculos');
const { criarCasosDeProcessos } = require('../src/application/processos');
const { criarCasosDoPainel } = require('../src/application/painel');
const { criarCasosDeMovimentacoes } = require('../src/application/movimentacoes');
const { criarCasosDeMeusVinculos } = require('../src/application/meusVinculos');
const { criarArmazemDeAnexos } = require('../src/infra/armazemDeAnexos');
const { criarProjetores, criarProjetoresDeFalha } = require('../src/application/projetores');
const { criarProcessadorDaOutbox, criarWorkerDaOutbox } = require('../src/application/outbox');
const { SessoesEmMemoria } = require('../src/infra/sessoesEmMemoria');
const { LimitadorDeFalhas } = require('../src/domain/limitadorDeFalhas');
const { LimitadorPorIp, AgregadorDeFalhasDeLogin } = require('../src/domain/limitadoresDeLogin');
const { gerarHashDeSenha, conferirSenha, criarConferidorFalso } = require('../src/infra/hashSenha');
const { ErroDeServico } = require('../src/infra/clienteDeServico');
const { criarBancoEmMemoria } = require('./bancoEmMemoria');
const { criarGatewayFalso } = require('./gatewayFalso');

const SCRYPT_RAPIDO = Object.freeze({ n: 4096, r: 8, p: 1 });
const SENHA_ADMIN = 'senha-do-admin-123';
const INSTANTE_INICIAL = Date.parse('2027-01-15T08:00:00.000Z');

const erroDaWallet = (status, codigo) => new ErroDeServico('wallet', status, codigo, `wallet: ${codigo}`);
const chaveDeTeste = (texto) => `z6Mk${crypto.createHash('sha256').update(texto).digest('hex').slice(0, 40)}`;
const proximoIdDeChave = (keyId) => keyId.replace(/-(\d+)$/, (_, n) => `-${Number(n) + 1}`);

/**
 * Wallet falsa: DID -> { senha, keyId, publicKeyMultibase } e handles abertos. `falharNaProxima(metodo, erro)`
 * injeta UMA falha na próxima chamada ao método (para testar cada etapa parcial).
 */
function criarCarteiraFalsa() {
  const identidades = new Map();
  const candidatas = new Map();
  const handles = new Map();
  const falhasAgendadas = new Map();
  const chamadas = { abrirSessao: 0, encerrarSessao: [], confirmarRotacao: [], prepararRotacao: 0 };

  const comFalha = (metodo, funcao) => async (...argumentos) => {
    const falha = falhasAgendadas.get(metodo);
    if (falha) {
      falhasAgendadas.delete(metodo);
      throw falha;
    }
    return funcao(...argumentos);
  };
  const didDoHandle = (handle) => {
    if (!handles.has(handle)) throw erroDaWallet(401, 'WALLET_SESSAO_INVALIDA');
    return handles.get(handle);
  };

  const carteira = {
    identidades, candidatas, handles, chamadas,
    falharNaProxima: (metodo, erro = erroDaWallet(0, 'INDISPONIVEL')) => { falhasAgendadas.set(metodo, erro); },
    cadastrar: ({ did, senha, keyId = `${did}#auth-1`, publicKeyMultibase = 'z6MkpublicaDeTeste' }) => {
      identidades.set(did, { senha, keyId, publicKeyMultibase });
    },
    abrirSessao: async ({ did, senha }) => {
      chamadas.abrirSessao += 1;
      if (carteira.forcarIndisponibilidade) throw new ErroDeServico('wallet', 0, 'INDISPONIVEL', 'sem resposta');
      if (carteira.forcarTokenRecusado) throw new ErroDeServico('wallet', 401, 'WALLET_NAO_AUTENTICADA', 'token');
      const identidade = identidades.get(did);
      if (!identidade || identidade.senha !== senha) throw new ErroDeServico('wallet', 401, 'WALLET_CREDENCIAIS_INVALIDAS', 'inválido');
      const handle = crypto.randomBytes(32).toString('base64url');
      handles.set(handle, did);
      return { handle, keyId: identidade.keyId, publicKeyMultibase: carteira.chaveDevolvida ?? identidade.publicKeyMultibase };
    },
    encerrarSessao: async (handle) => { chamadas.encerrarSessao.push(handle); handles.delete(handle); },
    assinarOperacao: async (handle, envelope = {}) => {
      didDoHandle(handle);
      return { ...envelope, signature: `assinatura-falsa-${envelope?.operationId}` };
    },
    criarIdentidade: comFalha('criarIdentidade', async ({ did, senha, tipoChave }) => {
      if (identidades.has(did)) throw erroDaWallet(409, 'WALLET_IDENTIDADE_JA_EXISTE');
      const keyId = `${did}#${tipoChave === 'admin' ? 'auth' : 'key'}-1`;
      const publicKeyMultibase = chaveDeTeste(keyId + senha);
      identidades.set(did, { senha, keyId, publicKeyMultibase });
      return { did, keyId, algorithm: 'Ed25519', publicKeyMultibase };
    }),
    consultarIdentidade: comFalha('consultarIdentidade', async (did) => {
      const identidade = identidades.get(did);
      if (!identidade) throw erroDaWallet(404, 'WALLET_IDENTIDADE_NAO_ENCONTRADA');
      return { did, keyId: identidade.keyId, algorithm: 'Ed25519', publicKeyMultibase: identidade.publicKeyMultibase };
    }),
    assinarRegistroDeDid: comFalha('assinarRegistroDeDid', async ({ did, senha, comando }) => {
      const identidade = identidades.get(did);
      if (!identidade || identidade.senha !== senha) throw erroDaWallet(401, 'WALLET_CREDENCIAIS_INVALIDAS');
      return { did, keyId: identidade.keyId, algorithm: 'Ed25519', signature: `prova-de-posse-${comando.commandId}` };
    }),
    assinarComando: comFalha('assinarComando', async (handle, comando) => {
      const did = didDoHandle(handle);
      return { did, keyId: identidades.get(did).keyId, algorithm: 'Ed25519', signature: `assinatura-${comando.commandId}` };
    }),
    assinarCredencial: comFalha('assinarCredencial', async (handle, credencial) => {
      const did = didDoHandle(handle);
      return {
        ...credencial,
        proof: { type: 'CustodyChainEd25519Signature2026', verificationMethod: identidades.get(did).keyId, proofValue: `vc-${credencial.id}` },
      };
    }),
    prepararRotacao: comFalha('prepararRotacao', async (handle, { senha }) => {
      chamadas.prepararRotacao += 1;
      const did = didDoHandle(handle);
      const keyId = proximoIdDeChave(identidades.get(did).keyId);
      const candidata = { senha, keyId, publicKeyMultibase: chaveDeTeste(keyId + senha) };
      candidatas.set(did, candidata);
      return { did, keyId, algorithm: 'Ed25519', publicKeyMultibase: candidata.publicKeyMultibase };
    }),
    assinarRotacao: comFalha('assinarRotacao', async (handle, comando) => {
      const did = didDoHandle(handle);
      if (!candidatas.has(did)) throw erroDaWallet(409, 'WALLET_ROTACAO_NAO_PREPARADA');
      return {
        currentKeyProof: { keyId: identidades.get(did).keyId, signature: `atual-${comando.commandId}` },
        newKeyProof: { keyId: candidatas.get(did).keyId, signature: `nova-${comando.commandId}` },
      };
    }),
    /** Reset administrativo: candidata do TITULAR sob a senha provisória (a chave e a senha atuais seguem valendo). */
    prepararRecuperacao: comFalha('prepararRecuperacao', async ({ did, senha }) => {
      chamadas.prepararRecuperacao = (chamadas.prepararRecuperacao ?? 0) + 1;
      const identidade = identidades.get(did);
      if (!identidade) throw erroDaWallet(404, 'WALLET_IDENTIDADE_NAO_ENCONTRADA');
      const keyId = proximoIdDeChave(identidade.keyId);
      const candidata = { senha, keyId, publicKeyMultibase: chaveDeTeste(keyId + senha) };
      candidatas.set(did, candidata);
      return { did, keyId, algorithm: 'Ed25519', publicKeyMultibase: candidata.publicKeyMultibase };
    }),
    assinarRecuperacao: comFalha('assinarRecuperacao', async (handle, comando) => {
      const admin = didDoHandle(handle);
      if (!candidatas.has(comando.recoveryRequest?.subjectDid)) throw erroDaWallet(409, 'WALLET_ROTACAO_NAO_PREPARADA');
      return { adminKeyId: identidades.get(admin).keyId, adminSignature: `admin-${comando.commandId}`, candidateSignature: `candidata-${comando.commandId}` };
    }),
    /** Idempotente como a real: a candidata vira a chave ativa e a senha nova passa a valer. */
    confirmarRotacao: comFalha('confirmarRotacao', async ({ did, keyId, publicKeyMultibase }) => {
      chamadas.confirmarRotacao.push({ did, keyId, publicKeyMultibase });
      const candidata = candidatas.get(did);
      if (candidata?.keyId === keyId) {
        if (candidata.publicKeyMultibase !== publicKeyMultibase) throw erroDaWallet(409, 'WALLET_ROTACAO_DIVERGENTE');
        identidades.set(did, { senha: candidata.senha, keyId, publicKeyMultibase: candidata.publicKeyMultibase });
        candidatas.delete(did);
      } else if (identidades.get(did)?.keyId !== keyId) {
        throw erroDaWallet(404, 'WALLET_ROTACAO_NAO_ENCONTRADA');
      }
      return { did, keyId, status: 'ACTIVE' };
    }),
  };
  return carteira;
}

async function usuarioAdmin(sobrescritas = {}) {
  return {
    id: '1', login: 'admin', nome: 'Ana Administradora', perfilCodigo: 'ADMIN', deveTrocarSenha: false,
    did: 'did:legal:admin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', keyId: 'did:legal:admin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa#auth-1',
    publicKeyMultibase: 'z6MkpublicaDeTeste', identidadeEstado: 'ATIVA', situacao: 'ATIVO',
    senhaHash: await gerarHashDeSenha(SENHA_ADMIN, SCRYPT_RAPIDO), ...sobrescritas,
  };
}

/**
 * Sobe a API real sobre banco em memória. Por padrão wallet e gateway são FALSOS; `opcoes.carteira`,
 * `opcoes.gateway`, `opcoes.relogio` e `opcoes.admin` (did, keyId, publicKeyMultibase já criados na wallet e
 * no ledger) permitem ligar a wallet, o gateway e o chaincode REAIS (ver pilhaReal.js).
 */
async function iniciarApi(opcoes = {}) {
  const relogio = opcoes.relogio ?? { agora: INSTANTE_INICIAL };
  const agora = () => new Date(relogio.agora);
  const carteira = opcoes.carteira ?? criarCarteiraFalsa();
  const banco = criarBancoEmMemoria({ agora });
  const gateway = opcoes.gateway ?? criarGatewayFalso({ agora });
  const repositorio = banco.intervenientes;
  const admin = await usuarioAdmin(opcoes.admin);
  repositorio.adicionar(admin);
  if (!opcoes.carteira) carteira.cadastrar({ did: admin.did, senha: SENHA_ADMIN, keyId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase });
  if (!opcoes.gateway) gateway.semearDidAtivo({ did: admin.did, keyId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase });
  if (opcoes.auditoriaFalha) banco.falhas.auditoria = opcoes.auditoriaFalha;

  const falsoChamadas = { conferidorFalso: 0 };
  const conferidorFalso = criarConferidorFalso(SCRYPT_RAPIDO);
  const logsDeErro = [];
  const registrarErro = (linha) => logsDeErro.push(linha);
  const sessoes = new SessoesEmMemoria({ agora: () => relogio.agora });
  const limitador = new LimitadorDeFalhas({ agora: () => relogio.agora });
  const gerarHashRapido = (senha) => gerarHashDeSenha(senha, SCRYPT_RAPIDO);
  const casosDeUsoDeSessao = criarCasosDeUsoDeSessao({
    repositorio,
    conferirSenha,
    conferirSenhaFalsa: async (senha) => {
      falsoChamadas.conferidorFalso += 1;
      return conferidorFalso(senha);
    },
    carteira, limitador, sessoes, auditoria: banco.auditoria, registrarErro,
    limitadorPorIp: new LimitadorPorIp({ agora: () => relogio.agora, ...opcoes.limiteDeLogin }),
    agregadorDeFalhas: new AgregadorDeFalhasDeLogin({ agora: () => relogio.agora }),
  });

  const encerrarSessoesDoUsuario = async (intervenienteId) => {
    for (const sessao of sessoes.destruirDoInterveniente(intervenienteId)) await carteira.encerrarSessao(sessao.handleDaWallet);
  };
  const projetoresReais = criarProjetores({ carteira, agora, encerrarSessoesDoUsuario });
  const falhas = { projecao: opcoes.projecaoFalha ?? null };
  const projetores = Object.fromEntries(Object.entries(projetoresReais).map(([evento, projetar]) => [
    evento,
    async (...argumentos) => {
      if (falhas.projecao?.(evento)) throw new Error('banco indisponível na projeção');
      return projetar(...argumentos);
    },
  ]));
  const processador = criarProcessadorDaOutbox({
    unidade: banco.unidade, gateway, projetores, projetoresDeFalha: criarProjetoresDeFalha(), agora, aleatorio: () => 1, registrarErro,
  });
  const worker = criarWorkerDaOutbox({ processador, registrarErro });
  const dependenciasDeEscrita = {
    unidade: banco.unidade, carteira, gateway, conferirSenha, gerarHashDeSenha: gerarHashRapido,
    acordarWorker: () => {}, // nos testes o ciclo é manual (drenar), para observar cada estado intermediário
    aoPerderSessao: (ator) => { sessoes.destruir(ator.sessaoId); },
    agora,
  };
  // Armazém REAL em diretório temporário (a imutabilidade e o hash dependem do sistema de arquivos de verdade).
  const diretorioDeAnexos = await fs.mkdtemp(path.join(os.tmpdir(), 'cctcc-anexos-'));
  const armazem = criarArmazemDeAnexos({ diretorio: path.join(diretorioDeAnexos, 'anexos') });
  const app = criarApp({
    casosDeUsoDeSessao,
    casosDeUsoDeUsuarios: criarCasosDeUsoDeUsuarios(dependenciasDeEscrita),
    casosDeUsoDeTrocaDeSenha: criarCasosDeUsoDeTrocaDeSenha({ ...dependenciasDeEscrita, limitador }),
    casosDeUsoDeOperacoes: criarCasosDeUsoDeOperacoes({ unidade: banco.unidade }),
    casosDeUsoDeVestigios: criarCasosDeUsoDeVestigios({ ...dependenciasDeEscrita, armazem }),
    casosDeUsoDeCustodia: criarCasosDeUsoDeCustodia({ ...dependenciasDeEscrita, armazem }),
    casosDoArquivo: criarCasosDeUsoDoArquivo({ unidade: banco.unidade, agora }),
    casosDeUsoDeAnexos: criarCasosDeUsoDeAnexos({ armazem }),
    casosDoVerificador: criarCasosDoVerificador({ unidade: banco.unidade, gateway, armazem, agora }),
    casosDeUsoDeVinculos: criarCasosDeVinculos({ unidade: banco.unidade, armazem, agora }),
    casosDeProcessos: criarCasosDeProcessos({ unidade: banco.unidade, armazem, agora }),
    casosDoPainel: criarCasosDoPainel({ unidade: banco.unidade, agora }),
    casosDeMovimentacoes: criarCasosDeMovimentacoes({ unidade: banco.unidade, agora }),
    casosDeMeusVinculos: criarCasosDeMeusVinculos({ unidade: banco.unidade, agora }),
    limiteDeAnexoBytes: opcoes.limiteDeAnexoBytes,
    registrarErro: (linha) => logsDeErro.push(linha),
  });
  const servidor = await new Promise((resolver) => { const s = app.listen(0, '127.0.0.1', () => resolver(s)); });
  const base = `http://127.0.0.1:${servidor.address().port}`;

  const chamar = async (metodo, caminho, { corpo, cookie, tipo = 'application/json', bruto } = {}) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { ...(tipo && (corpo !== undefined || bruto !== undefined) ? { 'content-type': tipo } : {}), ...(cookie ? { cookie } : {}) },
      body: bruto ?? (corpo === undefined ? undefined : JSON.stringify(corpo)),
    });
    // `bytes` é o corpo intacto (download de PDF); só a resposta JSON é interpretada em `corpo`.
    const bytes = Buffer.from(await resposta.arrayBuffer());
    const texto = bytes.toString('utf8');
    const ehJson = (resposta.headers.get('content-type') ?? '').includes('json');
    return { status: resposta.status, cabecalhos: resposta.headers, texto, bytes, corpo: ehJson && texto ? JSON.parse(texto) : null };
  };
  const entrar = (login = 'admin', senha = SENHA_ADMIN) => chamar('POST', '/api/sessao', { corpo: { login, senha } });
  const cookieDe = (resposta) => (resposta.cabecalhos.get('set-cookie') ?? '').split(';')[0];
  /** Entra e devolve o cookie (falha o teste se o login não for aceito). */
  const cookieDeEntrada = async (login, senha) => {
    const resposta = await entrar(login, senha);
    if (resposta.status !== 200) throw new Error(`login de ${login} recusado: ${resposta.status}`);
    return cookieDe(resposta);
  };

  return {
    casosDeUsoDeSessao, relogio, carteira, repositorio, admin, banco, gateway, processador, worker, falhas, logsDeErro, sessoes, limitador, falsoChamadas,
    get eventosDeAuditoria() { return banco.auditoria.eventos; },
    drenar: () => worker.drenar(),
    avancar: (ms) => { relogio.agora += ms; },
    chamar, entrar, cookieDe, cookieDeEntrada, base,
    armazem, diretorioDeAnexos,
    fechar: async () => {
      await new Promise((resolver) => servidor.close(resolver));
      await fs.rm(diretorioDeAnexos, { recursive: true, force: true });
    },
  };
}

module.exports = {
  iniciarApi, criarCarteiraFalsa, usuarioAdmin, erroDaWallet, SENHA_ADMIN, SCRYPT_RAPIDO, INSTANTE_INICIAL,
};
