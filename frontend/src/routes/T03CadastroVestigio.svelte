<!-- Autoria: Lucas Barros Mota (2026) -->
<script>
  import { untrack } from 'svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Input from '../lib/ui/Input.svelte';
  import Select from '../lib/ui/Select.svelte';
  import CampoDeProcedimento from '../lib/ui/CampoDeProcedimento.svelte';
  import Textarea from '../lib/ui/Textarea.svelte';
  import FileInput from '../lib/ui/FileInput.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import HashDisplay from '../lib/ui/HashDisplay.svelte';
  import SimuladoBadge from '../lib/ui/SimuladoBadge.svelte';
  import StatusBadge from '../lib/ui/StatusBadge.svelte';
  import Timeline from '../lib/ui/Timeline.svelte';
  import AtributosDoVestigio from '../lib/ui/AtributosDoVestigio.svelte';
  import { avisar } from '../lib/ui/toast.js';
  import { cadastrarVestigio, garantirProcedimento, linhaDoTempo, ehSimulado } from '../lib/data/index.js';
  import { dadosAncoraveis } from '../lib/domain/vestigio.js';
  import { TIPOS_DE_VESTIGIO, camposDoTipo, validarEntradasDoFormulario } from '../lib/domain/atributos.js';
  import { sha256DeObjeto, sha256DeArquivo } from '../lib/crypto/hash.js';
  import { formatarTamanho, instanteLocalAgora, paraIsoUtc, rotuloDoProcedimento } from '../lib/format.js';
  import { interpretarNumeroDoProcedimento, TAMANHO_DO_NUMERO } from '../lib/domain/procedimento.js';
  import { sujeitoAVinculo } from '../lib/policy.js';
  import { sessao } from '../lib/stores/session.js';

  const TIPOS = TIPOS_DE_VESTIGIO.map(({ descricao }) => ({ valor: descricao, rotulo: descricao }));
  const OPCOES_SIM_NAO = [{ valor: 'sim', rotulo: 'Sim' }, { valor: 'nao', rotulo: 'Não' }];

  const dataHoraColetaUtc = $derived(paraIsoUtc(dataHoraColeta));

  // R-08: o procedimento é informado pelo número. `procedimento` é o existente (sugestão ou número igual a um visível) ou o que acabou
  // de ser criado no envio; sem ele, o número é de um procedimento novo, criado por garantirProcedimento antes do cadastro do vestígio.
  let numeroDoProcedimento = $state('');
  let procedimento = $state(null); // { id, numero, tipo, nomeOperacao }
  let tipoDoProcedimento = $state('');
  let nomeDaOperacao = $state('');
  let conferindoProcedimento = $state(false);
  let tipo = $state('');
  let descricao = $state('');
  let lacre = $state('');
  let localColeta = $state('');
  let dataHoraColeta = $state(instanteLocalAgora()); // valor de <input type="datetime-local">, no fuso do navegador
  let anexo = $state(null); // { nome, tamanho, sha256 }
  let arquivoAnexo = null; // o File: só o modo api o envia ao servidor, que recalcula o SHA-256
  let calculandoAnexo = $state(false);
  let hashVestigio = $state('');
  let erros = $state({});
  let atributosDigitados = $state({}); // texto de cada campo do tipo escolhido, por chave do catálogo
  let errosDosAtributos = $state({});
  let atributosHash = $state('');
  let enviando = $state(false);
  let registrado = $state(null); // { vestigio, eventos }

  const camposDoTipoEscolhido = $derived(camposDoTipo(tipo));
  const processoId = $derived(procedimento?.id ?? '');
  const procedimentoNovo = $derived(!procedimento && Boolean(interpretarNumeroDoProcedimento(numeroDoProcedimento).numero));
  const dadosDoVestigioPreenchidos = $derived(Boolean(tipo && descricao.trim() && lacre.trim() && localColeta.trim() && dataHoraColetaUtc));
  const camposPreenchidos = $derived(processoId && dadosDoVestigioPreenchidos);
  // Procedimento novo: o hash depende do id, que só existe depois de criado; o envio é liberado com os demais dados preenchidos.
  const podeEnviar = $derived((hashVestigio || (procedimentoNovo && dadosDoVestigioPreenchidos)) && !calculandoAnexo && !conferindoProcedimento);

  // Recalcula o hash real do vestígio sempre que os dados mudam (descarta resultados atrasados).
  let versaoCalculo = 0;
  $effect(() => {
    const dados = { processoId, tipo, descricao, lacre, localColeta, dataHoraColeta: dataHoraColetaUtc, anexo };
    const versao = ++versaoCalculo;
    if (!camposPreenchidos || calculandoAnexo) {
      hashVestigio = '';
      return;
    }
    sha256DeObjeto(dadosAncoraveis(dados)).then((hash) => {
      if (versao === versaoCalculo) hashVestigio = hash;
    });
  });

  // O erro do procedimento (formato, número sem vínculo, outro tipo) vale para o número e o tipo informados: muda o número ou o tipo, ele sai.
  $effect(() => {
    numeroDoProcedimento;
    tipoDoProcedimento;
    untrack(() => {
      if (erros.procedimento || erros.tipoDoProcedimento) erros = { ...erros, procedimento: undefined, tipoDoProcedimento: undefined };
    });
  });

  // Cada tipo tem os seus campos: trocar o tipo descarta o que foi digitado para o anterior. Todo campo nasce vazio ('')
  // porque os controles usam bind:value, que não aceita valor indefinido.
  function reiniciarAtributos(novoTipo) {
    atributosDigitados = Object.fromEntries(camposDoTipo(novoTipo).map((campo) => [campo.chave, '']));
    errosDosAtributos = {};
  }

  // Hash (só o hash vai ao ledger) dos atributos quando já estão válidos; os valores nunca saem do servidor.
  let versaoDoHashDosAtributos = 0;
  $effect(() => {
    const { atributos, erros: pendencias } = validarEntradasDoFormulario(tipo, atributosDigitados);
    const versao = ++versaoDoHashDosAtributos;
    atributosHash = '';
    if (!atributos || Object.keys(pendencias).length > 0) return;
    sha256DeObjeto(atributos).then((hash) => {
      if (versao === versaoDoHashDosAtributos) atributosHash = hash;
    });
  });

  async function selecionarAnexo(arquivo) {
    arquivoAnexo = arquivo ?? null;
    if (!arquivo) {
      anexo = null;
      return;
    }
    calculandoAnexo = true;
    try {
      anexo = { nome: arquivo.name, tamanho: arquivo.size, sha256: await sha256DeArquivo(arquivo) };
    } catch {
      anexo = null;
      arquivoAnexo = null;
      avisar('erro', 'Não foi possível ler o arquivo para calcular o hash.');
    } finally {
      calculandoAnexo = false;
    }
  }

  function validar() {
    const novos = {};
    if (!procedimento) {
      const { numero, formatoValido } = interpretarNumeroDoProcedimento(numeroDoProcedimento);
      if (!numero) novos.procedimento = 'Informe o número do processo/procedimento.';
      else if (!formatoValido) {
        novos.procedimento = `Número inválido: use letras, dígitos, espaço, ponto, barra ou hífen (de ${TAMANHO_DO_NUMERO.minimo} a ${TAMANHO_DO_NUMERO.maximo} caracteres, com ao menos um dígito).`;
      }
      if (numero && !tipoDoProcedimento) novos.tipoDoProcedimento = 'Selecione o tipo do procedimento.';
    }
    if (!tipo) novos.tipo = 'Selecione o tipo do vestígio.';
    if (!descricao.trim()) novos.descricao = 'Descreva o vestígio.';
    if (!lacre.trim()) novos.lacre = 'Informe o número do lacre.';
    if (!localColeta.trim()) novos.localColeta = 'Informe o local da coleta.';
    else if (localColeta.length > 200) novos.localColeta = 'Use até 200 caracteres.';
    if (!dataHoraColetaUtc) novos.dataHoraColeta = 'Informe a data e a hora da coleta.';
    else if (new Date(dataHoraColetaUtc).getTime() > Date.now()) novos.dataHoraColeta = 'A coleta não pode estar no futuro.';
    erros = novos;
    errosDosAtributos = validarEntradasDoFormulario(tipo, atributosDigitados).erros;
    return Object.keys(novos).length === 0 && Object.keys(errosDosAtributos).length === 0;
  }

  /** Cria ou reaproveita o procedimento pelo número e guarda o id: se o vestígio falhar depois, a nova tentativa não recria nada. */
  async function resolverProcedimento() {
    const { processo, criado } = await garantirProcedimento({ numero: numeroDoProcedimento, tipo: tipoDoProcedimento, nomeOperacao: nomeDaOperacao });
    procedimento = processo;
    numeroDoProcedimento = processo.numero;
    return criado ? processo : null;
  }

  async function registrar(evento) {
    evento.preventDefault();
    if (!validar() || !podeEnviar) return;
    enviando = true;
    let procedimentoCriado = null;
    try {
      if (!procedimento) procedimentoCriado = await resolverProcedimento();
    } catch (e) {
      erros = { ...erros, procedimento: e.message };
      avisar('erro', e.message);
      enviando = false;
      return;
    }
    if (procedimentoCriado) avisar('info', `Procedimento ${rotuloDoProcedimento(procedimentoCriado)} registrado.`);
    try {
      const { atributos } = validarEntradasDoFormulario(tipo, atributosDigitados);
      const dados = { processoId: procedimento.id, tipo, descricao, lacre, localColeta, dataHoraColeta: dataHoraColetaUtc, anexo };
      const hashDoCadastro = await sha256DeObjeto(dadosAncoraveis(dados));
      const vestigio = await cadastrarVestigio({ ...dados, arquivoAnexo, hashVestigio: hashDoCadastro, atributos });
      registrado = { vestigio, eventos: await linhaDoTempo(vestigio.id), hashVestigio: hashDoCadastro };
      avisar('sucesso', `Vestígio ${vestigio.rotuloRE} registrado.`);
    } catch (e) {
      avisar('erro', procedimentoCriado
        ? `Procedimento ${rotuloDoProcedimento(procedimentoCriado)} registrado; o vestígio não foi registrado: ${e.message}`
        : e.message);
      if (/lacre/i.test(e.message)) erros = { ...erros, lacre: e.message };
    } finally {
      enviando = false;
    }
  }

  function cadastrarOutro() {
    numeroDoProcedimento = tipoDoProcedimento = nomeDaOperacao = tipo = descricao = lacre = localColeta = '';
    procedimento = null;
    dataHoraColeta = instanteLocalAgora();
    anexo = null;
    arquivoAnexo = null;
    erros = {};
    reiniciarAtributos('');
    registrado = null;
  }
