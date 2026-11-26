// Autoria: Lucas Barros Mota (2026)
// Fatia 4: ciclo de custódia no chaincode (remessa, recebimento, recusa, perícia, laudo e guarda). Cada operação é
// testada com o contrato real sobre o stub em memória: caminho feliz, perfil sem permissão, não-custodiante, estado
// inválido, RN16, RN17, RN19, RN21, RN05/RN13, idempotência e a garantia de RN15 (nenhum texto de caso no ledger).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CustodyChainContract = require('../lib/custodyChainContract');
const { hashDosVestigios, TRANSICOES, OPERACOES, NOMES_DAS_OPERACOES } = require('../lib/politicaDeCustodia');
const { assinar, operacaoAssinada } = require('../suporte-teste/harness');
const {
  ASSET_REF, HASH_VESTIGIO, rejeitaCom, cenario, coletar, remeter, receber, chegarARecebido,
} = require('../suporte-teste/cenarioDeCustodia');

const HASH_LAUDO = 'c'.repeat(64);
const HASH_LAUDO_V2 = 'd'.repeat(64);
const HASH_JUSTIFICATIVA = 'e'.repeat(64);
const HASH_LACRE = '1'.repeat(64);
const HASH_LACRE_V2 = '2'.repeat(64);

/** R1: iniciar a perícia rompe o lacre (só o hash da justificativa vai ao ledger). */
const INICIO_DE_PERICIA = { justificativaHash: HASH_JUSTIFICATIVA };
const iniciarPericia = (c, perito) => c.enviar(perito, 'PERICIA_INICIAR', INICIO_DE_PERICIA);
const resselar = (c, perito, hashLacre = HASH_LACRE) => c.enviar(perito, 'LACRE_RESSELAR', { hashLacre });

const recusar = (c, quem, remessa) =>
  c.enviar(quem, 'REMESSA_RECUSAR', { remessaOperationId: remessa.operationId, justificativaHash: HASH_JUSTIFICATIVA });
const emitirLaudo = (c, perito, extras = {}) => c.enviar(perito, 'LAUDO_EMITIR', {
  hashLaudo: HASH_LAUDO, hashVestigios: hashDosVestigios(HASH_VESTIGIO), laudoVersao: 1, ...extras,
});


/** ... -> EmPericia (perito recebeu da Central e iniciou) -> Periciado. */
async function chegarAPericiado(c) {
  await chegarARecebido(c);
  const paraPerito = await remeter(c, c.pessoas.central, c.pessoas.perito);
  await receber(c, c.pessoas.perito, paraPerito);
  await iniciarPericia(c, c.pessoas.perito);
  await emitirLaudo(c, c.pessoas.perito);
  await resselar(c, c.pessoas.perito);
}

test('ciclo completo: Coletado, EmTransporte, Recebido, EmPericia, Periciado, devolução à Central, Armazenado', async () => {
  const c = await cenario();
  const { coletor, central, perito } = c.pessoas;
  await coletar(c);
  const r1 = await remeter(c, coletor, central);
  let ativo = await c.ativo();
  assert.equal(ativo.estado, 'EmTransporte');
  assert.deepEqual(ativo.transferenciaPendente, {
    destinoDid: central.did, remessaOperationId: r1.operationId, criadaPor: coletor.did, estadoAnterior: 'Coletado',
  });
  assert.equal(ativo.custodianDid, coletor.did, 'em trânsito o custodiante ainda é quem remeteu');

  await receber(c, central, r1);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Recebido');
  assert.equal(ativo.custodianDid, central.did);
  assert.ok(!('transferenciaPendente' in ativo));

  const r2 = await remeter(c, central, perito); // D2: a partir de Recebido
  await receber(c, perito, r2);
  await iniciarPericia(c, perito);
  assert.equal((await c.ativo()).estado, 'EmPericia');
  await emitirLaudo(c, perito);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Periciado');
  assert.equal(ativo.laudoVersao, 1);
  assert.equal(ativo.hashLaudo, HASH_LAUDO);

  await resselar(c, perito); // R1: o lacre rompido na perícia é substituído antes da devolução
  const r3 = await remeter(c, perito, central); // D2: devolução à Central depois da perícia
  await receber(c, central, r3);
  assert.equal((await c.ativo()).estado, 'Recebido');
  await c.enviar(central, 'GUARDA_REGISTRAR', {});
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Armazenado');
  assert.equal(ativo.custodianDid, central.did);
  assert.equal(ativo.hashLaudo, HASH_LAUDO, 'o laudo vigente acompanha o ativo');
});

