// Autoria: Lucas Barros Mota (2026)
// Medição do teste de carga de leitura: sobe a API REAL em processo (`criarApp` + repositórios MySQL reais + casos de uso reais) sobre o banco
// descartável, com SESSÃO FIXA por perfil (sem wallet nem gateway), e mede cada cenário por HTTP em loopback (inclui a serialização da
// resposta). Também captura o SQL que cada cenário executa para salvar o EXPLAIN ANALYZE das consultas canônicas.
'use strict';

const http = require('node:http');
const { performance } = require('node:perf_hooks');
const mysql = require('mysql2/promise');
const { format: formatarSql } = require('mysql2');
const { resumir } = require('../estatisticas');
const { criarApp } = require('../../src/http/app');
const { criarUnidadeDeTrabalho } = require('../../src/infra/unidadeDeTrabalho');
const { criarCasosDeUsoDeUsuarios } = require('../../src/application/usuarios');
const { criarCasosDeUsoDeVestigios } = require('../../src/application/vestigios');
const { criarCasosDeUsoDoArquivo } = require('../../src/application/arquivo');
const { criarCasosDeProcessos } = require('../../src/application/processos');
const { criarCasosDoPainel } = require('../../src/application/painel');
const { criarCasosDeMovimentacoes } = require('../../src/application/movimentacoes');
const { criarCasosDeMeusVinculos } = require('../../src/application/meusVinculos');
const { sessaoInvalida } = require('../../src/domain/erros');

const NOME_DO_COOKIE = 'cc_sessao';
const LIMITE_DE_CONEXOES_DO_POOL = 10; // o mesmo de src/infra/mysql.js: a fila no pool faz parte da latência sob concorrência
const CHAVES_DA_LISTA = ['vestigios', 'itens', 'movimentacoes', 'processos', 'usuarios'];
const CONSULTAS_FORA_DO_EXPLAIN = [/WHERE i\.id = \? LIMIT 1/, /auditoria_cabeca/, /log_auditoria/, /FOR UPDATE/];

/** Sessões fixas: o "cookie" é o id do usuário, e a sessão é resolvida lendo o usuário no banco (como a sessão real faz a cada requisição). */
function criarSessaoFixa(unidade) {
  return {
    async obterSessaoAtual(id) {
      const registro = /^[0-9]+$/.test(id ?? '') ? await unidade.intervenientes.buscarPorId(id) : null;
      if (!registro) throw sessaoInvalida();
      return { sessao: { id, handleDaWallet: 'carga' }, usuario: registro, registro };
    },
    async encerrar() {},
    async autenticar() { throw sessaoInvalida(); },
    async descarregarAuditoriaAgregada() {},
  };
}

/** Embrulha o pool (e as conexões das transações) para registrar o SQL de uma requisição quando `captura.lista` está armada. */
function instrumentar(executor, captura) {
  return new Proxy(executor, {
    get(alvo, propriedade) {
      if (propriedade === 'query') {
        return (sql, valores) => {
          if (captura.lista && typeof sql === 'string') captura.lista.push({ sql, valores });
          return alvo.query(sql, valores);
        };
      }
      if (propriedade === 'getConnection') return async () => instrumentar(await alvo.getConnection(), captura);
      const valor = alvo[propriedade];
      return typeof valor === 'function' ? valor.bind(alvo) : valor;
    },
  });
}

/** Sobe a API em processo numa porta livre do loopback. Devolve `{ porta, captura, errosInternos, encerrar }`. */
async function subirApi({ opcoesDoPool }) {
  const captura = { lista: null };
  const errosInternos = [];
  const pool = mysql.createPool({ ...opcoesDoPool, connectionLimit: LIMITE_DE_CONEXOES_DO_POOL });
  const unidade = criarUnidadeDeTrabalho({ pool: instrumentar(pool, captura) });
  const app = criarApp({
    casosDeUsoDeSessao: criarSessaoFixa(unidade),
    casosDeUsoDeUsuarios: criarCasosDeUsoDeUsuarios({ unidade }),
    casosDeUsoDeVestigios: criarCasosDeUsoDeVestigios({ unidade }),
    casosDoArquivo: criarCasosDeUsoDoArquivo({ unidade }),
    casosDeProcessos: criarCasosDeProcessos({ unidade }),
    casosDoPainel: criarCasosDoPainel({ unidade }),
    casosDeMovimentacoes: criarCasosDeMovimentacoes({ unidade }),
    casosDeMeusVinculos: criarCasosDeMeusVinculos({ unidade }),
    registrarErro: (linha) => errosInternos.push(String(linha)),
  });
  const servidor = await new Promise((resolver) => { const s = app.listen(0, '127.0.0.1', () => resolver(s)); });
  return {
    porta: servidor.address().port,
    captura,
    errosInternos,
    async encerrar() {
      await new Promise((resolver) => { servidor.close(resolver); servidor.closeAllConnections?.(); });
      await pool.end();
    },
  };
}

