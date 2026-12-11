// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarComprovante, montarRelatorioDoProcesso, resultadoDaVerificacao } from './relatorios.js';

const HASH = 'a'.repeat(64);
const PARTES = {
  vestigio: { id: '7', rotuloRE: 'RE-2026-0007', rotuloRC: 'RC-2026-001', tipo: 'Documento', estado: 'Periciado', anexo: { sha256: 'b'.repeat(64) } },
  processo: { id: '1', numero: '0001234-56.2026.8.14.0001', tipo: 'PROCESSO', nomeOperacao: 'Caso Ipê' },
  eventos: [
    { seq: 1, tipo: 'cadastro', em: '2026-10-01T10:00:00.000Z', autorNome: 'Clara', para: 'Coletado', hash: 'h1', confirmado: true },
    { seq: 2, tipo: 'emitirLaudo', em: '2026-10-02T10:00:00.000Z', autorNome: 'Paulo', de: 'EmPericia', para: 'Periciado', hash: 'h2', confirmado: true },
  ],
  integridade: { situacao: 'VERIFICADO', integro: true, hashRegistrado: HASH, hashRecalculado: HASH, ancoradoEm: '2026-10-01T10:00:01.000Z', eventos: [{ seq: 1, ok: true, txId: 'tx-1', bloco: 4 }, { seq: 2, ok: true, txId: 'tx-2', bloco: 9 }] },
  laudos: [
    { versao: 1, hashLaudo: 'c'.repeat(64), conteudo: 'texto sigiloso v1', emitidoEm: '2026-10-02T10:00:00.000Z', vigente: false },
    { versao: 2, hashLaudo: 'd'.repeat(64), conteudo: 'texto sigiloso v2', emitidoEm: '2026-10-03T10:00:00.000Z', vigente: true },
  ],
  geradoEm: '2026-11-01T00:00:00.000Z',
  simulado: false,
};

test('comprovante: hash, carimbo, txId e bloco por evento, resultado do verificador e o procedimento por "número · tipo" (R-02)', () => {
  const c = montarComprovante(PARTES);
  assert.equal(c.vestigio.processo, '0001234-56.2026.8.14.0001 · Processo');
  assert.equal(c.vestigio.procedimentoNome, 'Caso Ipê');
  assert.equal(c.vestigio.hashVestigio, HASH);
  assert.deepEqual(c.eventos.map((e) => [e.seq, e.txId, e.bloco, e.integro]), [[1, 'tx-1', 4, true], [2, 'tx-2', 9, true]]);
  assert.equal(c.verificacao.resultado, 'INTEGRO');
  assert.deepEqual([c.geradoEm, c.simulado], ['2026-11-01T00:00:00.000Z', false]);
});

test('comprovante: do laudo só a versão vigente, o hash e o instante; nunca o texto', () => {
  const { laudoVigente } = montarComprovante(PARTES);
  assert.deepEqual(laudoVigente, { versao: 2, hashLaudo: 'd'.repeat(64), emitidoEm: '2026-10-03T10:00:00.000Z', arquivo: null });
  assert.ok(!JSON.stringify(montarComprovante(PARTES)).includes('sigiloso'));
  assert.equal(montarComprovante({ ...PARTES, laudos: [] }).laudoVigente, null);
});

test('resultado do verificador: Íntegro, Divergente, Pendente e Falha', () => {
  assert.equal(resultadoDaVerificacao({ situacao: 'VERIFICADO', integro: false }), 'DIVERGENTE');
  assert.equal(resultadoDaVerificacao({ integro: true }), 'INTEGRO');
  assert.equal(resultadoDaVerificacao({ situacao: 'PENDENTE', integro: false }), 'PENDENTE');
  assert.equal(resultadoDaVerificacao({ situacao: 'FALHA', integro: false }), 'FALHA');
});

test('evento ainda sem recibo (mock ou pendente) fica com txId e bloco nulos', () => {
  const c = montarComprovante({ ...PARTES, integridade: { ...PARTES.integridade, eventos: [] } });
  assert.deepEqual(c.eventos.map((e) => [e.txId, e.bloco, e.integro]), [[null, null, null], [null, null, null]]);
});

test('relatório do processo: resumo por estado, contagens do verificador e laudo só com versão e hash', () => {
  const integro = montarComprovante(PARTES);
  const divergente = montarComprovante({
    ...PARTES, vestigio: { ...PARTES.vestigio, id: '8', rotuloRE: 'RE-2026-0008', estado: 'Coletado' },
    integridade: { ...PARTES.integridade, integro: false }, laudos: [],
  });
  const pendente = montarComprovante({
    ...PARTES, vestigio: { ...PARTES.vestigio, id: '9', rotuloRE: 'RE-2026-0009', estado: 'Coletado' },
    integridade: { situacao: 'PENDENTE', integro: false, hashRecalculado: HASH, eventos: [] }, laudos: [],
  });
  const relatorio = montarRelatorioDoProcesso({ processo: PARTES.processo, comprovantes: [integro, divergente, pendente], geradoEm: PARTES.geradoEm, simulado: true });
  assert.deepEqual(relatorio.processo, {
    id: '1', numero: '0001234-56.2026.8.14.0001', tipo: 'PROCESSO', nomeOperacao: 'Caso Ipê', rotulo: '0001234-56.2026.8.14.0001 · Processo',
  });
  assert.deepEqual(relatorio.resumo, { total: 3, porEstado: { Periciado: 1, Coletado: 2 }, integros: 1, divergentes: 1, pendentes: 1 });
  assert.deepEqual(relatorio.itens[0].laudoVigente, { versao: 2, hashLaudo: 'd'.repeat(64) });
  assert.equal(relatorio.itens[0].totalDeEventos, 2);
  assert.equal(relatorio.simulado, true);
  assert.ok(!JSON.stringify(relatorio).includes('sigiloso'), 'o texto do laudo nunca entra');
});
