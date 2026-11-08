<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-09 Perícia: o Perito percorre Recebido, EmPericia e Periciado (laudo, nova versão e devolução à Central). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Modal from '../lib/ui/Modal.svelte';
  import Textarea from '../lib/ui/Textarea.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import Timeline from '../lib/ui/Timeline.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { obterVestigio, linhaDoTempo, listarLaudos, listarDestinatarios, registrarEvento } from '../lib/data/index.js';
  import { carregarVestigiosComContexto } from '../lib/data/consultas.js';
  import { acoesDaPericia, ESTADOS_DA_PERICIA, PERFIS } from '../lib/policy.js';
  import { sessao } from '../lib/stores/session.js';
  import { formatarDataHora } from '../lib/format.js';

  const JUSTIFICATIVA_MINIMA = 10;

  let { params = {} } = $props();

  const lista = criarCarga(carregarVestigiosComContexto);
  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Tipo' },
    { chave: 'processoId', rotulo: 'Processo' },
    { chave: 'estado', rotulo: 'Estado' },
  ];
  const meus = (vestigios) => vestigios.filter((v) => ESTADOS_DA_PERICIA.includes(v.estado) && v.responsavelId === $sessao.id);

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
      const [vestigio, eventos, laudos, contexto] = await Promise.all([
        obterVestigio(id), linhaDoTempo(id), listarLaudos(id), carregarVestigiosComContexto(),
      ]);
      detalhe = { vestigio, eventos, laudos, pseudonimoDe: contexto.pseudonimoDe };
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
    if (v.estado === 'Recebido') return 0;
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

  async function abrir(acao) {
    acaoAberta = acao;
    texto = destinoId = erroForm = '';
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
      if (!texto.trim()) return { erro: 'Escreva a conclusão do laudo.' };
      return { tipo: 'emitirLaudo', conclusao: texto };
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
  <PageHeader titulo="Perícia" descricao="Vestígios sob a sua custódia: recebidos, em perícia ou periciados." />
  <Card titulo="Meus vestígios" semPadding>
    {#if lista.status === 'carregando'}
      <div class="p-3"><Skeleton linhas={4} /></div>
    {:else if lista.status === 'erro'}
      <div class="p-3"><ErrorState mensagem={lista.erro} ontentar={lista.recarregar} /></div>
    {:else}
      {@const { vestigios, pseudonimoDe } = lista.dados}
      {@const meusVestigios = meus(vestigios)}
      {#if meusVestigios.length === 0}
        <div class="p-3"><EmptyState icone="flask" titulo="Nenhum vestígio para periciar" descricao="Os vestígios que a Central transferir e você receber aparecerão aqui." /></div>
      {:else}
        <DataTable {colunas} linhas={meusVestigios} rotuloTabela="Vestígios sob custódia do perito" moldura={false}>
          {#snippet celula(v, coluna)}
            {#if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />
            {:else if coluna.chave === 'processoId'}{pseudonimoDe(v.processoId)}
            {:else if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span>{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
            {:else}{v[coluna.chave]}{/if}
          {/snippet}
          {#snippet acoes(v)}
            <a href={`#/pericia/${v.id}`} class="inline-flex h-9 items-center gap-2 rounded border border-border bg-surface px-3 text-sm font-medium text-text no-underline hover:bg-surface-2 hover:no-underline"><Icon nome="flask" tamanho={16} />Abrir</a>
          {/snippet}
        </DataTable>
      {/if}
    {/if}
  </Card>
{:else if status === 'carregando'}
  <PageHeader titulo="Perícia" />
  <div class="space-y-4"><Card><Skeleton linhas={4} /></Card><Card><Skeleton linhas={3} /></Card></div>
{:else if status === 'erro'}
  <PageHeader titulo="Perícia" />
  <Card><ErrorState mensagem={erro} ontentar={() => carregarDetalhe(params.id)} /></Card>
{:else}
  {@const { vestigio, eventos, laudos, pseudonimoDe } = detalhe}
  <PageHeader titulo={vestigio.rotuloRE} descricao={`${vestigio.tipo} · ${pseudonimoDe(vestigio.processoId)}`}>
    {#snippet acoes()}{#if vestigio.simulado}<SimuladoBadge />{/if}<StatusBadge estado={vestigio.estado} />{/snippet}
  </PageHeader>

  <div class="space-y-4">
    <Card titulo="Andamento da perícia" descricao="Siga as etapas na ordem. A etapa marcada como «Próxima ação» é a que está liberada para você agora.">
      <ol class="divide-y divide-border border border-border text-sm" aria-label="Etapas da perícia">
        {#each ETAPAS as etapa, i (etapa.titulo)}
          {@const situacao = i < etapaAtual ? 'feita' : i === etapaAtual ? 'atual' : 'pendente'}
          <li class={['flex items-start gap-3 p-3', situacao === 'atual' ? 'border-l-4 border-l-primary bg-surface-2' : 'border-l-4 border-l-transparent']}
              aria-current={situacao === 'atual' ? 'step' : undefined}>
            <span class={['grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
              situacao === 'feita' ? 'bg-success text-white' : situacao === 'atual' ? 'bg-primary text-primary-fg' : 'border border-border text-muted']}>
              {#if situacao === 'feita'}<Icon nome="check" tamanho={14} />{:else}{i + 1}{/if}
            </span>
            <span class="min-w-0 flex-1">
              <span class={['block font-medium', situacao === 'pendente' ? 'text-muted' : 'text-text']}>{etapa.titulo}</span>
              <span class="block text-xs text-muted">{etapa.texto}</span>
            </span>
            <span class={['shrink-0 text-xs font-semibold', situacao === 'feita' ? 'text-success' : situacao === 'atual' ? 'text-primary' : 'text-muted']}>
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

    <Card titulo="Laudos" descricao="Cada versão é registrada sem sobrescrever a anterior (RN05); o texto fica no servidor e só o hash vai ao ledger.">
      {#if laudos.laudos.length === 0}
        <EmptyState icone="clipboard-check" titulo="Nenhum laudo emitido" descricao="O laudo aparece aqui depois que o ledger confirmar a emissão." />
      {:else}
        <ul class="divide-y divide-border border border-border">
          {#each [...laudos.laudos].reverse() as laudo (laudo.versao)}
            <li class="p-2">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span class="text-sm font-semibold">Versão {laudo.versao}</span>
                {#if laudo.vigente}<span class="text-xs font-semibold text-success">Vigente</span>{/if}
                <time class="text-xs text-muted" datetime={laudo.emitidoEm}>{formatarDataHora(laudo.emitidoEm)}</time>
                <button type="button" class="ml-auto text-xs" aria-expanded={laudoAberto === laudo.versao}
                  onclick={() => (laudoAberto = laudoAberto === laudo.versao ? null : laudo.versao)}>
                  {laudoAberto === laudo.versao ? 'Ocultar texto' : 'Ver texto'}
                </button>
              </div>
              <div class="mt-1"><HashDisplay hash={laudo.hashLaudo} rotulo="SHA-256" /></div>
              {#if laudoAberto === laudo.versao}<p class="mt-2 whitespace-pre-wrap break-words border-l-2 border-border pl-2 text-sm">{laudo.conteudo}</p>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </Card>

    <Card titulo="Linha do tempo" descricao={`${eventos.length} evento(s) encadeados por hash.`}>
      <Timeline {eventos} />
    </Card>
  </div>

  <Modal bind:aberto titulo={ROTULO_ACAO[acaoAberta] ?? ''}>
    <form id="form-pericia" onsubmit={confirmar} class="space-y-4" novalidate>
      {#if acaoAberta === 'iniciarPericia'}
        <p class="text-sm text-muted">Iniciar a perícia rompe o lacre do vestígio. O motivo fica registrado no servidor e só o hash dele vai ao ledger.</p>
        <Textarea rotulo="Justificativa do rompimento do lacre" bind:value={texto} obrigatorio erro={erroForm} ajuda="Mínimo de 10 caracteres." />
      {:else if acaoAberta === 'resselar'}
        <p class="text-sm text-muted">Registre o número do novo lacre aplicado depois da perícia. A Central conferirá este número ao receber o vestígio.</p>
        <Input rotulo="Número do novo lacre" bind:value={texto} obrigatorio erro={erroForm} autocomplete="off" placeholder="Ex.: LAC-3001" />
      {:else if acaoAberta === 'emitirLaudo'}
        <p class="text-sm text-muted">O laudo fica registrado com o seu hash. Uma nova versão não apaga a anterior.</p>
        <Textarea rotulo="Conclusão do laudo" bind:value={texto} obrigatorio erro={erroForm} />
      {:else if acaoAberta === 'devolver'}
        <p class="text-sm text-muted">A Central precisa conferir o lacre para receber o vestígio de volta.</p>
        <Select rotulo="Central de destino" opcoes={destinatarios.map((u) => ({ valor: u.id, rotulo: u.nome }))} bind:value={destinoId} obrigatorio erro={erroForm} />
      {/if}
    </form>
    {#snippet rodape()}
      <Button variante="secundaria" desabilitado={executando} onclick={() => (aberto = false)}>Cancelar</Button>
      <Button tipo="submit" form="form-pericia" carregando={executando}>Confirmar</Button>
    {/snippet}
  </Modal>
{/if}