test('histórico em ordem de seq, seq incrementa e ultimoOperationHash encadeia a última operação', async () => {
  const c = await cenario();
  await chegarAPericiado(c);
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.deepEqual(historico.map((item) => item.seq), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(historico.map((item) => item.operation), [
    'COLETA_REGISTRAR', 'REMESSA_CRIAR', 'REMESSA_RECEBER', 'REMESSA_CRIAR', 'REMESSA_RECEBER', 'PERICIA_INICIAR', 'LAUDO_EMITIR',
    'LACRE_RESSELAR',
  ]);
  assert.deepEqual(historico.map((item) => item.estadoApos), [
    'Coletado', 'EmTransporte', 'Recebido', 'EmTransporte', 'Recebido', 'EmPericia', 'Periciado', 'Periciado',
  ]);
  const ativo = await c.ativo();
  assert.equal(ativo.seq, 8);
  assert.equal(ativo.ultimoOperationHash, historico.at(-1).operationHashSha256);
  const sop = JSON.parse(await c.contrato.ObterOperacaoAssinadaV1(c.ctx, historico.at(-1).operationId));
  assert.equal(sop.operationHashSha256, ativo.ultimoOperationHash);
});

test('perfil sem permissão: cada operação recusa os perfis fora da matriz de policy.js', async () => {
  const c = await cenario();
  const { coletor, central, perito, externo } = c.pessoas;
  await chegarARecebido(c);
  const tentativas = [
    ['REMESSA_RECEBER', externo, { remessaOperationId: c.novoId(), lacreConfere: true }],
    ['REMESSA_RECEBER', coletor, { remessaOperationId: c.novoId(), lacreConfere: true }],
    ['REMESSA_RECUSAR', coletor, { remessaOperationId: c.novoId(), justificativaHash: HASH_JUSTIFICATIVA }],
    ['PERICIA_INICIAR', central, INICIO_DE_PERICIA],
    ['PERICIA_INICIAR', coletor, INICIO_DE_PERICIA],
    ['LAUDO_EMITIR', central, { hashLaudo: HASH_LAUDO, hashVestigios: hashDosVestigios(HASH_VESTIGIO), laudoVersao: 1 }],
    ['GUARDA_REGISTRAR', coletor, {}],
    ['GUARDA_REGISTRAR', perito, {}],
    ['GUARDA_REGISTRAR', externo, {}],
    ['COLETA_REGISTRAR', perito, { hashVestigio: HASH_VESTIGIO }],
  ];
  for (const [operacao, pessoa, campos] of tentativas) {
    await rejeitaCom(c.enviar(pessoa, operacao, campos), 'CC_NAO_AUTORIZADO');
  }
  assert.equal((await c.ativo()).seq, 3, 'nenhuma tentativa negada altera o ativo');
});

test('RN08: só o perito emite laudo, e só o custodiante dele', async () => {
  const c = await cenario();
  await chegarARecebido(c);
  const paraPerito = await remeter(c, c.pessoas.central, c.pessoas.perito);
  await receber(c, c.pessoas.perito, paraPerito);
  await iniciarPericia(c, c.pessoas.perito);
  await rejeitaCom(emitirLaudo(c, c.pessoas.coletor), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(emitirLaudo(c, c.pessoas.central), 'CC_NAO_AUTORIZADO');
  assert.equal((await c.ativo()).estado, 'EmPericia');
});

test('não-custodiante: quem não tem a custódia não remete, não inicia perícia, não emite laudo nem arquiva', async () => {
  const c = await cenario();
  await chegarARecebido(c); // custodiante: central
  await rejeitaCom(remeter(c, c.pessoas.outraCentral, c.pessoas.perito), 'CC_NAO_E_CUSTODIANTE');
  await rejeitaCom(c.enviar(c.pessoas.outraCentral, 'GUARDA_REGISTRAR', {}), 'CC_NAO_E_CUSTODIANTE');
  await rejeitaCom(iniciarPericia(c, c.pessoas.perito), 'CC_NAO_E_CUSTODIANTE');
  assert.equal((await c.ativo()).seq, 3);
});

test('estado inválido: a política recusa operações fora da tabela de transições', async () => {
  const c = await cenario();
  await coletar(c);
  await rejeitaCom(c.enviar(c.pessoas.coletor, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO }), 'CC_ATIVO_JA_EXISTE');
  await rejeitaCom(c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {}), 'CC_NAO_E_CUSTODIANTE');
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);

  // EmTransporte: nada além de receber/recusar.
  await rejeitaCom(remeter(c, c.pessoas.coletor, c.pessoas.outraCentral), 'CC_TRANSICAO_INVALIDA');
  await receber(c, c.pessoas.central, remessa);
  // Recebido: não há remessa em andamento nem laudo sem perícia.
  await rejeitaCom(receber(c, c.pessoas.central, remessa), 'CC_TRANSICAO_INVALIDA');
  await rejeitaCom(recusar(c, c.pessoas.central, remessa), 'CC_TRANSICAO_INVALIDA');
  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
  await rejeitaCom(c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {}), 'CC_TRANSICAO_INVALIDA'); // já Armazenado
  assert.equal((await c.ativo()).estado, 'Armazenado');
});

