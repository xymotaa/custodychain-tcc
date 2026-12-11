<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Desktop: barra lateral fixa e o conteúdo num painel arredondado com margem, sobre a moldura no tom da barra (sem barra superior).
     Celular: barra superior fina (hambúrguer e marca), gaveta e conteúdo sem painel. A página rola; o painel não tem rolagem própria. -->
<script>
  import Topbar from './Topbar.svelte';
  import Sidebar from './Sidebar.svelte';
  import ToastHost from '../ui/ToastHost.svelte';
  import { menuRecolhido, gavetaAberta } from '../stores/ui.js';
  import { caminhoAtual } from '../router.js';

  let { autenticado, onsair, children } = $props();

  let painel = $state();

  // Ao trocar de tela: fecha a gaveta móvel e volta a rolagem ao topo (do painel no desktop; da página no celular).
  $effect(() => {
    $caminhoAtual;
    gavetaAberta.set(false);
    if (painel) painel.scrollTop = 0;
    globalThis.scrollTo?.(0, 0);
  });
</script>

{#if autenticado}
  <header class="fixed inset-x-0 top-0 z-40 md:hidden">
    <Topbar />
  </header>
  <Sidebar {onsair} />
  <main
    id="conteudo"
    class={[
      'min-h-screen pt-[var(--header-h)] transition-[padding] duration-200 ease-out md:h-[100dvh] md:min-h-0 md:overflow-hidden md:bg-sidebar md:py-2 md:pr-2',
      $menuRecolhido ? 'md:pl-16' : 'md:pl-60',
    ]}
  >
    <!-- No desktop o painel branco fica parado na moldura e o conteúdo rola por dentro dele (barra de rolagem própria).
         `relative`: elementos absolutos de dentro (ex.: textos sr-only) ficam presos ao painel e não esticam a página.
         No celular a página rola normalmente. A impressão (app.css, @media print) desfaz a altura fixa. -->
    <div id="painel-rolagem" bind:this={painel} class="rolagem-fina relative px-4 py-4 md:h-[calc(100dvh-1rem)] md:overflow-y-auto md:overscroll-contain md:rounded-xl md:bg-surface md:px-6 md:pb-5 md:pt-2 md:shadow-sm md:[scrollbar-gutter:stable]">{@render children()}</div>
  </main>
{:else}
  <main id="conteudo">{@render children()}</main>
{/if}
<ToastHost />
