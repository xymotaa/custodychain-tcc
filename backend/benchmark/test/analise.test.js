// Autoria: Lucas Barros Mota (2026)
// Análise sobre JSONL sintético: aquecimento excluído, falhas fora da latência, vazão, percentis, incompletude,
// consolidação, cruzamento com blocos e saída sem PEM. Todos os números são fabricados pelo teste.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  lerRegistrosDeTransacoes, lerResumoDoCaliper, analisarExecucao, consolidarExecucoes, renderizarCsv, renderizarMarkdown,
  renderizarMarkdownConsolidado,
} = require('../lib/analise');
const { analisarPasta, gravarSaidaDaExecucao, consolidarArquivos } = require('../scripts/analisar');

const registro = (rodada, indice, { latencia = 100, status = 'success', inicio = 1_000 + indice * 1_000 } = {}) => ({
  rodada, worker: 0, txId: `${rodada}-${indice}`, status, criadoEm: inicio, finalEm: inicio + latencia,
});

const ambiente = (extra = {}) => ({
  cpu: { modelo: 'cpu de teste', nucleos: 4 }, memoriaGiB: 8, sistema: 'Linux teste', node: 'v22', fabric: '3.1.5', fabricCa: '1.5.12',
  caliper: '0.7.1', fabricGateway: '1.7.1', grpcJs: '1.13.1', docker: 'Docker teste', batchTimeout: '2s', maxMessageCount: '10',
  chaincode: { nome: 'custodychain', versao: '1.0-x', sequencia: 1, canal: 'benchchannel' }, orderer: { nosRaft: 1, smartBft: false },
  outrosConteineres: 0, commit: 'abc', arvoreLimpa: true, ...extra,
});

const execucaoBase = (extra = {}) => ({
  carimbo: '20270101-000000', tipo: 'latencia', iniciadaEm: 'i', finalizadaEm: 'f', codigoDeSaida: 0,
  rodadasEsperadas: [{ label: 'latencia-escrita', txNumber: 5 }],
  alturas: { canalDeBenchmark: { nome: 'benchchannel', antes: 2, depois: 9 }, canalPrincipal: { nome: 'mychannel', antes: 20, depois: 20 } },
  avisos: [], ...extra,
});

const cincoEscritas = (latencias = [100, 200, 300, 400, 500]) => latencias.map((latencia, i) => registro('latencia-escrita', i, { latencia }));

test('o aquecimento fica fora dos resultados e as estatísticas vêm das latências dos sucessos', () => {
  const registros = [registro('aquecimento', 0, { latencia: 9_999 }), ...cincoEscritas()];

  const comAquecimento = execucaoBase({ rodadasEsperadas: [{ label: 'aquecimento', txNumber: null }, { label: 'latencia-escrita', txNumber: 5 }] });
  const analise = analisarExecucao({ execucao: comAquecimento, registros, ambiente: ambiente() });

  assert.deepEqual(analise.rodadas.map((rodada) => rodada.rodada), ['latencia-escrita']);
  const [rodada] = analise.rodadas;
  assert.equal(rodada.n, 5);
  assert.equal(rodada.mediana, 300);
  assert.equal(rodada.media, 300);
  assert.equal(rodada.minimo, 100);
  assert.equal(rodada.maximo, 500);
  assert.equal(rodada.p95, 500);
  assert.equal(analise.situacao, 'COMPLETA');
});

test('falhas são contadas mas não entram na latência', () => {
  const registros = [...cincoEscritas([100, 100, 100, 100]).slice(0, 4), registro('latencia-escrita', 4, { status: 'failed', latencia: 60_000 })];

  const [rodada] = analisarExecucao({ execucao: execucaoBase(), registros, ambiente: ambiente() }).rodadas;

  assert.equal(rodada.n, 4);
  assert.equal(rodada.falhas, 1);
  assert.equal(rodada.maximo, 100);
});

