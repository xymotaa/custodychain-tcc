<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-08 Relatórios: relatório por processo e comprovante por vestígio. O PDF é a impressão do navegador (folha de estilo
     de impressão em app.css); não há dependência nova. O procedimento se identifica por "número · tipo", com o nome da operação em
     texto secundário (R-02); do laudo só saem a versão e o hash. A lista de comprovantes é paginada no servidor. -->
<script>
  import { untrack, flushSync } from 'svelte';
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
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import { listarAtributos } from '../lib/domain/atributos.js';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { ROTULO_PROCEDIMENTO } from '../lib/policy.js';
  import { relatorioDoProcesso, comprovanteDoVestigio, pesquisarVestigios, suportaDownloadDeLaudo } from '../lib/data/index.js';
  import { baixarLaudo } from '../lib/ui/baixarLaudo.js';
  import { rotuloEvento, formatarUtc, formatarTamanho, linhasDoTransporte, RESULTADO_DA_VERIFICACAO, procedimentoDoVestigio } from '../lib/format.js';

  let { params = {} } = $props();

  // Tabelas de rótulo|valor do comprovante: mesmo fundo do card e mesma cor de texto das listas; só a grade separa rótulo e valor.
  const ROTULO = 'border-b border-r border-border-row px-4 py-2 text-left align-middle font-normal text-text';
  const VALOR = 'break-words border-b border-border-row px-3 py-2 align-middle font-medium text-text';
  const emPares = (lista) => Array.from({ length: Math.ceil(lista.length / 2) }, (_, i) => lista.slice(i * 2, i * 2 + 2));

  const colunasDosEventos = [
    { chave: 'seq', rotulo: '#', largura: '3rem' },
    { chave: 'em', rotulo: 'Carimbo (UTC)' },
    { chave: 'tipo', rotulo: 'Evento' },
    { chave: 'autorNome', rotulo: 'Responsável' },
    { chave: 'para', rotulo: 'Estado' },
    { chave: 'hash', rotulo: 'Hash' },
    { chave: 'txId', rotulo: 'Transação' },
    { chave: 'bloco', rotulo: 'Bloco' },
  ];
  const colunasDoTransporte = [
    { chave: 'seq', rotulo: '#', largura: '3rem' },
    { chave: 'tipo', rotulo: 'Evento' },
    { chave: 'dados', rotulo: 'Dados' },
  ];

  // Comprovantes: página do servidor, filtrada pelo procedimento escolhido (se houver).
  // A rota é recriada a cada caminho: no comprovante a lista não existe (nem consulta o servidor à toa).
  const comprovantes = untrack(() => params.id) ? null : criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', limite: 6 }); // 6 por página
  const primeiraCarga = $derived(comprovantes?.status === 'carregando' && comprovantes.resposta === null);

  const colunasComprovantes = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Vestígio' },
    { chave: 'procedimento', rotulo: 'Procedimento' },
    { chave: 'estado', rotulo: 'Estado' },
    { chave: 'comprovante', rotulo: 'Ações', largura: '11rem' },
  ];
  const colunasDoRelatorio = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Vestígio' },
    { chave: 'estado', rotulo: 'Estado' },
    { chave: 'resultado', rotulo: 'Verificação' },
    { chave: 'totalDeEventos', rotulo: 'Eventos' },
    { chave: 'laudo', rotulo: 'Laudo vigente' },
    { chave: 'hashVestigio', rotulo: 'Hash do vestígio' },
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

  function limparRelatorio() {
    processoId = '';
    erroProcesso = '';
    relatorio = null;
    filtrarComprovantes('');
  }

  async function gerarRelatorio(evento) {
    evento.preventDefault();
    if (!processoId) {
      erroProcesso = 'Selecione o procedimento.';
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
  // Na tela, eventos e transporte mostram 6 por página; no papel saem todos (antes da impressão, inclusive pelo Ctrl+P).
  let imprimindo = $state(false);
  const porPaginaDoDocumento = (total) => (imprimindo ? Math.max(total, 1) : 6);

  const filtrarComprovantes = (escolhido) => comprovantes.aplicarFiltros(escolhido ? { processoId: escolhido } : {});
</script>

{#snippet resultado(codigo)}
  {@const visual = RESULTADO_DA_VERIFICACAO[codigo]}
  <span class={['font-semibold', visual.classe]}>{visual.rotulo}</span>
{/snippet}

<svelte:window onbeforeprint={() => flushSync(() => (imprimindo = true))} onafterprint={() => (imprimindo = false)} />

{#if params.id}
  <div class="nao-imprimir"><PageHeader titulo="Comprovante do vestígio" /></div>

  {#if statusComprovante === 'carregando'}
    <Card><Skeleton linhas={6} /></Card>
  {:else if statusComprovante === 'erro'}
    <Card><ErrorState mensagem={erroComprovante} ontentar={() => carregarComprovante(params.id)} /></Card>
  {:else}
    {@const { vestigio, verificacao, eventos, laudoVigente } = comprovante}
    {@const caracteristicas = listarAtributos(vestigio.tipo, vestigio.atributos)}
    {@const camposDaIdentificacao = [
      ['Rótulo do vestígio (RE)', vestigio.rotuloRE], ['Rótulo do conjunto (RC)', vestigio.rotuloRC],
      ['Procedimento', vestigio.procedimentoNumero ?? vestigio.processo], ['Tipo do procedimento', ROTULO_PROCEDIMENTO[vestigio.procedimentoTipo] ?? vestigio.procedimentoTipo ?? '—'],
      ['Caso', vestigio.procedimentoNome || '—'], ['Vestígio', vestigio.tipo],
      ['Coleta (UTC)', vestigio.dataHoraColeta ? formatarUtc(vestigio.dataHoraColeta) : '—'], ['Local da coleta', vestigio.localColeta || '—'],
    ]}
    <!-- Comprovante no padrão das telas: blocos em cards, dados em tabelas de rótulo|valor (grade de planilha), eventos em tabela. -->
    <article class="documento space-y-4" aria-label={`Comprovante de custódia de ${vestigio.rotuloRE}`}>
      <!-- Cabeçalho só do papel: na tela o título da página já diz o que é, e o "gerado em" fica na Verificação de integridade. -->
      <header class="so-impressao">
        <h2 class="text-secao font-semibold">Comprovante de custódia · {vestigio.rotuloRE}</h2>
        <p class="text-apoio">Gerado em {formatarUtc(comprovante.geradoEm)}{#if comprovante.simulado} · dados simulados{/if}</p>
      </header>

      <!-- Tabelas de rótulo|valor direto no card (sem caixa interna), na grade de planilha das listas. -->
      <Card titulo="Identificação" semPadding>
        <table class="w-full table-fixed border-collapse text-sm">
          <caption class="sr-only">Identificação do vestígio</caption>
          <colgroup><col style="width: 18%" /><col style="width: 32%" /><col style="width: 18%" /><col style="width: 32%" /></colgroup>
          <tbody class="[&_tr:last-child>*]:border-b-0">
            {#each emPares(camposDaIdentificacao) as linha, i (i)}
              <tr>
                {#each linha as [rotulo, valor], j (j)}
                  <th scope="row" class={ROTULO}>{rotulo}</th>
                  <td class={[VALOR, j === 0 && 'border-r']}>{valor}</td>
                {/each}
              </tr>
            {/each}
            <tr>
              <th scope="row" class={ROTULO}>Estado atual</th>
              <td colspan="3" class={VALOR}><StatusBadge estado={vestigio.estado} /></td>
            </tr>
            {#if caracteristicas.length > 0}
              <tr><th scope="colgroup" colspan="4" class="border-b border-border bg-border-row/40 px-4 py-2 text-left text-apoio font-medium text-muted">Características do tipo</th></tr>
              {#each emPares(caracteristicas.map((c) => [c.rotulo, c.valor])) as linha, i (i)}
                <tr>
                  {#each linha as [rotulo, valor], j (j)}
                    <th scope="row" class={ROTULO}>{rotulo}</th>
                    <td class={[VALOR, j === 0 && 'border-r']} colspan={linha.length === 1 ? 3 : 1}>{valor}</td>
                  {/each}
                </tr>
              {/each}
            {/if}
          </tbody>
        </table>
      </Card>

      <Card titulo="Verificação de integridade" semPadding>
        <table class="w-full table-fixed border-collapse text-sm">
          <caption class="sr-only">Verificação de integridade</caption>
          <colgroup><col style="width: 18%" /><col /></colgroup>
          <tbody class="[&_tr:last-child>*]:border-b-0">
            {#snippet linha(rotulo, conteudo)}
              <tr><th scope="row" class={ROTULO}>{rotulo}</th><td class={VALOR}>{@render conteudo()}</td></tr>
            {/snippet}
            {#snippet celGerado()}{formatarUtc(comprovante.geradoEm)}{#if comprovante.simulado} <SimuladoBadge />{/if}{/snippet}
            {#snippet celResultado()}{@render resultado(verificacao.resultado)}{/snippet}
            {#snippet celRegistrado()}{#if verificacao.hashRegistrado}<HashDisplay largo hash={verificacao.hashRegistrado} completo />{:else}<span class="text-muted">Ainda não registrado.</span>{/if}{/snippet}
            {#snippet celRecalculado()}<HashDisplay largo hash={verificacao.hashRecalculado} completo />{/snippet}
            {#snippet celAnexo()}<HashDisplay largo hash={vestigio.anexoSha256} completo />{/snippet}
            {#snippet celAncorado()}{formatarUtc(verificacao.ancoradoEm)}{/snippet}
            {#snippet celDivergencias()}<span class="font-mono text-xs text-danger">{verificacao.divergencias.join(', ')}</span>{/snippet}
            {@render linha('Resultado', celResultado)}
            {@render linha('Gerado em (UTC)', celGerado)}
            {@render linha('Hash registrado no ledger', celRegistrado)}
            {@render linha('Hash recalculado agora', celRecalculado)}
            {#if vestigio.anexoSha256}{@render linha('Hash do anexo', celAnexo)}{/if}
            {#if verificacao.ancoradoEm}{@render linha('Ancorado em (UTC)', celAncorado)}{/if}
            {#if verificacao.divergencias.length > 0}{@render linha('Divergências', celDivergencias)}{/if}
          </tbody>
        </table>
      </Card>

      <Card titulo="Laudo vigente" semPadding>
        {#if laudoVigente}
          <table class="w-full table-fixed border-collapse text-sm">
            <caption class="sr-only">Laudo vigente</caption>
            <colgroup><col style="width: 18%" /><col /></colgroup>
            <tbody class="[&_tr:last-child>*]:border-b-0">
              <tr><th scope="row" class={ROTULO}>Versão</th><td class={VALOR}>{laudoVigente.versao} · emitido em {formatarUtc(laudoVigente.emitidoEm)}</td></tr>
              {#if laudoVigente.arquivo}<tr><th scope="row" class={ROTULO}>Arquivo</th><td class={[VALOR, 'break-all']}>{laudoVigente.arquivo.nome} · {formatarTamanho(laudoVigente.arquivo.tamanho)}</td></tr>{/if}
              <tr><th scope="row" class={ROTULO}>Hash do laudo</th><td class={VALOR}><HashDisplay largo hash={laudoVigente.hashLaudo} completo /></td></tr>
            </tbody>
          </table>
          {#if laudoVigente.arquivo && suportaDownloadDeLaudo}
            <div class="nao-imprimir border-t border-border px-4 py-3"><Button icone="file" onclick={() => baixarLaudo(vestigio.id, laudoVigente.versao)}>Baixar laudo</Button></div>
          {/if}
        {:else}
          <p class="px-4 py-3 text-sm text-muted">Nenhum laudo emitido.</p>
        {/if}
      </Card>

      <Card titulo="Eventos da cadeia de custódia" semPadding>
        <DataTable colunas={colunasDosEventos} linhas={eventos} chave="seq" rotuloTabela="Eventos com carimbo de tempo, hash, transação e bloco" moldura={false} alturaDaJanela={false} porPagina={porPaginaDoDocumento(eventos.length)}>
          {#snippet celula(evento, coluna)}
            {#if coluna.chave === 'em'}<span class="whitespace-nowrap">{formatarUtc(evento.em)}</span>
            {:else if coluna.chave === 'tipo'}{rotuloEvento(evento.tipo)}{#if !evento.confirmado}<span class="block text-xs text-warning">Aguardando o ledger</span>{/if}
            {:else if coluna.chave === 'hash'}<HashDisplay largo hash={evento.hash} />
            {:else if coluna.chave === 'txId'}{#if evento.txId}<HashDisplay largo hash={evento.txId} />{:else}—{/if}
            {:else if coluna.chave === 'bloco'}<span class="tabular-nums">{evento.bloco ?? '—'}</span>
            {:else}{evento[coluna.chave] ?? '—'}{/if}
          {/snippet}
        </DataTable>
      </Card>

      {#if eventos.some((evento) => evento.transporte)}
        <Card titulo="Dados de transporte (etapa 6)" semPadding>
          {@const eventosDeTransporte = eventos.filter((evento) => evento.transporte)}
          <DataTable colunas={colunasDoTransporte} linhas={eventosDeTransporte} chave="seq" rotuloTabela="Dados de transporte" moldura={false} alturaDaJanela={false} porPagina={porPaginaDoDocumento(eventosDeTransporte.length)}>
            {#snippet celula(evento, coluna)}
              {#if coluna.chave === 'tipo'}{rotuloEvento(evento.tipo)}
              {:else if coluna.chave === 'dados'}{linhasDoTransporte(evento.transporte).map(([rotulo, valor]) => `${rotulo}: ${valor}`).join(' · ')}
              {:else}{evento[coluna.chave]}{/if}
            {/snippet}
          </DataTable>
        </Card>
      {/if}
    </article>
    <!-- Rodapé de ações do documento: Voltar à esquerda, Imprimir à direita (fora do papel). -->
    <div class="nao-imprimir mt-4 flex items-center justify-between gap-2 border-t border-border pt-4">
      <Button variante="secundaria" icone="chevron-left" href="#/relatorios">Voltar</Button>
      <Button icone="file" onclick={imprimir}>Imprimir ou salvar em PDF</Button>
    </div>
  {/if}
{:else}
  <div class="nao-imprimir"><PageHeader titulo="Relatórios" /></div>

  <div class="space-y-4">
    <Card titulo="Relatório por procedimento" classe="nao-imprimir">
      <!-- Escolha do procedimento numa linha; com o relatório gerado, o botão de imprimir fica ao lado do Gerar. -->
      <!-- Botão no topo, alinhado ao campo (o deslocamento é a altura do rótulo), mesmo quando aparece a mensagem de erro. -->
      <form onsubmit={gerarRelatorio} class="flex flex-wrap items-start gap-3" novalidate>
        <div class="min-w-64 flex-1">
          <SeletorDeProcedimento bind:value={processoId} erro={erroProcesso} obrigatorio onchange={(evento) => filtrarComprovantes(evento.currentTarget.value)} />
        </div>
        <div class="flex gap-2 sm:mt-[22px]">
          <!-- Um botão por vez: antes de gerar, "Gerar relatório"; com o relatório na tela, "Imprimir ou salvar em PDF".
               Trocar o procedimento descarta o relatório e o "Gerar" volta. -->
          <!-- Limpar: tira o procedimento escolhido, o relatório gerado e o filtro dos comprovantes. -->
          <Button variante="secundaria" icone="x" onclick={limparRelatorio}>Limpar</Button>
          {#if relatorio}
            <Button icone="file" onclick={imprimir}>Imprimir ou salvar em PDF</Button>
          {:else}
            <Button tipo="submit" carregando={gerando}>Gerar relatório</Button>
          {/if}
        </div>
      </form>
    </Card>

    {#if relatorio}
      {@const { processo, itens, resumo } = relatorio}
      <article class="documento space-y-4" aria-label={`Relatório do procedimento ${processo.rotulo}`}>
        <!-- Cabeçalho só do papel; na tela os dados estão no Resumo. -->
        <header class="so-impressao">
          <h2 class="text-secao font-semibold">Relatório de custódia · {processo.rotulo}</h2>
          <p class="text-apoio">Gerado em {formatarUtc(relatorio.geradoEm)}{#if relatorio.simulado} · dados simulados{/if}</p>
        </header>

        <Card titulo="Resumo" semPadding>
          <table class="w-full table-fixed border-collapse text-sm">
            <caption class="sr-only">Resumo do relatório</caption>
            <colgroup><col style="width: 18%" /><col style="width: 32%" /><col style="width: 18%" /><col style="width: 32%" /></colgroup>
            <tbody class="[&_tr:last-child>*]:border-b-0">
              <tr>
                <th scope="row" class={ROTULO}>Procedimento</th><td class={[VALOR, 'border-r']}>{processo.rotulo}</td>
                <th scope="row" class={ROTULO}>Caso</th><td class={VALOR}>{processo.nomeOperacao || '—'}</td>
              </tr>
              <tr>
                <th scope="row" class={ROTULO}>Vestígios</th><td class={[VALOR, 'border-r tabular-nums']}>{resumo.total}</td>
                <th scope="row" class={ROTULO}>Gerado em (UTC)</th><td class={VALOR}>{formatarUtc(relatorio.geradoEm)}{#if relatorio.simulado} <SimuladoBadge />{/if}</td>
              </tr>
              <tr>
                <th scope="row" class={ROTULO}>Íntegros</th><td class={[VALOR, 'border-r tabular-nums text-success']}>{resumo.integros}</td>
                <th scope="row" class={ROTULO}>Divergentes</th><td class={[VALOR, 'tabular-nums', resumo.divergentes > 0 && 'text-danger']}>{resumo.divergentes}</td>
              </tr>
              <tr>
                <th scope="row" class={ROTULO}>Pendentes ou com falha</th><td class={[VALOR, 'border-r tabular-nums']}>{resumo.pendentes}</td>
                <th scope="row" class={ROTULO}>Por estado</th>
                <td class={VALOR}>{#each Object.entries(resumo.porEstado) as [estado, quantidade], i (estado)}{#if i > 0}<span class="text-muted"> · </span>{/if}<StatusBadge {estado} /> <span class="tabular-nums">{quantidade}</span>{/each}</td>
              </tr>
            </tbody>
          </table>
        </Card>

        <Card titulo="Vestígios do procedimento" semPadding>
          {#if itens.length === 0}
            <p class="px-4 py-3 text-sm text-muted">Nenhum vestígio neste procedimento.</p>
          {:else}
            <DataTable colunas={colunasDoRelatorio} linhas={itens} chave="id" rotuloTabela="Vestígios do procedimento com estado, verificação e laudo vigente" moldura={false} alturaDaJanela={false} porPagina={porPaginaDoDocumento(itens.length)}>
              {#snippet celula(item, coluna)}
                {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={item.id} rotulo={item.rotuloRE} />
                {:else if coluna.chave === 'estado'}<StatusBadge estado={item.estado} />
                {:else if coluna.chave === 'resultado'}{@render resultado(item.resultado)}
                {:else if coluna.chave === 'totalDeEventos'}<span class="tabular-nums">{item.totalDeEventos}</span>
                {:else if coluna.chave === 'laudo'}{#if item.laudoVigente}<span class="flex w-full items-center gap-2"><span class="whitespace-nowrap">v{item.laudoVigente.versao}</span><HashDisplay largo hash={item.laudoVigente.hashLaudo} /></span>{:else}—{/if}
                {:else if coluna.chave === 'hashVestigio'}<HashDisplay largo hash={item.hashVestigio} />
                {:else}<span class="whitespace-nowrap">{item[coluna.chave]}</span>{/if}
              {/snippet}
            </DataTable>
          {/if}
        </Card>
      </article>
    {/if}

    <Card titulo="Comprovante por vestígio" semPadding classe="nao-imprimir">
      {#if primeiraCarga}
        <div class="p-4"><Skeleton linhas={4} /></div>
      {:else if comprovantes.status === 'erro'}
        <div class="p-4"><ErrorState mensagem={comprovantes.erro} ontentar={comprovantes.recarregar} /></div>
      {:else if comprovantes.itens.length === 0}
        <div class="p-4">
          <ListaVaziaComVinculo
            icone="package" titulo={processoId ? 'Nenhum vestígio neste procedimento' : 'Nenhum vestígio registrado'}
            descricao="Os comprovantes aparecem depois do cadastro de um vestígio." filtrado={Boolean(processoId)}
          />
        </div>
      {:else}
        <DataTable
          colunas={colunasComprovantes} linhas={comprovantes.itens} total={comprovantes.total} pagina={comprovantes.pagina} porPagina={comprovantes.limite}
          aoMudarPagina={comprovantes.irParaPagina}
          rotuloTabela="Comprovante por vestígio" moldura={false} alturaDaJanela={false}
        >
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
            {:else if coluna.chave === 'procedimento'}<ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} />
            {:else if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />
            {:else if coluna.chave === 'comprovante'}<Button classe="w-full whitespace-nowrap" href={`#/relatorios/vestigio/${v.id}`}>Ver comprovante</Button>
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
        </DataTable>
      {/if}
    </Card>
  </div>
{/if}
