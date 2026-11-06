// Autoria: Lucas Barros Mota (2026)
// Gateway Fabric (processo separado, loopback). Só a API o acessa; o navegador nunca.
'use strict';

const { criarClienteDeServico } = require('./clienteDeServico');
const { TIPOS_DE_OPERACAO } = require('../domain/tiposDeOperacao');

/** Rota do gateway de cada tipo de operação da outbox (o DID do agregado entra nas rotas por DID). */
const ROTA_POR_TIPO = Object.freeze({
  [TIPOS_DE_OPERACAO.DID_REGISTRO]: () => '/v2/dids/pending',
  [TIPOS_DE_OPERACAO.DID_ATIVACAO]: (did) => `/v2/dids/${encodeURIComponent(did)}/activate`,
  [TIPOS_DE_OPERACAO.DID_ROTACAO]: (did) => `/v2/dids/${encodeURIComponent(did)}/rotate-key`,
  [TIPOS_DE_OPERACAO.VC_PERMISSAO]: () => '/v2/credenciais/permissao',
  [TIPOS_DE_OPERACAO.OPERACAO_ASSINADA]: () => '/v2/operacoes',
});

function criarClienteDoGateway(opcoes) {
  const chamar = criarClienteDeServico({ nome: 'gateway', ...opcoes });
  const porId = encodeURIComponent;

  return {
    bootstrapAdmin: ({ did, verificationMethodId, publicKeyMultibase }) =>
      chamar('POST', '/v2/bootstrap/admin', { did, verificationMethodId, publicKeyMultibase }),
    resolverDid: (did) => chamar('GET', `/v2/dids/${porId(did)}`),
    emitirCredencialPermissao: (credential) => chamar('POST', '/v2/credenciais/permissao', { credential }),
    verificarCredencial: (credencialId) => chamar('GET', `/v2/credenciais/${porId(credencialId)}/verificar`),
    /** Publica uma operação da outbox com os bytes exatos gravados (envelopeJson). */
    publicar({ tipoEnvelope, agregadoId, envelopeJson }) {
      const rota = ROTA_POR_TIPO[tipoEnvelope];
      if (!rota) throw new Error(`Tipo de operação sem rota no gateway: ${tipoEnvelope}`);
      return chamar.comTextoJson('POST', rota(agregadoId), envelopeJson);
    },
  };
}

module.exports = { criarClienteDoGateway };