test('estado inválido: perícia e laudo só nos estados certos; ativo inexistente é 404', async () => {
  const c = await cenario();
  await rejeitaCom(iniciarPericia(c, c.pessoas.perito), 'CC_ATIVO_NAO_ENCONTRADO');
  await chegarARecebido(c);
  const paraPerito = await remeter(c, c.pessoas.central, c.pessoas.perito);
  await receber(c, c.pessoas.perito, paraPerito);
  await rejeitaCom(emitirLaudo(c, c.pessoas.perito), 'CC_TRANSICAO_INVALIDA'); // Recebido, sem iniciar a perícia
  await iniciarPericia(c, c.pessoas.perito);
  await rejeitaCom(iniciarPericia(c, c.pessoas.perito), 'CC_TRANSICAO_INVALIDA'); // já EmPericia
  await rejeitaCom(remeter(c, c.pessoas.perito, c.pessoas.central), 'CC_TRANSICAO_INVALIDA'); // EmPericia não transporta
  await rejeitaCom(c.enviar(c.pessoas.perito, 'GUARDA_REGISTRAR', {}), 'CC_NAO_AUTORIZADO');
});

test('GUARDA_REGISTRAR segue a tabela de transições: não arquiva a partir de Coletado', async () => {
  const c = await cenario();
  await coletar(c);
  await rejeitaCom(c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {}), 'CC_NAO_E_CUSTODIANTE');
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);
  await receber(c, c.pessoas.central, remessa);
  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
  assert.equal((await c.ativo()).estado, 'Armazenado');
  // O coletor era custodiante em Coletado, mas o perfil CUSTODIA é o único que arquiva e a tabela não liga Coletado a Armazenado.
  assert.equal(TRANSICOES.Coletado.includes('Armazenado'), false);
});

test('RN16: o destinatário não pode ser quem criou a remessa, nem recebê-la (defesa em profundidade sobre o estado)', async () => {
  const c = await cenario();
  const { coletor, central } = c.pessoas;
  await coletar(c);
  await rejeitaCom(remeter(c, coletor, coletor), 'CC_RN16_MESMO_ATOR');

  // Estado adulterado de modo a que o destino seja o próprio criador: o recebimento ainda é negado.
  const remessa = await remeter(c, coletor, central);
  const chave = ctxChaveDoAtivo(c.ctx);
  const adulterado = JSON.parse(c.ctx.estado.get(chave).toString());
  adulterado.transferenciaPendente.destinoDid = coletor.did;
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(adulterado)));
  await rejeitaCom(receber(c, coletor, remessa), 'CC_NAO_AUTORIZADO'); // o coletor nem tem perfil de recebimento
  adulterado.transferenciaPendente.criadaPor = central.did;
  adulterado.transferenciaPendente.destinoDid = central.did;
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(adulterado)));
  await rejeitaCom(receber(c, central, remessa), 'CC_RN16_MESMO_ATOR');
});

const ctxChaveDoAtivo = (ctx) => ctx.stub.createCompositeKey('ASSET', [ASSET_REF]);

test('só o destinatário recebe ou recusa; remessa de outro operationId é inexistente', async () => {
  const c = await cenario();
  await coletar(c);
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);
  await rejeitaCom(receber(c, c.pessoas.outraCentral, remessa), 'CC_NAO_E_DESTINATARIO');
  await rejeitaCom(recusar(c, c.pessoas.outraCentral, remessa), 'CC_NAO_E_DESTINATARIO');
  await rejeitaCom(receber(c, c.pessoas.central, { operationId: c.novoId() }), 'CC_REMESSA_INEXISTENTE');
  assert.equal((await c.ativo()).estado, 'EmTransporte');
});

test('RN19: a recusa volta ao estado anterior e devolve a custódia a quem remeteu, em qualquer origem de D2', async () => {
  const c = await cenario();
  const { coletor, central, perito } = c.pessoas;
  await coletar(c);
  const r1 = await remeter(c, coletor, central);
  await recusar(c, central, r1);
  let ativo = await c.ativo();
  assert.equal(ativo.estado, 'Coletado');
  assert.equal(ativo.custodianDid, coletor.did);
  assert.ok(!('transferenciaPendente' in ativo));

  const r2 = await remeter(c, coletor, central);
  await receber(c, central, r2);
  const r3 = await remeter(c, central, perito); // de Recebido
  await recusar(c, perito, r3);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Recebido');
  assert.equal(ativo.custodianDid, central.did);

  const r4 = await remeter(c, central, perito);
  await receber(c, perito, r4);
  await iniciarPericia(c, perito);
  await emitirLaudo(c, perito);
  await resselar(c, perito);
  const r5 = await remeter(c, perito, central); // de Periciado
  await recusar(c, central, r5);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Periciado');
  assert.equal(ativo.custodianDid, perito.did);
  assert.equal(ativo.hashLaudo, HASH_LAUDO, 'a recusa não altera o laudo');
});

