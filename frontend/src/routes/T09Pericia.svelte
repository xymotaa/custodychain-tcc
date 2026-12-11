<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-09 Perícia: o Perito percorre Recebido, EmPericia e Periciado (laudo, nova versão e devolução à Central). -->
<script>
  import { untrack } from 'svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Modal from '../lib/ui/Modal.svelte';
  import Textarea from '../lib/ui/Textarea.svelte';
  import FileInput from '../lib/ui/FileInput.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import { LARGURA_ACAO } from '../lib/ui/tabela.js';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import AtributosDoVestigio from '../lib/ui/AtributosDoVestigio.svelte';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import Timeline from '../lib/ui/Timeline.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import ProcedimentoNaCelula from '../lib/ui/ProcedimentoNaCelula.svelte';
  import MarcaNaoConformidade from '../lib/ui/MarcaNaoConformidade.svelte';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { obterVestigio, linhaDoTempo, listarLaudos, listarDestinatarios, registrarEvento, pesquisarVestigios, suportaDownloadDeLaudo } from '../lib/data/index.js';
  import { sha256DeArquivo } from '../lib/crypto/hash.js';
  import { baixarLaudo } from '../lib/ui/baixarLaudo.js';
  import { acoesDaPericia, ESTADOS_DA_PERICIA, PERFIS } from '../lib/policy.js';
  import { sessao } from '../lib/stores/session.js';
  import { formatarDataHora, formatarTamanho, rotuloDoProcedimento, nomeSecundarioDoProcedimento, procedimentoDoVestigio } from '../lib/format.js';

  const JUSTIFICATIVA_MINIMA = 10;
  const ASSINATURA_DO_PDF = '%PDF-';

  let { params = {} } = $props();

  // Só a página de vestígios sob custódia do perito (o servidor filtra por "eu" e pelos estados da perícia).
  // A rota é recriada a cada caminho: no detalhe a lista não existe (nem consulta o servidor à toa).
  const lista = untrack(() => params.id) ? null : criarConsultaPaginada({
    buscar: pesquisarVestigios, chave: 'vestigios', filtros: { custodiante: 'eu', estado: ESTADOS_DA_PERICIA.join(',') },
  });
  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)', ordenavel: true, ordenarPor: 'rotulo' },
    { chave: 'tipo', rotulo: 'Tipo', ordenavel: true },
    { chave: 'procedimento', rotulo: 'Procedimento', ordenavel: true },
    { chave: 'estado', rotulo: 'Estado', ordenavel: true },
    { chave: 'abrir', rotulo: 'Perícia', largura: LARGURA_ACAO },
  ];
  const colunasDosLaudos = [
    { chave: 'versao', rotulo: 'Versão' },
    { chave: 'emitidoEm', rotulo: 'Emitido em' },
    { chave: 'arquivo', rotulo: 'Arquivo' },
    { chave: 'hashLaudo', rotulo: 'SHA-256' },
    { chave: 'acao', rotulo: 'Laudo', largura: LARGURA_ACAO },
  ];
  const ROTULO_ACAO = {
    iniciarPericia: 'Iniciar perícia',
    emitirLaudo: 'Emitir laudo',
    resselar: 'Resselar o vestígio',
    devolver: 'Devolver à Central',
  };

  let detalhe = $state(null);
  let status = $state('carregando');
  let erro = $state('');

  async function carregarDetalhe(id) {
    status = 'carregando';
    try {
      const [vestigio, eventos, laudos] = await Promise.all([obterVestigio(id), linhaDoTempo(id), listarLaudos(id)]);
      detalhe = { vestigio, eventos, laudos };
      status = 'pronto';
    } catch (e) {
      erro = e.message;
      status = 'erro';
    }
  }
  $effect(() => {
    if (params.id) carregarDetalhe(params.id);
  });

  const ETAPAS = [
    { titulo: 'Iniciar perícia', texto: 'Rompe o lacre do vestígio e registra o motivo.' },
    { titulo: 'Emitir laudo', texto: 'Registra o resultado do exame. Dá para emitir novas versões depois.' },
    { titulo: 'Resselar o vestígio', texto: 'Aplica um novo lacre, com novo número.' },
    { titulo: 'Devolver à Central', texto: 'A Central confere o novo lacre ao receber.' },
  ];
  // Etapa liberada agora (índice em ETAPAS); -1 quando o vestígio não está em nenhuma delas.
  const etapaAtual = $derived.by(() => {
    const v = detalhe?.vestigio;
    if (!v) return -1;
    if (v.estado === 'Recebido' || v.estado === 'CustodiaComprometida') return 0;
    if (v.estado === 'EmPericia') return 1;
    if (v.estado === 'Periciado') return v.lacreRompido ? 2 : 3;
    return -1;
  });

  const acoes = $derived(detalhe ? acoesDaPericia($sessao.perfil, $sessao.id, detalhe.vestigio) : []);

  // Diálogo único: a ação aberta decide os campos.
  let acaoAberta = $state(null);
  let aberto = $state(false);
  let texto = $state('');
  let destinoId = $state('');
  let destinatarios = $state([]);
  let erroForm = $state('');
  let executando = $state(false);
  // Laudo: o PDF escolhido, a descrição ({ nome, tamanho, sha256 }) e o cálculo do hash em andamento.
  let arquivoLaudo = $state(null);
  let laudo = $state(null);
  let calculando = $state(false);

  /** Só PDF, conferido pelos primeiros bytes (a extensão e o tipo informado pelo navegador não valem). */
  async function escolherLaudo(escolhido) {
    arquivoLaudo = escolhido;
    laudo = null;
    erroForm = '';
    if (!escolhido) return;
    calculando = true;
    try {
      if (await escolhido.slice(0, ASSINATURA_DO_PDF.length).text() !== ASSINATURA_DO_PDF) {
        erroForm = 'O arquivo escolhido não é um PDF.';
        return;
      }
      laudo = { nome: escolhido.name, tamanho: escolhido.size, sha256: await sha256DeArquivo(escolhido) };
    } catch {
      erroForm = 'Não foi possível calcular o hash do arquivo.';
    } finally {
      calculando = false;
    }
  }

  async function abrir(acao) {
    acaoAberta = acao;
    texto = destinoId = erroForm = '';
    arquivoLaudo = laudo = null;
    if (acao === 'devolver') {
      try {
        destinatarios = (await listarDestinatarios()).filter((u) => u.perfil === PERFIS.CENTRAL);
      } catch (e) {
        avisar('erro', e.message);
        return;
      }
    }
    aberto = true;
  }

  function comandoDaAcao() {
    if (acaoAberta === 'emitirLaudo') {
      if (calculando) return { erro: 'Aguarde o cálculo do hash do arquivo.' };
      if (!laudo) return { erro: 'Escolha o PDF do laudo.' };
      return { tipo: 'emitirLaudo', laudo, arquivoLaudo };
    }
    if (acaoAberta === 'iniciarPericia') {
      if (texto.trim().length < JUSTIFICATIVA_MINIMA) return { erro: `Justifique o rompimento do lacre (mínimo ${JUSTIFICATIVA_MINIMA} caracteres).` };
      return { tipo: 'iniciarPericia', justificativa: texto };
    }
    if (acaoAberta === 'resselar') {
      if (!texto.trim()) return { erro: 'Informe o número do novo lacre.' };
      return { tipo: 'resselar', novoLacre: texto };
    }
    if (acaoAberta === 'devolver') {
      if (!destinoId) return { erro: 'Selecione a Central de destino.' };
      return { tipo: 'transferir', destinoId };
    }
    return { erro: 'Ação desconhecida.' };
  }

  async function confirmar(evento) {
    evento.preventDefault();
    const comando = comandoDaAcao();
    if (comando.erro) {
      erroForm = comando.erro;
      return;
    }
    executando = true;
    erroForm = '';
    try {
      await registrarEvento({ vestigioId: params.id, ...comando });
      aberto = false;
      avisar('sucesso', `${ROTULO_ACAO[acaoAberta]}: registrado.`);
      await carregarDetalhe(params.id);
    } catch (e) {
      erroForm = e.message;
    } finally {
      executando = false;
    }
  }

  let laudoAberto = $state(null); // versão com o texto visível
