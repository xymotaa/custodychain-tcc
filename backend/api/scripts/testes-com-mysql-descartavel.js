// Autoria: Lucas Barros Mota (2026)
// Roda a suíte da API com os testes opt-in de SQL real (CCTCC_TEST_DB=1) num MySQL DESCARTÁVEL (`cctcc-carga-mysql`, 127.0.0.1:3309, tmpfs),
// sem tocar no MySQL do projeto nem no backend/.env: as variáveis de conexão existem só no ambiente do processo de teste e o contêiner é
// removido ao final (também em falha). Uso: npm run test:integracao-descartavel [-- argumentos do `node --test`, ex.: test/banco.integration.test.js]
'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');
const { comConteinerDescartavel, ENDERECO, PORTA, BANCO_DE_CARGA, BANCO_DE_TESTE } = require('./carga-leitura/conteiner');

const RAIZ_DA_API = path.resolve(__dirname, '..');

function ambienteDoTeste(credenciais) {
  return {
    ...process.env,
    CCTCC_TEST_DB: '1',
    MYSQL_HOST: ENDERECO,
    MYSQL_PORT: String(PORTA),
    MYSQL_DATABASE: BANCO_DE_CARGA,
    MYSQL_TEST_DATABASE: BANCO_DE_TESTE,
    MYSQL_DDL_USER: credenciais.ddl.usuario,
    MYSQL_DDL_PASSWORD: credenciais.ddl.senha,
    MYSQL_APP_USER: credenciais.app.usuario,
    MYSQL_APP_PASSWORD: credenciais.app.senha,
  };
}

const rodarTestes = (credenciais, argumentos) => new Promise((resolver, rejeitar) => {
  const filho = spawn(process.execPath, ['--test', ...argumentos], { cwd: RAIZ_DA_API, env: ambienteDoTeste(credenciais), stdio: 'inherit' });
  filho.on('error', rejeitar);
  filho.on('close', (codigo) => resolver(codigo ?? 1));
});

comConteinerDescartavel((credenciais) => rodarTestes(credenciais, process.argv.slice(2)))
  .then((codigo) => { process.exitCode = codigo; })
  .catch((erro) => {
    process.stderr.write(`Falha ao rodar os testes no MySQL descartável: ${erro.message}\n`);
    process.exitCode = 1;
  });
