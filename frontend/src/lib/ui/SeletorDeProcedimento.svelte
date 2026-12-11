<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Escolha de Processo/Procedimento com busca no servidor, por número ou por nome da operação (R-02). O valor é o id do procedimento.
     A lista já vem restrita ao que o usuário enxerga (vínculo). -->
<script>
  import Combobox from './Combobox.svelte';
  import { pesquisarProcessos } from '../data/index.js';
  import { rotuloDoProcedimento, nomeSecundarioDoProcedimento } from '../format.js';

  const OPCOES_POR_BUSCA = 20;

  let { rotulo = 'Processo/Procedimento', value = $bindable(''), tipo, ...resto } = $props();

  async function buscar(texto) {
    const { processos } = await pesquisarProcessos({ texto, ...(tipo ? { tipo } : {}), limite: OPCOES_POR_BUSCA });
    return processos.map((p) => ({ valor: p.id, rotulo: rotuloDoProcedimento(p), secundario: nomeSecundarioDoProcedimento(p) }));
  }
</script>

<Combobox {rotulo} {buscar} rotuloDaBusca="Número ou nome da operação" bind:value {...resto} />
