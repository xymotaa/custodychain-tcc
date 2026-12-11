<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-08 Relatórios: relatório por processo e comprovante por vestígio. O PDF é a impressão do navegador (folha de estilo
     de impressão em app.css); não há dependência nova. O procedimento se identifica por "número · tipo", com o nome da operação em
     texto secundário (R-02); do laudo só saem a versão e o hash. A lista de comprovantes é paginada no servidor. -->
<script>
  import { untrack } from 'svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import SeletorDeProcedimento from '../lib/ui/SeletorDeProcedimento.svelte';
  import ProcedimentoNaCelula from '../lib/ui/ProcedimentoNaCelula.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import ListaVaziaComVinculo from '../lib/ui/ListaVaziaComVinculo.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import AtributosDoVestigio from '../lib/ui/AtributosDoVestigio.svelte';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { navegar } from '../lib/router.js';
  import { relatorioDoProcesso, comprovanteDoVestigio, pesquisarVestigios, suportaDownloadDeLaudo } from '../lib/data/index.js';
  import { baixarLaudo } from '../lib/ui/baixarLaudo.js';
  import { rotuloEvento, formatarUtc, formatarTamanho, linhasDoTransporte, RESULTADO_DA_VERIFICACAO, procedimentoDoVestigio } from '../lib/format.js';

  let { params = {} } = $props();

  // Comprovantes: página do servidor, filtrada pelo procedimento escolhido (se houver).
  // A rota é recriada a cada caminho: no comprovante a lista não existe (nem consulta o servidor à toa).
  const comprovantes = untrack(() => params.id) ? null : criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios' });
  const primeiraCarga = $derived(comprovantes?.status === 'carregando' && comprovantes.resposta === null);

  const colunasComprovantes = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)', ordenavel: true, ordenarPor: 'rotulo' },
    { chave: 'tipo', rotulo: 'Tipo', ordenavel: true },
    { chave: 'procedimento', rotulo: 'Processo/Procedimento', ordenavel: true },
    { chave: 'estado', rotulo: 'Estado' },
    { chave: 'comprovante', rotulo: 'Comprovante', largura: '14rem' },
  ];

  // ---- relatório do processo
  let processoId = $state('');
  let relatorio = $state(null);
  let gerando = $state(false);
  let erroProcesso = $state('');

  // Trocar o processo descarta o relatório do processo anterior, para não mostrar um relatório que não é o escolhido.
  $effect(() => {
    processoId;
    relatorio = null;
  });

  async function gerarRelatorio(evento) {
    evento.preventDefault();
    if (!processoId) {
      erroProcesso = 'Selecione o processo/procedimento.';
      return;
    }
    erroProcesso = '';
    gerando = true;
    const escolhido = processoId;
    try {
      const gerado = await relatorioDoProcesso(escolhido);
      // Se o procedimento mudou durante a geração, o relatório pronto já não é o escolhido.
      if (escolhido === processoId) relatorio = gerado;
    } catch (e) {
      avisar('erro', e.message);
    } finally {
      gerando = false;
    }
  }

  // ---- comprovante do vestígio (rota /relatorios/vestigio/:id)
  let comprovante = $state(null);
  let statusComprovante = $state('carregando');
  let erroComprovante = $state('');
  async function carregarComprovante(id) {
    statusComprovante = 'carregando';
    try {
      comprovante = await comprovanteDoVestigio(id);
      statusComprovante = 'pronto';
    } catch (e) {
      erroComprovante = e.message;
      statusComprovante = 'erro';
    }
  }
  $effect(() => {
    if (params.id) carregarComprovante(params.id);
  });

  const imprimir = () => globalThis.print();

  const filtrarComprovantes = (escolhido) => comprovantes.aplicarFiltros(escolhido ? { processoId: escolhido } : {});
</script>

