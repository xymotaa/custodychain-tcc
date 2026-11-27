// Autoria: Lucas Barros Mota (2026)
// Análise PURA (sem rede e sem relógio) dos resultados do Caliper: lê o JSONL do tx observer, calcula as estatísticas por
// rodada com `resumir` (backend/api/scripts/estatisticas.js), cruza com os blocos, marca execuções incompletas,
// consolida execuções pela mediana (mín/máx) e renderiza JSON, Markdown e CSV.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { resumir, mediana } = require('../../api/scripts/estatisticas');

const PREFIXO_DO_AQUECIMENTO = 'aquecimento';
const CODIGO_VALIDO = 'VALID';
const SEM_BLOCO = 'NAO_CHEGOU_AO_BLOCO';
const METRICAS_CONSOLIDADAS = ['n', 'falhas', 'mediana', 'media', 'desvioPadrao', 'p95', 'p99', 'minimo', 'maximo', 'vazaoTps'];

const ehAquecimento = (rotulo) => rotulo.startsWith(PREFIXO_DO_AQUECIMENTO);

// ---------------------------------------------------------------------------------------------- leitura

function lerRegistrosDeTransacoes(pasta) {
  return fs.readdirSync(pasta)
    .filter((nome) => /^transacoes-w\d+\.jsonl$/.test(nome))
    .flatMap((nome) => fs.readFileSync(path.join(pasta, nome), 'utf8').split('\n').filter(Boolean).map((linha) => JSON.parse(linha)));
}