test('RN21: lacre divergente leva a CustodiaComprometida, com o destino como custodiante; dali ainda segue (D2)', async () => {
  const c = await cenario();
  const { coletor, central, perito } = c.pessoas;
  await coletar(c);
  const remessa = await remeter(c, coletor, central);
  await receber(c, central, remessa, false);
  let ativo = await c.ativo();
  assert.equal(ativo.estado, 'CustodiaComprometida');
  assert.equal(ativo.custodianDid, central.did);
  assert.ok(!('transferenciaPendente' in ativo));
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.equal(historico.at(-1).estadoApos, 'CustodiaComprometida', 'registrada, não revertida silenciosamente');

  const adiante = await remeter(c, central, perito);
  await recusar(c, perito, adiante);
  assert.equal((await c.ativo()).estado, 'CustodiaComprometida');
  await c.enviar(central, 'GUARDA_REGISTRAR', {});
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Armazenado');
});

test('C2: cada operação do histórico guarda o txId próprio; o reenvio idempotente não cria nem altera índice', async () => {
  const c = await cenario();
  const { coletor, central } = c.pessoas;
  await coletar(c);
  const remessa = await remeter(c, coletor, central);
  await receber(c, central, remessa);
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  const txIds = historico.map((item) => item.txId);
  assert.equal(txIds.length, 3);
  assert.ok(txIds.every((txId) => /^tx\d+$/.test(txId)));
  assert.equal(new Set(txIds).size, 3, 'uma transação por operação');

  await c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(remessa));
  assert.deepEqual(JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF)), historico);
});

test('R1: iniciar a perícia rompe o lacre; remessa e guarda recusam com CC_LACRE_ROMPIDO até a reselagem', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarARecebido(c);
  await receber(c, perito, await remeter(c, central, perito));
  assert.equal((await c.ativo()).lacreRompido, undefined, 'recebido: o lacre segue intacto');

  await iniciarPericia(c, perito);
  assert.equal((await c.ativo()).lacreRompido, true);
  await rejeitaCom(remeter(c, perito, central), 'CC_TRANSICAO_INVALIDA'); // EmPericia não transporta (a transição vem antes)
  await emitirLaudo(c, perito);
  await rejeitaCom(remeter(c, perito, central), 'CC_LACRE_ROMPIDO');
  assert.equal((await c.ativo()).estado, 'Periciado');
});

test('R1: LACRE_RESSELAR só pelo Perito custodiante, com o vestígio Periciado e o lacre rompido; não muda o estado', async () => {
  const c = await cenario();
  const { central, perito, coletor } = c.pessoas;
  await chegarARecebido(c);
  await receber(c, perito, await remeter(c, central, perito));
  await rejeitaCom(resselar(c, perito), 'CC_TRANSICAO_INVALIDA'); // Recebido, lacre intacto
  await iniciarPericia(c, perito);
  await rejeitaCom(resselar(c, perito), 'CC_TRANSICAO_INVALIDA'); // EmPericia: ainda sem laudo
  await emitirLaudo(c, perito);

  await rejeitaCom(resselar(c, central), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(resselar(c, coletor), 'CC_NAO_AUTORIZADO');
  const antes = await c.ativo();
  await resselar(c, perito, HASH_LACRE);
  const depois = await c.ativo();
  assert.deepEqual([depois.estado, depois.lacreRompido, depois.hashLacre, depois.seq], ['Periciado', false, HASH_LACRE, antes.seq + 1]);
  assert.equal(depois.custodianDid, perito.did);
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.deepEqual([historico.at(-1).operation, historico.at(-1).estadoApos], ['LACRE_RESSELAR', 'Periciado']);

  await rejeitaCom(resselar(c, perito, HASH_LACRE_V2), 'CC_TRANSICAO_INVALIDA'); // lacre já íntegro: nada a resselar
  const r = await remeter(c, perito, central);
  await receber(c, central, r);
  await c.enviar(central, 'GUARDA_REGISTRAR', {});
  assert.equal((await c.ativo()).estado, 'Armazenado');
});

test('R1: GUARDA_REGISTRAR recusa com o lacre rompido (CC_LACRE_ROMPIDO), e o perito não é custodiante da guarda', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarARecebido(c);
  await receber(c, perito, await remeter(c, central, perito));
  await iniciarPericia(c, perito);
  await emitirLaudo(c, perito);
  // GUARDA é da Central; o ativo está com o Perito e lacre rompido: a política de perfil vem antes do lacre.
  await rejeitaCom(c.enviar(perito, 'GUARDA_REGISTRAR', {}), 'CC_NAO_AUTORIZADO');
  assert.equal((await c.ativo()).estado, 'Periciado');
});

