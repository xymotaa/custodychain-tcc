// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIPOS_DE_DOCUMENTO_DO_VINCULO, ROTULO_DO_DOCUMENTO_DO_VINCULO, ROTULO_DA_SITUACAO_DO_VINCULO } from './vinculo.js';
import { MOTIVOS_DE_RECUSA, ROTULO_DO_MOTIVO_DE_RECUSA, TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR } from './vestigio.js';
import { ROTULO_DESTINACAO } from '../format.js';

test('todo tipo de documento do vínculo tem rótulo, e as situações têm rótulo', () => {
  assert.deepEqual(Object.keys(ROTULO_DO_DOCUMENTO_DO_VINCULO), [...TIPOS_DE_DOCUMENTO_DO_VINCULO]);
  assert.deepEqual(Object.keys(ROTULO_DA_SITUACAO_DO_VINCULO), ['VIGENTE', 'VENCIDO']);
});

test('todo motivo de recusa e todo tipo de destinação (inclusive o anterior) tem rótulo; os novos são cinco, sem a guarda de contraprova', () => {
  assert.deepEqual(Object.keys(ROTULO_DO_MOTIVO_DE_RECUSA), [...MOTIVOS_DE_RECUSA]);
  assert.equal(MOTIVOS_DE_RECUSA.length, 8);
  assert.equal(TIPOS_DE_DESTINACAO.length, 5);
  assert.ok(!TIPOS_DE_DESTINACAO.includes('GUARDA_CONTRAPROVA') && !TIPOS_DE_DESTINACAO.includes(TIPO_DE_DESTINACAO_ANTERIOR));
  for (const tipo of [...TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR]) assert.ok(ROTULO_DESTINACAO[tipo], tipo);
  assert.equal(ROTULO_DESTINACAO[TIPO_DE_DESTINACAO_ANTERIOR], 'Devolução ao interessado (anterior)');
});
