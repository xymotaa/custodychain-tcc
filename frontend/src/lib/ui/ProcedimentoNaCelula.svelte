<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- R-02: o procedimento numa célula, numa linha só: o número em destaque e o tipo em cinza ("9000001-51… · Processo").
     O nome da operação (secundário) fica no `title`, ao passar o mouse, para a lista não ganhar uma segunda linha.
     Recebe `{ numero, tipo, nomeOperacao }` (o procedimento, ou `procedimentoDoVestigio(vestigio)`). -->
<script>
  import { nomeSecundarioDoProcedimento } from '../format.js';
  import { ROTULO_PROCEDIMENTO } from '../policy.js';

  let { procedimento } = $props();
  const nome = $derived(nomeSecundarioDoProcedimento(procedimento));
  const tipo = $derived(ROTULO_PROCEDIMENTO[procedimento?.tipo] ?? procedimento?.tipo ?? '');
</script>

<span class="whitespace-nowrap" title={nome || undefined}>{procedimento?.numero || '—'}{#if tipo}<span class="text-muted"> · {tipo}</span>{/if}</span>
