<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Só no celular (o AppShell a esconde a partir de 768px): hambúrguer da gaveta, marca e selo de dado simulado.
     Usuário, modo noturno e Sair ficam no rodapé da gaveta. -->
<script>
  import Icon from '../ui/Icon.svelte';
  import { gavetaAberta } from '../stores/ui.js';
  import SimuladoBadge from '../ui/SimuladoBadge.svelte';
  import { ehSimulado } from '../data/index.js';
</script>

<div class="flex h-[var(--header-h)] items-center gap-2 border-b border-border bg-surface px-2 text-text">
  <button
    type="button"
    class="grid size-9 place-items-center rounded-md hover:bg-surface-2"
    onclick={() => gavetaAberta.update((v) => !v)}
    aria-label="Abrir menu de navegação"
    aria-expanded={$gavetaAberta}
    aria-controls="barra-lateral"
  >
    <Icon nome="menu" tamanho={20} />
  </button>

  <a href="#/painel" class="flex min-w-0 items-center gap-2 text-text no-underline hover:no-underline">
    <span class="truncate text-secao font-bold">E-CUSTODIA</span>
  </a>
  {#if ehSimulado}<span class="ml-auto pr-1"><SimuladoBadge /></span>{/if}
</div>
