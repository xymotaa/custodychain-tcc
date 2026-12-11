// Autoria: Lucas Barros Mota (2026)
// Teste de carga de LEITURA (revisão do Rodrigo, 09/12/2026, R-05; SPEC docs/spec-revisao-rodrigo-09-12-2026.md, A.8, A.14 e seção D).
// Sobe um MySQL DESCARTÁVEL (`cctcc-carga-mysql`, 127.0.0.1:3309, dados em tmpfs), aplica as migrations 001 a 014, gera a massa sintética,
// aplica a 015 sobre a massa já povoada, mede cada cenário pela API REAL em processo e remove o contêiner (também em falha).
//
// Uso:   npm run carga:leitura -- [--tamanhos 10000,50000] [--repeticoes 30] [--aquecimentos 5] [--clientes 10]
//                                 [--saida <pasta>] [--mysqld=<opção do servidor> ...]
//        ./custody.sh carga-leitura [as mesmas opções]
// Saída: docs/medicoes/leitura-<AAAAMMDD>/ (ambiente.json, resultados.json, resultados.md).
// Segurança: não lê backend/.env; não usa o MySQL do projeto (`cctcc-mysql`, 3308) nem qualquer outro contêiner; a senha do contêiner é gerada
// na hora e nunca é impressa nem gravada; recusa um banco que não termine em `_carga` ou que seja o MYSQL_DATABASE/MYSQL_TEST_DATABASE do ambiente.
'use strict';

const { performance } = require('node:perf_hooks');
const mysql = require('mysql2/promise');
const { aplicarMigrations } = require('./migrate');
const {
  BANCO_DE_CARGA, imagemDoProjeto, exigirBancoDeCarga, opcoesDeConexao, comConteinerDescartavel,
} = require('./carga-leitura/conteiner');
const { gerarMassa, descreverMassa, SQL_DA_MARCA_EXTRA, ANO_DA_MASSA } = require('./carga-leitura/massa');
const { montarCenarios } = require('./carga-leitura/cenarios');
const {
  subirApi, criarClienteHttp, medirSequencial, medirConcorrente, explicarCenario,
} = require('./carga-leitura/medicao');
const { reservarPastaDeSaida, registrarAmbiente, avaliarContraAsMetas, gravarSaida } = require('./carga-leitura/relatorio');

const PADRAO = Object.freeze({ tamanhos: [10_000, 50_000], repeticoes: 30, aquecimentos: 5, clientes: 10 });
const ULTIMA_MIGRATION_ANTES_DA_015 = '014';
const ERRNO_SIGNAL_DO_TRIGGER = 1644;
const TABELAS_ANALISADAS = ['vestigio', 'anexo', 'lacre', 'movimentacao', 'descarte', 'registro_ledger', 'processo', 'interveniente', 'vinculo_processo', 'log_auditoria'];

const registrar = (mensagem) => process.stderr.write(`[carga-leitura ${new Date().toTimeString().slice(0, 8)}] ${mensagem}\n`);

function lerArgumentos(argv) {
  const opcoes = { ...PADRAO, saida: null, opcoesDoServidor: [] };
  const inteiro = (nome, valor, minimo) => {
    const numero = Number(valor);
    if (!Number.isInteger(numero) || numero < minimo) throw new Error(`${nome} inválido: ${valor}`);
    return numero;
  };
  for (let indice = 0; indice < argv.length; indice += 1) {
    const argumento = argv[indice];
    const proximo = () => { indice += 1; if (indice >= argv.length) throw new Error(`${argumento} exige um valor.`); return argv[indice]; };
    if (argumento === '--tamanhos') opcoes.tamanhos = proximo().split(',').map((valor) => inteiro('tamanho', valor, 1000));
    else if (argumento === '--repeticoes') opcoes.repeticoes = inteiro('repeticoes', proximo(), 1);
    else if (argumento === '--aquecimentos') opcoes.aquecimentos = inteiro('aquecimentos', proximo(), 1);
    else if (argumento === '--clientes') opcoes.clientes = inteiro('clientes', proximo(), 1);
    else if (argumento === '--saida') opcoes.saida = proximo();
    else if (argumento.startsWith('--mysqld=')) opcoes.opcoesDoServidor.push(`--${argumento.slice('--mysqld='.length).replace(/^--/, '')}`);
    else throw new Error(`Opção desconhecida: ${argumento}`);
  }
  return opcoes;
}

