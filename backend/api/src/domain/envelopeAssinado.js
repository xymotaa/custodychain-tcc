// Autoria: Lucas Barros Mota (2026)
// Montagem do envelope SignedOperationV1 (sem signature; quem assina é a wallet, pela sessão do usuário).
// Contrato idêntico ao do projeto anterior: ver backend/contracts/signed-operation-v1-vectors.json.
// A API gera operationId, nonce e janela; o keyId vem SEMPRE da sessão (o lab antigo fixava "#key-1").
'use strict';

const crypto = require('node:crypto');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const JANELA_DE_VALIDADE_MS = 10 * 60 * 1000;
const BYTES_DO_NONCE = 24;

function montarEnvelopeDeOperacao({
  operation, payload, signerDid, keyId,
  agora = () => new Date(), gerarUuid = () => crypto.randomUUID(),
  gerarNonce = () => crypto.randomBytes(BYTES_DO_NONCE).toString('base64url'),
}) {
  if (!keyId?.startsWith(`${signerDid}#`)) throw new Error('keyId não pertence ao signerDid.');
  const emitidoEm = agora();
  return {
    type: 'CustodyChainSignedOperation',
    version: 1,
    operationId: `urn:uuid:${gerarUuid()}`,
    operation,
    payload,
    signerDid,
    keyId,
    algorithm: 'Ed25519',
    canonicalization: 'custodychain-json-c14n-v1',
    audience: 'custodychain-ledger',
    timestamp: emitidoEm.toISOString(),
    expiresAt: new Date(emitidoEm.getTime() + JANELA_DE_VALIDADE_MS).toISOString(),
    nonce: gerarNonce(),
  };
}

/**
 * Lê o envelope GRAVADO (corpo `{ operation }` que a outbox envia ao gateway) e devolve o que o ledger também
 * guarda: o hash canônico da operação sem a assinatura (SOP.operationHashSha256) e a assinatura. Devolve null
 * se os bytes gravados não formam um envelope; quem verifica trata isso como adulteração.
 */
function lerOperacaoGravada(envelopeJson) {
  try {
    const { operation } = JSON.parse(envelopeJson);
    const { signature, ...semAssinatura } = operation;
    return { operationId: operation.operationId, hash: hashCanonico(semAssinatura), assinatura: signature };
  } catch {
    return null;
  }
}

module.exports = { montarEnvelopeDeOperacao, lerOperacaoGravada, JANELA_DE_VALIDADE_MS };
