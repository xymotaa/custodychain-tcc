<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Modal from '../lib/ui/Modal.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Textarea from '../lib/ui/Textarea.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import { LARGURA_ACAO } from '../lib/ui/tabela.js';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import AtributosDoVestigio from '../lib/ui/AtributosDoVestigio.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import Select from '../lib/ui/Select.svelte';
  import { registrarEvento, conferirLacre, pesquisarVestigios } from '../lib/data/index.js';
  import { ESTADOS } from '../lib/domain/estados.js';
  import { formatarDataHora, instanteLocalAgora, paraIsoUtc } from '../lib/format.js';
  import { chegadaNormalizada, errosDaChegada, LIMITE_INTERCORRENCIA } from '../lib/domain/transporte.js';
  import { MOTIVOS_DE_RECUSA, ROTULO_DO_MOTIVO_DE_RECUSA, LIMITE_DO_DETALHAMENTO_DA_RECUSA } from '../lib/domain/vestigio.js';
  import { sessao } from '../lib/stores/session.js';

  // O servidor devolve só o que está em trânsito para o usuário da sessão ("eu"), uma página por vez.
  const consulta = criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', filtros: { transitoPara: 'eu', estado: ESTADOS.EM_TRANSPORTE } });

  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)', ordenavel: true, ordenarPor: 'rotulo' },
    { chave: 'tipo', rotulo: 'Tipo', ordenavel: true },
    { chave: 'origem', rotulo: 'Origem' },
    { chave: 'enviadoEm', rotulo: 'Enviado em' },
    { chave: 'estado', rotulo: 'Estado' },
    { chave: 'aceitar', rotulo: 'Aceitar', largura: '14rem' },
    { chave: 'recusar', rotulo: 'Recusar', largura: LARGURA_ACAO },
  ];

  const DETALHAMENTO_DE_LACRE_DIVERGENTE = 'O lacre informado na conferência não confere com o registrado.';
  const OPCOES_SIM_NAO = [{ valor: 'sim', rotulo: 'Sim' }, { valor: 'nao', rotulo: 'Não' }];

  let dialogo = $state(null); // { modo: 'aceitar' | 'recusar', vestigio }
  let aberto = $state(false);
  let etapa = $state('formulario'); // 'formulario' | 'divergencia' (lacre não confere: pode prosseguir) | 'recusaObrigatoria' (entrada inicial: só recusar)
  let lacreInformado = $state('');
  let chegadaEm = $state(instanteLocalAgora());
  let condicoesAdequadas = $state('sim');
  let houveIntercorrencia = $state('nao');
  let descricaoIntercorrencia = $state('');
  let errosDoTransporte = $state({});
  let motivosEscolhidos = $state([]); // códigos de MOTIVOS_DE_RECUSA; ao menos um é obrigatório
  let detalhamento = $state('');
  let erro = $state('');
  let enviando = $state(false);
  let resultado = $state(null); // último desfecho, mantido visível após a ação

  function abrir(modo, vestigio) {
    dialogo = { modo, vestigio };
    lacreInformado = detalhamento = erro = descricaoIntercorrencia = '';
    motivosEscolhidos = [];
    chegadaEm = instanteLocalAgora();
    condicoesAdequadas = 'sim';
    houveIntercorrencia = 'nao';
    errosDoTransporte = {};
    etapa = 'formulario';
    aberto = true;
  }

  const chegadaDoFormulario = () => chegadaNormalizada({
    chegadaEm: paraIsoUtc(chegadaEm), condicoesAdequadas: condicoesAdequadas === 'sim',
    houveIntercorrencia: houveIntercorrencia === 'sim', descricaoIntercorrencia,
  });

  const alternarMotivo = (motivo) => {
    motivosEscolhidos = motivosEscolhidos.includes(motivo) ? motivosEscolhidos.filter((m) => m !== motivo) : [...motivosEscolhidos, motivo];
  };

  async function registrar(comando) {
    const { modo, vestigio } = dialogo;
    const registro = await registrarEvento(comando);
    resultado = { modo, vestigio, estado: registro.para };
    aberto = false;
    await consulta.recarregar();
  }

  /** O lacre é conferido ANTES de registrar (consulta sem efeito): se não bater, pede confirmação explícita. */
  async function conferirEAceitar() {
    const chegada = chegadaDoFormulario();
    const errosDaChegadaAtual = {
      ...(!chegada.chegadaEm && { chegadaEm: 'Informe a data e a hora da chegada.' }),
      ...(chegada.chegadaEm && new Date(chegada.chegadaEm).getTime() > Date.now() && { chegadaEm: 'A chegada não pode estar no futuro.' }),
      ...errosDaChegada({ houveIntercorrencia: chegada.houveIntercorrencia, descricaoIntercorrencia }),
    };
    errosDoTransporte = errosDaChegadaAtual;
    if (!lacreInformado.trim()) {
      erro = 'Informe o número do lacre conferido.';
      return;
    }
    if (Object.keys(errosDaChegadaAtual).length) return;
    const { confere, podeProsseguir } = await conferirLacre({ vestigioId: dialogo.vestigio.id, lacreInformado });
    if (!confere) {
      etapa = podeProsseguir ? 'divergencia' : 'recusaObrigatoria';
      return;
    }
    await registrarRecebimento();
  }

  const registrarRecebimento = () => registrar({
    vestigioId: dialogo.vestigio.id, tipo: 'receber', lacreInformado, transporte: chegadaDoFormulario(),
  });

  /** Entrada inicial com lacre divergente: leva ao formulário de recusa, com o motivo já descrito no detalhamento (editável). */
  function recusarPorLacreDivergente() {
    const { vestigio } = dialogo;
    abrir('recusar', vestigio);
    detalhamento = DETALHAMENTO_DE_LACRE_DIVERGENTE;
  }

  async function prosseguirMesmoAssim() {
    enviando = true;
    try {
      await registrarRecebimento();
    } catch (e) {
      etapa = 'formulario';
      erro = e.message;
    } finally {
      enviando = false;
    }
  }

  async function confirmar(evento) {
    evento.preventDefault();
    const { modo, vestigio } = dialogo;
    if (modo === 'recusar' && motivosEscolhidos.length === 0) {
      erro = 'Marque ao menos um motivo da recusa.';
      return;
    }
    erro = '';
    enviando = true;
    try {
      if (modo === 'aceitar') await conferirEAceitar();
      else await registrar({ vestigioId: vestigio.id, tipo: 'recusar', motivos: motivosEscolhidos, ...(detalhamento.trim() && { detalhamento }) });
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }
</script>

<PageHeader titulo="Recebimento" />

<div class="space-y-4">
  {#if resultado}
    {@const comprometida = resultado.estado === ESTADOS.CUSTODIA_COMPROMETIDA}
    {@const recusado = resultado.modo === 'recusar'}
    <div role={comprometida ? 'alert' : 'status'} class={['flex items-start gap-2 rounded-md border border-l-4 border-border bg-surface p-3', comprometida ? 'border-l-danger' : 'border-l-success']}>
      <span class={comprometida ? 'text-danger' : 'text-success'}><Icon nome={comprometida ? 'shield-alert' : 'check'} tamanho={18} /></span>
      <div class="min-w-0 text-sm">
        <p class="font-semibold text-text">
          {#if comprometida}Divergência de lacre: custódia comprometida.
          {:else if recusado}Recebimento recusado e item devolvido ao responsável anterior.
          {:else}Recebimento concluído: lacre conferido.{/if}
        </p>
        <p class="mt-1 text-muted">
          {resultado.vestigio.rotuloRE} agora está <StatusBadge estado={resultado.estado} />
          {#if comprometida} A divergência foi registrada na linha do tempo e não será revertida automaticamente (RN21).{/if}
        </p>
      </div>
    </div>
  {/if}

  <Card titulo="Itens em trânsito para você" contagem={consulta.totalCarregado} semPadding>
    {#if consulta.status === 'erro'}
      <div class="p-4"><ErrorState mensagem={consulta.erro} ontentar={consulta.recarregar} /></div>
    {:else if consulta.resposta === null}
      <div class="p-4"><Skeleton linhas={4} /></div>
    {:else if consulta.total === 0}
      <div class="p-4"><EmptyState icone="inbox" titulo="Nenhum item em trânsito para você" descricao="Quando alguém transferir um vestígio a você, ele aparecerá aqui." /></div>
    {:else}
      <DataTable
        {colunas} linhas={consulta.itens} rotuloTabela="Itens em trânsito" moldura={false}
        total={consulta.total} pagina={consulta.pagina} porPagina={consulta.limite} aoMudarPagina={consulta.irParaPagina}
        ordenacao={consulta.ordenacao} aoOrdenar={consulta.ordenar}
      >
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'origem'}{v.transferencia.origemNome}
          {:else if coluna.chave === 'enviadoEm'}{formatarDataHora(v.transferencia.em)}
          {:else if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
          {:else if coluna.chave === 'aceitar'}<Button tamanho="sm" icone="check" classe="w-full whitespace-nowrap" onclick={() => abrir('aceitar', v)}>Conferir e aceitar</Button>
          {:else if coluna.chave === 'recusar'}<Button tamanho="sm" variante="perigo" classe="w-full" onclick={() => abrir('recusar', v)}>Recusar</Button>
          {:else if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} />
          {:else}{v[coluna.chave]}{/if}
        {/snippet}
      </DataTable>
    {/if}
  </Card>
</div>

<Modal bind:aberto titulo={dialogo?.modo === 'recusar' ? 'Recusar recebimento' : etapa === 'divergencia' || etapa === 'recusaObrigatoria' ? 'Lacre não confere' : 'Conferir lacre e aceitar'}>
  {#if dialogo}
    {#if etapa === 'recusaObrigatoria'}
      <div role="alert" class="flex items-start gap-2 rounded-md border border-l-4 border-border border-l-danger bg-surface p-3">
        <span class="text-danger"><Icon nome="shield-alert" tamanho={18} /></span>
        <p class="text-sm text-text">O lacre informado não confere com o registrado. Na chegada inicial do vestígio o recebimento não pode prosseguir: recuse a remessa, que volta ao responsável de origem. Se foi erro de digitação, corrija o número.</p>
      </div>
    {:else if etapa === 'divergencia'}
      <div role="alert" class="flex items-start gap-2 rounded-md border border-l-4 border-border border-l-rose bg-surface p-3">
        <span class="text-rose"><Icon nome="shield-alert" tamanho={18} /></span>
        <p class="text-sm text-text">O lacre informado não confere com o registrado. Corrija se foi erro de digitação. Prosseguir mesmo assim torna a custódia comprometida.</p>
      </div>
    {:else}
      <form id="form-recebimento" onsubmit={confirmar} class="space-y-4" novalidate>
        <div class="text-sm">
          <AtributosDoVestigio tipo={dialogo.vestigio.tipo} atributos={dialogo.vestigio.atributos} inicio={[{ rotulo: 'Rótulo (RE)', valor: dialogo.vestigio.rotuloRE, mono: true }, { rotulo: 'Tipo', valor: dialogo.vestigio.tipo }]} extras={dialogo.vestigio.descricao ? [{ rotulo: 'Descrição', valor: dialogo.vestigio.descricao }] : []} />
        </div>
        {#if dialogo.modo === 'aceitar'}
          <Input rotulo="Número do lacre conferido" maiusculas bind:value={lacreInformado} autocomplete="off" obrigatorio {erro} />
          <fieldset class="space-y-3 border-t border-border pt-3">
            <legend class="text-sm font-semibold text-text">Dados da chegada (transporte)</legend>
            <Input rotulo="Data e hora de chegada" type="datetime-local" bind:value={chegadaEm} max={instanteLocalAgora()} erro={errosDoTransporte.chegadaEm} obrigatorio />
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select rotulo="Condições adequadas?" opcoes={OPCOES_SIM_NAO} bind:value={condicoesAdequadas} />
              <Select rotulo="Houve intercorrência?" opcoes={OPCOES_SIM_NAO} bind:value={houveIntercorrencia} />
            </div>
            {#if houveIntercorrencia === 'sim'}
              <Textarea rotulo="Descrição da intercorrência (opcional)" bind:value={descricaoIntercorrencia} linhas={2} maxlength={LIMITE_INTERCORRENCIA} erro={errosDoTransporte.descricaoIntercorrencia} />
            {/if}
          </fieldset>
        {:else}
          <fieldset class="space-y-2">
            <legend class="text-sm font-medium text-text">Motivos da recusa <span class="text-danger" aria-hidden="true">*</span></legend>
            {#each MOTIVOS_DE_RECUSA as motivo (motivo)}
              <label class="flex items-start gap-2 text-sm text-text">
                <input type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={motivosEscolhidos.includes(motivo)} onchange={() => alternarMotivo(motivo)} />
                <span>{ROTULO_DO_MOTIVO_DE_RECUSA[motivo]}</span>
              </label>
            {/each}
            {#if erro}<p role="alert" class="text-sm font-medium text-danger">{erro}</p>{/if}
          </fieldset>
          <Textarea rotulo="Detalhamento (opcional)" bind:value={detalhamento} linhas={3} maxlength={LIMITE_DO_DETALHAMENTO_DA_RECUSA} />
        {/if}
      </form>
    {/if}
  {/if}
  {#snippet rodape()}
    {#if etapa === 'recusaObrigatoria'}
      <Button variante="secundaria" desabilitado={enviando} onclick={() => (etapa = 'formulario')}>Corrigir</Button>
      <Button variante="perigo" onclick={recusarPorLacreDivergente}>Recusar remessa</Button>
    {:else if etapa === 'divergencia'}
      <Button variante="secundaria" desabilitado={enviando} onclick={() => (etapa = 'formulario')}>Corrigir</Button>
      <Button variante="secundaria" classe="border-rose text-rose" carregando={enviando} onclick={prosseguirMesmoAssim}>Prosseguir mesmo assim</Button>
    {:else}
      <Button variante="secundaria" desabilitado={enviando} onclick={() => (aberto = false)}>Cancelar</Button>
      <Button tipo="submit" form="form-recebimento" variante={dialogo?.modo === 'recusar' ? 'perigo' : 'primaria'} carregando={enviando}>
        {dialogo?.modo === 'recusar' ? 'Confirmar recusa' : 'Confirmar recebimento'}
      </Button>
    {/if}
  {/snippet}
</Modal>
