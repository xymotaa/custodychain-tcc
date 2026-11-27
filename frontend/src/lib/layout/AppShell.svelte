<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import Topbar from './Topbar.svelte';
  import Sidebar from './Sidebar.svelte';
  import ToastHost from '../ui/ToastHost.svelte';
  import { menuRecolhido, gavetaAberta } from '../stores/ui.js';
  import { caminhoAtual } from '../router.js';

  let { autenticado, onsair, children } = $props();

  // Fecha a gaveta móvel ao trocar de tela.
  $effect(() => {
    $caminhoAtual;
    gavetaAberta.set(false);
  });
</script>

{#if autenticado}
  <header class="fixed inset-x-0 top-0 z-40 bg-surface">
    <Topbar {onsair} />
  </header>
  <Sidebar />
  <main
    id="conteudo"
    class={['min-h-screen pt-[var(--header-h)] transition-[padding] duration-200 ease-out', $menuRecolhido ? 'md:pl-12' : 'md:pl-56']}
  >
    <div class="w-full px-4 py-4">{@render children()}</div>
  </main>
{:else}
  <main id="conteudo">{@render children()}</main>
{/if}
<ToastHost />
