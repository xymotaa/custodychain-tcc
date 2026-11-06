// Autoria: Lucas Barros Mota (2026)
// Demonstração para a banca (executado por `./custody.sh simular-adulteracao <RE>`): altera DIRETAMENTE no MySQL
// um campo coberto pelo hashVestigio (a descrição), como faria quem administra o banco e derruba o trigger de
// RN03, para o verificador acusar Divergente. `restaurar-adulteracao <RE>` desfaz e permite repetir o ensaio.
//
// Como o trigger é contornado, de forma determinística e com a janela mínima:
//   1. com LOCK TABLES vestigio WRITE (a aplicação não escreve em vestigio durante a janela),
//   2. a definição do trigger trg_vestigio_bu vem da MIGRATION vigente (fonte única da verdade, lida em tempo
//      de execução: nenhuma cópia do SQL aqui). Se o processo morrer entre o DROP e o CREATE, `proteger`
//      (chamado por `custody.sh up`) recria o trigger a partir dela, de forma idempotente;
//   3. DROP TRIGGER, UPDATE de uma linha, CREATE TRIGGER com essa definição: o passo 3 está num `finally`.
// A adulteração é um sufixo fixo na descrição (sem estado a guardar): a restauração remove exatamente esse sufixo.
// Só toca na tabela `vestigio` e no trigger `trg_vestigio_bu` do banco do projeto (MYSQL_DATABASE ou
// MYSQL_TEST_DATABASE); nunca em outro banco, e nunca apaga dado.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');
const mysql = require('mysql2/promise');
const { opcoesConexao } = require('../src/infra/mysql');
const { PADRAO_RE } = require('../src/domain/rotulos');

const TRIGGER = 'trg_vestigio_bu';
const TABELA = 'vestigio';
const MARCADOR = ' [ADULTERADO DIRETAMENTE NO BANCO]';
const PASTA_DE_MIGRATIONS = path.resolve(__dirname, '..', 'migrations');

class ErroDeDemonstracao extends Error {}

/**
 * Definição do trigger na migration que POR ÚLTIMO o definiu (as migrations são imutáveis depois de aplicadas;
 * uma mudança futura do trigger vem numa migration nova, que passa a ser a vigente aqui automaticamente).
 */
async function definicaoDaMigration(pasta = PASTA_DE_MIGRATIONS) {
  const inicio = `CREATE TRIGGER ${TRIGGER} `;
  const arquivos = (await fs.readdir(pasta)).filter((nome) => /^\d{3}_[a-z0-9_]+\.sql$/.test(nome)).sort().reverse();
  for (const arquivo of arquivos) {
    const sql = await fs.readFile(path.join(pasta, arquivo), 'utf8');
    const posicao = sql.lastIndexOf(inicio);
    if (posicao === -1) continue;
    const fim = sql.indexOf('\nEND;', posicao);
    if (fim === -1) throw new ErroDeDemonstracao(`Definição de ${TRIGGER} malformada em ${arquivo}.`);
    return sql.slice(posicao, fim + '\nEND'.length);
  }
  throw new ErroDeDemonstracao(`Nenhuma migration define ${TRIGGER}.`);
}

async function bancoDaConexao(conexao) {
  const [[{ banco }]] = await conexao.query('SELECT DATABASE() AS banco');
  return banco;
}

async function lerDefinicaoDoTrigger(conexao, banco) {
  const [linhas] = await conexao.query(
    `SELECT action_timing AS momento, event_manipulation AS evento, action_statement AS corpo
       FROM information_schema.triggers WHERE trigger_schema = ? AND trigger_name = ? AND event_object_table = ?`,
    [banco, TRIGGER, TABELA],
  );
  if (linhas.length === 0) return null;
  const { momento, evento, corpo } = linhas[0];
  return `CREATE TRIGGER ${TRIGGER} ${momento} ${evento} ON ${TABELA} FOR EACH ROW\n${corpo}`;
}

async function buscarVestigio(conexao, rotuloRE) {
  const [linhas] = await conexao.query(
    `SELECT id, descricao FROM ${TABELA} WHERE rotulo_evidencia = ? LIMIT 1`, [rotuloRE],
  );
  if (linhas.length === 0) throw new ErroDeDemonstracao(`Vestígio ${rotuloRE} não encontrado.`);
  return linhas[0];
}

/** Suspende a proteção só pelo tempo de `alteracao(conexao)` e a RECRIA sempre (finally), a partir da migration. */
async function comProtecaoSuspensa(conexao, { banco, alteracao }) {
  if (!await lerDefinicaoDoTrigger(conexao, banco)) {
    throw new ErroDeDemonstracao(`O trigger ${TRIGGER} não existe em ${banco}; rode "./custody.sh restaurar-adulteracao <RE>" primeiro.`);
  }
  const definicao = await definicaoDaMigration();

  await conexao.query(`LOCK TABLES ${TABELA} WRITE`);
  try {
    await conexao.query(`DROP TRIGGER ${TRIGGER}`);
    await alteracao(conexao);
  } finally {
    // A proteção volta SEMPRE, mesmo que a alteração tenha falhado; o destravamento também.
    try {
      if (!await lerDefinicaoDoTrigger(conexao, banco)) await conexao.query(definicao);
    } finally {
      await conexao.query('UNLOCK TABLES');
    }
  }
}

