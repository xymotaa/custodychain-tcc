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
  import ProcedimentoNaCelula from '../lib/ui/ProcedimentoNaCelula.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import { get } from 'svelte/store';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { registrarEvento, pesquisarVestigios } from '../lib/data/index.js';
  import { ESTADOS } from '../lib/domain/estados.js';
  import { TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO } from '../lib/domain/vestigio.js';
  import { sha256DeArquivo } from '../lib/crypto/hash.js';
  import {
    podeUsuario, podeRevogarDestinacao, decisaoDeRevogacao, decisaoDeDestinacao, ROTULO_PERFIL, ROTULO_CARGO,
  } from '../lib/policy.js';
  import { ROTULO_DESTINACAO, formatarTamanho, formatarDataHora, instanteLocalAgora, paraIsoUtc, procedimentoDoVestigio } from '../lib/format.js';
  import { sessao } from '../lib/stores/session.js';

  const JUSTIFICATIVA_MINIMA = 10;
  // Três listas paginadas no servidor, uma por ato; cada bloco é uma consulta própria (o servidor filtra pela destinação e pelo estado).
  const POR_PAGINA = 6;
  const ESTADOS_DESTINAVEIS = Object.values(ESTADOS).filter((estado) => estado !== ESTADOS.DESCARTADO).join(',');

  const podeDeterminar = podeUsuario(get(sessao), 'autorizarDestinacao');
  const podeExecutar = podeUsuario(get(sessao), 'executarDestinacao');
  const consultaParaDeterminar = podeDeterminar
    ? criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', limite: POR_PAGINA, filtros: { destinacao: 'NENHUMA', estado: ESTADOS_DESTINAVEIS } })
    : null;
  const consultaAutorizadas = criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', limite: POR_PAGINA, filtros: { destinacao: 'DETERMINADA' } });
  const consultaConcluidas = criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', limite: POR_PAGINA, filtros: { estado: ESTADOS.DESCARTADO } });
  const recarregarListas = () => Promise.all([consultaParaDeterminar, consultaAutorizadas, consultaConcluidas].filter(Boolean).map((consulta) => consulta.recarregar()));
  const primeiraCarga = (consulta) => consulta.status === 'carregando' && consulta.resposta === null;

  /** Tipos que o usuário pode determinar neste vestígio (cargo e tipo do procedimento). */
  const tiposPermitidos = (vestigio) => TIPOS_DE_DESTINACAO.filter((tipo) => decisaoDeDestinacao($sessao, vestigio.procedimentoTipo, tipo).permitido);

  const colunasParaDeterminar = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Tipo' },
    { chave: 'processo', rotulo: 'Procedimento' },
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
      await recarregarListas();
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