const slug = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const preencher = (numero, tamanho) => String(numero).padStart(tamanho, '0');

// ---------------------------------------------------------------------------------------------- banco

async function recriarBanco(credenciais) {
  exigirBancoDeCarga(BANCO_DE_CARGA);
  const conexao = await mysql.createConnection({ ...opcoesDeConexao({ ...credenciais.ddl, banco: undefined }), multipleStatements: true });
  try {
    await conexao.query(`DROP DATABASE IF EXISTS \`${BANCO_DE_CARGA}\`; CREATE DATABASE \`${BANCO_DE_CARGA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  } finally {
    await conexao.end();
  }
}

const abrirConexaoDeDdl = (credenciais) => mysql.createConnection({ ...opcoesDeConexao({ ...credenciais.ddl, banco: BANCO_DE_CARGA }), multipleStatements: true });

async function lerAmbienteDoMysql(conexao) {
  const [[linha]] = await conexao.query('SELECT VERSION() AS versao, @@innodb_buffer_pool_size AS tamanhoDoPool, @@max_connections AS conexoes');
  return { versao: linha.versao, innodbBufferPoolSize: Number(linha.tamanhoDoPool), maxConnections: Number(linha.conexoes) };
}

/** O trigger da 015 tem de recusar o retrocesso da marca e a alteração de coluna imutável (RN03), com o papel de DDL (o mais permissivo). */
async function conferirTriggerDaMarca(conexao) {
  const recusou = async (sql) => {
    try { await conexao.query(sql); return false; } catch (erro) { return erro.errno === ERRNO_SIGNAL_DO_TRIGGER; }
  };
  return {
    marcaNaoVoltaAZero: await recusou('UPDATE vestigio SET custodia_comprometida = 0 WHERE custodia_comprometida = 1 LIMIT 1'),
    colunaImutavelRecusada: await recusou("UPDATE vestigio SET descricao = 'adulterada' LIMIT 1"),
  };
}

// ---------------------------------------------------------------------------------------------- alvos dos cenários

/** Valores REAIS da massa que os filtros procuram (um vestígio Armazenado perto do meio da tabela, um Descartado e um do Externo). */
async function descobrirAlvos(conexao, tamanho) {
  const um = async (sql, valores = []) => {
    const [[linha]] = await conexao.query(sql, valores);
    if (!linha) throw new Error(`Alvo não encontrado: ${sql.replace(/\s+/g, ' ').slice(0, 120)}`);
    return linha;
  };
  const idDoSessao = async (chave) => String((await um('SELECT id FROM interveniente WHERE login = ?', [`carga.sessao.${chave}`])).id);
  const sessoes = {};
  for (const chave of ['admin', 'central', 'coletor', 'perito', 'externo']) sessoes[chave] = await idDoSessao(chave);

  const alvo = await um(`
    SELECT v.id, v.rotulo_evidencia AS rotulo, v.hash_sha256 AS hash, v.data_hora_coleta AS coleta, v.processo_id AS processoId, t.categoria,
           pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, resp.nome AS responsavelNome
      FROM vestigio v JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id JOIN processo pr ON pr.id = v.processo_id
      JOIN interveniente resp ON resp.id = v.custodiante_atual_id
     WHERE v.estado = 'Armazenado' AND v.id % 40 = 2 AND v.id >= ? ORDER BY v.id LIMIT 1`, [Math.floor(tamanho / 2)]);
  const anexo = await um("SELECT hash_sha256 AS hash FROM anexo WHERE vestigio_id = ? AND tipo = 'FOTOGRAFIA'", [alvo.id]);
  const descartado = await um("SELECT id FROM vestigio WHERE estado = 'Descartado' AND id >= ? ORDER BY id LIMIT 1", [Math.floor(tamanho / 2)]);
  const doExterno = await um(`
    SELECT v.id, v.rotulo_evidencia AS rotulo FROM vestigio v JOIN vinculo_processo vp ON vp.processo_id = v.processo_id AND vp.interveniente_id = ?
     WHERE v.estado = 'Armazenado' ORDER BY v.id LIMIT 1 OFFSET 200`, [sessoes.externo]);
  const semVinculo = await um(`
    SELECT v.id FROM vestigio v WHERE NOT EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = v.processo_id) ORDER BY v.id LIMIT 1 OFFSET 100`);

  const aposORotuloDe = (rotulo) => rotulo.slice(rotulo.indexOf('-') + 1, -1); // "2026-2500" para RE-2026-25002
  return {
    sessoes,
    alvos: {
      vestigioId: alvo.id,
      vestigioDescartadoId: descartado.id,
      vestigioDoExternoId: doExterno.id,
      vestigioSemVinculoId: semVinculo.id,
      rotuloExato: alvo.rotulo,
      rotuloTrecho: aposORotuloDe(alvo.rotulo),
      rotuloTrechoDoExterno: aposORotuloDe(doExterno.rotulo),
      procedimentoNumero: alvo.procedimentoNumero,
      procedimentoNome: `Carga ${preencher(alvo.processoId, 4).slice(0, 3)}`,
      processoId: alvo.processoId,
      categoria: alvo.categoria,
      hashDoVestigio: alvo.hash,
      hashDeAnexo: anexo.hash,
      responsavelNome: alvo.responsavelNome,
      lacre: `LAC-${preencher(alvo.id, 6)}`,
      coletaEm: new Date(`${String(alvo.coleta).replace(' ', 'T')}Z`),
    },
  };
}

/** Total de cada lista sem filtro, pela própria API (as páginas "do meio" e "última" dependem dele). */
async function descobrirTotais(cliente, sessoes) {
  const total = async (caminho, perfil) => {
    const resposta = await cliente.requisitar(caminho, sessoes[perfil], { guardarCorpo: true });
    if (resposta.status !== 200 || !Number.isInteger(resposta.corpo?.total)) throw new Error(`Falha ao contar ${caminho} (${perfil}): HTTP ${resposta.status}`);
    return resposta.corpo.total;
  };
  return {
    vestigios: await total('/api/vestigios', 'admin'),
    arquivo: await total('/api/arquivo', 'central'),
    movimentacoes: await total('/api/movimentacoes', 'admin'),
    processos: await total('/api/processos', 'admin'),
    usuarios: await total('/api/usuarios', 'admin'),
    vestigiosDoExterno: await total('/api/vestigios', 'externo'),
  };
}

// ---------------------------------------------------------------------------------------------- um tamanho de massa

async function medirTamanho({ credenciais, tamanho, parametros }) {
  registrar(`=== massa de ${tamanho} vestígios ===`);
  await recriarBanco(credenciais);
  const conexao = await abrirConexaoDeDdl(credenciais);
  let api;
  let cliente;
  try {
    await aplicarMigrations(conexao, { ate: ULTIMA_MIGRATION_ANTES_DA_015 });
    let inicio = performance.now();
    await gerarMassa(conexao, { tamanho, aoAvancar: (passo) => { if (!passo.startsWith('registro_ledger')) registrar(`  massa: ${passo}`); } });
    const geracaoMs = performance.now() - inicio;

    inicio = performance.now();
    const aplicadas = await aplicarMigrations(conexao);
    const migration015Ms = performance.now() - inicio;
    if (aplicadas.join() !== '015_escala_e_nao_conformidade.sql') throw new Error(`A 015 deveria ser a única migration pendente (aplicadas: ${aplicadas.join(', ') || 'nenhuma'}).`);
    registrar(`  migration 015 sobre ${tamanho} vestígios: ${migration015Ms.toFixed(0)} ms`);
    await conexao.query(SQL_DA_MARCA_EXTRA);
    const triggers = await conferirTriggerDaMarca(conexao);

    inicio = performance.now();
    await conexao.query(`ANALYZE TABLE ${TABELAS_ANALISADAS.join(', ')}`);
    const analyzeMs = performance.now() - inicio;

    const massa = await descreverMassa(conexao);
    const mysqlAmbiente = await lerAmbienteDoMysql(conexao);
    const { sessoes, alvos } = await descobrirAlvos(conexao, tamanho);

    api = await subirApi({ opcoesDoPool: opcoesDeConexao({ ...credenciais.app, banco: BANCO_DE_CARGA }) });
    cliente = criarClienteHttp(api.porta);
    const totais = await descobrirTotais(cliente, sessoes);
    const cenarios = montarCenarios(alvos, totais).map((cenario) => ({ ...cenario, id: `${cenario.grupo}/${cenario.perfil}/${slug(cenario.titulo)}` }));
    const repetidos = cenarios.map((c) => c.id).filter((id, i, todos) => todos.indexOf(id) !== i);
    if (repetidos.length) throw new Error(`Cenários com id repetido: ${[...new Set(repetidos)].join(', ')}`);

    const resultadosDosCenarios = [];
    for (const cenario of cenarios) {
      const resultado = await medirSequencial(cliente, cenario, sessoes, parametros);
      registrar(`  ${cenario.id}: ${resultado.medida ? `p95 ${resultado.medida.p95.toFixed(1)} ms` : `FALHA ${resultado.erro ?? ''}`}`);
      resultadosDosCenarios.push({ ...resultado, explain: cenario.explain === true });
    }
    const resultadosDaConcorrencia = [];
    for (const cenario of cenarios.filter((c) => c.concorrente)) {
      const resultado = await medirConcorrente(cliente, cenario, sessoes, parametros);
      registrar(`  [${parametros.clientes} clientes] ${cenario.id}: ${resultado.medida ? `p95 ${resultado.medida.p95.toFixed(1)} ms` : 'FALHA'}`);
      resultadosDaConcorrencia.push(resultado);
    }
    const planos = new Map();
    for (const cenario of cenarios.filter((c) => c.explain)) {
      const inicioDoPlano = performance.now();
      planos.set(cenario.id, await explicarCenario({ cliente, captura: api.captura, cenario, sessoes, conexao }));
      registrar(`  EXPLAIN ANALYZE ${cenario.id}: ${(performance.now() - inicioDoPlano).toFixed(0)} ms`);
    }
    for (const resultado of resultadosDosCenarios) resultado.explicacoes = planos.get(resultado.id) ?? [];

    const resultado = {
      tamanho, anoDosRotulos: ANO_DA_MASSA, parametros, massa, mysql: mysqlAmbiente, triggers, totais,
      tempos: { geracaoMs, migration015Ms, analyzeMs }, cenarios: resultadosDosCenarios, concorrencia: resultadosDaConcorrencia,
      errosInternosDaApi: api.errosInternos.length,
    };
    avaliarContraAsMetas(resultado);
    return resultado;
  } finally {
    cliente?.encerrar();
    await api?.encerrar();
    await conexao.end();
  }
}

// ---------------------------------------------------------------------------------------------- principal

function observacoesDe(resultados) {
  const observacoes = [];
  for (const resultado of resultados) {
    if (resultado.errosInternosDaApi) observacoes.push(`${resultado.tamanho} vestígios: a API registrou ${resultado.errosInternosDaApi} erro(s) interno(s) (500) durante a medição.`);
    if (!resultado.triggers.marcaNaoVoltaAZero || !resultado.triggers.colunaImutavelRecusada) observacoes.push(`${resultado.tamanho} vestígios: o trigger da 015 NÃO recusou: ${JSON.stringify(resultado.triggers)}.`);
  }
  return observacoes;
}

async function main(argv) {
  const opcoes = lerArgumentos(argv);
  const parametros = { aquecimentos: opcoes.aquecimentos, repeticoes: opcoes.repeticoes, clientes: opcoes.clientes };
  const agora = new Date();
  const pasta = reservarPastaDeSaida(agora, opcoes.saida ?? undefined);
  const resultados = [];
  let mysqlAmbiente;

  // Cada tamanho concluído já grava a saída (o seguinte pode demorar ou falhar sem perder o que foi medido).
  const gravar = () => gravarSaida({
    pasta, resultados, observacoes: observacoesDe(resultados),
    ambiente: registrarAmbiente({ agora, banco: mysqlAmbiente, tamanhos: opcoes.tamanhos, opcoesDoServidor: opcoes.opcoesDoServidor, imagem: imagemDoProjeto() }),
  });

  await comConteinerDescartavel(async (credenciais) => {
    for (const tamanho of opcoes.tamanhos) {
      const resultado = await medirTamanho({ credenciais, tamanho, parametros });
      mysqlAmbiente = resultado.mysql;
      resultados.push(resultado);
      gravar();
    }
  }, { opcoesDoServidor: opcoes.opcoesDoServidor });

  registrar(`Resultados em ${pasta}`);
  for (const resultado of resultados) {
    registrar(`${resultado.tamanho} vestígios: ${resultado.resumo.dentroDaMeta}/${resultado.resumo.cenarios} cenários e ${resultado.resumo.concorrenciasDentroDaMeta}/${resultado.resumo.concorrencias} concorrências dentro da meta.`);
  }
}

module.exports = { lerArgumentos };

if (require.main === module) {
  main(process.argv.slice(2)).catch((erro) => {
    process.stderr.write(`Falha no teste de carga: ${erro.message}\n`);
    process.exit(1);
  });
}
