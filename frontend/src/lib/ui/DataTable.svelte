<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Tabela a partir de 768px; lista de cartões abaixo disso. Grade de planilha no corpo: borda em todas as células; o cabeçalho só prolonga as divisórias verticais.
     moldura={false}: para uso dentro de <Card semPadding>, que já traz a moldura do painel.
     Altura fixa no desktop: por padrão preenche a janela (sem rolar a página), com mínimo de 18rem; alturaDaJanela={false}
     usa só o espaço de porPagina linhas (telas com mais de uma tabela). Acima de porPagina itens aparece o paginador "‹ 1 2 3 ›".
     MODO SERVIDOR (quando `total` é informado): `linhas` é só a página atual, `pagina` (1..) e `total` vêm do servidor, `porPagina` é o limite da
     consulta e o paginador chama `aoMudarPagina(n)`. Sem `total`, a tabela pagina em memória, como sempre.
     Cabeçalho ordenável: `coluna.ordenavel` (e `coluna.ordenarPor` se o nome no servidor for outro que `chave`); `ordenacao` { ordenarPor, direcao } e
     `aoOrdenar({ ordenarPor, direcao })`; a ordenação é do chamador (no servidor) e a coluna ativa leva aria-sort. -->
<script>
  import Icon from './Icon.svelte';
  import { ordenacaoDoClique } from './consulta.js';

  /**
   * colunas: [{ chave, rotulo, largura? }] (largura: valor CSS, ex. '11rem'); celula(linha, coluna) opcional para conteúdo customizado;
   * acoes(linha) opcional para botões por linha. Em colunas ordenáveis: ordenavel? ordenarPor?
   */
  let {
    colunas, linhas, chave = 'id', celula, acoes, rotuloTabela = 'Tabela de dados', moldura = true, porPagina = 12, alturaDaJanela = true,
    total, pagina: paginaDoServidor = 1, aoMudarPagina, ordenacao, aoOrdenar,
  } = $props();

  let paginaLocal = $state(1);
  const modoServidor = $derived(total !== undefined);
  const totalDeItens = $derived(modoServidor ? total : linhas.length);
  const totalPaginas = $derived(Math.max(1, Math.ceil(totalDeItens / porPagina)));
  const atual = $derived(Math.min(Math.max(modoServidor ? paginaDoServidor : paginaLocal, 1), totalPaginas));
  const visiveis = $derived(modoServidor ? linhas : linhas.slice((atual - 1) * porPagina, atual * porPagina));
  const inicio = $derived(totalDeItens === 0 || visiveis.length === 0 ? 0 : (atual - 1) * porPagina + 1);
  const fim = $derived(modoServidor ? (inicio === 0 ? 0 : inicio + visiveis.length - 1) : Math.min(atual * porPagina, totalDeItens));

  function irParaPagina(n) {
    if (modoServidor) aoMudarPagina?.(n);
    else paginaLocal = n;
  }

  const nomeDaOrdenacao = (coluna) => coluna.ordenarPor ?? coluna.chave;
  const sentidoDaColuna = (coluna) => (ordenacao?.ordenarPor === nomeDaOrdenacao(coluna) ? (ordenacao.direcao === 'desc' ? 'descending' : 'ascending') : 'none');

  const ordenarPorColuna = (coluna) => aoOrdenar?.(ordenacaoDoClique(ordenacao, nomeDaOrdenacao(coluna)));

  /** Números das páginas: todas até 7; acima disso, primeira, última e vizinhas da atual, com reticências. */
  const numeros = $derived.by(() => {
    if (totalPaginas <= 7) return Array.from({ length: totalPaginas }, (_, i) => i + 1);
    const base = [...new Set([1, totalPaginas, atual - 1, atual, atual + 1])].filter((n) => n >= 1 && n <= totalPaginas).sort((a, b) => a - b);
    return base.flatMap((n, i) => (i > 0 && n - base[i - 1] > 1 ? ['…', n] : [n]));
  });
</script>

