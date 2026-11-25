// Autoria: Lucas Barros Mota (2026)
// Matriz de permissões da API (Quadro 10). É a AUTORIDADE: o frontend só a espelha para esconder botões
// (frontend/src/lib/policy.js). Um teste compara as duas, ação por ação, para elas não divergirem.
// As chaves são os códigos de perfil do banco (tabela perfil). `ACOES_POR_PERFIL` é o TETO do perfil; o cargo
// acrescenta ações (ACOES_POR_CARGO) e é a trava final de quem decide a destinação (exigirCargoQueAutoriza).
'use strict';

const { acessoNegado } = require('./erros');

const ACOES_POR_PERFIL = Object.freeze({
  cadastrar: ['CUSTODIA', 'COLETOR'],
  movimentar: ['CUSTODIA', 'COLETOR', 'PERITO'], // o Perito devolve à Central depois da perícia (D2)
  receber: ['CUSTODIA', 'PERITO'], // receber e recusar
  iniciarPericia: ['PERITO'],
  emitirLaudo: ['PERITO'],
  resselar: ['PERITO'], // R1: reselagem do vestígio periciado
  armazenar: ['CUSTODIA'],
  solicitarDestinacao: ['CUSTODIA'], // D3, etapa 1: a Central solicita anexando a decisão judicial
  // D3, etapa 2: aprovar ou recusar (distinto de quem solicitou, RN16). Teto do perfil, igual ao chaincode: o COLETOR entra
  // por causa do Delegado; sem cargo ele nunca decide (cargo e tipo do procedimento: domain/destinacao.js). O ADMIN não decide.
  autorizarDestinacao: ['EXTERNO', 'COLETOR'],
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

const pode = (ator, acao) => Boolean(ACOES_POR_PERFIL[acao]?.includes(ator?.perfilCodigo) || ACOES_POR_CARGO[ator?.cargo]?.includes(acao));

function exigirPermissao(ator, acao) {
  if (!pode(ator, acao)) throw acessoNegado();
}

module.exports = { ACOES_POR_PERFIL, ACOES_POR_CARGO, pode, exigirPermissao };
