<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-07 Destinação final (Res. 478 do CNJ), em três atos. 1) A AUTORIDADE determina anexando a decisão (o magistrado em qualquer
     procedimento; o delegado, só no inquérito e só a devolução ao interessado). 2) A CENTRAL custodiante EXECUTA com o vestígio
     Armazenado e informa o encerramento (documento, local, data e hora, recibo); RN16: quem determinou não executa. 3) A autoridade
     pode REVOGAR a determinação enquanto não executada. MP e Defesa só consultam. A destinação refere-se ao vestígio FÍSICO: o
     registro digital e os anexos permanecem (RN11). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Modal from '../lib/ui/Modal.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Textarea from '../lib/ui/Textarea.svelte';
  import FileInput from '../lib/ui/FileInput.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { registrarEvento } from '../lib/data/index.js';
  import { carregarVestigiosComContexto } from '../lib/data/consultas.js';
  import { ESTADOS } from '../lib/domain/estados.js';
  import { TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO } from '../lib/domain/vestigio.js';
  import { sha256DeArquivo } from '../lib/crypto/hash.js';
  import {
    podeUsuario, podeDecidirDestinacao, podeRevogarDestinacao, decisaoDeRevogacao, decisaoDeDestinacao, destinacaoAutorizada, sujeitoAVinculo, ROTULO_PROCEDIMENTO, ROTULO_PERFIL, ROTULO_CARGO,
  } from '../lib/policy.js';
  import { ROTULO_DESTINACAO, formatarTamanho, formatarDataHora, instanteLocalAgora, paraIsoUtc } from '../lib/format.js';
  import { sessao } from '../lib/stores/session.js';

  const JUSTIFICATIVA_MINIMA = 10;
  const carga = criarCarga(carregarVestigiosComContexto);

  const podeDeterminar = $derived(podeUsuario($sessao, 'autorizarDestinacao'));
  const podeExecutar = $derived(podeUsuario($sessao, 'executarDestinacao'));
  const vestigios = $derived(carga.dados?.vestigios ?? []);
  /** Tipos que o usuário pode determinar neste vestígio (cargo e tipo do procedimento). */
  const tiposPermitidos = (vestigio) => TIPOS_DE_DESTINACAO.filter((tipo) => decisaoDeDestinacao($sessao, vestigio.procedimentoTipo, tipo).permitido);
  const paraDeterminar = $derived(podeDeterminar
    ? vestigios.filter((v) => v.estado !== ESTADOS.DESCARTADO && !v.destinacao && tiposPermitidos(v).length > 0)
    : []);
  const autorizadas = $derived(vestigios.filter(destinacaoAutorizada));
  const concluidas = $derived(vestigios.filter((v) => v.estado === ESTADOS.DESCARTADO && v.destinacao));

  const colunasParaDeterminar = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Tipo' },
    { chave: 'processo', rotulo: 'Processo' },
    { chave: 'estado', rotulo: 'Estado' },
  ];
  const colunasAutorizadas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'destinacao', rotulo: 'Destinação' },
    { chave: 'determinante', rotulo: 'Determinada por' },
    { chave: 'decisao', rotulo: 'Decisão' },
  ];
  const colunasConcluidas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'destinacao', rotulo: 'Destinação' },
    { chave: 'determinante', rotulo: 'Determinada por' },
    { chave: 'executor', rotulo: 'Executada por' },
    { chave: 'documento', rotulo: 'Documento de encerramento' },
    { chave: 'local', rotulo: 'Local' },
    { chave: 'dataHora', rotulo: 'Data e hora' },
    { chave: 'comprovantes', rotulo: 'Decisão e recibo' },
  ];

  let dialogo = $state(null); // { modo: 'determinar' | 'executar' | 'revogar', vestigio }
  let aberto = $state(false);
  let tipoDestinacao = $state('');
  let numeroDocumentoDecisao = $state('');
  let numeroDocumentoEncerramento = $state('');
  let localDestinacao = $state('');
  let dataHoraEncerramento = $state(instanteLocalAgora()); // valor de <input type="datetime-local">, no fuso do navegador
  let arquivo = $state(null);
  let anexo = $state(null); // { nome, tamanho, sha256 }
  let calculando = $state(false);
  let observacao = $state('');
  let justificativa = $state('');
  let erro = $state('');
  let enviando = $state(false);

  const opcoesDoTipo = $derived(dialogo?.modo === 'determinar'
    ? tiposPermitidos(dialogo.vestigio).map((valor) => ({ valor, rotulo: ROTULO_DESTINACAO[valor] })) : []);

  function abrir(modo, vestigio) {
    dialogo = { modo, vestigio };
    tipoDestinacao = numeroDocumentoDecisao = numeroDocumentoEncerramento = localDestinacao = observacao = justificativa = erro = '';
    dataHoraEncerramento = instanteLocalAgora();
    arquivo = anexo = null;
    aberto = true;
  }

  async function escolherArquivo(escolhido) {
    arquivo = escolhido;
    anexo = null;
    if (!escolhido) return;
    calculando = true;
    try {
      anexo = { nome: escolhido.name, tamanho: escolhido.size, sha256: await sha256DeArquivo(escolhido) };
    } catch {
      erro = 'Não foi possível calcular o hash do arquivo.';
    } finally {
      calculando = false;
    }
  }

  function montarComando() {
    const { modo, vestigio } = dialogo;
    if (modo === 'determinar') {
      if (!tipoDestinacao) return { erro: 'Escolha o tipo de destinação.' };
      if (!anexo) return { erro: 'Anexe a decisão que determina a destinação.' };
      if (tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO && !observacao.trim()) return { erro: 'Descreva a destinação em "outros" na observação.' };
      return {
        comando: {
          vestigioId: vestigio.id, tipo: 'determinarDestinacao', tipoDestinacao, anexo, arquivoAnexo: arquivo,
          ...(numeroDocumentoDecisao.trim() && { numeroDocumentoDecisao }), ...(observacao.trim() && { observacao }),
        },
      };
    }
    if (modo === 'executar') {
      if (!numeroDocumentoEncerramento.trim()) return { erro: 'Informe o número do documento de encerramento.' };
      if (!localDestinacao.trim()) return { erro: 'Informe o local da destinação.' };
      const instante = paraIsoUtc(dataHoraEncerramento);
      if (!instante) return { erro: 'Informe a data e a hora do encerramento.' };
      return {
        comando: {
          vestigioId: vestigio.id, tipo: 'executarDestinacao', numeroDocumentoEncerramento, localDestinacao, dataHoraEncerramento: instante,
          ...(anexo && { recibo: anexo, arquivoRecibo: arquivo }),
        },
      };
    }
    if (justificativa.trim().length < JUSTIFICATIVA_MINIMA) return { erro: `Informe uma justificativa com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.` };
    return { comando: { vestigioId: vestigio.id, tipo: 'revogarDeterminacao', justificativa } };
  }

  async function confirmar(evento) {
    evento.preventDefault();
    const { comando, erro: invalido } = montarComando();
    if (invalido) {
      erro = invalido;
      return;
    }
    enviando = true;
    try {
      await registrarEvento(comando);
      aberto = false;
      avisar('sucesso', {
        determinar: 'Destinação determinada. A Central custodiante precisa executá-la.',
        executar: 'Destinação executada. O vestígio físico foi baixado e o registro digital permanece.',
        revogar: 'Determinação revogada.',
      }[dialogo.modo]);
      await carga.recarregar();
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }

  const tituloDoDialogo = { determinar: 'Determinar destinação', executar: 'Executar destinação', revogar: 'Revogar determinação' };
  const cargoDe = (determinante) => (determinante?.cargo ? ROTULO_CARGO[determinante.cargo] ?? determinante.cargo : '');
</script>

<PageHeader titulo="Destinação" />

{#if carga.status === 'carregando'}
  <Card semPadding><div class="p-3"><Skeleton linhas={5} /></div></Card>
{:else if carga.status === 'erro'}
  <Card semPadding><div class="p-3"><ErrorState mensagem={carga.erro} ontentar={carga.recarregar} /></div></Card>
{:else}
  {@const { pseudonimoDe } = carga.dados}
  <div class="space-y-4">
    {#if sujeitoAVinculo($sessao) && !podeDeterminar}
      <p class="text-sm text-muted">Determinar a destinação cabe ao magistrado ou, no inquérito e somente na devolução ao interessado, ao delegado. Você consulta as destinações dos procedimentos vinculados a você.</p>
    {/if}

    {#if podeDeterminar}
      <Card titulo="Determinar destinação" semPadding>
        {#if paraDeterminar.length === 0}
          <div class="p-3"><EmptyState icone="archive" titulo="Nenhum vestígio para destinar" descricao="Os vestígios dos procedimentos vinculados a você, sem destinação em andamento, aparecem aqui." /></div>
        {:else}
          <DataTable porPagina={6} alturaDaJanela={false} colunas={colunasParaDeterminar} linhas={paraDeterminar} rotuloTabela="Vestígios sem destinação" moldura={false}>
            {#snippet celula(v, coluna)}
              {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span>
              {:else if coluna.chave === 'processo'}{pseudonimoDe(v.processoId)}{#if v.procedimentoTipo} <span class="text-muted">({ROTULO_PROCEDIMENTO[v.procedimentoTipo]})</span>{/if}
              {:else if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
              {:else}{v[coluna.chave]}{/if}
            {/snippet}
            {#snippet acoes(v)}
              <Button tamanho="sm" icone="ban" onclick={() => abrir('determinar', v)}>Determinar destinação</Button>
            {/snippet}
          </DataTable>
        {/if}
      </Card>
    {/if}

    <Card titulo="Autorizadas aguardando execução" semPadding>
      {#if autorizadas.length === 0}
        <div class="p-3"><EmptyState icone="clipboard-check" titulo="Nenhuma destinação aguardando execução" descricao="Quando a autoridade determinar uma destinação, ela aparecerá aqui até a Central executá-la." /></div>
      {:else}
        <DataTable porPagina={6} alturaDaJanela={false} colunas={colunasAutorizadas} linhas={autorizadas} rotuloTabela="Destinações autorizadas" moldura={false}>
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span> <span class="text-muted">· {v.tipo}</span>
              <span class="block text-xs text-muted">{pseudonimoDe(v.processoId)}{#if v.procedimentoTipo} ({ROTULO_PROCEDIMENTO[v.procedimentoTipo]}){/if}</span>
            {:else if coluna.chave === 'destinacao'}
              {ROTULO_DESTINACAO[v.destinacao.tipo]} <StatusBadge estado={v.estado} />
              {#if v.destinacao.numeroDocumentoDecisao}<span class="block text-xs text-muted">Decisão {v.destinacao.numeroDocumentoDecisao}</span>{/if}
              {#if v.destinacao.observacao}<span class="block text-xs text-muted">{v.destinacao.observacao}</span>{/if}
              {#if v.simulado}<span class="mt-1 block"><SimuladoBadge /></span>{/if}
            {:else if coluna.chave === 'determinante'}
              {v.destinacao.determinante?.nome ?? '—'}
              <span class="block text-xs text-muted">{cargoDe(v.destinacao.determinante)}{#if v.destinacao.determinadaEm} · {formatarDataHora(v.destinacao.determinadaEm)}{/if}</span>
            {:else if coluna.chave === 'decisao'}
              <span class="block text-xs text-muted">{v.destinacao.anexo.nome} · {formatarTamanho(v.destinacao.anexo.tamanho)}</span>
              <HashDisplay hash={v.destinacao.anexo.sha256} />
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
          {#snippet acoes(v)}
            {#if v.estado !== ESTADOS.ARMAZENADO}
              <span class="text-xs text-muted">Aguardando o vestígio na Central</span>
            {:else if podeExecutar && v.responsavelId === $sessao.id && v.destinacao.determinante?.id !== $sessao.id}
              <Button tamanho="sm" icone="check" onclick={() => abrir('executar', v)}>Executar</Button>
            {/if}
            {#if podeRevogarDestinacao($sessao, v)}
              <Button tamanho="sm" variante="secundaria" onclick={() => abrir('revogar', v)}>Revogar</Button>
            {:else if podeUsuario($sessao, 'autorizarDestinacao')}
              <span class="text-xs text-muted">{decisaoDeRevogacao($sessao, v.destinacao.determinante).mensagem}</span>
            {/if}
          {/snippet}
        </DataTable>
      {/if}
    </Card>

    <Card titulo="Destinações concluídas" semPadding>
      {#if concluidas.length === 0}
        <div class="p-3"><EmptyState icone="ban" titulo="Nenhuma destinação concluída" /></div>
      {:else}
        <DataTable porPagina={6} alturaDaJanela={false} colunas={colunasConcluidas} linhas={concluidas} rotuloTabela="Destinações concluídas" moldura={false}>
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span> <span class="text-muted">· {v.tipo}</span>
            {:else if coluna.chave === 'destinacao'}{ROTULO_DESTINACAO[v.destinacao.tipo]} <StatusBadge estado={v.estado} />{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
            {:else if coluna.chave === 'determinante'}
              {#if v.destinacao.determinante}
                {v.destinacao.determinante.nome}<span class="block text-xs text-muted">{cargoDe(v.destinacao.determinante)}</span>
              {:else}<span class="text-muted">Registro anterior (duas etapas)</span>{/if}
            {:else if coluna.chave === 'executor'}
              {#if v.destinacao.executor}
                {v.destinacao.executor.nome}
                <span class="block text-xs text-muted">{ROTULO_PERFIL[v.destinacao.executor.perfil] ?? ''} · matrícula {v.destinacao.executor.matricula ?? '—'}</span>
              {:else}{v.destinacao.responsavel?.nome ?? '—'}{/if}
            {:else if coluna.chave === 'documento'}{v.destinacao.numeroDocumentoEncerramento ?? '—'}
            {:else if coluna.chave === 'local'}{v.destinacao.localDestinacao ?? '—'}
            {:else if coluna.chave === 'dataHora'}{v.destinacao.executadaEm ? formatarDataHora(v.destinacao.executadaEm) : '—'}
            {:else if coluna.chave === 'comprovantes'}
              <HashDisplay hash={v.destinacao.anexo.sha256} rotulo="Decisão" />
              {#if v.destinacao.recibo}<HashDisplay hash={v.destinacao.recibo.sha256} rotulo="Recibo" />{/if}
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
        </DataTable>
      {/if}
    </Card>
  </div>
{/if}

<Modal bind:aberto titulo={tituloDoDialogo[dialogo?.modo] ?? ''}>
  {#if dialogo}
    <form id="form-destinacao" onsubmit={confirmar} class="space-y-4" novalidate>
      <p class="text-sm text-muted">{dialogo.vestigio.rotuloRE} · {dialogo.vestigio.tipo}</p>
      {#if dialogo.modo === 'determinar'}
        <Select rotulo="Destinação" opcoes={opcoesDoTipo} bind:value={tipoDestinacao} obrigatorio />
        <Input rotulo="Número do documento da decisão (opcional)" bind:value={numeroDocumentoDecisao} maxlength={60} autocomplete="off" ajuda="Fica só no banco de dados." />
        <FileInput rotulo="Decisão" ajuda="O arquivo fica no servidor; só o hash dele vai ao ledger." onselecionar={escolherArquivo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if anexo}<HashDisplay hash={anexo.sha256} rotulo="SHA-256" />{/if}
        <Textarea
          rotulo={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO ? 'Observação' : 'Observação (opcional)'}
          bind:value={observacao}
          obrigatorio={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO}
          ajuda={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO ? 'Obrigatória em "outros": descreva a destinação. Fica só no banco de dados.' : 'Fica só no banco de dados; nunca vai ao ledger.'}
        />
      {:else if dialogo.modo === 'executar'}
        <p class="text-sm text-muted">
          Executar baixa o vestígio físico ({ROTULO_DESTINACAO[dialogo.vestigio.destinacao.tipo].toLowerCase()}). O registro digital e os anexos permanecem na cadeia.
        </p>
        <HashDisplay hash={dialogo.vestigio.destinacao.anexo.sha256} rotulo="Decisão" />
        <Input rotulo="Número do documento de encerramento" bind:value={numeroDocumentoEncerramento} maxlength={60} autocomplete="off" ajuda="Termo ou ofício que encerra a destinação. Fica só no banco de dados." obrigatorio />
        <Input rotulo="Local da destinação" bind:value={localDestinacao} maxlength={200} autocomplete="off" obrigatorio />
        <Input rotulo="Data e hora do encerramento" type="datetime-local" bind:value={dataHoraEncerramento} max={instanteLocalAgora()} ajuda="Horário local deste navegador; é registrado em UTC." obrigatorio />
        <Input rotulo="Responsável pelo encerramento" value={$sessao.nome} readonly ajuda="Quem está executando, pela sessão." />
        <Input rotulo="Matrícula" value={$sessao.matricula ?? '—'} readonly ajuda="Copiada do seu cadastro." />
        <FileInput rotulo="Recibo (opcional)" ajuda="O arquivo fica no servidor; só o hash dele entra no encerramento registrado no ledger." onselecionar={escolherArquivo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if anexo}<HashDisplay hash={anexo.sha256} rotulo="SHA-256" />{/if}
      {:else}
        <Textarea rotulo="Justificativa da revogação" bind:value={justificativa} ajuda="Obrigatória. O vestígio segue como está e a autoridade pode determinar de novo." obrigatorio />
      {/if}
      {#if erro}<p role="alert" class="text-sm font-medium text-danger">{erro}</p>{/if}
    </form>
  {/if}
  {#snippet rodape()}
    <Button variante="secundaria" desabilitado={enviando} onclick={() => (aberto = false)}>Cancelar</Button>
    <Button tipo="submit" form="form-destinacao" variante={dialogo?.modo === 'revogar' ? 'perigo' : 'primaria'} carregando={enviando} desabilitado={calculando}>
      {{ determinar: 'Determinar destinação', executar: 'Confirmar execução', revogar: 'Confirmar revogação' }[dialogo?.modo] ?? 'Confirmar'}
    </Button>
  {/snippet}
</Modal>