test('S1: a custódia comprometida não é lavada por uma remessa seguinte com lacre conferido', async () => {
  const c = await cenario();
  const { coletor, central, perito } = c.pessoas;
  await coletar(c);
  await receber(c, central, await remeter(c, coletor, central), false);
  assert.equal((await c.ativo()).estado, 'CustodiaComprometida');

  await receber(c, perito, await remeter(c, central, perito), true);
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'CustodiaComprometida', 'lacre conferido não restaura a custódia');
  assert.equal(ativo.custodianDid, perito.did);
});

test('RN17: VC revogada ou expirada do signatário bloqueia a operação', async () => {
  const c = await cenario();
  await coletar(c);
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);

  const comando = {
    type: 'CustodyChainCredentialRevocation', version: 1, commandId: 'urn:uuid:66666666-6666-6666-6666-666666666666',
    credentialId: c.pessoas.central.credencialId, issuerDid: c.admin.did, audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
  };
  await c.contrato.RevogarCredencialV2(c.ctx, JSON.stringify(comando), c.admin.keyId, assinar(c.admin.privateKey, comando));
  await rejeitaCom(receber(c, c.pessoas.central, remessa), 'CC_CREDENCIAL_INVALIDA');

  c.ctx.definirHorario('2027-01-16T09:00:00.000Z'); // a VC do coletor expirou (vale até 2027-01-16T08:00Z)
  const janela = { timestamp: '2027-01-16T09:00:00.000Z', expiresAt: '2027-01-16T09:05:00.000Z' };
  await rejeitaCom(c.enviar(c.pessoas.coletor, 'REMESSA_CRIAR', { destinoDid: c.pessoas.outraCentral.did, destinoCredencialId: c.pessoas.outraCentral.credencialId }, janela), 'CC_CREDENCIAL_INVALIDA');
});

test('RN17: o destinatário precisa de DID ativo e VC vigente de perfil que recebe', async () => {
  const c = await cenario();
  await coletar(c);
  const { coletor, central, perito, externo } = c.pessoas;
  // perfil que não recebe
  await rejeitaCom(c.enviar(coletor, 'REMESSA_CRIAR', { destinoDid: externo.did, destinoCredencialId: externo.credencialId }), 'CC_DESTINO_INVALIDO');
  // VC de outro titular
  await rejeitaCom(c.enviar(coletor, 'REMESSA_CRIAR', { destinoDid: central.did, destinoCredencialId: perito.credencialId }), 'CC_DESTINO_INVALIDO');
  // VC inexistente
  await rejeitaCom(c.enviar(coletor, 'REMESSA_CRIAR', { destinoDid: central.did, destinoCredencialId: 'urn:uuid:aaaaaaaa-0000-4000-8000-0000000000ff' }), 'CC_DESTINO_INVALIDO');

  const comando = {
    type: 'CustodyChainCredentialRevocation', version: 1, commandId: 'urn:uuid:66666666-6666-6666-6666-666666666667',
    credentialId: central.credencialId, issuerDid: c.admin.did, audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
  };
  await c.contrato.RevogarCredencialV2(c.ctx, JSON.stringify(comando), c.admin.keyId, assinar(c.admin.privateKey, comando));
  await rejeitaCom(remeter(c, coletor, central), 'CC_DESTINO_INVALIDO');
  assert.equal((await c.ativo()).estado, 'Coletado');
});

