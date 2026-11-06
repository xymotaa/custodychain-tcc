<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  let { titulo, descricao = '', acoes } = $props();
</script>

<header class="mb-4 border-b border-border pb-3">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <div class="min-w-0">
      <h1 class="text-lg text-text">{titulo}</h1>
      {#if descricao}<p class="text-xs text-muted">{descricao}</p>{/if}
    </div>
    {#if acoes}<div class="flex flex-wrap items-center gap-2">{@render acoes()}</div>{/if}
  </div>
</header>
