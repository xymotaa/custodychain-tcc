// Autoria: Lucas Barros Mota (2026)
// Outbox genérica com gateway FALSO e relógio falso: contrato do repositório (banco em memória) e o
// processador/worker: transitória, definitiva, lease, bytes imutáveis, expiração, TX2 falha, ordem.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { criarBancoEmMemoria } = require('../suporte-teste/bancoEmMemoria');
const { definirContratoDoLedger, ENVELOPE_BRUTO, LEASE_MS } = require('../suporte-teste/contratoDoLedger');
const { criarProcessadorDaOutbox, criarWorkerDaOutbox, calcularEsperaMs, reciboDoLedger, CONCORRENCIA_PADRAO } = require('../src/application/outbox');
const { classificarFalhaDePublicacao, DEFINITIVA, TRANSITORIA } = require('../src/domain/classificarFalha');
const { ErroDeServico } = require('../src/infra/clienteDeServico');

definirContratoDoLedger({ test, criarAmbiente: async () => ({ unidade: criarBancoEmMemoria().unidade }) });

// ------------------------------------------------------------------ processador

const T0 = Date.parse('2027-01-15T08:00:00.000Z');
const EVENTO = 'USUARIO_REGISTRAR_DID';
const falhaDoGateway = (status, codigo) => new ErroDeServico('gateway', status, codigo, `gateway: ${codigo}`);

function montar({ projetar = async () => {}, publicar } = {}) {
  const relogio = { ms: T0 };
  const agora = () => new Date(relogio.ms);
  const banco = criarBancoEmMemoria({ agora });
  const publicacoes = [];
  const gateway = { publicar: async (operacao) => { publicacoes.push(operacao); return publicar ? publicar(operacao, publicacoes.length) : { ok: true }; } };
  const projecoes = [];
  const projetores = { [EVENTO]: async (tx, operacao, resposta) => { await projetar(tx, operacao, resposta); projecoes.push(operacao.id); } };
  const processador = criarProcessadorDaOutbox({ unidade: banco.unidade, gateway, projetores, agora, aleatorio: () => 1 });
  return { relogio, banco, publicacoes, projecoes, processador, avancar: (ms) => { relogio.ms += ms; } };
}

async function enfileirar(banco, { agregado = 'did:legal:delegate:agregado', ordinal = 1, expiraEmMs = 10 * 60 * 1000, envelopeJson = ENVELOPE_BRUTO } = {}) {
  const solicitante = (await banco.intervenientes.buscarPorLogin('solicitante'))?.id
    ?? await banco.intervenientes.criarGerado({ perfilCodigo: 'ADMIN', login: 'solicitante', nome: 'S', did: 'did:legal:admin:solicitante', senhaHash: 'h' });
  const operationId = `urn:uuid:${crypto.randomUUID()}`;
  await banco.ledger.inserirPendente({
    operationId, tipoEnvelope: 'DID_REGISTRO', envelopeJson, hashCanonico: 'b'.repeat(64), comandoJson: '{}', agregadoId: agregado,
    solicitanteId: solicitante, entidadeOrigem: 'interveniente', registroOrigemId: solicitante, evento: `${EVENTO}#${ordinal}`,
    expiraEm: new Date(T0 + expiraEmMs),
  });
  return operationId;
}

const operacao = (banco, operationId) => banco.ledger.buscarPorOperationId(operationId);
const acoesDeAuditoria = (banco) => banco.auditoria.eventos.map((evento) => evento.acao);

