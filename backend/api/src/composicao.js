// Autoria: Lucas Barros Mota (2026)
// Composição das dependências da API (usada por main.js e pelo E2E): infraestrutura real -> casos de uso -> HTTP.
'use strict';

const { criarClienteDaWallet } = require('./infra/clienteDaWallet');
const { criarClienteDoGateway } = require('./infra/clienteDoGateway');
const { criarRepositorioDeIntervenientes } = require('./infra/repositorioDeIntervenientes');
const { criarAuditoria } = require('./infra/auditoria');
const { criarUnidadeDeTrabalho } = require('./infra/unidadeDeTrabalho');
const { criarArmazemDeAnexos } = require('./infra/armazemDeAnexos');
const { conferirSenha, gerarHashDeSenha, criarConferidorFalso } = require('./infra/hashSenha');
const { LimitadorDeFalhas } = require('./domain/limitadorDeFalhas');
const { SessoesEmMemoria } = require('./infra/sessoesEmMemoria');
const { criarCasosDeUsoDeSessao } = require('./application/sessao');
const { criarCasosDeUsoDeUsuarios } = require('./application/usuarios');
const { criarCasosDeUsoDeTrocaDeSenha } = require('./application/trocaDeSenha');
const { criarCasosDeUsoDeOperacoes } = require('./application/operacoes');
const { criarCasosDeUsoDeVestigios } = require('./application/vestigios');
const { criarCasosDeUsoDeCustodia } = require('./application/custodia');
const { criarCasosDeUsoDeAnexos } = require('./application/anexos');
const { criarCasosDeUsoDoArquivo } = require('./application/arquivo');
const { criarCasosDoVerificador } = require('./application/verificador');
const { criarCasosDeVinculos } = require('./application/vinculos');
const { criarCasosDeProcessos } = require('./application/processos');
const { criarCasosDoPainel } = require('./application/painel');
const { criarCasosDeMovimentacoes } = require('./application/movimentacoes');
const { criarCasosDeMeusVinculos } = require('./application/meusVinculos');
const { criarProjetores, criarProjetoresDeFalha } = require('./application/projetores');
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

  const armazem = criarArmazemDeAnexos({ diretorio: config.anexos.diretorio });

  // Reset de senha: as sessões do usuário (API e handles da wallet) caem quando o ledger confirma a nova chave.
  const encerrarSessoesDoUsuario = async (intervenienteId) => {
    for (const sessao of sessoes.destruirDoInterveniente(intervenienteId)) {
      await carteira.encerrarSessao(sessao.handleDaWallet).catch(() => {});
    }
  };
  const processador = criarProcessadorDaOutbox({
    unidade, gateway, projetores: criarProjetores({ carteira, encerrarSessoesDoUsuario }),
    projetoresDeFalha: criarProjetoresDeFalha(), registrarErro,
  });
  const worker = criarWorkerDaOutbox({ processador, concorrencia: config.outbox?.concorrencia, registrarErro });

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
    casosDeUsoDeVestigios: criarCasosDeUsoDeVestigios({ ...dependenciasDeEscrita, armazem }),
    casosDeUsoDeCustodia: criarCasosDeUsoDeCustodia({ ...dependenciasDeEscrita, armazem }),
    casosDoArquivo: criarCasosDeUsoDoArquivo({ unidade }),
    casosDeUsoDeAnexos: criarCasosDeUsoDeAnexos({ armazem }),
    casosDoVerificador: criarCasosDoVerificador({ unidade, gateway, armazem }),
    casosDeUsoDeVinculos: criarCasosDeVinculos({ unidade, armazem }),
    casosDeProcessos: criarCasosDeProcessos({ unidade, armazem }),
    casosDoPainel: criarCasosDoPainel({ unidade }),
    casosDeMovimentacoes: criarCasosDeMovimentacoes({ unidade }),
    casosDeMeusVinculos: criarCasosDeMeusVinculos({ unidade }),
    limiteDeAnexoBytes: config.anexos.limiteBytes,
    cookieSeguro: config.cookieSeguro,
    registrarErro,
  });
  return { app, worker, sessoes, carteira, gateway, descarregarAuditoriaAgregada: casosDeUsoDeSessao.descarregarAuditoriaAgregada };
}

module.exports = { comporAplicacao };
