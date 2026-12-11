// Autoria: Lucas Barros Mota (2026)
// DataTable renderizada no servidor (Svelte SSR carregado pelo Vite, sem DOM): cobre a marcação dos dois modos, o aria-sort do cabeçalho ordenável
// e o contador do paginador. A interação (clique, teclado) não é coberta aqui: exigiria um DOM.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

let vite;
let DataTable;
let render;

before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL('../../../', import.meta.url)), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
  ({ render } = await vite.ssrLoadModule('svelte/server'));
  DataTable = (await vite.ssrLoadModule('/src/lib/ui/DataTable.svelte')).default;
});

after(() => vite.close());

const html = (props) => render(DataTable, { props }).body.replace(/<!--[^>]*-->/g, '');
const colunas = [{ chave: 'a', rotulo: 'A' }, { chave: 'b', rotulo: 'B' }];
const linhas = Array.from({ length: 30 }, (_, i) => ({ id: i, a: `a${i}`, b: `b${i}` }));

test('modo cliente (sem total): pagina em memória, sem botão de ordenação nem aria-sort', () => {
  const saida = html({ colunas, linhas });
  assert.match(saida, /1–12 de 30/);
  assert.equal((saida.match(/<tr class="hover/g) ?? []).length, 12);
  assert.doesNotMatch(saida, /aria-sort|Ordenar por/);
  assert.match(html({ colunas, linhas: linhas.slice(0, 5) }), /^(?:(?!aria-label="Paginação).)*$/s, 'até porPagina itens não há paginador');
});

test('modo servidor: a página vem pronta, o contador usa o total e a coluna ativa leva aria-sort', () => {
  const saida = html({
    colunas: [{ chave: 'a', rotulo: 'A', ordenavel: true }, { chave: 'b', rotulo: 'B', ordenavel: true, ordenarPor: 'bb' }],
    linhas: linhas.slice(0, 20), total: 45, pagina: 2, porPagina: 20, ordenacao: { ordenarPor: 'bb', direcao: 'desc' },
  });
  assert.match(saida, /21–40 de 45/);
  assert.equal((saida.match(/aria-current="page"/g) ?? []).length, 1);
  assert.match(saida, /aria-sort="none"/);
  assert.match(saida, /aria-sort="descending"/);
  assert.match(saida, /Ordenar por B/);
});

test('modo servidor: página vazia com total maior que a página não mostra intervalo negativo', () => {
  assert.match(html({ colunas, linhas: [], total: 45, pagina: 3, porPagina: 20 }), /0–0 de 45/);
});