test('transitória volta a PENDENTE com backoff, reenvia os MESMOS bytes e conclui: PUBLICADO com projeção única', async () => {
  const { banco, processador, publicacoes, projecoes, avancar } = montar({
    publicar: (_op, chamada) => { if (chamada < 3) throw falhaDoGateway(502, 'GW_LEDGER_INDISPONIVEL'); return { ok: true }; },
  });
  const id = await enfileirar(banco);

  assert.equal(await processador.processarProxima(), true);
  let linha = await operacao(banco, id);
  assert.equal(linha.estado, 'PENDENTE');
  assert.equal(linha.erroCodigo, 'GW_LEDGER_INDISPONIVEL');
  assert.equal(linha.proximaTentativaEm.getTime(), T0 + 2000, 'backoff exponencial (jitter fixado em 100%)');
  assert.equal(await processador.processarProxima(), false, 'ainda dentro do backoff');

  avancar(2000);
  await processador.processarProxima();
  linha = await operacao(banco, id);
  assert.equal(linha.estado, 'PENDENTE');
  assert.equal(linha.proximaTentativaEm.getTime(), T0 + 2000 + 4000, 'dobra a cada tentativa');

  avancar(4000);
  await processador.processarProxima();
  linha = await operacao(banco, id);
  assert.equal(linha.estado, 'PUBLICADO');
  assert.equal(linha.tentativas, 3);
  assert.equal(linha.erroCodigo, null);
  assert.deepEqual(projecoes, [linha.id], 'a projeção roda uma única vez, só na confirmação');
  assert.equal(publicacoes.length, 3);
  for (const enviada of publicacoes) {
    assert.equal(enviada.envelopeJson, ENVELOPE_BRUTO, 'mesmo operationId reenviado: bytes idênticos');
    assert.equal(enviada.operationId, id);
  }
  assert.deepEqual(acoesDeAuditoria(banco), ['OPERACAO_PUBLICADA']);
});

test('rejeição definitiva (CC_*) vira FALHA com diagnóstico, sem projeção e sem nova tentativa', async () => {
  const { banco, processador, publicacoes, projecoes, avancar } = montar({
    publicar: () => { throw falhaDoGateway(409, 'CC_ESTADO_INVALIDO'); },
  });
  const primeira = await enfileirar(banco, { ordinal: 1 });
  const segunda = await enfileirar(banco, { ordinal: 2 });

  assert.equal(await processador.processarProxima(), true);
  const falha = await operacao(banco, primeira);
  assert.equal(falha.estado, 'FALHA');
  assert.equal(falha.erroCodigo, 'CC_ESTADO_INVALIDO');
  assert.match(falha.erro, /CC_ESTADO_INVALIDO/);
  assert.equal((await operacao(banco, segunda)).estado, 'FALHA');
  assert.equal((await operacao(banco, segunda)).erroCodigo, 'DEPENDENCIA_FALHOU');

  avancar(60 * 60 * 1000);
  assert.equal(await processador.processarProxima(), false);
  assert.equal(publicacoes.length, 1);
  assert.deepEqual(projecoes, []);
  assert.deepEqual(acoesDeAuditoria(banco), ['OPERACAO_FALHOU']);
});

test('a classificação usa o CÓDIGO, não a mensagem: CC_* definitivo; rede, 5xx, 429 e token de serviço transitórios', () => {
  const natureza = (status, codigo, mensagem = '') => classificarFalhaDePublicacao(new ErroDeServico('gateway', status, codigo, mensagem)).natureza;
  for (const codigo of ['CC_ASSINATURA_INVALIDA', 'CC_JANELA_TEMPORAL', 'CC_NAO_AUTORIZADO', 'CC_CONFLITO_IDEMPOTENCIA', 'CC_DID_JA_EXISTE', 'CC_VERSAO_CONFLITANTE']) {
    assert.equal(natureza(409, codigo), DEFINITIVA, codigo);
  }
  assert.equal(natureza(500, 'CC_GOVERNANCA_INVALIDA'), DEFINITIVA, 'o código do contrato vale mais que o status');
  assert.equal(natureza(400, 'GW_REQUISICAO_INVALIDA'), DEFINITIVA);
  assert.equal(natureza(0, 'INDISPONIVEL'), TRANSITORIA);
  assert.equal(natureza(502, 'GW_LEDGER_INDISPONIVEL'), TRANSITORIA);
  assert.equal(natureza(503, 'QUALQUER'), TRANSITORIA);
  assert.equal(natureza(429, 'QUALQUER'), TRANSITORIA);
  assert.equal(natureza(401, 'GW_NAO_AUTENTICADO'), TRANSITORIA);
  assert.equal(natureza(502, 'GW_LEDGER_INDISPONIVEL', 'MVCC_READ_CONFLICT'), TRANSITORIA);
  assert.equal(natureza(502, 'GW_LEDGER_INDISPONIVEL', 'CC_ASSINATURA_INVALIDA: texto na mensagem'), TRANSITORIA,
    'um CC_ dentro da mensagem não classifica');
  assert.equal(classificarFalhaDePublicacao(new TypeError('bug')).natureza, TRANSITORIA);
});

