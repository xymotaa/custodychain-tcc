// Autoria: Lucas Barros Mota (2026)
// Rotas do gateway sobre o chaincode real em memória: fluxo de identidade, VC, operação, e o
// mapeamento CC_* -> status HTTP.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ledgerComChaincode, iniciarServidor, harness } = require('../suporte-teste/suporte');
const { traduzirErro, STATUS_POR_CODIGO_CC } = require('../src/erros');

const { gerarIdentidade, assinar, comandoRegistro, comandoAtivacao, criarVcPermissao, operacaoAssinada } = harness;

async function comAdmin(corpo) {
  const ledger = ledgerComChaincode();
  const servidor = await iniciarServidor(ledger);
  const admin = gerarIdentidade(harness.DID_ADMIN, harness.KEY_ID_ADMIN);
  const bootstrap = await servidor.chamar('POST', '/v2/bootstrap/admin', {
    did: admin.did, verificationMethodId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase,
  });
  assert.equal(bootstrap.status, 201);
  try {
    await corpo({ ledger, servidor, admin });
  } finally {
    await servidor.fechar();
  }
}

/** `numero` (2 dígitos) diferencia os commandId quando o mesmo teste registra mais de um titular. */
async function registrarEAtivarPeloGateway(servidor, admin, titular, metodoDid, numero = null) {
  const idComando = (base) => (numero === null ? {} : { commandId: `${base.slice(0, -2)}${numero}` });
  const registro = comandoRegistro(titular, metodoDid, idComando('urn:uuid:11111111-1111-1111-1111-111111111111'));
  const pendente = await servidor.chamar('POST', '/v2/dids/pending', { command: registro, signature: assinar(titular.privateKey, registro) });
  assert.equal(pendente.status, 201);
  const ativacao = comandoAtivacao(admin, titular.did, idComando('urn:uuid:33333333-3333-3333-3333-333333333333'));
  const ativo = await servidor.chamar('POST', `/v2/dids/${titular.did}/activate`, {
    command: ativacao, keyId: admin.keyId, signature: assinar(admin.privateKey, ativacao),
  });
  assert.equal(ativo.status, 200);
  return ativo.corpo;
}

test('fluxo completo: bootstrap, resolução, registro pendente, ativação, VC, operação e histórico', async () => {
  await comAdmin(async ({ servidor, admin }) => {
    const resolvido = await servidor.chamar('GET', `/v2/dids/${admin.did}`);
    assert.equal(resolvido.status, 200);
    assert.equal(resolvido.corpo.status, 'ATIVO');
    assert.deepEqual((await servidor.chamar('GET', '/v2/governanca/identidades')).corpo.activeAdminDids, [admin.did]);

    const perito = gerarIdentidade('did:legal:expert:perito-gw', 'did:legal:expert:perito-gw#key-1');
    const ativo = await registrarEAtivarPeloGateway(servidor, admin, perito, 'did:legal:expert');
    assert.equal(ativo.status, 'ATIVO');

    const vc = criarVcPermissao(admin, {
      subjectDid: perito.did, perfil: 'PERITO', credentialId: 'urn:uuid:55555555-5555-5555-5555-555555555556',
      authorization: { processoId: '10', assetId: '42', operations: ['LAUDO_EMITIR'] },
    });
    const emitida = await servidor.chamar('POST', '/v2/credenciais/permissao', { credential: vc });
    assert.equal(emitida.status, 201);
    assert.equal(emitida.corpo.credencialId, vc.id);
    assert.equal((await servidor.chamar('GET', `/v2/credenciais/${vc.id}`)).corpo.perfil, 'PERITO');
    assert.deepEqual((await servidor.chamar('GET', `/v2/credenciais/${vc.id}/verificar`)).corpo, { valido: true, motivo: null });

    const coletor = gerarIdentidade('did:legal:delegate:coletor-gw', 'did:legal:delegate:coletor-gw#key-1');
    await registrarEAtivarPeloGateway(servidor, admin, coletor, 'did:legal:delegate', '22');
    const vcColetor = criarVcPermissao(admin, { subjectDid: coletor.did, perfil: 'COLETOR', credentialId: harness.CREDENCIAL_PADRAO });
    assert.equal((await servidor.chamar('POST', '/v2/credenciais/permissao', { credential: vcColetor })).status, 201);
    const operacao = operacaoAssinada(coletor);
    const registrada = await servidor.chamar('POST', '/v2/operacoes', { operation: operacao });
    assert.equal(registrada.status, 201);
    assert.equal(registrada.corpo.operationId, operacao.operationId);
    assert.equal((await servidor.chamar('GET', `/v2/operacoes/${operacao.operationId}`)).corpo.formato, 'SIGNED_OPERATION_V1');
    const historico = (await servidor.chamar('GET', `/v2/ativos/${harness.ASSET_REF_PADRAO}/historico`)).corpo;
    assert.deepEqual(historico.map((item) => item.operationId), [operacao.operationId]);

    const revogacao = {
      type: 'CustodyChainCredentialRevocation', version: 1, commandId: 'urn:uuid:66666666-6666-6666-6666-666666666666',
      credentialId: vc.id, issuerDid: admin.did, audience: 'custodychain-ledger',
      issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    };
    const revogada = await servidor.chamar('POST', `/v2/credenciais/${vc.id}/revogar`, {
      command: revogacao, keyId: admin.keyId, signature: assinar(admin.privateKey, revogacao),
    });
    assert.equal(revogada.status, 200);
    assert.equal((await servidor.chamar('GET', `/v2/credenciais/${vc.id}/verificar`)).corpo.valido, false);
  });
});

