// Autoria: Lucas Barros Mota (2026)
// Executor mínimo de migrations: SQL puro em migrations/NNN_*.sql, aplicado em ordem, uma vez,
// com o usuário de DDL. schema_migrations guarda o checksum: arquivo já aplicado não pode mudar.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { opcoesConexao } = require('../src/infra/mysql');

const PASTA_MIGRATIONS = path.join(__dirname, '..', 'migrations');
const PADRAO_ARQUIVO = /^\d{3}_[a-z0-9_]+\.sql$/;
const NOME_LOCK = 'cctcc_migrate';

async function listarArquivos() {
  const nomes = await fs.readdir(PASTA_MIGRATIONS);
  return nomes.filter((nome) => PADRAO_ARQUIVO.test(nome)).sort();
}

async function garantirTabelaDeControle(conexao) {
  await conexao.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    versao      VARCHAR(100) NOT NULL PRIMARY KEY,
    checksum    CHAR(64) NOT NULL,
    aplicada_em DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function lerAplicadas(conexao) {
  const [linhas] = await conexao.query('SELECT versao, checksum FROM schema_migrations');
  return new Map(linhas.map((linha) => [linha.versao, linha.checksum]));
}

const calcularChecksum = (sql) => crypto.createHash('sha256').update(sql, 'utf8').digest('hex');

/**
 * Aplica as migrations pendentes no banco da conexão. Devolve os nomes aplicados.
 * Falha cedo se uma migration já aplicada foi alterada depois (evita esquemas divergentes).
 * `ate` ("014") para na migration de número informado: o teste de carga mede a 015 sobre um banco já povoado.
 */
async function aplicarMigrations(conexao, { ate = null } = {}) {
  const [[trava]] = await conexao.query('SELECT GET_LOCK(?, 30) AS obtida', [NOME_LOCK]);
  if (trava.obtida !== 1) throw new Error('Outra execução de migrate está em andamento.');
  try {
    await garantirTabelaDeControle(conexao);
    const aplicadas = await lerAplicadas(conexao);
    const novas = [];
    for (const arquivo of await listarArquivos()) {
      if (ate && arquivo.slice(0, 3) > ate) break;
      const sql = await fs.readFile(path.join(PASTA_MIGRATIONS, arquivo), 'utf8');
      const checksum = calcularChecksum(sql);
      if (aplicadas.has(arquivo)) {
        if (aplicadas.get(arquivo) !== checksum) {
          throw new Error(`Migration ${arquivo} foi alterada depois de aplicada; crie uma nova.`);
        }
        continue;
      }
      // DDL do MySQL faz commit implícito: uma migration que falha no meio exige correção manual.
      await conexao.query(sql);
      await conexao.query('INSERT INTO schema_migrations (versao, checksum) VALUES (?, ?)', [arquivo, checksum]);
      novas.push(arquivo);
    }
    return novas;
  } finally {
    await conexao.query('SELECT RELEASE_LOCK(?)', [NOME_LOCK]);
  }
}

async function main() {
  const opcoes = { ...opcoesConexao('ddl'), multipleStatements: true };
  const conexao = await mysql.createConnection(opcoes);
  try {
    const novas = await aplicarMigrations(conexao);
    console.log(novas.length ? `Migrations aplicadas: ${novas.join(', ')}` : 'Banco já está atualizado.');
  } finally {
    await conexao.end();
  }
}

module.exports = { aplicarMigrations };

if (require.main === module) {
  main().catch((erro) => {
    console.error(`Falha nas migrations: ${erro.message}`);
    process.exit(1);
  });
}
