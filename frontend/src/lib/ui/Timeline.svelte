<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import Icon from './Icon.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import { VISUAL_ESTADO } from './estadoVisual.js';
  import { formatarDataHora, rotuloEvento, linhasDoTransporte } from '../format.js';
  import TabelaDePares from './TabelaDePares.svelte';

  /** integridade: [{ seq, ok }] opcional, vindo de verificarIntegridade */
  let { eventos, integridade = null } = $props();

  // Ordem de exibição: do mais antigo ao mais recente (padrão) ou invertida, do mais recente ao mais antigo.
  let invertida = $state(false);
  const lista = $derived(invertida ? [...eventos].reverse() : eventos);

  const okDoEvento = (seq) => integridade?.find((i) => i.seq === seq)?.ok;
  // Cor e ícone do nó vêm do estado de destino, os mesmos da etiqueta de estado. Falha de integridade ou lacre divergente força o vermelho.
  const corDe = (estado) => (VISUAL_ESTADO[estado]?.classe ?? '').split(' ').find((c) => c.startsWith('text-')) ?? 'text-muted';
  const DETALHES = [
    ['motivos', 'Motivos da recusa'],
    ['justificativa', 'Justificativa'],
    ['lacreEsperado', 'Lacre registrado'],
    ['lacreInformado', 'Lacre conferido'],
    ['autorizacao', 'Autorização'],
  ];

  /** Linhas de largura total da tabela do evento: motivos, justificativa, lacre etc., só as que existem. */
  const detalhesDoEvento = (evento) =>
    DETALHES.filter(([campo]) => evento.detalhes?.[campo]).map(([campo, rotulo]) => {
      const valor = evento.detalhes[campo];
      return { rotulo, valor: Array.isArray(valor) ? valor.join('; ') : valor };
    });
</script>

<div class="mb-3 flex justify-end">
  <button
    type="button"
    onclick={() => (invertida = !invertida)}
    aria-pressed={invertida}
    title="Inverter a ordem da linha do tempo"
    class="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-text shadow-xs hover:bg-surface-2"
  >
    <Icon nome="transfer" tamanho={14} />
    Ordem: {invertida ? 'mais recentes primeiro' : 'mais antigos primeiro'}
  </button>
</div>

<ol class="relative space-y-5">
  {#each lista as evento, indice (evento.seq)}
    {@const ok = okDoEvento(evento.seq)}
    {@const comprometido = evento.detalhes?.lacreConferido === false}
    {@const falha = ok === false || comprometido}
    {@const cor = falha ? 'text-danger' : corDe(evento.para)}
    <li class="relative grid grid-cols-[auto_1fr] gap-x-3 sm:grid-cols-[7.5rem_auto_1fr]">
      <time class="hidden pt-0.5 text-right text-xs leading-snug text-muted sm:block" datetime={evento.em}>{formatarDataHora(evento.em)}</time>
      <div class="relative flex justify-center">
        {#if indice < lista.length - 1}<span class="absolute bottom-[-1.25rem] top-7 w-px bg-border" aria-hidden="true"></span>{/if}
        <span class={['relative z-10 grid h-7 w-7 place-items-center rounded-full border-2 border-current bg-surface', cor]}>
          <Icon nome={falha ? 'alert' : (VISUAL_ESTADO[evento.para]?.icone ?? 'check')} tamanho={14} />
        </span>
      </div>
      <div class={['min-w-0 rounded-lg border bg-surface px-4 py-3', falha ? 'border-danger/60' : 'border-border']}>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 class="text-sm font-semibold text-text">#{evento.seq} {rotuloEvento(evento.tipo)}</h3>
          <time class="text-xs text-muted sm:hidden" datetime={evento.em}>{formatarDataHora(evento.em)}</time>
          {#if ok === false}<span class="text-xs font-semibold text-danger">Hash do evento divergente</span>{/if}
          {#if evento.confirmado === false}<span class="text-xs font-semibold text-warning">Aguardando confirmação do ledger</span>{/if}
        </div>
        <p class="mt-0.5 text-xs text-muted">Por {evento.autorNome}</p>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          {#if evento.de}<StatusBadge estado={evento.de} /><Icon nome="arrow-right" tamanho={14} classe="text-muted" />{/if}
          <StatusBadge estado={evento.para} />
        </div>
        <div class="mt-2">
          <TabelaDePares
            inicio={detalhesDoEvento(evento)}
            pares={evento.detalhes?.transporte ? linhasDoTransporte(evento.detalhes.transporte).map(([rotulo, valor]) => ({ rotulo, valor })) : []}
            extras={[{ rotulo: 'Hash', hash: evento.hash }]}
            rotuloTabela="Dados do evento"
          />
        </div>
      </div>
    </li>
  {/each}
</ol>
