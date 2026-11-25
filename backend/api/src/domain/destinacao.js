// Autoria: Lucas Barros Mota (2026)
// Destinação final (Res. 478 do CNJ): tipos aceitos e quem pode decidir cada um. A decisão por CARGO e por TIPO DO
// PROCEDIMENTO é regra de aplicação (o chaincode só confere o perfil da VC): o juiz decide em qualquer procedimento
// vinculado; o delegado só em inquérito e só nos tipos que determina (a confirmar com o orientador).
'use strict';

const { CARGOS } = require('./cargos');

const TIPOS_DE_PROCEDIMENTO = Object.freeze({ INQUERITO: 'INQUERITO', PROCESSO: 'PROCESSO' });

/** Tipos aceitos em solicitações NOVAS. GUARDA_CONTRAPROVA fica para a etapa 2. */
const TIPOS_DE_DESTINACAO = Object.freeze([
  'TRANSFERENCIA_DEFINITIVA', 'DESCARTE', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS',
]);
/** RESTITUICAO é o tipo anterior: só existe em registros antigos (rótulo "Devolução ao interessado (anterior)"). */
const TIPO_DE_DESTINACAO_ANTERIOR = 'RESTITUICAO';
const TIPO_DA_ETAPA_2 = 'GUARDA_CONTRAPROVA';

/** A confirmar: no inquérito o delegado determina apenas a devolução ao interessado. */
const TIPOS_QUE_O_DELEGADO_DETERMINA = Object.freeze(['DEVOLUCAO_INTERESSADO']);

const MENSAGEM_DO_DELEGADO_NO_INQUERITO = 'No inquérito, o delegado só determina: devolução ao interessado.';

/**
 * Cargo, tipo do procedimento e tipo da destinação -> `{ permitido }` ou `{ permitido: false, mensagem }`.
 * O juiz decide em PROCESSO e também em INQUERITO (a confirmar).
 */
function podeDecidirDestinacao({ cargo, procedimentoTipo, tipoDestinacao }) {
  if (cargo === CARGOS.JUIZ) return { permitido: true };
  if (cargo === CARGOS.DELEGADO) {
    if (procedimentoTipo !== TIPOS_DE_PROCEDIMENTO.INQUERITO) {
      return { permitido: false, mensagem: 'Em processo judicial, a destinação é decidida pelo magistrado.' };
    }
    return TIPOS_QUE_O_DELEGADO_DETERMINA.includes(tipoDestinacao)
      ? { permitido: true } : { permitido: false, mensagem: MENSAGEM_DO_DELEGADO_NO_INQUERITO };
  }
  return { permitido: false, mensagem: 'Somente o magistrado ou, no inquérito, o delegado decidem a destinação.' };
}

module.exports = {
  TIPOS_DE_PROCEDIMENTO, TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR, TIPO_DA_ETAPA_2,
  TIPOS_QUE_O_DELEGADO_DETERMINA, podeDecidirDestinacao,
};
