// Autoria: Lucas Barros Mota (2026)
// Ferramenta de medição de latência do cadastro de vestígio (COLETA_REGISTRAR), de ponta a ponta contra a API em execução
// (`./custody.sh up`). Repete N cadastros sintéticos em sequência e mede, por repetição, com performance.now:
//   - tempo da resposta HTTP 202 (a API aceitou e gravou a intenção na outbox);
//   - tempo até o vestígio ficar ANCORADO (o ledger confirmou; polling de GET /api/vestigios/:id).
// As 3 primeiras repetições são de aquecimento e ficam fora das estatísticas; N é o número de repetições MEDIDAS
// (padrão 30, o mínimo recomendado), então a execução faz N + 3 cadastros. Cada repetição mede de ponta a ponta
// (conexões, assinatura da wallet, outbox, gateway, bloco do Fabric): o BatchTimeout do orderer é parte da latência.
//
// Uso (a senha só pelo ambiente; nunca é impressa nem gravada):
//   CCTCC_E2E_LOGIN=<login> CCTCC_E2E_SENHA=<senha> npm run medir:latencia -- [--n 30]
// Variáveis opcionais: CCTCC_MEDICAO_N (mesmo que --n) e CCTCC_API_URL (padrão http://API_HOST:API_PORT).
// Saída: docs/medicoes/latencia-<AAAAMMDD-HHMMSS>.json e .md, com o registro do ambiente.
// O usuário precisa ser COLETOR ou CENTRAL, ativo e com a senha já trocada. Escreve no MySQL e no ledger REAIS.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { resumir } = require('./estatisticas');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');

const REPETICOES_PADRAO = 30;
const REPETICOES_DE_AQUECIMENTO = 3;
const INTERVALO_DA_CONSULTA_MS = 50;
const PRAZO_DA_ANCORAGEM_MS = 90_000;
const RAIZ_DO_REPOSITORIO = path.resolve(__dirname, '..', '..', '..');
const PASTA_DE_SAIDA = path.join(RAIZ_DO_REPOSITORIO, 'docs', 'medicoes');

// ---------------------------------------------------------------------------------------------- formatação (pura)

const doisDigitos = (valor) => String(valor).padStart(2, '0');

/** "AAAAMMDD-HHMMSS" no fuso local, para o nome dos arquivos. */
function carimboParaNomeDeArquivo(d) {
  return `${d.getFullYear()}${doisDigitos(d.getMonth() + 1)}${doisDigitos(d.getDate())}-${doisDigitos(d.getHours())}${doisDigitos(d.getMinutes())}${doisDigitos(d.getSeconds())}`;
}

const ms = (valor) => (Number.isFinite(valor) ? valor.toFixed(1) : '-');

function linhaDaTabela(rotulo, r) {
  return `| ${rotulo} | ${r.n} | ${r.falhas} | ${[r.mediana, r.media, r.desvioPadrao, r.p95, r.p99, r.minimo, r.maximo].map(ms).join(' | ')} |`;
}

