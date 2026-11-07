// Autoria: Lucas Barros Mota (2026)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalizar, hashCanonico } = require('../../shared/c14n.cjs');
const { montarEnvelopeDeOperacao } = require('../src/domain/envelopeAssinado');
const { LimitadorDeFalhas } = require('../src/domain/limitadorDeFalhas');
const { exigirSenhaNova, exigirLoginNovo } = require('../src/domain/senha');
const { SessoesEmMemoria } = require('../src/infra/sessoesEmMemoria');
const { gerarHashDeSenha, conferirSenha } = require('../src/infra/hashSenha');
const { calcularHashDoRegistro, formatarInstante } = require('../src/infra/auditoria');
const { lerConfig } = require('../src/infra/config');

const { vectors } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'signed-operation-v1-vectors.json'), 'utf8'));

for (const vetor of vectors) {
  test(`vetor "${vetor.name}": o envelope montado pela API tem a forma canônica e o hash do vetor`, () => {
    const { type, version, operation, payload, signerDid, keyId, timestamp, nonce, operationId } = vetor.unsigned;
    const envelope = montarEnvelopeDeOperacao({
      operation, payload, signerDid, keyId,
      agora: () => new Date(timestamp),
      gerarUuid: () => operationId.replace('urn:uuid:', ''),
      gerarNonce: () => nonce,
    });
    assert.equal(envelope.type, type);
    assert.equal(envelope.version, version);
    assert.equal(Date.parse(envelope.expiresAt) - Date.parse(envelope.timestamp), 10 * 60 * 1000);
    // O vetor oficial usa validade de 5 min; igualamos só esse campo para comparar byte a byte o restante.
    const igualado = { ...envelope, expiresAt: vetor.unsigned.expiresAt };
    assert.equal(canonicalizar(igualado), vetor.canonical);
    assert.equal(hashCanonico(igualado), vetor.sha256);
  });
}

test('envelope: operationId e nonce aleatórios, janela de 10 min e keyId amarrado ao DID', () => {
  const a = montarEnvelopeDeOperacao({ operation: 'LAUDO_EMITIR', payload: {}, signerDid: 'did:legal:expert:abc123', keyId: 'did:legal:expert:abc123#key-2' });
  const b = montarEnvelopeDeOperacao({ operation: 'LAUDO_EMITIR', payload: {}, signerDid: 'did:legal:expert:abc123', keyId: 'did:legal:expert:abc123#key-2' });
  assert.notEqual(a.operationId, b.operationId);
  assert.notEqual(a.nonce, b.nonce);
  assert.match(a.operationId, /^urn:uuid:[0-9a-f-]{36}$/);
  assert.match(a.nonce, /^[A-Za-z0-9_-]{32}$/, '24 bytes em base64url');
  assert.equal(a.keyId, 'did:legal:expert:abc123#key-2', 'keyId vem da sessão, nunca fixo em #key-1');
  assert.ok(!('signature' in a));
  assert.throws(() => montarEnvelopeDeOperacao({ operation: 'X', payload: {}, signerDid: 'did:legal:expert:abc123', keyId: 'did:legal:expert:outro#key-1' }));
});

test('limitador: bloqueia na 5ª falha por 15 min e libera depois; limpar zera', () => {
  let agora = 1_000;
  const limitador = new LimitadorDeFalhas({ agora: () => agora });
  for (let i = 0; i < 4; i += 1) assert.equal(limitador.registrarFalha('ana'), false);
  assert.equal(limitador.estaBloqueado('ana'), false);
  assert.equal(limitador.registrarFalha('ana'), true);
  assert.equal(limitador.estaBloqueado('ana'), true);
  agora += 15 * 60 * 1000 - 1;
  assert.equal(limitador.estaBloqueado('ana'), true);
  agora += 2;
  assert.equal(limitador.estaBloqueado('ana'), false);
  limitador.registrarFalha('bia');
  limitador.limpar('bia');
  for (let i = 0; i < 4; i += 1) limitador.registrarFalha('bia');
  assert.equal(limitador.estaBloqueado('bia'), false);
});

test('limitador: memória limitada (descarta as chaves mais antigas)', () => {
  const limitador = new LimitadorDeFalhas({ maximoDeChaves: 3 });
  ['a', 'b', 'c', 'd'].forEach((chave) => limitador.registrarFalha(chave));
  assert.equal(limitador.registros.size, 3);
  assert.equal(limitador.registros.has('a'), false);
});

test('senha nova exige 12+ caracteres; login novo segue o padrão', () => {
  assert.throws(() => exigirSenhaNova('curta'), /entre 12 e 200/);
  assert.throws(() => exigirSenhaNova('            '), /entre 12/);
  assert.throws(() => exigirSenhaNova(undefined));
  assert.doesNotThrow(() => exigirSenhaNova('doze-chars-ok'));
  assert.doesNotThrow(() => exigirLoginNovo('ana.admin'));
  for (const ruim of ['ab', 'Ana', 'com espaço', '../x', '', null]) assert.throws(() => exigirLoginNovo(ruim), String(ruim));
});

