<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-02 Painel: contadores e pendências vêm do servidor (obterPainel); a lista de vestígios é paginada e ordenada no servidor.
     Quem é sujeito a vínculo (Externo e Delegado) também vê "Seus vínculos" (R-07).
     Ordem: Seus vínculos, faixa de contadores por estado, Pendências e a lista (campos de pesquisa sempre visíveis). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import BarraDeLista from '../lib/ui/BarraDeLista.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import ProcedimentoNaCelula from '../lib/ui/ProcedimentoNaCelula.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import { VISUAL_ESTADO } from '../lib/ui/estadoVisual.js';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { obterPainel, pesquisarVestigios, listarMeusVinculos } from '../lib/data/index.js';
  import { ESTADOS, ROTULO_ESTADO } from '../lib/domain/estados.js';
  import { CATEGORIA_DO_TIPO } from '../lib/domain/vestigio.js';
  import { podeUsuario, sujeitoAVinculo, destinacaoAutorizada, ROTULO_PROCEDIMENTO } from '../lib/policy.js';
  import { sessao } from '../lib/stores/session.js';
  import { rotuloAncoragem } from '../lib/format.js';

  const limitadoPorVinculo = $derived(sujeitoAVinculo($sessao));
  const podeVerificar = $derived(podeUsuario($sessao, 'verificar'));

  const painel = criarCarga(obterPainel);
  const vinculos = criarCarga(() => (sujeitoAVinculo($sessao) ? listarMeusVinculos() : Promise.resolve(null)));
  const consulta = criarConsultaPaginada({ buscar: pesquisarVestigios, chave: 'vestigios', limite: 6 }); // 6 por página, altura fixa

  // Faixa de contadores: os 9 estados e, em 10º, a marca persistente de não conformidade de lacre (R-06).
  const contadores = (porEstado, comprometidos) => [
    ...Object.values(ESTADOS).map((e) => ({ chave: e, rotulo: ROTULO_ESTADO[e], valor: porEstado[e] ?? 0, ...VISUAL_ESTADO[e] })),
    { chave: 'naoConformidade', rotulo: 'Não conformidade de lacre', valor: comprometidos, classe: 'bg-danger-bg text-danger', icone: 'shield-alert' },
  ];

  // Só a cor do ícone (as classes `text-*` já existem literais em estadoVisual.js); o quadrado tingido saiu.
  const semFundo = (classe) => classe.split(' ').filter((c) => !c.startsWith('bg-')).join(' ');

  const opcoesDeEstado = Object.values(ESTADOS).map((e) => ({ valor: e, rotulo: ROTULO_ESTADO[e] }));
  const opcoesDeTipo = [...new Map(Object.entries(CATEGORIA_DO_TIPO).map(([descricao, codigo]) => [codigo, { valor: codigo, rotulo: descricao }])).values()]
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));

  let rotulo = $state('');
  let procedimento = $state('');
  let responsavel = $state('');
  let estado = $state('');
  let categoria = $state('');

  const buscar = () => consulta.aplicarFiltros({ rotulo, procedimento, responsavel, estado, categoria });

  // O Estado aplica na hora; o resto continua com os filtros já aplicados (a busca digitada espera o Buscar).
  function escolherEstado(novo) {
    estado = novo;
    consulta.aplicarFiltros({ ...consulta.filtros, estado: novo });
  }

  function limpar() {
    rotulo = procedimento = responsavel = estado = categoria = '';
    consulta.aplicarFiltros();
  }

  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)', ordenavel: true, ordenarPor: 'rotulo' },
    { chave: 'tipo', rotulo: 'Vestígio', ordenavel: true },
    // Procedimento em três colunas (número, tipo e caso). Em telas médias (abaixo de 1280px), Tipo, Caso e Responsável se
    // escondem para a tabela caber sem rolar para o lado; o caso continua pesquisável no filtro.
    { chave: 'procedimentoNumero', rotulo: 'Procedimento', ordenavel: true, ordenarPor: 'procedimento' },
    { chave: 'procedimentoTipo', rotulo: 'Tipo', classe: 'hidden xl:table-cell' },
    { chave: 'procedimentoNome', rotulo: 'Caso', classe: 'hidden xl:table-cell' },
    { chave: 'estado', rotulo: 'Estado', ordenavel: true },
    { chave: 'responsavelNome', rotulo: 'Responsável', classe: 'hidden xl:table-cell' },
  ];
  const colunasPendencias = [
    { chave: 'rotulo', rotulo: 'Pendência' },
    { chave: 'quantidade', rotulo: 'Quantidade', largura: '7rem' },
    { chave: 'abrir', rotulo: 'Ação', largura: '8rem' },
  ];
  const colunasVinculos = [
    { chave: 'procedimento', rotulo: 'Procedimento' },
    { chave: 'situacao', rotulo: 'Situação' },
  ];
  // Coluna estreita e sem título: o botão já diz o que faz (lista minimalista).
  const colunaVerificar = { chave: 'verificar', rotulo: 'Ações', largura: '7.5rem' };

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
      <section aria-labelledby="titulo-contadores">
        <h2 id="titulo-contadores" class="sr-only">Vestígios por estado</h2>
        <ul class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
          {#each contadores(porEstado, comprometidos) as contador (contador.chave)}
            <li class="flex items-center gap-2.5 bg-surface px-3 py-2" title={contador.rotulo}>
              <span class={['shrink-0', semFundo(contador.classe)]} aria-hidden="true"><Icon nome={contador.icone} tamanho={18} /></span>
              <span class="min-w-0 flex-1 truncate text-apoio text-muted">{contador.rotulo}</span>
              <span class="text-lg font-semibold tabular-nums text-text">{contador.valor}</span>
            </li>
          {/each}
        </ul>
      </section>

      <Card titulo="Pendências do seu perfil" semPadding>
        <!-- Altura fixa: o card não muda de tamanho com a quantidade de pendências; se passar, rola por dentro. -->
        <div class="h-64 overflow-y-auto">
        {#if comPendencia.length === 0}
          <p class="flex h-full items-center justify-center p-4 text-sm text-muted">Nenhuma pendência.</p>
        {:else}
          <DataTable colunas={colunasPendencias} linhas={comPendencia} chave="codigo" rotuloTabela="Pendências do seu perfil" moldura={false} alturaDaJanela={false} porPagina={comPendencia.length}>
            {#snippet celula(pendencia, coluna)}
              {#if coluna.chave === 'quantidade'}<span class="font-semibold tabular-nums">{pendencia.quantidade}</span>
              {:else if coluna.chave === 'abrir'}<Button classe="w-full" href={`#${pendencia.caminho}`}>Abrir</Button>
              {:else}{pendencia.rotulo}{/if}
            {/snippet}
          </DataTable>
        {/if}
        </div>
      </Card>

      <Card titulo="Vestígios registrados" contagem={consulta.totalCarregado} semPadding>
        <BarraDeLista rotuloDaBusca="Rótulo (RE ou RC)" bind:busca={rotulo} onbuscar={buscar} onlimpar={limpar}>
          {#snippet extras()}<Select rotulo="Estado" opcoes={opcoesDeEstado} bind:value={estado} placeholder="Todos os estados" onchange={(e) => escolherEstado(e.currentTarget.value)} />{/snippet}
          {#snippet filtros()}
            <Input rotulo="Procedimento" bind:value={procedimento} autocomplete="off" />
            <Input rotulo="Responsável" bind:value={responsavel} autocomplete="off" />
            <Select rotulo="Tipo" opcoes={opcoesDeTipo} bind:value={categoria} placeholder="Todos" />
          {/snippet}
        </BarraDeLista>
        {#if consulta.status === 'erro'}
          <div class="p-4"><ErrorState mensagem={consulta.erro} ontentar={consulta.recarregar} /></div>
        {:else if consulta.resposta === null}
          <div class="p-4"><Skeleton linhas={4} /></div>
        {:else if consulta.total === 0}
          <div class="p-4"><EmptyState titulo="Nenhum vestígio encontrado" descricao="Ajuste os filtros ou limpe a busca." /></div>
        {:else}
          <DataTable
            colunas={podeVerificar ? [...colunas, colunaVerificar] : colunas} linhas={consulta.itens} chave="id" rotuloTabela="Vestígios registrados" moldura={false} alturaDaJanela={false}
            total={consulta.total} pagina={consulta.pagina} porPagina={consulta.limite} aoMudarPagina={consulta.irParaPagina}
            ordenacao={consulta.ordenacao} aoOrdenar={consulta.ordenar}
          >
            {#snippet celula(v, coluna)}
              {#if coluna.chave === 'estado'}
                <StatusBadge estado={v.estado} />
                <!-- Origem fora de coluna própria: só aparece quando foge do normal (ainda não ancorado no ledger, ou falha). -->
                {#if !v.simulado && v.ancoragem && v.ancoragem !== 'ANCORADO'}<span class="block text-xs text-muted">{rotuloAncoragem(v.ancoragem)}</span>{/if}
                {#if destinacaoAutorizada(v)}<span class="block text-xs text-warning" title="A autoridade determinou a destinação; a Central ainda vai executá-la.">Destinação autorizada</span>{/if}
              {:else if coluna.chave === 'procedimentoNumero'}<span class="whitespace-nowrap">{v.procedimentoNumero || '—'}</span>
              {:else if coluna.chave === 'procedimentoTipo'}{ROTULO_PROCEDIMENTO[v.procedimentoTipo] ?? v.procedimentoTipo ?? '—'}
              {:else if coluna.chave === 'procedimentoNome'}<span class="whitespace-nowrap text-muted">{v.procedimentoNome || '—'}</span>
              {:else if coluna.chave === 'verificar'}<Button classe="w-full" href={`#/verificador/${v.id}`} aria-label="Verificar {v.rotuloRE}">Verificar</Button>
              {:else if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
              {:else if coluna.chave === 'responsavelNome' || coluna.chave === 'tipo'}<span class="whitespace-nowrap">{v[coluna.chave]}</span>
              {:else}{v[coluna.chave]}{/if}
            {/snippet}
          </DataTable>
        {/if}
      </Card>
    {/if}
  </div>
{/if}
