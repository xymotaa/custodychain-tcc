<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Rótulo, ajuda e erro de um campo. O controle entra como filho e usa `id`.
     flex + gap (e não space-y): o Input sem ícone usa um wrapper `display: contents`, que ignora margem; com gap o espaço é igual
     em Input, Select e Combobox, e os campos ficam alinhados lado a lado.
     rotuloOculto: o rótulo fica só para leitores de tela (barras de busca, em que o ícone e o placeholder já dizem o que é). -->
<script>
  let { id, rotulo, ajuda = '', erro = '', obrigatorio = false, rotuloOculto = false, children } = $props();
</script>

<div class={rotuloOculto ? 'relative' : 'flex flex-col gap-1'}>
  <label for={id} class={rotuloOculto ? 'sr-only' : 'block truncate text-apoio font-medium text-text'}>
    {rotulo}{#if obrigatorio}<span class="text-danger" aria-hidden="true"> *</span>{/if}
  </label>
  {@render children()}
  {#if ajuda && !erro}<p id="{id}-ajuda" class="text-xs text-muted">{ajuda}</p>{/if}
  {#if erro}<p id="{id}-erro" role="alert" class="text-xs font-medium text-danger">{erro}</p>{/if}
</div>