test('sessões em memória: ids aleatórios, TTL ocioso e absoluto, destruir devolve a sessão', () => {
  let agora = 0;
  const expiradas = [];
  const sessoes = new SessoesEmMemoria({ agora: () => agora, aoExpirar: (s) => expiradas.push(s.handleDaWallet) });
  const a = sessoes.criar({ intervenienteId: '1', handleDaWallet: 'ha' });
  const b = sessoes.criar({ intervenienteId: '2', handleDaWallet: 'hb' });
  assert.match(a.id, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a.id, b.id);
  agora += 29 * 60 * 1000;
  assert.ok(sessoes.obter(a.id));
  agora += 29 * 60 * 1000;
  assert.ok(sessoes.obter(a.id), 'renovada');
  assert.equal(sessoes.obter(b.id), null, 'b ficou ociosa');
  assert.deepEqual(expiradas, ['hb']);
  assert.equal(sessoes.destruir(a.id).handleDaWallet, 'ha');
  assert.equal(sessoes.destruir(a.id), null);
  assert.equal(sessoes.obter(undefined), null);
  const c = sessoes.criar({ intervenienteId: '3', handleDaWallet: 'hc' });
  for (let i = 0; i < 19; i += 1) { agora += 25 * 60 * 1000; assert.ok(sessoes.obter(c.id)); }
  agora += 25 * 60 * 1000;
  assert.equal(sessoes.obter(c.id), null, 'teto absoluto de 8 h');
});

test('hash de senha: formato scrypt autodescritivo, salt único, confere e rejeita', async () => {
  const parametros = { n: 1024, r: 8, p: 1 };
  const h1 = await gerarHashDeSenha('uma-senha-bem-longa', parametros);
  const h2 = await gerarHashDeSenha('uma-senha-bem-longa', parametros);
  assert.match(h1, /^scrypt\$1024\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.notEqual(h1, h2);
  assert.equal(await conferirSenha('uma-senha-bem-longa', h1), true);
  assert.equal(await conferirSenha('uma-senha-bem-longa!', h1), false);
  assert.equal(await conferirSenha('x', 'lixo'), false);
  assert.equal(await conferirSenha('x', null), false);
  assert.ok(h1.length <= 255, 'cabe em senha_hash VARCHAR(255)');
});

test('auditoria: hash do registro encadeia o anterior e muda com qualquer campo', () => {
  const campos = { acao: 'LOGIN_OK', entidade: 'interveniente', registro_id: 1, interveniente_id: 1, data_hora: formatarInstante(new Date('2027-01-15T08:00:00.123Z')), ip: '127.0.0.1', user_agent: null };
  const genese = '0'.repeat(64);
  const h1 = calcularHashDoRegistro(genese, campos);
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.equal(campos.data_hora, '2027-01-15 08:00:00.123000');
  assert.notEqual(calcularHashDoRegistro(genese, { ...campos, acao: 'LOGOUT' }), h1);
  assert.notEqual(calcularHashDoRegistro(h1, campos), h1);
  assert.equal(calcularHashDoRegistro(genese, campos), h1, 'determinístico');
});

test('configuração exige tokens de serviço fortes e usa loopback', () => {
  const tokens = { WALLET_SERVICE_TOKEN: 'a'.repeat(32), GATEWAY_SERVICE_TOKEN: 'b'.repeat(32), GATEWAY_CA_CERT: '/x/ca.pem' };
  const config = lerConfig(tokens);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.cookieSeguro, false);
  assert.match(config.wallet.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.throws(() => lerConfig({ ...tokens, WALLET_SERVICE_TOKEN: 'curto' }), /WALLET_SERVICE_TOKEN/);
  assert.throws(() => lerConfig({ GATEWAY_SERVICE_TOKEN: 'b'.repeat(32) }), /WALLET_SERVICE_TOKEN/);
  assert.equal(lerConfig({ ...tokens, GATEWAY_PORT: '3001' }).gateway.url, 'https://127.0.0.1:3001');
  assert.equal(config.gateway.caminhoDaCa, '/x/ca.pem');
});

test('o gateway só é acessado por HTTPS e com a CA local do projeto (RNF03)', () => {
  const tokens = { WALLET_SERVICE_TOKEN: 'a'.repeat(32), GATEWAY_SERVICE_TOKEN: 'b'.repeat(32) };
  assert.throws(() => lerConfig(tokens), /GATEWAY_CA_CERT/);
  assert.throws(() => lerConfig({ ...tokens, GATEWAY_CA_CERT: '/x/ca.pem', GATEWAY_URL: 'http://127.0.0.1:3001' }), /https/);
});
