<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Tabela a partir de 768px; lista de cartões abaixo disso. Grade de planilha e cabeçalho fixo.
     moldura={false}: para uso dentro de <Card semPadding>, que já traz a moldura do painel.
     Altura fixa no desktop: por padrão preenche a janela (sem rolar a página), com mínimo de 18rem; alturaDaJanela={false}
     usa só o espaço de porPagina linhas (telas com mais de uma tabela). Rodapé "N registros" com o paginador "‹ 1 2 3 ›" sempre que houver itens.
     MODO SERVIDOR (quando `total` é informado): `linhas` é só a página atual, `pagina` (1..) e `total` vêm do servidor, `porPagina` é o limite da
     consulta e o paginador chama `aoMudarPagina(n)`. Sem `total`, a tabela pagina em memória, como sempre.
     Sem ordenação pelo cabeçalho (decisão do usuário, 11/12/2026): `ordenavel`, `ordenacao` e `aoOrdenar` são aceitos e ignorados;
     a lista vem na ordem padrão da consulta. `coluna.classe` (opcional) vai no th e no td, ex.: 'hidden xl:table-cell'
     para esconder uma coluna secundária em telas médias. Primeira e última coluna com recuo de 1rem (px-4), alinhadas ao título e à barra de busca do card. Grade de planilha: linhas horizontais e verticais entre as colunas. -->
<script>
  import Icon from './Icon.svelte';

  /**
   * colunas: [{ chave, rotulo, largura? }] (largura: valor CSS, ex. '11rem'); celula(linha, coluna) opcional para conteúdo customizado;
   * acoes(linha) opcional para botões por linha. Em colunas ordenáveis: ordenavel? ordenarPor?
   */
  let {
    colunas, linhas, chave = 'id', celula, acoes, rotuloTabela = 'Tabela de dados', moldura = true, porPagina = 12, alturaDaJanela = true,
    total, pagina: paginaDoServidor = 1, aoMudarPagina, ordenacao, aoOrdenar,
  } = $props();

  let paginaLocal = $state(1);
  let alturaDaLinha = $state(37); // medida da 1ª linha; usada nas linhas vazias que completam a página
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
  class={['rolagem-fina hidden overflow-auto bg-surface-2 lg:block print:block', moldura && 'rounded-lg border border-border']}
  style={alturaDaJanela ? 'height: max(18rem, calc(100dvh - 18rem))' : undefined}
