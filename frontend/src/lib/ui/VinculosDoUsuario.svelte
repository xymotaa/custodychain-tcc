<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- T-10: vínculos de um usuário (Externo ou Delegado) aos procedimentos. Só o administrador concede e revoga; cada vínculo
     exige o documento que o justifica (só o sha256 vai ao servidor junto com o arquivo) e pode ter validade. Nada é apagado:
     revogar tira o acesso e o vínculo deixa a lista (o histórico fica na trilha de auditoria). -->
<script>
  import Modal from './Modal.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Button from './Button.svelte';
  import Select from './Select.svelte';
  import Input from './Input.svelte';
  import FileInput from './FileInput.svelte';
  import HashDisplay from './HashDisplay.svelte';
  import Skeleton from './Skeleton.svelte';
  import ErrorState from './ErrorState.svelte';
  import EmptyState from './EmptyState.svelte';
  import SimuladoBadge from './SimuladoBadge.svelte';
  import { avisar } from './toast.js';
  import { listarVinculos, concederVinculo, revogarVinculo, listarProcessos, ehSimulado } from '../data/index.js';
  import { sha256DeArquivo } from '../crypto/hash.js';
  import { ROTULO_PROCEDIMENTO } from '../policy.js';
  import { formatarDataHora, instanteLocalAgora, paraIsoUtc } from '../format.js';
  import { TIPOS_DE_DOCUMENTO_DO_VINCULO, ROTULO_DO_DOCUMENTO_DO_VINCULO, ROTULO_DA_SITUACAO_DO_VINCULO } from '../domain/vinculo.js';

  let { aberto = $bindable(false), usuario } = $props();

  const opcoesDocumento = TIPOS_DE_DOCUMENTO_DO_VINCULO.map((valor) => ({ valor, rotulo: ROTULO_DO_DOCUMENTO_DO_VINCULO[valor] }));

  let status = $state('carregando'); // 'carregando' | 'pronto' | 'erro'
  let erroDaLista = $state('');
  let vinculos = $state([]);
  let processos = $state([]);

  let processoId = $state('');
  let tipoDocumento = $state('');
  let numeroDocumento = $state('');
  let arquivo = $state(null);
  let documento = $state(null); // { nome, tamanho, sha256 }
  let calculando = $state(false);
  let validaAte = $state('');
  let erro = $state('');
  let concedendo = $state(false);

  let alvoDaRevogacao = $state(null);
  let revogarAberto = $state(false);
  let revogando = $state(false);

  // Só os procedimentos ainda sem vínculo não revogado aparecem para conceder (o vencido pode ser renovado).
  const opcoesProcesso = $derived(processos
    .filter((p) => !vinculos.some((v) => v.processoId === p.id && v.situacao === 'VIGENTE'))
    .map((p) => ({ valor: p.id, rotulo: p.tipo ? `${p.pseudonimo} (${ROTULO_PROCEDIMENTO[p.tipo]})` : p.pseudonimo })));

  async function carregar() {
    status = 'carregando';
    try {
      [vinculos, processos] = await Promise.all([listarVinculos(usuario.id), listarProcessos()]);
      status = 'pronto';
    } catch (e) {
      erroDaLista = e.message;
      status = 'erro';
    }
  }

  $effect(() => {
    if (!aberto) return;
    processoId = tipoDocumento = numeroDocumento = validaAte = erro = '';
    arquivo = documento = null;
    carregar();
  });

  async function escolherArquivo(escolhido) {
    arquivo = escolhido;
    documento = null;
    if (!escolhido) return;
    calculando = true;
    try {
      documento = { nome: escolhido.name, tamanho: escolhido.size, sha256: await sha256DeArquivo(escolhido) };
    } catch {
      erro = 'Não foi possível calcular o hash do arquivo.';
    } finally {
      calculando = false;
    }
  }

  async function conceder(evento) {
    evento.preventDefault();
    const validade = validaAte ? paraIsoUtc(validaAte) : '';
    if (!processoId) erro = 'Selecione o procedimento.';
    else if (!tipoDocumento) erro = 'Selecione o tipo do documento.';
    else if (!documento) erro = 'Anexe o documento que justifica o vínculo.';
    else if (validaAte && (!validade || new Date(validade).getTime() <= Date.now())) erro = 'A validade deve estar no futuro.';
    else erro = '';
    if (erro) return;
    concedendo = true;
    try {
      await concederVinculo({
        usuarioId: usuario.id, processoId, arquivoDocumento: arquivo, ...(validade && { validaAte: validade }),
        documento: { tipo: tipoDocumento, ...(numeroDocumento.trim() && { numero: numeroDocumento.trim() }), ...documento },
      });
      avisar('sucesso', 'Vínculo concedido.');
      processoId = tipoDocumento = numeroDocumento = validaAte = '';
      arquivo = documento = null;
      await carregar();
    } catch (e) {
      erro = e.message;
    } finally {
      concedendo = false;
    }
  }

  async function revogar() {
    revogando = true;
    try {
      await revogarVinculo({ usuarioId: usuario.id, vinculoId: alvoDaRevogacao.id });
      avisar('sucesso', 'Vínculo revogado. O usuário deixa de ver o procedimento.');
      revogarAberto = false;
      await carregar();
    } catch (e) {
      avisar('erro', e.message);
    } finally {
      revogando = false;
    }
  }
