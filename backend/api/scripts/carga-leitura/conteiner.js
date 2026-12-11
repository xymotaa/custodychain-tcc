// Autoria: Lucas Barros Mota (2026)
// Contêiner MySQL DESCARTÁVEL para o teste de carga de leitura e para os testes com SQL real (SPEC 09/12/2026, decisão A.14).
// Nome fixo `cctcc-carga-mysql`, só em 127.0.0.1:3309, dados em tmpfs (nada vai a disco), mesma imagem do compose do projeto.
// Nunca toca em `cctcc-mysql` (porta 3308), em banco de produção, na rede Fabric nem em outros contêineres: o único nome que
// este módulo cria, inspeciona ou remove é o NOME_DO_CONTEINER. A senha é gerada na hora, só existe na memória do processo e vai ao
// `docker run` pelo ambiente (nunca em argumento de linha de comando, que apareceria em `ps`).
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const mysql = require('mysql2/promise');

const executar = promisify(execFile);

const NOME_DO_CONTEINER = 'cctcc-carga-mysql';
const ENDERECO = '127.0.0.1';
const PORTA = 3309;
const BANCO_DE_CARGA = 'custodychain_carga';
const BANCO_DE_TESTE = 'custodychain_test';
const USUARIO_DDL = 'carga_ddl';
const USUARIO_APP = 'carga_app';

const RAIZ_DO_BACKEND = path.resolve(__dirname, '..', '..', '..');
const PASTA_DB_INIT = path.join(RAIZ_DO_BACKEND, 'db-init');
const ARQUIVO_COMPOSE = path.join(RAIZ_DO_BACKEND, 'compose.yaml');
const TAMANHO_DO_TMPFS = '2g';
const PRAZO_DE_PRONTIDAO_MS = 120_000;
const INTERVALO_DE_PRONTIDAO_MS = 1_000;

/** Mesma imagem do MySQL do projeto (lida do compose, para não duplicar a versão). */
function imagemDoProjeto() {
  const imagem = fs.readFileSync(ARQUIVO_COMPOSE, 'utf8').match(/^\s*image:\s*(mysql:\S+)/m)?.[1];
  if (!imagem) throw new Error('Não achei a imagem mysql em backend/compose.yaml.');
  return imagem;
}

/**
 * Guarda do teste de carga: o banco precisa terminar em `_carga` e ser diferente dos bancos configurados da aplicação e de teste
 * (se o ambiente do shell os definir). Falha ANTES de qualquer conexão.
 */
function exigirBancoDeCarga(banco, ambiente = process.env) {
  if (typeof banco !== 'string' || !/^[a-z0-9_]+_carga$/.test(banco)) {
    throw new Error(`Recusado: o banco do teste de carga deve terminar em _carga (recebi "${banco}").`);
  }
  for (const variavel of ['MYSQL_DATABASE', 'MYSQL_TEST_DATABASE']) {
    if (ambiente[variavel] && ambiente[variavel] === banco) {
      throw new Error(`Recusado: o banco "${banco}" é o mesmo de ${variavel}.`);
    }
  }
}

/** Opções do mysql2 iguais às de src/infra/mysql.js (charset, fuso e datas como texto); o endereço é sempre o do contêiner descartável. */
function opcoesDeConexao({ usuario, senha, banco }) {
  return { host: ENDERECO, port: PORTA, user: usuario, password: senha, database: banco, charset: 'utf8mb4', timezone: 'Z', dateStrings: true };
}

const docker = (argumentos, opcoes = {}) => executar('docker', argumentos, { maxBuffer: 16 * 1024 * 1024, ...opcoes });

async function removerConteiner() {
  await docker(['rm', '-f', NOME_DO_CONTEINER]).catch(() => {});
}

const esperar = (ms) => new Promise((resolver) => { setTimeout(resolver, ms); });

