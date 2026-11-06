// Autoria: Lucas Barros Mota (2026)
// Contrato do repositório da outbox (registro_ledger). A MESMA suíte roda contra o banco em memória
// (outbox.test.js) e contra o MySQL real (banco.integration.test.js, opt-in), para o fake não divergir do SQL.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const T0 = new Date('2027-01-15T08:00:00.000Z');
const LEASE_MS = 60 * 1000;
const depois = (ms) => new Date(T0.getTime() + ms);

/** Envelope com espaços e ordem de chaves NÃO canônicos: a outbox precisa devolver exatamente estes bytes. */
const ENVELOPE_BRUTO = '{"zeta": 1,\n  "alfa": [true, null], "texto": "ação"}';

/**
 * @param {object} cfg
 * @param {Function} cfg.test             função `test` do node:test (ou `it` dentro de um describe)
 * @param {() => Promise<{ unidade: object, encerrar?: Function }>} cfg.criarAmbiente  ambiente ISOLADO por teste
 */
function definirContratoDoLedger({ test, criarAmbiente }) {
  async function comAmbiente(corpo) {
    const ambiente = await criarAmbiente();
    try {
      await corpo(ambiente.unidade);
    } finally {
      await ambiente.encerrar?.();
    }
  }

  let sequencia = 0;
  const unico = () => `${Date.now().toString(36)}${(sequencia += 1)}${crypto.randomBytes(3).toString('hex')}`;

  async function criarSolicitante(unidade) {
    const sufixo = unico();
    return unidade.intervenientes.criarGerado({
      perfilCodigo: 'COLETOR', login: `u-${sufixo}`, nome: 'Teste', did: `did:legal:delegate:${sufixo}`, senhaHash: 'hash',
    });
  }

  async function inserir(unidade, solicitanteId, { agregadoId, evento = 'EVENTO#1', envelopeJson = ENVELOPE_BRUTO } = {}) {
    const id = await unidade.ledger.inserirPendente({
      operationId: `urn:uuid:${crypto.randomUUID()}`, tipoEnvelope: 'DID_REGISTRO', envelopeJson,
      hashCanonico: 'a'.repeat(64), comandoJson: '{"x":1}', agregadoId, solicitanteId,
      entidadeOrigem: 'interveniente', registroOrigemId: solicitanteId, evento: `${evento}-${unico()}`,
      expiraEm: depois(10 * 60 * 1000),
    });
    return id;
  }

  const reivindicar = (unidade, instante) => unidade.ledger.reivindicarProxima({ agora: instante, duracaoDoLeaseMs: LEASE_MS });

  test('guarda os bytes exatos do envelope e os campos da operação', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    const id = await inserir(unidade, solicitante, { agregadoId: `did:legal:delegate:${unico()}` });
    const operacao = await reivindicar(unidade, T0);
    assert.equal(operacao.id, id);
    assert.equal(operacao.envelopeJson, ENVELOPE_BRUTO, 'o envelope não pode ser normalizado');
    assert.equal(operacao.solicitanteId, solicitante);
    assert.equal(operacao.estado, 'PROCESSANDO');
    assert.equal(operacao.tentativas, 1);
    assert.match(operacao.leaseToken, /^[0-9a-f]{32}$/);
    assert.equal(operacao.leaseAte.getTime(), T0.getTime() + LEASE_MS);
    assert.equal(operacao.expiraEm.getTime(), depois(10 * 60 * 1000).getTime());
  }));

  test('claim atômico: instâncias concorrentes nunca reivindicam a mesma operação', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    const ids = [];
    for (let i = 0; i < 6; i += 1) ids.push(await inserir(unidade, solicitante, { agregadoId: `did:legal:delegate:${unico()}` }));

    const rodada = await Promise.all(Array.from({ length: 12 }, () => reivindicar(unidade, T0)));
    const reivindicadas = rodada.filter(Boolean).map((operacao) => operacao.id);
    for (let operacao = await reivindicar(unidade, T0); operacao; operacao = await reivindicar(unidade, T0)) {
      reivindicadas.push(operacao.id);
    }
    assert.equal(new Set(reivindicadas).size, reivindicadas.length, 'uma operação foi entregue a duas instâncias');
    assert.deepEqual([...reivindicadas].sort(), [...ids].sort());
  }));

  test('operações do mesmo agregado só andam em ordem; agregados diferentes não se bloqueiam', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    const agregado = `did:legal:delegate:${unico()}`;
    const [a1, a2, a3] = [await inserir(unidade, solicitante, { agregadoId: agregado }),
      await inserir(unidade, solicitante, { agregadoId: agregado }), await inserir(unidade, solicitante, { agregadoId: agregado })];
    const outro = await inserir(unidade, solicitante, { agregadoId: `did:legal:delegate:${unico()}` });

    const primeira = await reivindicar(unidade, T0);
    const segunda = await reivindicar(unidade, T0);
    assert.deepEqual([primeira.id, segunda.id], [a1, outro], 'a2 e a3 esperam a1; o outro agregado segue');
    assert.equal(await reivindicar(unidade, T0), null);

    assert.equal(await unidade.ledger.marcarPublicada({ id: a1, leaseToken: primeira.leaseToken, agora: T0 }), true);
    assert.equal((await reivindicar(unidade, T0)).id, a2);
    assert.equal(await reivindicar(unidade, T0), null, 'a3 espera a2');
    assert.ok(a3);
  }));

  test('lease vencido é retomado por outra instância e a conclusão da antiga é recusada', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    const id = await inserir(unidade, solicitante, { agregadoId: `did:legal:delegate:${unico()}` });
    const antiga = await reivindicar(unidade, T0);

    assert.equal(await reivindicar(unidade, depois(LEASE_MS - 1000)), null, 'o lease ainda vale');
    const nova = await reivindicar(unidade, depois(LEASE_MS + 1000));
    assert.equal(nova.id, id);
    assert.notEqual(nova.leaseToken, antiga.leaseToken);
    assert.equal(nova.tentativas, 2);

    assert.equal(await unidade.ledger.marcarPublicada({ id, leaseToken: antiga.leaseToken, agora: depois(LEASE_MS + 2000) }), false);
    assert.equal(await unidade.ledger.devolverParaPendente({
      id, leaseToken: antiga.leaseToken, proximaTentativaEm: depois(0), erroCodigo: 'X', erro: 'x',
    }), false);
    assert.equal(await unidade.ledger.marcarFalha({ id, leaseToken: antiga.leaseToken, agregadoId: null, erroCodigo: 'X', erro: 'x' }), false);
    assert.equal(await unidade.ledger.marcarPublicada({ id, leaseToken: nova.leaseToken, agora: depois(LEASE_MS + 2000) }), true);
    assert.equal((await unidade.ledger.buscarPorOperationId(nova.operationId)).estado, 'PUBLICADO');
  }));

  test('transitória volta a PENDENTE sem tocar nos bytes e só reaparece depois do backoff', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    await inserir(unidade, solicitante, { agregadoId: `did:legal:delegate:${unico()}` });
    const primeira = await reivindicar(unidade, T0);
    assert.equal(await unidade.ledger.devolverParaPendente({
      id: primeira.id, leaseToken: primeira.leaseToken, proximaTentativaEm: depois(5000), erroCodigo: 'GW_LEDGER_INDISPONIVEL', erro: 'fora',
    }), true);

    assert.equal(await reivindicar(unidade, depois(4000)), null);
    const segunda = await reivindicar(unidade, depois(5000));
    assert.equal(segunda.id, primeira.id);
    assert.equal(segunda.operationId, primeira.operationId);
    assert.equal(segunda.envelopeJson, primeira.envelopeJson);
    assert.equal(segunda.hashCanonico, primeira.hashCanonico);
    assert.equal(segunda.tentativas, 2);
    assert.equal(segunda.erroCodigo, 'GW_LEDGER_INDISPONIVEL', 'o diagnóstico da tentativa anterior fica visível');
  }));

  test('falha definitiva derruba as operações seguintes do agregado, mas não as de outros agregados', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    const agregado = `did:legal:delegate:${unico()}`;
    const a1 = await inserir(unidade, solicitante, { agregadoId: agregado });
    const a2 = await inserir(unidade, solicitante, { agregadoId: agregado });
    const outro = await inserir(unidade, solicitante, { agregadoId: `did:legal:delegate:${unico()}` });

    const primeira = await reivindicar(unidade, T0);
    assert.equal(primeira.id, a1);
    assert.equal(await unidade.ledger.marcarFalha({
      id: a1, leaseToken: primeira.leaseToken, agregadoId: agregado, erroCodigo: 'CC_ESTADO_INVALIDO', erro: 'recusado',
    }), true);

    const lidas = await unidade.ledger.listarDaOrigem({ entidadeOrigem: 'interveniente', registroOrigemId: solicitante });
    const porId = Object.fromEntries(lidas.map((linha) => [linha.id, linha]));
    assert.equal(porId[a1].estado, 'FALHA');
    assert.equal(porId[a1].erroCodigo, 'CC_ESTADO_INVALIDO');
    assert.equal(porId[a2].estado, 'FALHA');
    assert.equal(porId[a2].erroCodigo, 'DEPENDENCIA_FALHOU');
    assert.equal(porId[outro].estado, 'PENDENTE');
    assert.equal(await unidade.ledger.existeOperacaoAberta(agregado), false, 'FALHA não ocupa o agregado');
  }));

  test('agregado ocupado enquanto houver PENDENTE ou PROCESSANDO; operationId e origem+evento são únicos', () => comAmbiente(async (unidade) => {
    const solicitante = await criarSolicitante(unidade);
    const agregado = `did:legal:delegate:${unico()}`;
    assert.equal(await unidade.ledger.existeOperacaoAberta(agregado), false);
    const id = await inserir(unidade, solicitante, { agregadoId: agregado });
    assert.equal(await unidade.ledger.existeOperacaoAberta(agregado), true);
    const operacao = await reivindicar(unidade, T0);
    assert.equal(await unidade.ledger.existeOperacaoAberta(agregado), true);
    await unidade.ledger.marcarPublicada({ id, leaseToken: operacao.leaseToken, agora: T0 });
    assert.equal(await unidade.ledger.existeOperacaoAberta(agregado), false);

    const dados = {
      operationId: operacao.operationId, tipoEnvelope: 'DID_REGISTRO', envelopeJson: '{}', hashCanonico: 'a'.repeat(64),
      agregadoId: agregado, solicitanteId: solicitante, entidadeOrigem: 'interveniente', registroOrigemId: solicitante,
      evento: 'OUTRO#1', expiraEm: depois(1000),
    };
    await assert.rejects(unidade.ledger.inserirPendente(dados), { code: 'ER_DUP_ENTRY' });
    await unidade.ledger.inserirPendente({ ...dados, operationId: `urn:uuid:${crypto.randomUUID()}` });
    await assert.rejects(
      unidade.ledger.inserirPendente({ ...dados, operationId: `urn:uuid:${crypto.randomUUID()}` }), { code: 'ER_DUP_ENTRY' },
      'a mesma origem não repete o mesmo evento',
    );
    assert.equal(await unidade.ledger.contarEventos({ entidadeOrigem: 'interveniente', registroOrigemId: solicitante, prefixoDoEvento: 'OUTRO' }), 1);
  }));
}

module.exports = { definirContratoDoLedger, ENVELOPE_BRUTO, LEASE_MS };
