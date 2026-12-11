// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotuloDoProcedimento, nomeSecundarioDoProcedimento, procedimentoDoVestigio, iniciais } from './format.js';

test('R-02: o procedimento se identifica por "número · tipo", com o tipo por extenso', () => {
  assert.equal(rotuloDoProcedimento({ numero: '9000001-30.2026.8.14.0001', tipo: 'PROCESSO' }), '9000001-30.2026.8.14.0001 · Processo');
  assert.equal(rotuloDoProcedimento({ numero: 'IPL 90001/2026.000123', tipo: 'INQUERITO' }), 'IPL 90001/2026.000123 · Inquérito');
  assert.equal(rotuloDoProcedimento({ numero: '1', tipo: 'NOTICIA_DE_FATO' }), '1 · Notícia de fato');
  assert.equal(rotuloDoProcedimento({ numero: '1', tipo: 'PIC' }), '1 · PIC');
});

test('R-02: dados faltando não deixam separador solto; tipo desconhecido aparece como veio', () => {
  assert.equal(rotuloDoProcedimento({ numero: '1' }), '1');
  assert.equal(rotuloDoProcedimento({ tipo: 'PROCESSO' }), 'Processo');
  assert.equal(rotuloDoProcedimento({ numero: '1', tipo: 'BO' }), '1 · BO');
  assert.equal(rotuloDoProcedimento({}), '');
  assert.equal(rotuloDoProcedimento(), '');
});

test('R-02: o nome da operação é a informação secundária, do procedimento ou do vestígio; nunca "undefined"', () => {
  assert.equal(nomeSecundarioDoProcedimento({ nomeOperacao: ' Caso Ipê ' }), 'Caso Ipê');
  assert.equal(nomeSecundarioDoProcedimento({ procedimentoNome: 'Caso Jatobá' }), 'Caso Jatobá');
  assert.equal(nomeSecundarioDoProcedimento({}), '');
  assert.equal(nomeSecundarioDoProcedimento(undefined), '');
});

test('o procedimento embutido no vestígio alimenta os dois formatadores', () => {
  const procedimento = procedimentoDoVestigio({ procedimentoNumero: 'N-1', procedimentoTipo: 'INQUERITO', procedimentoNome: 'Caso Aroeira' });
  assert.deepEqual(procedimento, { numero: 'N-1', tipo: 'INQUERITO', nomeOperacao: 'Caso Aroeira' });
  assert.equal(rotuloDoProcedimento(procedimento), 'N-1 · Inquérito');
  assert.equal(nomeSecundarioDoProcedimento(procedimento), 'Caso Aroeira');
});

test('iniciais do avatar: primeiro e último nome, em maiúsculas; "?" quando não há nome', () => {
  assert.equal(iniciais('Lucas Barros Mota'), 'LM');
  assert.equal(iniciais('  ana  '), 'A');
  assert.equal(iniciais('élida de souza'), 'ÉS');
  assert.equal(iniciais(''), '?');
  assert.equal(iniciais(undefined), '?');
});