>
  <table class="w-full border-collapse text-left text-sm">
    <caption class="sr-only">{rotuloTabela}</caption>
    <thead class="sticky top-0 z-10 bg-surface-2 text-apoio text-muted">
      <tr>
        {#each colunas as coluna (coluna.chave)}
          <!-- Sem ordenação pelo cabeçalho (pedido do usuário, 11/12/2026): a ordem é a padrão de cada consulta. -->
          <th scope="col" class={['whitespace-nowrap border-b border-r border-border bg-border-row/40 px-2.5 py-2 text-left font-medium first:pl-4 last:border-r-0 last:pr-4', coluna.classe]} style={coluna.largura ? `width: ${coluna.largura}` : undefined}>{coluna.rotulo}</th>
        {/each}
        {#if acoes}<th scope="col" class="border-b border-border bg-border-row/40 px-3 py-2 text-right font-medium">Ações</th>{/if}
      </tr>
    </thead>
    <!-- Sem a altura da janela (alturaDaJanela={false}): a tabela tem sempre `porPagina` linhas; as que faltam saem vazias, na mesma
         altura da primeira linha, para o card não mudar de tamanho entre as páginas (a última fecha no rodapé, sem linha dupla). -->
    <tbody class={!alturaDaJanela && '[&_tr:last-child>td]:border-b-0'}>
      {#each visiveis as linha, i (linha[chave])}
        <tr class="linha" bind:clientHeight={() => alturaDaLinha, (h) => { if (i === 0 && h) alturaDaLinha = h; }}><!-- sem destaque ao passar o mouse (pedido do usuário) -->
          {#each colunas as coluna (coluna.chave)}<td class={['border-b border-r border-border-row px-2.5 py-2 align-middle first:pl-4 last:border-r-0 last:pr-4', coluna.classe]}>{@render valor(linha, coluna)}</td>{/each}
          {#if acoes}<td class="border-b border-border-row px-3 py-1.5 text-right"><div class="flex justify-end gap-2 [&>*]:min-w-[8rem]">{@render acoes(linha)}</div></td>{/if}
        </tr>
      {/each}
      {#if !alturaDaJanela && visiveis.length > 0}
        {#each Array.from({ length: Math.max(0, porPagina - visiveis.length) }) as _, i (i)}
          <tr aria-hidden="true" style="height: {alturaDaLinha}px">
            {#each colunas as coluna (coluna.chave)}<td class={['border-b border-r border-border-row first:pl-4 last:border-r-0', coluna.classe]}></td>{/each}
            {#if acoes}<td class="border-b border-border-row"></td>{/if}
          </tr>
        {/each}
      {/if}
    </tbody>
  </table>
</div>

<ul class={['space-y-2 lg:hidden print:hidden', !moldura && 'p-3']} aria-label={rotuloTabela}>
  {#each visiveis as linha (linha[chave])}
    <li class="rounded-lg border border-border bg-surface p-3">
      <!-- Cartão compacto: dados em duas colunas a partir de 640px; coluna sem título (ex.: botão Verificar) ocupa a linha inteira. -->
      <dl class="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {#each colunas as coluna (coluna.chave)}
          <div class={['flex min-w-0 flex-col gap-0.5', !coluna.rotulo && 'sm:col-span-2']}>
            {#if coluna.rotulo}<dt class="text-xs font-medium text-muted">{coluna.rotulo}</dt>{/if}
            <dd class="min-w-0 break-words text-sm text-text">{@render valor(linha, coluna)}</dd>
          </div>
        {/each}
      </dl>
      {#if acoes}<div class="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">{@render acoes(linha)}</div>{/if}
    </li>
  {/each}
</ul>

{#snippet botaoDePagina(rotulo, destino, desabilitado, conteudo)}
  <button
    type="button"
    class="grid size-9 place-items-center rounded-md border border-border bg-surface text-text hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40"
    disabled={desabilitado}
    onclick={() => irParaPagina(destino)}
    aria-label={rotulo}
  >{@render conteudo()}</button>
{/snippet}
{#snippet setaAnterior()}<Icon nome="chevron-left" tamanho={16} />{/snippet}
{#snippet setaProxima()}<Icon nome="chevron-right" tamanho={16} />{/snippet}

{#if totalDeItens > 0}
  <!-- Rodapé como no Sistema CRIE: total de registros à esquerda e a paginação sempre à direita (setas desabilitadas na única página). -->
  <div class={['flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-apoio text-muted', !moldura && 'border-t border-border']}>
    <span>{totalDeItens} {totalDeItens === 1 ? 'registro' : 'registros'}<span class="sr-only"> (mostrando {inicio}–{fim} de {totalDeItens})</span></span>
    {#if totalPaginas >= 1}
      <nav class="flex items-center gap-1" aria-label="Paginação de {rotuloTabela}">
        {@render botaoDePagina('Página anterior', atual - 1, atual === 1, setaAnterior)}
        {#each numeros as n, i (i)}
          {#if n === '…'}
            <span class="px-1" aria-hidden="true">…</span>
          {:else}
            <button
              type="button"
              class={['grid h-9 min-w-9 place-items-center rounded-md border px-2 text-sm tabular-nums', n === atual ? 'border-primary bg-primary font-semibold text-primary-fg' : 'border-border bg-surface text-text hover:bg-surface-2']}
              aria-current={n === atual ? 'page' : undefined}
              aria-label="Página {n}"
              onclick={() => irParaPagina(n)}
            >{n}</button>
          {/if}
        {/each}
        {@render botaoDePagina('Próxima página', atual + 1, atual === totalPaginas, setaProxima)}
      </nav>
    {/if}
  </div>
{/if}
