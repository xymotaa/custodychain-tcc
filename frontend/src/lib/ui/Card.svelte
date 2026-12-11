<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Bloco de conteúdo no fundo de cartão, com cabeçalho separado por linha (como os blocos do Sistema CRIE). Sem sombra.
     semPadding: o conteúdo (tabela, lista, quadro) ocupa o cartão de borda a borda, sem moldura própria.
     contagem (opcional): total exibido em pílula ao lado do título (ex.: itens da lista). -->
<script>
  let { titulo = '', acoes, children, classe = '', semPadding = false, contagem } = $props();
</script>

<section class={['rounded-lg border border-border bg-surface-2', classe]}>
  {#if titulo || acoes}
    <header class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
      <div class="flex min-w-0 items-center gap-2">
        <h2 class="text-secao font-medium text-text">{titulo}</h2>
      </div>
      {#if acoes}<div class="flex flex-wrap items-center gap-2">{@render acoes()}</div>{/if}
    </header>
  {/if}
  <div class={semPadding ? ['overflow-hidden', titulo || acoes ? 'rounded-b-lg' : 'rounded-lg'] : 'p-4'}>{@render children()}</div>
</section>
