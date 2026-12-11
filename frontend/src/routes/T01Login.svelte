<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import Card from '../lib/ui/Card.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import SimulatedBanner from '../lib/ui/SimulatedBanner.svelte';
  import ThemeToggle from '../lib/layout/ThemeToggle.svelte';
  import { login, ehSimulado } from '../lib/data/index.js';
  import { USUARIOS_SEED, SENHA_DEMO } from '../lib/data/seeds.js';
  import { ROTULO_PERFIL } from '../lib/policy.js';
  import { navegar } from '../lib/router.js';

  let usuario = $state('');
  let senha = $state('');
  let erro = $state('');
  let carregando = $state(false);
  let mostrarSenha = $state(false);
  const CAMPO = 'h-11 w-full rounded-[8px] border border-border bg-surface-2 px-3 text-sm text-text outline-none transition-colors focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20';

  async function entrar(evento) {
    evento.preventDefault();
    erro = '';
    carregando = true;
    try {
      await login({ login: usuario, senha });
      navegar('/painel');
    } catch {
      erro = 'Usuário ou senha inválidos.'; // mensagem genérica de propósito
    } finally {
      carregando = false;
    }
  }

  function preencher(conta) {
    usuario = conta.login;
    senha = SENHA_DEMO;
    erro = '';
  }
</script>

<div class="flex min-h-screen flex-col bg-bg">
  {#if ehSimulado}<SimulatedBanner />{/if}

  <main class="flex flex-1 items-center justify-center px-5 pb-10">
    <div class="flex w-full max-w-md flex-col gap-5">
      <section class="relative rounded-[16px] border border-border bg-surface px-8 py-10 shadow-[0_12px_40px_-12px_rgb(var(--text)/0.18)]">
        <div class="absolute right-3 top-3"><ThemeToggle /></div>
        <header class="mb-8 text-center">
          <h2 class="text-2xl font-semibold text-text">Entrar</h2>
          <p class="mt-2 text-sm text-muted">Informe seu usuário e senha para acessar o sistema.</p>
        </header>

        <form onsubmit={entrar} class="space-y-4">
          <div>
            <label for="login-usuario" class="mb-1 block text-xs font-medium text-muted">Usuário</label>
            <input id="login-usuario" class={CAMPO} bind:value={usuario} autocomplete="username" required />
          </div>
          <div>
            <label for="login-senha" class="mb-1 block text-xs font-medium text-muted">Senha</label>
            <div class="relative">
              <input id="login-senha" class={`${CAMPO} pr-11`} type={mostrarSenha ? 'text' : 'password'} bind:value={senha} autocomplete="current-password" required />
              <button type="button" onclick={() => (mostrarSenha = !mostrarSenha)} aria-pressed={mostrarSenha} aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'} class="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-text">
                <Icon nome="eye" tamanho={18} />
              </button>
            </div>
          </div>
          {#if erro}
            <p role="alert" class="flex items-center gap-2 rounded-[8px] bg-danger/10 px-3 py-2 text-sm font-medium text-danger"><Icon nome="alert" tamanho={16} />{erro}</p>
          {/if}
          <button type="submit" disabled={carregando} class="mt-2 flex h-11 w-full items-center justify-center rounded-[8px] bg-primary text-sm font-semibold text-primary-fg transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60">
            {carregando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </section>

    {#if ehSimulado}
      <Card titulo="Contas de demonstração">
        <p class="mb-3 text-sm text-text">Senha de todas as contas: <code class="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">{SENHA_DEMO}</code></p>
        <ul class="space-y-2">
          {#each USUARIOS_SEED as conta (conta.id)}
            <li>
              <button type="button" onclick={() => preencher(conta)} class="flex w-full items-center justify-between gap-3 border border-border px-2 py-1.5 text-left hover:bg-surface-2">
                <span class="min-w-0">
                  <span class="block truncate text-sm font-medium text-text">{ROTULO_PERFIL[conta.perfil]}</span>
                  <span class="block font-mono text-xs text-muted">{conta.login}</span>
                </span>
                <span class="text-xs font-medium text-primary">Usar</span>
              </button>
            </li>
          {/each}
        </ul>
      </Card>
    {/if}
    </div>
  </main>
</div>
