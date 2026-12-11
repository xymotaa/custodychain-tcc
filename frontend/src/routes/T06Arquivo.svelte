<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-06 Arquivo (RF26 a RF28, R-01): inventário do que está Armazenado, com busca por rótulo (RE completo ou trecho), processo/procedimento
     (número ou nome), hash (do vestígio ou do anexo), responsável, categoria, lacre (número exato) e período da coleta. Filtros, ordenação
     e página no servidor; a busca roda ao confirmar. Somente leitura. O alerta de prazo de guarda é evolução (fora do escopo). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import ListaVaziaComVinculo from '../lib/ui/ListaVaziaComVinculo.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import ProcedimentoNaCelula from '../lib/ui/ProcedimentoNaCelula.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import { listarAtributos } from '../lib/domain/atributos.js';
  import { LARGURA_ACAO } from '../lib/ui/tabela.js';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { consultarArquivo } from '../lib/data/index.js';
  import { procedimentoDoVestigio, paraIsoUtc } from '../lib/format.js';
  import { navegar } from '../lib/router.js';

  // Na listagem só o tipo específico (o primeiro campo do catálogo: tipo de arma, de mídia, de aparelho...); o conjunto completo
  // das características fica no Verificador e nos comprovantes.
  const tipoEspecifico = (v) => listarAtributos(v.tipo, v.atributos)[0] ?? null;

  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)', ordenavel: true, ordenarPor: 'rotulo' },
    { chave: 'tipo', rotulo: 'Tipo', ordenavel: true },
    { chave: 'atributos', rotulo: 'Características' },
    { chave: 'procedimento', rotulo: 'Processo/Procedimento', ordenavel: true },
    { chave: 'responsavelNome', rotulo: 'Responsável' },
    { chave: 'hashVestigio', rotulo: 'Hash do vestígio' },
    { chave: 'anexo', rotulo: 'Anexo' },
    { chave: 'verificar', rotulo: 'Verificação', largura: LARGURA_ACAO },
  ];

  let rotulo = $state('');
  let procedimento = $state('');
  let hash = $state('');
  let responsavel = $state('');
  let categoria = $state('');
  let lacre = $state('');
  let coletaDe = $state('');
  let coletaAte = $state('');

  // O Arquivo lista do mais recente para o mais antigo (padrão do contrato).
  const consulta = criarConsultaPaginada({ buscar: consultarArquivo, chave: 'itens', ordenacao: { ordenarPor: 'cadastro', direcao: 'desc' } });

  const opcoesCategoria = $derived((consulta.resposta?.categorias ?? []).map((c) => ({ valor: c.codigo, rotulo: c.rotulo })));
  const filtrado = $derived(Object.keys(consulta.filtros).length > 0);
  const primeiraCarga = $derived(consulta.status === 'carregando' && consulta.resposta === null);

  // Só preenchidos entram: o que está em branco não vira parâmetro. A data vai do começo ao fim do dia no fuso do navegador.
  function filtrosDigitados() {
    const digitados = {
      rotulo, procedimento, hash, responsavel, categoria, lacre,
      coletaDe: coletaDe && paraIsoUtc(`${coletaDe}T00:00:00`), coletaAte: coletaAte && paraIsoUtc(`${coletaAte}T23:59:59.999`),
    };
    return Object.fromEntries(Object.entries(digitados).filter(([, valor]) => String(valor).trim() !== ''));
  }

  function buscar(evento) {
    evento.preventDefault();
    consulta.aplicarFiltros(filtrosDigitados());
  }

  function limpar() {
    rotulo = procedimento = hash = responsavel = categoria = lacre = coletaDe = coletaAte = '';
    consulta.aplicarFiltros({});
  }
</script>

<PageHeader titulo="Arquivo" />

<div class="space-y-4">
  <Card titulo="Buscar no arquivo">
    <form onsubmit={buscar} class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" novalidate>
      <Input rotulo="Rótulo (RE)" bind:value={rotulo} placeholder="RE-2026-0016 ou 0016" autocomplete="off" />
      <Input rotulo="Processo/Procedimento" bind:value={procedimento} autocomplete="off" />
      <Input rotulo="Hash (SHA-256)" bind:value={hash} maxlength={64} placeholder="64 caracteres hexadecimais" autocomplete="off" />
      <Input rotulo="Responsável" bind:value={responsavel} autocomplete="off" />
      <Select rotulo="Categoria" opcoes={opcoesCategoria} bind:value={categoria} placeholder="Todas" />
      <Input rotulo="Lacre (número exato)" bind:value={lacre} autocomplete="off" />
      <Input rotulo="Coleta de" type="date" bind:value={coletaDe} />
      <Input rotulo="Coleta até" type="date" bind:value={coletaAte} />
      <div class="flex flex-wrap gap-2 md:col-span-2 xl:col-span-4">
        <Button tipo="submit" icone="search">Buscar</Button>
        <Button variante="secundaria" onclick={limpar}>Limpar filtros</Button>
      </div>
    </form>
  </Card>

  <Card titulo="Inventário armazenado" semPadding>
    {#if primeiraCarga}
      <div class="p-3"><Skeleton linhas={5} /></div>
    {:else if consulta.status === 'erro'}
      <div class="p-3"><ErrorState mensagem={consulta.erro} ontentar={consulta.recarregar} /></div>
    {:else if consulta.itens.length === 0}
      <div class="p-3">
        <ListaVaziaComVinculo icone="archive" titulo="Nenhum vestígio armazenado encontrado" descricao="Ajuste os filtros ou limpe a busca." objeto="vestígios armazenados" {filtrado} />
      </div>
    {:else}
      <DataTable
        {colunas} linhas={consulta.itens} total={consulta.total} pagina={consulta.pagina} porPagina={consulta.limite}
        aoMudarPagina={consulta.irParaPagina} ordenacao={consulta.ordenacao} aoOrdenar={consulta.ordenar}
        rotuloTabela="Vestígios armazenados" moldura={false}
      >
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
          {:else if coluna.chave === 'atributos'}
            {#if tipoEspecifico(v)}<span class="text-muted">{tipoEspecifico(v).rotulo}:</span> <span class="font-medium">{tipoEspecifico(v).valor}</span>{:else}<span class="text-muted">Nenhuma</span>{/if}
          {:else if coluna.chave === 'procedimento'}<ProcedimentoNaCelula procedimento={procedimentoDoVestigio(v)} />
          {:else if coluna.chave === 'verificar'}<Button icone="shield-check" classe="w-full whitespace-nowrap" onclick={() => navegar(`/verificador/${v.id}`)}>Verificar</Button>
          {:else if coluna.chave === 'hashVestigio'}<HashDisplay hash={v.hashVestigio} />
          {:else if coluna.chave === 'anexo'}
            {#if v.anexo}<span class="inline-flex max-w-full items-center gap-2 align-middle"><HashDisplay hash={v.anexo.sha256} /><span class="max-w-40 truncate text-xs text-muted" title={v.anexo.nome}>{v.anexo.nome}</span></span>{:else}<span class="text-muted">Sem anexo</span>{/if}
          {:else}{v[coluna.chave]}{/if}
        {/snippet}
      </DataTable>
    {/if}
  </Card>
</div>
