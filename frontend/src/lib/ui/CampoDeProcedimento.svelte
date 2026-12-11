<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- R-08: procedimento pelo NÚMERO no cadastro do vestígio. Texto livre com sugestões do servidor (pesquisarProcessos, já filtradas pelo
     vínculo); a escolha de uma sugestão, ou o número digitado igual a um procedimento visível, é o estado "existente" (tipo e nome só
     leitura). Número que não aparece é o estado "novo": tipo obrigatório (sem padrão) e nome da operação opcional; o procedimento só é
     criado no envio da T-03 (garantirProcedimento). Sem placeholder nem texto de ajuda: só os avisos de estado.
     Teclado na lista: setas, Enter (escolhe a sugestão ativa), Esc (fecha) e Tab. -->
<script>
  import Field from './Field.svelte';
  import Select from './Select.svelte';
  import Input from './Input.svelte';
  import { CLASSE_CONTROLE, ALTURA_CONTROLE, CLASSE_LISTA, CLASSE_OPCAO } from './controle.js';
  import { posicaoDaLista, estiloDaLista } from './posicaoDaLista.js';
  import { pesquisarProcessos } from '../data/index.js';
  import { rotuloDoProcedimento, nomeSecundarioDoProcedimento } from '../format.js';
  import { ROTULO_PROCEDIMENTO } from '../policy.js';
  import { CONSULTAS } from '../domain/consultas.js';
  import { interpretarNumeroDoProcedimento, LIMITE_DO_NOME_DA_OPERACAO, MENSAGEM_DO_AVISO } from '../domain/procedimento.js';

  const ATRASO_DA_BUSCA_MS = 250;
  const SUGESTOES_POR_BUSCA = 20;
  const OPCOES_DE_TIPO = CONSULTAS.processos.tipos.map((valor) => ({ valor, rotulo: ROTULO_PROCEDIMENTO[valor] ?? valor }));

  /**
   * texto: o número como digitado; procedimento: o existente escolhido ({ id, numero, tipo, nomeOperacao }) ou null;
   * tipo e nomeOperacao: só do procedimento novo; conferindo: a busca do número digitado ainda não voltou.
   */
  let {
    texto = $bindable(''), procedimento = $bindable(null), tipo = $bindable(''), nomeOperacao = $bindable(''), conferindo = $bindable(false),
    erro = '', erroDoTipo = '', sujeitoAVinculo = false, disabled = false,
  } = $props();
  const id = $props.id();

  let aberto = $state(false);
  let sugestoes = $state([]);
  let falhou = $state(false);
  let ativo = $state(-1);
  let campo = $state();
  let lista = $state();
  let posicao = $state({ left: 0, width: 0, top: null, bottom: null, maxHeight: 256 });
  let temporizador;
  let sequencia = 0;

  const interpretacao = $derived(interpretarNumeroDoProcedimento(texto));
  const estado = $derived(procedimento ? 'existente' : !interpretacao.numero ? 'vazio' : conferindo ? 'conferindo' : 'novo');
  const avisos = $derived(estado === 'novo' ? interpretacao.avisos.map((aviso) => MENSAGEM_DO_AVISO[aviso]) : []);
  const idDosAvisos = `${id}-avisos`;

  $effect(() => () => clearTimeout(temporizador));

  /** O procedimento visível cujo número é exatamente o digitado (forma básica ou canônica CNJ, sem diferenciar maiúsculas). */
  const mesmoNumero = (processos, chaves) => {
    const procuradas = chaves.map((chave) => chave.toUpperCase());
    return processos.find((p) => procuradas.includes(p.numero.toUpperCase())) ?? null;
  };

  async function buscar(digitado) {
    const minha = ++sequencia;
    const { numero, chavesDeBusca } = interpretarNumeroDoProcedimento(digitado);
    falhou = false;
    try {
      const { processos } = await pesquisarProcessos({ texto: numero.slice(0, CONSULTAS.textoMaximo), limite: SUGESTOES_POR_BUSCA });
      if (minha !== sequencia) return;
      sugestoes = processos;
      ativo = -1;
      const igual = chavesDeBusca.length > 0 ? mesmoNumero(processos, chavesDeBusca) : null;
      if (igual) procedimento = igual;
    } catch {
      if (minha !== sequencia) return;
      sugestoes = [];
      falhou = true;
    } finally {
      if (minha === sequencia) conferindo = false;
    }
  }

  function abrirLista() {
    if (disabled || aberto) return;
    posicao = posicaoDaLista(campo.getBoundingClientRect(), window.innerHeight);
    aberto = true;
    if (sugestoes.length === 0 && !conferindo) buscar(texto);
  }

  function fecharLista() {
    aberto = false;
    ativo = -1;
  }

  // Em maiúsculas de verdade (como o Input com `maiusculas`): o texto guardado já sai como o número será gravado, mantendo o cursor.
  function aoDigitar(evento) {
    const entrada = evento.currentTarget;
    const { selectionStart, selectionEnd } = entrada;
    entrada.value = entrada.value.toUpperCase();
    entrada.setSelectionRange(selectionStart, selectionEnd);
    texto = entrada.value;
    procedimento = null;
    conferindo = Boolean(interpretarNumeroDoProcedimento(texto).numero);
    if (!aberto && !disabled) abrirLista();
    clearTimeout(temporizador);
    temporizador = setTimeout(() => buscar(texto), ATRASO_DA_BUSCA_MS);
  }

  function escolher(sugestao) {
    procedimento = sugestao;
    texto = sugestao.numero;
    conferindo = false;
    fecharLista();
    campo?.focus();
  }

  function aoTeclar(evento) {
    const { key } = evento;
    if (key === 'Escape') {
      if (aberto) { evento.stopPropagation(); fecharLista(); }
      return;
    }
    if (key === 'Tab') return fecharLista();
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      evento.preventDefault();
      if (!aberto) return abrirLista();
      ativo = key === 'ArrowDown' ? Math.min(ativo + 1, sugestoes.length - 1) : Math.max(ativo - 1, -1);
      lista?.querySelector(`[data-i="${ativo}"]`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (key === 'Enter' && aberto && sugestoes[ativo]) {
      evento.preventDefault();
      escolher(sugestoes[ativo]);
    }
  }

  function aoPressionarFora(evento) {
    if (!aberto || campo?.contains(evento.target) || lista?.contains(evento.target)) return;
    fecharLista();
  }

  function aoRolar(evento) {
    if (aberto && !lista?.contains(evento.target)) fecharLista();
  }
</script>

<svelte:window onpointerdown={aoPressionarFora} onresize={fecharLista} onscrollcapture={aoRolar} />

<div class="space-y-3">
  <Field {id} rotulo="Número do processo/procedimento" {erro} obrigatorio>
    <input
      {id}
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      aria-expanded={aberto}
      aria-controls="{id}-lista"
      aria-activedescendant={aberto && ativo >= 0 ? `${id}-op-${ativo}` : undefined}
      aria-invalid={erro ? 'true' : undefined}
      aria-required="true"
      aria-describedby={[erro && `${id}-erro`, estado === 'novo' && idDosAvisos].filter(Boolean).join(' ') || undefined}
      maxlength={CONSULTAS.textoMaximo}
      {disabled}
      bind:this={campo}
      class={[CLASSE_CONTROLE, ALTURA_CONTROLE, aberto && 'border-primary ring-2 ring-primary/20']}
      value={texto}
      oninput={aoDigitar}
      onfocus={abrirLista}
      onclick={abrirLista}
      onkeydown={aoTeclar}
    />

    {#if aberto && (sugestoes.length > 0 || falhou)}
      <ul
        id="{id}-lista"
        role="listbox"
        aria-label="Procedimentos registrados"
        bind:this={lista}
        class={CLASSE_LISTA}
        style={estiloDaLista(posicao)}
        onmousedown={(evento) => evento.preventDefault()}
      >
        {#each sugestoes as sugestao, i (sugestao.id)}
          <!-- O teclado é tratado no campo (aria-activedescendant); a linha só responde ao ponteiro. -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <li
            id="{id}-op-{i}"
            data-i={i}
            role="option"
            aria-selected={procedimento?.id === sugestao.id}
            class={[CLASSE_OPCAO, i === ativo && 'bg-surface-2', procedimento?.id === sugestao.id && 'font-semibold']}
            onpointerenter={() => (ativo = i)}
            onclick={() => escolher(sugestao)}
          >
            {rotuloDoProcedimento(sugestao)}{#if nomeSecundarioDoProcedimento(sugestao)}<span class="ml-2 text-xs font-normal text-muted">{nomeSecundarioDoProcedimento(sugestao)}</span>{/if}
          </li>
        {/each}
        {#if falhou}
          <li role="presentation" class="px-2.5 py-1.5 text-xs text-danger">Não foi possível buscar. Tente de novo.</li>
        {/if}
      </ul>
    {/if}
  </Field>

  <div id={idDosAvisos} aria-live="polite" class="space-y-1">
    {#if estado === 'novo'}
      <!-- Com erro do servidor (ex.: número já registrado sem vínculo, outro tipo), o erro explica; o aviso de criação contradiria. -->
      {#if !erro}
        <p class="text-xs text-muted">Número não registrado: o procedimento será criado ao registrar o vestígio.</p>
        {#if sujeitoAVinculo}<p class="text-xs text-muted">Você terá acesso a ele pelo vínculo de criação.</p>{/if}
      {/if}
      {#each avisos as aviso (aviso)}<p class="text-xs font-medium text-warning">{aviso}</p>{/each}
    {/if}
  </div>

  {#if estado === 'existente'}
    <dl class="grid gap-4 sm:grid-cols-2">
      <div><dt class="text-xs text-muted">Tipo</dt><dd class="mt-1 text-sm text-text">{ROTULO_PROCEDIMENTO[procedimento.tipo] ?? procedimento.tipo}</dd></div>
      <div><dt class="text-xs text-muted">Nome da operação</dt><dd class="mt-1 text-sm text-text">{procedimento.nomeOperacao || '—'}</dd></div>
    </dl>
  {:else if estado === 'novo'}
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Select rotulo="Tipo do procedimento" opcoes={OPCOES_DE_TIPO} bind:value={tipo} erro={erroDoTipo} obrigatorio {disabled} />
      <Input rotulo="Nome da operação (opcional)" bind:value={nomeOperacao} maxlength={LIMITE_DO_NOME_DA_OPERACAO} autocomplete="off" {disabled} />
    </div>
  {/if}
</div>
