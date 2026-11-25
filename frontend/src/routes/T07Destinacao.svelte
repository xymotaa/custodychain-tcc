<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-07 Destinação final (D3, duas etapas; tipos da Res. 478 do CNJ). A Central SOLICITA anexando a decisão judicial e os
     dados do encerramento; o magistrado (ou, no inquérito e só na devolução ao interessado, o delegado), sempre outra pessoa
     (RN16), APROVA ou RECUSA. MP e Defesa só consultam. A destinação refere-se ao vestígio FÍSICO: o registro digital e os
     anexos permanecem (RN11). -->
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
  import { podeUsuario, podeDecidirDestinacao, sujeitoAVinculo, ROTULO_PROCEDIMENTO, ROTULO_PERFIL } from '../lib/policy.js';
  import { ROTULO_DESTINACAO, formatarTamanho, formatarDataHora } from '../lib/format.js';
  import { sessao } from '../lib/stores/session.js';

  const JUSTIFICATIVA_MINIMA = 10;
  const carga = criarCarga(carregarVestigiosComContexto);
  const opcoesTipo = TIPOS_DE_DESTINACAO.map((valor) => ({ valor, rotulo: ROTULO_DESTINACAO[valor] }));

  const podeSolicitar = $derived(podeUsuario($sessao, 'solicitarDestinacao'));
  const vestigios = $derived(carga.dados?.vestigios ?? []);
  const paraSolicitar = $derived(vestigios.filter((v) => v.estado === ESTADOS.ARMAZENADO && v.responsavelId === $sessao.id && !v.destinacao));
  const aguardando = $derived(vestigios.filter((v) => v.estado === ESTADOS.ARMAZENADO && v.destinacao?.situacao === 'SOLICITADA'));
  const concluidas = $derived(vestigios.filter((v) => v.estado === ESTADOS.DESCARTADO && v.destinacao));

  const colunasParaSolicitar = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Tipo' },
    { chave: 'processo', rotulo: 'Processo' },
    { chave: 'estado', rotulo: 'Estado' },
  ];
  const colunasDaDecisao = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'destinacao', rotulo: 'Destinação' },
    { chave: 'solicitante', rotulo: 'Solicitada por' },
    { chave: 'decisao', rotulo: 'Decisão judicial' },
  ];
  // Concluídas: o documento e o local de encerramento, o responsável (quem solicitou) e a data e hora da aprovação.
  const colunasConcluidas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'destinacao', rotulo: 'Destinação' },
    { chave: 'documento', rotulo: 'Documento de encerramento' },
    { chave: 'local', rotulo: 'Local' },
    { chave: 'responsavel', rotulo: 'Responsável' },
    { chave: 'dataHora', rotulo: 'Data e hora' },
    { chave: 'decisao', rotulo: 'Decisão judicial' },
  ];

  let dialogo = $state(null); // { modo: 'solicitar' | 'aprovar' | 'recusar', vestigio }
  let aberto = $state(false);
  let tipoDestinacao = $state('');
  let numeroDocumentoEncerramento = $state('');
  let localDestinacao = $state('');
  let arquivo = $state(null);
  let anexo = $state(null); // { nome, tamanho, sha256 }
  let calculando = $state(false);
  let observacao = $state('');
  let justificativa = $state('');
  let erro = $state('');
  let enviando = $state(false);

  function abrir(modo, vestigio) {
    dialogo = { modo, vestigio };
    tipoDestinacao = numeroDocumentoEncerramento = localDestinacao = observacao = justificativa = erro = '';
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
    if (modo === 'solicitar') {
      if (!tipoDestinacao) return { erro: 'Escolha o tipo de destinação.' };
      if (!anexo) return { erro: 'Anexe a decisão judicial.' };
      if (!numeroDocumentoEncerramento.trim()) return { erro: 'Informe o número do documento de encerramento.' };
      if (!localDestinacao.trim()) return { erro: 'Informe o local da destinação.' };
      if (tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO && !observacao.trim()) return { erro: 'Descreva a destinação em "outros" na observação.' };
      return {
        comando: {
          vestigioId: vestigio.id, tipo: 'solicitarDestinacao', tipoDestinacao, anexo, arquivoAnexo: arquivo,
          numeroDocumentoEncerramento, localDestinacao, ...(observacao.trim() && { observacao }),
        },
      };
    }
    if (modo === 'recusar') {
      if (justificativa.trim().length < JUSTIFICATIVA_MINIMA) return { erro: `Informe uma justificativa com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.` };
      return { comando: { vestigioId: vestigio.id, tipo: 'recusarDestinacao', justificativa } };
    }
    return { comando: { vestigioId: vestigio.id, tipo: 'aprovarDestinacao' } };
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
      avisar('sucesso', { solicitar: 'Solicitação enviada. O magistrado ou o delegado autorizado precisa respondê-la.', aprovar: 'Destinação aprovada. O vestígio físico foi baixado e o registro digital permanece.', recusar: 'Solicitação recusada.' }[dialogo.modo]);
      await carga.recarregar();
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }

  const tituloDoDialogo = { solicitar: 'Solicitar destinação', aprovar: 'Aprovar destinação', recusar: 'Recusar destinação' };