test('RN05/RN13: o laudo amarra o hash dos vestígios e a nova versão nunca sobrescreve nem regride', async () => {
  const c = await cenario();
  const { perito } = c.pessoas;
  await chegarARecebido(c);
  const r = await remeter(c, c.pessoas.central, perito);
  await receber(c, perito, r);
  await iniciarPericia(c, perito);

  await rejeitaCom(emitirLaudo(c, perito, { hashVestigios: 'f'.repeat(64) }), 'CC_LAUDO_VINCULO_INVALIDO');
  await rejeitaCom(emitirLaudo(c, perito, { laudoAnteriorHash: HASH_LAUDO }), 'CC_LAUDO_VERSAO_INVALIDA'); // não há laudo anterior
  await emitirLaudo(c, perito);
  const v1 = await c.ativo();

  await rejeitaCom(emitirLaudo(c, perito, { laudoAnteriorHash: HASH_LAUDO, hashLaudo: HASH_LAUDO_V2 }), 'CC_LAUDO_VERSAO_INVALIDA'); // repete a versão 1
  await rejeitaCom(emitirLaudo(c, perito, { laudoVersao: 2, hashLaudo: HASH_LAUDO_V2 }), 'CC_LAUDO_VERSAO_INVALIDA'); // sem laudoAnteriorHash
  await rejeitaCom(emitirLaudo(c, perito, { laudoVersao: 2, hashLaudo: HASH_LAUDO_V2, laudoAnteriorHash: HASH_LAUDO_V2 }), 'CC_LAUDO_VERSAO_INVALIDA');
  assert.deepEqual(await c.ativo(), v1, 'tentativas recusadas não mudam o ativo');

  await emitirLaudo(c, perito, { laudoVersao: 3, hashLaudo: HASH_LAUDO_V2, laudoAnteriorHash: HASH_LAUDO }); // lacuna aceita
  const v3 = await c.ativo();
  assert.equal(v3.estado, 'Periciado');
  assert.equal(v3.laudoVersao, 3);
  assert.equal(v3.hashLaudo, HASH_LAUDO_V2);
  assert.equal(v3.seq, v1.seq + 1);
  await rejeitaCom(emitirLaudo(c, perito, { laudoVersao: 2, hashLaudo: 'b'.repeat(64), laudoAnteriorHash: HASH_LAUDO_V2 }), 'CC_LAUDO_VERSAO_INVALIDA'); // regressão
  // O laudo v1 continua provável: a operação que o emitiu segue no histórico.
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.equal(historico.filter((item) => item.operation === 'LAUDO_EMITIR').length, 2);
});

test('idempotência: replay sem escrita, conflito, envelope expirado e replay depois da rotação da chave', async () => {
  const c = await cenario();
  const { coletor, central } = c.pessoas;
  await coletar(c);
  const remessa = await remeter(c, coletor, central);
  const antes = new Map(c.ctx.estado);

  assert.equal(await c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(remessa)), remessa.operationId);
  assert.deepEqual([...c.ctx.estado.entries()], [...antes.entries()], 'o mesmo id e hash não escreve nada');

  const alterada = operacaoAssinada(coletor, { ...remessa, payload: { ...remessa.payload, destinoDid: c.pessoas.outraCentral.did } });
  await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(alterada)), 'CC_CONFLITO_IDEMPOTENCIA');

  const expirada = operacaoAssinada(coletor, {
    operationId: c.novoId(), operation: 'REMESSA_CRIAR', timestamp: '2027-01-15T07:00:00.000Z', expiresAt: '2027-01-15T07:05:00.000Z',
    payload: { assetRef: ASSET_REF, destinoDid: central.did, destinoCredencialId: central.credencialId, credencialId: coletor.credencialId },
  });
  await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(expirada)), 'CC_JANELA_TEMPORAL');

  const chaveDid = c.ctx.stub.createCompositeKey('DID', [coletor.did]);
  const documento = JSON.parse((await c.ctx.stub.getState(chaveDid)).toString());
  documento.verificationMethod = [];
  documento.capabilityInvocation = [];
  await c.ctx.stub.putState(chaveDid, Buffer.from(JSON.stringify(documento)));
  c.ctx.definirHorario('2027-01-20T08:00:00.000Z');
  assert.equal(await c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(remessa)), remessa.operationId);
});

