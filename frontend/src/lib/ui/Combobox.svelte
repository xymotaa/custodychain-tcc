<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Seleção com busca no servidor (procedimentos, vestígios): o campo é de texto; a lista aberta tem a largura do campo e o visual do Select.
     `buscar(texto)` devolve [{ valor, rotulo, secundario? }]; a busca roda 250 ms depois da última tecla, e só a última resposta vale.
     Teclado: setas, Enter, Esc (não fecha o diálogo em volta) e Tab. A primeira linha, "Selecione…", limpa a escolha (como no Select). -->
<script>
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import { CLASSE_CONTROLE } from './controle.js';
  import { posicaoDaLista, estiloDaLista } from './posicaoDaLista.js';

  const ATRASO_DA_BUSCA_MS = 250;

  /** buscar: (texto: string) => Promise<{ valor: string, rotulo: string, secundario?: string }[]> */
  let {
    rotulo, buscar, placeholder = 'Selecione…', ajuda = '', erro = '', obrigatorio = false, value = $bindable(''), onchange, disabled = false,
    rotuloDaBusca = 'Digite para buscar', ...resto
  } = $props();
  const id = $props.id();

  let aberto = $state(false);
  let consulta = $state('');
  let opcoes = $state([]);
  let carregando = $state(false);
  let falhou = $state(false);
  let ativo = $state(0);
  let selecionada = $state(null);
  let campo = $state();
  let lista = $state();
  let posicao = $state({ left: 0, width: 0, top: null, bottom: null, maxHeight: 256 });
  let temporizador;
  let sequencia = 0;

  const todas = $derived([{ valor: '', rotulo: placeholder }, ...opcoes]);
  const textoDoCampo = $derived(aberto ? consulta : (value ? (selecionada?.valor === value ? selecionada.rotulo : String(value)) : ''));

  $effect(() => {
    if (!value) selecionada = null; // limpo de fora (ex.: o formulário foi reiniciado)
  });

  $effect(() => () => clearTimeout(temporizador));

  async function executarBusca(texto) {
    const minha = ++sequencia;
    carregando = true;
    falhou = false;
    try {
      const encontradas = await buscar(texto.trim());
      if (minha !== sequencia) return;
      opcoes = encontradas;
      // Com texto digitado, o Enter escolhe o primeiro resultado (a linha 0, "Selecione…", limparia a escolha).
      ativo = texto.trim() && ativo === 0 && encontradas.length > 0 ? 1 : Math.min(ativo, encontradas.length);
    } catch {
      if (minha !== sequencia) return;
      opcoes = [];
      falhou = true;
    } finally {
      if (minha === sequencia) carregando = false;
    }
  }

  function mostrarLista() {
    posicao = posicaoDaLista(campo.getBoundingClientRect(), window.innerHeight);
    ativo = 0;
    aberto = true;
  }

  function abrir() {
    if (disabled || aberto) return;
    consulta = '';
    mostrarLista();
    executarBusca('');
  }

  function fechar() {
    if (!aberto) return;
    clearTimeout(temporizador);
    sequencia += 1; // descarta a busca em andamento
    carregando = false;
    aberto = false;
  }

  function aoDigitar(evento) {
    consulta = evento.currentTarget.value;
    if (aberto) ativo = 0;
    else if (!disabled) mostrarLista(); // digitou depois do Esc: a lista volta com o texto
    clearTimeout(temporizador);
    temporizador = setTimeout(() => executarBusca(consulta), ATRASO_DA_BUSCA_MS);
  }

  function escolher(opcao) {
    selecionada = opcao.valor ? opcao : null;
    value = opcao.valor;
    fechar();
    campo?.focus();
    onchange?.({ currentTarget: { value: opcao.valor }, opcao: selecionada });
  }

  function aoTeclar(evento) {
    const { key } = evento;
    if (key === 'Escape') {
      if (aberto) { evento.stopPropagation(); fechar(); }
      return;
    }
    if (key === 'Tab') return fechar();
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(key)) return;
    evento.preventDefault();
    if (!aberto) return key === 'Enter' ? undefined : abrir();
    if (key === 'ArrowDown') ativo = Math.min(ativo + 1, todas.length - 1);
    else if (key === 'ArrowUp') ativo = Math.max(ativo - 1, 0);
    else if (todas[ativo]) escolher(todas[ativo]);
    lista?.querySelector(`[data-i="${ativo}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function aoPressionarFora(evento) {
    if (!aberto || campo?.contains(evento.target) || lista?.contains(evento.target)) return;
    fechar();
  }

  function aoRolar(evento) {
    if (aberto && !lista?.contains(evento.target)) fechar();
  }
</script>

<svelte:window onpointerdown={aoPressionarFora} onresize={fechar} onscrollcapture={aoRolar} />

<Field {id} {rotulo} {ajuda} {erro} {obrigatorio}>
  <div class="relative">
    <input
      {id}
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      aria-expanded={aberto}
      aria-controls="{id}-lista"
      aria-activedescendant={aberto && todas[ativo] ? `${id}-op-${ativo}` : undefined}
      aria-invalid={erro ? 'true' : undefined}
      aria-required={obrigatorio ? 'true' : undefined}
      aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
      {disabled}
      placeholder={aberto ? rotuloDaBusca : placeholder}
      bind:this={campo}
      class={[CLASSE_CONTROLE, 'pr-8', !value && !aberto && 'text-muted', aberto && 'border-primary']}
      value={textoDoCampo}
      oninput={aoDigitar}
      onfocus={abrir}
      onclick={abrir}
      onkeydown={aoTeclar}
      {...resto}
    />
    <span class="pointer-events-none absolute inset-y-0 right-2 flex items-center text-muted"><Icon nome="chevron-down" tamanho={16} /></span>
  </div>

  {#if aberto}
    <ul
      id="{id}-lista"
      role="listbox"
      aria-label={rotulo}
      aria-busy={carregando}
      bind:this={lista}
      class="fixed z-[60] overflow-y-auto rounded border border-border-strong bg-surface py-0.5 text-sm"
      style={estiloDaLista(posicao)}
      onmousedown={(evento) => evento.preventDefault()}
    >
      {#each todas as opcao, i (i)}
        <!-- O teclado é tratado no campo (aria-activedescendant); a linha só responde ao ponteiro. -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id="{id}-op-{i}"
          data-i={i}
          role="option"
          aria-selected={opcao.valor ? opcao.valor === value : !value}
          class={['cursor-pointer px-3 py-2 text-text', i === ativo && 'bg-surface-2', opcao.valor && opcao.valor === value && 'font-semibold', !opcao.valor && 'text-muted']}
          onpointerenter={() => (ativo = i)}
          onclick={() => escolher(opcao)}
        >
          {opcao.rotulo}{#if opcao.secundario}<span class="ml-2 text-xs font-normal text-muted">{opcao.secundario}</span>{/if}
        </li>
      {/each}
      {#if carregando}
        <li role="presentation" class="px-3 py-2 text-xs text-muted">Buscando…</li>
      {:else if falhou}
        <li role="presentation" class="px-3 py-2 text-xs text-danger">Não foi possível buscar. Tente de novo.</li>
      {:else if opcoes.length === 0}
        <li role="presentation" class="px-3 py-2 text-xs text-muted">Nenhum resultado.</li>
      {/if}
    </ul>
  {/if}
</Field>
