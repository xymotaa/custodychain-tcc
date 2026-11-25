<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Características específicas do tipo (série, IMEI, placa, calibre...) em lista compacta de rótulo e valor.
     Não renderiza nada quando o vestígio não tem atributos. O catálogo de rótulos é lib/domain/atributos.js. -->
<script>
  import { listarAtributos } from '../domain/atributos.js';

  let { tipo, atributos = null, titulo = '' } = $props();
  const itens = $derived(listarAtributos(tipo, atributos));
</script>

{#if itens.length > 0}
  <div>
    {#if titulo}<p class="mb-1 text-xs font-medium text-muted">{titulo}</p>{/if}
    <dl class="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Características do vestígio">
      {#each itens as item (item.chave)}
        <div class="flex min-w-0 gap-1">
          <dt class="text-muted">{item.rotulo}:</dt>
          <dd class="min-w-0 break-words font-medium text-text">{item.valor}</dd>
        </div>
      {/each}
    </dl>
  </div>
{/if}
