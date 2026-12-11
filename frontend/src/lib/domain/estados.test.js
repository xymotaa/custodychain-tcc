// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESTADOS as E, podeTransitar, transitar, estadoAposRecusa, estadoAposRecebimento, ehTerminal, estadosSeguintes } from './estados.js';

const VALIDAS = [
  [E.RECONHECIDO, E.COLETADO],
  [E.COLETADO, E.EM_TRANSPORTE],
  [E.EM_TRANSPORTE, E.RECEBIDO],
  [E.EM_TRANSPORTE, E.CUSTODIA_COMPROMETIDA],
  [E.RECEBIDO, E.EM_PERICIA],
  [E.RECEBIDO, E.ARMAZENADO],
  [E.RECEBIDO, E.EM_TRANSPORTE], // D2
  [E.EM_PERICIA, E.PERICIADO],
  [E.PERICIADO, E.ARMAZENADO],
  [E.PERICIADO, E.EM_TRANSPORTE], // D2
  [E.CUSTODIA_COMPROMETIDA, E.ARMAZENADO],
  [E.CUSTODIA_COMPROMETIDA, E.EM_TRANSPORTE], // D2
  [E.CUSTODIA_COMPROMETIDA, E.EM_PERICIA], // R-06
  [E.ARMAZENADO, E.DESCARTADO],
];

for (const [de, para] of VALIDAS) {
  test(`permite ${de} -> ${para}`, () => assert.equal(transitar(de, para), para));
}

test('rejeita todas as transições fora da tabela', () => {
  const todos = Object.values(E);
  const validas = new Set(VALIDAS.map(([a, b]) => `${a}>${b}`));
  for (const de of todos) {
    for (const para of todos) {
      if (!validas.has(`${de}>${para}`)) {
        assert.equal(podeTransitar(de, para), false, `${de} -> ${para} deveria ser inválida`);
        assert.throws(() => transitar(de, para), /Transição inválida/);
      }
    }
  }
});

test('pular etapas é inválido (Coletado direto para Recebido)', () => {
  assert.throws(() => transitar(E.COLETADO, E.RECEBIDO));
});

test('Descartado é terminal e nenhum estado leva a remoção do vestígio', () => {
  assert.equal(ehTerminal(E.DESCARTADO), true);
  assert.equal(Object.values(E).filter(ehTerminal).length, 1);
});

test('estado desconhecido falha cedo', () => {
  assert.throws(() => estadosSeguintes('Inexistente'), /Estado desconhecido/);
});

test('RN19: a recusa devolve o estado anterior à remessa (D2: de qualquer estado que transporta)', () => {
  for (const anterior of [E.COLETADO, E.RECEBIDO, E.PERICIADO, E.CUSTODIA_COMPROMETIDA]) {
    assert.equal(estadoAposRecusa(anterior), anterior);
  }
});

test('RN19: estado anterior que não transporta é erro', () => {
  assert.throws(() => estadoAposRecusa(E.EM_PERICIA));
  assert.throws(() => estadoAposRecusa(E.EM_TRANSPORTE));
  assert.throws(() => estadoAposRecusa(E.ARMAZENADO));
});

test('RN21/S1: lacre divergente ou custódia já comprometida resulta em CustodiaComprometida', () => {
  assert.equal(estadoAposRecebimento(E.COLETADO, true), E.RECEBIDO);
  assert.equal(estadoAposRecebimento(E.COLETADO, false), E.CUSTODIA_COMPROMETIDA);
  assert.equal(estadoAposRecebimento(E.CUSTODIA_COMPROMETIDA, true), E.CUSTODIA_COMPROMETIDA);
  assert.equal(estadoAposRecebimento(E.CUSTODIA_COMPROMETIDA, false), E.CUSTODIA_COMPROMETIDA);
});

test('R-06: a marca persistente de não conformidade mantém CustodiaComprometida no recebimento, mesmo com lacre conferido', () => {
  assert.equal(estadoAposRecebimento(E.PERICIADO, true, true), E.CUSTODIA_COMPROMETIDA);
  assert.equal(estadoAposRecebimento(E.PERICIADO, true, false), E.RECEBIDO);
  assert.equal(estadoAposRecebimento(E.PERICIADO, true), E.RECEBIDO, 'sem o terceiro argumento a marca não conta (compatível com o contrato antigo)');
});

test('R-06: Armazenado e Periciado continuam sem voltar à perícia (P-08 aberta)', () => {
  assert.equal(podeTransitar(E.ARMAZENADO, E.EM_PERICIA), false);
  assert.equal(podeTransitar(E.PERICIADO, E.EM_PERICIA), false);
});
