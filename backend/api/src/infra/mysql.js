// Autoria: Lucas Barros Mota (2026)
// Conexões MySQL por papel. DDL (migrations) e APP (API) usam usuários distintos (RN03).
'use strict';

const mysql = require('mysql2/promise');

const PAPEIS = Object.freeze({
  ddl: { usuario: 'MYSQL_DDL_USER', senha: 'MYSQL_DDL_PASSWORD' },
  app: { usuario: 'MYSQL_APP_USER', senha: 'MYSQL_APP_PASSWORD' },
});

function exigirVariavel(nome) {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ausente: ${nome} (veja backend/.env.example).`);
  return valor;
}

/** Opções de conexão para o papel 'ddl' ou 'app'. `banco` sobrescreve MYSQL_DATABASE (testes). */
function opcoesConexao(papel, banco = process.env.MYSQL_DATABASE) {
  const variaveis = PAPEIS[papel];
  if (!variaveis) throw new Error(`Papel de banco desconhecido: ${papel}`);
  return {
    host: process.env.MYSQL_HOST ?? '127.0.0.1',
    port: Number(process.env.MYSQL_PORT ?? 3308),
    user: exigirVariavel(variaveis.usuario),
    password: exigirVariavel(variaveis.senha),
    database: banco || undefined,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true,
  };
}

async function conectar(papel, banco) {
  return mysql.createConnection(opcoesConexao(papel, banco));
}

function criarPool(papel, banco) {
  return mysql.createPool({ ...opcoesConexao(papel, banco), connectionLimit: 10 });
}

module.exports = { opcoesConexao, conectar, criarPool };
