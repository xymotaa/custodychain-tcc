// Autoria: Lucas Barros Mota (2026)
// O gateway verifica assinaturas sobre os mesmos bytes que a wallet assina: vetores de backend/contracts.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { assinarCanonico, multikeyDeChavePublica } = require('../../shared/ed25519.cjs');
const { canonicalizar } = require('../../shared/c14n.cjs');
const { validarOperacaoAssinada, verificarProva } = require('../src/validacao');

const { vectors } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'signed-operation-v1-vectors.json'), 'utf8'));

for (const vetor of vectors) {
  test(`vetor "${vetor.name}": assinatura sobre a forma canônica do vetor passa na validação do gateway`, () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const multikey = multikeyDeChavePublica(publicKey);
    assert.equal(canonicalizar(vetor.unsigned), vetor.canonical);

    const assinatura = crypto.sign(null, Buffer.from(vetor.canonical, 'utf8'), privateKey).toString('base64url');
    assert.equal(assinatura, assinarCanonico(vetor.unsigned, privateKey));
    assert.doesNotThrow(() => verificarProva(vetor.unsigned, assinatura, multikey));
    assert.doesNotThrow(() => validarOperacaoAssinada({ ...vetor.unsigned, signature: assinatura }));
    assert.throws(() => verificarProva({ ...vetor.unsigned, nonce: 'outro-nonce-0123456789ab' }, assinatura, multikey));
  });
}
