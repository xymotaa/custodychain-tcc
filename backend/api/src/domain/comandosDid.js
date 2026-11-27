// Autoria: Lucas Barros Mota (2026)
// Montagem dos comandos DID e da VC de permissão que a API manda a wallet assinar (contrato do chaincode
// `custodychain`, ver backend/chaincode-custodychain/test/identidade.test.js). Funções puras: relógio,
// uuid e nonce entram por parâmetro.
'use strict';

const crypto = require('node:crypto');
const { JANELA_DE_VALIDADE_MS } = require('./envelopeAssinado');

const AUDIENCIA = 'custodychain-ledger';
const CANONICALIZACAO = 'custodychain-json-c14n-v1';
const VALIDADE_VC_MS = 365 * 24 * 60 * 60 * 1000;
const BYTES_DO_NONCE = 24;

const padrao = {
  agora: () => new Date(),
  gerarUuid: () => crypto.randomUUID(),
  gerarNonce: () => crypto.randomBytes(BYTES_DO_NONCE).toString('base64url'),
};

function metadados({ agora = padrao.agora, gerarUuid = padrao.gerarUuid } = {}) {
  const emitidoEm = agora();
  return {
    commandId: `urn:uuid:${gerarUuid()}`,
    audience: AUDIENCIA,
    issuedAt: emitidoEm.toISOString(),
    expiresAt: new Date(emitidoEm.getTime() + JANELA_DE_VALIDADE_MS).toISOString(),
  };
}

function montarComandoDeRegistro({ did, metodoDid, keyId, publicKeyMultibase }, relogio) {
  return {
    type: 'CustodyChainDidRegistration', version: 1,
    ...metadados(relogio),
    enrollmentId: `urn:uuid:${(relogio?.gerarUuid ?? padrao.gerarUuid)()}`,
    did, metodoDid, verificationMethodId: keyId, publicKeyMultibase,
  };
}

function montarComandoDeAtivacao({ actorDid, subjectDid, expectedDocumentVersion }, relogio) {
  return {
    type: 'CustodyChainDidActivation', version: 1,
    ...metadados(relogio),
    actorDid, subjectDid, expectedDocumentVersion,
  };
}

function montarComandoDeRotacao({ did, currentKeyId, newKeyId, newPublicKeyMultibase, expectedDocumentVersion }, relogio) {
  return {
    type: 'CustodyChainDidKeyRotation', version: 1,
    ...metadados(relogio),
    subjectDid: did, expectedDocumentVersion, currentKeyId,
    newVerificationMethod: { id: newKeyId, type: 'Multikey', controller: did, publicKeyMultibase: newPublicKeyMultibase },
    algorithm: 'Ed25519', canonicalization: CANONICALIZACAO,
    nonce: (relogio?.gerarNonce ?? padrao.gerarNonce)(),
  };
}

/**
 * Recuperação ADMINISTRATIVA de chave (reset de senha): o comando é assinado pelo admin e o pedido embutido, pela chave
 * candidata do titular. O pedido repete a janela do comando (o chaincode valida as duas).
 */
function montarComandoDeRecuperacao({ actorDid, subjectDid, expectedDocumentVersion, newKeyId, newPublicKeyMultibase }, relogio) {
  const meta = metadados(relogio);
  const pedido = {
    type: 'CustodyChainDidKeyRecoveryRequest', version: 1,
    requestId: `urn:uuid:${(relogio?.gerarUuid ?? padrao.gerarUuid)()}`,
    subjectDid, expectedDocumentVersion, algorithm: 'Ed25519', canonicalization: CANONICALIZACAO,
    audience: AUDIENCIA, nonce: (relogio?.gerarNonce ?? padrao.gerarNonce)(),
    issuedAt: meta.issuedAt, expiresAt: meta.expiresAt, commandId: `urn:uuid:${(relogio?.gerarUuid ?? padrao.gerarUuid)()}`,
    newVerificationMethod: { id: newKeyId, type: 'Multikey', controller: subjectDid, publicKeyMultibase: newPublicKeyMultibase },
  };
  return {
    type: 'CustodyChainDidKeyRecovery', version: 1, ...meta, actorDid, subjectDid, reason: 'LOST_KEY', recoveryRequest: pedido,
  };
}

/** Revogação da VC de permissão (RN17), assinada pelo administrador emissor. */
function montarComandoDeRevogacaoDeCredencial({ issuerDid, credentialId }, relogio) {
  return { type: 'CustodyChainCredentialRevocation', version: 1, ...metadados(relogio), credentialId, issuerDid };
}

/**
 * VC de permissão do perfil (sem escopo por vestígio: ele entra nas Fatias 3/4), ainda sem `proof`. O `cargo` (já validado por
 * `cargoParaPerfil`) vai como claim de credentialSubject, assinada pelo admin: o chaincode o impõe e nega quando falta.
 */
function montarCredencialDePermissao({ emissorDid, titularDid, perfilCodigo, cargo = null }, { agora = padrao.agora, gerarUuid = padrao.gerarUuid } = {}) {
  const emitidaEm = agora();
  const id = `urn:uuid:${gerarUuid()}`;
  const validaAte = new Date(emitidaEm.getTime() + VALIDADE_VC_MS);
  return {
    credencial: {
      '@context': ['https://www.w3.org/2018/credentials/v1'],
      id,
      type: ['VerifiableCredential', 'CustodyChainPermissionCredential'],
      issuer: emissorDid,
      issuanceDate: emitidaEm.toISOString(),
      expirationDate: validaAte.toISOString(),
      credentialSubject: { id: titularDid, perfil: perfilCodigo, ...(cargo ? { cargo } : {}) },
      credentialStatus: { id: `${id}#status`, type: 'CustodyChainLedgerStatusV1' },
    },
    emitidaEm,
    validaAte,
  };
}

module.exports = {
  montarComandoDeRegistro, montarComandoDeAtivacao, montarComandoDeRotacao, montarComandoDeRecuperacao,
  montarComandoDeRevogacaoDeCredencial, montarCredencialDePermissao,
};