test('expirada antes da primeira tentativa: FALHA EXPIRADA sem chamar o gateway', async () => {
  const { banco, processador, publicacoes, avancar } = montar();
  const id = await enfileirar(banco, { expiraEmMs: 60 * 1000 });
  avancar(61 * 1000);
  await processador.processarProxima();
  const linha = await operacao(banco, id);
  assert.equal(linha.estado, 'FALHA');
  assert.equal(linha.erroCodigo, 'EXPIRADA');
  assert.equal(publicacoes.length, 0);
});

test('transitória que dura além de expires_at termina em FALHA EXPIRADA (nunca reassina)', async () => {
  const { banco, processador, publicacoes, avancar } = montar({ publicar: () => { throw falhaDoGateway(0, 'INDISPONIVEL'); } });
  const id = await enfileirar(banco, { expiraEmMs: 5000 });
  await processador.processarProxima(); // t=0: transitória, próxima em 2s
  avancar(2000);
  await processador.processarProxima(); // t=2s: transitória, próxima em +4s (t=6s)
  avancar(4000);
  await processador.processarProxima(); // t=6s > 5s: expirada
  const linha = await operacao(banco, id);
  assert.equal(linha.estado, 'FALHA');
  assert.equal(linha.erroCodigo, 'EXPIRADA');
  assert.equal(publicacoes.length, 2, 'depois de expirar não há mais tentativas');
});

test('Fabric confirmou e a TX2 falhou: nada da projeção persiste e o reenvio idempotente conclui', async () => {
  const falhas = [new Error('MySQL caiu no meio da projeção')];
  let banco;
  const ambiente = montar({
    projetar: async (tx) => {
      await tx.intervenientes.projetarUsuarioAtivo({ id: usuarioId });
      if (falhas.length) throw falhas.shift();
    },
  });
  banco = ambiente.banco;
  const usuarioId = await banco.intervenientes.criarGerado({ perfilCodigo: 'COLETOR', login: 'alvo', nome: 'Alvo', did: 'did:legal:delegate:alvo', senhaHash: 'h' });
  const id = await enfileirar(banco);

  await ambiente.processador.processarProxima();
  let linha = await operacao(banco, id);
  assert.equal(linha.estado, 'PENDENTE');
  assert.equal(linha.erroCodigo, 'PROJECAO_FALHOU');
  assert.equal(banco.intervenientes.usuarios.get(usuarioId).situacao, 'GERADO', 'a TX2 foi desfeita por inteiro');
  assert.deepEqual(acoesDeAuditoria(banco), []);

  ambiente.avancar(2000);
  await ambiente.processador.processarProxima();
  linha = await operacao(banco, id);
  assert.equal(linha.estado, 'PUBLICADO');
  assert.equal(banco.intervenientes.usuarios.get(usuarioId).situacao, 'ATIVO');
  assert.equal(ambiente.publicacoes.length, 2, 'o Fabric foi consultado de novo (idempotente) e a projeção concluiu');
  assert.deepEqual(ambiente.publicacoes.map((p) => p.envelopeJson), [ENVELOPE_BRUTO, ENVELOPE_BRUTO]);
});

