// Autoria: Lucas Barros Mota (2026)
// Traduz falhas dos serviços internos (wallet, gateway) em erros de aplicação com mensagem segura.
'use strict';

const { ErroAplicacao, servicoIndisponivel, sessaoInvalida } = require('../domain/erros');
const { ErroDeServico } = require('../infra/clienteDeServico');

const ERRO_NA_CHAMADA_DA_WALLET = 'WALLET_SESSAO_INVALIDA';

/**
 * Executa uma chamada à wallet. O handle expirado ou encerrado (401 da wallet) derruba também a sessão da API
 * (`aoPerderSessao`): o usuário precisa entrar de novo para destravar a chave. Indisponibilidade vira 503;
 * conflito (409), não encontrado (404) e requisição inválida (400) da wallet sobem com a mensagem dela, escrita para o operador.
 */
async function comWallet(chamada, { aoPerderSessao = () => {} } = {}) {
  try {
    return await chamada();
  } catch (erro) {
    if (!(erro instanceof ErroDeServico)) throw erro;
    if (erro.status === 401 && erro.codigo === ERRO_NA_CHAMADA_DA_WALLET) {
      aoPerderSessao();
      throw sessaoInvalida();
    }
    if (erro.status === 400 || erro.status === 404 || erro.status === 409) throw new ErroAplicacao(erro.status, erro.codigo, erro.message);
    throw servicoIndisponivel();
  }
}

/** Gateway fora do ar (ou qualquer falha que não seja a resposta de domínio esperada) vira 503. */
function comoServicoIndisponivel(erro) {
  return erro instanceof ErroDeServico ? servicoIndisponivel() : erro;
}

module.exports = { comWallet, comoServicoIndisponivel };
