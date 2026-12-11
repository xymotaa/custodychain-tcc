// Autoria: Lucas Barros Mota (2026)
// Contraste WCAG 2.x dos tokens de cor de src/app.css (:root e .dark). `node scripts/contraste-tokens.mjs` imprime a tabela;
// o teste contraste-tokens.test.mjs exige o mínimo de cada par. Rode depois de mexer em qualquer token de cor.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const AA_TEXTO = 4.5;
export const AA_NAO_TEXTO = 3; // borda de campo, foco, texto grande em negrito

/** Tokens `--nome: r g b;` de um bloco (`:root` ou `.dark`) do app.css; ignora o bloco de impressão. */
export function lerTokens(css, seletor) {
  const semImpressao = css.replace(/@media print\s*\{[\s\S]*$/, '');
  const inicio = semImpressao.indexOf(`${seletor} {`);
  if (inicio < 0) throw new Error(`Bloco ${seletor} não encontrado no app.css`);
  const bloco = semImpressao.slice(inicio, semImpressao.indexOf('}', inicio));
  const tokens = {};
  for (const [, nome, r, g, b] of bloco.matchAll(/--([a-z0-9-]+):\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) tokens[nome] = [r, g, b].map(Number);
  return tokens;
}

const canalLinear = (c) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminancia = ([r, g, b]) => 0.2126 * canalLinear(r) + 0.7152 * canalLinear(g) + 0.0722 * canalLinear(b);

export function contraste(a, b) {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

/** Cor `frente` com opacidade `alfa` pintada sobre `fundo` (como bg-info/10 sobre a surface). */
export const misturar = (frente, alfa, fundo) => frente.map((c, i) => Math.round(c * alfa + fundo[i] * (1 - alfa)));

const TONS_DE_ESTADO = ['info', 'violet', 'archive', 'rose', 'teal', 'simulated'];

/** Pares medidos: [rótulo, (tokens) => [frente, fundo], mínimo]. */
export const PARES = [
  ['text sobre surface', (t) => [t.text, t.surface], AA_TEXTO],
  ['text-muted sobre surface', (t) => [t['text-muted'], t.surface], AA_TEXTO],
  ['text-muted sobre surface-2', (t) => [t['text-muted'], t['surface-2']], AA_TEXTO],
  ['text-muted sobre bg', (t) => [t['text-muted'], t.bg], AA_TEXTO],
  ['link sobre surface', (t) => [t.link, t.surface], AA_TEXTO],
  ['link sobre surface-2', (t) => [t.link, t['surface-2']], AA_TEXTO],
  ['primary sobre surface (foco, borda ativa)', (t) => [t.primary, t.surface], AA_NAO_TEXTO],
  ['primary-fg sobre primary (botão)', (t) => [t['primary-fg'], t.primary], AA_TEXTO],
  ['primary-fg sobre primary-strong (hover)', (t) => [t['primary-fg'], t['primary-strong']], AA_TEXTO],
  ['link sobre primary-soft (paginação ativa)', (t) => [t.link, t['primary-soft']], AA_TEXTO],
  ['sidebar-fg sobre sidebar', (t) => [t['sidebar-fg'], t.sidebar], AA_TEXTO],
  ['sidebar-fg/80 sobre sidebar (rótulo de grupo)', (t) => [misturar(t['sidebar-fg'], 0.8, t.sidebar), t.sidebar], AA_TEXTO],
  ['sidebar-ativo-fg sobre sidebar-ativo', (t) => [t['sidebar-ativo-fg'], t['sidebar-ativo']], AA_TEXTO],
  ['border-strong sobre surface (borda de campo)', (t) => [t['border-strong'], t.surface], AA_NAO_TEXTO],
  ['success sobre success-bg', (t) => [t.success, t['success-bg']], AA_TEXTO],
  ['warning sobre warning-bg', (t) => [t.warning, t['warning-bg']], AA_TEXTO],
  ['danger sobre danger-bg', (t) => [t.danger, t['danger-bg']], AA_TEXTO],
  ['danger sobre surface', (t) => [t.danger, t.surface], AA_TEXTO],
  ['danger-fg sobre danger (botão Recusar)', (t) => [t['danger-fg'], t.danger], AA_TEXTO],
  ...TONS_DE_ESTADO.map((tom) => [`${tom} sobre ${tom}/10 na surface (pílula)`, (t) => [t[tom], misturar(t[tom], 0.1, t.surface)], AA_TEXTO]),
];

export function medir(css) {
  const temas = { claro: lerTokens(css, ':root'), escuro: lerTokens(css, '.dark') };
  return PARES.map(([rotulo, cores, minimo]) => ({
    rotulo,
    minimo,
    claro: contraste(...cores(temas.claro)),
    escuro: contraste(...cores(temas.escuro)),
  }));
}

export const lerAppCss = () => readFileSync(fileURLToPath(new URL('../src/app.css', import.meta.url)), 'utf8');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const linhas = medir(lerAppCss());
  const largura = Math.max(...linhas.map((l) => l.rotulo.length));
  for (const { rotulo, minimo, claro, escuro } of linhas) {
    const marca = (v) => `${v.toFixed(2).padStart(6)}${v < minimo ? ' X' : '  '}`;
    console.log(`${rotulo.padEnd(largura)} | ${marca(claro)} | ${marca(escuro)} | mín. ${minimo}`);
  }
}
