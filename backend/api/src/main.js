// Autoria: Lucas Barros Mota (2026)
// Partida da API. Escuta só em 127.0.0.1 (o Vite/proxy reverso a alcança; wallet e gateway ficam inacessíveis
// ao navegador). Sessões em memória: reiniciar a API desloga todos.
// O worker da outbox roda NESTE processo (acordado a cada enfileiramento e a cada poucos segundos); várias
// instâncias da API podem coexistir porque a reivindicação das operações é atômica no MySQL.
'use strict';

const { lerConfig } = require('./infra/config');
const { criarPool } = require('./infra/mysql');
const { comporAplicacao } = require('./composicao');

const INTERVALO_LIMPEZA_MS = 60 * 1000;

function iniciar(env = process.env) {
  const config = lerConfig(env);
  const pool = criarPool('app');
  const { app, worker, sessoes, descarregarAuditoriaAgregada } = comporAplicacao({ config, pool });

  setInterval(() => sessoes.removerExpiradas(), INTERVALO_LIMPEZA_MS).unref();
  setInterval(() => { descarregarAuditoriaAgregada().catch(() => {}); }, INTERVALO_LIMPEZA_MS).unref();
  const servidor = app.listen(config.porta, config.host, () => {
    console.log(`API CustodyChain em http://${config.host}:${config.porta} (worker da outbox ativo)`);
  });
  worker.iniciar();
  const encerrar = () => {
    servidor.close();
    worker.parar().finally(() => pool.end()).finally(() => process.exit(0));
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