/** Idempotente: se o trigger sumiu (ex.: processo morto entre o DROP e o CREATE), recria-o da migration vigente. */
async function garantirProtecao(conexao) {
  const banco = await bancoDaConexao(conexao);
  if (await lerDefinicaoDoTrigger(conexao, banco)) return { recriado: false };
  await conexao.query(await definicaoDaMigration());
  return { recriado: true };
}

async function simularAdulteracao(conexao, { rotuloRE }) {
  const banco = await bancoDaConexao(conexao);
  const vestigio = await buscarVestigio(conexao, rotuloRE);
  if (vestigio.descricao.endsWith(MARCADOR)) throw new ErroDeDemonstracao(`${rotuloRE} já está adulterado; restaure antes de repetir.`);
  await comProtecaoSuspensa(conexao, {
    banco,
    alteracao: (c) => c.query(`UPDATE ${TABELA} SET descricao = CONCAT(descricao, ?) WHERE id = ?`, [MARCADOR, vestigio.id]),
  });
  return { adulterado: true };
}

async function restaurarAdulteracao(conexao, { rotuloRE }) {
  const banco = await bancoDaConexao(conexao);
  await garantirProtecao(conexao);
  const vestigio = await buscarVestigio(conexao, rotuloRE);
  if (!vestigio.descricao.endsWith(MARCADOR)) return { restaurado: false };
  await comProtecaoSuspensa(conexao, {
    banco,
    alteracao: (c) => c.query(`UPDATE ${TABELA} SET descricao = LEFT(descricao, CHAR_LENGTH(descricao) - ?) WHERE id = ?`, [MARCADOR.length, vestigio.id]),
  });
  return { restaurado: true };
}

// ------------------------------------------------------------------------------------------------ CLI

async function lerPrimeiraLinha() {
  const leitor = readline.createInterface({ input: process.stdin, terminal: false });
  for await (const linha of leitor) {
    leitor.close();
    return linha.trim();
  }
  return '';
}

/** O banco do projeto: MYSQL_DATABASE (ou o de teste, para ensaios). Qualquer outro nome é recusado. */
function bancoDoProjeto(env = process.env) {
  const banco = env.MYSQL_DATABASE;
  if (!banco || !/^[A-Za-z0-9_]+$/.test(banco)) throw new ErroDeDemonstracao('MYSQL_DATABASE ausente ou inválido em backend/.env.');
  return banco;
}

async function principal([comando, rotuloRE]) {
  if (!['simular', 'restaurar', 'proteger'].includes(comando)) throw new ErroDeDemonstracao('Uso: adulteracao.js {simular|restaurar|proteger} <RE>');
  if (comando !== 'proteger' && !PADRAO_RE.test(rotuloRE ?? '')) throw new ErroDeDemonstracao('Informe o rótulo de evidência no formato RE-AAAA-NNNN.');
  if (comando === 'simular' && await lerPrimeiraLinha() !== rotuloRE) {
    throw new ErroDeDemonstracao('Confirmação ausente ou diferente do RE: nada foi alterado.');
  }

  // Uma interrupção durante a janela não pode deixar o processo morrer antes do `finally` recriar o trigger.
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sinal, () => {});

  const banco = bancoDoProjeto();
  const conexao = await mysql.createConnection(opcoesConexao('ddl', banco));
  try {
    if (comando === 'simular') {
      await simularAdulteracao(conexao, { rotuloRE });
      console.log(`${rotuloRE}: descrição alterada diretamente em ${banco}. O trigger ${TRIGGER} foi recriado.`);
      console.log('Abra o Verificador desse vestígio: o resultado deve ser Divergente.');
    } else if (comando === 'restaurar') {
      const { restaurado } = await restaurarAdulteracao(conexao, { rotuloRE });
      console.log(restaurado ? `${rotuloRE}: descrição restaurada.` : `${rotuloRE}: não estava adulterado.`);
    } else {
      const { recriado } = await garantirProtecao(conexao);
      console.log(recriado ? `Trigger ${TRIGGER} recriado.` : `Trigger ${TRIGGER} íntegro.`);
    }
  } finally {
    await conexao.end();
  }
}

module.exports = {
  simularAdulteracao, restaurarAdulteracao, garantirProtecao, definicaoDaMigration, lerDefinicaoDoTrigger, MARCADOR, TRIGGER, ErroDeDemonstracao,
};

if (require.main === module) {
  principal(process.argv.slice(2)).catch((erro) => {
    // Mensagens de ErroDeDemonstracao são escritas para o operador; as demais mostram só o código (sem credenciais).
    console.error(erro instanceof ErroDeDemonstracao ? `adulteração: ${erro.message}` : `adulteração: falha inesperada (${erro?.code ?? erro?.name}).`);
    process.exit(1);
  });
}