</script>

<Modal bind:aberto titulo={`Vínculos de ${usuario?.nome ?? ''}`}>
  <div class="space-y-4">
    <p class="text-sm text-muted">
      {usuario?.nome} só enxerga os procedimentos listados aqui. Cada vínculo exige o documento que o justifica.
      {#if ehSimulado}<SimuladoBadge />{/if}
    </p>

    {#if status === 'carregando'}
      <Skeleton linhas={3} />
    {:else if status === 'erro'}
      <ErrorState mensagem={erroDaLista} ontentar={carregar} />
    {:else if vinculos.length === 0}
      <EmptyState icone="lock" titulo="Nenhum procedimento vinculado" descricao="Sem vínculo, o usuário não enxerga nenhum vestígio." />
    {:else}
      <ul class="divide-y divide-border rounded border border-border" aria-label="Vínculos do usuário">
        {#each vinculos as vinculo (vinculo.id)}
          <li class="flex flex-wrap items-start justify-between gap-3 px-3 py-2 text-sm">
            <div class="min-w-0">
              <p class="font-medium text-text">{vinculo.pseudonimo} <span class="text-muted">({ROTULO_PROCEDIMENTO[vinculo.procedimentoTipo]})</span></p>
              <p class="break-words text-xs text-muted">
                {ROTULO_DO_DOCUMENTO_DO_VINCULO[vinculo.documento.tipo]}{#if vinculo.documento.numero} nº {vinculo.documento.numero}{/if} · {vinculo.documento.nome}
              </p>
              <p class="text-xs text-muted">
                {vinculo.validaAte ? `Válido até ${formatarDataHora(vinculo.validaAte)}` : 'Sem validade'} · concedido por {vinculo.concedidoPorNome}
              </p>
              <HashDisplay hash={vinculo.documento.sha256} rotulo="SHA-256" />
            </div>
            <div class="flex items-center gap-3">
              <span class={['text-xs font-semibold', vinculo.situacao === 'VENCIDO' ? 'text-warning' : 'text-success']}>{ROTULO_DA_SITUACAO_DO_VINCULO[vinculo.situacao]}</span>
              <Button tamanho="sm" variante="secundaria" onclick={() => { alvoDaRevogacao = vinculo; revogarAberto = true; }}>Revogar</Button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    {#if status === 'pronto'}
      <form id="form-vinculo" onsubmit={conceder} class="space-y-3 border-t border-border pt-3" novalidate>
        <h3 class="text-sm font-semibold text-text">Conceder vínculo</h3>
        <Select rotulo="Procedimento" opcoes={opcoesProcesso} bind:value={processoId} obrigatorio />
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select rotulo="Tipo do documento" opcoes={opcoesDocumento} bind:value={tipoDocumento} obrigatorio />
          <Input rotulo="Número do documento (opcional)" bind:value={numeroDocumento} maxlength={60} autocomplete="off" />
        </div>
        <FileInput rotulo="Documento" ajuda="O arquivo fica no servidor; só o hash dele é registrado no vínculo." onselecionar={escolherArquivo} />
        {#if calculando}<p class="text-xs text-muted">Calculando o hash…</p>
        {:else if documento}<HashDisplay hash={documento.sha256} rotulo="SHA-256" />{/if}
        <Input rotulo="Válido até (opcional)" type="datetime-local" bind:value={validaAte} min={instanteLocalAgora()} ajuda="Em branco, o vínculo vale até ser revogado." />
        {#if erro}<p role="alert" class="text-sm font-medium text-danger">{erro}</p>{/if}
      </form>
    {/if}
  </div>
  {#snippet rodape()}
    <Button variante="secundaria" desabilitado={concedendo} onclick={() => (aberto = false)}>Fechar</Button>
    {#if status === 'pronto'}<Button tipo="submit" form="form-vinculo" carregando={concedendo} desabilitado={calculando}>Conceder vínculo</Button>{/if}
  {/snippet}
</Modal>

<ConfirmDialog
  bind:aberto={revogarAberto}
  titulo="Revogar vínculo"
  mensagem={`${usuario?.nome ?? 'O usuário'} deixará de ver ${alvoDaRevogacao?.pseudonimo ?? 'o procedimento'} e os vestígios dele. Nada é apagado: a revogação fica registrada na trilha de auditoria.`}
  rotuloConfirmar="Revogar"
  perigo
  carregando={revogando}
  onconfirmar={revogar}
/>
