<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Barra de pesquisa no topo de uma lista (dentro do Card semPadding). Todos os campos ficam visíveis o tempo todo, com rótulo,
     numa grade que se ajusta à largura (cada campo com no mínimo 11rem): a busca principal, depois `extras` e `filtros` (snippets
     da tela). auto-fit (e não auto-fill): com espaço sobrando, os campos esticam em vez de deixar colunas vazias. Limpar e Buscar ficam à direita, na altura da última linha. A busca roda ao confirmar (Enter ou Buscar), nunca a cada tecla:
     `onbuscar()` aplica os filtros digitados e `onlimpar()` os zera. -->
<script>
  import Input from './Input.svelte';
  import Button from './Button.svelte';

  // grade: classes das colunas dos campos; o padrão se ajusta à largura (auto-fit). Telas com muitos campos fixam a contagem
  // (ex.: 'grid-cols-2 lg:grid-cols-4') para as linhas ficarem cheias, sem um campo sozinho na última.
  let { rotuloDaBusca, placeholder = '', busca = $bindable(''), onbuscar, onlimpar, filtros, extras, grade = 'grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]', segundaLinha, classeDaBusca = '', depoisDosBotoes, ...resto } = $props();
  // depoisDosBotoes (snippet, opcional): ação principal da tela logo depois do Buscar (ex.: "Novo usuário"), como no Sistema CRIE.
  // segundaLinha (snippet, opcional): telas com muitos filtros. Grade de 12 colunas + 1 coluna (auto) dos botões: na 1ª linha a busca e
  // os filtros principais, com Limpar/Buscar no fim; na 2ª, os complementares. Cada tela distribui as larguras (`xl:col-span-*`) para
  // as linhas fecharem sem espaço vazio; `classeDaBusca` dá a largura do campo de busca.

  function aoEnviar(evento) {
    evento.preventDefault();
    onbuscar();
  }
</script>

<!-- Campos numa grade à esquerda (mín. 10rem cada) e os botões numa coluna própria à direita, alinhados à última linha: os botões
     nunca caem sozinhos numa linha nova. Abaixo de 1280px os botões descem para baixo dos campos. -->
{#snippet botoes(classe)}
  <div class={['flex justify-end gap-2', classe]}>
    <Button variante="secundaria" icone="x" onclick={onlimpar}>Limpar</Button>
    <Button tipo="submit" icone="search">Buscar</Button>
    {#if depoisDosBotoes}{@render depoisDosBotoes()}{/if}
  </div>
{/snippet}

{#if segundaLinha}
  <!-- Duas linhas numa grade só: 12 colunas de campos + 1 coluna (auto) dos botões, para as linhas ficarem alinhadas. -->
  <form onsubmit={aoEnviar} class="grid grid-cols-1 items-end gap-3 border-b border-border p-4 sm:grid-cols-2 xl:grid-cols-[repeat(12,minmax(0,1fr))_auto]" novalidate>
    <div class={['min-w-0', classeDaBusca]}><Input rotulo={rotuloDaBusca} icone="search" {placeholder} bind:value={busca} autocomplete="off" {...resto} /></div>
    {#if extras}{@render extras()}{/if}
    {#if filtros}{@render filtros()}{/if}
    {@render botoes('order-last sm:col-span-2 xl:order-none xl:col-span-1 xl:row-start-1 xl:col-start-13')}
    {@render segundaLinha()}
  </form>
{:else}
  <form onsubmit={aoEnviar} class="flex flex-col gap-3 border-b border-border p-4 xl:flex-row xl:items-end" novalidate>
    <div class={['grid min-w-0 flex-1 items-end gap-3', grade]}>
      <Input rotulo={rotuloDaBusca} icone="search" {placeholder} bind:value={busca} autocomplete="off" {...resto} />
      {#if extras}{@render extras()}{/if}
      {#if filtros}{@render filtros()}{/if}
    </div>
    {@render botoes('shrink-0')}
  </form>
{/if}
