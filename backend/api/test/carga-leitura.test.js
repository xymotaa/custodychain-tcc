// Autoria: Lucas Barros Mota (2026)
// Partes puras do teste de carga de leitura: as guardas do contêiner descartável, os argumentos, a coerência dos cenários com o contrato
// das consultas e a comparação com as metas. Nada aqui sobe contêiner nem toca em banco.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const contrato = require('../../contracts/consultas.json');
const { exigirBancoDeCarga } = require('../scripts/carga-leitura/conteiner');
const { montarCenarios } = require('../scripts/carga-leitura/cenarios');
const { avaliarContraAsMetas, metaDeUmClienteMs } = require('../scripts/carga-leitura/relatorio');
const { lerArgumentos } = require('../scripts/carga-leitura');

test('guarda do banco: só aceita nome terminado em _carga e diferente do banco da aplicação e do de teste', () => {
  assert.doesNotThrow(() => exigirBancoDeCarga('custodychain_carga', {}));
  assert.throws(() => exigirBancoDeCarga('custodychain', {}), /_carga/);
  assert.throws(() => exigirBancoDeCarga('custodychain_test', {}), /_carga/);
  assert.throws(() => exigirBancoDeCarga('custodychain_carga; DROP DATABASE x', {}), /_carga/);
  assert.throws(() => exigirBancoDeCarga('custodychain_carga', { MYSQL_DATABASE: 'custodychain_carga' }), /MYSQL_DATABASE/);
  assert.throws(() => exigirBancoDeCarga('custodychain_carga', { MYSQL_TEST_DATABASE: 'custodychain_carga' }), /MYSQL_TEST_DATABASE/);
  assert.throws(() => exigirBancoDeCarga(undefined, {}), /_carga/);
});

test('argumentos: padrões do SPEC, tamanhos parametrizáveis e recusa do que não existe', () => {
  assert.deepEqual(lerArgumentos([]), { tamanhos: [10_000, 50_000], repeticoes: 30, aquecimentos: 5, clientes: 10, saida: null, opcoesDoServidor: [] });
  const opcoes = lerArgumentos(['--tamanhos', '2000,5000', '--repeticoes', '3', '--mysqld=innodb-buffer-pool-size=1G']);
  assert.deepEqual(opcoes.tamanhos, [2000, 5000]);
  assert.equal(opcoes.repeticoes, 3);
  assert.deepEqual(opcoes.opcoesDoServidor, ['--innodb-buffer-pool-size=1G']);
  assert.throws(() => lerArgumentos(['--tamanhos', '5']), /tamanho inválido/);
  assert.throws(() => lerArgumentos(['--porta', '1']), /desconhecida/);
});

test('cenários só usam parâmetros do contrato consultas.json e têm ids distintos', () => {
  const alvos = {
    vestigioId: 10, vestigioDescartadoId: 11, vestigioDoExternoId: 12, vestigioSemVinculoId: 13, rotuloExato: 'RE-2026-0010', rotuloTrecho: '2026-001',
    rotuloTrechoDoExterno: '2026-002', procedimentoNumero: 'IPL 00001/2026.900001', procedimentoNome: 'Carga 000', processoId: 5, categoria: 'ARMA',
    hashDoVestigio: 'a'.repeat(64), hashDeAnexo: 'b'.repeat(64), responsavelNome: 'Carga CUSTODIA 0001', lacre: 'LAC-000010', coletaEm: new Date('2026-05-01T00:00:00Z'),
  };
  const totais = { vestigios: 10_000, arquivo: 4000, movimentacoes: 17_500, processos: 104, usuarios: 300, vestigiosDoExterno: 2000 };
  const cenarios = montarCenarios(alvos, totais);
  const permitidos = {
    '/api/vestigios': new Set(contrato.vestigios.parametros), '/api/arquivo': new Set(contrato.arquivo.parametros),
    '/api/movimentacoes': new Set(contrato.movimentacoes.parametros), '/api/processos': new Set(contrato.processos.parametros),
    '/api/usuarios': new Set(contrato.usuarios.parametros),
  };
  for (const cenario of cenarios) {
    const { pathname, searchParams } = new URL(cenario.caminho, 'http://localhost');
    const aceitos = permitidos[pathname];
    if (!aceitos) continue;
    for (const nome of searchParams.keys()) assert.ok(aceitos.has(nome), `${cenario.titulo}: parâmetro "${nome}" fora do contrato de ${pathname}`);
  }
  const ids = cenarios.map((c) => `${c.grupo}/${c.perfil}/${c.titulo}`);
  assert.equal(new Set(ids).size, ids.length);
  const paginas = cenarios.filter((c) => c.titulo.startsWith('Última página')).map((c) => c.caminho);
  assert.ok(paginas.includes('/api/vestigios?pagina=500'), 'a última página de 10 mil vestígios com 20 por página é a 500');
});

test('metas: p95 de 150 ms até 10 mil, 300 ms acima; 1 s com 10 clientes; falha ou sem amostra fica fora', () => {
  assert.equal(metaDeUmClienteMs(10_000), 150);
  assert.equal(metaDeUmClienteMs(50_000), 300);
  const resultado = {
    tamanho: 50_000,
    cenarios: [
      { id: 'a', falhas: 0, medida: { p95: 299.9 } }, { id: 'b', falhas: 0, medida: { p95: 300.1 } }, { id: 'c', falhas: 1, medida: { p95: 10 } }, { id: 'd', falhas: 1, medida: null },
    ],
    concorrencia: [{ id: 'e', falhas: 0, medida: { p95: 1000 } }, { id: 'f', falhas: 0, medida: { p95: 1000.1 } }],
  };
  avaliarContraAsMetas(resultado);
  assert.deepEqual(resultado.resumo.foraDaMeta, ['b', 'c', 'd']);
  assert.deepEqual(resultado.resumo.concorrenciasForaDaMeta, ['f']);
});
