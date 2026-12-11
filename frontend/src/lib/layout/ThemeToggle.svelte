<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Botão só de ícone para o modo noturno (usado no login; no sistema, o rodapé da barra lateral tem o mesmo comando com texto). -->
<script>
  import Icon from '../ui/Icon.svelte';
  import { tema, alternarTema } from '../stores/ui.js';
</script>

<button
  type="button"
  class="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-text"
  onclick={alternarTema}
  aria-label={$tema === 'escuro' ? 'Ativar modo claro' : 'Ativar modo noturno'}
  title={$tema === 'escuro' ? 'Modo claro' : 'Modo noturno'}
>
  <Icon nome={$tema === 'escuro' ? 'sun' : 'moon'} tamanho={16} />
</button>
