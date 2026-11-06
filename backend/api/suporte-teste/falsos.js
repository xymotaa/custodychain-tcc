// Autoria: Lucas Barros Mota (2026)
// Wallet, repositório e auditoria FALSOS (em memória) + servidor real da API sobre eles.
'use strict';

const crypto = require('node:crypto');
const { criarApp } = require('../src/http/app');
const { criarCasosDeUsoDeSessao } = require('../src/application/sessao');
const { SessoesEmMemoria } = require('../src/infra/sessoesEmMemoria');
const { LimitadorDeFalhas } = require('../src/domain/limitadorDeFalhas');
const { gerarHashDeSenha, conferirSenha, criarConferidorFalso } = require('../src/infra/hashSenha');
const { ErroDeServico } = require('../src/infra/clienteDeServico');

const SCRYPT_RAPIDO = Object.freeze({ n: 4096, r: 8, p: 1 });
const SENHA_ADMIN = 'senha-do-admin-123';

/** Wallet falsa: guarda DID -> { senha, keyId, publicKeyMultibase } e handles abertos. */
function criarCarteiraFalsa() {
  const identidades = new Map();
  const handles = new Map();
  const chamadas = { abrirSessao: 0, encerrarSessao: [] };
  const carteira = {
    identidades, handles, chamadas,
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
    assinarOperacao: async (handle) => {
      if (!handles.has(handle)) throw new ErroDeServico('wallet', 401, 'WALLET_SESSAO_INVALIDA', 'sessão inválida');
      return { assinada: true };
    },
  };
  return carteira;
}

function criarRepositorioFalso() {
  const usuarios = new Map();
  return {
    usuarios,
    adicionar: (usuario) => { usuarios.set(usuario.id, usuario); },
    buscarPorLogin: async (login) => [...usuarios.values()].find((u) => u.login.toLowerCase() === login.toLowerCase()) ?? null,
    buscarPorId: async (id) => usuarios.get(id) ?? null,
  };
}

async function usuarioAdmin(sobrescritas = {}) {
  return {
    id: '1', login: 'admin', nome: 'Ana Administradora', perfilCodigo: 'ADMIN', deveTrocarSenha: false,
    did: 'did:legal:admin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', keyId: 'did:legal:admin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa#auth-1',
    publicKeyMultibase: 'z6MkpublicaDeTeste', identidadeEstado: 'ATIVA', situacao: 'ATIVO',
    senhaHash: await gerarHashDeSenha(SENHA_ADMIN, SCRYPT_RAPIDO), ...sobrescritas,
  };
}

async function iniciarApi(opcoes = {}) {
  const relogio = { agora: Date.parse('2027-01-15T08:00:00.000Z') };
  const carteira = criarCarteiraFalsa();
  const repositorio = criarRepositorioFalso();
  const admin = await usuarioAdmin();
  repositorio.adicionar(admin);
  carteira.cadastrar({ did: admin.did, senha: SENHA_ADMIN, keyId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase });

  const eventosDeAuditoria = [];
  const auditoria = {
    registrar: async (evento) => {
      if (opcoes.auditoriaFalha?.(evento)) throw new Error('banco fora do ar');
      eventosDeAuditoria.push(evento);
    },
  };
  const falsoChamadas = { conferidorFalso: 0 };
  const conferidorFalso = criarConferidorFalso(SCRYPT_RAPIDO);
  const logsDeErro = [];
  const sessoes = new SessoesEmMemoria({ agora: () => relogio.agora });
  const limitador = new LimitadorDeFalhas({ agora: () => relogio.agora });
  const casosDeUsoDeSessao = criarCasosDeUsoDeSessao({
    repositorio,
    conferirSenha,
    conferirSenhaFalsa: async (senha) => {
      falsoChamadas.conferidorFalso += 1;
      return conferidorFalso(senha);
    },
    carteira, limitador, sessoes, auditoria,
    registrarErro: (linha) => logsDeErro.push(linha),
  });
  const app = criarApp({ casosDeUsoDeSessao, registrarErro: (linha) => logsDeErro.push(linha) });
  const servidor = await new Promise((resolver) => { const s = app.listen(0, '127.0.0.1', () => resolver(s)); });
  const base = `http://127.0.0.1:${servidor.address().port}`;

  const chamar = async (metodo, caminho, { corpo, cookie, tipo = 'application/json', bruto } = {}) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { ...(tipo && (corpo !== undefined || bruto !== undefined) ? { 'content-type': tipo } : {}), ...(cookie ? { cookie } : {}) },
      body: bruto ?? (corpo === undefined ? undefined : JSON.stringify(corpo)),
    });
    const texto = await resposta.text();
    return { status: resposta.status, cabecalhos: resposta.headers, texto, corpo: texto ? JSON.parse(texto) : null };
  };
  const entrar = (login = 'admin', senha = SENHA_ADMIN) => chamar('POST', '/api/sessao', { corpo: { login, senha } });
  const cookieDe = (resposta) => (resposta.cabecalhos.get('set-cookie') ?? '').split(';')[0];

  return {
    relogio, carteira, repositorio, admin, eventosDeAuditoria, falsoChamadas, logsDeErro, sessoes, limitador,
    chamar, entrar, cookieDe, base,
    fechar: () => new Promise((resolver) => servidor.close(resolver)),
  };
}

module.exports = { iniciarApi, criarCarteiraFalsa, usuarioAdmin, SENHA_ADMIN, SCRYPT_RAPIDO };
