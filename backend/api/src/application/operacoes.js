// Autoria: Lucas Barros Mota (2026)
// Consulta de uma operação da outbox pelo operationId (o que o 202 devolveu).
// Visível ao solicitante e ao administrador; para qualquer outro usuário a operação "não existe".
'use strict';

const { naoEncontrado } = require('../domain/erros');

const PADRAO_OPERATION_ID = /^urn:uuid:[0-9a-fA-F-]{36}$/;

function criarCasosDeUsoDeOperacoes({ unidade }) {
  async function consultarOperacao({ ator, operationId }) {
    const operacao = PADRAO_OPERATION_ID.test(operationId) ? await unidade.ledger.buscarPorOperationId(operationId) : null;
    const podeVer = operacao && (ator.perfilCodigo === 'ADMIN' || operacao.solicitanteId === ator.id);
    if (!podeVer) throw naoEncontrado('OPERACAO_NAO_ENCONTRADA', 'Operação não encontrada.');
    return {
      operationId: operacao.operationId,
      estado: operacao.estado,
      erro: operacao.erroCodigo ? { codigo: operacao.erroCodigo, mensagem: operacao.erro } : null,
      resultado: operacao.estado === 'PUBLICADO'
        ? { tipo: operacao.tipoEnvelope, publicadaEm: operacao.ancoradoEm?.toISOString() ?? null, txHash: operacao.txHash, bloco: operacao.bloco }
        : null,
    };
  }

  return { consultarOperacao };
}

module.exports = { criarCasosDeUsoDeOperacoes };
