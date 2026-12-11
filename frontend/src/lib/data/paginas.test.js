// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerTodasAsPaginas, mapearComLimite } from './paginas.js';

test('lerTodasAsPaginas junta as páginas no limite máximo e para ao atingir o total', async () => {
  const todos = Array.from({ length: 250 }, (_, i) => i);
  const pedidas = [];
  const itens = await lerTodasAsPaginas(async ({ pagina, limite }) => {
    pedidas.push([pagina, limite]);
    return { coisas: todos.slice((pagina - 1) * limite, pagina * limite), total: todos.length };
  }, 'coisas');
  assert.deepEqual(itens, todos);
  assert.deepEqual(pedidas, [[1, 100], [2, 100], [3, 100]]);
});

test('lerTodasAsPaginas não entra em laço se o servidor devolve página vazia antes do total', async () => {
  let chamadas = 0;
  const itens = await lerTodasAsPaginas(async () => {
    chamadas += 1;
    return { coisas: chamadas === 1 ? [1, 2] : [], total: 99 };
  }, 'coisas');
  assert.deepEqual([itens, chamadas], [[1, 2], 2]);
});

test('lerTodasAsPaginas propaga o erro de uma página', async () => {
  await assert.rejects(lerTodasAsPaginas(async () => { throw new Error('falhou'); }, 'x'), /falhou/);
});

test('mapearComLimite respeita o limite de concorrência e mantém a ordem', async () => {
  let ativos = 0;
  let pico = 0;
  const resultado = await mapearComLimite([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    ativos += 1;
    pico = Math.max(pico, ativos);
    await new Promise((resolver) => { setImmediate(resolver); });
    ativos -= 1;
    return n * 2;
  });
  assert.deepEqual(resultado, [2, 4, 6, 8, 10, 12, 14]);
  assert.equal(pico, 3);
  assert.deepEqual(await mapearComLimite([], 4, async (n) => n), []);
});
