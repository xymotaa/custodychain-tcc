<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-02 Painel: contadores e pendências vêm do servidor (obterPainel); a lista de vestígios é paginada e ordenada no servidor.
     Quem é sujeito a vínculo (Externo e Delegado) também vê "Seus vínculos" (R-07). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import ProcedimentoNaCelula from '../lib/ui/ProcedimentoNaCelula.svelte';
  import MarcaNaoConformidade from '../lib/ui/MarcaNaoConformidade.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import { LARGURA_ACAO } from '../lib/ui/tabela.js';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { obterPainel, pesquisarVestigios, listarMeusVinculos } from '../lib/data/index.js';
  import { ESTADOS, ROTULO_ESTADO } from '../lib/domain/estados.js';
  import { CATEGORIA_DO_TIPO } from '../lib/domain/vestigio.js';
  import { podeUsuario, sujeitoAVinculo, destinacaoAutorizada } from '../lib/policy.js';
  import { sessao } from '../lib/stores/session.js';
  import { rotuloAncoragem, procedimentoDoVestigio } from '../lib/format.js';

  const limitadoPorVinculo = $derived(sujeitoAVinculo($sessao));
  const podeVerificar = $derived(podeUsuario($sessao, 'verificar'));

  const painel = criarCarga(obterPainel);
  const vinculos = criarCarga(() => (sujeitoAVinculo($sessao) ? listarMeusVinculos() : Promise.resolve(null)));
  const consulta = criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios' });

  // O cartão de contagem reaproveita o texto da marca; só ela interessa, então o vestígio de exemplo é fixo.
  const VESTIGIO_COM_MARCA = { custodiaComprometida: true, estado: ESTADOS.ARMAZENADO };

  const opcoesDeEstado = Object.values(ESTADOS).map((estado) => ({ valor: estado, rotulo: ROTULO_ESTADO[estado] }));
  const opcoesDeTipo = [...new Map(Object.entries(CATEGORIA_DO_TIPO).map(([descricao, codigo]) => [codigo, { valor: codigo, rotulo: descricao }])).values()]
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));

  let rotulo = $state('');
  let procedimento = $state('');
  let responsavel = $state('');
  let estado = $state('');
  let categoria = $state('');

  const buscar = (evento) => {
    evento.preventDefault();
    consulta.aplicarFiltros({ rotulo, procedimento, responsavel, estado, categoria });
  };

  function limpar() {
    rotulo = procedimento = responsavel = estado = categoria = '';
    consulta.aplicarFiltros();
  }

  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)', ordenavel: true, ordenarPor: 'rotulo' },
    { chave: 'tipo', rotulo: 'Tipo', ordenavel: true },
    { chave: 'procedimento', rotulo: 'Processo/Procedimento', ordenavel: true },
    { chave: 'estado', rotulo: 'Estado', ordenavel: true },
    { chave: 'responsavelNome', rotulo: 'Responsável' },
    { chave: 'simulado', rotulo: 'Origem' },
  ];
  const colunasPendencias = [
    { chave: 'rotulo', rotulo: 'Pendência' },
    { chave: 'quantidade', rotulo: 'Quantidade', largura: '7rem' },
    { chave: 'abrir', rotulo: 'Ação', largura: '8rem' },
  ];
  const colunasVinculos = [
    { chave: 'procedimento', rotulo: 'Processo/Procedimento' },
    { chave: 'situacao', rotulo: 'Situação' },
  ];
  const colunaVerificar = { chave: 'verificar', rotulo: 'Verificação', largura: LARGURA_ACAO };

  // A tabela de vínculos precisa de um `id` por linha: o do procedimento.
  const linhasDeVinculos = $derived((vinculos.dados?.vinculos ?? []).map((v) => ({ ...v, id: v.processo.id })));

  const situacaoDoVinculo = (v) => (v.situacao === 'VENCIDO'
    ? `vencido em ${new Date(v.validaAte).toLocaleDateString('pt-BR')}`
    : `vigente, ${v.vestigios === 0 ? 'sem vestígios' : `${v.vestigios} ${v.vestigios === 1 ? 'vestígio' : 'vestígios'}`}`);
</script>

<PageHeader titulo="Painel" />

