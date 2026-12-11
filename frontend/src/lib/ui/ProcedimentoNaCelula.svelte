<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- R-02: o procedimento numa célula ou linha de texto: "número · tipo" e, em cinza logo abaixo, o nome da operação.
     Recebe `{ numero, tipo, nomeOperacao }` (o procedimento, ou `procedimentoDoVestigio(vestigio)`). -->
<script>
  import { rotuloDoProcedimento, nomeSecundarioDoProcedimento } from '../format.js';

  let { procedimento } = $props();
  const nome = $derived(nomeSecundarioDoProcedimento(procedimento));
</script>

<span>{rotuloDoProcedimento(procedimento) || '—'}</span>{#if nome}<span class="block text-xs text-muted">{nome}</span>{/if}
