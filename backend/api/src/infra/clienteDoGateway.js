// Autoria: Lucas Barros Mota (2026)
// Gateway Fabric (processo separado, loopback). Só a API o acessa; o navegador nunca.
'use strict';

const { criarClienteDeServico } = require('./clienteDeServico');
const { criarFetchComCa } = require('./fetchHttps');
const { TIPOS_DE_OPERACAO } = require('../domain/tiposDeOperacao');

/** Rota do gateway de cada tipo de operação da outbox (o DID do agregado entra nas rotas por DID). */
const ROTA_POR_TIPO = Object.freeze({
  [TIPOS_DE_OPERACAO.DID_REGISTRO]: () => '/v2/dids/pending',
  [TIPOS_DE_OPERACAO.DID_ATIVACAO]: (did) => `/v2/dids/${encodeURIComponent(did)}/activate`,
  [TIPOS_DE_OPERACAO.DID_ROTACAO]: (did) => `/v2/dids/${encodeURIComponent(did)}/rotate-key`,
  [TIPOS_DE_OPERACAO.VC_PERMISSAO]: () => '/v2/credenciais/permissao',
  [TIPOS_DE_OPERACAO.OPERACAO_ASSINADA]: () => '/v2/operacoes',
  [TIPOS_DE_OPERACAO.DID_RECUPERACAO]: (did) => `/v2/dids/${encodeURIComponent(did)}/recover-key`,
  // A revogação cita a VC no próprio comando assinado (os mesmos bytes que a outbox reenvia).
  [TIPOS_DE_OPERACAO.VC_REVOGACAO]: (_did, envelopeJson) => `/v2/credenciais/${encodeURIComponent(JSON.parse(envelopeJson).command.credentialId)}/revogar`,
});

/** `caminhoDaCa` (arquivo PEM da CA local) liga a validação TLS; `fetchImpl` explícito vale nos testes. */
function criarClienteDoGateway({ caminhoDaCa, ...opcoes }) {
  const fetchImpl = opcoes.fetchImpl ?? (caminhoDaCa ? criarFetchComCa(caminhoDaCa) : undefined);
  const chamar = criarClienteDeServico({ nome: 'gateway', ...opcoes, ...(fetchImpl ? { fetchImpl } : {}) });
  const porId = encodeURIComponent;

  return {
    bootstrapAdmin: ({ did, verificationMethodId, publicKeyMultibase }) =>
      chamar('POST', '/v2/bootstrap/admin', { did, verificationMethodId, publicKeyMultibase }),
    resolverDid: (did) => chamar('GET', `/v2/dids/${porId(did)}`),
    emitirCredencialPermissao: (credential) => chamar('POST', '/v2/credenciais/permissao', { credential }),
    verificarCredencial: (credencialId) => chamar('GET', `/v2/credenciais/${porId(credencialId)}/verificar`),
    /** Ativo (vestígio) gravado no ledger; 404 CC_ATIVO_NAO_ENCONTRADO se não existe. */
    lerAtivo: (assetRef) => chamar('GET', `/v2/ativos/${porId(assetRef)}`),
    /** Índice AOP do ativo, em ordem de seq. */
    historicoDoAtivo: (assetRef) => chamar('GET', `/v2/ativos/${porId(assetRef)}/historico`),
    /** Operação assinada como o ledger a guarda (hash canônico e assinatura). */
    obterOperacao: (operationId) => chamar('GET', `/v2/operacoes/${porId(operationId)}`),
    /** Publica uma operação da outbox com os bytes exatos gravados (envelopeJson). */
    publicar({ tipoEnvelope, agregadoId, envelopeJson }) {
      const rota = ROTA_POR_TIPO[tipoEnvelope];
      if (!rota) throw new Error(`Tipo de operação sem rota no gateway: ${tipoEnvelope}`);
      return chamar.comTextoJson('POST', rota(agregadoId, envelopeJson), envelopeJson);
    },
  };
}

module.exports = { criarClienteDoGateway };
