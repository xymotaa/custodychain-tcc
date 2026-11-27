// Autoria: Lucas Barros Mota (2026)
// Destinação final (Res. 478 do CNJ): tipos aceitos e quem pode determinar cada um. O CARGO também é imposto pelo chaincode
// (claim `cargo` da VC, backend/contracts/regras-de-cargo.json: Juiz qualquer tipo, Delegado só TIPOS_QUE_O_DELEGADO_DETERMINA,
// Delegado só revoga a própria); o TIPO DO PROCEDIMENTO continua só aqui (o ledger não tem o procedimento): o juiz determina em qualquer procedimento
// vinculado; o delegado só em INQUÉRITO POLICIAL e só nos tipos que determina (confirmado em 25/11 por Rodrigo). PIC e
// notícia de fato são procedimentos do Ministério Público: NÃO contam como "inquérito" para o delegado, e o MP, a defesa
// e o agente coletor nunca determinam. Em três atos (fluxo atual): determinar, executar (Central) e revogar.
'use strict';

const { CARGOS } = require('./cargos');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const TIPOS_DE_PROCEDIMENTO = Object.freeze({
  INQUERITO: 'INQUERITO', PROCESSO: 'PROCESSO', PIC: 'PIC', NOTICIA_DE_FATO: 'NOTICIA_DE_FATO',
});

/** Tipos aceitos em solicitações NOVAS. GUARDA_CONTRAPROVA fica para a etapa 2. */
const TIPOS_DE_DESTINACAO = Object.freeze([
  'TRANSFERENCIA_DEFINITIVA', 'DESCARTE', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS',
]);
/** RESTITUICAO é o tipo anterior: só existe em registros antigos (rótulo "Devolução ao interessado (anterior)"). */
const TIPO_DE_DESTINACAO_ANTERIOR = 'RESTITUICAO';
const TIPO_DA_ETAPA_2 = 'GUARDA_CONTRAPROVA';

/** Confirmado em 25/11 (Rodrigo): no inquérito o delegado determina apenas a devolução ao interessado. */
const TIPOS_QUE_O_DELEGADO_DETERMINA = Object.freeze(['DEVOLUCAO_INTERESSADO']);

const MENSAGEM_DO_DELEGADO_NO_INQUERITO = 'No inquérito, o delegado só determina: devolução ao interessado.';
const MENSAGEM_FORA_DO_INQUERITO = 'Fora do inquérito policial, a destinação é determinada pelo magistrado.';

/** Fluxos da linha `descarte`: o antigo (solicitação + aprovação) e o atual (determinação, execução e revogação). */
const FLUXOS_DE_DESTINACAO = Object.freeze({ SOLICITACAO: 'SOLICITACAO', DETERMINACAO: 'DETERMINACAO' });

/**
 * Cargo, tipo do procedimento e tipo da destinação -> `{ permitido }` ou `{ permitido: false, mensagem }`.
 * O juiz decide em qualquer procedimento (confirmado em 25/11, Rodrigo).
 */
function podeDecidirDestinacao({ cargo, procedimentoTipo, tipoDestinacao }) {
  if (cargo === CARGOS.JUIZ) return { permitido: true };
  if (cargo === CARGOS.DELEGADO) {
    if (procedimentoTipo !== TIPOS_DE_PROCEDIMENTO.INQUERITO) {
      return { permitido: false, mensagem: MENSAGEM_FORA_DO_INQUERITO };
    }
    return TIPOS_QUE_O_DELEGADO_DETERMINA.includes(tipoDestinacao)
      ? { permitido: true } : { permitido: false, mensagem: MENSAGEM_DO_DELEGADO_NO_INQUERITO };
  }
  return { permitido: false, mensagem: 'Somente o magistrado ou, no inquérito, o delegado determinam a destinação.' };
}

const MENSAGEM_REVOGAR_DETERMINACAO_DO_MAGISTRADO = 'Esta destinação foi determinada pelo magistrado: o delegado não pode revogá-la.';
const MENSAGEM_REVOGAR_DETERMINACAO_DE_OUTRO_DELEGADO = 'O delegado só revoga a destinação que ele mesmo determinou.';
const MENSAGEM_REVOGAR_SEM_CARGO = 'Somente o magistrado ou o delegado que determinou a destinação podem revogá-la.';

/**
 * Quem pode REVOGAR uma determinação ("o delegado obedece ao juiz", confirmado em 26/11 por Rodrigo): o magistrado revoga
 * qualquer uma, inclusive a do delegado; o delegado só revoga a que ELE MESMO determinou (comparação pelo id do determinante,
 * dado já guardado em `descarte.determinado_por_id`), nunca a do magistrado nem a de outro delegado. Regra única: a API e o
 * espelho do frontend (policy.js) seguem esta.
 * `ator` = `{ id, cargo }`; `determinante` = `{ id, cargo }` de quem determinou (ou null em registro sem determinante).
 */
function podeRevogarDeterminacao({ ator, determinante }) {
  if (ator?.cargo === CARGOS.JUIZ) return { permitido: true };
  if (ator?.cargo !== CARGOS.DELEGADO) return { permitido: false, mensagem: MENSAGEM_REVOGAR_SEM_CARGO };
  if (determinante?.id !== undefined && determinante.id === ator.id) return { permitido: true };
  return {
    permitido: false,
    mensagem: determinante?.cargo === CARGOS.JUIZ ? MENSAGEM_REVOGAR_DETERMINACAO_DO_MAGISTRADO : MENSAGEM_REVOGAR_DETERMINACAO_DE_OUTRO_DELEGADO,
  };
}

/** Quem tem cargo para determinar alguma destinação (juiz ou delegado); a regra fina por tipo e procedimento é `podeDecidirDestinacao`. */
const ehAutoridadeDeDestinacao = (ator) => ator?.cargo === CARGOS.JUIZ || ator?.cargo === CARGOS.DELEGADO;

/**
 * `encerramentoHash`: o que a Central executou, amarrado ao ledger sem levar texto a ele (RN15). Os textos (documento, local,
 * matrícula) ficam só no MySQL; o verificador recalcula este hash a partir deles. `dataHoraEncerramento` é ISO UTC (Date ou texto);
 * matrícula e recibo ausentes entram como null (a matrícula vazia não bloqueia o encerramento).
 */
function hashDoEncerramento({
  numeroDocumentoEncerramento, localDestinacao, dataHoraEncerramento, executorMatricula = null, reciboSha256 = null,
}) {
  return hashCanonico({
    numeroDocumentoEncerramento,
    localDestinacao,
    dataHoraEncerramento: new Date(dataHoraEncerramento).toISOString(),
    executorMatricula: executorMatricula ?? null,
    reciboSha256: reciboSha256 ?? null,
  });
}

module.exports = {
  TIPOS_DE_PROCEDIMENTO, TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR, TIPO_DA_ETAPA_2, FLUXOS_DE_DESTINACAO,
  TIPOS_QUE_O_DELEGADO_DETERMINA, MENSAGEM_DO_DELEGADO_NO_INQUERITO, MENSAGEM_FORA_DO_INQUERITO, podeDecidirDestinacao, podeRevogarDeterminacao, ehAutoridadeDeDestinacao, hashDoEncerramento,
};
