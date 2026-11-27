// Autoria: Lucas Barros Mota (2026)
// Fluxo ANTIGO de destinação (D3: solicitar, aprovar, recusar), FECHADO para escrita: as três operações viram
// CC_OPERACAO_DESCONHECIDA e nada é gravado. O que elas já gravaram (destinacaoPendente, destinacao com aprovadorDid e o
// índice AOP) continua legível, e uma solicitação pendente antiga ainda bloqueia uma determinação nova. O fluxo atual
// (determinar, executar, revogar) está em destinacao-determinada.test.js.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ASSET_REF, HASH_VESTIGIO, rejeitaCom, cenario, chegarARecebido,
} = require('../suporte-teste/cenarioDeCustodia');
const { NOMES_DAS_OPERACOES } = require('../lib/politicaDeCustodia');

const HASH_DECISAO = '9'.repeat(64);
const HASH_JUSTIFICATIVA = 'e'.repeat(64);
const OPERACOES_FECHADAS = ['DESTINACAO_SOLICITAR', 'DESTINACAO_APROVAR', 'DESTINACAO_RECUSAR'];

async function chegarAArmazenado(c) {
  await chegarARecebido(c);
  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
}

/** Estado como o ledger da sequência 3 o deixou: edita o ASSET direto no stub (nenhuma operação antiga é aceita). */
function gravarNoAtivo(c, alteracoes) {
  const chave = `ASSET:${ASSET_REF}`;
  const ativo = { ...JSON.parse(c.ctx.estado.get(chave).toString()), ...alteracoes };
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(ativo)));
}

const solicitacaoLegada = (c) => ({
  solicitanteDid: c.pessoas.central.did, operationId: 'urn:uuid:cccccccc-0000-4000-8000-000000000001', tipo: 'DESCARTE', anexoSha256: HASH_DECISAO,
});

test('as três operações do fluxo antigo são CC_OPERACAO_DESCONHECIDA, em nenhum perfil, e nada é gravado', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const antes = await c.ativo();
  const chaves = new Set(c.ctx.estado.keys());
  const payloads = {
    DESTINACAO_SOLICITAR: { tipo: 'DESCARTE', autorizacaoAnexoSha256: HASH_DECISAO },
    DESTINACAO_APROVAR: { solicitacaoOperationId: c.novoId() },
    DESTINACAO_RECUSAR: { solicitacaoOperationId: c.novoId(), justificativaHash: HASH_JUSTIFICATIVA },
  };
  for (const operacao of OPERACOES_FECHADAS) {
    assert.ok(!NOMES_DAS_OPERACOES.includes(operacao), `${operacao} não deveria ter política`);
    for (const pessoa of [c.pessoas.central, c.pessoas.externo, c.pessoas.delegado]) {
      await rejeitaCom(c.enviar(pessoa, operacao, payloads[operacao]), 'CC_OPERACAO_DESCONHECIDA');
    }
  }
  assert.deepEqual(await c.ativo(), antes);
  assert.deepEqual([...c.ctx.estado.keys()].sort(), [...chaves].sort());
});

test('registro antigo continua legível: solicitação pendente e destinação aprovada (com aprovadorDid) em LerAtivo e no histórico', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  gravarNoAtivo(c, { destinacaoPendente: solicitacaoLegada(c) });
  assert.deepEqual((await c.ativo()).destinacaoPendente, solicitacaoLegada(c));

  const aprovada = {
    tipo: 'RESTITUICAO', anexoSha256: HASH_DECISAO, solicitanteDid: c.pessoas.central.did, aprovadorDid: c.pessoas.externo.did,
    solicitacaoOperationId: solicitacaoLegada(c).operationId,
  };
  gravarNoAtivo(c, { estado: 'Descartado', destinacaoPendente: undefined, destinacao: aprovada });
  const ativo = await c.ativo();
  assert.deepEqual([ativo.estado, ativo.destinacao, ativo.hashVestigio], ['Descartado', aprovada, HASH_VESTIGIO]);

  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.ok(historico.length > 0 && historico.every((item) => Number.isInteger(item.seq)));
});

test('uma solicitação pendente do fluxo antigo ainda bloqueia a determinação nova (CC_DESTINACAO_PENDENTE)', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  gravarNoAtivo(c, { destinacaoPendente: solicitacaoLegada(c) });
  await rejeitaCom(
    c.enviar(c.pessoas.externo, 'DESTINACAO_DETERMINAR', { tipo: 'DESCARTE', decisaoAnexoSha256: HASH_DECISAO }), 'CC_DESTINACAO_PENDENTE',
  );
});
