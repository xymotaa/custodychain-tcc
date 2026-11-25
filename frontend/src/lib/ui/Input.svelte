<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import Field from './Field.svelte';
  import { CLASSE_CONTROLE } from './controle.js';

  let { rotulo, ajuda = '', erro = '', obrigatorio = false, value = $bindable(''), maiusculas = false, ...resto } = $props();
  const id = $props.id();

  // Em maiúsculas de verdade (não só na aparência): o valor guardado e o enviado já saem em maiúsculas, mantendo o cursor.
  function emMaiusculas(evento) {
    const campo = evento.currentTarget;
    const { selectionStart, selectionEnd } = campo;
    campo.value = campo.value.toUpperCase();
    campo.setSelectionRange(selectionStart, selectionEnd);
    value = campo.value;
  }
</script>

<Field {id} {rotulo} {ajuda} {erro} {obrigatorio}>
  <input
    {id}
    class={maiusculas ? `${CLASSE_CONTROLE} uppercase` : CLASSE_CONTROLE}
    bind:value
    required={obrigatorio}
    aria-invalid={erro ? 'true' : undefined}
    aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
    oninput={maiusculas ? emMaiusculas : undefined}
    {...resto}
  />
</Field>