/** Relatório legível (para colar no artigo). Os números vêm todos do objeto de resultado. */
function montarMarkdown({ iniciadoEm, configuracao, ambiente, resultados }) {
  const e = ambiente;
  return [
    '# Medição de latência: cadastro de vestígio (COLETA_REGISTRAR)',
    '',
    `Executada em ${iniciadoEm}. Repetições medidas: ${configuracao.repeticoesMedidas} (mais ${configuracao.repeticoesDeAquecimento} de aquecimento, descartadas). Cadastros sequenciais, sem concorrência.`,
    '',
    '## Resultados (milissegundos)',
    '',
    '| Métrica | n | Falhas | Mediana | Média | Desvio-padrão | p95 | p99 | Mínimo | Máximo |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    linhaDaTabela('Resposta HTTP 202', resultados.resposta202),
    linhaDaTabela('Até ficar ANCORADO', resultados.ancorado),
    '',
    'Desvio-padrão amostral (n - 1); percentis pelo posto mais próximo. Falhas são repetições que não chegaram a ANCORADO e ficam fora das estatísticas.',
    `A consulta de ancoragem tem resolução de ${configuracao.intervaloDaConsultaMs} ms.`,
    '',
    '## Ambiente',
    '',
    `- CPU: ${e.cpu.modelo} (${e.cpu.nucleos} núcleos)`,
    `- Memória: ${e.memoriaGiB} GiB`,
    `- Sistema operacional: ${e.sistema}`,
    `- Node.js: ${e.node}`,
    `- Docker: ${e.docker}`,
    `- Hyperledger Fabric: ${e.fabric}; fabric-ca: ${e.fabricCa}`,
    `- BatchTimeout do orderer: ${e.batchTimeout}`,
    `- Commit do repositório: ${e.commit}${e.arvoreLimpa ? '' : ' (com alterações não commitadas)'}`,
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------- ambiente

const tentar = (obter, padrao = 'indisponível') => {
  try {
    return obter();
  } catch {
    return padrao;
  }
};

const comando = (programa, argumentos) => execFileSync(programa, argumentos, { cwd: RAIZ_DO_REPOSITORIO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function lerVersoesDoFabric() {
  const texto = fs.readFileSync(path.join(RAIZ_DO_REPOSITORIO, 'backend', 'network', 'versoes.env'), 'utf8');
  const valor = (nome) => texto.match(new RegExp(`^${nome}=(\\S+)`, 'm'))?.[1] ?? 'indisponível';
  return { fabric: valor('FABRIC_VERSION'), fabricCa: valor('FABRIC_CA_VERSION') };
}

function lerBatchTimeout() {
  const texto = fs.readFileSync(path.join(RAIZ_DO_REPOSITORIO, 'backend', 'network', 'configtx', 'configtx.yaml'), 'utf8');
  return texto.match(/^\s*BatchTimeout:\s*(\S+)/m)?.[1] ?? 'indisponível';
}

function registrarAmbiente() {
  const cpus = os.cpus();
  const versoes = tentar(lerVersoesDoFabric, { fabric: 'indisponível', fabricCa: 'indisponível' });
  return {
    cpu: { modelo: cpus[0]?.model?.trim() ?? 'indisponível', nucleos: cpus.length },
    memoriaGiB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    sistema: `${os.type()} ${os.release()} (${os.arch()})`,
    node: process.version,
    docker: tentar(() => comando('docker', ['--version'])),
    fabric: versoes.fabric,
    fabricCa: versoes.fabricCa,
    batchTimeout: tentar(lerBatchTimeout),
    commit: tentar(() => comando('git', ['rev-parse', 'HEAD'])),
    arvoreLimpa: tentar(() => comando('git', ['status', '--porcelain']) === '', false),
  };
}

// ---------------------------------------------------------------------------------------------- medição

const esperar = (tempo) => new Promise((resolver) => { setTimeout(resolver, tempo); });

function criarClienteHttp(base) {
  let cookie;
  async function chamar(metodo, caminho, corpo) {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const texto = await resposta.text();
    let json = null;
    try { json = texto ? JSON.parse(texto) : null; } catch { /* corpo não JSON: segue sem detalhes */ }
    return { status: resposta.status, corpo: json, setCookie: resposta.headers.get('set-cookie') };
  }
  return {
    chamar,
    async entrar(login, senha) {
      const resposta = await chamar('POST', '/api/sessao', { login, senha });
      if (resposta.status !== 200) throw new Error(`Login recusado (HTTP ${resposta.status}${resposta.corpo?.codigo ? `, ${resposta.corpo.codigo}` : ''}).`);
      if (resposta.corpo?.usuario?.deveTrocarSenha) throw new Error('Troque a senha provisória deste usuário antes de medir.');
      cookie = (resposta.setCookie ?? '').split(';')[0];
    },
  };
}

function montarEntrada({ processoId, identificadorDaRodada, indice }) {
  const entrada = {
    processoId, tipo: 'Documento', descricao: `Vestígio sintético de medição ${identificadorDaRodada}-${indice}`,
    lacre: `MED-${identificadorDaRodada}-${indice}`, localColeta: 'Local sintético de medição',
    dataHoraColeta: new Date(Date.now() - 60_000).toISOString(), anexo: null,
    atributos: { tipoDocumento: 'Ofício sintético de medição' },
  };
  return { ...entrada, hashVestigio: calcularHashDoVestigio({ ...entrada, anexoSha256: null }) };
}

/** Uma repetição: devolve `{ resposta202Ms, ancoradoMs }` ou lança com o motivo (a repetição conta como falha). */
async function medirUmCadastro(cliente, entrada) {
  const inicio = performance.now();
  const aceite = await cliente.chamar('POST', '/api/vestigios', entrada);
  const resposta202Ms = performance.now() - inicio;
  if (aceite.status !== 202) throw new Error(`cadastro recusado (HTTP ${aceite.status}${aceite.corpo?.codigo ? `, ${aceite.corpo.codigo}` : ''})`);
  const vestigioId = aceite.corpo.vestigio.id;
  for (;;) {
    const { corpo } = await cliente.chamar('GET', `/api/vestigios/${encodeURIComponent(vestigioId)}`);
    const ancoragem = corpo?.vestigio?.ancoragem;
    if (ancoragem === 'ANCORADO') return { resposta202Ms, ancoradoMs: performance.now() - inicio };
    if (ancoragem === 'FALHA') throw new Error('o ledger recusou o cadastro (ancoragem FALHA)');
    if (performance.now() - inicio > PRAZO_DA_ANCORAGEM_MS) throw new Error(`não ancorou em ${PRAZO_DA_ANCORAGEM_MS / 1000}s`);
    await esperar(INTERVALO_DA_CONSULTA_MS);
  }
}

async function medir({ cliente, repeticoesMedidas, aoProgredir }) {
  const processos = (await cliente.chamar('GET', '/api/processos')).corpo?.processos ?? [];
  if (processos.length === 0) throw new Error('Nenhum processo cadastrado: aplique as migrations (./custody.sh up).');
  const identificadorDaRodada = crypto.randomBytes(4).toString('hex');
  const respostas = [];
  const ancoragens = [];
  let falhas = 0;
  const total = REPETICOES_DE_AQUECIMENTO + repeticoesMedidas;
  for (let indice = 1; indice <= total; indice += 1) {
    const aquecimento = indice <= REPETICOES_DE_AQUECIMENTO;
    try {
      const { resposta202Ms, ancoradoMs } = await medirUmCadastro(cliente, montarEntrada({ processoId: processos[0].id, identificadorDaRodada, indice }));
      if (!aquecimento) {
        respostas.push(resposta202Ms);
        ancoragens.push(ancoradoMs);
      }
      aoProgredir?.({ indice, total, aquecimento, ancoradoMs });
    } catch (erro) {
      if (!aquecimento) falhas += 1;
      aoProgredir?.({ indice, total, aquecimento, erro: erro.message });
    }
  }
  if (ancoragens.length === 0) throw new Error('Nenhuma repetição concluiu: não há o que resumir. Confira se a stack está de pé (./custody.sh status).');
  return { resposta202: resumir(respostas, falhas), ancorado: resumir(ancoragens, falhas) };
}

// ---------------------------------------------------------------------------------------------- execução

function lerRepeticoes(argv, env) {
  const indice = argv.indexOf('--n');
  const bruto = indice >= 0 ? argv[indice + 1] : env.CCTCC_MEDICAO_N;
  if (bruto === undefined) return REPETICOES_PADRAO;
  const valor = Number(bruto);
  if (!Number.isInteger(valor) || valor < 1) throw new Error('N deve ser um inteiro positivo.');
  return valor;
}

async function principal() {
  const { CCTCC_E2E_LOGIN: login, CCTCC_E2E_SENHA: senha } = process.env;
  if (!login || !senha) {
    console.error('Defina CCTCC_E2E_LOGIN e CCTCC_E2E_SENHA (usuário COLETOR ou CENTRAL ativo, com a senha já trocada).');
    process.exit(1);
  }
  const repeticoesMedidas = lerRepeticoes(process.argv.slice(2), process.env);
  if (repeticoesMedidas < REPETICOES_PADRAO) console.warn(`Aviso: N=${repeticoesMedidas} é menor que o mínimo recomendado (${REPETICOES_PADRAO}).`);
  const base = process.env.CCTCC_API_URL ?? `http://${process.env.API_HOST ?? '127.0.0.1'}:${process.env.API_PORT ?? 3020}`;

  const cliente = criarClienteHttp(base);
  await cliente.entrar(login, senha);
  const iniciadoEm = new Date();
  console.log(`Medindo ${repeticoesMedidas} cadastros (+ ${REPETICOES_DE_AQUECIMENTO} de aquecimento) em ${base}...`);
  const resultados = await medir({
    cliente, repeticoesMedidas,
    aoProgredir: ({ indice, total, aquecimento, ancoradoMs, erro }) => console.log(
      `  [${indice}/${total}]${aquecimento ? ' (aquecimento)' : ''} ${erro ? `FALHA: ${erro}` : `ancorado em ${ms(ancoradoMs)} ms`}`,
    ),
  });

  const relatorio = {
    iniciadoEm: iniciadoEm.toISOString(),
    configuracao: { repeticoesMedidas, repeticoesDeAquecimento: REPETICOES_DE_AQUECIMENTO, intervaloDaConsultaMs: INTERVALO_DA_CONSULTA_MS, unidade: 'ms' },
    ambiente: registrarAmbiente(),
    resultados,
  };
  fs.mkdirSync(PASTA_DE_SAIDA, { recursive: true });
  const nomeBase = path.join(PASTA_DE_SAIDA, `latencia-${carimboParaNomeDeArquivo(iniciadoEm)}`);
  fs.writeFileSync(`${nomeBase}.json`, `${JSON.stringify(relatorio, null, 2)}\n`);
  fs.writeFileSync(`${nomeBase}.md`, montarMarkdown(relatorio));
  console.log(`Gravado em ${path.relative(RAIZ_DO_REPOSITORIO, nomeBase)}.json e .md`);
}

if (require.main === module) {
  principal().catch((erro) => {
    console.error(`Falha na medição: ${erro.message}`);
    process.exit(1);
  });
}

module.exports = { medir, registrarAmbiente, montarMarkdown, carimboParaNomeDeArquivo, lerRepeticoes, montarEntrada, REPETICOES_PADRAO, REPETICOES_DE_AQUECIMENTO };
