<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- R-06: marca persistente de não conformidade de lacre. Aparece quando o vestígio já foi comprometido e o estado atual já não diz isso. -->
<script>
  import Icon from './Icon.svelte';
  import { temMarcaDeNaoConformidade } from '../domain/vestigio.js';

  let { vestigio } = $props();
</script>

{#if temMarcaDeNaoConformidade(vestigio)}
  <span class="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-danger" title="Houve não conformidade de lacre nesta custódia. A marca é permanente e não é removida.">
    <Icon nome="shield-alert" tamanho={14} />Com não conformidade de lacre
  </span>
{/if}
