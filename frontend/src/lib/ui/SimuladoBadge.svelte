<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- naBarra: versão para a barra lateral azul (texto claro sobre o tom da barra); fora dela, o violeta de "simulado".
     compacto: só o ícone (o texto "Simulado" fica para leitores de tela e no `title`), para linhas de tabela. -->
<script>
  import Icon from './Icon.svelte';
  let { naBarra = false, compacto = false } = $props();
</script>

<span
  class={['inline-flex items-center gap-1 whitespace-nowrap rounded-full py-0.5 text-xs font-medium', compacto ? 'px-1' : 'px-2', naBarra ? 'bg-sidebar-fg/15 text-sidebar-fg' : 'bg-simulated/10 text-simulated']}
  title="Dado simulado: não vem do ledger real"
>
  <Icon nome="flask" tamanho={12} />{#if compacto}<span class="sr-only">Simulado</span>{:else}Simulado{/if}
</span>
