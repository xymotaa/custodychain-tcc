<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Button from '../lib/ui/Button.svelte';
  import SeletorDeVestigio from '../lib/ui/SeletorDeVestigio.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { registrarEvento, listarMovimentacoes, listarDestinatarios, obterVestigio } from '../lib/data/index.js';
  import { ESTADOS, podeTransitar } from '../lib/domain/estados.js';
  import { ROTULO_PERFIL } from '../lib/policy.js';
  import { rotuloEvento, formatarDataHora, instanteLocalAgora, paraIsoUtc } from '../lib/format.js';
  import { errosDaSaida, saidaNormalizada } from '../lib/domain/transporte.js';
  import { sessao } from '../lib/stores/session.js';

  // Destinos: a própria consulta já aplica a regra de destino único (Delegado e Ministério Público só enviam à Central).
  const destinatarios = criarCarga(listarDestinatarios);
  const historico = criarConsultaPaginada({ buscar: listarMovimentacoes, chave: 'movimentacoes' });

  // Vestígios que o usuário custodia e dos quais pode abrir uma remessa (a lista é buscada no servidor, ao digitar).
  const FILTROS_DA_TRANSFERENCIA = {
    custodiante: 'eu',
    estado: Object.values(ESTADOS).filter((estado) => podeTransitar(estado, ESTADOS.EM_TRANSPORTE)).join(','),
  };

  let vestigioId = $state('');
  let destinoId = $state('');
  let saidaEm = $state(instanteLocalAgora());
  let motorista = $state('');
  let placa = $state('');
  let codigoRastreamento = $state('');
  let rotuloBuscado = $state('');
  let erros = $state({});
  let enviando = $state(false);

  const colunas = [
    { chave: 'em', rotulo: 'Quando' },
    { chave: 'rotuloRE', rotulo: 'Vestígio' },
    { chave: 'tipo', rotulo: 'Movimentação' },
    { chave: 'autorNome', rotulo: 'Registrada por' },
    { chave: 'para', rotulo: 'Resultado' },
  ];

  const opcoesDestino = $derived(
    (destinatarios.dados ?? []).map((u) => ({ valor: u.id, rotulo: `${u.nome} (${ROTULO_PERFIL[u.perfil]})` })),
  );

  const buscarMovimentacoes = (evento) => {
    evento.preventDefault();
    historico.aplicarFiltros({ rotulo: rotuloBuscado });
  };

  function limparBusca() {
    rotuloBuscado = '';
    historico.aplicarFiltros();
  }

  /** Lacre rompido (perícia em curso) exige resselar antes de seguir; a lista do servidor não filtra isso, então confere ao enviar. */
  async function lacreRompidoDo(id) {
    return (await obterVestigio(id)).lacreRompido;
  }

  async function transferir(evento) {
    evento.preventDefault();
    erros = {
      ...(!vestigioId && { vestigioId: 'Selecione o vestígio.' }),
      ...(!destinoId && { destinoId: 'Selecione o destinatário.' }),
      ...(!paraIsoUtc(saidaEm) && { saidaEm: 'Informe a data e a hora de saída.' }),
      ...errosDaSaida({ motorista, placa, codigoRastreamento }),
    };
    if (Object.keys(erros).length) return;
    enviando = true;
    try {
      if (await lacreRompidoDo(vestigioId)) {
        erros = { vestigioId: 'Lacre rompido: resele o vestígio antes de transferi-lo.' };
        return;
      }
      await registrarEvento({
        vestigioId, tipo: 'transferir', destinoId,
        transporte: saidaNormalizada({ saidaEm: paraIsoUtc(saidaEm), motorista, placa, codigoRastreamento }),
      });
      avisar('sucesso', 'Transferência registrada. O destinatário precisa conferir o lacre para concluir.');
      vestigioId = destinoId = motorista = placa = codigoRastreamento = '';
      saidaEm = instanteLocalAgora();
      await historico.recarregar();
    } catch (e) {
      avisar('erro', e.message);
    } finally {
      enviando = false;
    }
  }
</script>

<PageHeader titulo="Movimentações" />

