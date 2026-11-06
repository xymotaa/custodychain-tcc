<!-- Autoria: Lucas Barros Mota (2026) -->
<!-- Primeiro acesso (e após reset pelo administrador): a senha provisória precisa ser trocada antes de qualquer outra tela. -->
<script>
  import { onMount } from 'svelte';
  import Card from '../lib/ui/Card.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import ThemeToggle from '../lib/layout/ThemeToggle.svelte';
  import { trocarSenha } from '../lib/data/index.js';
  import { sessaoAtual } from '../lib/data/httpAdapter.js';
  import { avisar } from '../lib/ui/toast.js';
  import { navegar } from '../lib/router.js';

  let { onsair } = $props();

  const TAMANHO_MINIMO = 12;

  let senhaAtual = $state('');
  let novaSenha = $state('');
  let confirmacao = $state('');
  let erro = $state('');
  let enviando = $state(false);

  // Se a troca já terminou no servidor (ex.: página recarregada no meio), libera a navegação.
  onMount(() => { sessaoAtual().catch(() => {}); });

  function validar() {
    if (novaSenha.length < TAMANHO_MINIMO) return `A nova senha deve ter pelo menos ${TAMANHO_MINIMO} caracteres.`;
    if (novaSenha === senhaAtual) return 'A nova senha deve ser diferente da senha atual.';
    if (novaSenha !== confirmacao) return 'A confirmação não confere com a nova senha.';
    return '';
  }

  async function salvar(evento) {
    evento.preventDefault();
    erro = validar();
    if (erro) return;
    enviando = true;
    try {
      await trocarSenha({ senhaAtual, novaSenha });
      senhaAtual = novaSenha = confirmacao = '';
      avisar('sucesso', 'Senha alterada. Sua chave de assinatura foi renovada.');
      navegar('/painel');
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }
</script>

<div class="flex min-h-screen flex-col">
  <div class="flex justify-end px-3 py-1"><ThemeToggle /></div>

  <div class="mx-auto grid w-full max-w-md flex-1 content-start gap-4 px-4 pb-10 md:content-center">
    <h1 class="text-xl text-text">Definir nova senha</h1>

    <Card titulo="Troca de senha obrigatória" descricao="Substitua a senha provisória para continuar.">
      <form onsubmit={salvar} class="space-y-4" novalidate>
        <Input rotulo="Senha atual (provisória)" type="password" bind:value={senhaAtual} autocomplete="current-password" obrigatorio />
        <Input rotulo="Nova senha" type="password" bind:value={novaSenha} autocomplete="new-password" ajuda={`Mínimo de ${TAMANHO_MINIMO} caracteres.`} obrigatorio />
        <Input rotulo="Confirmar nova senha" type="password" bind:value={confirmacao} autocomplete="new-password" obrigatorio />
        {#if erro}
          <p role="alert" class="flex items-center gap-2 border-l-4 border-danger bg-surface-2 px-3 py-2 text-sm font-medium text-danger"><Icon nome="alert" tamanho={16} />{erro}</p>
        {/if}
        <div class="flex flex-wrap items-center gap-2">
          <Button tipo="submit" carregando={enviando}>Salvar nova senha</Button>
          <Button variante="secundaria" desabilitado={enviando} onclick={onsair}>Sair</Button>
        </div>
      </form>
    </Card>
  </div>
</div>
