<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- `icone` (opcional): ícone decorativo à esquerda, dentro do campo (ex.: "search" nas barras de busca).
     `rotuloOculto` (opcional): o rótulo fica só para leitores de tela (ver Field). -->
<script>
  import Field from './Field.svelte';
  import Icon from './Icon.svelte';
  import { CLASSE_CONTROLE, ALTURA_CONTROLE } from './controle.js';

  let { rotulo, ajuda = '', erro = '', obrigatorio = false, value = $bindable(''), maiusculas = false, icone, rotuloOculto = false, ...resto } = $props();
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

<Field {id} {rotulo} {ajuda} {erro} {obrigatorio} {rotuloOculto}>
  <div class={icone ? 'relative' : 'contents'}>
    {#if icone}<span class="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted"><Icon nome={icone} tamanho={16} /></span>{/if}
    <input
      {id}
      class={[CLASSE_CONTROLE, ALTURA_CONTROLE, maiusculas && 'uppercase', icone && 'pl-8']}
      bind:value
      required={obrigatorio}
      aria-invalid={erro ? 'true' : undefined}
      aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
      oninput={maiusculas ? emMaiusculas : undefined}
      {...resto}
    />
  </div>
</Field>
