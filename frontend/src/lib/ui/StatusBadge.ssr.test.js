// Autoria: Lucas Barros Mota (2026)
// StatusBadge renderizada no servidor (Svelte SSR pelo Vite, sem DOM): o estado é texto colorido no tom do estado, sem pílula
// nem fundo (padrão do Sistema CRIE), e cada estado tem o seu tom (Recebido em teal).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

let vite;
let StatusBadge;
let render;
let ESTADOS;
let ROTULO_ESTADO;

before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL('../../../', import.meta.url)), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
  ({ render } = await vite.ssrLoadModule('svelte/server'));
  StatusBadge = (await vite.ssrLoadModule('/src/lib/ui/StatusBadge.svelte')).default;
  ({ ESTADOS, ROTULO_ESTADO } = await vite.ssrLoadModule('/src/lib/domain/estados.js'));
});

after(() => vite.close());

const html = (estado) => render(StatusBadge, { props: { estado } }).body.replace(/<!--[^>]*-->/g, '');

test('todo estado vira texto colorido, sem pílula nem fundo', () => {
  for (const estado of Object.values(ESTADOS)) {
    const saida = html(estado);
    assert.ok(saida.includes(ROTULO_ESTADO[estado]), `texto de ${estado}`);
    assert.doesNotMatch(saida, /rounded-full|bg-/, `sem pílula em ${estado}`);
  }
});

test('Recebido usa o tom teal; Custódia comprometida, o tom de erro em negrito', () => {
  assert.match(html(ESTADOS.RECEBIDO), /text-teal/);
  assert.match(html(ESTADOS.CUSTODIA_COMPROMETIDA), /text-danger font-semibold/);
});

test('estado desconhecido mostra o próprio código, em tom neutro', () => {
  assert.match(html('Inventado'), /text-muted[^>]*>Inventado/s);
});