{#snippet resultado(codigo)}
  {@const visual = RESULTADO_DA_VERIFICACAO[codigo]}
  <span class={['inline-flex items-center gap-1 font-semibold', visual.classe]}><Icon nome={visual.icone} tamanho={16} />{visual.rotulo}</span>
{/snippet}

{#if params.id}
  <div class="nao-imprimir"><PageHeader titulo="Comprovante do vestígio">
    {#snippet acoes()}
      <a href="#/relatorios" class="inline-flex h-8 items-center rounded border border-border bg-surface px-3 text-sm text-text no-underline hover:bg-surface-2 hover:no-underline">Voltar</a>
      <Button icone="file" onclick={imprimir} desabilitado={statusComprovante !== 'pronto'}>Imprimir ou salvar em PDF</Button>
    {/snippet}
  </PageHeader></div>

  {#if statusComprovante === 'carregando'}
    <Card><Skeleton linhas={6} /></Card>
  {:else if statusComprovante === 'erro'}
    <Card><ErrorState mensagem={erroComprovante} ontentar={() => carregarComprovante(params.id)} /></Card>
  {:else}
    {@const { vestigio, verificacao, eventos, laudoVigente } = comprovante}
    <article class="documento space-y-4" aria-label={`Comprovante de custódia de ${vestigio.rotuloRE}`}>
      <header class="border-b border-border pb-2">
        <h2 class="text-base">Comprovante de custódia · {vestigio.rotuloRE}</h2>
        <p class="text-xs text-muted">Gerado em {formatarUtc(comprovante.geradoEm)} {#if comprovante.simulado}<SimuladoBadge />{/if}</p>
      </header>

      <Card titulo="Identificação">
        <dl class="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt class="text-xs text-muted">Rótulo de evidência (RE)</dt><dd class="font-mono">{vestigio.rotuloRE}</dd></div>
          <div><dt class="text-xs text-muted">Rótulo de conjunto (RC)</dt><dd class="font-mono">{vestigio.rotuloRC}</dd></div>
          <div><dt class="text-xs text-muted">Processo/Procedimento</dt><dd>{vestigio.processo}{#if vestigio.procedimentoNome}<span class="block text-xs text-muted">{vestigio.procedimentoNome}</span>{/if}</dd></div>
          <div><dt class="text-xs text-muted">Tipo</dt><dd>{vestigio.tipo}</dd></div>
          <div><dt class="text-xs text-muted">Estado atual</dt><dd><StatusBadge estado={vestigio.estado} /></dd></div>
          {#if vestigio.dataHoraColeta}<div><dt class="text-xs text-muted">Coleta</dt><dd>{formatarUtc(vestigio.dataHoraColeta)}</dd></div>{/if}
        </dl>
        <div class="mt-3"><AtributosDoVestigio tipo={vestigio.tipo} atributos={vestigio.atributos} titulo="Características do tipo" /></div>
      </Card>

      <Card titulo="Verificação de integridade">
        <p class="text-sm">{@render resultado(verificacao.resultado)}</p>
        <dl class="mt-3 space-y-2 text-sm">
          <div><dt class="text-xs text-muted">Hash registrado no ledger</dt><dd>{#if verificacao.hashRegistrado}<HashDisplay hash={verificacao.hashRegistrado} completo />{:else}<span class="text-muted">Ainda não registrado.</span>{/if}</dd></div>
          <div><dt class="text-xs text-muted">Hash recalculado agora</dt><dd><HashDisplay hash={verificacao.hashRecalculado} completo /></dd></div>
          {#if vestigio.anexoSha256}<div><dt class="text-xs text-muted">Hash do anexo</dt><dd><HashDisplay hash={vestigio.anexoSha256} completo /></dd></div>{/if}
          {#if verificacao.ancoradoEm}<div><dt class="text-xs text-muted">Ancorado em</dt><dd>{formatarUtc(verificacao.ancoradoEm)}</dd></div>{/if}
          {#if verificacao.divergencias.length > 0}<div><dt class="text-xs text-muted">Divergências</dt><dd class="font-mono text-xs text-danger">{verificacao.divergencias.join(', ')}</dd></div>{/if}
        </dl>
      </Card>

      <Card titulo="Laudo vigente">
        {#if laudoVigente}
          <p class="text-sm">Versão {laudoVigente.versao} · emitido em {formatarUtc(laudoVigente.emitidoEm)}</p>
          {#if laudoVigente.arquivo}<p class="mt-1 break-all text-xs text-muted">{laudoVigente.arquivo.nome} · {formatarTamanho(laudoVigente.arquivo.tamanho)}</p>{/if}
          <div class="mt-1"><HashDisplay hash={laudoVigente.hashLaudo} completo /></div>
          {#if laudoVigente.arquivo && suportaDownloadDeLaudo}
            <div class="nao-imprimir mt-2"><Button icone="file" onclick={() => baixarLaudo(vestigio.id, laudoVigente.versao)}>Baixar laudo</Button></div>
          {/if}
        {:else}
          <p class="text-sm text-muted">Nenhum laudo emitido.</p>
        {/if}
      </Card>

      <Card titulo="Eventos da cadeia de custódia" semPadding>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <caption class="sr-only">Eventos com carimbo de tempo, hash, transação e bloco</caption>
            <thead class="border-b border-border text-muted">
              <tr>{#each ['#', 'Carimbo (UTC)', 'Evento', 'Responsável', 'Estado', 'Hash', 'Transação', 'Bloco'] as titulo (titulo)}<th scope="col" class="px-2 py-1.5 font-semibold">{titulo}</th>{/each}</tr>
            </thead>
            <tbody class="divide-y divide-border align-top">
              {#each eventos as evento (evento.seq)}
                <tr>
                  <td class="px-2 py-1.5">{evento.seq}</td>
                  <td class="whitespace-nowrap px-2 py-1.5">{formatarUtc(evento.em)}</td>
                  <td class="px-2 py-1.5">{rotuloEvento(evento.tipo)}{#if !evento.confirmado}<span class="block text-warning">Aguardando o ledger</span>{/if}</td>
                  <td class="px-2 py-1.5">{evento.autorNome}</td>
                  <td class="px-2 py-1.5">{evento.para}</td>
                  <td class="break-all px-2 py-1.5 font-mono">{evento.hash}</td>
                  <td class="break-all px-2 py-1.5 font-mono">{evento.txId ?? '—'}</td>
                  <td class="px-2 py-1.5 tabular-nums">{evento.bloco ?? '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </Card>

      {#if eventos.some((evento) => evento.transporte)}
        <Card titulo="Dados de transporte (etapa 6)">
          <ul class="space-y-2 text-sm">
            {#each eventos.filter((evento) => evento.transporte) as evento (evento.seq)}
              <li>
                <span class="font-semibold">#{evento.seq} {rotuloEvento(evento.tipo)}</span>
                <span class="text-muted"> · {linhasDoTransporte(evento.transporte).map(([rotulo, valor]) => `${rotulo}: ${valor}`).join(' · ')}</span>
              </li>
            {/each}
          </ul>
        </Card>
      {/if}
    </article>
  {/if}
{:else}
  <div class="nao-imprimir"><PageHeader titulo="Relatórios" /></div>

  <div class="space-y-4">
    <Card titulo="Relatório por processo/procedimento" classe="nao-imprimir">
      <form onsubmit={gerarRelatorio} class="flex flex-wrap items-start gap-3" novalidate>
        <div class="min-w-64 flex-1">
          <SeletorDeProcedimento bind:value={processoId} erro={erroProcesso} obrigatorio onchange={(evento) => filtrarComprovantes(evento.currentTarget.value)} />
        </div>
        <div class="mt-6"><Button tipo="submit" carregando={gerando} icone="clipboard-check">Gerar relatório</Button></div>
      </form>
    </Card>

    {#if relatorio}
      {@const { processo, itens, resumo } = relatorio}
      <article class="documento space-y-4" aria-label={`Relatório do processo/procedimento ${processo.rotulo}`}>
        <header class="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2">
          <div>
            <h2 class="text-base">Relatório de custódia · {processo.rotulo}</h2>
            {#if processo.nomeOperacao}<p class="text-sm text-muted">{processo.nomeOperacao}</p>{/if}
            <p class="text-xs text-muted">Gerado em {formatarUtc(relatorio.geradoEm)} {#if relatorio.simulado}<SimuladoBadge />{/if}</p>
          </div>
          <Button variante="secundaria" icone="file" onclick={imprimir} classe="nao-imprimir">Imprimir ou salvar em PDF</Button>
        </header>

        <Card titulo="Resumo">
          <dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt class="text-xs text-muted">Vestígios</dt><dd class="text-lg font-semibold tabular-nums">{resumo.total}</dd></div>
            <div><dt class="text-xs text-muted">Íntegros</dt><dd class="text-lg font-semibold tabular-nums text-success">{resumo.integros}</dd></div>
            <div><dt class="text-xs text-muted">Divergentes</dt><dd class={['text-lg font-semibold tabular-nums', resumo.divergentes > 0 && 'text-danger']}>{resumo.divergentes}</dd></div>
            <div><dt class="text-xs text-muted">Pendentes ou com falha</dt><dd class="text-lg font-semibold tabular-nums">{resumo.pendentes}</dd></div>
          </dl>
          <ul class="mt-3 flex flex-wrap gap-2" aria-label="Vestígios por estado">
            {#each Object.entries(resumo.porEstado) as [estado, quantidade] (estado)}
              <li class="inline-flex items-center gap-1.5"><StatusBadge {estado} /><span class="text-sm font-semibold tabular-nums">{quantidade}</span></li>
            {/each}
          </ul>
        </Card>

        <Card titulo="Vestígios do processo/procedimento" semPadding>
          {#if itens.length === 0}
            <div class="p-3"><EmptyState icone="package" titulo="Nenhum vestígio neste processo/procedimento" descricao="Cadastre um vestígio para que ele conste do relatório." /></div>
          {:else}
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <caption class="sr-only">Vestígios do processo/procedimento com estado, verificação e laudo vigente</caption>
                <thead class="border-b border-border text-muted">
                  <tr>{#each ['RE', 'Tipo', 'Estado', 'Verificação', 'Eventos', 'Laudo vigente', 'Hash do vestígio'] as titulo (titulo)}<th scope="col" class="px-2 py-1.5 font-semibold">{titulo}</th>{/each}</tr>
                </thead>
                <tbody class="divide-y divide-border align-top">
                  {#each itens as item (item.id)}
                    <tr>
                      <td class="px-2 py-1.5"><RotuloDoVestigio id={item.id} rotulo={item.rotuloRE} /></td>
                      <td class="px-2 py-1.5">{item.tipo}</td>
                      <td class="px-2 py-1.5"><StatusBadge estado={item.estado} /></td>
                      <td class="px-2 py-1.5">{@render resultado(item.resultado)}</td>
                      <td class="px-2 py-1.5 tabular-nums">{item.totalDeEventos}</td>
                      <td class="px-2 py-1.5">{#if item.laudoVigente}v{item.laudoVigente.versao} <span class="block break-all font-mono">{item.laudoVigente.hashLaudo}</span>{:else}—{/if}</td>
                      <td class="break-all px-2 py-1.5 font-mono">{item.hashVestigio}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </Card>
      </article>
    {/if}

    <Card titulo="Comprovante por vestígio" semPadding classe="nao-imprimir">
      {#if primeiraCarga}
        <div class="p-3"><Skeleton linhas={4} /></div>
      {:else if comprovantes.status === 'erro'}
        <div class="p-3"><ErrorState mensagem={comprovantes.erro} ontentar={comprovantes.recarregar} /></div>
      {:else if comprovantes.itens.length === 0}
        <div class="p-3">
          <ListaVaziaComVinculo
            icone="package" titulo={processoId ? 'Nenhum vestígio neste processo/procedimento' : 'Nenhum vestígio registrado'}
            descricao="Os comprovantes aparecem depois do cadastro de um vestígio." filtrado={Boolean(processoId)}
          />
        </div>
      {:else}
        <DataTable
          colunas={colunasComprovantes} linhas={comprovantes.itens} total={comprovantes.total} pagina={comprovantes.pagina} porPagina={comprovantes.limite}
          aoMudarPagina={comprovantes.irParaPagina} ordenacao={comprovantes.ordenacao} aoOrdenar={comprovantes.ordenar}
          rotuloTabela="Comprovante por vestígio" moldura={false}
        >
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
            {:else if coluna.chave === 'procedimento'}<ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} />
            {:else if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />
            {:else if coluna.chave === 'comprovante'}<Button tamanho="sm" icone="file" classe="w-full whitespace-nowrap" onclick={() => navegar(`/relatorios/vestigio/${v.id}`)}>Ver comprovante</Button>
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
        </DataTable>
      {/if}
    </Card>
  </div>
{/if}
