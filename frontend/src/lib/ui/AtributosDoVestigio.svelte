<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Características específicas do tipo (série, IMEI, placa, calibre...) em tabela compacta de rótulo e valor.
     Não renderiza nada quando o vestígio não tem atributos. O catálogo de rótulos é lib/domain/atributos.js. -->
<script>
  import { listarAtributos } from '../domain/atributos.js';

  let { tipo, atributos = null, titulo = '', extras = [], inicio = [] } = $props();
  const itens = $derived(listarAtributos(tipo, atributos));
  // Duas características por linha: tabela compacta, sem coluna vazia no fim quando o total é ímpar.
  const linhas = $derived(Array.from({ length: Math.ceil(itens.length / 2) }, (_, i) => itens.slice(i * 2, i * 2 + 2)));
</script>

{#if itens.length > 0 || extras.length > 0 || inicio.length > 0}
  <div>
    {#if titulo}<p class="mb-1 text-xs font-medium text-muted">{titulo}</p>{/if}
    <div class="overflow-x-auto">
      <table class="w-full table-fixed border-collapse text-xs" aria-label="Características do vestígio">
        <tbody>
          {#each inicio as linha (linha.rotulo)}
            <tr>
              <th scope="row" class="w-1/6 border border-border bg-surface-2 px-2 py-1.5 text-left align-top font-normal text-muted">{linha.rotulo}</th>
              <td colspan="3" class={['break-words border border-border px-2 py-1.5 align-top text-text', linha.mono ? 'font-mono font-bold' : 'font-medium']}>{linha.valor}</td>
            </tr>
          {/each}
          {#each linhas as linha, i (i)}
            <tr>
              {#each linha as item (item.chave)}
                <th scope="row" class="w-1/6 border border-border bg-surface-2 px-2 py-1.5 text-left align-top font-normal text-muted">{item.rotulo}</th>
                <td class="w-1/3 break-words border border-border px-2 py-1.5 align-top font-medium text-text">{item.valor}</td>
              {/each}
              {#if linha.length === 1}<td colspan="2" class="border border-border"></td>{/if}
            </tr>
          {/each}
          {#each extras as extra (extra.rotulo)}
            <tr>
              <th scope="row" class="w-1/6 border border-border bg-surface-2 px-2 py-1.5 text-left align-top font-normal text-muted">{extra.rotulo}</th>
              <td colspan="3" class="break-words border border-border px-2 py-1.5 align-top font-medium text-text">{extra.valor}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
{/if}