</script>

<PageHeader titulo="Destinação" />

{#if carga.status === 'carregando'}
  <Card semPadding><div class="p-3"><Skeleton linhas={5} /></div></Card>
{:else if carga.status === 'erro'}
  <Card semPadding><div class="p-3"><ErrorState mensagem={carga.erro} ontentar={carga.recarregar} /></div></Card>
{:else}
  {@const { nomeDe, pseudonimoDe } = carga.dados}
  <div class="space-y-4">
    {#if podeSolicitar}
      <Card titulo="Armazenados sob a sua custódia" semPadding>
        {#if paraSolicitar.length === 0}
          <div class="p-3"><EmptyState icone="archive" titulo="Nenhum vestígio armazenado para destinar" descricao="Os vestígios armazenados sob a sua custódia, sem solicitação em aberto, aparecem aqui." /></div>
        {:else}
          <DataTable colunas={colunasParaSolicitar} linhas={paraSolicitar} rotuloTabela="Vestígios armazenados" moldura={false}>
            {#snippet celula(v, coluna)}
              {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span>
              {:else if coluna.chave === 'processo'}{pseudonimoDe(v.processoId)}{#if v.procedimentoTipo} <span class="text-muted">({ROTULO_PROCEDIMENTO[v.procedimentoTipo]})</span>{/if}
              {:else if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
              {:else}{v[coluna.chave]}{/if}
            {/snippet}
            {#snippet acoes(v)}
              <Button tamanho="sm" icone="ban" onclick={() => abrir('solicitar', v)}>Solicitar destinação</Button>
            {/snippet}
          </DataTable>
        {/if}
      </Card>
    {/if}

    {#if sujeitoAVinculo($sessao) && !aguardando.some((v) => podeDecidirDestinacao($sessao, v))}
      <p class="text-sm text-muted">Aprovar ou recusar cabe ao magistrado ou, no inquérito e somente na devolução ao interessado, ao delegado. Você consulta as destinações dos procedimentos vinculados a você.</p>
    {/if}
    <Card titulo="Solicitações aguardando resposta" semPadding>
      {#if aguardando.length === 0}
        <div class="p-3"><EmptyState icone="clipboard-check" titulo="Nenhuma solicitação aguardando resposta" descricao="Quando a Central solicitar uma destinação, ela aparecerá aqui." /></div>
      {:else}
        <DataTable colunas={colunasDaDecisao} linhas={aguardando} rotuloTabela="Solicitações de destinação" moldura={false}>
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span> <span class="text-muted">· {v.tipo}</span>
              <span class="block text-xs text-muted">{pseudonimoDe(v.processoId)}{#if v.procedimentoTipo} ({ROTULO_PROCEDIMENTO[v.procedimentoTipo]}){/if}</span>
            {:else if coluna.chave === 'destinacao'}
              {ROTULO_DESTINACAO[v.destinacao.tipo]}
              {#if v.destinacao.numeroDocumentoEncerramento}<span class="block text-xs text-muted">{v.destinacao.numeroDocumentoEncerramento} · {v.destinacao.localDestinacao}</span>{/if}
              {#if v.destinacao.observacao}<span class="block text-xs text-muted">{v.destinacao.observacao}</span>{/if}
              {#if v.simulado}<span class="mt-1 block"><SimuladoBadge /></span>{/if}
            {:else if coluna.chave === 'solicitante'}{nomeDe(v.destinacao.solicitanteId)}
            {:else if coluna.chave === 'decisao'}
              <span class="block text-xs text-muted">{v.destinacao.anexo.nome} · {formatarTamanho(v.destinacao.anexo.tamanho)}</span>
              <HashDisplay hash={v.destinacao.anexo.sha256} />
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
          {#snippet acoes(v)}
            {#if podeDecidirDestinacao($sessao, v) && v.destinacao.solicitanteId !== $sessao.id}
              <Button tamanho="sm" icone="check" onclick={() => abrir('aprovar', v)}>Aprovar</Button>
              <Button tamanho="sm" variante="secundaria" onclick={() => abrir('recusar', v)}>Recusar</Button>
            {/if}
          {/snippet}
        </DataTable>
      {/if}
    </Card>

    <Card titulo="Destinações concluídas" semPadding>
      {#if concluidas.length === 0}
        <div class="p-3"><EmptyState icone="ban" titulo="Nenhuma destinação concluída" /></div>
      {:else}
        <DataTable colunas={colunasConcluidas} linhas={concluidas} rotuloTabela="Destinações concluídas" moldura={false}>
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span> <span class="text-muted">· {v.tipo}</span>
            {:else if coluna.chave === 'destinacao'}{ROTULO_DESTINACAO[v.destinacao.tipo]} <StatusBadge estado={v.estado} />{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
            {:else if coluna.chave === 'documento'}{v.destinacao.numeroDocumentoEncerramento ?? '—'}
            {:else if coluna.chave === 'local'}{v.destinacao.localDestinacao ?? '—'}
            {:else if coluna.chave === 'responsavel'}
              {v.destinacao.responsavel?.nome ?? nomeDe(v.destinacao.solicitanteId)}
              <span class="block text-xs text-muted">{ROTULO_PERFIL[v.destinacao.responsavel?.perfil] ?? ''}{#if v.destinacao.responsavel?.matricula} · matrícula {v.destinacao.responsavel.matricula}{/if}</span>
            {:else if coluna.chave === 'dataHora'}{v.destinacao.executadaEm ? formatarDataHora(v.destinacao.executadaEm) : '—'}
            {:else if coluna.chave === 'decisao'}<HashDisplay hash={v.destinacao.anexo.sha256} />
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
      {#if dialogo.modo === 'solicitar'}
        <Select rotulo="Destinação" opcoes={opcoesTipo} bind:value={tipoDestinacao} obrigatorio />
        <Input rotulo="Número do documento de encerramento" bind:value={numeroDocumentoEncerramento} maxlength={60} autocomplete="off" ajuda="Termo ou ofício que encerra a destinação. Fica só no banco de dados." obrigatorio />
        <Input rotulo="Local da destinação" bind:value={localDestinacao} maxlength={200} autocomplete="off" obrigatorio />
        <FileInput rotulo="Decisão judicial" ajuda="O arquivo fica no servidor; só o hash dele vai ao ledger." onselecionar={escolherArquivo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if anexo}<HashDisplay hash={anexo.sha256} rotulo="SHA-256" />{/if}
        <Textarea
          rotulo={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO ? 'Observação' : 'Observação (opcional)'}
          bind:value={observacao}
          obrigatorio={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO}
          ajuda={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO ? 'Obrigatória em "outros": descreva a destinação. Fica só no banco de dados.' : 'Fica só no banco de dados; nunca vai ao ledger.'}
        />
      {:else if dialogo.modo === 'aprovar'}
        <p class="text-sm text-muted">
          Aprovar baixa o vestígio físico ({ROTULO_DESTINACAO[dialogo.vestigio.destinacao.tipo].toLowerCase()}). O registro digital e os anexos permanecem na cadeia.
        </p>
        <HashDisplay hash={dialogo.vestigio.destinacao.anexo.sha256} rotulo="Decisão judicial" />
      {:else}
        <Textarea rotulo="Justificativa da recusa" bind:value={justificativa} ajuda="Obrigatória. O vestígio continua armazenado e a Central pode solicitar de novo." obrigatorio />
      {/if}
      {#if erro}<p role="alert" class="text-sm font-medium text-danger">{erro}</p>{/if}
    </form>
  {/if}
  {#snippet rodape()}
    <Button variante="secundaria" desabilitado={enviando} onclick={() => (aberto = false)}>Cancelar</Button>
    <Button tipo="submit" form="form-destinacao" variante={dialogo?.modo === 'recusar' ? 'perigo' : 'primaria'} carregando={enviando} desabilitado={calculando}>
      {{ solicitar: 'Enviar solicitação', aprovar: 'Confirmar aprovação', recusar: 'Confirmar recusa' }[dialogo?.modo] ?? 'Confirmar'}
    </Button>
  {/snippet}
</Modal>