test('revogação de DID e rotação passam pelo gateway com as provas verificadas', async () => {
  await comAdmin(async ({ servidor, admin }) => {
    const atual = gerarIdentidade('did:legal:custodian:rot-gw', 'did:legal:custodian:rot-gw#key-1');
    const nova = gerarIdentidade('did:legal:custodian:rot-gw', 'did:legal:custodian:rot-gw#key-2');
    await registrarEAtivarPeloGateway(servidor, admin, atual, 'did:legal:custodian');
    const rotacao = {
      type: 'CustodyChainDidKeyRotation', version: 1, commandId: 'urn:uuid:12121212-1212-1212-1212-121212121212',
      subjectDid: atual.did, expectedDocumentVersion: 2, currentKeyId: atual.keyId,
      newVerificationMethod: { id: nova.keyId, type: 'Multikey', controller: atual.did, publicKeyMultibase: nova.publicKeyMultibase },
      algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1', audience: 'custodychain-ledger',
      issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z', nonce: '0123456789abcdefghijkl',
    };
    const semPosse = await servidor.chamar('POST', `/v2/dids/${atual.did}/rotate-key`, {
      command: rotacao,
      currentKeyProof: { keyId: atual.keyId, signature: assinar(atual.privateKey, rotacao) },
      newKeyProof: { keyId: nova.keyId, signature: assinar(atual.privateKey, rotacao) },
    });
    assert.equal(semPosse.status, 400);
    assert.equal(semPosse.corpo.codigo, 'GW_REQUISICAO_INVALIDA');
    const ok = await servidor.chamar('POST', `/v2/dids/${atual.did}/rotate-key`, {
      command: rotacao,
      currentKeyProof: { keyId: atual.keyId, signature: assinar(atual.privateKey, rotacao) },
      newKeyProof: { keyId: nova.keyId, signature: assinar(nova.privateKey, rotacao) },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.corpo.keySequence, 2);

    const revogacao = {
      type: 'CustodyChainDidRevocation', version: 1, commandId: 'urn:uuid:abababab-1111-1111-1111-111111111111',
      actorDid: admin.did, subjectDid: atual.did, expectedDocumentVersion: 3, expectedGovernanceRevision: 1,
      reason: 'ADMINISTRATIVE_REVOCATION', algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1',
      audience: 'custodychain-ledger', issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
      nonce: 'abcdefghijklmnopqrstuvwx',
    };
    const revogado = await servidor.chamar('POST', `/v2/dids/${atual.did}/revocations`, {
      command: revogacao, keyId: admin.keyId, signature: assinar(admin.privateKey, revogacao),
    });
    assert.equal(revogado.status, 200);
    assert.equal(revogado.corpo.status, 'REVOGADO');
  });
});

test('erros do chaincode viram o status do código CC_*: 404, 409, 403 e 400', async () => {
  await comAdmin(async ({ servidor, admin }) => {
    const naoEncontrado = await servidor.chamar('GET', '/v2/dids/did:legal:expert:nao-existe');
    assert.equal(naoEncontrado.status, 404);
    assert.equal(naoEncontrado.corpo.codigo, 'CC_DID_NAO_ENCONTRADO');

    const duploBootstrap = await servidor.chamar('POST', '/v2/bootstrap/admin', {
      did: admin.did, verificationMethodId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase,
    });
    assert.equal(duploBootstrap.status, 409);
    assert.equal(duploBootstrap.corpo.codigo, 'CC_BOOTSTRAP_CONCLUIDO');
    assert.ok(!('stack' in duploBootstrap.corpo));

    const credencialInexistente = await servidor.chamar('GET', '/v2/credenciais/urn:uuid:00000000-0000-0000-0000-000000000000');
    assert.equal(credencialInexistente.status, 404);
    assert.equal(credencialInexistente.corpo.codigo, 'CC_CREDENCIAL_NAO_ENCONTRADA');

    const outro = gerarIdentidade('did:legal:admin:outro-admin', 'did:legal:admin:outro-admin#auth-1');
    const argumentoInvalido = await servidor.chamar('POST', '/v2/bootstrap/admin', {
      did: 'did:legal:expert:nao-admin', verificationMethodId: outro.keyId, publicKeyMultibase: outro.publicKeyMultibase,
    });
    assert.equal(argumentoInvalido.status, 400);
    assert.equal(argumentoInvalido.corpo.codigo, 'CC_ARGUMENTO_INVALIDO');
  });
});

test('MSP errado no chaincode vira 403', async () => {
  const ledger = ledgerComChaincode(harness.contexto('Org2MSP'));
  const servidor = await iniciarServidor(ledger);
  try {
    const admin = gerarIdentidade(harness.DID_ADMIN, harness.KEY_ID_ADMIN);
    const resposta = await servidor.chamar('POST', '/v2/bootstrap/admin', {
      did: admin.did, verificationMethodId: admin.keyId, publicKeyMultibase: admin.publicKeyMultibase,
    });
    assert.equal(resposta.status, 403);
    assert.equal(resposta.corpo.codigo, 'CC_MSP_NAO_AUTORIZADO');
  } finally {
    await servidor.fechar();
  }
});

test('validação no gateway: assinatura inválida, comando sem tipo e parâmetros malformados não chegam ao ledger', async () => {
  await comAdmin(async ({ servidor, admin }) => {
    const titular = gerarIdentidade('did:legal:expert:valida-gw', 'did:legal:expert:valida-gw#key-1');
    const registro = comandoRegistro(titular, 'did:legal:expert');
    const outraChave = gerarIdentidade(titular.did, titular.keyId);
    const forjado = await servidor.chamar('POST', '/v2/dids/pending', { command: registro, signature: assinar(outraChave.privateKey, registro) });
    assert.equal(forjado.status, 400);
    assert.equal(forjado.corpo.codigo, 'GW_REQUISICAO_INVALIDA');

    assert.equal((await servidor.chamar('POST', '/v2/dids/pending', { command: { type: 'x' }, signature: 'y' })).status, 400);
    assert.equal((await servidor.chamar('GET', '/v2/dids/..%2Fsegredo')).status, 400);
    assert.equal((await servidor.chamar('GET', '/v2/ativos/abc/historico')).status, 400);
    assert.equal((await servidor.chamar('POST', '/v2/operacoes', { operation: { ...operacaoAssinada(admin), payload: { x: 1.5 } } })).status, 400);

    const corpoQuebrado = await fetch(`${servidor.base}/v2/operacoes`, {
      method: 'POST', headers: { authorization: `Bearer ${'t'.repeat(40)}`, 'content-type': 'application/json' }, body: '{quebrado',
    });
    assert.equal(corpoQuebrado.status, 400);
  });
});

test('operação idempotente passa pelo gateway; conteúdo diferente com o mesmo id devolve 409', async () => {
  await comAdmin(async ({ servidor, admin }) => {
    const coletor = gerarIdentidade('did:legal:delegate:op-gw', 'did:legal:delegate:op-gw#key-1');
    await registrarEAtivarPeloGateway(servidor, admin, coletor, 'did:legal:delegate');
    await servidor.chamar('POST', '/v2/credenciais/permissao', {
      credential: criarVcPermissao(admin, { subjectDid: coletor.did, perfil: 'COLETOR', credentialId: harness.CREDENCIAL_PADRAO }),
    });
    const operacao = operacaoAssinada(coletor);
    assert.equal((await servidor.chamar('POST', '/v2/operacoes', { operation: operacao })).status, 201);
    assert.equal((await servidor.chamar('POST', '/v2/operacoes', { operation: operacao })).status, 201);
    const alterada = operacaoAssinada(coletor, { payload: { ...operacao.payload, hashVestigio: 'c'.repeat(64) } });
    const conflito = await servidor.chamar('POST', '/v2/operacoes', { operation: alterada });
    assert.equal(conflito.status, 409);
    assert.equal(conflito.corpo.codigo, 'CC_CONFLITO_IDEMPOTENCIA');
  });
});

test('operação desconhecida é recusada pelo gateway antes de qualquer transação (CC_OPERACAO_DESCONHECIDA, 400)', async () => {
  const ledger = ledgerComChaincode();
  const servidor = await iniciarServidor(ledger);
  try {
    const coletor = gerarIdentidade('did:legal:delegate:desconhecida-gw', 'did:legal:delegate:desconhecida-gw#key-1');
    const submetidas = [];
    const original = ledger.submeter;
    ledger.submeter = (...argumentos) => { submetidas.push(argumentos[0]); return original(...argumentos); };
    for (const operation of ['LACRE_ROMPER', 'AMOSTRA_CONSUMIR', 'OPERACAO_QUALQUER']) {
      const resposta = await servidor.chamar('POST', '/v2/operacoes', { operation: operacaoAssinada(coletor, { operation }) });
      assert.equal(resposta.status, 400);
      assert.equal(resposta.corpo.codigo, 'CC_OPERACAO_DESCONHECIDA');
    }
    assert.deepEqual(submetidas, []);
  } finally {
    await servidor.fechar();
  }
});

test('as operações de destinação da etapa 2 (determinar, executar, revogar) passam pelo gateway: não são CC_OPERACAO_DESCONHECIDA e chegam ao chaincode', async () => {
  const ledger = ledgerComChaincode();
  const servidor = await iniciarServidor(ledger);
  try {
    const autor = gerarIdentidade('did:legal:delegate:destinacao-gw', 'did:legal:delegate:destinacao-gw#key-1');
    for (const operation of ['DESTINACAO_DETERMINAR', 'DESTINACAO_EXECUTAR', 'DESTINACAO_REVOGAR']) {
      const resposta = await servidor.chamar('POST', '/v2/operacoes', { operation: operacaoAssinada(autor, { operation }) });
      // O chaincode (e não o gateway) recusa: o DID nem existe neste cenário. O que importa é a operação ser conhecida.
      assert.notEqual(resposta.corpo.codigo, 'CC_OPERACAO_DESCONHECIDA', operation);
    }
  } finally {
    await servidor.fechar();
  }
});

test('traduzirErro: mapeia por código (inclusive no formato details do Fabric), ignora texto solto e esconde falhas internas', () => {
  const doFabric = { details: [{ address: 'peer0', message: 'transaction returned with failure: Error: CC_DID_NAO_ENCONTRADO: DID não encontrado: x' }] };
  assert.deepEqual(traduzirErro(doFabric), { status: 404, corpo: { codigo: 'CC_DID_NAO_ENCONTRADO', mensagem: 'DID não encontrado: x' } });
  assert.equal(traduzirErro({ details: 'CC_CONFLITO_IDEMPOTENCIA: x' }).status, 409);

  // Texto que o mapeamento antigo (por trecho) tratava como 404/409 não pode mais decidir o status.
  assert.equal(traduzirErro(new Error('não encontrado já existe inválid')).status, 502);
  assert.equal(traduzirErro(new Error('CC_CODIGO_QUE_NAO_EXISTE: x')).status, 502);

  const interno = traduzirErro(new Error('connect ECONNREFUSED 10.0.0.9:7051 senha=abc'));
  assert.equal(interno.status, 502);
  assert.equal(interno.corpo.codigo, 'GW_LEDGER_INDISPONIVEL');
  assert.doesNotMatch(JSON.stringify(interno.corpo), /ECONNREFUSED|senha/);
});

test('todo código do contrato compartilhado tem status válido e é o que o chaincode declara', () => {
  const { codigos } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'chaincode-error-codes.json'), 'utf8'));
  assert.deepEqual(STATUS_POR_CODIGO_CC, codigos);
  for (const [codigo, status] of Object.entries(codigos)) {
    assert.match(codigo, /^CC_[A-Z0-9_]+$/);
    assert.ok(Number.isInteger(status) && status >= 400 && status <= 599, codigo);
  }
});
