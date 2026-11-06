// Autoria: Lucas Barros Mota (2026)
// Clientes dos serviços internos: a outbox reenvia os BYTES gravados, sem reserializar, na rota do tipo.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarClienteDeServico, ErroDeServico } = require('../src/infra/clienteDeServico');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { criarClienteDaWallet } = require('../src/infra/clienteDaWallet');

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