{#if painel.status === 'carregando'}
  <Card titulo="Carregando"><Skeleton linhas={4} /></Card>
{:else if painel.status === 'erro'}
  <Card><ErrorState mensagem={painel.erro} ontentar={painel.recarregar} /></Card>
{:else}
  {@const { porEstado, comprometidos, pendencias, procedimentosVisiveis } = painel.dados}
  {@const comPendencia = pendencias.filter((p) => p.quantidade > 0)}
  {@const semProcedimentoVisivel = limitadoPorVinculo && procedimentosVisiveis === 0}
  <div class="space-y-4">
    {#if limitadoPorVinculo}
      <Card titulo="Seus vínculos" semPadding={linhasDeVinculos.length > 0}>
        {#if vinculos.status === 'carregando'}
          <Skeleton linhas={2} />
        {:else if vinculos.status === 'erro'}
          <ErrorState mensagem={vinculos.erro} ontentar={vinculos.recarregar} />
        {:else if linhasDeVinculos.length === 0}
          <EmptyState icone="lock" titulo="Nenhum procedimento vinculado" descricao="Solicite o vínculo ao administrador. Você só enxerga os procedimentos aos quais está vinculado." />
        {:else}
          <DataTable colunas={colunasVinculos} linhas={linhasDeVinculos} rotuloTabela="Seus vínculos" moldura={false} alturaDaJanela={false} porPagina={linhasDeVinculos.length}>
            {#snippet celula(v, coluna)}
              {#if coluna.chave === 'procedimento'}<ProcedimentoNaCelula procedimento={v.processo} />
              {:else}<span class={v.situacao === 'VENCIDO' ? 'text-warning' : undefined}>{situacaoDoVinculo(v)}</span>{/if}
            {/snippet}
          </DataTable>
        {/if}
      </Card>
    {/if}

    <!-- Sem procedimento visível, o restante do Painel só teria zeros. -->
    {#if !semProcedimentoVisivel}
      <Card titulo="Pendências do seu perfil" semPadding>
        {#if comPendencia.length === 0}
          <div class="p-3"><EmptyState icone="check" titulo="Nenhuma pendência" descricao="Não há itens aguardando ação do seu perfil neste momento." /></div>
        {:else}
          <DataTable colunas={colunasPendencias} linhas={comPendencia} chave="codigo" rotuloTabela="Pendências do seu perfil" moldura={false} alturaDaJanela={false} porPagina={comPendencia.length}>
            {#snippet celula(pendencia, coluna)}
              {#if coluna.chave === 'quantidade'}<span class="font-semibold tabular-nums">{pendencia.quantidade}</span>
              {:else if coluna.chave === 'abrir'}<Button classe="w-full" href={`#${pendencia.caminho}`}>Abrir</Button>
              {:else}{pendencia.rotulo}{/if}
            {/snippet}
          </DataTable>
        {/if}
      </Card>

      <Card titulo="Vestígios por estado" semPadding>
        <ul class="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 lg:grid-cols-5" aria-label="Quantidade de vestígios por estado">
          {#each Object.values(ESTADOS) as estadoDoCartao (estadoDoCartao)}
            <li class="flex items-center justify-between gap-2 bg-surface px-3 py-2.5">
              <StatusBadge estado={estadoDoCartao} />
              <span class="text-lg font-semibold tabular-nums">{porEstado[estadoDoCartao] ?? 0}</span>
            </li>
          {/each}
          <li class="flex items-center justify-between gap-2 bg-surface px-3 py-2.5">
            <MarcaNaoConformidade vestigio={VESTIGIO_COM_MARCA} />
            <span class="text-lg font-semibold tabular-nums">{comprometidos}</span>
          </li>
        </ul>
      </Card>

      <Card titulo="Buscar vestígios">
        <form onsubmit={buscar} class="grid grid-cols-1 gap-4 md:grid-cols-3" novalidate>
          <Input rotulo="Rótulo (RE ou RC)" bind:value={rotulo} autocomplete="off" />
          <Input rotulo="Processo/Procedimento" bind:value={procedimento} autocomplete="off" />
          <Input rotulo="Responsável" bind:value={responsavel} autocomplete="off" />
          <Select rotulo="Estado" opcoes={opcoesDeEstado} bind:value={estado} placeholder="Todos" />
          <Select rotulo="Tipo" opcoes={opcoesDeTipo} bind:value={categoria} placeholder="Todos" />
          <div class="flex flex-wrap items-end gap-2">
            <Button tipo="submit" icone="search">Buscar</Button>
            <Button variante="secundaria" onclick={limpar}>Limpar filtros</Button>
          </div>
        </form>
      </Card>

      <Card titulo="Vestígios registrados" semPadding>
        {#if consulta.status === 'erro'}
          <div class="p-3"><ErrorState mensagem={consulta.erro} ontentar={consulta.recarregar} /></div>
        {:else if consulta.resposta === null}
          <div class="p-3"><Skeleton linhas={4} /></div>
        {:else if consulta.total === 0}
          <div class="p-3"><EmptyState titulo="Nenhum vestígio encontrado" descricao="Ajuste os filtros ou limpe a busca." /></div>
        {:else}
          <DataTable
            colunas={podeVerificar ? [...colunas, colunaVerificar] : colunas} linhas={consulta.itens} chave="id" rotuloTabela="Vestígios registrados" moldura={false}
            total={consulta.total} pagina={consulta.pagina} porPagina={consulta.limite} aoMudarPagina={consulta.irParaPagina}
            ordenacao={consulta.ordenacao} aoOrdenar={consulta.ordenar}
          >
            {#snippet celula(v, coluna)}
              {#if coluna.chave === 'estado'}<StatusBadge estado={v.estado} />{#if destinacaoAutorizada(v)}<span class="ml-2 whitespace-nowrap text-xs text-warning" title="A autoridade determinou a destinação; a Central ainda vai executá-la.">Destinação autorizada</span>{/if}
              {:else if coluna.chave === 'procedimento'}<ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} />
              {:else if coluna.chave === 'simulado'}{#if v.simulado}<SimuladoBadge />{:else}{rotuloAncoragem(v.ancoragem)}{/if}
              {:else if coluna.chave === 'verificar'}<Button classe="w-full" href={`#/verificador/${v.id}`}>Verificar</Button>
              {:else if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} />
              {:else}{v[coluna.chave]}{/if}
            {/snippet}
          </DataTable>
        {/if}
      </Card>
    {/if}
  </div>
{/if}
