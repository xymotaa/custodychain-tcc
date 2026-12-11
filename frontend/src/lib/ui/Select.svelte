<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Lista de seleção própria (no lugar do <select> nativo): a lista aberta tem exatamente a largura do campo, de uma ponta
     a outra, e usa os tokens do tema. Mesma API de antes (rotulo, opcoes, placeholder, value, erro, obrigatorio, onchange).
     Teclado: setas, Home/End, Enter/Espaço, Esc (não fecha o diálogo em volta) e Tab. -->
<script>
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import { CLASSE_CONTROLE, ALTURA_CONTROLE, CLASSE_LISTA, CLASSE_OPCAO } from './controle.js';
  import { posicaoDaLista, estiloDaLista } from './posicaoDaLista.js';

  /** opcoes: [{ valor, rotulo }] */
  let { rotulo, opcoes, placeholder = '', ajuda = '', erro = '', obrigatorio = false, rotuloOculto = false, value = $bindable(''), onchange, disabled = false, compacto = false, ...resto } = $props();
  // compacto: versão baixa (32px) e sem borda, para cabeçalhos como o do calendário.
  const id = $props.id();

  let aberto = $state(false);
  let ativo = $state(0);
  let botao = $state();
  let lista = $state();
  let posicao = $state({ left: 0, width: 0, top: null, bottom: null, maxHeight: 256 });

  const todas = $derived([{ valor: '', rotulo: placeholder }, ...opcoes]);
  const indiceAtual = $derived(Math.max(0, todas.findIndex((o) => String(o.valor) === String(value ?? ''))));
  const atual = $derived(todas[indiceAtual]);

  function abrir() {
    if (disabled) return;
    posicao = posicaoDaLista(botao.getBoundingClientRect(), window.innerHeight);
    ativo = indiceAtual;
    aberto = true;
  }

  function fechar() {
    aberto = false;
  }

  function escolher(opcao) {
    value = opcao.valor;
    aberto = false;
    botao?.focus();
    onchange?.({ currentTarget: { value: opcao.valor } });
  }

  function aoTeclar(evento) {
    const { key } = evento;
    if (key === 'Escape') {
      if (aberto) { evento.stopPropagation(); fechar(); }
      return;
    }
    if (key === 'Tab') return fechar();
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(key)) evento.preventDefault();
    if (!aberto) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) abrir();
      return;
    }
    if (key === 'ArrowDown') ativo = Math.min(ativo + 1, todas.length - 1);
    else if (key === 'ArrowUp') ativo = Math.max(ativo - 1, 0);
    else if (key === 'Home') ativo = 0;
    else if (key === 'End') ativo = todas.length - 1;
    else if (key === 'Enter' || key === ' ') escolher(todas[ativo]);
    lista?.querySelector(`[data-i="${ativo}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function aoPressionarFora(evento) {
    if (!aberto) return;
    if (botao?.contains(evento.target) || lista?.contains(evento.target)) return;
    fechar();
  }

  function aoRolar(evento) {
    if (aberto && !lista?.contains(evento.target)) fechar();
  }
</script>

<svelte:window onpointerdown={aoPressionarFora} onresize={fechar} onscrollcapture={aoRolar} />

<Field {id} {rotulo} {ajuda} {erro} {obrigatorio} {rotuloOculto}>
  <button
    {id}
    type="button"
    role="combobox"
    aria-haspopup="listbox"
    aria-expanded={aberto}
    aria-controls="{id}-lista"
    aria-activedescendant={aberto ? `${id}-op-${ativo}` : undefined}
    aria-invalid={erro ? 'true' : undefined}
    aria-required={obrigatorio ? 'true' : undefined}
    aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
    {disabled}
    bind:this={botao}
    class={[CLASSE_CONTROLE, compacto ? 'h-8 !border-transparent !px-2 !py-0 font-semibold hover:bg-surface-2' : ALTURA_CONTROLE, 'flex items-center justify-between gap-1 text-left', !value && value !== 0 && 'text-muted', aberto && 'border-primary ring-2 ring-primary/20']}
    onclick={() => (aberto ? fechar() : abrir())}
    onkeydown={aoTeclar}
    {...resto}
  >
    <span class="min-w-0 truncate">{atual?.rotulo}</span>
    <span class="shrink-0 text-muted"><Icon nome="chevron-down" tamanho={compacto ? 14 : 16} /></span>
  </button>

  {#if aberto}
    <ul
      id="{id}-lista"
      role="listbox"
      bind:this={lista}
      class={CLASSE_LISTA}
      style={estiloDaLista(posicao)}
    >
      {#each todas as opcao, i (i)}
        <li
          id="{id}-op-{i}"
          data-i={i}
          role="option"
          aria-selected={i === indiceAtual}
          class={[CLASSE_OPCAO, i === ativo && 'bg-surface-2', i === indiceAtual && 'font-semibold']}
          onpointerenter={() => (ativo = i)}
          onclick={() => escolher(opcao)}
        >
          {opcao.rotulo || '—'}
        </li>
      {/each}
    </ul>
  {/if}
</Field>
