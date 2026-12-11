// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contraste, medir, lerAppCss } from './contraste-tokens.mjs';

test('contraste: preto sobre branco é 21:1 e a ordem dos argumentos não importa', () => {
  assert.equal(contraste([0, 0, 0], [255, 255, 255]).toFixed(2), '21.00');
  assert.equal(contraste([255, 255, 255], [11, 120, 201]), contraste([11, 120, 201], [255, 255, 255]));
});

test('tokens do app.css: todo par atinge o mínimo WCAG AA nos dois temas', () => {
  const abaixo = medir(lerAppCss()).flatMap(({ rotulo, minimo, claro, escuro }) => [
    ...(claro < minimo ? [`${rotulo} (claro ${claro.toFixed(2)})`] : []),
    ...(escuro < minimo ? [`${rotulo} (escuro ${escuro.toFixed(2)})`] : []),
  ]);
  assert.deepEqual(abaixo, []);
});
