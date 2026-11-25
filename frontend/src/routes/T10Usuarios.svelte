<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Modal from '../lib/ui/Modal.svelte';
  import ConfirmDialog from '../lib/ui/ConfirmDialog.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ErrorState from '../lib/ui/ErrorState.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import DataTable from '../lib/ui/DataTable.svelte';
  import VinculosDoUsuario from '../lib/ui/VinculosDoUsuario.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import { criarCarga } from '../lib/ui/carga.svelte.js';
  import { avisar } from '../lib/ui/toast.js';
  import { listarUsuarios, criarUsuario, revogarPermissao, resetarSenha, suportaAdministracaoDeUsuarios } from '../lib/data/index.js';
  import { PERFIS, ROTULO_PERFIL, ROTULO_CARGO, ROTULO_INSTITUICAO, INSTITUICOES, CARGOS, CARGOS_POR_PERFIL, sujeitoAVinculo } from '../lib/policy.js';
  import { sessao } from '../lib/stores/session.js';

  const carga = criarCarga(listarUsuarios);
  const colunas = [
    { chave: 'nome', rotulo: 'Nome' },
    { chave: 'login', rotulo: 'Usuário' },
    { chave: 'perfil', rotulo: 'Perfil' },
    { chave: 'cargo', rotulo: 'Cargo' },
  ];
  const opcoesPerfil = Object.values(PERFIS).map((p) => ({ valor: p, rotulo: ROTULO_PERFIL[p] }));
  const opcoesInstituicao = Object.values(INSTITUICOES).map((i) => ({ valor: i, rotulo: ROTULO_INSTITUICAO[i] }));

  let aberto = $state(false);
  let nome = $state('');
  let login = $state('');
  let senha = $state('');
  let perfil = $state('');
  let cargo = $state('');
  let instituicao = $state('');
  let matricula = $state('');
  let erro = $state('');
  let enviando = $state(false);

  // Ações administrativas (só no modo api): revogar a VC de permissão (RN17) e redefinir a senha (D1).
  let alvoDosVinculos = $state(null);
  let vinculosAberto = $state(false);
  let alvoDaRevogacao = $state(null);
  let revogarAberto = $state(false);
  let revogando = $state(false);
  let alvoDoReset = $state(null);
  let resetAberto = $state(false);
  let senhaProvisoria = $state('');
  let erroDoReset = $state('');
  let redefinindo = $state(false);

  async function revogar() {
    revogando = true;
    try {
      await revogarPermissao(alvoDaRevogacao.id);
      avisar('sucesso', 'Credencial revogada. O usuário segue autenticado, mas não consegue mais registrar operações.');
      revogarAberto = false;
    } catch (e) {
      avisar('erro', e.message);
    } finally {
      revogando = false;
    }
  }

  function abrirReset(usuario) {
    alvoDoReset = usuario;
    senhaProvisoria = erroDoReset = '';
    resetAberto = true;
  }

  async function redefinir(evento) {
    evento.preventDefault();
    redefinindo = true;
    try {
      await resetarSenha(alvoDoReset.id, senhaProvisoria);
      resetAberto = false;
      avisar('sucesso', 'Senha redefinida. O usuário precisa trocá-la no próximo acesso.');
    } catch (e) {
      erroDoReset = e.message;
    } finally {
      senhaProvisoria = '';
      redefinindo = false;
    }
  }

  // Cargos que o perfil escolhido admite: Externo (obrigatório) e Coletor (Delegado, opcional); os demais perfis não têm cargo.
  const regraDoPerfil = $derived(CARGOS_POR_PERFIL[perfil] ?? null);
  const opcoesCargo = $derived((regraDoPerfil?.cargos ?? []).map((c) => ({ valor: c, rotulo: ROTULO_CARGO[c] })));

  // Trocar o perfil descarta o cargo e a instituição escolhidos para o anterior.
  $effect(() => {
    perfil;
    cargo = instituicao = '';
  });
  $effect(() => {
    if (cargo !== CARGOS.ADVOGADO) instituicao = '';
  });

  function abrir() {
    nome = login = senha = perfil = cargo = instituicao = matricula = erro = '';
    aberto = true;
  }

  async function criar(evento) {
    evento.preventDefault();
    if (!perfil) {
      erro = 'Selecione o perfil.';
      return;
    }
    if (regraDoPerfil?.obrigatorio && !cargo) {
      erro = 'Selecione o cargo do usuário externo.';
      return;
    }
    enviando = true;
    try {
      await criarUsuario({
        nome, login, senha, perfil, ...(cargo && { cargo }), ...(instituicao && { instituicao }), ...(matricula.trim() && { matricula: matricula.trim() }),
      });
      aberto = false;
      avisar('sucesso', 'Usuário criado. O perfil vem do cadastro e define o menu.');
      await carga.recarregar();
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }
</script>

<PageHeader titulo="Usuários">
  {#snippet acoes()}<Button icone="plus" onclick={abrir}>Novo usuário</Button>{/snippet}
</PageHeader>

<Card semPadding>
  {#if carga.status === 'carregando'}
    <div class="p-3"><Skeleton linhas={5} /></div>
  {:else if carga.status === 'erro'}
    <div class="p-3"><ErrorState mensagem={carga.erro} ontentar={carga.recarregar} /></div>
  {:else if carga.dados.length === 0}
    <div class="p-3"><EmptyState icone="users" titulo="Nenhum usuário cadastrado" /></div>
  {:else}
    <DataTable {colunas} linhas={carga.dados} rotuloTabela="Usuários" moldura={false}>
      {#snippet celula(u, coluna)}
        {#if coluna.chave === 'perfil'}{ROTULO_PERFIL[u.perfil]}
        {:else if coluna.chave === 'cargo'}{u.cargo ? ROTULO_CARGO[u.cargo] : '—'}{#if u.instituicao} <span class="text-muted">({u.instituicao})</span>{/if}
        {:else if coluna.chave === 'login'}<span class="font-mono text-xs">{u.login}</span>
        {:else if coluna.chave === 'nome'}{u.nome}{#if u.simulado !== false}<span class="ml-2"><SimuladoBadge /></span>{/if}{#if u.situacao === 'GERADO'}<span class="ml-2 text-xs text-muted">Ativação pendente</span>{/if}
        {:else}{u[coluna.chave]}{/if}
      {/snippet}
      {#snippet acoes(u)}
        {#if sujeitoAVinculo(u)}
          <Button tamanho="sm" variante="secundaria" onclick={() => { alvoDosVinculos = u; vinculosAberto = true; }}>Vínculos</Button>
        {/if}
        {#if suportaAdministracaoDeUsuarios && u.situacao === 'ATIVO'}
          <Button tamanho="sm" variante="secundaria" onclick={() => { alvoDaRevogacao = u; revogarAberto = true; }}>Revogar permissão</Button>
          {#if u.id !== $sessao.id}<Button tamanho="sm" variante="secundaria" onclick={() => abrirReset(u)}>Redefinir senha</Button>{/if}
        {/if}
      {/snippet}
    </DataTable>
  {/if}
</Card>

{#if alvoDosVinculos}<VinculosDoUsuario bind:aberto={vinculosAberto} usuario={alvoDosVinculos} />{/if}

<ConfirmDialog
  bind:aberto={revogarAberto}
  titulo="Revogar permissão"
  mensagem={`A credencial de permissão de ${alvoDaRevogacao?.nome ?? ''} será revogada no ledger. O usuário continua entrando, mas suas próximas operações serão recusadas.`}
  rotuloConfirmar="Revogar"
  perigo
  carregando={revogando}
  onconfirmar={revogar}
/>

<Modal bind:aberto={resetAberto} titulo="Redefinir senha">
  <form id="form-reset" onsubmit={redefinir} class="space-y-4" novalidate>
    <p class="text-sm text-muted">{alvoDoReset?.nome}: defina uma senha provisória (mínimo de 12 caracteres). A chave dele é substituída e ele precisa trocar a senha no próximo acesso.</p>
    <Input rotulo="Senha provisória" type="password" bind:value={senhaProvisoria} autocomplete="new-password" ajuda="Até a troca, o administrador conhece a senha que abre a chave do usuário." obrigatorio />
    {#if erroDoReset}<p role="alert" class="text-sm font-medium text-danger">{erroDoReset}</p>{/if}
  </form>
  {#snippet rodape()}
    <Button variante="secundaria" desabilitado={redefinindo} onclick={() => (resetAberto = false)}>Cancelar</Button>
    <Button tipo="submit" form="form-reset" carregando={redefinindo}>Redefinir</Button>
  {/snippet}
</Modal>

<Modal bind:aberto titulo="Novo usuário">
  <form id="form-usuario" onsubmit={criar} class="space-y-4" novalidate>
    <Input rotulo="Nome completo" bind:value={nome} obrigatorio />
    <Input rotulo="Usuário (login)" bind:value={login} autocomplete="off" obrigatorio />
    <Input rotulo="Senha" type="password" bind:value={senha} autocomplete="new-password" ajuda="Na demonstração, use apenas senhas fictícias." obrigatorio />
    <Select rotulo="Perfil" opcoes={opcoesPerfil} bind:value={perfil} obrigatorio />
    {#if regraDoPerfil}
      <Select
        rotulo={regraDoPerfil.obrigatorio ? 'Cargo' : 'Cargo (opcional)'} opcoes={opcoesCargo} bind:value={cargo} obrigatorio={regraDoPerfil.obrigatorio}
        placeholder={regraDoPerfil.obrigatorio ? 'Selecione…' : 'Agente coletor (sem cargo)'}
        ajuda={perfil === PERFIS.EXTERNO
          ? 'Magistrado decide a destinação; Ministério Público e Defesa consultam, verificam e geram relatório. O acesso depende dos vínculos a procedimentos.'
          : 'O Delegado cadastra e movimenta, e decide a devolução ao interessado em inquérito. Sem cargo, é Agente coletor. O acesso do Delegado depende dos vínculos.'}
      />
      {#if cargo === CARGOS.ADVOGADO}
        <Select rotulo="Instituição (opcional)" opcoes={opcoesInstituicao} bind:value={instituicao} placeholder="Não informada" />
      {/if}
    {/if}
    <Input rotulo="Matrícula (opcional)" bind:value={matricula} maxlength={30} autocomplete="off" />
    {#if erro}<p role="alert" class="text-sm font-medium text-danger">{erro}</p>{/if}
  </form>
  {#snippet rodape()}
    <Button variante="secundaria" desabilitado={enviando} onclick={() => (aberto = false)}>Cancelar</Button>
    <Button tipo="submit" form="form-usuario" carregando={enviando}>Criar usuário</Button>
  {/snippet}
</Modal>