test('a vazão é sucessos / (último final - primeiro criado) em segundos', () => {
  const registros = [
    { rodada: 'latencia-escrita', worker: 0, txId: 'a', status: 'success', criadoEm: 0, finalEm: 100 },
    { rodada: 'latencia-escrita', worker: 1, txId: 'b', status: 'success', criadoEm: 500, finalEm: 1_000 },
    { rodada: 'latencia-escrita', worker: 0, txId: 'c', status: 'success', criadoEm: 900, finalEm: 2_000 },
    { rodada: 'latencia-escrita', worker: 1, txId: 'd', status: 'failed', criadoEm: 1_000, finalEm: 1_500 },
    { rodada: 'latencia-escrita', worker: 1, txId: 'e', status: 'success', criadoEm: 1_000, finalEm: 1_800 },
  ];

  const [rodada] = analisarExecucao({ execucao: execucaoBase(), registros, ambiente: ambiente() }).rodadas;

  assert.equal(rodada.janelaMs, 2_000);
  assert.equal(rodada.vazaoTps, 2); // 4 sucessos em 2 s
});

test('execução com código de saída diferente de zero, rodada ausente ou contagem errada é INCOMPLETA', () => {
  const quebrada = analisarExecucao({ execucao: execucaoBase({ codigoDeSaida: 1 }), registros: cincoEscritas(), ambiente: ambiente() });
  const semRodada = analisarExecucao({ execucao: execucaoBase(), registros: [], ambiente: ambiente() });
  const faltando = analisarExecucao({ execucao: execucaoBase(), registros: cincoEscritas().slice(0, 3), ambiente: ambiente() });
  const interrompida = analisarExecucao({ execucao: execucaoBase({ finalizadaEm: null }), registros: cincoEscritas(), ambiente: ambiente() });

  for (const analise of [quebrada, semRodada, faltando, interrompida]) assert.equal(analise.situacao, 'INCOMPLETA');
  assert.match(faltando.motivosDeIncompletude[0], /registrou 3 de 5/);
});

test('a contenção cruza os txIds com os blocos: MVCC no bloco, sem bloco é recusa de domínio e há um vencedor por ativo', () => {
  const execucao = execucaoBase({ tipo: 'contencao', rodadasEsperadas: [{ label: 'contencao-remessa', txNumber: 4, ativos: 2 }] });
  const registros = ['v1', 'm1', 'v2', 'd2'].map((id, i) => ({ ...registro('contencao-remessa', i), txId: id, status: id.startsWith('d') || id.startsWith('m') ? 'failed' : 'success' }));
  const indice = new Map([
    ['v1', { codigo: 'VALID', bytesDaTransacao: 1000 }], ['m1', { codigo: 'MVCC_READ_CONFLICT', bytesDaTransacao: 1000 }], ['v2', { codigo: 'VALID', bytesDaTransacao: 1200 }],
  ]);

  const [rodada] = analisarExecucao({ execucao, registros, indiceDeBlocos: indice, ambiente: ambiente() }).rodadas;

  assert.deepEqual(rodada.codigosDeValidacao, { VALID: 2, MVCC_READ_CONFLICT: 1, NAO_CHEGOU_AO_BLOCO: 1 });
  assert.deepEqual(rodada.contencao, { ativosEmDisputa: 2, vencedoresValidos: 2, coerente: true });
  assert.equal(rodada.bytesPorTransacao, 1100);
});

