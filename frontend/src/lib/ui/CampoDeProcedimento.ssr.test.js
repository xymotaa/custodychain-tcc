// Autoria: Lucas Barros Mota (2026)
// R-08: CampoDeProcedimento renderizado no servidor (Svelte SSR pelo Vite, sem DOM): os estados do campo (vazio, existente, novo, aviso do
// CNJ, vínculo de criação) e a ausência de placeholder e de texto de ajuda. A busca e o teclado exigiriam um DOM e não são cobertos aqui.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

let vite;
let Campo;
let render;

before(async () => {
  vite = await createServer({ root: fileURLToPath(new URL('../../../', import.meta.url)), logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
  ({ render } = await vite.ssrLoadModule('svelte/server'));
  Campo = (await vite.ssrLoadModule('/src/lib/ui/CampoDeProcedimento.svelte')).default;
});

after(() => vite.close());

const html = (props) => render(Campo, { props }).body.replace(/<!--[^>]*-->/g, '');
const NAO_REGISTRADO = 'Número não registrado: o procedimento será criado ao registrar o vestígio.';
const VINCULO_DE_CRIACAO = 'Você terá acesso a ele pelo vínculo de criação.';
const AVISO_CNJ = 'Confira o número: os dígitos verificadores do CNJ não conferem.';

test('vazio: só o campo do número (obrigatório, combobox com lista), sem placeholder, sem ajuda e sem avisos', () => {
  const saida = html({});
  assert.match(saida, /Número do processo\/procedimento/);
  assert.match(saida, /role="combobox"/);
  assert.match(saida, /aria-autocomplete="list"/);
  assert.doesNotMatch(saida, /placeholder=/);
  assert.doesNotMatch(saida, new RegExp(`${NAO_REGISTRADO}|Tipo do procedimento|Nome da operação`));
});

test('existente: tipo e nome só leitura, sem os campos do procedimento novo e sem aviso de criação', () => {
  const saida = html({ texto: 'SINTETICO-0001', procedimento: { id: '1', numero: 'SINTETICO-0001', tipo: 'INQUERITO', nomeOperacao: 'Caso Ipê' } });
  assert.match(saida, /<dt[^>]*>Tipo<\/dt><dd[^>]*>Inquérito<\/dd>/);
  assert.match(saida, /<dt[^>]*>Nome da operação<\/dt><dd[^>]*>Caso Ipê<\/dd>/);
  assert.doesNotMatch(saida, new RegExp(`${NAO_REGISTRADO}|Tipo do procedimento`));
});

test('novo: aviso de criação, tipo obrigatório sem padrão e nome opcional; o vínculo de criação só para quem é sujeito a vínculo', () => {
  const saida = html({ texto: 'IPL 12/2026' });
  assert.match(saida, new RegExp(NAO_REGISTRADO));
  assert.match(saida, /Tipo do procedimento/);
  assert.match(saida, /Nome da operação \(opcional\)/);
  assert.doesNotMatch(saida, new RegExp(`${VINCULO_DE_CRIACAO}|${AVISO_CNJ}|placeholder=`));
  assert.match(html({ texto: 'IPL 12/2026', sujeitoAVinculo: true }), new RegExp(VINCULO_DE_CRIACAO));
});

test('novo com dígito verificador CNJ errado: o aviso aparece (sem bloquear); com o dígito certo, não', () => {
  assert.match(html({ texto: '9000001-52.2026.8.14.0001' }), new RegExp(AVISO_CNJ));
  assert.doesNotMatch(html({ texto: '9000001-51.2026.8.14.0001' }), new RegExp(AVISO_CNJ));
});

test('enquanto confere o número digitado não mostra nenhum estado (evita piscar "novo" antes da busca)', () => {
  const saida = html({ texto: 'IPL 12/2026', conferindo: true });
  assert.doesNotMatch(saida, new RegExp(`${NAO_REGISTRADO}|Tipo do procedimento`));
});