/** Linhas da tabela de resumo que o Caliper imprime: [{ rodada, sucessos, falhas }]. Devolve [] se não reconhecer nada. */
function lerResumoDoCaliper(texto) {
  const semCores = texto.replace(/\x1B\[[0-9;]*m/g, ''); // eslint-disable-line no-control-regex
  return semCores.split('\n')
    .filter((linha) => linha.trim().startsWith('|'))
    .map((linha) => linha.split('|').slice(1, -1).map((celula) => celula.trim()))
    .filter((celulas) => celulas.length >= 3 && /^\d+$/.test(celulas[1]) && /^\d+$/.test(celulas[2]))
    .map(([rodada, sucessos, falhas]) => ({ rodada, sucessos: Number(sucessos), falhas: Number(falhas) }));
}

// ---------------------------------------------------------------------------------------------- por rodada

/** Estatísticas de uma rodada. Falhas ficam FORA da latência; a vazão usa a janela de todas as transações da rodada. */
function resumirRodada(registros) {
  const sucessos = registros.filter((registro) => registro.status === 'success');
  const falhas = registros.length - sucessos.length;
  const janelaMs = registros.length ? Math.max(...registros.map((r) => r.finalEm)) - Math.min(...registros.map((r) => r.criadoEm)) : 0;
  const vazaoTps = janelaMs > 0 ? sucessos.length / (janelaMs / 1000) : 0;
  const latencias = sucessos.map((registro) => registro.finalEm - registro.criadoEm);
  const estatisticas = latencias.length ? resumir(latencias, falhas) : null;
  return {
    total: registros.length, janelaMs, ...(estatisticas ?? { n: 0, falhas }), vazaoTps,
  };
}

/** Contagem de códigos de validação das transações da rodada, cruzando os txIds com os blocos do canal. */
function contarCodigosDaRodada(registros, indiceDeBlocos) {
  const contagem = {};
  for (const registro of registros) {
    const codigo = indiceDeBlocos.get(registro.txId)?.codigo ?? SEM_BLOCO;
    contagem[codigo] = (contagem[codigo] ?? 0) + 1;
  }
  return contagem;
}

function bytesPorTransacaoDaRodada(registros, indiceDeBlocos) {
  const tamanhos = registros
    .filter((registro) => registro.status === 'success')
    .map((registro) => indiceDeBlocos.get(registro.txId)?.bytesDaTransacao)
    .filter(Number.isFinite);
  return tamanhos.length ? tamanhos.reduce((a, b) => a + b, 0) / tamanhos.length : null;
}

// ---------------------------------------------------------------------------------------------- execução

/**
 * Contenção: com `ativos` em disputa deve haver exatamente um vencedor (VALID) por ativo. Divergência indica rodada mal
 * montada ou ativo já movido, não robustez; por isso é reportada, não escondida.
 */
function conferirVencedores(registros, indiceDeBlocos, esperada) {
  if (!esperada?.ativos) return {};
  const vencedoresValidos = registros.filter((registro) => indiceDeBlocos.get(registro.txId)?.codigo === CODIGO_VALIDO).length;
  return { contencao: { ativosEmDisputa: esperada.ativos, vencedoresValidos, coerente: vencedoresValidos === esperada.ativos } };
}

function motivosDeIncompletude({ execucao, rodadas }) {
  const motivos = [];
  if (execucao.codigoDeSaida !== 0) motivos.push(`O Caliper terminou com código de saída ${execucao.codigoDeSaida}.`);
  if (!execucao.finalizadaEm) motivos.push('A execução não registrou o fim (interrompida).');
  for (const { label, txNumber } of execucao.rodadasEsperadas) {
    const total = rodadas.get(label)?.length ?? 0;
    if (total === 0) motivos.push(`A rodada ${label} não tem nenhuma transação registrada.`);
    else if (txNumber !== null && total !== txNumber) motivos.push(`A rodada ${label} registrou ${total} de ${txNumber} transações.`);
  }
  return motivos;
}

function avisosDeContencaoIncoerente(rodadas) {
  return rodadas.filter((r) => r.contencao && !r.contencao.coerente)
    .map((r) => `Contenção incoerente em ${r.rodada}: ${r.contencao.vencedoresValidos} VALID para ${r.contencao.ativosEmDisputa} ativos em disputa (esperado um por ativo); não use esta rodada sem investigar.`);
}

function conferirComOCaliper(rodadasAnalisadas, resumoDoCaliper) {
  if (resumoDoCaliper.length === 0) return ['Não foi possível ler a tabela de resumo do Caliper; contagens não conferidas (o JSONL segue válido).'];
  const avisos = [];
  for (const rodada of rodadasAnalisadas) {
    const doCaliper = resumoDoCaliper.find((linha) => linha.rodada === rodada.rodada);
    if (doCaliper && (doCaliper.sucessos !== rodada.n || doCaliper.falhas !== rodada.falhas)) {
      avisos.push(`Contagem diverge do Caliper em ${rodada.rodada}: JSONL ${rodada.n}/${rodada.falhas}, Caliper ${doCaliper.sucessos}/${doCaliper.falhas} (sucessos/falhas).`);
    }
  }
  return avisos;
}

/**
 * Análise de uma execução. `blocos` pode ser [] (sem cruzamento); o aquecimento é excluído dos resultados.
 * Entrada: { execucao, registros, blocos, indiceDeBlocos, crescimento, resumoDoCaliper, ambiente }.
 */
function analisarExecucao({
  execucao, registros, indiceDeBlocos = new Map(), crescimento = null, resumoDoCaliper = [], ambiente = null,
}) {
  const porRodada = new Map();
  for (const registro of registros) {
    if (!porRodada.has(registro.rodada)) porRodada.set(registro.rodada, []);
    porRodada.get(registro.rodada).push(registro);
  }
  const motivos = motivosDeIncompletude({ execucao, rodadas: porRodada });
  const rodadas = execucao.rodadasEsperadas
    .filter(({ label }) => !ehAquecimento(label) && porRodada.has(label))
    .map(({ label }) => {
      const doRodada = porRodada.get(label);
      return {
        rodada: label,
        ...resumirRodada(doRodada),
        codigosDeValidacao: contarCodigosDaRodada(doRodada, indiceDeBlocos),
        bytesPorTransacao: bytesPorTransacaoDaRodada(doRodada, indiceDeBlocos),
        ...conferirVencedores(doRodada, indiceDeBlocos, execucao.rodadasEsperadas.find((esperada) => esperada.label === label)),
      };
    });
  return {
    versao: 1,
    carimbo: execucao.carimbo,
    tipo: execucao.tipo,
    situacao: motivos.length === 0 ? 'COMPLETA' : 'INCOMPLETA',
    motivosDeIncompletude: motivos,
    iniciadaEm: execucao.iniciadaEm,
    finalizadaEm: execucao.finalizadaEm ?? null,
    alturas: execucao.alturas,
    crescimentoDoLedger: crescimento,
    ambiente,
    rodadas,
    avisos: [...(execucao.avisos ?? []), ...conferirComOCaliper(rodadas, resumoDoCaliper), ...avisosDeContencaoIncoerente(rodadas)],
  };
}

// ---------------------------------------------------------------------------------------------- consolidação

/** Impressão do ambiente: o que, se mudar, torna as execuções incomparáveis (VPS e máquina local nunca se misturam). */
function impressaoDoAmbiente(ambiente) {
  if (!ambiente) return 'desconhecido';
  return [ambiente.cpu?.modelo, ambiente.cpu?.nucleos, ambiente.memoriaGiB, ambiente.sistema, ambiente.docker, ambiente.node, ambiente.fabric, ambiente.caliper, ambiente.chaincode?.versao].join('|');
}

/** Mediana, mínimo e máximo, ENTRE execuções, de cada métrica de cada rodada. Só execuções COMPLETAS e do mesmo ambiente. */
function consolidarExecucoes(execucoes) {
  const completas = execucoes.filter((execucao) => execucao.situacao === 'COMPLETA');
  if (completas.length === 0) throw new Error('Nenhuma execução COMPLETA para consolidar.');
  const impressoes = new Set(completas.map((execucao) => impressaoDoAmbiente(execucao.ambiente)));
  if (impressoes.size > 1) throw new Error('As execuções têm ambientes diferentes (CPU, memória, SO, Node, Fabric ou chaincode): não se consolida ambiente VPS com local.');
  const rotulos = [...new Set(completas.flatMap((execucao) => execucao.rodadas.map((rodada) => rodada.rodada)))];
  return {
    versao: 1,
    execucoes: completas.map((execucao) => execucao.carimbo),
    ignoradasPorSerem_INCOMPLETAS: execucoes.filter((execucao) => execucao.situacao !== 'COMPLETA').map((execucao) => execucao.carimbo),
    ambiente: completas[0].ambiente,
    rodadas: rotulos.map((rotulo) => {
      const amostras = completas.flatMap((execucao) => execucao.rodadas.filter((rodada) => rodada.rodada === rotulo));
      const metricas = Object.fromEntries(METRICAS_CONSOLIDADAS.map((metrica) => {
        const valores = amostras.map((rodada) => rodada[metrica]).filter(Number.isFinite);
        return [metrica, valores.length ? { mediana: mediana(valores), minimo: Math.min(...valores), maximo: Math.max(...valores) } : null];
      }));
      return { rodada: rotulo, execucoes: amostras.length, ...metricas };
    }),
  };
}

// ---------------------------------------------------------------------------------------------- saída

const numero = (valor, casas = 1) => (Number.isFinite(valor) ? valor.toFixed(casas) : '-');
const COLUNAS_CSV = ['rodada', 'total', 'n', 'falhas', 'mediana', 'media', 'desvioPadrao', 'p95', 'p99', 'minimo', 'maximo', 'vazaoTps', 'bytesPorTransacao'];

function renderizarCsv(analise) {
  const linhas = analise.rodadas.map((rodada) => COLUNAS_CSV.map((coluna) => {
    const valor = rodada[coluna];
    return Number.isFinite(valor) ? String(Number(valor.toFixed(3))) : (typeof valor === 'string' ? valor : '');
  }).join(','));
  return [COLUNAS_CSV.join(','), ...linhas, ''].join('\n');
}

function renderizarCsvConsolidado(consolidado) {
  const cabecalho = ['rodada', 'execucoes', ...METRICAS_CONSOLIDADAS.flatMap((m) => [`${m}_mediana`, `${m}_min`, `${m}_max`])];
  const celula = (valor) => (Number.isFinite(valor) ? String(Number(valor.toFixed(3))) : '');
  const linhas = consolidado.rodadas.map((rodada) => [rodada.rodada, rodada.execucoes,
    ...METRICAS_CONSOLIDADAS.flatMap((m) => [celula(rodada[m]?.mediana), celula(rodada[m]?.minimo), celula(rodada[m]?.maximo)])].join(','));
  return [cabecalho.join(','), ...linhas, ''].join('\n');
}

function linhasDoAmbiente(ambiente) {
  if (!ambiente) return ['- Ambiente não registrado.'];
  const e = ambiente;
  return [
    `- CPU: ${e.cpu?.modelo} (${e.cpu?.nucleos} vCPU); memória: ${e.memoriaGiB} GiB; disco do Docker: ${e.discoDoDocker ?? 'indisponível'}`,
    `- Sistema operacional: ${e.sistema}; Docker: ${e.docker}`,
    `- Fabric ${e.fabric} (fabric-ca ${e.fabricCa}); Caliper ${e.caliper}; Node.js ${e.node}; fabric-gateway ${e.fabricGateway}; grpc-js ${e.grpcJs}`,
    `- Chaincode no canal de benchmark: ${e.chaincode?.nome} versão ${e.chaincode?.versao} (sequência ${e.chaincode?.sequencia}) em ${e.chaincode?.canal}`,
    `- Ordenação: Raft de ${e.orderer?.nosRaft} nó; SmartBFT: ${e.orderer?.smartBft ? 'sim' : 'não'}; BatchTimeout ${e.batchTimeout}; MaxMessageCount ${e.maxMessageCount}`,
    `- Outros contêineres em execução (sem nomes): ${e.outrosConteineres}`,
    `- Commit do repositório: ${e.commit}${e.arvoreLimpa ? '' : ' (com alterações não commitadas)'}`,
  ];
}

function linhaDaRodada(rodada) {
  return `| ${rodada.rodada} | ${rodada.n} | ${rodada.falhas} | ${[rodada.mediana, rodada.media, rodada.desvioPadrao, rodada.p95, rodada.p99, rodada.minimo, rodada.maximo].map((v) => numero(v)).join(' | ')} | ${numero(rodada.vazaoTps, 2)} | ${numero(rodada.bytesPorTransacao, 0)} |`;
}

function renderizarMarkdown(analise) {
  const crescimento = analise.crescimentoDoLedger;
  return [
    `# Medição com Caliper: ${analise.tipo} (${analise.carimbo})`,
    '',
    `Situação: **${analise.situacao}**. Início ${analise.iniciadaEm}; fim ${analise.finalizadaEm ?? 'não registrado'}.`,
    ...analise.motivosDeIncompletude.map((motivo) => `- INCOMPLETA: ${motivo}`),
    '',
    '## Resultados por rodada (latência em ms; aquecimento excluído; falhas fora da latência)',
    '',
    '| Rodada | n | Falhas | Mediana | Média | Desvio | p95 | p99 | Mínimo | Máximo | Vazão (tps) | Bytes/tx |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...analise.rodadas.map(linhaDaRodada),
    '',
    'Vazão = sucessos / (último final - primeiro criado) da rodada. Desvio amostral (n - 1); percentis pelo posto mais próximo.',
    '',
    '## Códigos de validação por rodada (lidos dos blocos)',
    '',
    ...analise.rodadas.map((rodada) => `- ${rodada.rodada}: ${Object.entries(rodada.codigosDeValidacao).map(([codigo, quantidade]) => `${codigo}=${quantidade}`).join(', ') || 'sem dados'}`),
    ...analise.rodadas.filter((rodada) => rodada.contencao).map(({ rodada, contencao }) => `- ${rodada}: ${contencao.vencedoresValidos} vencedores VALID para ${contencao.ativosEmDisputa} ativos em disputa (${contencao.coerente ? 'coerente: um por ativo' : 'INCOERENTE: confira o log'}). As demais falhas sem bloco são recusas de domínio no endosso.`),
    '',
    '## Crescimento do ledger (blocos do canal de benchmark nesta execução)',
    '',
    crescimento
      ? `- Blocos: ${crescimento.blocos}; transações: ${crescimento.transacoes}; bytes totais: ${crescimento.bytesTotais}; bytes/bloco: ${numero(crescimento.bytesPorBloco, 0)}; bytes/transação: ${numero(crescimento.bytesPorTransacao, 0)}`
      : '- Não coletado nesta execução.',
    '',
    '## Alturas dos canais',
    '',
    `- ${analise.alturas?.canalDeBenchmark?.nome}: ${analise.alturas?.canalDeBenchmark?.antes} -> ${analise.alturas?.canalDeBenchmark?.depois}`,
    `- ${analise.alturas?.canalPrincipal?.nome}: ${analise.alturas?.canalPrincipal?.antes} -> ${analise.alturas?.canalPrincipal?.depois}`,
    '',
    '## Ambiente',
    '',
    ...linhasDoAmbiente(analise.ambiente),
    '',
    ...(analise.avisos.length ? ['## Avisos', '', ...analise.avisos.map((aviso) => `- ${aviso}`), ''] : []),
  ].join('\n');
}

function renderizarMarkdownConsolidado(consolidado) {
  const celula = (metrica) => (metrica ? `${numero(metrica.mediana)} (${numero(metrica.minimo)}-${numero(metrica.maximo)})` : '-');
  return [
    '# Medição com Caliper: consolidado (mediana entre execuções, mín-máx entre parênteses)',
    '',
    `Execuções COMPLETAS consolidadas (${consolidado.execucoes.length}): ${consolidado.execucoes.join(', ')}.`,
    ...(consolidado.ignoradasPorSerem_INCOMPLETAS.length ? [`Ignoradas por serem INCOMPLETAS: ${consolidado.ignoradasPorSerem_INCOMPLETAS.join(', ')}.`] : []),
    '',
    '| Rodada | Execuções | Falhas | Mediana (ms) | p95 (ms) | p99 (ms) | Vazão (tps) |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...consolidado.rodadas.map((r) => `| ${r.rodada} | ${r.execucoes} | ${celula(r.falhas)} | ${celula(r.mediana)} | ${celula(r.p95)} | ${celula(r.p99)} | ${celula(r.vazaoTps)} |`),
    '',
    '## Ambiente',
    '',
    ...linhasDoAmbiente(consolidado.ambiente),
    '',
  ].join('\n');
}

module.exports = {
  ehAquecimento, lerRegistrosDeTransacoes, lerResumoDoCaliper, resumirRodada, contarCodigosDaRodada, analisarExecucao,
  impressaoDoAmbiente, consolidarExecucoes, renderizarCsv, renderizarCsvConsolidado, renderizarMarkdown, renderizarMarkdownConsolidado,
  CODIGO_VALIDO, SEM_BLOCO,
};
