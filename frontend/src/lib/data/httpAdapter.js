// Autoria: Lucas Barros Mota (2026)
// Adaptador REAL (API Node). Implementa login/logout/sessão, usuários (T-10) e a troca de senha obrigatória;
// as demais operações do contrato falham de forma explícita: nunca fingem sucesso.
// As escritas da API são ASSÍNCRONAS (202 + operationId, outbox no servidor). Este adaptador acompanha
// GET /api/operacoes/:id por até ~15 s e só então resolve, então as telas nunca veem o 202.
// Fala apenas com /api na mesma origem (proxy do Vite em desenvolvimento). A sessão é um cookie httpOnly
// que o navegador envia sozinho; o JavaScript nunca vê token, wallet ou gateway.
import { definirSessao, limparSessao } from '../stores/session.js';

const BASE_API = '/api';
const MENSAGEM_CREDENCIAIS = 'Usuário ou senha inválidos.';
const INTERVALO_DA_CONSULTA_MS = 500;
const LIMITE_DA_ESPERA_MS = 15_000;

let chamarFetch = (...argumentos) => fetch(...argumentos);
let esperar = (ms) => new Promise((resolver) => { setTimeout(resolver, ms); });

/** Substitui o fetch (testes). */
export const configurarFetch = (implementacao) => {
  chamarFetch = implementacao;
};

/** Substitui a espera entre consultas (testes). */
export const configurarEspera = (implementacao) => {
  esperar = implementacao;
};

async function chamar(metodo, caminho, corpo) {
  let resposta;
  try {
    resposta = await chamarFetch(BASE_API + caminho, {
      method: metodo,
      credentials: 'same-origin',
      headers: corpo === undefined ? {} : { 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor. Tente novamente.');
  }
  const texto = await resposta.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    // Corpo não-JSON (ex.: página de erro do proxy): trata como resposta sem detalhes.
  }
  if (!resposta.ok) {
    const erro = new Error(resposta.status === 401 && json?.codigo === 'CREDENCIAIS_INVALIDAS'
      ? MENSAGEM_CREDENCIAIS
      : json?.mensagem ?? 'Falha ao processar a solicitação.');
    erro.status = resposta.status;
    erro.codigo = json?.codigo;
    // Sessão perdida no servidor (reinício da API, expiração, handle da wallet): volta ao login.
    if (resposta.status === 401 && json?.codigo === 'SESSAO_INVALIDA') limparSessao();
    throw erro;
  }
  return json;
}

export async function login({ login: nomeLogin, senha }) {
  const { usuario } = await chamar('POST', '/sessao', { login: nomeLogin?.trim(), senha });
  definirSessao(usuario);
  return usuario;
}

export async function logout() {
  try {
    await chamar('DELETE', '/sessao');
  } finally {
    limparSessao();
  }
}

/** Usuário da sessão do servidor, ou null se não houver sessão válida (limpa o estado local). */
export async function sessaoAtual() {
  try {
    const { usuario } = await chamar('GET', '/sessao');
    definirSessao(usuario);
    return usuario;
  } catch (erro) {
    if (erro.status === 401) {
      limparSessao();
      return null;
    }
    throw erro;
  }
}

function erroDeOperacao(operacao) {
  const { codigo, mensagem } = operacao.erro ?? {};
  const texto = codigo === 'EXPIRADA'
    ? 'O tempo para concluir a operação expirou. Tente novamente.'
    : `A operação não foi concluída${codigo ? ` (${codigo})` : ''}. ${mensagem ?? ''}`.trim();
  const erro = new Error(texto);
  erro.codigo = codigo;
  return erro;
}

/** Consulta a operação até ela terminar. Lança se falhar ou se passar de ~15 s (EM_ANDAMENTO: segue no servidor). */
async function aguardarOperacao(operationId) {
  for (let decorrido = 0; decorrido <= LIMITE_DA_ESPERA_MS; decorrido += INTERVALO_DA_CONSULTA_MS) {
    const operacao = await chamar('GET', `/operacoes/${encodeURIComponent(operationId)}`);
    if (operacao.estado === 'PUBLICADO') return operacao;
    if (operacao.estado === 'FALHA') throw erroDeOperacao(operacao);
    await esperar(INTERVALO_DA_CONSULTA_MS);
  }
  const erro = new Error('A operação continua em andamento no servidor. Aguarde alguns instantes e atualize a página.');
  erro.codigo = 'EM_ANDAMENTO';
  throw erro;
}

export async function listarUsuarios() {
  const { usuarios } = await chamar('GET', '/usuarios');
  return usuarios;
}

/** Cria o usuário (RN07: só o administrador) e espera o ledger confirmar DID, ativação e VC de permissão. */
export async function criarUsuario({ nome, login: nomeLogin, senha, perfil }) {
  const { usuario, operacoes } = await chamar('POST', '/usuarios', { nome: nome?.trim(), login: nomeLogin?.trim(), senha, perfil });
  for (const { operationId } of operacoes) await aguardarOperacao(operationId);
  return { ...usuario, situacao: 'ATIVO' };
}

/** Troca de senha com rotação de chave (obrigatória no primeiro acesso). Resolve com o usuário da sessão já liberado. */
export async function trocarSenha({ senhaAtual, novaSenha }) {
  const { operationId } = await chamar('POST', '/sessao/senha', { senhaAtual, novaSenha });
  await aguardarOperacao(operationId);
  return sessaoAtual();
}

const naoImplementado = (operacao) => async () => {
  throw new Error(`Modo "api": ${operacao} não implementado nesta fatia. Use VITE_DATA_MODE=mock.`);
};

export const listarProcessos = naoImplementado('listarProcessos');
export const listarVestigios = naoImplementado('listarVestigios');
export const obterVestigio = naoImplementado('obterVestigio');
export const cadastrarVestigio = naoImplementado('cadastrarVestigio');
export const registrarEvento = naoImplementado('registrarEvento');
export const linhaDoTempo = naoImplementado('linhaDoTempo');
export const verificarIntegridade = naoImplementado('verificarIntegridade');
