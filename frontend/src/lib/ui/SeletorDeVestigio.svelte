<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Escolha de vestígio com busca no servidor por rótulo (RE completo, ou trecho de RE ou RC). O valor é o id do vestígio.
     `filtros` restringe a lista (ex.: { custodiante: 'eu', estado: 'Coletado' } para a transferência). -->
<script>
  import Combobox from './Combobox.svelte';
  import { pesquisarVestigios } from '../data/index.js';
  import { rotuloDoProcedimento } from '../format.js';

  const OPCOES_POR_BUSCA = 20;

  let { rotulo = 'Vestígio', value = $bindable(''), filtros = {}, ...resto } = $props();

  async function buscar(texto) {
    const { vestigios } = await pesquisarVestigios({ ...filtros, rotulo: texto, limite: OPCOES_POR_BUSCA, ordenarPor: 'rotulo', direcao: 'desc' });
    return vestigios.map((v) => ({
      valor: v.id, rotulo: v.rotuloRE, secundario: `${v.tipo} · ${rotuloDoProcedimento({ numero: v.procedimentoNumero, tipo: v.procedimentoTipo })}`,
    }));
  }
</script>

<Combobox {rotulo} {buscar} rotuloDaBusca="Rótulo RE ou RC" bind:value {...resto} />
