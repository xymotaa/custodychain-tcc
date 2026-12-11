<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Estado como texto colorido no tom do estado (sem pílula nem ponto), como no padrão do Sistema CRIE. A cor só reforça: o texto
     é sempre o portador da informação. Só as classes `text-*` de estadoVisual.js são usadas (literais lá, então o Tailwind as gera). -->
<script>
  import { VISUAL_ESTADO } from './estadoVisual.js';
  import { ROTULO_ESTADO } from '../domain/estados.js';

  let { estado } = $props();
  const classeDoTom = $derived((VISUAL_ESTADO[estado]?.classe ?? 'text-muted').split(' ').filter((c) => !c.startsWith('bg-')).join(' '));
</script>

<span class={['whitespace-nowrap font-medium', classeDoTom]}>{ROTULO_ESTADO[estado] ?? estado}</span>
