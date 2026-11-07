// Autoria: Lucas Barros Mota (2026)
// RNF03: o gateway só fala HTTPS, com certificado da CA local. Certificados temporários e descartáveis.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const { criarApp, criarServidorHttps } = require('../src/app');
const { lerConfig, validarConfig } = require('../src/config');
const { ledgerComChaincode, TOKEN_DE_TESTE } = require('../suporte-teste/suporte');
const { criarCertificadosDeTeste } = require('../suporte-teste/certificados');

function pedir(modulo, opcoes) {
  return new Promise((resolver, rejeitar) => {
    const requisicao = modulo.request({ host: '127.0.0.1', ...opcoes }, (resposta) => {
      const pedacos = [];
      resposta.on('data', (p) => pedacos.push(p));
      resposta.on('end', () => resolver({ status: resposta.statusCode, corpo: Buffer.concat(pedacos).toString('utf8') }));
    });
    requisicao.on('error', rejeitar);
    requisicao.end();
  });
}

async function comServidorTls(corpo) {
  const certificados = criarCertificadosDeTeste(2);
  const [certa, outra] = certificados.pares;
  const app = criarApp({ ledger: ledgerComChaincode(), serviceToken: TOKEN_DE_TESTE, registrarErro: () => {} });
  const servidor = criarServidorHttps(app, { certificado: certa.certificado, chave: certa.chave });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  try {
    await corpo({ porta: servidor.address().port, caCerta: fs.readFileSync(certa.ca), caErrada: fs.readFileSync(outra.ca) });
  } finally {
    await new Promise((resolver) => servidor.close(resolver));
    certificados.limpar();
  }
}

test('HTTPS funciona com a CA certa e o token de serviço continua exigido', async () => {
  await comServidorTls(async ({ porta, caCerta }) => {
    const autorizado = await pedir(https, { port: porta, path: '/v2/governanca/identidades', ca: caCerta, headers: { authorization: `Bearer ${TOKEN_DE_TESTE}` } });
    assert.notEqual(autorizado.status, 401);
    const semToken = await pedir(https, { port: porta, path: '/v2/governanca/identidades', ca: caCerta });
    assert.equal(semToken.status, 401);
    assert.equal(JSON.parse(semToken.corpo).codigo, 'GW_NAO_AUTENTICADO');
  });
});

test('falha com a CA errada e com o certificado não confiável', async () => {
  await comServidorTls(async ({ porta, caErrada }) => {
    await assert.rejects(pedir(https, { port: porta, path: '/saude', ca: caErrada }), /unable to verify|self-signed|certificate/i);
    await assert.rejects(pedir(https, { port: porta, path: '/saude' }), /unable to verify|self-signed|certificate/i);
  });
});

test('HTTP puro não é atendido na porta TLS', async () => {
  await comServidorTls(async ({ porta }) => {
    await assert.rejects(pedir(http, { port: porta, path: '/saude' }), /socket hang up|ECONNRESET|parse/i);
  });
});

test('a configuração exige certificado e chave do servidor (só HTTPS)', () => {
  const base = { GATEWAY_SERVICE_TOKEN: 'g'.repeat(40) };
  assert.throws(() => validarConfig(lerConfig(base)), /GATEWAY_TLS_CERT/);
  assert.throws(() => validarConfig(lerConfig({ ...base, GATEWAY_TLS_CERT: '/x/c.pem' })), /GATEWAY_TLS_KEY/);
  assert.doesNotThrow(() => validarConfig(lerConfig({ ...base, GATEWAY_TLS_CERT: '/x/c.pem', GATEWAY_TLS_KEY: '/x/k.pem' })));
});

test('o gateway não usa app.listen em HTTP nem desliga a validação de certificado', () => {
  const fonte = fs.readFileSync(require.resolve('../src/app'), 'utf8');
  assert.ok(!/app\.listen\(/.test(fonte));
  assert.ok(!/rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/.test(fonte));
});
