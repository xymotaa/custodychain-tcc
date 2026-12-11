// Autoria: Lucas Barros Mota (2026)
// R-06: a perícia também começa em CustodiaComprometida, e a marca `custodiaComprometida` do ativo nunca se perde
// (a perícia e a reselagem tiram o ESTADO, não a não conformidade). Contrato real sobre o stub em memória.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hashDosVestigios, estadoAposRecebimento } = require('../lib/politicaDeCustodia');
const {
  ASSET_REF, HASH_VESTIGIO, rejeitaCom, cenario, remeter, receber, chegarARecebido,
} = require('../suporte-teste/cenarioDeCustodia');

const HASH_JUSTIFICATIVA = 'e'.repeat(64);
const HASH_LACRE = '1'.repeat(64);

const iniciarPericia = (c, quem) => c.enviar(quem, 'PERICIA_INICIAR', { justificativaHash: HASH_JUSTIFICATIVA });
const emitirLaudo = (c, quem) => c.enviar(quem, 'LAUDO_EMITIR', {
  hashLaudo: 'c'.repeat(64), hashVestigios: hashDosVestigios(HASH_VESTIGIO), laudoVersao: 1,
});
const resselar = (c, quem) => c.enviar(quem, 'LACRE_RESSELAR', { hashLacre: HASH_LACRE });
const recusar = (c, quem, remessa) =>
  c.enviar(quem, 'REMESSA_RECUSAR', { remessaOperationId: remessa.operationId, justificativaHash: HASH_JUSTIFICATIVA });

/** Coletado -> Recebido (Central) -> CustodiaComprometida (o Perito recebe com o lacre divergente). */
async function chegarAComprometidoComOPerito(c) {
  await chegarARecebido(c);
  await receber(c, c.pessoas.perito, await remeter(c, c.pessoas.central, c.pessoas.perito), false);
  assert.equal((await c.ativo()).estado, 'CustodiaComprometida');
}

/** Estado do ledger da sequência 1: o ASSET não tem o campo `custodiaComprometida`. */
function removerMarcaDoAtivo(c) {
  const chave = `ASSET:${ASSET_REF}`;
  const { custodiaComprometida, ...semMarca } = JSON.parse(c.ctx.estado.get(chave).toString());
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(semMarca)));
}

test('o Perito custodiante inicia a perícia em CustodiaComprometida; o lacre é rompido (R1) e a marca é gravada', async () => {
  const c = await cenario();
  await chegarAComprometidoComOPerito(c);
  await iniciarPericia(c, c.pessoas.perito);
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'EmPericia');
  assert.equal(ativo.lacreRompido, true);
  assert.equal(ativo.custodiaComprometida, true);
});

test('quem não é o Perito custodiante não inicia a perícia em CustodiaComprometida', async () => {
  const c = await cenario();
  await chegarAComprometidoComOPerito(c);
  await rejeitaCom(iniciarPericia(c, c.pessoas.central), 'CC_NAO_AUTORIZADO');
  assert.equal((await c.ativo()).estado, 'CustodiaComprometida');
});

test('a marca persiste por EmPericia, Periciado, reselagem e transporte; o recebimento volta a CustodiaComprometida mesmo com lacre conferido', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarAComprometidoComOPerito(c);
  const observados = [];
  for (const etapa of [iniciarPericia, emitirLaudo, resselar]) {
    await etapa(c, perito);
    observados.push(await c.ativo());
  }
  assert.deepEqual(observados.map((a) => a.estado), ['EmPericia', 'Periciado', 'Periciado']);
  assert.ok(observados.every((a) => a.custodiaComprometida === true));

  const devolucao = await remeter(c, perito, central);
  const emTransporte = await c.ativo();
  assert.equal(emTransporte.estado, 'EmTransporte');
  assert.equal(emTransporte.custodiaComprometida, true);

  await receber(c, central, devolucao, true);
  const recebido = await c.ativo();
  assert.equal(recebido.estado, 'CustodiaComprometida', 'a marca impede que o lacre novo "lave" a não conformidade');
  assert.equal(recebido.custodiaComprometida, true);
  assert.equal(recebido.custodianDid, central.did);
});

test('a recusa da remessa preserva a marca', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarAComprometidoComOPerito(c);
  for (const etapa of [iniciarPericia, emitirLaudo, resselar]) await etapa(c, perito);
  await recusar(c, central, await remeter(c, perito, central));
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'Periciado');
  assert.equal(ativo.custodianDid, perito.did);
  assert.equal(ativo.custodiaComprometida, true);
});

test('ativo antigo (CustodiaComprometida sem a marca) ganha a marca na próxima operação', async () => {
  const c = await cenario();
  await chegarAComprometidoComOPerito(c);
  removerMarcaDoAtivo(c);
  assert.ok(!('custodiaComprometida' in await c.ativo()));
  await iniciarPericia(c, c.pessoas.perito);
  assert.equal((await c.ativo()).custodiaComprometida, true);
});

test('ativo antigo em EmTransporte com estadoAnterior CustodiaComprometida: o recebimento marca e segue comprometido', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarAComprometidoComOPerito(c);
  const remessa = await remeter(c, perito, central);
  removerMarcaDoAtivo(c);
  await receber(c, central, remessa, true);
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'CustodiaComprometida');
  assert.equal(ativo.custodiaComprometida, true);
});

test('sem não conformidade o campo custodiaComprometida fica ausente em todo o ciclo (a forma do ativo não muda)', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarARecebido(c);
  await receber(c, perito, await remeter(c, central, perito), true);
  await iniciarPericia(c, perito);
  await emitirLaudo(c, perito);
  await resselar(c, perito);
  await receber(c, central, await remeter(c, perito, central), true);
  await c.enviar(central, 'GUARDA_REGISTRAR', {});
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'Armazenado');
  assert.ok(!('custodiaComprometida' in ativo));
});

test('Periciado e Armazenado continuam sem poder iniciar nova perícia (CC_TRANSICAO_INVALIDA)', async () => {
  const c = await cenario();
  const { central, perito } = c.pessoas;
  await chegarARecebido(c);
  await receber(c, perito, await remeter(c, central, perito), true);
  await iniciarPericia(c, perito);
  await emitirLaudo(c, perito);
  await resselar(c, perito);
  await rejeitaCom(iniciarPericia(c, perito), 'CC_TRANSICAO_INVALIDA'); // Periciado

  // Armazenado sob custódia do Perito só existe por edição direta do stub: isola a regra de transição da de perfil.
  const chave = `ASSET:${ASSET_REF}`;
  const ativo = JSON.parse(c.ctx.estado.get(chave).toString());
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify({ ...ativo, estado: 'Armazenado', lacreRompido: false })));
  await rejeitaCom(iniciarPericia(c, perito), 'CC_TRANSICAO_INVALIDA'); // Armazenado
});

test('estadoAposRecebimento: a marca prévia compromete mesmo com lacre conferido e estado anterior limpo', () => {
  assert.equal(estadoAposRecebimento('Recebido', true), 'Recebido');
  assert.equal(estadoAposRecebimento('Recebido', true, false), 'Recebido');
  assert.equal(estadoAposRecebimento('Periciado', true, true), 'CustodiaComprometida');
  assert.equal(estadoAposRecebimento('Recebido', false), 'CustodiaComprometida');
  assert.equal(estadoAposRecebimento('CustodiaComprometida', true), 'CustodiaComprometida');
});
