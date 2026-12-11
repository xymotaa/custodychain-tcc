<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import Spinner from './Spinner.svelte';
  import Icon from './Icon.svelte';

  /** @type {{ variante?: 'primaria'|'secundaria'|'perigo'|'fantasma', tamanho?: 'sm'|'md', carregando?: boolean, icone?: string, tipo?: 'button'|'submit', desabilitado?: boolean, classe?: string, children: import('svelte').Snippet, [chave: string]: any }} */
  let { variante = 'primaria', tamanho = 'md', carregando = false, icone, tipo = 'button', desabilitado = false, classe = '', href, children, ...resto } = $props();

  const VARIANTES = {
    primaria: 'bg-primary text-primary-fg hover:bg-primary-strong',
    secundaria: 'border border-border bg-surface text-text shadow-xs hover:bg-surface-2',
    perigo: 'bg-danger text-danger-fg hover:bg-danger/90',
    fantasma: 'text-text hover:bg-surface-2',
  };
  // Altura única para todos os botões (min-h-10, a mesma ALTURA_CONTROLE dos campos), para botão e campo lado a lado se alinharem;
  // 'sm' só reduz o recuo lateral. min-h (e não h): se o texto quebrar numa célula estreita, o botão cresce em vez de cortar.
  const TAMANHOS = { sm: 'min-h-10 px-2.5 py-1 text-sm', md: 'min-h-10 px-3 py-1 text-sm' };
</script>

{#if href}
  <a {href} class={[
    'inline-flex max-w-full items-center justify-center gap-1.5 rounded-md text-center font-medium transition-colors',
    VARIANTES[variante], TAMANHOS[tamanho], 'no-underline hover:no-underline', classe,
  ]} {...resto}>
    {#if icone}<Icon nome={icone} tamanho={16} />{/if}
    {@render children()}
  </a>
{:else}
<button
  type={tipo}
  disabled={desabilitado || carregando}
  aria-busy={carregando}
  class={[
    'inline-flex max-w-full items-center justify-center gap-1.5 rounded-md text-center font-medium transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-60',
    VARIANTES[variante], TAMANHOS[tamanho], classe,
  ]}
  {...resto}
>
  {#if carregando}<Spinner tamanho={16} />{:else if icone}<Icon nome={icone} tamanho={16} />{/if}
  {@render children()}
</button>
{/if}
