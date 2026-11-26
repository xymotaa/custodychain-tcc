// Autoria: Lucas Barros Mota (2026)
// T-04 conferência de lacre antes de receber (somente leitura) e dados de transporte (RF13/RF14) sobre a PILHA REAL
// em processo: só `transporteHash` chega ao ledger; o texto fica no MySQL.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LACRE } = require('../suporte-teste/cenarioDeVestigios');
const { comElenco, enviar, ler, linhaDoTempo, executar, cadastrarColetado } = require('../suporte-teste/elencoDeCustodia');
const { hashDoTransporte, normalizarTransporteDeSaida, normalizarTransporteDeChegada } = require('../src/domain/transporte');

const SAIDA = { saidaEm: '2026-10-02T08:00:00.000Z', motorista: 'Marcos Motorista', placa: 'abc-1d23', codigoRastreamento: 'RASTREIO-7788' };
const CHEGADA = { chegadaEm: '2026-10-02T11:30:00.000Z', condicoesAdequadas: true, houveIntercorrencia: true, descricaoIntercorrencia: 'Pneu furado na estrada vicinal.' };
const conferir = (api, cookie, vestigioId, corpo) => api.chamar('POST', `/api/vestigios/${vestigioId}/conferir-lacre`, { corpo, cookie });
const ledgerInteiro = (api) => [...api.ledger.ctx.estado.entries()].filter(([chave]) => /^(SOP|ASSET|AOP):/.test(chave)).map(([, v]) => v.toString()).join('\n');

test('conferir-lacre: devolve só o booleano, sem gravar nada, e só a quem recebe a remessa', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const emTransito = await conferir(api, cookies.central, vestigioId, { lacreInformado: LACRE });
    assert.deepEqual([emTransito.status, emTransito.corpo.codigo], [409, 'TRANSICAO_INVALIDA'], 'sem remessa em trânsito');

    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    const linhasAntes = api.banco.ledger.linhas.length;
    const auditoriasAntes = api.eventosDeAuditoria.length;
    const estadoAntes = await ler(api, cookies.central, vestigioId);

    const confere = await conferir(api, cookies.central, vestigioId, { lacreInformado: ` ${LACRE.toLowerCase()} ` });
    assert.deepEqual([confere.status, confere.corpo], [200, { confere: true, podeProsseguir: true }]);
    // Entrada inicial na Central: lacre divergente não pode prosseguir (só a recusa).
    assert.deepEqual((await conferir(api, cookies.central, vestigioId, { lacreInformado: 'LAC-ERRADO-1' })).corpo, { confere: false, podeProsseguir: false });

    assert.equal(api.banco.ledger.linhas.length, linhasAntes, 'nenhuma operação na outbox');
    assert.equal(api.eventosDeAuditoria.length, auditoriasAntes, 'nenhuma auditoria de escrita');
    assert.deepEqual(await ler(api, cookies.central, vestigioId), estadoAntes, 'o vestígio não muda');

    assert.equal((await conferir(api, cookies.coletor, vestigioId, { lacreInformado: LACRE })).status, 403, 'perfil sem receber');
    assert.equal((await conferir(api, cookies.perito, vestigioId, { lacreInformado: LACRE })).corpo.codigo, 'NAO_E_DESTINATARIO');
    assert.equal((await conferir(api, cookies.central, vestigioId, {})).status, 400);
    assert.equal((await conferir(api, undefined, vestigioId, { lacreInformado: LACRE })).status, 401);
    assert.ok(!JSON.stringify(confere.corpo).includes(LACRE), 'o número registrado nunca sai da API');
  });
});

test('transporte: saída na transferência e chegada no recebimento ficam no MySQL; ao ledger vai só o hash', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central'), transporte: SAIDA });
    const remessa = api.banco.custodia.movimentacoes.at(-1);
    assert.deepEqual(remessa.transporte, { ...SAIDA, placa: 'ABC1D23' });
    assert.equal(remessa.dataHoraSaida.toISOString(), SAIDA.saidaEm);

    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE, transporte: CHEGADA });
    assert.deepEqual(remessa.chegada, CHEGADA);
    assert.equal(remessa.dataHoraChegada.toISOString(), CHEGADA.chegadaEm);

    const eventos = await linhaDoTempo(api, cookies.central, vestigioId);
    assert.deepEqual(eventos.find((e) => e.tipo === 'transferir').detalhes.transporte, remessa.transporte);
    assert.deepEqual(eventos.find((e) => e.tipo === 'receber').detalhes.transporte, CHEGADA);

    const ledger = ledgerInteiro(api);
    for (const proibido of ['Marcos', 'ABC1D23', 'RASTREIO', 'Pneu', 'vicinal']) assert.ok(!ledger.includes(proibido), `o ledger contém "${proibido}"`);
    const envelopes = api.banco.ledger.linhas.map((l) => l.envelopeJson).join('\n');
    assert.ok(envelopes.includes(hashDoTransporte(remessa.transporte)), 'REMESSA_CRIAR leva o transporteHash');
    assert.ok(envelopes.includes(hashDoTransporte(CHEGADA)), 'REMESSA_RECEBER leva o transporteHash');
  });
});

test('transporte é opcional (retrocompatível) e a entrada inválida é recusada sem gravar nada', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const linhasAntes = api.banco.ledger.linhas.length;
    for (const transporte of [{ ...SAIDA, placa: 'XX' }, { ...SAIDA, motorista: ' ' }, { ...SAIDA, codigoRastreamento: 'x'.repeat(41) },
      { ...SAIDA, saidaEm: 'ontem' }, { ...SAIDA, saidaEm: '2099-01-01T00:00:00.000Z' }, { ...SAIDA, extra: 1 }, 'texto']) {
      const resposta = await enviar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central'), transporte });
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], JSON.stringify(transporte));
    }
    assert.equal(api.banco.ledger.linhas.length, linhasAntes);
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal(api.banco.custodia.movimentacoes.at(-1).transporte, null);
    const recusada = await enviar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE, transporte: { condicoesAdequadas: true } });
    assert.equal(recusada.status, 400);
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Recebido');
  });
});

test('domínio do transporte: placa normalizada, chegada sem intercorrência não aceita descrição, hash é canônico', () => {
  const agora = new Date('2026-10-03T00:00:00.000Z');
  assert.equal(normalizarTransporteDeSaida({ ...SAIDA, placa: 'abc 1234' }, agora).placa, 'ABC1234');
  assert.equal(normalizarTransporteDeSaida({ ...SAIDA, saidaEm: undefined }, agora).saidaEm, agora.toISOString());
  assert.throws(() => normalizarTransporteDeChegada({ ...CHEGADA, houveIntercorrencia: false }, agora), /só se aplica/);
  assert.throws(() => normalizarTransporteDeChegada({ ...CHEGADA, descricaoIntercorrencia: 'x'.repeat(501) }, agora), /até 500/);
  assert.deepEqual(normalizarTransporteDeChegada({ condicoesAdequadas: false, houveIntercorrencia: false }, agora),
    { chegadaEm: agora.toISOString(), condicoesAdequadas: false, houveIntercorrencia: false });
  assert.equal(hashDoTransporte({ b: 1, a: 2 }), hashDoTransporte({ a: 2, b: 1 }));
  assert.match(hashDoTransporte(SAIDA), /^[0-9a-f]{64}$/);
});