</script>

<PageHeader titulo="Cadastrar vestígio" />

{#if registrado}
  {@const { vestigio, eventos } = registrado}
  <div class="space-y-4">
    <Card titulo="Vestígio registrado">
      {#snippet acoes()}{#if vestigio.simulado}<SimuladoBadge />{/if}<StatusBadge estado={vestigio.estado} />{/snippet}
      <dl class="grid gap-4 sm:grid-cols-3">
        <div><dt class="text-xs text-muted">Rótulo de evidência (RE)</dt><dd class="mt-1 font-mono text-sm text-text">{vestigio.rotuloRE}</dd></div>
        <div><dt class="text-xs text-muted">Rótulo de conjunto (RC)</dt><dd class="mt-1 font-mono text-sm text-text">{vestigio.rotuloRC}</dd></div>
        <div><dt class="text-xs text-muted">Lacre</dt><dd class="mt-1 font-mono text-sm text-text">{vestigio.lacre}</dd></div>
      </dl>
      <div class="mt-4"><HashDisplay hash={registrado.hashVestigio} rotulo="SHA-256" completo /></div>
      <div class="mt-4"><AtributosDoVestigio tipo={vestigio.tipo} atributos={vestigio.atributos} titulo="Características do tipo" /></div>
      <div class="mt-6 flex flex-wrap gap-2">
        <Button href="#/movimentacoes" icone="transfer">Transferir este vestígio</Button>
        <Button variante="secundaria" icone="plus" onclick={cadastrarOutro}>Cadastrar outro</Button>
      </div>
    </Card>
    <Card titulo="Linha do tempo"><Timeline {eventos} /></Card>
  </div>
{:else}
  <form onsubmit={registrar} class="space-y-4" novalidate>
    <div class="space-y-4">
    <Card titulo="Dados do vestígio">
      <div class="space-y-4">
        <CampoDeProcedimento
          bind:texto={numeroDoProcedimento} bind:procedimento bind:tipo={tipoDoProcedimento} bind:nomeOperacao={nomeDaOperacao}
          bind:conferindo={conferindoProcedimento} erro={erros.procedimento} erroDoTipo={erros.tipoDoProcedimento} sujeitoAVinculo={sujeitoAVinculo($sessao)}
        />
        <Select rotulo="Tipo de vestígio" opcoes={TIPOS} bind:value={tipo} onchange={(evento) => reiniciarAtributos(evento.currentTarget.value)} erro={erros.tipo} obrigatorio />
        <Textarea rotulo="Descrição" bind:value={descricao} erro={erros.descricao} obrigatorio />
        <Input rotulo="Número do lacre" maiusculas bind:value={lacre} erro={erros.lacre} autocomplete="off" obrigatorio />
        <Input rotulo="Local da coleta" bind:value={localColeta} erro={erros.localColeta} maxlength="200" autocomplete="off" obrigatorio />
        <Input rotulo="Data e hora da coleta" type="datetime-local" bind:value={dataHoraColeta} max={instanteLocalAgora()} erro={erros.dataHoraColeta} obrigatorio />
        <FileInput rotulo="Anexo (opcional)" onselecionar={selecionarAnexo} />
      </div>
    </Card>

    {#if camposDoTipoEscolhido.length > 0}
      <Card titulo={`Características: ${tipo}`}>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {#each camposDoTipoEscolhido as campo (campo.chave)}
            {#if campo.tipo === 'escolha'}
              <Select rotulo={campo.rotulo} opcoes={campo.opcoes.map((o) => ({ valor: o, rotulo: o }))} bind:value={atributosDigitados[campo.chave]} erro={errosDosAtributos[campo.chave]} obrigatorio={campo.obrigatorio} />
            {:else if campo.tipo === 'booleano'}
              <Select rotulo={campo.rotulo} opcoes={OPCOES_SIM_NAO} placeholder="Não informado" bind:value={atributosDigitados[campo.chave]} erro={errosDosAtributos[campo.chave]} obrigatorio={campo.obrigatorio} />
            {:else if campo.tipo === 'numero' || campo.tipo === 'decimal'}
              <Input rotulo={campo.rotulo} inputmode={campo.tipo === 'numero' ? 'numeric' : 'decimal'} bind:value={atributosDigitados[campo.chave]} erro={errosDosAtributos[campo.chave]} obrigatorio={campo.obrigatorio} autocomplete="off" />
            {:else}
              <Input rotulo={campo.rotulo} maiusculas={campo.maiusculas === true} maxlength={campo.tamanhoMaximo ?? 120} bind:value={atributosDigitados[campo.chave]} erro={errosDosAtributos[campo.chave]} obrigatorio={campo.obrigatorio} autocomplete="off" />
            {/if}
          {/each}
        </div>
      </Card>
    {/if}
    </div>

    <Card titulo="Impressão digital">
      <div class="space-y-4">
        <div>
          <p class="mb-1.5 text-sm font-medium text-text">Hash do vestígio</p>
          {#if hashVestigio}<HashDisplay hash={hashVestigio} completo />
          {:else if procedimentoNovo}<p class="text-sm text-muted">O hash é calculado ao registrar, depois de criado o procedimento.</p>
          {:else}<p class="text-sm text-muted">Preencha procedimento, tipo, descrição, lacre, local e data da coleta para calcular.</p>{/if}
        </div>
        <div>
          <p class="mb-1.5 text-sm font-medium text-text">Hash do anexo</p>
          {#if calculandoAnexo}<Skeleton linhas={1} />
          {:else if anexo}
            <p class="mb-1 break-all text-xs text-muted">{anexo.nome} ({formatarTamanho(anexo.tamanho)})</p>
            <HashDisplay hash={anexo.sha256} completo />
          {:else}<p class="text-sm text-muted">Nenhum anexo selecionado.</p>{/if}
        </div>
        {#if camposDoTipoEscolhido.length > 0}
          <div>
            <p class="mb-1.5 text-sm font-medium text-text">Hash das características</p>
            {#if atributosHash}<HashDisplay hash={atributosHash} completo />
            {:else}<p class="text-sm text-muted">Preencha os campos obrigatórios do tipo para calcular.</p>{/if}
          </div>
        {/if}
        <Button tipo="submit" carregando={enviando} desabilitado={!podeEnviar} classe="w-full" icone="lock">
          {ehSimulado ? 'Registrar (gravação simulada)' : 'Registrar vestígio'}
        </Button>
      </div>
    </Card>
  </form>
{/if}
