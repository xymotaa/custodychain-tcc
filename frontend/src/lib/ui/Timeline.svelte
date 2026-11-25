<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import Icon from './Icon.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import HashDisplay from './HashDisplay.svelte';
  import { VISUAL_ESTADO } from './estadoVisual.js';
  import { formatarDataHora, rotuloEvento, linhasDoTransporte } from '../format.js';

  /** integridade: [{ seq, ok }] opcional, vindo de verificarIntegridade */
  let { eventos, integridade = null } = $props();

  const okDoEvento = (seq) => integridade?.find((i) => i.seq === seq)?.ok;
  // Cor e ícone do nó vêm do estado de destino, os mesmos da etiqueta de estado. Falha de integridade ou lacre divergente força o vermelho.
  const corDe = (estado) => (VISUAL_ESTADO[estado]?.classe ?? '').split(' ').find((c) => c.startsWith('text-')) ?? 'text-muted';
  const DETALHES = [
    ['motivos', 'Motivos da recusa'],
    ['justificativa', 'Justificativa'],
    ['lacreEsperado', 'Lacre registrado'],
    ['lacreInformado', 'Lacre conferido'],
    ['conclusao', 'Conclusão'],
    ['autorizacao', 'Autorização'],
  ];
</script>

<ol class="relative space-y-5">
  {#each eventos as evento, indice (evento.seq)}
    {@const ok = okDoEvento(evento.seq)}
    {@const comprometido = evento.detalhes?.lacreConferido === false}
    {@const falha = ok === false || comprometido}
    {@const cor = falha ? 'text-danger' : corDe(evento.para)}
    <li class="relative grid grid-cols-[auto_1fr] gap-x-3 sm:grid-cols-[7.5rem_auto_1fr]">
      <time class="hidden pt-0.5 text-right text-xs leading-snug text-muted sm:block" datetime={evento.em}>{formatarDataHora(evento.em)}</time>
      <div class="relative flex justify-center">
        {#if indice < eventos.length - 1}<span class="absolute bottom-[-1.25rem] top-7 w-px bg-border" aria-hidden="true"></span>{/if}
        <span class={['relative z-10 grid h-7 w-7 place-items-center rounded-full border-2 border-current bg-surface', cor]}>
          <Icon nome={falha ? 'alert' : (VISUAL_ESTADO[evento.para]?.icone ?? 'check')} tamanho={14} />
        </span>
      </div>
      <div class={['min-w-0 rounded border bg-surface px-3 py-2', falha ? 'border-danger/60' : 'border-border']}>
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
        {#each DETALHES as [campo, rotulo]}
          {#if evento.detalhes?.[campo]}<p class="mt-2 break-words rounded bg-surface-2 px-2 py-1 text-sm text-text"><span class="text-muted">{rotulo}:</span> {Array.isArray(evento.detalhes[campo]) ? evento.detalhes[campo].join('; ') : evento.detalhes[campo]}</p>{/if}
        {/each}
        {#if evento.detalhes?.transporte}
          <dl class="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 rounded bg-surface-2 px-2 py-1 text-sm sm:grid-cols-2" aria-label="Dados de transporte">
            {#each linhasDoTransporte(evento.detalhes.transporte) as [rotulo, valor]}
              <div class="break-words"><dt class="inline text-muted">{rotulo}:</dt> <dd class="inline text-text">{valor}</dd></div>
            {/each}
          </dl>
        {/if}
        <div class="mt-2"><HashDisplay hash={evento.hash} rotulo="hash" /></div>
      </div>
    </li>
  {/each}
</ol>
