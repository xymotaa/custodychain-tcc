<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Tabela compacta de rótulo e valor, com grade de planilha. `pares`: duas entradas por linha; `inicio` e `extras`: linhas de
     largura total antes e depois (rotulo, valor, mono; ou `hash`, que mostra o hash com o botão de copiar). Não renderiza nada quando não há linhas. -->
<script>
  import HashDisplay from './HashDisplay.svelte';

  let { pares = [], inicio = [], extras = [], titulo = '', rotuloTabela = 'Dados' } = $props();
  const linhas = $derived(Array.from({ length: Math.ceil(pares.length / 2) }, (_, i) => pares.slice(i * 2, i * 2 + 2)));
  const CELULA_ROTULO = 'w-1/6 border border-border px-2 py-1.5 text-left align-top font-normal text-muted';
  const CELULA_VALOR = 'break-words border border-border px-2 py-1.5 align-top text-text';
</script>

{#snippet largura(linha)}
  <tr>
    <th scope="row" class={CELULA_ROTULO}>{linha.rotulo}</th>
    <td colspan="3" class={[CELULA_VALOR, linha.mono ? 'font-mono font-bold' : 'font-medium']}>
      {#if linha.hash}<HashDisplay hash={linha.hash} />{:else}{linha.valor}{/if}
    </td>
  </tr>
{/snippet}

{#if pares.length > 0 || extras.length > 0 || inicio.length > 0}
  <div>
    {#if titulo}<p class="mb-1 text-xs font-medium text-muted">{titulo}</p>{/if}
    <div class="overflow-x-auto">
      <table class="w-full table-fixed border-collapse text-xs" aria-label={rotuloTabela}>
        <tbody>
          {#each inicio as linha, i (i)}{@render largura(linha)}{/each}
          {#each linhas as linha, i (i)}
            <tr>
              {#each linha as par, j (j)}
                <th scope="row" class={CELULA_ROTULO}>{par.rotulo}</th>
                <td class={[CELULA_VALOR, 'w-1/3 font-medium']}>{par.valor}</td>
              {/each}
              {#if linha.length === 1}<td colspan="2" class="border border-border"></td>{/if}
            </tr>
          {/each}
          {#each extras as linha, i (i)}{@render largura(linha)}{/each}
        </tbody>
      </table>
    </div>
  </div>
{/if}
