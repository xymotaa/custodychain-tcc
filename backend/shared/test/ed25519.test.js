// Autoria: Lucas Barros Mota (2026)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  multikeyValido, assinaturaBase64UrlValida, multikeyDeChavePublica, chavePublicaDeMultikey,
  decodificarMultikeyEd25519, codificarMultikeyEd25519, assinarCanonico, verificarAssinaturaCanonica,
} = require('../ed25519.cjs');

const MULTIKEY_CONHECIDO = 'z6MktwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw';

test('Multikey de chave gerada é válido e faz round-trip', () => {
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  const multikey = multikeyDeChavePublica(publicKey);
  assert.ok(multikeyValido(multikey));
  assert.ok(multikey.startsWith('z6Mk'));
  const bruta = decodificarMultikeyEd25519(multikey);
  assert.equal(codificarMultikeyEd25519(bruta), multikey);
  assert.equal(chavePublicaDeMultikey(multikey).export({ format: 'der', type: 'spki' }).toString('hex'),
    publicKey.export({ format: 'der', type: 'spki' }).toString('hex'));
});

test('decodifica um Multikey conhecido de 32 bytes', () => {
  assert.equal(decodificarMultikeyEd25519(MULTIKEY_CONHECIDO).length, 32);
});

test('rejeita Multikey malformado, de outro codec ou com tamanho errado', () => {
  for (const ruim of ['', 'abc', 'z0OIl', 'z' + '1'.repeat(10), MULTIKEY_CONHECIDO.slice(0, -2), 42, null]) {
    assert.throws(() => decodificarMultikeyEd25519(ruim), `deveria rejeitar ${String(ruim)}`);
  }
  assert.equal(multikeyValido('z6Mk'), false);
});

test('assina e verifica a forma canônica, independente da ordem das chaves', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const multikey = multikeyDeChavePublica(publicKey);
  const assinatura = assinarCanonico({ b: 1, a: [1, 2] }, privateKey);
  assert.ok(assinaturaBase64UrlValida(assinatura));
  assert.equal(verificarAssinaturaCanonica({ a: [1, 2], b: 1 }, assinatura, multikey), true);
  assert.equal(verificarAssinaturaCanonica({ a: [1, 2], b: 2 }, assinatura, multikey), false);
});

test('rejeita assinatura de outra chave e assinatura malformada', () => {
  const dono = crypto.generateKeyPairSync('ed25519');
  const outro = crypto.generateKeyPairSync('ed25519');
  const assinatura = assinarCanonico({ x: 1 }, outro.privateKey);
  assert.equal(verificarAssinaturaCanonica({ x: 1 }, assinatura, multikeyDeChavePublica(dono.publicKey)), false);
  assert.equal(verificarAssinaturaCanonica({ x: 1 }, 'curta', multikeyDeChavePublica(dono.publicKey)), false);
  assert.equal(verificarAssinaturaCanonica({ x: 1 }, null, multikeyDeChavePublica(dono.publicKey)), false);
});
