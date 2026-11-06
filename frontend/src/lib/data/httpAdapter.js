// Autoria: Lucas Barros Mota (2026)
// Adaptador REAL (API Node). Nesta fatia implementa SOMENTE login, logout e sessão atual; as demais
// operações do contrato falham de forma explícita: nunca fingem sucesso.
// Fala apenas com /api na mesma origem (proxy do Vite em desenvolvimento). A sessão é um cookie httpOnly
// que o navegador envia sozinho; o JavaScript nunca vê token, wallet ou gateway.
import { definirSessao, limparSessao } from '../stores/session.js';

const BASE_API = '/api';
const MENSAGEM_CREDENCIAIS = 'Usuário ou senha inválidos.';

let chamarFetch = (...argumentos) => fetch(...argumentos);

/** Substitui o fetch (testes). */
export const configurarFetch = (implementacao) => {
  chamarFetch = implementacao;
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
export const listarUsuarios = naoImplementado('listarUsuarios');
export const criarUsuario = naoImplementado('criarUsuario');
