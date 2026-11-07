// Autoria: Lucas Barros Mota (2026)
// Clientes dos serviços internos: a outbox reenvia os BYTES gravados, sem reserializar, na rota do tipo.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarClienteDeServico, ErroDeServico } = require('../src/infra/clienteDeServico');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { criarClienteDaWallet } = require('../src/infra/clienteDaWallet');
const { criarFetchComCa } = require('../src/infra/fetchHttps');

const BYTES = '{"b": 2,\n "a":   1}';

function fetchGravador(status = 200, corpo = { ok: true }) {
  const chamadas = [];
  const fetchImpl = async (url, opcoes) => {
    chamadas.push({ url, ...opcoes });
    return { ok: status < 400, status, text: async () => JSON.stringify(corpo) };
  };
  return { chamadas, fetchImpl };
}

test('publicar envia os bytes exatos do envelope na rota do tipo, com o DID do agregado na URL', async () => {
  const { chamadas, fetchImpl } = fetchGravador();
  const gateway = criarClienteDoGateway({ url: 'http://gw:3001/', token: 't'.repeat(40), fetchImpl });
  const did = 'did:legal:expert:abc';
  const casos = [
    ['DID_REGISTRO', '/v2/dids/pending'],
    ['DID_ATIVACAO', `/v2/dids/${encodeURIComponent(did)}/activate`],
    ['DID_ROTACAO', `/v2/dids/${encodeURIComponent(did)}/rotate-key`],
    ['VC_PERMISSAO', '/v2/credenciais/permissao'],
    ['OPERACAO_ASSINADA', '/v2/operacoes'],
  ];
  for (const [tipoEnvelope, caminho] of casos) {
    await gateway.publicar({ tipoEnvelope, agregadoId: did, envelopeJson: BYTES });
    const chamada = chamadas.at(-1);
    assert.equal(chamada.url, `http://gw:3001${caminho}`, tipoEnvelope);
    assert.equal(chamada.method, 'POST');
    assert.equal(chamada.body, BYTES, 'sem JSON.stringify de novo');
    assert.equal(chamada.headers['content-type'], 'application/json');
    assert.equal(chamada.headers.authorization, `Bearer ${'t'.repeat(40)}`);
  }
  assert.throws(() => gateway.publicar({ tipoEnvelope: 'INEXISTENTE', agregadoId: did, envelopeJson: BYTES }), /sem rota/);
});

test('leituras de ativo e operação do ledger usam GET autenticado nas rotas da Fatia 3', async () => {
  const { chamadas, fetchImpl } = fetchGravador(200, []);
  const gateway = criarClienteDoGateway({ url: 'http://gw:3001', token: 't'.repeat(40), fetchImpl });
  const assetRef = '3f1c2b7a-8d4e-4a61-9b0c-5e2d7a9f1c44';
  await gateway.lerAtivo(assetRef);
  await gateway.historicoDoAtivo(assetRef);
  await gateway.obterOperacao('urn:uuid:11111111-1111-1111-1111-111111111111');
  assert.deepEqual(chamadas.map((c) => [c.method, c.url]), [
    ['GET', `http://gw:3001/v2/ativos/${assetRef}`],
    ['GET', `http://gw:3001/v2/ativos/${assetRef}/historico`],
    ['GET', `http://gw:3001/v2/operacoes/${encodeURIComponent('urn:uuid:11111111-1111-1111-1111-111111111111')}`],
  ]);
  assert.ok(chamadas.every((c) => c.body === undefined && c.headers.authorization === `Bearer ${'t'.repeat(40)}`));
});

test('erro do gateway vira ErroDeServico com status e código CC_*', async () => {
  const { fetchImpl } = fetchGravador(409, { codigo: 'CC_ESTADO_INVALIDO', mensagem: 'DID não está pendente' });
  const gateway = criarClienteDoGateway({ url: 'http://gw', token: 't'.repeat(40), fetchImpl });
  await assert.rejects(gateway.publicar({ tipoEnvelope: 'DID_ATIVACAO', agregadoId: 'did:legal:expert:abc', envelopeJson: BYTES }),
    (erro) => erro instanceof ErroDeServico && erro.status === 409 && erro.codigo === 'CC_ESTADO_INVALIDO');
});

