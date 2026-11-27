// Autoria: Lucas Barros Mota (2026)
// `npm run smoke|medir|contencao` (ou `node scripts/executar.js <smoke|latencia|vazao|contencao>`): roda UMA configuração do
// Caliper contra o canal de benchmark, registra as alturas dos canais antes e depois, coleta os blocos do período e chama a
// análise. Só escreve no canal de benchmark; a altura do canal principal é lida (e comparada) para detectar interferência.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const yaml = require('js-yaml');
const { carimboParaNomeDeArquivo } = require('../../api/scripts/latencia');
const {
  RAIZ_DO_BENCHMARK, lerConfiguracao, exigirEspacoLivre, conectar, lerAltura,
} = require('../lib/rede');
const { lerBlocos } = require('../lib/blocos');
const { diretorioDeDadosDoDocker, registrarAmbienteDoBenchmark } = require('../lib/ambiente');
const { carregarIdentidades } = require('../lib/identidades');
const { analisarPasta, gravarSaidaDaExecucao } = require('./analisar');

const TIPOS = ['smoke', 'latencia', 'vazao', 'contencao'];

/** Rodadas do arquivo de configuração: rótulo, número de transações (null se por duração) e ativos em disputa (contenção). */
function lerRodadasEsperadas(arquivoDeConfiguracao) {
  const { test } = yaml.load(fs.readFileSync(arquivoDeConfiguracao, 'utf8'));
  return test.rounds.map((rodada) => ({
    label: rodada.label,
    txNumber: rodada.txNumber ?? null,
    ativos: rodada.workload?.arguments?.ativos ?? null,
  }));
}

/** Roda o Caliper (manager + workers locais), espelhando a saída no console e no log. Devolve o código de saída. */
function rodarCaliper({ tipo, pasta, carimbo, configuracao }) {
  const binario = require.resolve('@hyperledger/caliper-cli/caliper.js');
  const log = fs.createWriteStream(path.join(pasta, 'caliper.log'));
  const argumentos = [
    binario, 'launch', 'manager',
    '--caliper-workspace', '.',
    '--caliper-networkconfig', 'gerado/networkConfig.yaml',
    '--caliper-benchconfig', `benchmarks/${tipo}.yaml`,
    '--caliper-flow-only-test',
    '--caliper-report-path', path.join(pasta, 'report.html'),
  ];
  return new Promise((resolver) => {
    const processo = spawn(process.execPath, argumentos, {
      cwd: RAIZ_DO_BENCHMARK,
      env: {
        ...process.env, CCTCC_BENCH_SAIDA: pasta, CCTCC_BENCH_EXECUCAO: carimbo, BENCH_CANAL: configuracao.canal,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const espelhar = (fluxo, destino) => fluxo.on('data', (pedaco) => { destino.write(pedaco); log.write(pedaco); });
    espelhar(processo.stdout, process.stdout);
    espelhar(processo.stderr, process.stderr);
    processo.on('close', (codigo) => { log.end(); resolver(codigo ?? 1); });
  });
}

function exigirPreparoConcluido(configuracao) {
  const estado = carregarIdentidades(configuracao.pastaGerada, configuracao.canal);
  if (!estado?.preparadoEm) throw new Error('Canal de benchmark não preparado: rode `npm run preparar` antes.');
  if (!fs.existsSync(path.join(configuracao.pastaGerada, 'networkConfig.yaml'))) throw new Error('gerado/networkConfig.yaml ausente: rode `npm run preparar`.');
}

const gravarJson = (arquivo, valor) => fs.writeFileSync(arquivo, `${JSON.stringify(valor, null, 2)}\n`);

async function principal(tipo) {
  if (!TIPOS.includes(tipo)) throw new Error(`Uso: node scripts/executar.js <${TIPOS.join('|')}>`);
  const configuracao = lerConfiguracao();
  exigirPreparoConcluido(configuracao);
  exigirEspacoLivre({ caminho: diretorioDeDadosDoDocker(), minimoGiB: configuracao.espacoMinimoGiB });

  const carimbo = carimboParaNomeDeArquivo(new Date());
  const pasta = path.join(RAIZ_DO_BENCHMARK, 'resultados', carimbo);
  fs.mkdirSync(pasta, { recursive: true });
  const execucao = {
    carimbo, tipo, iniciadaEm: new Date().toISOString(), finalizadaEm: null, codigoDeSaida: null, avisos: [],
    rodadasEsperadas: lerRodadasEsperadas(path.join(RAIZ_DO_BENCHMARK, 'benchmarks', `${tipo}.yaml`)),
    ambiente: registrarAmbienteDoBenchmark(configuracao),
    alturas: {
      canalDeBenchmark: { nome: configuracao.canal, antes: null, depois: null },
      canalPrincipal: { nome: configuracao.canalDeProducao, antes: null, depois: null },
    },
  };
  gravarJson(path.join(pasta, 'execucao.json'), execucao); // já registrada como incompleta, caso o processo seja interrompido

  const conexao = conectar(configuracao);
  try {
    execucao.alturas.canalDeBenchmark.antes = await lerAltura(conexao, configuracao.canal);
    execucao.alturas.canalPrincipal.antes = await lerAltura(conexao, configuracao.canalDeProducao);
    if (execucao.alturas.canalDeBenchmark.antes === null) throw new Error(`O canal ${configuracao.canal} não responde no peer.`);

    execucao.codigoDeSaida = await rodarCaliper({ tipo, pasta, carimbo, configuracao });

    execucao.alturas.canalDeBenchmark.depois = await lerAltura(conexao, configuracao.canal);
    execucao.alturas.canalPrincipal.depois = await lerAltura(conexao, configuracao.canalDeProducao);
    const { antes, depois } = execucao.alturas.canalPrincipal;
    if (antes !== depois) execucao.avisos.push(`A altura de ${configuracao.canalDeProducao} mudou durante a medição (${antes} -> ${depois}): houve outro uso da rede; trate a execução com cautela.`);
    const blocos = await lerBlocos(conexao, configuracao.canal, execucao.alturas.canalDeBenchmark.antes, execucao.alturas.canalDeBenchmark.depois);
    gravarJson(path.join(pasta, 'blocos.json'), blocos);
  } finally {
    conexao.fechar();
    execucao.finalizadaEm = new Date().toISOString();
    gravarJson(path.join(pasta, 'execucao.json'), execucao);
  }

  const analise = analisarPasta(pasta);
  const base = gravarSaidaDaExecucao(analise);
  console.log(`\nExecução ${carimbo} (${tipo}): ${analise.situacao}. Saída: ${path.relative(process.cwd(), base)}.{json,md,csv}`);
  for (const motivo of analise.motivosDeIncompletude) console.warn(`  INCOMPLETA: ${motivo}`);
  for (const aviso of analise.avisos) console.warn(`  AVISO: ${aviso}`);
  process.exitCode = analise.situacao === 'COMPLETA' ? 0 : 1;
}

principal(process.argv[2]).catch((erro) => {
  console.error(`executar falhou: ${erro.message}`);
  process.exit(1);
});
