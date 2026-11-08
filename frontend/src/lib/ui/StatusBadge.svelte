<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Estado como texto colorido (sem caixa, ponto nem ícone). O texto continua sendo o portador da informação. -->
<script>
  import { VISUAL_ESTADO } from './estadoVisual.js';
  import { ROTULO_ESTADO } from '../domain/estados.js';

  let { estado } = $props();
  const visual = $derived(VISUAL_ESTADO[estado]);
  const cor = $derived((visual?.classe ?? '').split(' ').filter((c) => c.startsWith('text-') || c === 'font-semibold').join(' '));
</script>

<span class={['whitespace-nowrap text-sm', cor]}>
  {ROTULO_ESTADO[estado] ?? estado}
</span>
