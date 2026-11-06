// Autoria: Lucas Barros Mota (2026)
'use strict';

/** Erro previsto: vira resposta HTTP com {codigo, mensagem}. Qualquer outro vira 500 genérico. */
class ErroWallet extends Error {
  constructor(status, codigo, mensagem) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

const requisicaoInvalida = (mensagem) => new ErroWallet(400, 'WALLET_REQUISICAO_INVALIDA', mensagem);
const credenciaisInvalidas = () => new ErroWallet(401, 'WALLET_CREDENCIAIS_INVALIDAS', 'Identidade ou senha inválida.');
const sessaoInvalida = () => new ErroWallet(401, 'WALLET_SESSAO_INVALIDA', 'Sessão inexistente ou expirada.');
const conflitoOperacao = (operationId) => new ErroWallet(
  409, 'WALLET_OPERATION_ID_CONFLITO',
  `O operationId ${operationId} já foi assinado com conteúdo diferente.`,
);

module.exports = { ErroWallet, requisicaoInvalida, credenciaisInvalidas, sessaoInvalida, conflitoOperacao };
