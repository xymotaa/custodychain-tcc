// Autoria: Lucas Barros Mota (2026)
// Composição das dependências da API (usada por main.js e pelo E2E): infraestrutura real -> casos de uso -> HTTP.
'use strict';

const { criarClienteDaWallet } = require('./infra/clienteDaWallet');
const { criarClienteDoGateway } = require('./infra/clienteDoGateway');
const { criarRepositorioDeIntervenientes } = require('./infra/repositorioDeIntervenientes');
const { criarAuditoria } = require('./infra/auditoria');
const { criarUnidadeDeTrabalho } = require('./infra/unidadeDeTrabalho');
const { conferirSenha, gerarHashDeSenha, criarConferidorFalso } = require('./infra/hashSenha');
const { LimitadorDeFalhas } = require('./domain/limitadorDeFalhas');
const { SessoesEmMemoria } = require('./infra/sessoesEmMemoria');
const { criarCasosDeUsoDeSessao } = require('./application/sessao');
const { criarCasosDeUsoDeUsuarios } = require('./application/usuarios');
const { criarCasosDeUsoDeTrocaDeSenha } = require('./application/trocaDeSenha');
const { criarCasosDeUsoDeOperacoes } = require('./application/operacoes');
const { criarProjetores } = require('./application/projetores');
const { criarProcessadorDaOutbox, criarWorkerDaOutbox } = require('./application/outbox');
const { criarApp } = require('./http/app');

/** Devolve a app Express, o worker da outbox (ainda não iniciado) e as sessões em memória. */
function comporAplicacao({ config, pool, registrarErro = (linha) => console.error(linha) }) {
  const carteira = criarClienteDaWallet(config.wallet);
  const gateway = criarClienteDoGateway(config.gateway);
  const sessoes = new SessoesEmMemoria({
    aoExpirar: (sessao) => { carteira.encerrarSessao(sessao.handleDaWallet).catch(() => {}); },
  });
  const limitador = new LimitadorDeFalhas();
  const unidade = criarUnidadeDeTrabalho({ pool });

  const casosDeUsoDeSessao = criarCasosDeUsoDeSessao({
    repositorio: criarRepositorioDeIntervenientes(pool),
    conferirSenha,
    conferirSenhaFalsa: criarConferidorFalso(),
    carteira,
    limitador,
    sessoes,
    auditoria: criarAuditoria({ pool }),
    registrarErro,
  });

  const processador = criarProcessadorDaOutbox({
    unidade, gateway, projetores: criarProjetores({ carteira }), registrarErro,
  });
  const worker = criarWorkerDaOutbox({ processador, registrarErro });

  const dependenciasDeEscrita = {
    unidade, carteira, gateway, conferirSenha, gerarHashDeSenha,
    acordarWorker: () => worker.acordar(),
    aoPerderSessao: (ator) => { sessoes.destruir(ator.sessaoId); },
  };
  const app = criarApp({
    casosDeUsoDeSessao,
    casosDeUsoDeUsuarios: criarCasosDeUsoDeUsuarios(dependenciasDeEscrita),
    casosDeUsoDeTrocaDeSenha: criarCasosDeUsoDeTrocaDeSenha({ ...dependenciasDeEscrita, limitador }),
    casosDeUsoDeOperacoes: criarCasosDeUsoDeOperacoes({ unidade }),
    cookieSeguro: config.cookieSeguro,
    registrarErro,
  });
  return { app, worker, sessoes, carteira, gateway };
}

module.exports = { comporAplicacao };
