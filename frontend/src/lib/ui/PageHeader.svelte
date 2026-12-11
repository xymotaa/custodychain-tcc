<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  let { titulo, descricao = '', acoes } = $props();
</script>

<!-- mb-4: o primeiro card começa na altura da linha sob o nome E-CUSTODIA da barra lateral.
     pl = recuo do título dos cards (px-4 + 1px da borda): o título da página fica alinhado ao texto dos cards. -->
<header class="mb-4 pl-[calc(1rem+1px)]">
  <!-- min-h-10: a linha do título tem sempre a mesma altura (com ou sem botões), alinhada ao nome E-CUSTODIA da barra lateral. -->
  <div class="flex min-h-10 flex-wrap items-center justify-between gap-3">
    <div class="min-w-0">
      <h1 class="text-pagina font-semibold text-text">{titulo}</h1>
      {#if descricao}<p class="mt-0.5 text-apoio text-muted">{descricao}</p>{/if}
    </div>
    {#if acoes}<div class="flex flex-wrap items-center gap-2">{@render acoes()}</div>{/if}
  </div>
</header>
