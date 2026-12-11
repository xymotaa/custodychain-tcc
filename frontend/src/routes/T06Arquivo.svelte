<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-06 Arquivo (RF26 a RF28, R-01): inventário do que está Armazenado, com busca por rótulo (RE completo ou trecho), procedimento
     (número ou nome), hash (do vestígio ou do anexo), responsável, categoria, lacre (número exato) e período da coleta. Filtros, ordenação
     e página no servidor; a busca roda ao confirmar. Somente leitura. O alerta de prazo de guarda é evolução (fora do escopo). -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Input from '../lib/ui/Input.svelte';
  import CampoData from '../lib/ui/CampoData.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Button from '../lib/ui/Button.svelte';
  import BarraDeLista from '../lib/ui/BarraDeLista.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import ListaVaziaComVinculo from '../lib/ui/ListaVaziaComVinculo.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import RotuloDoVestigio from '../lib/ui/RotuloDoVestigio.svelte';
  import { listarAtributos } from '../lib/domain/atributos.js';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import { criarConsultaPaginada } from '../lib/ui/consultaPaginada.svelte.js';
  import { consultarArquivo } from '../lib/data/index.js';
  import { paraIsoUtc } from '../lib/format.js';
  import { ROTULO_PROCEDIMENTO } from '../lib/policy.js';

  // Na listagem só o tipo específico (o primeiro campo do catálogo: tipo de arma, de mídia, de aparelho...); o conjunto completo
  // das características fica no Verificador e nos comprovantes.
  const tipoEspecifico = (v) => listarAtributos(v.tipo, v.atributos)[0] ?? null;

  // Mesmo fluxo do Painel: uma informação por coluna, em uma linha. Abaixo de 1280px, Característica e Responsável se escondem; abaixo de 1536px, Tipo e Caso (e o Anexo abaixo de 1800px) para a tabela
  // caber sem rolar para o lado (continuam no Verificador e pesquisáveis nos filtros).
  const colunas = [
    { chave: 'rotuloRE', rotulo: 'Rótulo (RE)' },
    { chave: 'tipo', rotulo: 'Vestígio' },
    { chave: 'atributos', rotulo: 'Característica', classe: 'hidden xl:table-cell' },
    { chave: 'procedimentoNumero', rotulo: 'Procedimento' },
    { chave: 'procedimentoTipo', rotulo: 'Tipo', classe: 'hidden 2xl:table-cell' },
    { chave: 'procedimentoNome', rotulo: 'Caso', classe: 'hidden 2xl:table-cell' },
    { chave: 'responsavelNome', rotulo: 'Responsável', classe: 'hidden xl:table-cell' },
    { chave: 'hashVestigio', rotulo: 'Hash do vestígio' },
    { chave: 'anexo', rotulo: 'Anexo', classe: 'hidden min-[1800px]:table-cell' },
    { chave: 'verificar', rotulo: 'Ações', largura: '7.5rem' },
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
  const consulta = criarConsultaPaginada({ buscar: consultarArquivo, chave: 'itens', ordenacao: { ordenarPor: 'cadastro', direcao: 'desc' }, limite: 6 }); // 6 por página, altura fixa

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

  const buscar = () => consulta.aplicarFiltros(filtrosDigitados());

  function limpar() {
    rotulo = procedimento = hash = responsavel = categoria = lacre = coletaDe = coletaAte = '';
    consulta.aplicarFiltros({});
  }
</script>

<PageHeader titulo="Arquivo" />

<div class="space-y-4">
  <Card titulo="Inventário armazenado" contagem={consulta.totalCarregado} semPadding>
    <!-- Filtros em duas linhas sem espaço vazio (grade de 12 colunas + botões):
         1ª (de 12): Rótulo (4) · Procedimento (3) · Responsável (3) · Categoria (2) · Limpar/Buscar
         2ª: Hash (7, embaixo de Rótulo + Processo) · Lacre alinhado ao Responsável · Período da coleta compacto (calendário próprio) -->
    <BarraDeLista rotuloDaBusca="Rótulo (RE)" bind:busca={rotulo} onbuscar={buscar} onlimpar={limpar} classeDaBusca="xl:col-span-4">
      {#snippet filtros()}
        <div class="min-w-0 xl:col-span-3"><Input rotulo="Procedimento" bind:value={procedimento} autocomplete="off" /></div>
        <div class="min-w-0 xl:col-span-3"><Input rotulo="Responsável" bind:value={responsavel} autocomplete="off" /></div>
        <div class="min-w-0 xl:col-span-2"><Select rotulo="Categoria" opcoes={opcoesCategoria} bind:value={categoria} placeholder="Todas" /></div>
      {/snippet}
      {#snippet segundaLinha()}
        <!-- 2ª linha: Hash embaixo de Rótulo + Processo; a partir da coluna do Responsável, Lacre (alinhado a ele) e o Período da
             coleta com as duas datas em largura fixa (só cabe "dd/mm/aaaa"). -->
        <div class="min-w-0 sm:col-span-2 xl:col-span-7"><Input rotulo="Hash (SHA-256)" bind:value={hash} maxlength={64} autocomplete="off" /></div>
        <div class="flex min-w-0 flex-wrap items-end gap-3 sm:col-span-2 xl:col-[8/-1]">
          <div class="min-w-[9rem] flex-1"><Input rotulo="Lacre (número exato)" bind:value={lacre} autocomplete="off" /></div>
          <fieldset class="flex shrink-0 flex-col gap-1">
            <legend class="mb-1 block text-apoio font-medium text-text">Período da coleta</legend>
            <div class="flex items-center gap-2">
              <div class="w-[9.5rem]"><CampoData rotulo="Coleta de" rotuloOculto bind:value={coletaDe} max={coletaAte} /></div>
              <span class="text-apoio text-muted">até</span>
              <div class="w-[9.5rem]"><CampoData rotulo="Coleta até" rotuloOculto bind:value={coletaAte} min={coletaDe} /></div>
            </div>
          </fieldset>
        </div>
      {/snippet}
    </BarraDeLista>
    {#if primeiraCarga}
      <div class="p-4"><Skeleton linhas={5} /></div>
    {:else if consulta.status === 'erro'}
      <div class="p-4"><ErrorState mensagem={consulta.erro} ontentar={consulta.recarregar} /></div>
    {:else if consulta.itens.length === 0}
      <div class="p-4">
        <ListaVaziaComVinculo icone="archive" titulo="Nenhum vestígio armazenado encontrado" descricao="Ajuste os filtros ou limpe a busca." objeto="vestígios armazenados" {filtrado} />
      </div>
    {:else}
      <DataTable
        {colunas} linhas={consulta.itens} total={consulta.total} pagina={consulta.pagina} porPagina={consulta.limite}
        aoMudarPagina={consulta.irParaPagina}
        rotuloTabela="Vestígios armazenados" moldura={false} alturaDaJanela={false}
      >
        {#snippet celula(v, coluna)}
          {#if coluna.chave === 'rotuloRE'}<RotuloDoVestigio id={v.id} rotulo={v.rotuloRE} simulado={v.simulado} />
          {:else if coluna.chave === 'atributos'}
            {#if tipoEspecifico(v)}<span class="whitespace-nowrap" title={tipoEspecifico(v).rotulo}>{tipoEspecifico(v).valor}</span>{:else}<span class="text-muted">—</span>{/if}
          {:else if coluna.chave === 'procedimentoNumero'}<span class="whitespace-nowrap">{v.procedimentoNumero || '—'}</span>
          {:else if coluna.chave === 'procedimentoTipo'}{ROTULO_PROCEDIMENTO[v.procedimentoTipo] ?? v.procedimentoTipo ?? '—'}
          {:else if coluna.chave === 'procedimentoNome'}<span class="whitespace-nowrap text-muted">{v.procedimentoNome || '—'}</span>
          {:else if coluna.chave === 'responsavelNome' || coluna.chave === 'tipo'}<span class="whitespace-nowrap">{v[coluna.chave]}</span>
          {:else if coluna.chave === 'verificar'}<Button classe="w-full" href={`#/verificador/${v.id}`} aria-label="Verificar {v.rotuloRE}">Verificar</Button>
          {:else if coluna.chave === 'hashVestigio'}<HashDisplay largo hash={v.hashVestigio} />
          {:else if coluna.chave === 'anexo'}
            {#if v.anexo}<span title={v.anexo.nome}><HashDisplay largo hash={v.anexo.sha256} /></span>{:else}<span class="text-muted">—</span>{/if}
          {:else}{v[coluna.chave]}{/if}
        {/snippet}
      </DataTable>
    {/if}
  </Card>
</div>
