<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- R-04: o rótulo (RE) do vestígio em toda tela. Quem pode verificar o abre no Verificador (`#/verificador/:id`, navegável por teclado);
     quem não pode vê só o texto. Mono, sem estilo próprio além dos tokens (o foco visível é o global). -->
<script>
  import SimuladoBadge from './SimuladoBadge.svelte';
  import { sessao } from '../stores/session.js';
  import { podeUsuario } from '../policy.js';

  let { id, rotulo, simulado = false } = $props();
  const podeVerificar = $derived(podeUsuario($sessao, 'verificar'));
</script>

<span class="inline-flex items-center gap-2">
  {#if podeVerificar}
    <a class="font-mono text-xs" href="#/verificador/{encodeURIComponent(id)}" title="Abrir no Verificador">{rotulo}</a>
  {:else}
    <span class="font-mono text-xs text-text">{rotulo}</span>
  {/if}
  {#if simulado}<SimuladoBadge />{/if}
</span>
