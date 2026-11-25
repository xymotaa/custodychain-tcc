// Autoria: Lucas Barros Mota (2026)
// Matriz de permissões da API (Quadro 10). É a AUTORIDADE: o frontend só a espelha para esconder botões
// (frontend/src/lib/policy.js). Um teste compara as duas, ação por ação, para elas não divergirem.
// As chaves são os códigos de perfil do banco (tabela perfil).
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
  autorizarDestinacao: ['EXTERNO'], // D3, etapa 2: aprovar ou recusar (distinto de quem solicitou, RN16). O ADMIN só gere perfis e audita (Figura 6)
  consultarArquivo: ['ADMIN', 'CUSTODIA', 'PERITO', 'EXTERNO'],
  verificar: ['ADMIN', 'CUSTODIA', 'PERITO', 'EXTERNO'],
  gerarRelatorio: ['ADMIN', 'CUSTODIA', 'PERITO', 'EXTERNO'], // T-08: relatório do processo e comprovante do vestígio
  gerirUsuarios: ['ADMIN'],
});

const pode = (ator, acao) => Boolean(ACOES_POR_PERFIL[acao]?.includes(ator?.perfilCodigo));

function exigirPermissao(ator, acao) {
  if (!pode(ator, acao)) throw acessoNegado();
}

module.exports = { ACOES_POR_PERFIL, pode, exigirPermissao };