<div class="space-y-4">

  {#if consultaParaDeterminar}
    <Card titulo="Determinar destinação" contagem={consultaParaDeterminar.totalCarregado} semPadding>
      {#if primeiraCarga(consultaParaDeterminar)}
        <div class="p-4"><Skeleton linhas={5} /></div>
      {:else if consultaParaDeterminar.status === 'erro'}
        <div class="p-4"><ErrorState mensagem={consultaParaDeterminar.erro} ontentar={consultaParaDeterminar.recarregar} /></div>
      {:else if consultaParaDeterminar.itens.length === 0}
        <div class="p-4"><EmptyState icone="archive" titulo="Nenhum vestígio para destinar" descricao="Os vestígios dos procedimentos vinculados a você, sem destinação em andamento, aparecem aqui." /></div>
      {:else}
        <DataTable
          colunas={colunasParaDeterminar} linhas={consultaParaDeterminar.itens} total={consultaParaDeterminar.total} pagina={consultaParaDeterminar.pagina}
          porPagina={POR_PAGINA} aoMudarPagina={consultaParaDeterminar.irParaPagina} alturaDaJanela={false} rotuloTabela="Vestígios sem destinação" moldura={false}
        >
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
            {:else if coluna.chave === 'processo'}<ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} />
            {:else if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
          {#snippet acoes(v)}
            {#if tiposPermitidos(v).length > 0}
              <Button tamanho="sm" icone="ban" onclick={() => abrir('determinar', v)}>Determinar destinação</Button>
            {:else}
              <span class="text-xs text-muted">Fora da sua competência neste procedimento</span>
            {/if}
          {/snippet}
        </DataTable>
      {/if}
    </Card>
  {/if}

  <Card titulo="Autorizadas aguardando execução" contagem={consultaAutorizadas.totalCarregado} semPadding>
    {#if primeiraCarga(consultaAutorizadas)}
      <div class="p-4"><Skeleton linhas={5} /></div>
    {:else if consultaAutorizadas.status === 'erro'}
      <div class="p-4"><ErrorState mensagem={consultaAutorizadas.erro} ontentar={consultaAutorizadas.recarregar} /></div>
    {:else if consultaAutorizadas.itens.length === 0}
      <div class="p-4"><EmptyState icone="clipboard-check" titulo="Nenhuma destinação aguardando execução" descricao="Quando a autoridade determinar uma destinação, ela aparecerá aqui até a Central executá-la." /></div>
    {:else}
      <DataTable
        colunas={colunasAutorizadas} linhas={consultaAutorizadas.itens} total={consultaAutorizadas.total} pagina={consultaAutorizadas.pagina}
        porPagina={POR_PAGINA} aoMudarPagina={consultaAutorizadas.irParaPagina} alturaDaJanela={false} rotuloTabela="Destinações autorizadas" moldura={false}
      >
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} /> <span class="text-muted">· {v.tipo}</span>
            <span class="block text-xs"><ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} /></span>
          {:else if coluna.chave === 'destinacao'}
            {ROTULO_DESTINACAO[v.destinacao.tipo]} <StatusBadge estado={v.estado} />
            {#if v.destinacao.numeroDocumentoDecisao}<span class="block text-xs text-muted">Decisão {v.destinacao.numeroDocumentoDecisao}</span>{/if}
            {#if v.destinacao.observacao}<span class="block text-xs text-muted">{v.destinacao.observacao}</span>{/if}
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

  <Card titulo="Destinações concluídas" contagem={consultaConcluidas.totalCarregado} semPadding>
    {#if primeiraCarga(consultaConcluidas)}
      <div class="p-4"><Skeleton linhas={5} /></div>
    {:else if consultaConcluidas.status === 'erro'}
      <div class="p-4"><ErrorState mensagem={consultaConcluidas.erro} ontentar={consultaConcluidas.recarregar} /></div>
    {:else if consultaConcluidas.itens.length === 0}
      <div class="p-4"><EmptyState icone="ban" titulo="Nenhuma destinação concluída" /></div>
    {:else}
      <DataTable
        colunas={colunasConcluidas} linhas={consultaConcluidas.itens} total={consultaConcluidas.total} pagina={consultaConcluidas.pagina}
        porPagina={POR_PAGINA} aoMudarPagina={consultaConcluidas.irParaPagina} alturaDaJanela={false} rotuloTabela="Destinações concluídas" moldura={false}
      >
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} /> <span class="text-muted">· {v.tipo}</span>
            <span class="block text-xs"><ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} /></span>
          {:else if coluna.chave === 'destinacao'}{ROTULO_DESTINACAO[v.destinacao.tipo]} <StatusBadge estado={v.estado} />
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

<Modal bind:aberto titulo={tituloDoDialogo[dialogo?.modo] ?? ''}>
  {#if dialogo}
    <form id="form-destinacao" onsubmit={confirmar} class="space-y-4" novalidate>
      <p class="text-sm text-muted">{dialogo.vestigio.rotuloRE} · {dialogo.vestigio.tipo}</p>
      {#if dialogo.modo === 'determinar'}
        <Select rotulo="Destinação" opcoes={opcoesDoTipo} bind:value={tipoDestinacao} obrigatorio />
        <Input rotulo="Número do documento da decisão (opcional)" bind:value={numeroDocumentoDecisao} maxlength={60} autocomplete="off" />
        <FileInput rotulo="Decisão" onselecionar={escolherArquivo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if anexo}<HashDisplay hash={anexo.sha256} rotulo="SHA-256" />{/if}
        <Textarea
          rotulo={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO ? 'Observação' : 'Observação (opcional)'}
          bind:value={observacao}
          obrigatorio={tipoDestinacao === TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO}
        />
      {:else if dialogo.modo === 'executar'}
        <HashDisplay hash={dialogo.vestigio.destinacao.anexo.sha256} rotulo="Decisão" />
        <Input rotulo="Número do documento de encerramento" bind:value={numeroDocumentoEncerramento} maxlength={60} autocomplete="off" obrigatorio />
        <Input rotulo="Local da destinação" bind:value={localDestinacao} maxlength={200} autocomplete="off" obrigatorio />
        <Input rotulo="Data e hora do encerramento" type="datetime-local" bind:value={dataHoraEncerramento} max={instanteLocalAgora()} obrigatorio />
        <Input rotulo="Responsável pelo encerramento" value={$sessao.nome} readonly />
        <Input rotulo="Matrícula" value={$sessao.matricula ?? '—'} readonly />
        <FileInput rotulo="Recibo (opcional)" onselecionar={escolherArquivo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if anexo}<HashDisplay hash={anexo.sha256} rotulo="SHA-256" />{/if}
      {:else}
        <Textarea rotulo="Justificativa da revogação" bind:value={justificativa} obrigatorio />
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
