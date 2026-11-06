// Autoria: Lucas Barros Mota (2026)
// Composição e partida da API. Escuta só em 127.0.0.1 (o Vite/proxy reverso a alcança; wallet e gateway
// ficam inacessíveis ao navegador). Sessões em memória: reiniciar a API desloga todos.
'use strict';

const { lerConfig } = require('./infra/config');
const { criarPool } = require('./infra/mysql');
const { criarClienteDaWallet } = require('./infra/clienteDaWallet');
const { criarRepositorioDeIntervenientes } = require('./infra/repositorioDeIntervenientes');
const { criarAuditoria } = require('./infra/auditoria');
const { conferirSenha, criarConferidorFalso } = require('./infra/hashSenha');
const { LimitadorDeFalhas } = require('./domain/limitadorDeFalhas');
const { SessoesEmMemoria } = require('./infra/sessoesEmMemoria');
const { criarCasosDeUsoDeSessao } = require('./application/sessao');
const { criarApp } = require('./http/app');

const INTERVALO_LIMPEZA_MS = 60 * 1000;

function iniciar(env = process.env) {
  const config = lerConfig(env);
  const pool = criarPool('app');
  const carteira = criarClienteDaWallet(config.wallet);
  const registrarErro = (linha) => console.error(linha);

  const sessoes = new SessoesEmMemoria({
    aoExpirar: (sessao) => { carteira.encerrarSessao(sessao.handleDaWallet).catch(() => {}); },
  });
  const casosDeUsoDeSessao = criarCasosDeUsoDeSessao({
    repositorio: criarRepositorioDeIntervenientes(pool),
    conferirSenha,
    conferirSenhaFalsa: criarConferidorFalso(),
    carteira,
    limitador: new LimitadorDeFalhas(),
    sessoes,
    auditoria: criarAuditoria({ pool }),
    registrarErro,
  });
  const app = criarApp({ casosDeUsoDeSessao, cookieSeguro: config.cookieSeguro, registrarErro });

  setInterval(() => sessoes.removerExpiradas(), INTERVALO_LIMPEZA_MS).unref();
  const servidor = app.listen(config.porta, config.host, () => {
    console.log(`API CustodyChain em http://${config.host}:${config.porta}`);
  });
  const encerrar = () => {
    servidor.close();
    pool.end().finally(() => process.exit(0));
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}

try {
  iniciar();
} catch (erro) {
  console.error('Falha ao iniciar a API:', erro.message);
  process.exit(1);
}
