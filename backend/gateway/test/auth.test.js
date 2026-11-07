// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): autenticação de serviço do gateway; acrescenta ausência de CORS
// e as garantias de configuração.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ledgerComChaincode, iniciarServidor, TOKEN_DE_TESTE } = require('../suporte-teste/suporte');
const { tokenConfere } = require('../src/app');
const { lerConfig, validarConfig } = require('../src/config');

test('tokenConfere aceita só o token exato e rejeita vazio, prefixo e tamanho diferente', () => {
  assert.equal(tokenConfere(TOKEN_DE_TESTE, TOKEN_DE_TESTE), true);
  assert.equal(tokenConfere('', TOKEN_DE_TESTE), false);
  assert.equal(tokenConfere(TOKEN_DE_TESTE.slice(0, -1), TOKEN_DE_TESTE), false);
  assert.equal(tokenConfere(`${TOKEN_DE_TESTE}x`, TOKEN_DE_TESTE), false);
  assert.equal(tokenConfere('qualquer', ''), false);
});

test('rotas exigem token de serviço; /saude é pública e não vaza segredo', async () => {
  const servidor = await iniciarServidor(ledgerComChaincode());
  try {
    const saude = await servidor.chamar('GET', '/saude', undefined, { authorization: '' });
    assert.equal(saude.status, 200);
    assert.deepEqual(Object.keys(saude.corpo).sort(), ['mspId', 'status']);

    for (const authorization of ['', 'Bearer ', 'Bearer errado', 'Basic abc', TOKEN_DE_TESTE]) {
      const resposta = await servidor.chamar('GET', '/v2/governanca/identidades', undefined, { authorization });
      assert.equal(resposta.status, 401, `authorization="${authorization}"`);
      assert.equal(resposta.corpo.codigo, 'GW_NAO_AUTENTICADO');
    }
    const semTokenComCorpoRuim = await fetch(`${servidor.base}/v2/bootstrap/admin`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{quebrado',
    });
    assert.equal(semTokenComCorpoRuim.status, 401, 'autentica antes de interpretar o corpo');
  } finally {
    await servidor.fechar();
  }
});

test('não há CORS: nenhuma resposta traz Access-Control-* e o preflight não é atendido', async () => {
  const servidor = await iniciarServidor(ledgerComChaincode());
  try {
    const resposta = await fetch(`${servidor.base}/saude`, { headers: { origin: 'http://localhost:5173' } });
    assert.equal(resposta.headers.get('access-control-allow-origin'), null);
    const preflight = await fetch(`${servidor.base}/v2/dids/x`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'GET' },
    });
    assert.equal(preflight.headers.get('access-control-allow-origin'), null);
    assert.equal(preflight.status, 401);
  } finally {
    await servidor.fechar();
  }
});

test('POST sem application/json é recusado e rotas legadas do Loffi não existem', async () => {
  const servidor = await iniciarServidor(ledgerComChaincode());
  try {
    const texto = await fetch(`${servidor.base}/v2/bootstrap/admin`, {
      method: 'POST', headers: { authorization: `Bearer ${TOKEN_DE_TESTE}`, 'content-type': 'text/plain' }, body: 'x',
    });
    assert.equal(texto.status, 415);
    for (const [metodo, rota] of [['POST', '/transferAsset'], ['POST', '/asset'], ['GET', '/assets'], ['PUT', '/asset/1'], ['POST', '/dids']]) {
      const resposta = await servidor.chamar(metodo, rota, metodo === 'GET' ? undefined : {});
      assert.equal(resposta.status, 404, `${metodo} ${rota}`);
    }
  } finally {
    await servidor.fechar();
  }
});

test('configuração: exige token forte, MSP Org1MSP e escuta em loopback por padrão', () => {
  const tls = { GATEWAY_TLS_CERT: '/x/cert.pem', GATEWAY_TLS_KEY: '/x/chave.pem' };
  const com = (extras) => lerConfig({ GATEWAY_SERVICE_TOKEN: 'a'.repeat(32), ...tls, ...extras });
  const base = com({});
  assert.equal(base.host, '127.0.0.1');
  assert.doesNotThrow(() => validarConfig(base));
  assert.throws(() => validarConfig(lerConfig(tls)), /GATEWAY_SERVICE_TOKEN/);
  assert.throws(() => validarConfig(lerConfig({ GATEWAY_SERVICE_TOKEN: 'curto', ...tls })), /GATEWAY_SERVICE_TOKEN/);
  assert.throws(() => validarConfig(com({ MSP_ID: 'Org2MSP' })), /Org1MSP/);
  assert.throws(() => validarConfig(com({ GATEWAY_PORT: '0' })), /GATEWAY_PORT/);
  assert.equal(lerConfig({ GATEWAY_PORT: '3001' }).port, 3001);
});

test('o código-fonte não importa cors nem registra o token de serviço', () => {
  const pasta = path.join(__dirname, '..', 'src');
  for (const arquivo of fs.readdirSync(pasta)) {
    const fonte = fs.readFileSync(path.join(pasta, arquivo), 'utf8');
    assert.doesNotMatch(fonte, /require\(['"]cors['"]\)/, arquivo);
    assert.doesNotMatch(fonte, /console\.\w+\([^)]*serviceToken/, arquivo);
  }
});
