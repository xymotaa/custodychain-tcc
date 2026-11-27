<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-06 Arquivo (RF26 a RF28): inventário do que está Armazenado, com busca por hash (do vestígio ou do anexo), processo,
     responsável e categoria. Somente leitura. O alerta de prazo de guarda é evolução (fora do escopo). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import { listarAtributos } from '../lib/domain/atributos.js';
  import { LARGURA_ACAO } from '../lib/ui/tabela.js';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { consultarArquivo } from '../lib/data/index.js';
  import { navegar } from '../lib/router.js';

  // Na listagem só o tipo específico (o primeiro campo do catálogo: tipo de arma, de mídia, de aparelho...); o conjunto completo
  // das características fica no Verificador e nos comprovantes.
  const tipoEspecifico = (v) => listarAtributos(v.tipo, v.atributos)[0] ?? null;

  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Tipo' },
    { chave: 'atributos', rotulo: 'Características' },
    { chave: 'pseudonimo', rotulo: 'Processo' },
    { chave: 'responsavelNome', rotulo: 'Responsável' },
    { chave: 'hashVestigio', rotulo: 'Hash do vestígio' },
    { chave: 'anexo', rotulo: 'Anexo' },
    { chave: 'verificar', rotulo: 'Verificação', largura: LARGURA_ACAO },
  ];

  let hash = $state('');
  let processo = $state('');
  let responsavel = $state('');
  let categoria = $state('');
  let pagina = $state(1);
  // Filtros aplicados na última busca: digitar não dispara consulta, só "Buscar".
  let aplicados = $state({});

  const carga = criarCarga(() => consultarArquivo({ ...aplicados, pagina }));

  const opcoesCategoria = $derived((carga.dados?.categorias ?? []).map((c) => ({ valor: c.codigo, rotulo: c.rotulo })));
  const total = $derived(carga.dados?.total ?? 0);
  const limite = $derived(carga.dados?.limite ?? 20);
  const ultimaPagina = $derived(Math.max(1, Math.ceil(total / limite)));

  function buscar(evento) {
    evento.preventDefault();
    aplicados = { hash, processo, responsavel, categoria };
    pagina = 1;
    carga.recarregar();
  }

  function limpar() {
    hash = processo = responsavel = categoria = '';
    aplicados = {};
    pagina = 1;
    carga.recarregar();
  }

  function irParaPagina(nova) {
    pagina = nova;
    carga.recarregar();
  }
</script>

<PageHeader titulo="Arquivo" />

<div class="space-y-4">
  <Card titulo="Buscar no arquivo">
    <form onsubmit={buscar} class="grid grid-cols-1 gap-4 md:grid-cols-2" novalidate>
      <Input rotulo="Hash (SHA-256)" bind:value={hash} placeholder="64 caracteres hexadecimais" autocomplete="off" />
      <Input rotulo="Processo" bind:value={processo} autocomplete="off" />
      <Input rotulo="Responsável" bind:value={responsavel} autocomplete="off" />
      <Select rotulo="Categoria" opcoes={opcoesCategoria} bind:value={categoria} placeholder="Todas" />
      <div class="flex flex-wrap gap-2 md:col-span-2">
        <Button tipo="submit" icone="search">Buscar</Button>
        <Button variante="secundaria" onclick={limpar}>Limpar filtros</Button>
      </div>
    </form>
  </Card>

  <Card titulo="Inventário armazenado" semPadding>
    {#if carga.status === 'carregando'}
      <div class="p-3"><Skeleton linhas={5} /></div>
    {:else if carga.status === 'erro'}
      <div class="p-3"><ErrorState mensagem={carga.erro} ontentar={carga.recarregar} /></div>
    {:else if carga.dados.itens.length === 0}
      <div class="p-3"><EmptyState icone="archive" titulo="Nenhum vestígio armazenado encontrado" descricao="Ajuste os filtros ou limpe a busca." /></div>
    {:else}
      <DataTable {colunas} linhas={carga.dados.itens} porPagina={Math.max(carga.dados.itens.length, 1)} alturaDaJanela={false} rotuloTabela="Vestígios armazenados" moldura={false}>
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'rotuloRE'}<span class="font-mono text-xs">{v.rotuloRE}</span>{#if v.simulado}<span class="ml-2"><SimuladoBadge /></span>{/if}
          {:else if coluna.chave === 'atributos'}
            {#if tipoEspecifico(v)}<span class="text-muted">{tipoEspecifico(v).rotulo}:</span> <span class="font-medium">{tipoEspecifico(v).valor}</span>{:else}<span class="text-muted">Nenhuma</span>{/if}
          {:else if coluna.chave === 'verificar'}<Button icone="shield-check" classe="w-full whitespace-nowrap" onclick={() => navegar(`/verificador/${v.id}`)}>Verificar</Button>
          {:else if coluna.chave === 'hashVestigio'}<HashDisplay hash={v.hashVestigio} />
          {:else if coluna.chave === 'anexo'}
            {#if v.anexo}<span class="inline-flex max-w-full items-center gap-2 align-middle"><HashDisplay hash={v.anexo.sha256} /><span class="max-w-40 truncate text-xs text-muted" title={v.anexo.nome}>{v.anexo.nome}</span></span>{:else}<span class="text-muted">Sem anexo</span>{/if}
          {:else}{v[coluna.chave]}{/if}
        {/snippet}
      </DataTable>
      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted">
        <span>Página {pagina} de {ultimaPagina}</span>
        <div class="flex gap-2">
          <Button tamanho="sm" variante="secundaria" desabilitado={pagina <= 1} onclick={() => irParaPagina(pagina - 1)}>Anterior</Button>
          <Button tamanho="sm" variante="secundaria" desabilitado={pagina >= ultimaPagina} onclick={() => irParaPagina(pagina + 1)}>Próxima</Button>
        </div>
      </div>
    {/if}
  </Card>
</div>