<div class="space-y-4">
  <Card titulo="Transferir vestígio">
    {#if destinatarios.status === 'erro'}
      <ErrorState mensagem={destinatarios.erro} ontentar={destinatarios.recarregar} />
    {:else}
      <form onsubmit={transferir} class="grid grid-cols-1 gap-4 md:grid-cols-3" novalidate>
        <SeletorDeVestigio filtros={FILTROS_DA_TRANSFERENCIA} bind:value={vestigioId} erro={erros.vestigioId} obrigatorio />
        <Input rotulo="Origem (você)" value={$sessao.nome} readonly />
        <Select rotulo="Destino" opcoes={opcoesDestino} bind:value={destinoId} erro={erros.destinoId} obrigatorio />
        <fieldset class="grid grid-cols-1 gap-4 border-t border-border pt-3 md:col-span-3 md:grid-cols-2">
          <legend class="text-sm font-semibold text-text">Dados do transporte</legend>
          <Input rotulo="Data e hora de saída" type="datetime-local" bind:value={saidaEm} max={instanteLocalAgora()} erro={erros.saidaEm} obrigatorio />
          <Input rotulo="Responsável pelo transporte (motorista)" bind:value={motorista} erro={erros.motorista} autocomplete="off" obrigatorio />
          <Input rotulo="Placa do veículo" bind:value={placa} erro={erros.placa} placeholder="ABC1D23" maxlength={8} maiusculas autocomplete="off" obrigatorio />
          <Input rotulo="Código de rastreamento" bind:value={codigoRastreamento} erro={erros.codigoRastreamento} autocomplete="off" maiusculas obrigatorio />
        </fieldset>
        <div class="md:col-span-3"><Button tipo="submit" carregando={enviando} icone="transfer">Registrar transferência</Button></div>
      </form>
    {/if}
  </Card>

  <Card titulo="Buscar movimentações">
    <form onsubmit={buscarMovimentacoes} class="grid grid-cols-1 gap-4 md:grid-cols-3" novalidate>
      <Input rotulo="Rótulo (RE ou RC)" bind:value={rotuloBuscado} autocomplete="off" />
      <div class="flex flex-wrap items-end gap-2">
        <Button tipo="submit" icone="search">Buscar</Button>
        <Button variante="secundaria" onclick={limparBusca}>Limpar filtros</Button>
      </div>
    </form>
  </Card>

  <Card titulo="Histórico de movimentações" semPadding>
    {#if historico.status === 'erro'}
      <div class="p-3"><ErrorState mensagem={historico.erro} ontentar={historico.recarregar} /></div>
    {:else if historico.resposta === null}
      <div class="p-3"><Skeleton linhas={5} /></div>
    {:else if historico.total === 0}
      <div class="p-3"><EmptyState icone="transfer" titulo="Nenhuma movimentação encontrada" descricao="As transferências, recebimentos e recusas aparecerão aqui." /></div>
    {:else}
      <DataTable
        {colunas} linhas={historico.itens} rotuloTabela="Histórico de movimentações" moldura={false}
        total={historico.total} pagina={historico.pagina} porPagina={historico.limite} aoMudarPagina={historico.irParaPagina}
      >
        {#snippet celula(m, coluna)}
          {#if coluna.chave === 'em'}{formatarDataHora(m.em)}
          {:else if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={m.vestigioId} rotulo={m.rotuloRE} /> <span class="text-muted">· {m.tipoVestigio}</span>
          {:else if coluna.chave === 'tipo'}
            {rotuloEvento(m.tipo)}
            {#if m.tipo === 'transferir'}<span class="block text-xs text-muted">{m.origemNome} → {m.destinoNome}</span>{/if}
            {#if m.lacreConferido === false}<span class="block text-xs font-semibold text-rose">Lacre não confere</span>{/if}
            {#if !m.confirmado}<span class="block text-xs text-warning">Aguardando confirmação do ledger</span>{/if}
          {:else if coluna.chave === 'para'}<StatusBadge estado={m.para} />
          {:else}{m[coluna.chave]}{/if}
        {/snippet}
      </DataTable>
    {/if}
  </Card>
</div>