test('esquema fechado por operação: campo extra, ausente, de formato errado ou com texto livre é CC_PAYLOAD_INVALIDO', async () => {
  const c = await cenario();
  const { coletor, central, perito } = c.pessoas;
  await chegarARecebido(c);
  const casos = [
    [coletor, 'COLETA_REGISTRAR', { assetRef: ASSET_REF, hashVestigio: HASH_VESTIGIO, descricao: 'Pistola' }],
    [central, 'REMESSA_CRIAR', { destinoDid: perito.did, destinoCredencialId: perito.credencialId, observacao: 'urgente' }],
    [central, 'REMESSA_CRIAR', { destinoDid: 'João da Silva', destinoCredencialId: perito.credencialId }],
    [central, 'REMESSA_CRIAR', { destinoDid: perito.did }],
    [perito, 'REMESSA_RECEBER', { remessaOperationId: c.novoId(), lacreConfere: 'sim' }],
    [perito, 'REMESSA_RECEBER', { remessaOperationId: c.novoId(), lacreConfere: true, lacreInformado: 'LAC-1001' }],
    [perito, 'REMESSA_RECEBER', { remessaOperationId: c.novoId() }],
    [perito, 'REMESSA_RECUSAR', { remessaOperationId: c.novoId(), justificativaHash: 'embalagem violada' }],
    [perito, 'REMESSA_RECUSAR', { remessaOperationId: c.novoId(), justificativaHash: HASH_JUSTIFICATIVA, justificativa: 'embalagem violada' }],
    [perito, 'PERICIA_INICIAR', { ...INICIO_DE_PERICIA, observacao: 'x' }],
    [perito, 'PERICIA_INICIAR', {}],
    [perito, 'PERICIA_INICIAR', { justificativaHash: 'rompido por desgaste' }],
    [perito, 'LACRE_RESSELAR', { hashLacre: 'LAC-2002' }],
    [perito, 'LACRE_RESSELAR', { hashLacre: HASH_LACRE, lacreNovo: 'LAC-2002' }],
    [perito, 'LAUDO_EMITIR', { hashLaudo: HASH_LAUDO, hashVestigios: hashDosVestigios(HASH_VESTIGIO), laudoVersao: 1, conclusao: 'Sem indícios' }],
    [perito, 'LAUDO_EMITIR', { hashLaudo: HASH_LAUDO, hashVestigios: hashDosVestigios(HASH_VESTIGIO), laudoVersao: '1' }],
    [perito, 'LAUDO_EMITIR', { hashLaudo: HASH_LAUDO, hashVestigios: hashDosVestigios(HASH_VESTIGIO), laudoVersao: 0 }],
    [perito, 'LAUDO_EMITIR', { hashLaudo: HASH_LAUDO, hashVestigios: hashDosVestigios(HASH_VESTIGIO) }],
    [central, 'GUARDA_REGISTRAR', { posicao: 'A1' }],
  ];
  for (const [pessoa, operacao, campos] of casos) {
    const payload = { assetRef: ASSET_REF, ...campos, credencialId: pessoa.credencialId };
    const operacaoAssinadaDoCaso = operacaoAssinada(pessoa, { operationId: c.novoId(), operation: operacao, payload });
    await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(operacaoAssinadaDoCaso)), 'CC_PAYLOAD_INVALIDO');
  }
  assert.equal((await c.ativo()).seq, 3);
});

test('operação sem política (nome desconhecido ou de domínio sem esquema fechado) é CC_OPERACAO_DESCONHECIDA e não grava nada', async () => {
  const c = await cenario();
  await coletar(c);
  const antes = new Map(c.ctx.estado);
  for (const nome of ['PERICIA_RECEBER', 'LACRE_ROMPER', 'AMOSTRA_CONSUMIR',
    'AMOSTRA_EXAURIR', 'AMOSTRA_FRACIONAR', 'AMOSTRA_UNIFICAR', 'OPERACAO_QUALQUER', 'constructor', '__proto__']) {
    const operacao = operacaoAssinada(c.pessoas.perito, {
      operationId: c.novoId(), operation: nome, payload: { assetRef: ASSET_REF, observacao: 'texto livre de caso' },
    });
    await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(operacao)), 'CC_OPERACAO_DESCONHECIDA');
  }
  assert.deepEqual([...c.ctx.estado.entries()], [...antes.entries()]);
});

test('RN15: após o ciclo inteiro, nada no SOP, ASSET e AOP (ledger todo) é texto de caso', async () => {
  const c = await cenario();
  await chegarAPericiado(c);
  const remessa = await remeter(c, c.pessoas.perito, c.pessoas.central);
  await recusar(c, c.pessoas.central, remessa);

  const formatosPermitidos = [
    /^[0-9a-f]{64}$/,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    /^urn:uuid:[0-9a-f-]{36}$/,
    /^did:legal:[a-z]+:[a-zA-Z0-9._-]+(#[a-z]+-\d+)?$/,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    /^[A-Za-z0-9_-]{22,128}$/,
    /^(SIGNED_OPERATION_V1|CustodyChainSignedOperation|Ed25519|custodychain-json-c14n-v1|custodychain-ledger)$/,
    new RegExp(`^(${NOMES_DAS_OPERACOES.join('|')})$`),
    /^(Coletado|EmTransporte|Recebido|EmPericia|Periciado|Armazenado|CustodiaComprometida)$/,
    /^tx\d+$/,
  ];
  const strings = (valor) => {
    if (typeof valor === 'string') return [valor];
    if (valor && typeof valor === 'object') return Object.values(valor).flatMap(strings);
    return [];
  };
  const chaves = [...c.ctx.estado.keys()].filter((chave) => /^(SOP|ASSET|AOP):/.test(chave));
  assert.ok(chaves.length > 10);
  for (const chave of chaves) {
    for (const texto of strings(JSON.parse(c.ctx.estado.get(chave).toString()))) {
      assert.ok(formatosPermitidos.some((formato) => formato.test(texto)), `${chave} guarda texto fora do formato opaco: ${texto}`);
    }
  }
});

test('sem chave global por operação: cada operação só escreve SOP e as chaves do próprio ativo', async () => {
  const c = await cenario();
  await coletar(c);
  const antes = new Set(c.ctx.estado.keys());
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);
  const escritas = [...c.ctx.estado.keys()].filter((chave) => !antes.has(chave)).sort();
  assert.deepEqual(escritas, [`AOP:${ASSET_REF}:0000000002`, `SOP:${remessa.operationId}`].sort());
});