{#snippet valor(linha, coluna)}
  {#if celula}{@render celula(linha, coluna)}{:else}{linha[coluna.chave]}{/if}
{/snippet}

<div
  class={['hidden overflow-auto md:block', moldura && 'rounded border border-border bg-surface']}
  style={alturaDaJanela ? 'height: max(18rem, calc(100dvh - 17rem))' : `min-height: calc(2.25rem + ${porPagina} * 2.75rem)`}
>
  <table class="w-full border-collapse text-left text-sm">
    <caption class="sr-only">{rotuloTabela}</caption>
    <thead class="bg-surface text-xs text-muted [&_th:not(:first-child)]:border-l [&_th:not(:first-child)]:border-border">
      <tr>
        {#each colunas as coluna (coluna.chave)}
          <th scope="col" class="px-3 py-2 font-semibold" style={coluna.largura ? `width: ${coluna.largura}` : undefined} aria-sort={coluna.ordenavel ? sentidoDaColuna(coluna) : undefined}>
            {#if coluna.ordenavel}
              <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-text" onclick={() => ordenarPorColuna(coluna)} title="Ordenar por {coluna.rotulo}">
                {coluna.rotulo}
                {#if sentidoDaColuna(coluna) !== 'none'}<Icon nome="chevron-down" tamanho={12} classe={sentidoDaColuna(coluna) === 'ascending' ? 'rotate-180' : ''} />{/if}
              </button>
            {:else}{coluna.rotulo}{/if}
          </th>
        {/each}
        {#if acoes}<th scope="col" class="px-3 py-2 text-right font-semibold">Ações</th>{/if}
      </tr>
    </thead>
    <tbody class="[&_td:first-child]:border-l-0 [&_td:last-child]:border-r-0">
      {#each visiveis as linha (linha[chave])}
        <tr class="hover:bg-surface-2/60">
          {#each colunas as coluna (coluna.chave)}<td class="border border-border px-3 py-2 align-middle">{@render valor(linha, coluna)}</td>{/each}
          {#if acoes}<td class="border border-border px-3 py-1.5 text-right"><div class="flex justify-end gap-2 [&>*]:min-w-[8rem]">{@render acoes(linha)}</div></td>{/if}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<ul class={['space-y-2 md:hidden', !moldura && 'p-3']} aria-label={rotuloTabela}>
  {#each visiveis as linha (linha[chave])}
    <li class="rounded border border-border bg-surface p-2">
      <dl class="space-y-1">
        {#each colunas as coluna (coluna.chave)}
          <div class="flex flex-col gap-0.5">
            <dt class="text-xs font-semibold text-muted">{coluna.rotulo}</dt>
            <dd class="min-w-0 break-words text-sm text-text">{@render valor(linha, coluna)}</dd>
          </div>
        {/each}
      </dl>
      {#if acoes}<div class="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">{@render acoes(linha)}</div>{/if}
    </li>
  {/each}
</ul>

{#if totalPaginas > 1}
  <nav class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted" aria-label="Paginação de {rotuloTabela}">
    <span>{inicio}–{fim} de {totalDeItens}</span>
    <div class="flex items-center gap-1">
      <button type="button" class="grid h-7 min-w-7 place-items-center rounded border border-border px-1.5 text-text hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40" disabled={atual === 1} onclick={() => irParaPagina(atual - 1)} aria-label="Página anterior">‹</button>
      {#each numeros as n, i (i)}
        {#if n === '…'}
          <span class="px-1" aria-hidden="true">…</span>
        {:else}
          <button type="button" class={['grid h-7 min-w-7 place-items-center rounded border px-1.5', n === atual ? 'border-primary bg-primary font-semibold text-primary-fg' : 'border-border text-text hover:bg-surface-2']} aria-current={n === atual ? 'page' : undefined} aria-label="Página {n}" onclick={() => irParaPagina(n)}>{n}</button>
        {/if}
      {/each}
      <button type="button" class="grid h-7 min-w-7 place-items-center rounded border border-border px-1.5 text-text hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40" disabled={atual === totalPaginas} onclick={() => irParaPagina(atual + 1)} aria-label="Próxima página">›</button>
    </div>
  </nav>
{/if}
