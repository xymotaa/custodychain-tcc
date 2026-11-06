// Autoria: Lucas Barros Mota (2026)
// Executado por `./custody.sh seed`. Lê TRÊS linhas da entrada padrão (login, nome, senha): a senha nunca
// vai em argumento de linha de comando, em variável de ambiente nem em histórico do shell.
'use strict';

const readline = require('node:readline');
const { lerConfig } = require('../src/infra/config');
const { criarPool } = require('../src/infra/mysql');
const { criarClienteDaWallet } = require('../src/infra/clienteDaWallet');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { criarRepositorioDeIntervenientes } = require('../src/infra/repositorioDeIntervenientes');
const { criarAuditoria } = require('../src/infra/auditoria');
const { conferirSenha, gerarHashDeSenha } = require('../src/infra/hashSenha');
const { criarConfigurarAdminInicial } = require('../src/application/configurarAdminInicial');
const { ErroAplicacao } = require('../src/domain/erros');
const { ErroDeServico } = require('../src/infra/clienteDeServico');

async function lerTresLinhas() {
  const linhas = [];
  const leitor = readline.createInterface({ input: process.stdin, terminal: false });
  for await (const linha of leitor) {
    linhas.push(linha);
    if (linhas.length === 3) break;
  }
  leitor.close();
  if (linhas.length < 3) throw new ErroAplicacao(400, 'ENTRADA_INCOMPLETA', 'Esperado: login, nome e senha (uma por linha) na entrada padrão.');
  return linhas;
}

async function principal() {
  const [login, nome, senha] = await lerTresLinhas();
  const config = lerConfig();
  const pool = criarPool('app');
  try {
    const configurar = criarConfigurarAdminInicial({
      repositorio: criarRepositorioDeIntervenientes(pool),
      carteira: criarClienteDaWallet(config.wallet),
      gateway: criarClienteDoGateway(config.gateway),
      conferirSenha,
      gerarHashDeSenha,
      auditoria: criarAuditoria({ pool }),
    });
    const resultado = await configurar({ login, nome, senha });
    console.log(`Administrador "${resultado.login}" configurado.`);
    console.log(`  DID: ${resultado.did}`);
    console.log(`  Chave: ${resultado.keyId}`);
    console.log(`  VC de permissão: ${resultado.credencialId} (${resultado.credencialEmitidaAgora ? 'emitida agora' : 'já vigente'})`);
  } finally {
    await pool.end();
  }
}

principal().catch((erro) => {
  // Mensagens de ErroAplicacao são escritas para o operador e não carregam segredos.
  if (erro instanceof ErroAplicacao) console.error(`seed: ${erro.message}`);
  else if (erro instanceof ErroDeServico) console.error(`seed: falha no serviço ${erro.servico} (${erro.status} ${erro.codigo}).`);
  else console.error(`seed: falha inesperada (${erro?.code ?? erro?.name}).`);
  process.exit(1);
});
