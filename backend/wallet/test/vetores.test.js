// Autoria: Lucas Barros Mota (2026)
// A wallet assina exatamente os bytes canônicos dos vetores de backend/contracts.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { chavePublicaDeMultikey } = require('../../shared/ed25519.cjs');
const { iniciarWallet } = require('../suporte-teste/suporte');

const { vectors } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'signed-operation-v1-vectors.json'), 'utf8'));

for (const vetor of vectors) {
  test(`vetor "${vetor.name}": a assinatura da wallet cobre os bytes canônicos do vetor`, async () => {
    const inicio = Date.parse(vetor.unsigned.timestamp) + 30_000;
    const wallet = await iniciarWallet({ inicio });
    try {
      const { signerDid, keyId } = vetor.unsigned;
      const metodo = keyId.endsWith('#auth-1') ? 'admin' : 'padrao';
      // O vetor fixa o keyId "#key-1"; a wallet usa o mesmo sufixo para chaves não administrativas.
      assert.equal(metodo, 'padrao');
      await wallet.chamar('POST', '/v1/identities', { did: signerDid, password: 'senha-de-teste-forte', tipoChave: 'padrao' });
      const { corpo: sessao } = await wallet.chamar('POST', '/v1/sessions', { did: signerDid, password: 'senha-de-teste-forte' });
      assert.equal(sessao.keyId, keyId);

      const resposta = await wallet.chamar('POST', `/v1/sessions/${sessao.handle}/sign-operation`, { envelope: vetor.unsigned });
      assert.equal(resposta.status, 200);
      const assinatura = Buffer.from(resposta.corpo.signature, 'base64url');
      assert.equal(crypto.verify(null, Buffer.from(vetor.canonical, 'utf8'), chavePublicaDeMultikey(sessao.publicKeyMultibase), assinatura), true);
      const log = wallet.armazenamento.banco.prepare('SELECT operation_hash FROM signing_log').get();
      assert.equal(log.operation_hash, vetor.sha256);
    } finally {
      await wallet.fechar();
    }
  });
}
