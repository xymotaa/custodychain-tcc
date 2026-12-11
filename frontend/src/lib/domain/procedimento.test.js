// Autoria: Lucas Barros Mota (2026)
// R-08: o número do procedimento contra os vetores congelados (backend/contracts/procedimento-numero-vectors.json), os mesmos da API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AVISOS_DO_NUMERO, TAMANHO_DO_NUMERO, LIMITE_DO_NOME_DA_OPERACAO, MENSAGEM_DO_AVISO, interpretarNumeroDoProcedimento, normalizarNomeDaOperacao,
} from './procedimento.js';
import { CONSULTAS } from './consultas.js';

const vetores = JSON.parse(readFileSync(new URL('../../../../backend/contracts/procedimento-numero-vectors.json', import.meta.url), 'utf8'));

test('vetores: cada número digitado dá o número gravado, as chaves de busca, o formato e os avisos do contrato', () => {
  for (const { nome, entrada, esperado } of vetores.casos) {
    assert.deepEqual(interpretarNumeroDoProcedimento(entrada), esperado, nome);
  }
});

test('as constantes do frontend são as do contrato; todo aviso tem mensagem', () => {
  assert.deepEqual([TAMANHO_DO_NUMERO.minimo, TAMANHO_DO_NUMERO.maximo, LIMITE_DO_NOME_DA_OPERACAO],
    [vetores.tamanhoMinimo, vetores.tamanhoMaximo, vetores.limiteDoNomeDaOperacao]);
  assert.deepEqual([...CONSULTAS.processos.tipos], vetores.tipos);
  assert.deepEqual(Object.values(AVISOS_DO_NUMERO), vetores.avisos);
  for (const aviso of vetores.avisos) assert.ok(MENSAGEM_DO_AVISO[aviso], aviso);
});

test('nome da operação: aparado; vazio ou ausente vira null; o que não é texto é inválido (undefined)', () => {
  assert.equal(normalizarNomeDaOperacao('  Caso Cedro  '), 'Caso Cedro');
  assert.equal(normalizarNomeDaOperacao(''), null);
  assert.equal(normalizarNomeDaOperacao(undefined), null);
  assert.equal(normalizarNomeDaOperacao(7), undefined);
});
