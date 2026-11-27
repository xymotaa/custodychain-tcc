<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Lista de seleção própria (no lugar do <select> nativo): a lista aberta tem exatamente a largura do campo, de uma ponta
     a outra, e usa os tokens do tema. Mesma API de antes (rotulo, opcoes, placeholder, value, erro, obrigatorio, onchange).
     Teclado: setas, Home/End, Enter/Espaço, Esc (não fecha o diálogo em volta) e Tab. -->
<script>
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import { CLASSE_CONTROLE } from './controle.js';

  /** opcoes: [{ valor, rotulo }] */
  let { rotulo, opcoes, placeholder = 'Selecione…', ajuda = '', erro = '', obrigatorio = false, value = $bindable(''), onchange, disabled = false, ...resto } = $props();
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
    const r = botao.getBoundingClientRect();
    const abaixo = window.innerHeight - r.bottom - 8;
    const acima = r.top - 8;
    const paraCima = abaixo < 200 && acima > abaixo;
    posicao = {
      left: r.left,
      width: r.width,
      top: paraCima ? null : r.bottom + 2,
      bottom: paraCima ? window.innerHeight - r.top + 2 : null,
      maxHeight: Math.min(288, paraCima ? acima : abaixo),
    };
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

<Field {id} {rotulo} {ajuda} {erro} {obrigatorio}>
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
    class={[CLASSE_CONTROLE, 'flex items-center justify-between gap-2 text-left', !value && value !== 0 && 'text-muted', aberto && 'border-primary']}
    onclick={() => (aberto ? fechar() : abrir())}
    onkeydown={aoTeclar}
    {...resto}
  >
    <span class="min-w-0 truncate">{atual?.rotulo}</span>
    <Icon nome="chevron-down" tamanho={16} />
  </button>

  {#if aberto}
    <ul
      id="{id}-lista"
      role="listbox"
      bind:this={lista}
      class="fixed z-[60] overflow-y-auto rounded border border-border-strong bg-surface py-0.5 text-sm"
      style="left: {posicao.left}px; width: {posicao.width}px; max-height: {posicao.maxHeight}px;{posicao.top !== null ? ` top: ${posicao.top}px;` : ` bottom: ${posicao.bottom}px;`}"
    >
      {#each todas as opcao, i (i)}
        <li
          id="{id}-op-{i}"
          data-i={i}
          role="option"
          aria-selected={i === indiceAtual}
          class={['cursor-pointer px-3 py-2 text-text', i === ativo && 'bg-surface-2', i === indiceAtual && 'font-semibold']}
          onpointerenter={() => (ativo = i)}
          onclick={() => escolher(opcao)}
        >
          {opcao.rotulo}
        </li>
      {/each}
    </ul>
  {/if}
</Field>
