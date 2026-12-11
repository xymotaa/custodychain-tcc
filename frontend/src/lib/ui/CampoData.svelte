<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Campo de data com calendário próprio (no lugar do seletor nativo do navegador, que muda de cara em cada navegador).
     `value` é "AAAA-MM-DD" ou '' (o mesmo formato do <input type="date">). Dá para digitar (dd/mm/aaaa, com máscara) ou escolher
     no calendário. Teclado no calendário: setas mudam o dia, PageUp/PageDown o mês, Home/End o início e o fim da semana,
     Enter ou espaço escolhem, Esc fecha e devolve o foco ao botão. `min`/`max` (ISO) desabilitam os dias fora do intervalo. -->
<script>
  import { tick, untrack } from 'svelte';
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import { CLASSE_CONTROLE, ALTURA_CONTROLE } from './controle.js';
  import {
    NOMES_DOS_MESES, DIAS_DA_SEMANA, deIso, paraIso, somarDias, somarMeses, diaDaSemana, gradeDoMes,
    mascarar, deTexto, paraTexto, foraDoIntervalo, hojeIso, anosDoCalendario, diasNoMes,
  } from './calendario.js';

  let { rotulo, value = $bindable(''), rotuloOculto = false, obrigatorio = false, erro = '', ajuda = '', min = '', max = '', disabled = false } = $props();
  const id = $props.id();

  let texto = $state(paraTexto(value));
  let aberto = $state(false);
  let foco = $state(null); // { ano, mes, dia } com foco na grade
  let vista = $state('dias'); // 'dias' | 'meses' | 'anos': o título do calendário troca para escolher mês e ano sem listas por cima
  let posicao = $state({ left: 0, top: 0, largura: 300 });
  let caixa = $state();
  let botao = $state();
  let painel = $state();

  // Valor mudou de fora (ex.: Limpar): o texto acompanha. Só reage ao `value` (não à digitação em curso, que pode estar incompleta).
  $effect(() => {
    const atual = value;
    untrack(() => {
      if (deTexto(texto) !== (atual || null)) texto = paraTexto(atual);
    });
  });

  const hoje = hojeIso();
  const grade = $derived(foco ? gradeDoMes(foco.ano, foco.mes) : []);
  const semanas = $derived(Array.from({ length: 6 }, (_, i) => grade.slice(i * 7, i * 7 + 7)));
  const tituloDoMes = $derived(foco ? `${NOMES_DOS_MESES[foco.mes - 1]} de ${foco.ano}` : '');
  const isoDoFoco = $derived(foco ? paraIso(foco) : '');

  function aoDigitar(evento) {
    texto = mascarar(evento.currentTarget.value);
    evento.currentTarget.value = texto;
    if (texto === '') value = '';
    else {
      const iso = deTexto(texto);
      if (iso && !foraDoIntervalo(iso, min, max)) value = iso;
    }
  }

  // Ao sair do campo, texto incompleto ou inválido volta para a última data válida.
  function aoSairDoTexto() {
    if (texto !== '' && deTexto(texto) !== value) texto = paraTexto(value);
  }

  async function abrir() {
    if (disabled) return;
    const base = deIso(value) ?? deIso(hoje);
    foco = base;
    vista = 'dias';
    const r = caixa.getBoundingClientRect();
    const largura = Math.max(240, r.width); // a mesma largura do campo (mínimo 240px): não passa da borda dele
    const alturaDoPainel = 300;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - largura - 8));
    const cabeAbaixo = window.innerHeight - r.bottom >= alturaDoPainel + 8;
    posicao = { left, largura, top: cabeAbaixo ? r.bottom + 4 : Math.max(8, r.top - alturaDoPainel - 4) };
    aberto = true;
    await tick();
    focarDia();
  }

  function fechar(devolverFoco = true) {
    aberto = false;
    if (devolverFoco) botao?.focus();
  }

  function focarDia() {
    painel?.querySelector(`[data-iso="${isoDoFoco}"]`)?.focus();
  }

  function escolher(iso) {
    if (foraDoIntervalo(iso, min, max)) return;
    value = iso;
    texto = paraTexto(iso);
    fechar();
  }

  async function moverFoco(novo) {
    // Fora de min/max o dia fica desabilitado e não recebe foco: o foco para no limite do intervalo.
    const iso = paraIso(novo);
    if (min && iso < min) novo = deIso(min);
    else if (max && iso > max) novo = deIso(max);
    foco = novo;
    await tick();
    focarDia();
  }

  function aoTeclarNaGrade(evento) {
    const acoes = {
      ArrowLeft: () => somarDias(foco, -1),
      ArrowRight: () => somarDias(foco, 1),
      ArrowUp: () => somarDias(foco, -7),
      ArrowDown: () => somarDias(foco, 7),
      PageUp: () => somarMeses(foco, -1),
      PageDown: () => somarMeses(foco, 1),
      Home: () => somarDias(foco, -diaDaSemana(foco)),
      End: () => somarDias(foco, 6 - diaDaSemana(foco)),
    };
    if (acoes[evento.key]) {
      evento.preventDefault();
      moverFoco(acoes[evento.key]());
    } else if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      escolher(isoDoFoco);
    }
  }

  function aoTeclarNoPainel(evento) {
    if (evento.key === 'Escape') {
      evento.stopPropagation(); // não fecha um diálogo por trás
      fechar();
    }
  }

  function aoPressionarFora(evento) {
    if (!aberto) return;
    if (painel?.contains(evento.target) || botao?.contains(evento.target)) return;
    fechar(false);
  }

  function aoRolar(evento) {
    if (aberto && !painel?.contains(evento.target)) fechar(false);
  }

  const mudarMes = (n) => moverFoco(somarMeses(foco, n));
  const nomeCurto = (mes) => { const n = NOMES_DOS_MESES[mes - 1]; return n[0].toUpperCase() + n.slice(1, 3); };
  const inicioDaDecada = $derived(foco ? foco.ano - (foco.ano % 12) : 0); // blocos de 12 anos na vista de anos
  const anosDoBloco = $derived(Array.from({ length: 12 }, (_, i) => inicioDaDecada + i));
  const tituloDaVista = $derived(!foco ? '' : vista === 'dias' ? `${NOMES_DOS_MESES[foco.mes - 1][0].toUpperCase()}${NOMES_DOS_MESES[foco.mes - 1].slice(1)} ${foco.ano}` : vista === 'meses' ? String(foco.ano) : `${inicioDaDecada} – ${inicioDaDecada + 11}`);
  // Setas: na vista de dias mudam o mês; na de meses, o ano; na de anos, o bloco de 12 anos.
  function anterior() { if (vista === 'dias') mudarMes(-1); else if (vista === 'meses') foco = somarMeses(foco, -12); else foco = somarMeses(foco, -144); }
  function proximo() { if (vista === 'dias') mudarMes(1); else if (vista === 'meses') foco = somarMeses(foco, 12); else foco = somarMeses(foco, 144); }
  // Título: dias -> meses -> anos.
  const subirVista = () => { vista = vista === 'dias' ? 'meses' : 'anos'; };
  async function escolherMes(mes) { irPara(foco.ano, mes); vista = 'dias'; await tick(); focarDia(); }
  function escolherAno(ano) { irPara(ano, foco.mes); vista = 'meses'; }
  // Trocar mês ou ano pela lista mantém o dia quando ele existe no mês novo (31 -> 30 ou 28/29).
  function irPara(ano, mes) {
    foco = { ano, mes, dia: Math.min(foco.dia, diasNoMes(ano, mes)) };
  }
  const nomeDoDia = (d) => `${d.dia} de ${NOMES_DOS_MESES[d.mes - 1]} de ${d.ano}`;