async function esperarPelaProntidao(credenciais) {
  const limite = Date.now() + PRAZO_DE_PRONTIDAO_MS;
  for (;;) {
    try {
      const conexao = await mysql.createConnection(opcoesDeConexao({ ...credenciais.ddl, banco: undefined }));
      await conexao.query('SELECT 1');
      await conexao.end();
      return;
    } catch (erro) {
      if (Date.now() > limite) throw new Error(`O MySQL descartável não ficou pronto em ${PRAZO_DE_PRONTIDAO_MS / 1000} s (${erro.code ?? 'sem código'}).`);
      await esperar(INTERVALO_DE_PRONTIDAO_MS);
    }
  }
}

/**
 * Sobe o contêiner, espera o MySQL aceitar conexões e devolve as credenciais (só em memória). O `db-init` do projeto cria os bancos e os dois
 * papéis (DDL com tudo; APP só SELECT/INSERT/UPDATE), então a base de teste tem as mesmas permissões da real.
 * `opcoesDoServidor`: argumentos extras do mysqld (ex.: --innodb-buffer-pool-size).
 */
async function subirConteiner({ opcoesDoServidor = [] } = {}) {
  exigirBancoDeCarga(BANCO_DE_CARGA);
  await removerConteiner();
  const senha = () => crypto.randomBytes(16).toString('hex');
  const credenciais = {
    root: senha(), ddl: { usuario: USUARIO_DDL, senha: senha() }, app: { usuario: USUARIO_APP, senha: senha() },
  };
  const ambiente = {
    ...process.env,
    MYSQL_ROOT_PASSWORD: credenciais.root,
    MYSQL_DATABASE: BANCO_DE_CARGA,
    MYSQL_TEST_DATABASE: BANCO_DE_TESTE,
    MYSQL_DDL_USER: credenciais.ddl.usuario,
    MYSQL_DDL_PASSWORD: credenciais.ddl.senha,
    MYSQL_APP_USER: credenciais.app.usuario,
    MYSQL_APP_PASSWORD: credenciais.app.senha,
  };
  const repassar = ['MYSQL_ROOT_PASSWORD', 'MYSQL_DATABASE', 'MYSQL_TEST_DATABASE', 'MYSQL_DDL_USER', 'MYSQL_DDL_PASSWORD', 'MYSQL_APP_USER', 'MYSQL_APP_PASSWORD'];
  await docker([
    'run', '-d', '--name', NOME_DO_CONTEINER, '-p', `${ENDERECO}:${PORTA}:3306`,
    '--tmpfs', `/var/lib/mysql:rw,size=${TAMANHO_DO_TMPFS}`, '-v', `${PASTA_DB_INIT}:/docker-entrypoint-initdb.d:ro`,
    ...repassar.flatMap((variavel) => ['-e', variavel]),
    imagemDoProjeto(),
    '--character-set-server=utf8mb4', '--collation-server=utf8mb4_0900_ai_ci', '--default-time-zone=+00:00', '--skip-log-bin',
    ...opcoesDoServidor,
  ], { env: ambiente });
  try {
    await esperarPelaProntidao(credenciais);
  } catch (erro) {
    await removerConteiner();
    throw erro;
  }
  return credenciais;
}

/**
 * Sobe o contêiner, roda `trabalho(credenciais)` e remove o contêiner ao final, também em falha e quando o processo recebe SIGINT/SIGTERM.
 */
async function comConteinerDescartavel(trabalho, opcoes = {}) {
  const aoInterromper = () => { removerConteiner().finally(() => process.exit(130)); };
  process.once('SIGINT', aoInterromper);
  process.once('SIGTERM', aoInterromper);
  try {
    const credenciais = await subirConteiner(opcoes);
    return await trabalho(credenciais);
  } finally {
    process.off('SIGINT', aoInterromper);
    process.off('SIGTERM', aoInterromper);
    await removerConteiner();
  }
}

module.exports = {
  NOME_DO_CONTEINER, ENDERECO, PORTA, BANCO_DE_CARGA, BANCO_DE_TESTE, imagemDoProjeto, exigirBancoDeCarga, opcoesDeConexao,
  subirConteiner, removerConteiner, comConteinerDescartavel,
};
