// Autoria: Lucas Barros Mota (2026)
// R-08: o número do procedimento contra os vetores congelados (backend/contracts/procedimento-numero-vectors.json). O frontend roda os
// mesmos vetores em frontend/src/lib/domain/procedimento.test.js; os dois lados precisam dar exatamente o mesmo resultado.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vetores = require('../../contracts/procedimento-numero-vectors.json');
const {
  AVISOS_DO_NUMERO, TAMANHO_DO_NUMERO, LIMITE_DO_NOME_DA_OPERACAO, interpretarNumeroDoProcedimento, digitoVerificadorCnjConfere,
  normalizarNomeDaOperacao, termoDeRegistroDoProcedimento, nomeDoArquivoDoTermo,
} = require('../src/domain/procedimento');
const { PROCESSOS } = require('../src/domain/consultas');

test('vetores: cada número digitado dá o número gravado, as chaves de busca, o formato e os avisos do contrato', () => {
  for (const { nome, entrada, esperado } of vetores.casos) {
    assert.deepEqual(interpretarNumeroDoProcedimento(entrada), esperado, nome);
  }
});

test('as constantes da API são as do contrato (tamanho, nome da operação, tipos e avisos)', () => {
  assert.deepEqual([TAMANHO_DO_NUMERO.minimo, TAMANHO_DO_NUMERO.maximo, LIMITE_DO_NOME_DA_OPERACAO],
    [vetores.tamanhoMinimo, vetores.tamanhoMaximo, vetores.limiteDoNomeDaOperacao]);
  assert.deepEqual([...PROCESSOS.tipos], vetores.tipos);
  assert.deepEqual(Object.values(AVISOS_DO_NUMERO), vetores.avisos);
});

test('dígito verificador CNJ: confere no número válido e não confere ao trocar um dígito', () => {
  assert.equal(digitoVerificadorCnjConfere('9000001-51.2026.8.14.0001'), true);
  assert.equal(digitoVerificadorCnjConfere('9000001-51.2026.8.14.0002'), false);
});

test('texto que não é string não quebra a interpretação: número vazio, sem chaves e formato inválido', () => {
  for (const entrada of [undefined, null, 42, {}]) {
    assert.deepEqual(interpretarNumeroDoProcedimento(entrada), { numero: '', chavesDeBusca: [], formatoValido: false, avisos: [] });
  }
});

test('nome da operação: aparado; vazio ou ausente vira null; o que não é texto é inválido (undefined)', () => {
  assert.equal(normalizarNomeDaOperacao('  Caso Cedro  '), 'Caso Cedro');
  assert.equal(normalizarNomeDaOperacao('   '), null);
  assert.equal(normalizarNomeDaOperacao(undefined), null);
  assert.equal(normalizarNomeDaOperacao(null), null);
  assert.equal(normalizarNomeDaOperacao(7), undefined);
});

test('termo de registro do procedimento: documento, versão e os dados do registro; arquivo com o id do procedimento', () => {
  const termo = termoDeRegistroDoProcedimento({ processoId: '9', numero: 'IPL 1/2026', tipo: 'INQUERITO', intervenienteId: '3', registradoEm: '2026-12-11T10:00:00.000Z' });
  assert.deepEqual(termo, {
    documento: 'TERMO_DE_REGISTRO_DE_PROCEDIMENTO', versao: 1, processoId: '9', numero: 'IPL 1/2026', tipo: 'INQUERITO', intervenienteId: '3',
    registradoEm: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(nomeDoArquivoDoTermo('9'), 'termo-registro-procedimento-9.json');
});