test('a tabela de resumo do Caliper é lida e a divergência de contagem vira aviso, sem falhar', () => {
  const tabela = '| Name | Succ | Fail | Send Rate |\n| latencia-escrita | 4 | 1 | 2.0 |\n+---+';
  const resumo = lerResumoDoCaliper(tabela);

  const analise = analisarExecucao({ execucao: execucaoBase(), registros: cincoEscritas(), resumoDoCaliper: resumo, ambiente: ambiente() });
  const semTabela = analisarExecucao({ execucao: execucaoBase(), registros: cincoEscritas(), resumoDoCaliper: [], ambiente: ambiente() });

  assert.deepEqual(resumo, [{ rodada: 'latencia-escrita', sucessos: 4, falhas: 1 }]);
  assert.match(analise.avisos[0], /diverge do Caliper/);
  assert.match(semTabela.avisos[0], /Não foi possível ler a tabela/);
  assert.equal(semTabela.situacao, 'COMPLETA');
});

test('a consolidação tira a mediana (mín, máx) entre execuções completas e deixa as incompletas de fora', () => {
  const execucaoComMediana = (carimbo, latencias, extra = {}) => analisarExecucao({
    execucao: execucaoBase({ carimbo, ...extra }), registros: cincoEscritas(latencias), ambiente: ambiente(),
  });
  const execucoes = [
    execucaoComMediana('1', [100, 100, 100, 100, 100]),
    execucaoComMediana('2', [300, 300, 300, 300, 300]),
    execucaoComMediana('3', [200, 200, 200, 200, 200]),
    execucaoComMediana('4', [9, 9, 9, 9, 9], { codigoDeSaida: 1 }),
  ];

  const consolidado = consolidarExecucoes(execucoes);

  const [rodada] = consolidado.rodadas;
  assert.deepEqual(rodada.mediana, { mediana: 200, minimo: 100, maximo: 300 });
  assert.equal(rodada.execucoes, 3);
  assert.deepEqual(consolidado.ignoradasPorSerem_INCOMPLETAS, ['4']);
  assert.match(renderizarMarkdownConsolidado(consolidado), /200\.0 \(100\.0-300\.0\)/);
});

test('não consolida ambientes diferentes nem consolida sem execução completa', () => {
  const a = analisarExecucao({ execucao: execucaoBase({ carimbo: '1' }), registros: cincoEscritas(), ambiente: ambiente() });
  const b = analisarExecucao({ execucao: execucaoBase({ carimbo: '2' }), registros: cincoEscritas(), ambiente: ambiente({ memoriaGiB: 64 }) });
  const incompleta = analisarExecucao({ execucao: execucaoBase({ codigoDeSaida: 2 }), registros: [], ambiente: ambiente() });

  assert.throws(() => consolidarExecucoes([a, b]), /ambientes diferentes/);
  assert.throws(() => consolidarExecucoes([incompleta]), /Nenhuma execução COMPLETA/);
});

test('a saída em arquivos (JSON, Markdown e CSV) é gerada a partir da pasta da execução e não contém PEM', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-analise-'));
  const saida = path.join(pasta, 'medicoes');
  fs.writeFileSync(path.join(pasta, 'execucao.json'), JSON.stringify({ ...execucaoBase(), ambiente: ambiente() }));
  fs.writeFileSync(path.join(pasta, 'transacoes-w0.jsonl'), `${cincoEscritas().map((r) => JSON.stringify(r)).join('\n')}\n`);

  const analise = analisarPasta(pasta);
  const base = gravarSaidaDaExecucao(analise, saida);
  const { consolidado } = consolidarArquivos([`${base}.json`], saida);

  assert.equal(lerRegistrosDeTransacoes(pasta).length, 5);
  for (const extensao of ['json', 'md', 'csv']) {
    const conteudo = fs.readFileSync(`${base}.${extensao}`, 'utf8');
    assert.equal(conteudo.includes('BEGIN'), false);
    assert.ok(conteudo.length > 0);
  }
  assert.match(fs.readFileSync(`${base}.csv`, 'utf8'), /^rodada,total,n,falhas,mediana,/);
  assert.match(renderizarCsv(analise), /latencia-escrita,5,5,0,300,300/);
  assert.match(renderizarMarkdown(analise), /Situação: \*\*COMPLETA\*\*/);
  assert.equal(consolidado.execucoes.length, 1);
});