</script>

<svelte:window onpointerdown={aoPressionarFora} onresize={() => aberto && fechar(false)} onscrollcapture={aoRolar} />

<Field {id} {rotulo} {ajuda} {erro} {obrigatorio} {rotuloOculto}>
  <div class="relative" bind:this={caixa}>
    <input
      {id}
      type="text"
      inputmode="numeric"
      autocomplete="off"
      maxlength="10"
      class={[CLASSE_CONTROLE, ALTURA_CONTROLE, 'pr-9 tabular-nums']}
      value={texto}
      oninput={aoDigitar}
      onblur={aoSairDoTexto}
      required={obrigatorio}
      {disabled}
      aria-invalid={erro ? 'true' : undefined}
      aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
    />
    <button
      type="button"
      bind:this={botao}
      class="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted hover:text-text disabled:opacity-60"
      aria-label={`Abrir calendário de ${rotulo}`}
      aria-haspopup="dialog"
      aria-expanded={aberto}
      {disabled}
      onclick={() => (aberto ? fechar() : abrir())}
    ><Icon nome="calendar" tamanho={16} /></button>
  </div>
</Field>

{#if aberto && foco}
  <div
    bind:this={painel}
    role="dialog"
    aria-modal="false"
    aria-label={`Escolher ${rotulo}`}
    tabindex="-1"
    class="fixed z-[60] rounded-xl border border-border bg-surface p-2.5 shadow-md"
    style="left: {posicao.left}px; top: {posicao.top}px; width: {posicao.largura}px;"
    onkeydown={aoTeclarNoPainel}
  >
    <!-- Cabeçalho: ‹ título › . Clicar no título troca para a escolha do mês, e de novo para a do ano. -->
    <div class="mb-1.5 flex items-center justify-between gap-1">
      <button type="button" class="grid size-8 shrink-0 place-items-center rounded-md text-text hover:bg-surface-2" aria-label={vista === 'dias' ? 'Mês anterior' : vista === 'meses' ? 'Ano anterior' : 'Anos anteriores'} onclick={anterior}><Icon nome="chevron-left" tamanho={16} /></button>
      <button type="button" class="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 py-1 text-sm font-semibold text-text hover:bg-surface-2 disabled:hover:bg-transparent" disabled={vista === 'anos'} onclick={subirVista} aria-label={vista === 'dias' ? `${tituloDoMes}: escolher mês e ano` : `${foco.ano}: escolher ano`}>
        <span>{tituloDaVista}</span>{#if vista !== 'anos'}<Icon nome="chevron-down" tamanho={14} classe="text-muted" />{/if}
      </button>
      <button type="button" class="grid size-8 shrink-0 place-items-center rounded-md text-text hover:bg-surface-2" aria-label={vista === 'dias' ? 'Próximo mês' : vista === 'meses' ? 'Próximo ano' : 'Próximos anos'} onclick={proximo}><Icon nome="chevron-right" tamanho={16} /></button>
    </div>
    <p class="sr-only" aria-live="polite">{tituloDaVista}</p>

    {#if vista === 'meses'}
      <div class="grid grid-cols-3 gap-1" role="group" aria-label="Meses de {foco.ano}">
        {#each NOMES_DOS_MESES as nome, i (i)}
          <button type="button" class={['h-9 rounded-md text-sm', i + 1 === foco.mes ? 'bg-primary font-semibold text-primary-fg' : 'text-text hover:bg-surface-2']} aria-label="{nome} de {foco.ano}" onclick={() => escolherMes(i + 1)}>{nomeCurto(i + 1)}</button>
        {/each}
      </div>
    {:else if vista === 'anos'}
      <div class="grid grid-cols-3 gap-1" role="group" aria-label="Anos de {inicioDaDecada} a {inicioDaDecada + 11}">
        {#each anosDoBloco as ano (ano)}
          <button type="button" class={['h-9 rounded-md text-sm tabular-nums', ano === foco.ano ? 'bg-primary font-semibold text-primary-fg' : 'text-text hover:bg-surface-2']} onclick={() => escolherAno(ano)}>{ano}</button>
        {/each}
      </div>
    {:else}
    <table class="w-full table-fixed border-collapse text-center" role="grid" aria-label={tituloDoMes}>
      <thead>
        <tr>
          {#each DIAS_DA_SEMANA as dia, i (i)}<th scope="col" class="pb-1 text-[11px] font-medium text-muted"><abbr title={dia.nome} class="no-underline">{dia.curto}</abbr></th>{/each}
        </tr>
      </thead>
      <tbody onkeydown={aoTeclarNaGrade}>
        {#each semanas as semana, i (i)}
          {#if semana.some((d) => d.doMes)}
            <tr>
              {#each semana as dia (dia.iso)}
                {@const selecionado = dia.iso === value}
                {@const bloqueado = foraDoIntervalo(dia.iso, min, max)}
                <td class="p-px">
                  {#if dia.doMes}
                    <button
                      type="button"
                      data-iso={dia.iso}
                      tabindex={dia.iso === isoDoFoco ? 0 : -1}
                      disabled={bloqueado}
                      aria-label={nomeDoDia(dia)}
                      aria-pressed={selecionado}
                      aria-current={dia.iso === hoje ? 'date' : undefined}
                      class={[
                        'mx-auto grid h-8 w-full max-w-9 place-items-center rounded-md text-sm tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-30',
                        selecionado ? 'bg-primary font-semibold text-primary-fg' : 'text-text hover:bg-surface-2',
                        !selecionado && dia.iso === hoje && 'font-semibold text-link',
                      ]}
                      onclick={() => escolher(dia.iso)}
                    >{dia.dia}</button>
                  {/if}
                </td>
              {/each}
            </tr>
          {/if}
        {/each}
      </tbody>
    </table>
    {/if}
  </div>
{/if}
