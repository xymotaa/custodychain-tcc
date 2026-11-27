// Autoria: Lucas Barros Mota (2026)
// Matriz de permissões da API (Quadro 10). É a AUTORIDADE: o frontend só a espelha para esconder botões
// (frontend/src/lib/policy.js). Um teste compara as duas, ação por ação, para elas não divergirem.
// As chaves são os códigos de perfil do banco (tabela perfil). `ACOES_POR_PERFIL` é o TETO do perfil; o cargo
// acrescenta ações (ACOES_POR_CARGO) e é a trava final de quem decide a destinação (exigirCargoQueAutoriza). O cargo das ações de custódia
// e de destinação é imposto também pelo chaincode (claim `cargo` da VC; backend/contracts/regras-de-cargo.json).
'use strict';

const { acessoNegado, ErroAplicacao } = require('./erros');
const { CARGOS } = require('./cargos');

const ACOES_POR_PERFIL = Object.freeze({
  // Teto do perfil, igual ao chaincode: o EXTERNO entra por causa do Ministério Público (cadastra a FAV e encaminha à Central);
  // juiz e defesa nunca (CARGOS_DO_EXTERNO_POR_ACAO, conferido em exigirPermissao).
  cadastrar: ['CUSTODIA', 'COLETOR', 'EXTERNO'],
  movimentar: ['CUSTODIA', 'COLETOR', 'PERITO', 'EXTERNO'], // o Perito devolve à Central depois da perícia (D2)
  receber: ['CUSTODIA', 'PERITO'], // receber e recusar
  iniciarPericia: ['PERITO'],
  emitirLaudo: ['PERITO'],
  resselar: ['PERITO'], // R1: reselagem do vestígio periciado
  armazenar: ['CUSTODIA'],
  // Destinação em três atos. Determinar e revogar: teto do perfil, igual ao chaincode (o COLETOR entra por causa do Delegado; sem
  // cargo ele nunca decide; cargo e tipo do procedimento: domain/destinacao.js; o ADMIN não decide). Executar: a Central custodiante.
  autorizarDestinacao: ['EXTERNO', 'COLETOR'],
  executarDestinacao: ['CUSTODIA'], // RN16: quem executa não é quem determinou
  consultarArquivo: ['ADMIN', 'CUSTODIA', 'PERITO', 'EXTERNO'],
  verificar: ['ADMIN', 'CUSTODIA', 'PERITO', 'EXTERNO'],
  gerarRelatorio: ['ADMIN', 'CUSTODIA', 'PERITO', 'EXTERNO'], // T-08: relatório do processo e comprovante do vestígio
  gerirUsuarios: ['ADMIN'],
  gerirVinculos: ['ADMIN'], // conceder e revogar o vínculo de usuário a procedimento
});

/** Ações que o cargo concede além do perfil. O Delegado consulta, verifica e gera relatório (só nos procedimentos vinculados). */
const ACOES_POR_CARGO = Object.freeze({
  DELEGADO: ['consultarArquivo', 'verificar', 'gerarRelatorio'],
});

/** Cargos que liberam, para o perfil EXTERNO, ações cujo teto de perfil o inclui (o juiz e a defesa não registram nem encaminham). */
const CARGOS_DO_EXTERNO_POR_ACAO = Object.freeze({
  cadastrar: [CARGOS.MINISTERIO_PUBLICO],
  movimentar: [CARGOS.MINISTERIO_PUBLICO],
});

const pode = (ator, acao) => Boolean(ACOES_POR_PERFIL[acao]?.includes(ator?.perfilCodigo) || ACOES_POR_CARGO[ator?.cargo]?.includes(acao));

/** O cargo libera a ação para o perfil EXTERNO? (as demais combinações de perfil e ação não dependem de cargo aqui). */
const cargoLiberaAcao = (ator, acao) => {
  const cargosDoExterno = CARGOS_DO_EXTERNO_POR_ACAO[acao];
  return !(ator?.perfilCodigo === 'EXTERNO' && cargosDoExterno) || cargosDoExterno.includes(ator.cargo);
};

/** Perfil (teto) E cargo, sem lançar: usada onde a ação só decide um acesso (ex.: enviar anexo). */
const podeComCargo = (ator, acao) => pode(ator, acao) && cargoLiberaAcao(ator, acao);

/**
 * Destino das remessas (regra do coorientador, 27/11/2026: Delegado > Transporte > Custódia). O Delegado e o Ministério Público
 * só enviam à Central de Custódia, nunca ao Perito; os demais que movimentam (Agente coletor, Central, Perito) mantêm o conjunto
 * de quem recebe. O chaincode a impõe também (CC_CARGO_SEM_PERMISSAO, pelo perfil da VC do destinatário); aqui ela devolve o 422
 * antes de gastar uma transação e filtra os destinos da tela.
 */
const PERFIS_QUE_RECEBEM = Object.freeze(['CUSTODIA', 'PERITO']);
const ehDelegadoOuMinisterioPublico = (ator) => (ator?.perfilCodigo === 'COLETOR' && ator.cargo === CARGOS.DELEGADO)
  || (ator?.perfilCodigo === 'EXTERNO' && ator.cargo === CARGOS.MINISTERIO_PUBLICO);
const perfisDeDestinoDe = (ator) => (ehDelegadoOuMinisterioPublico(ator) ? ['CUSTODIA'] : [...PERFIS_QUE_RECEBEM]);

function exigirPermissao(ator, acao) {
  if (!pode(ator, acao)) throw acessoNegado();
  if (!cargoLiberaAcao(ator, acao)) {
    throw new ErroAplicacao(403, 'CARGO_SEM_PERMISSAO', 'Somente o Ministério Público, entre os órgãos externos, registra e encaminha vestígios.');
  }
}

module.exports = { ACOES_POR_PERFIL, ACOES_POR_CARGO, CARGOS_DO_EXTERNO_POR_ACAO, pode, podeComCargo, exigirPermissao, perfisDeDestinoDe };
