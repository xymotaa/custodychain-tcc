<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- R-07: estado vazio de uma lista. Para quem é sujeito a vínculo e não filtrou nada, explica o motivo: sem procedimento vinculado
     ("peça o vínculo ao administrador") ou com procedimento vinculado e sem itens. Para os demais, e quando há filtro, a mensagem genérica. -->
<script>
  import EmptyState from './EmptyState.svelte';
  import { pesquisarProcessos } from '../data/index.js';
  import { sujeitoAVinculo } from '../policy.js';
  import { sessao } from '../stores/session.js';

  /** `objeto`: o que a lista guarda, em minúsculas e no plural ("vestígios armazenados"); `filtrado`: a busca tem filtros aplicados. */
  let { icone = 'inbox', titulo, descricao = '', objeto = 'vestígios', filtrado = false } = $props();

  const precisaSaberDoVinculo = $derived(sujeitoAVinculo($sessao) && !filtrado);
  let temProcedimentoVinculado = $state(null); // null enquanto não se sabe (ou se a consulta falhou: cai na mensagem genérica)

  $effect(() => {
    if (!precisaSaberDoVinculo) return;
    let vigente = true;
    pesquisarProcessos({ limite: 1 })
      .then(({ total }) => { if (vigente) temProcedimentoVinculado = total > 0; })
      .catch(() => { if (vigente) temProcedimentoVinculado = null; });
    return () => { vigente = false; };
  });
</script>

{#if precisaSaberDoVinculo && temProcedimentoVinculado === false}
  <EmptyState icone="lock" titulo="Nenhum procedimento vinculado" descricao="Solicite o vínculo ao administrador para ver {objeto}." />
{:else if precisaSaberDoVinculo && temProcedimentoVinculado === true}
  <EmptyState {icone} titulo="Procedimento vinculado sem vestígios" descricao="Os procedimentos vinculados a você ainda não têm {objeto}." />
{:else}
  <EmptyState {icone} {titulo} {descricao} />
{/if}