</script>

{#if !params.id}
  <PageHeader titulo="Perícia" />
  <Card titulo="Meus vestígios" contagem={lista.totalCarregado} semPadding>
    {#if lista.status === 'erro'}
      <div class="p-4"><ErrorState mensagem={lista.erro} ontentar={lista.recarregar} /></div>
    {:else if lista.resposta === null}
      <div class="p-4"><Skeleton linhas={4} /></div>
    {:else if lista.total === 0}
      <div class="p-4"><EmptyState icone="flask" titulo="Nenhum vestígio para periciar" descricao="Os vestígios que a Central transferir e você receber aparecerão aqui." /></div>
    {:else}
      <DataTable
        {colunas} linhas={lista.itens} rotuloTabela="Vestígios sob custódia do perito" moldura={false}
        total={lista.total} pagina={lista.pagina} porPagina={lista.limite} aoMudarPagina={lista.irParaPagina}
        ordenacao={lista.ordenacao} aoOrdenar={lista.ordenar}
      >
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />{#if v.custodiaComprometida}<span class="ml-2"><MarcaNaoConformidade vestigio={v} /></span>{/if}
          {:else if coluna.chave === 'abrir'}<Button icone="flask" classe="w-full" href={`#/pericia/${v.id}`}>Abrir</Button>
          {:else if coluna.chave === 'procedimento'}<ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} />
          {:else if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
          {:else}{v[coluna.chave]}{/if}
        {/snippet}
      </DataTable>
    {/if}
  </Card>
{:else if status === 'carregando'}
  <PageHeader titulo="Perícia" />
  <div class="space-y-4"><Card><Skeleton linhas={4} /></Card><Card><Skeleton linhas={3} /></Card></div>
{:else if status === 'erro'}
  <PageHeader titulo="Perícia" />
  <Card><ErrorState mensagem={erro} ontentar={() => carregarDetalhe(params.id)} /></Card>
{:else}
  {@const { vestigio, eventos, laudos } = detalhe}
  {@const nomeDaOperacao = nomeSecundarioDoProcedimento(procedimentoDoVestigio(vestigio))}
  <PageHeader titulo={vestigio.rotuloRE} descricao={[vestigio.tipo, rotuloDoProcedimento(procedimentoDoVestigio(vestigio)), nomeDaOperacao].filter(Boolean).join(' · ')}>
    {#snippet acoes()}{#if vestigio.simulado}<SimuladoBadge />{/if}<MarcaNaoConformidade {vestigio} /><StatusBadge estado={vestigio.estado} />{/snippet}
  </PageHeader>

  <div class="space-y-4">
    {#if vestigio.atributos}
      <Card titulo="Características do vestígio"><AtributosDoVestigio tipo={vestigio.tipo} atributos={vestigio.atributos} /></Card>
    {/if}
    <Card titulo="Andamento da perícia">
      <ol class="divide-y divide-border-row overflow-hidden rounded-lg border border-border bg-surface text-sm" aria-label="Etapas da perícia">
        {#each ETAPAS as etapa, i (etapa.titulo)}
          {@const situacao = i < etapaAtual ? 'feita' : i === etapaAtual ? 'atual' : 'pendente'}
          <li class={['flex items-start gap-3 p-3', situacao === 'atual' ? 'border-l-4 border-l-primary bg-primary-soft' : 'border-l-4 border-l-transparent']}
              aria-current={situacao === 'atual' ? 'step' : undefined}>
            <span class={['grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
              situacao === 'feita' ? 'bg-success-bg text-success' : situacao === 'atual' ? 'bg-primary text-primary-fg' : 'border border-border-strong text-muted']}>
              {#if situacao === 'feita'}<Icon nome="check" tamanho={14} />{:else}{i + 1}{/if}
            </span>
            <span class="min-w-0 flex-1">
              <span class={['block font-medium', situacao === 'pendente' ? 'text-muted' : 'text-text']}>{etapa.titulo}</span>
              <span class="block text-xs text-muted">{etapa.texto}</span>
            </span>
            <span class={['shrink-0 text-xs font-semibold', situacao === 'feita' ? 'text-success' : situacao === 'atual' ? 'text-link' : 'text-muted']}>
              {situacao === 'feita' ? 'Concluída' : situacao === 'atual' ? 'Próxima ação' : 'Aguardando'}
            </span>
          </li>
        {/each}
      </ol>
      <p class={['mt-3 text-sm', vestigio.lacreRompido ? 'font-semibold text-warning' : 'text-muted']}>
        {vestigio.lacreRompido ? 'Lacre rompido: resele o vestígio antes de devolvê-lo à Central.' : 'Lacre íntegro.'}
      </p>
      {#if acoes.length === 0}
        <p class="mt-3 text-sm text-muted">Nenhuma ação disponível para o seu perfil neste estado.</p>
      {:else}
        <div class="mt-3 flex flex-wrap gap-2">
          {#each acoes as acao (acao)}
            <Button variante={acao === 'devolver' || acao === 'resselar' ? 'secundaria' : 'primaria'} onclick={() => abrir(acao)}>
              {acao === 'emitirLaudo' && vestigio.estado === 'Periciado' ? 'Emitir nova versão do laudo' : ROTULO_ACAO[acao]}
            </Button>
          {/each}
        </div>
      {/if}
    </Card>

    <Card titulo="Laudos" semPadding={laudos.laudos.length > 0}>
      {#if laudos.laudos.length === 0}
        <EmptyState icone="clipboard-check" titulo="Nenhum laudo emitido" descricao="O laudo aparece aqui depois que o ledger confirmar a emissão." />
      {:else}
        <DataTable colunas={colunasDosLaudos} linhas={[...laudos.laudos].reverse()} chave="versao" rotuloTabela="Versões do laudo" moldura={false} porPagina={4} alturaDaJanela={false}>
          {#snippet celula(l, coluna)}
            {#if coluna.chave === 'versao'}Versão {l.versao}{#if l.vigente} <span class="text-xs font-semibold text-success">Vigente</span>{/if}
            {:else if coluna.chave === 'emitidoEm'}<time datetime={l.emitidoEm}>{formatarDataHora(l.emitidoEm)}</time>
            {:else if coluna.chave === 'arquivo'}{#if l.arquivo}{l.arquivo.nome} · {formatarTamanho(l.arquivo.tamanho)}{:else}<span class="text-muted">Texto (laudo antigo)</span>{/if}
            {:else if coluna.chave === 'hashLaudo'}<HashDisplay hash={l.hashLaudo} />
            {:else if l.arquivo}
              {#if suportaDownloadDeLaudo}<Button icone="file" classe="w-full" onclick={() => baixarLaudo(params.id, l.versao)}>Baixar</Button>
              {:else}<span class="text-xs text-muted">Arquivo não guardado no modo simulado</span>{/if}
            {:else}
              <Button variante="secundaria" classe="w-full" aria-expanded={laudoAberto === l.versao} onclick={() => (laudoAberto = laudoAberto === l.versao ? null : l.versao)}>
                {laudoAberto === l.versao ? 'Ocultar texto' : 'Ver texto'}
              </Button>
            {/if}
          {/snippet}
        </DataTable>
        {#each laudos.laudos.filter((l) => !l.arquivo && laudoAberto === l.versao) as antigo (antigo.versao)}
          <p class="whitespace-pre-wrap break-words border-t border-border p-3 text-sm"><span class="mb-1 block text-xs font-medium text-muted">Texto da versão {antigo.versao}</span>{antigo.conteudo}</p>
        {/each}
      {/if}
    </Card>

    <Card titulo="Linha do tempo">
      <Timeline {eventos} />
    </Card>
  </div>

  <Modal bind:aberto titulo={ROTULO_ACAO[acaoAberta] ?? ''}>
    <form id="form-pericia" onsubmit={confirmar} class="space-y-4" novalidate>
      {#if acaoAberta === 'iniciarPericia'}
        {#if vestigio.estado === 'CustodiaComprometida'}
          <p role="note" class="rounded-md border border-l-4 border-border border-l-rose bg-surface p-3 text-sm text-text">A não conformidade de lacre continua registrada após a perícia.</p>
        {/if}
        <Textarea rotulo="Justificativa do rompimento do lacre" bind:value={texto} obrigatorio erro={erroForm} />
      {:else if acaoAberta === 'resselar'}
        <Input rotulo="Número do novo lacre" maiusculas bind:value={texto} obrigatorio erro={erroForm} autocomplete="off" />
      {:else if acaoAberta === 'emitirLaudo'}
        <FileInput rotulo="Laudo (PDF)" accept="application/pdf" erro={erroForm} onselecionar={escolherLaudo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if laudo}
          <p class="break-all text-xs text-muted">{laudo.nome} ({formatarTamanho(laudo.tamanho)})</p>
          <HashDisplay hash={laudo.sha256} rotulo="SHA-256" />
        {/if}
      {:else if acaoAberta === 'devolver'}
        <Select rotulo="Central de destino" opcoes={destinatarios.map((u) => ({ valor: u.id, rotulo: u.nome }))} bind:value={destinoId} obrigatorio erro={erroForm} />
      {/if}
    </form>
    {#snippet rodape()}
      <Button variante="secundaria" desabilitado={executando} onclick={() => (aberto = false)}>Cancelar</Button>
      <Button tipo="submit" form="form-pericia" carregando={executando}>Confirmar</Button>
    {/snippet}
  </Modal>
{/if}