test('instância que travou no meio perde o lease: outra publica, a projeção roda uma vez só', async () => {
  const { banco, processador, publicacoes, projecoes, avancar } = montar();
  const id = await enfileirar(banco);

  const travada = await banco.ledger.reivindicarProxima({ agora: new Date(T0), duracaoDoLeaseMs: LEASE_MS }); // "morreu" aqui
  assert.equal(travada.operationId, id);
  assert.equal(await processador.processarProxima(), false, 'o lease da outra instância ainda vale');

  avancar(LEASE_MS + 1);
  assert.equal(await processador.processarProxima(), true);
  assert.equal((await operacao(banco, id)).estado, 'PUBLICADO');
  assert.equal(publicacoes.length, 1);
  assert.equal(projecoes.length, 1);

  // A instância "ressuscitada" tenta concluir com o token antigo: recusado, nada duplica.
  assert.equal(await banco.ledger.marcarPublicada({ id: travada.id, leaseToken: travada.leaseToken, agora: new Date(T0 + LEASE_MS + 2) }), false);
  assert.equal(projecoes.length, 1);
});

test('operações do mesmo agregado são publicadas em ordem, mesmo com falha transitória no meio', async () => {
  const { banco, processador, publicacoes, avancar } = montar({
    publicar: (_op, chamada) => { if (chamada === 1) throw falhaDoGateway(502, 'GW_LEDGER_INDISPONIVEL'); return { ok: true }; },
  });
  const [a, b, c] = [await enfileirar(banco, { ordinal: 1 }), await enfileirar(banco, { ordinal: 2 }), await enfileirar(banco, { ordinal: 3 })];

  await processador.processarProxima(); // a falha transitória
  assert.equal(await processador.processarProxima(), false, 'b e c não passam na frente de a');
  avancar(2000);
  while (await processador.processarProxima()) { /* a, depois b, depois c */ }

  assert.deepEqual(publicacoes.map((p) => p.operationId), [a, a, b, c]);
  for (const id of [a, b, c]) assert.equal((await operacao(banco, id)).estado, 'PUBLICADO');
});

test('sem operação elegível o processador devolve false', async () => {
  const { processador } = montar();
  assert.equal(await processador.processarProxima(), false);
});

test('backoff: exponencial com teto de 60 s e jitter entre 50% e 100%', () => {
  assert.equal(calcularEsperaMs(1, () => 1), 2000);
  assert.equal(calcularEsperaMs(2, () => 1), 4000);
  assert.equal(calcularEsperaMs(3, () => 1), 8000);
  assert.equal(calcularEsperaMs(20, () => 1), 60000, 'teto');
  assert.equal(calcularEsperaMs(3, () => 0), 4000, 'jitter mínimo = 50%');
  const amostras = Array.from({ length: 200 }, () => calcularEsperaMs(4));
  assert.ok(amostras.every((ms) => ms >= 8000 && ms <= 16000));
  assert.ok(new Set(amostras).size > 1, 'o jitter varia');
});

// ------------------------------------------------------------------ worker

test('worker: acordar() processa na hora; drenar() é de ciclo único e parar() espera o ciclo em andamento', async () => {
  const { banco, processador } = montar();
  const id = await enfileirar(banco);
  const worker = criarWorkerDaOutbox({ processador, intervaloMs: 3_600_000 });

  worker.acordar();
  for (let i = 0; i < 50 && (await operacao(banco, id)).estado !== 'PUBLICADO'; i += 1) {
    await new Promise((resolver) => setImmediate(resolver));
  }
  assert.equal((await operacao(banco, id)).estado, 'PUBLICADO');

  const segundo = await enfileirar(banco, { agregado: 'did:legal:delegate:outro', ordinal: 2 });
  const [um, dois] = [worker.drenar(), worker.drenar()];
  await Promise.all([um, dois]);
  assert.equal((await operacao(banco, segundo)).estado, 'PUBLICADO');

  await worker.parar();
  const terceiro = await enfileirar(banco, { agregado: 'did:legal:delegate:terceiro', ordinal: 3 });
  worker.acordar();
  await new Promise((resolver) => setImmediate(resolver));
  assert.equal((await operacao(banco, terceiro)).estado, 'PENDENTE', 'parado não processa');
});