test('o corpo JSON das demais chamadas continua sendo serializado normalmente', async () => {
  const { chamadas, fetchImpl } = fetchGravador();
  const chamar = criarClienteDeServico({ nome: 'x', url: 'http://x', token: 'k', fetchImpl });
  await chamar('POST', '/a', { b: 1 });
  await chamar('GET', '/b');
  assert.equal(chamadas[0].body, '{"b":1}');
  assert.equal(chamadas[1].body, undefined);
  assert.equal(chamadas[1].headers['content-type'], undefined);
});

test('o cliente da wallet expõe a prova de posse e os passos da rotação sem nenhuma exportação de chave', async () => {
  const { chamadas, fetchImpl } = fetchGravador();
  const carteira = criarClienteDaWallet({ url: 'http://w', token: 'k', fetchImpl });
  await carteira.assinarRegistroDeDid({ did: 'did:legal:expert:abc', senha: 'segredo', comando: { a: 1 } });
  await carteira.prepararRotacao('H', { senha: 'nova' });
  await carteira.assinarRotacao('H', { c: 1 });
  await carteira.confirmarRotacao({ did: 'did:legal:expert:abc', keyId: 'did:legal:expert:abc#key-2', publicKeyMultibase: 'zPub' });
  assert.deepEqual(chamadas.map((c) => c.url.replace('http://w', '')), [
    '/v1/identities/did%3Alegal%3Aexpert%3Aabc/registration-proof',
    '/v1/sessions/H/rotation-candidate',
    '/v1/sessions/H/sign-rotation',
    '/v1/identities/did%3Alegal%3Aexpert%3Aabc/rotation-commit',
  ]);
  assert.deepEqual(Object.keys(carteira).filter((nome) => /export|privat|key$/i.test(nome)), []);
});

test('TLS: o cliente do gateway valida o certificado com a CA local; CA errada e HTTP puro falham; o token continua exigido', async () => {
  const fs = require('node:fs');
  const { criarApp, criarServidorHttps } = require('../../gateway/src/app');
  const { ledgerComChaincode, TOKEN_DE_TESTE } = require('../../gateway/suporte-teste/suporte');
  const { criarCertificadosDeTeste } = require('../../gateway/suporte-teste/certificados');
  const certificados = criarCertificadosDeTeste(2);
  const [certa, outra] = certificados.pares;
  const app = criarApp({ ledger: ledgerComChaincode(), serviceToken: TOKEN_DE_TESTE, registrarErro: () => {} });
  const servidor = criarServidorHttps(app, { certificado: certa.certificado, chave: certa.chave });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const porta = servidor.address().port;
  try {
    const url = `https://127.0.0.1:${porta}`;
    const governanca = await criarClienteDeServico({
      nome: 'gateway', url, token: TOKEN_DE_TESTE, fetchImpl: criarFetchComCa(certa.ca),
    })('GET', '/v2/governanca/identidades').catch((erro) => erro);
    assert.ok(!(governanca instanceof ErroDeServico && governanca.status === 0), 'a CA certa conecta (qualquer resposta HTTP serve)');

    const semToken = criarClienteDeServico({ nome: 'gateway', url, token: 'x'.repeat(40), fetchImpl: criarFetchComCa(certa.ca) });
    await assert.rejects(semToken('GET', '/v2/governanca/identidades'), (erro) => erro.status === 401 && erro.codigo === 'GW_NAO_AUTENTICADO');

    const caErrada = criarClienteDeServico({ nome: 'gateway', url, token: TOKEN_DE_TESTE, fetchImpl: criarFetchComCa(outra.ca) });
    await assert.rejects(caErrada('GET', '/saude'), (erro) => erro instanceof ErroDeServico && erro.status === 0);

    const http = criarClienteDeServico({ nome: 'gateway', url: `http://127.0.0.1:${porta}`, token: TOKEN_DE_TESTE, fetchImpl: criarFetchComCa(certa.ca) });
    await assert.rejects(http('GET', '/saude'), (erro) => erro instanceof ErroDeServico && erro.status === 0);

    assert.ok(!/rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/.test(fs.readFileSync(require.resolve('../src/infra/fetchHttps'), 'utf8')));
  } finally {
    await new Promise((resolver) => servidor.close(resolver));
    certificados.limpar();
  }
});
