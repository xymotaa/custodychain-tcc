// Autoria: Lucas Barros Mota (2026)
// Rotas de ativo (Fatia 3): coleta pelo gateway, leitura do ativo e do histórico AOP, e o mapeamento dos
// novos códigos CC_* para HTTP (sobre o chaincode real em memória).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ledgerComChaincode, iniciarServidor, harness } = require('../suporte-teste/suporte');

const { gerarIdentidade, assinar, comandoRegistro, comandoAtivacao, criarVcPermissao, operacaoAssinada } = harness;

const ASSET_REF = '3f1c2b7a-8d4e-4a61-9b0c-5e2d7a9f1c44';
const ID_VC = 'urn:uuid:aaaaaaaa-0000-4000-8000-000000000001';
const payload = (extras = {}) => ({ assetRef: ASSET_REF, hashVestigio: 'a'.repeat(64), credencialId: ID_VC, ...extras });

async function comColetor(corpo) {
  const servidor = await iniciarServidor(ledgerComChaincode());
  const admin = gerarIdentidade(harness.DID_ADMIN, harness.KEY_ID_ADMIN);
  await servidor.chamar('POST', '/v2/bootstrap/admin', {
    did: admin.did, verificationMethodId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase,
  });
  const coletor = gerarIdentidade('did:legal:delegate:coletor-gw', 'did:legal:delegate:coletor-gw#key-1');
  const registro = comandoRegistro(coletor, 'did:legal:delegate');
  await servidor.chamar('POST', '/v2/dids/pending', { command: registro, signature: assinar(coletor.privateKey, registro) });
  const ativacao = comandoAtivacao(admin, coletor.did);
  await servidor.chamar('POST', `/v2/dids/${coletor.did}/activate`, { command: ativacao, keyId: admin.keyId, signature: assinar(admin.privateKey, ativacao) });
  const vc = criarVcPermissao(admin, { subjectDid: coletor.did, perfil: 'COLETOR', credentialId: ID_VC });
  assert.equal((await servidor.chamar('POST', '/v2/credenciais/permissao', { credential: vc })).status, 201);
  try {
    await corpo({ servidor, coletor });
  } finally {
    await servidor.fechar();
  }
}

const coleta = (coletor, extras = {}) => operacaoAssinada(coletor, { operation: 'COLETA_REGISTRAR', payload: payload(), ...extras });

test('coleta pelo gateway cria o ativo; GET do ativo e do histórico leem o ledger', async () => {
  await comColetor(async ({ servidor, coletor }) => {
    const operacao = coleta(coletor);
    const registrada = await servidor.chamar('POST', '/v2/operacoes', { operation: operacao });
    assert.equal(registrada.status, 201);
    // C1: o recibo da transação acompanha o operationId.
    assert.equal(registrada.corpo.operationId, operacao.operationId);
    assert.match(registrada.corpo.txId, /^tx\d+$/);
    assert.ok(Number.isInteger(registrada.corpo.bloco) && registrada.corpo.bloco >= 1);

    const ativo = await servidor.chamar('GET', `/v2/ativos/${ASSET_REF}`);
    assert.equal(ativo.status, 200);
    assert.equal(ativo.corpo.estado, 'Coletado');
    assert.equal(ativo.corpo.custodianDid, coletor.did);

    const historico = await servidor.chamar('GET', `/v2/ativos/${ASSET_REF}/historico`);
    assert.equal(historico.status, 200);
    assert.deepEqual(historico.corpo.map((item) => [item.seq, item.operationId]), [[1, operacao.operationId]]);
    assert.equal(historico.corpo[0].txId, registrada.corpo.txId, 'o txId do recibo é o gravado no índice do ledger');

    const sop = await servidor.chamar('GET', `/v2/operacoes/${operacao.operationId}`);
    assert.equal(sop.corpo.operationHashSha256, historico.corpo[0].operationHashSha256);
  });
});

test('o histórico legado por id numérico continua respondendo', async () => {
  await comColetor(async ({ servidor }) => {
    const legado = await servidor.chamar('GET', '/v2/ativos/42/historico');
    assert.equal(legado.status, 200);
    assert.deepEqual(legado.corpo, []);
  });
});

test('novos códigos CC_* viram o status do contrato: 404, 409, 403 e 400', async () => {
  await comColetor(async ({ servidor, coletor }) => {
    const inexistente = await servidor.chamar('GET', '/v2/ativos/00000000-0000-4000-8000-000000000000');
    assert.equal(inexistente.status, 404);
    assert.equal(inexistente.corpo.codigo, 'CC_ATIVO_NAO_ENCONTRADO');

    assert.equal((await servidor.chamar('POST', '/v2/operacoes', { operation: coleta(coletor) })).status, 201);
    const duplicado = await servidor.chamar('POST', '/v2/operacoes', {
      operation: coleta(coletor, { operationId: 'urn:uuid:bbbbbbbb-0000-4000-8000-000000000002' }),
    });
    assert.equal(duplicado.status, 409);
    assert.equal(duplicado.corpo.codigo, 'CC_ATIVO_JA_EXISTE');

    const comTexto = await servidor.chamar('POST', '/v2/operacoes', {
      operation: coleta(coletor, { operationId: 'urn:uuid:bbbbbbbb-0000-4000-8000-000000000003', payload: payload({ descricao: 'texto livre' }) }),
    });
    assert.equal(comTexto.status, 400);
    assert.equal(comTexto.corpo.codigo, 'CC_PAYLOAD_INVALIDO');

    const semVc = await servidor.chamar('POST', '/v2/operacoes', {
      operation: coleta(coletor, {
        operationId: 'urn:uuid:bbbbbbbb-0000-4000-8000-000000000004',
        payload: payload({ assetRef: '11111111-1111-4111-8111-111111111111', credencialId: 'urn:uuid:aaaaaaaa-0000-4000-8000-0000000000ff' }),
      }),
    });
    assert.equal(semVc.status, 403);
    assert.equal(semVc.corpo.codigo, 'CC_NAO_AUTORIZADO');
  });
});

test('assetRef malformado é recusado pelo gateway sem tocar o ledger', async () => {
  await comColetor(async ({ servidor }) => {
    assert.equal((await servidor.chamar('GET', '/v2/ativos/RE-2026-0001')).status, 400);
    assert.equal((await servidor.chamar('GET', '/v2/ativos/..%2Fx')).status, 400);
    assert.equal((await servidor.chamar('GET', '/v2/ativos/RE-2026-0001/historico')).status, 400);
  });
});