test('worker: erro inesperado no ciclo é registrado e não derruba o processo', async () => {
  const registrados = [];
  const worker = criarWorkerDaOutbox({
    concorrencia: 1,
    processador: { processarProxima: async () => { throw Object.assign(new Error('x'), { code: 'ECONNREFUSED' }); } },
    registrarErro: (linha) => registrados.push(linha),
  });
  await worker.drenar();
  assert.deepEqual(registrados, ['outbox: ciclo interrompido (ECONNREFUSED)']);
});

test('P1: agregados diferentes são publicados em paralelo (até a concorrência); o mesmo agregado segue em ordem', async () => {
  const ativas = new Set();
  let maximoSimultaneo = 0;
  const ordemPorAgregado = new Map();
  const { banco, processador, publicacoes } = montar({
    publicar: async (operacao) => {
      ativas.add(operacao.id);
      maximoSimultaneo = Math.max(maximoSimultaneo, ativas.size);
      const jaPublicadas = ordemPorAgregado.get(operacao.agregadoId) ?? [];
      assert.ok(!jaPublicadas.some((outra) => Number(outra) > Number(operacao.id)), 'ordem por agregado violada');
      ordemPorAgregado.set(operacao.agregadoId, [...jaPublicadas, operacao.id]);
      await new Promise((resolver) => setTimeout(resolver, 15));
      ativas.delete(operacao.id);
      return { ok: true };
    },
  });
  const agregados = ['a', 'b', 'c', 'd', 'e', 'f'].map((letra) => `did:legal:delegate:agregado-${letra}`);
  const ids = [];
  for (const [ordinal, agregado] of agregados.entries()) ids.push(await enfileirar(banco, { agregado, ordinal: ordinal + 1 }));
  ids.push(await enfileirar(banco, { agregado: agregados[0], ordinal: 10 }), await enfileirar(banco, { agregado: agregados[0], ordinal: 11 }));

  const worker = criarWorkerDaOutbox({ processador, intervaloMs: 3_600_000, concorrencia: 3 });
  await worker.drenar();

  assert.equal(maximoSimultaneo, 3, 'usa os 3 laços, nunca mais que a concorrência configurada');
  assert.equal(publicacoes.length, 8, 'cada operação é publicada uma única vez (reivindicação atômica)');
  assert.equal(new Set(publicacoes.map((p) => p.id)).size, 8);
  for (const id of ids) assert.equal((await operacao(banco, id)).estado, 'PUBLICADO');
  assert.deepEqual(ordemPorAgregado.get(agregados[0]), ['1', '7', '8'], 'o agregado a segue a ordem de id da linha');
});

test('P1: a concorrência padrão é 4 e um laço que falha não interrompe os demais', async () => {
  assert.equal(CONCORRENCIA_PADRAO, 4);
  const registrados = [];
  let chamadas = 0;
  const worker = criarWorkerDaOutbox({
    concorrencia: 3,
    processador: { processarProxima: async () => { chamadas += 1; if (chamadas === 1) throw new Error('x'); return false; } },
    registrarErro: (linha) => registrados.push(linha),
  });
  await worker.drenar();
  assert.equal(chamadas, 3, 'os três laços rodaram');
  assert.equal(registrados.length, 1);
});

test('C1: o recibo do gateway (txId e bloco) é gravado em tx_hash e bloco; campos ausentes ou malformados viram nulo', async () => {
  const txId = 'ab'.repeat(32);
  const { banco, processador } = montar({ publicar: async () => ({ operationId: 'x', txId, bloco: 17 }) });
  const id = await enfileirar(banco);
  await processador.processarProxima();
  const linha = await operacao(banco, id);
  assert.deepEqual([linha.estado, linha.txHash, linha.bloco], ['PUBLICADO', txId, 17]);

  assert.deepEqual(reciboDoLedger({ ok: true }), { txHash: null, bloco: null });
  assert.deepEqual(reciboDoLedger(undefined), { txHash: null, bloco: null });
  assert.deepEqual(reciboDoLedger({ txId: '<script>', bloco: '17' }), { txHash: null, bloco: null });
  assert.deepEqual(reciboDoLedger({ txId, bloco: -1 }), { txHash: txId, bloco: null });
});