function criarClienteHttp(porta) {
  const agente = new http.Agent({ keepAlive: true, maxSockets: 64 });
  /** Uma requisição GET medida do envio até o fim do corpo. `guardarCorpo` devolve o JSON (só para a sondagem; fora da medição). */
  function requisitar(caminho, idDaSessao, { guardarCorpo = false } = {}) {
    return new Promise((resolver, rejeitar) => {
      const inicio = performance.now();
      const requisicao = http.request({
        host: '127.0.0.1', port: porta, path: caminho, method: 'GET', agent: agente, headers: { cookie: `${NOME_DO_COOKIE}=${idDaSessao}` },
      }, (resposta) => {
        let bytes = 0;
        const pedacos = [];
        resposta.on('data', (pedaco) => { bytes += pedaco.length; if (guardarCorpo) pedacos.push(pedaco); });
        resposta.on('end', () => {
          const ms = performance.now() - inicio;
          let corpo = null;
          if (guardarCorpo) {
            try { corpo = JSON.parse(Buffer.concat(pedacos).toString('utf8')); } catch { corpo = null; }
          }
          resolver({ status: resposta.statusCode, ms, bytes, corpo });
        });
      });
      requisicao.on('error', rejeitar);
      requisicao.end();
    });
  }
  return { requisitar, encerrar: () => agente.destroy() };
}

const tamanhoDaLista = (corpo) => {
  const chave = CHAVES_DA_LISTA.find((nome) => Array.isArray(corpo?.[nome]));
  return chave ? corpo[chave].length : null;
};

/**
 * Mede um cenário com um cliente: `aquecimentos` requisições descartadas (a primeira é a sondagem, que lê o corpo) e `repeticoes` medidas.
 * Uma resposta diferente da esperada conta como falha e fica fora das estatísticas.
 */
async function medirSequencial(cliente, cenario, sessoes, { aquecimentos, repeticoes }) {
  const sessao = sessoes[cenario.perfil];
  const statusEsperado = cenario.statusEsperado ?? 200;
  const sondagem = await cliente.requisitar(cenario.caminho, sessao, { guardarCorpo: true });
  const base = {
    id: cenario.id, grupo: cenario.grupo, titulo: cenario.titulo, perfil: cenario.perfil, caminho: cenario.caminho, statusEsperado,
    total: sondagem.corpo?.total ?? null, itensNaPagina: tamanhoDaLista(sondagem.corpo), bytes: sondagem.bytes, status: sondagem.status,
  };
  if (sondagem.status !== statusEsperado) {
    return { ...base, falhas: 1, erro: `esperava ${statusEsperado} e recebeu ${sondagem.status}${sondagem.corpo?.codigo ? ` (${sondagem.corpo.codigo})` : ''}`, medida: null };
  }
  for (let indice = 1; indice < aquecimentos; indice += 1) await cliente.requisitar(cenario.caminho, sessao);
  const tempos = [];
  let falhas = 0;
  for (let indice = 0; indice < repeticoes; indice += 1) {
    const resultado = await cliente.requisitar(cenario.caminho, sessao);
    if (resultado.status === statusEsperado) tempos.push(resultado.ms); else falhas += 1;
  }
  return { ...base, falhas, medida: tempos.length ? resumir(tempos, falhas) : null };
}

/** `clientes` clientes simultâneos, cada um com `repeticoes` requisições seguidas; as estatísticas juntam todas as respostas. */
async function medirConcorrente(cliente, cenario, sessoes, { clientes, repeticoes }) {
  const sessao = sessoes[cenario.perfil];
  const statusEsperado = cenario.statusEsperado ?? 200;
  const tempos = [];
  let falhas = 0;
  const inicio = performance.now();
  await Promise.all(Array.from({ length: clientes }, async () => {
    for (let indice = 0; indice < repeticoes; indice += 1) {
      const resultado = await cliente.requisitar(cenario.caminho, sessao);
      if (resultado.status === statusEsperado) tempos.push(resultado.ms); else falhas += 1;
    }
  }));
  const duracaoTotalMs = performance.now() - inicio;
  return {
    id: cenario.id, grupo: cenario.grupo, titulo: cenario.titulo, perfil: cenario.perfil, clientes, requisicoes: clientes * repeticoes,
    falhas, duracaoTotalMs, medida: tempos.length ? resumir(tempos, falhas) : null,
  };
}

/** EXPLAIN ANALYZE do SQL que o cenário executa (captura de UMA requisição extra). Devolve `[{ sql, plano }]`. */
async function explicarCenario({ cliente, captura, cenario, sessoes, conexao }) {
  captura.lista = [];
  await cliente.requisitar(cenario.caminho, sessoes[cenario.perfil]);
  const executadas = captura.lista;
  captura.lista = null;
  const vistas = new Set();
  const explicacoes = [];
  for (const { sql, valores } of executadas) {
    if (!/^\s*SELECT/i.test(sql) || CONSULTAS_FORA_DO_EXPLAIN.some((padrao) => padrao.test(sql))) continue;
    const completo = formatarSql(sql, valores, false, 'Z');
    if (vistas.has(completo)) continue;
    vistas.add(completo);
    const [linhas] = await conexao.query(`EXPLAIN ANALYZE ${completo}`);
    explicacoes.push({ sql: completo.replace(/\s+/g, ' ').trim(), plano: String(Object.values(linhas[0])[0]).trimEnd() });
  }
  return explicacoes;
}

module.exports = { subirApi, criarClienteHttp, medirSequencial, medirConcorrente, explicarCenario };