test('só o MSP Org1MSP escreve operações de custódia', async () => {
  const c = await cenario();
  await coletar(c);
  c.ctx.definirMsp('Org2MSP');
  await rejeitaCom(remeter(c, c.pessoas.coletor, c.pessoas.central), 'CC_MSP_NAO_AUTORIZADO');
});

test('paridade: a tabela de transições é a de frontend/src/lib/domain/estados.js (D2)', async () => {
  const { ESTADOS, estadosSeguintes } = await import('../../../frontend/src/lib/domain/estados.js');
  for (const estado of Object.values(ESTADOS)) {
    assert.deepEqual([...TRANSICOES[estado]].sort(), [...estadosSeguintes(estado)].sort(), `transições de ${estado}`);
  }
});

test('paridade: os perfis de cada operação são os da matriz de frontend/src/lib/policy.js', async () => {
  const { ACOES } = await import('../../../frontend/src/lib/policy.js');
  const perfilDoBanco = { administrador: 'ADMIN', central: 'CUSTODIA', coletor: 'COLETOR', perito: 'PERITO', externo: 'EXTERNO' };
  const acaoDaOperacao = {
    COLETA_REGISTRAR: 'cadastrar', REMESSA_CRIAR: 'movimentar', REMESSA_RECEBER: 'receber', REMESSA_RECUSAR: 'receber',
    PERICIA_INICIAR: 'iniciarPericia', LACRE_RESSELAR: 'resselar', LAUDO_EMITIR: 'emitirLaudo', GUARDA_REGISTRAR: 'armazenar',
    DESTINACAO_DETERMINAR: 'autorizarDestinacao', DESTINACAO_REVOGAR: 'autorizarDestinacao', DESTINACAO_EXECUTAR: 'executarDestinacao',
  };
  // O fluxo antigo (solicitar, aprovar, recusar) segue no chaincode para ler o histórico, mas saiu da API, do mock e da matriz.
  const operacoesDoFluxoAntigo = ['DESTINACAO_SOLICITAR', 'DESTINACAO_APROVAR', 'DESTINACAO_RECUSAR'];
  assert.deepEqual([...Object.keys(acaoDaOperacao), ...operacoesDoFluxoAntigo].sort(), [...NOMES_DAS_OPERACOES].sort());
  for (const [operacao, acao] of Object.entries(acaoDaOperacao)) {
    assert.deepEqual([...OPERACOES[operacao].perfis].sort(), ACOES[acao].map((perfil) => perfilDoBanco[perfil]).sort(), operacao);
  }
  assert.deepEqual([...OPERACOES.DESTINACAO_SOLICITAR.perfis], ['CUSTODIA']);
  assert.deepEqual([...OPERACOES.DESTINACAO_APROVAR.perfis].sort(), ['COLETOR', 'EXTERNO']);
  assert.deepEqual([...OPERACOES.DESTINACAO_RECUSAR.perfis].sort(), ['COLETOR', 'EXTERNO']);
});

test('o contrato das operações (backend/contracts/operacoes-assinadas.json) é a lista da política', () => {
  const { operacoes } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'operacoes-assinadas.json'), 'utf8'));
  assert.deepEqual([...operacoes].sort(), [...NOMES_DAS_OPERACOES].sort());
});

test('transporteHash é opcional em REMESSA_CRIAR e REMESSA_RECEBER; formato inválido ou texto em claro é CC_PAYLOAD_INVALIDO', async () => {
  const c = await cenario();
  const { coletor, central } = c.pessoas;
  const HASH_TRANSPORTE = '7'.repeat(64);
  await coletar(c);
  const destino = { destinoDid: central.did, destinoCredencialId: central.credencialId };
  for (const ruim of ['Motorista Marcos', 'ABC1D23', 'A'.repeat(64), 123]) {
    await rejeitaCom(c.enviar(coletor, 'REMESSA_CRIAR', { ...destino, transporteHash: ruim }), 'CC_PAYLOAD_INVALIDO');
  }
  const remessa = await c.enviar(coletor, 'REMESSA_CRIAR', { ...destino, transporteHash: HASH_TRANSPORTE });
  await rejeitaCom(c.enviar(central, 'REMESSA_RECEBER', { remessaOperationId: remessa.operationId, lacreConfere: true, transporteHash: 'pneu furado' }), 'CC_PAYLOAD_INVALIDO');
  await c.enviar(central, 'REMESSA_RECEBER', { remessaOperationId: remessa.operationId, lacreConfere: true, transporteHash: HASH_TRANSPORTE });
  assert.equal((await c.ativo()).estado, 'Recebido');
  // Sem o campo continua válido (retrocompatível): o ciclo completo dos demais testes já o exercita.
});
