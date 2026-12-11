<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Tabela compacta de rótulo e valor: moldura arredondada, só linhas horizontais, rótulos no fundo de cartão e uma divisória vertical rótulo|valor. `pares`: duas entradas por linha; `inicio` e `extras`: linhas de
     largura total antes e depois (rotulo, valor, mono; ou `hash`, que mostra o hash com o botão de copiar). Não renderiza nada quando não há linhas. -->
<script>
  import HashDisplay from './HashDisplay.svelte';

  let { pares = [], inicio = [], extras = [], titulo = '', rotuloTabela = 'Dados', compacta = false } = $props();
  // Compacta (dentro de uma célula de tabela): um par por linha e larguras automáticas, sem espremer os rótulos.
  const porLinha = $derived(compacta ? 1 : 2);
  const linhas = $derived(Array.from({ length: Math.ceil(pares.length / porLinha) }, (_, i) => pares.slice(i * porLinha, i * porLinha + porLinha)));
  const CELULA_ROTULO = 'border-b border-r border-border-row bg-surface-2 px-2.5 py-1.5 text-left align-top font-normal text-muted';
  const CELULA_VALOR = 'break-words border-b border-border-row px-2.5 py-1.5 align-top text-text';
</script>

{#snippet largura(linha)}
  <tr>
    <th scope="row" class={[CELULA_ROTULO, !compacta && 'w-1/6']}>{linha.rotulo}</th>
    <td colspan={compacta ? 1 : 3} class={[CELULA_VALOR, linha.mono ? 'font-mono font-bold' : 'font-medium']}>
      {#if linha.hash}<HashDisplay largo hash={linha.hash} />{:else}{linha.valor}{/if}
    </td>
  </tr>
{/snippet}

{#if pares.length > 0 || extras.length > 0 || inicio.length > 0}
  <div>
    {#if titulo}<p class="mb-1 text-xs font-medium text-muted">{titulo}</p>{/if}
    <div class="overflow-x-auto rounded-lg border border-border bg-surface">
      <table class={['w-full border-collapse text-xs', !compacta && 'table-fixed']} aria-label={rotuloTabela}>
        <tbody class="[&_tr:last-child>*]:border-b-0">
          {#each inicio as linha, i (i)}{@render largura(linha)}{/each}
          {#each linhas as linha, i (i)}
            <tr>
              {#each linha as par, j (j)}
                <th scope="row" class={[CELULA_ROTULO, !compacta && 'w-1/6']}>{par.rotulo}</th>
                <td class={[CELULA_VALOR, !compacta && 'w-1/3', j < linha.length - 1 && 'border-r', 'font-medium']}>{par.valor}</td>
              {/each}
              {#if linha.length === 1 && !compacta}<td colspan="2" class="border-b border-l border-border-row"></td>{/if}
            </tr>
          {/each}
          {#each extras as linha, i (i)}{@render largura(linha)}{/each}
        </tbody>
      </table>
    </div>
  </div>
{/if}
