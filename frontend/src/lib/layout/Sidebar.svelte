<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Barra lateral azul (no escuro, no tom do fundo): marca e botão de recolher no topo, grupo MENU com os itens do perfil e
     grupo MENU e, no rodapé, Modo noturno, o usuário (ícone e nome + sobrenome) e Sair. Recolhida (desktop): só ícones, com `title`.
     No celular é a gaveta aberta pelo hambúrguer da barra superior. -->
<script>
  import { tick } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import SimuladoBadge from '../ui/SimuladoBadge.svelte';
  import { sessao } from '../stores/session.js';
  import { menuRecolhido, alternarMenu, gavetaAberta, ehMovel, tema, alternarTema } from '../stores/ui.js';
  import { caminhoAtual } from '../router.js';
  import { menuDoPerfil, rotuloDoUsuario } from '../policy.js';
  import { ehSimulado } from '../data/index.js';

  let { onsair } = $props();
  let barra = $state();

  // Guarda a última sidebar desenhada para a moldura provisória do index.html (ao recarregar, ela aparece antes do JavaScript).
  // Só aparência: o HTML é reaproveitado inerte, sem eventos; some quando o app monta.
  $effect(() => {
    $sessao; $caminhoAtual; compacta; ehEscuro;
    if (!barra || !$sessao) return;
    tick().then(() => { try { localStorage.setItem('cc.casca', JSON.stringify(barra.outerHTML)); } catch {} });
  });

  const itens = $derived($sessao ? menuDoPerfil($sessao) : []);
  // No celular a barra é sempre "cheia" (gaveta); só o desktop usa o modo de ícones.
  const compacta = $derived($menuRecolhido && !$ehMovel);
  const escondida = $derived($ehMovel && !$gavetaAberta);
  const ehEscuro = $derived($tema === 'escuro');
  // Rótulos ficam sempre no DOM (acessíveis); só a opacidade muda. Sem sr-only para não 'saltar' a largura.
  const rotulo = $derived(['transition-opacity duration-150', compacta ? 'md:opacity-0' : 'delay-75']);
  // Gaveta móvel: leva o foco ao menu ao abrir e o devolve ao botão ao fechar.
  let gavetaFoiAberta = false;
  $effect(() => {
    if (!$ehMovel) return;
    if ($gavetaAberta) {
      gavetaFoiAberta = true;
      tick().then(() => document.querySelector('#barra-lateral nav a')?.focus());
    } else if (gavetaFoiAberta) {
      gavetaFoiAberta = false;
      document.querySelector('[aria-controls="barra-lateral"]')?.focus();
    }
  });
  // Primeiro e último nome ("Lucas Barros Mota" -> "Lucas Mota").
  const nomeCurto = (nome = '') => { const p = nome.trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p.at(-1)}` : p[0] ?? ''; };
  const ativo = (caminho) => $caminhoAtual === caminho || $caminhoAtual.startsWith(`${caminho}/`);

  const ITEM = 'flex h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium no-underline outline-none hover:no-underline';
  const ITEM_INATIVO = 'text-sidebar-fg hover:bg-sidebar-fg/15';
  const GRUPO = 'px-1.5 pb-2 pt-4 text-xs font-medium uppercase text-sidebar-fg';
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && gavetaAberta.set(false)} />

{#if $gavetaAberta}
  <div class="fixed inset-x-0 bottom-0 top-[var(--header-h)] z-20 bg-text/40 md:hidden" role="presentation" onclick={() => gavetaAberta.set(false)}></div>
{/if}

<aside
  bind:this={barra}
  id="barra-lateral"
  inert={escondida}
  class={[
    'fixed bottom-0 left-0 top-[var(--header-h)] z-30 flex w-60 flex-col overflow-hidden bg-sidebar text-sidebar-fg transition-[transform,width] duration-200 ease-out md:top-0',
    '[&_:focus-visible]:outline-sidebar-fg',
    'md:translate-x-0', compacta ? 'md:w-16' : 'md:w-60',
    $gavetaAberta ? 'translate-x-0' : '-translate-x-full',
  ]}
>
  <div class={['mx-3 hidden h-[4.5rem] shrink-0 items-center gap-1.5 border-b border-sidebar-fg/15 pl-1.5 md:flex', compacta && 'md:mx-2 md:justify-center md:pl-0']}>
    <a href="#/painel" class={['flex min-w-0 items-center gap-2 text-sidebar-fg no-underline hover:no-underline', compacta && 'md:hidden']}>
      <span class="min-w-0 truncate text-xl font-bold tracking-tight">E-CUSTODIA</span>
    </a>
    <button
      type="button"
      onclick={alternarMenu}
      aria-pressed={compacta}
      aria-label="Recolher menu"
      title={compacta ? 'Expandir menu' : 'Recolher menu'}
      class={['grid size-8 shrink-0 place-items-center rounded-md text-sidebar-fg hover:bg-sidebar-fg/10', !compacta && 'ml-auto']}
    >
      <Icon nome="sidebar" tamanho={18} />
    </button>
  </div>
  {#if ehSimulado && !compacta}<div class="hidden px-3 md:block"><SimuladoBadge naBarra /></div>{/if}

  <nav aria-label="Navegação principal" class="flex-1 overflow-y-auto overflow-x-hidden px-3 py-1">
    <p class={[GRUPO, rotulo]} aria-hidden={compacta}>Menu</p>
    <div class="space-y-1.5">
      {#each itens as item (item.caminho)}
        <a
          href={`#${item.caminho}`}
          aria-current={ativo(item.caminho) ? 'page' : undefined}
          title={compacta ? item.rotulo : undefined}
          onclick={() => gavetaAberta.set(false)}
          class={[ITEM, ativo(item.caminho) ? 'bg-sidebar-ativo text-sidebar-ativo-fg' : ITEM_INATIVO]}
        >
          <Icon nome={item.icone} tamanho={17} />
          <span class={rotulo}>{item.rotulo}</span>
        </a>
      {/each}
    </div>

  </nav>

  <div class="space-y-1.5 px-3 pb-4 pt-2">
    <button type="button" onclick={alternarTema} title={compacta ? (ehEscuro ? 'Modo claro' : 'Modo noturno') : undefined} class={[ITEM, ITEM_INATIVO]}>
      <Icon nome={ehEscuro ? 'sun' : 'moon'} tamanho={17} />
      <span class={rotulo}>{ehEscuro ? 'Modo claro' : 'Modo noturno'}</span>
    </button>
    {#if $sessao}
      <!-- Usuário logado: ícone e nome + sobrenome (o perfil fica no `title`). Mesmo formato dos itens de Modo noturno e Sair. -->
      <div class={[ITEM, 'cursor-default text-sidebar-fg']} title={`${$sessao.nome} · ${rotuloDoUsuario($sessao)}`}>
        <Icon nome="user" tamanho={17} />
        <span class={['truncate', rotulo]}>{nomeCurto($sessao.nome)}</span>
      </div>
    {/if}
    <button type="button" onclick={onsair} title={compacta ? 'Sair' : undefined} class={[ITEM, ITEM_INATIVO]}>
      <Icon nome="logout" tamanho={17} />
      <span class={rotulo}>Sair</span>
    </button>
  </div>
</aside>
