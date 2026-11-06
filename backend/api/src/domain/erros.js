// Autoria: Lucas Barros Mota (2026)
'use strict';

/** Erro previsto da aplicação: vira { codigo, mensagem } com o status HTTP indicado. */
class ErroAplicacao extends Error {
  constructor(status, codigo, mensagem) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

const requisicaoInvalida = (mensagem) => new ErroAplicacao(400, 'REQUISICAO_INVALIDA', mensagem);
const credenciaisInvalidas = () => new ErroAplicacao(401, 'CREDENCIAIS_INVALIDAS', 'Usuário ou senha inválidos.');
const sessaoInvalida = () => new ErroAplicacao(401, 'SESSAO_INVALIDA', 'Sessão inexistente ou expirada.');
const servicoIndisponivel = () => new ErroAplicacao(503, 'SERVICO_INDISPONIVEL', 'Serviço temporariamente indisponível.');
const identidadeInconsistente = () => new ErroAplicacao(
  403, 'IDENTIDADE_INCONSISTENTE',
  'Não foi possível validar a identidade digital deste usuário. Procure o administrador.',
);

module.exports = {
  ErroAplicacao, requisicaoInvalida, credenciaisInvalidas, sessaoInvalida, servicoIndisponivel, identidadeInconsistente,
};
