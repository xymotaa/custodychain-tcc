// Autoria: Lucas Barros Mota (2026)
// `npm run analisar -- resultados/<carimbo>`: gera docs/medicoes/caliper-<carimbo>.{json,md,csv} de UMA execução.
// `npm run analisar -- --consolidar [arquivos.json]`: mediana (mín-máx) entre as execuções COMPLETAS (padrão: todas as de
// docs/medicoes, exceto smoke). Execução INCOMPLETA é marcada e fica fora da consolidação. Execuções de ambientes
// diferentes nunca são consolidadas.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { RAIZ_DO_BENCHMARK } = require('../lib/rede');
const { resumirCrescimento, indexarTransacoes } = require('../lib/blocos');
const {
  lerRegistrosDeTransacoes, lerResumoDoCaliper, analisarExecucao, consolidarExecucoes,
  renderizarCsv, renderizarCsvConsolidado, renderizarMarkdown, renderizarMarkdownConsolidado,
} = require('../lib/analise');

const PASTA_DAS_MEDICOES = path.resolve(RAIZ_DO_BENCHMARK, '..', '..', 'docs', 'medicoes');
const PADRAO_DE_ARQUIVO_DE_EXECUCAO = /^caliper-\d{8}-\d{6}\.json$/;

const lerJson = (arquivo) => JSON.parse(fs.readFileSync(arquivo, 'utf8'));
const lerSeExistir = (arquivo, ler, padrao) => (fs.existsSync(arquivo) ? ler(arquivo) : padrao);

/** Analisa a pasta de uma execução e devolve o objeto de análise (não escreve nada). */
function analisarPasta(pasta) {
  const execucao = lerJson(path.join(pasta, 'execucao.json'));
  const blocos = lerSeExistir(path.join(pasta, 'blocos.json'), lerJson, []);
  const resumoDoCaliper = lerSeExistir(path.join(pasta, 'caliper.log'), (arquivo) => lerResumoDoCaliper(fs.readFileSync(arquivo, 'utf8')), []);
  return analisarExecucao({
    execucao,
    registros: lerRegistrosDeTransacoes(pasta),
    indiceDeBlocos: indexarTransacoes(blocos),
    crescimento: blocos.length ? resumirCrescimento(blocos) : null,
    resumoDoCaliper,
    ambiente: execucao.ambiente ?? null,
  });
}

function gravarSaidaDaExecucao(analise, pastaDeSaida = PASTA_DAS_MEDICOES) {
  fs.mkdirSync(pastaDeSaida, { recursive: true });
  const base = path.join(pastaDeSaida, `caliper-${analise.carimbo}`);
  fs.writeFileSync(`${base}.json`, `${JSON.stringify(analise, null, 2)}\n`);
  fs.writeFileSync(`${base}.md`, renderizarMarkdown(analise));
  fs.writeFileSync(`${base}.csv`, renderizarCsv(analise));
  return base;
}

function consolidarArquivos(arquivos, pastaDeSaida = PASTA_DAS_MEDICOES) {
  const execucoes = arquivos.map(lerJson).filter((execucao) => execucao.tipo !== 'smoke');
  const consolidado = consolidarExecucoes(execucoes);
  fs.mkdirSync(pastaDeSaida, { recursive: true });
  const base = path.join(pastaDeSaida, `caliper-consolidado-${execucoes.map((e) => e.carimbo).sort().at(-1)}`);
  fs.writeFileSync(`${base}.json`, `${JSON.stringify(consolidado, null, 2)}\n`);
  fs.writeFileSync(`${base}.md`, renderizarMarkdownConsolidado(consolidado));
  fs.writeFileSync(`${base}.csv`, renderizarCsvConsolidado(consolidado));
  return { base, consolidado };
}

function arquivosDeExecucaoNasMedicoes(pasta = PASTA_DAS_MEDICOES) {
  return fs.readdirSync(pasta).filter((nome) => PADRAO_DE_ARQUIVO_DE_EXECUCAO.test(nome)).sort().map((nome) => path.join(pasta, nome));
}

function principal(argumentos) {
  if (argumentos[0] === '--consolidar') {
    const arquivos = argumentos.length > 1 ? argumentos.slice(1) : arquivosDeExecucaoNasMedicoes();
    const { base, consolidado } = consolidarArquivos(arquivos);
    console.log(`Consolidado de ${consolidado.execucoes.length} execução(ões) COMPLETA(S): ${path.relative(process.cwd(), base)}.{json,md,csv}`);
    if (consolidado.execucoes.length < 3) console.warn('AVISO: a metodologia pede 3 execuções independentes; há menos que isso.');
    return;
  }
  if (!argumentos[0]) throw new Error('Uso: npm run analisar -- resultados/<carimbo>  |  npm run analisar -- --consolidar [arquivos.json]');
  const analise = analisarPasta(path.resolve(argumentos[0]));
  const base = gravarSaidaDaExecucao(analise);
  console.log(`Execução ${analise.carimbo} (${analise.tipo}): ${analise.situacao}. Saída: ${path.relative(process.cwd(), base)}.{json,md,csv}`);
  for (const motivo of analise.motivosDeIncompletude) console.warn(`  INCOMPLETA: ${motivo}`);
  for (const aviso of analise.avisos) console.warn(`  AVISO: ${aviso}`);
}

if (require.main === module) {
  try {
    principal(process.argv.slice(2));
  } catch (erro) {
    console.error(`analisar falhou: ${erro.message}`);
    process.exit(1);
  }
}

module.exports = { analisarPasta, gravarSaidaDaExecucao, consolidarArquivos, PASTA_DAS_MEDICOES };
