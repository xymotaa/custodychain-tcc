// Autoria: Lucas Barros Mota (2026)
// Os 9 estados do vestígio, com os nomes exatos de frontend/src/lib/domain/estados.js e do CHECK do banco, a
// tabela de transições (D2) e a etapa/fase do art. 158-B que cada estado representa. Um teste compara a tabela
// com a do frontend e com a do chaincode, para as três não divergirem.
'use strict';

const ESTADOS_DO_VESTIGIO = Object.freeze({
  RECONHECIDO: 'Reconhecido',
  COLETADO: 'Coletado',
  EM_TRANSPORTE: 'EmTransporte',
  RECEBIDO: 'Recebido',
  EM_PERICIA: 'EmPericia',
  PERICIADO: 'Periciado',
  ARMAZENADO: 'Armazenado',
  CUSTODIA_COMPROMETIDA: 'CustodiaComprometida',
  DESCARTADO: 'Descartado',
});
const E = ESTADOS_DO_VESTIGIO;

const TRANSICOES = Object.freeze({
  [E.RECONHECIDO]: [E.COLETADO],
  [E.COLETADO]: [E.EM_TRANSPORTE],
  [E.EM_TRANSPORTE]: [E.RECEBIDO, E.CUSTODIA_COMPROMETIDA],
  [E.RECEBIDO]: [E.EM_PERICIA, E.ARMAZENADO, E.EM_TRANSPORTE],
  [E.EM_PERICIA]: [E.PERICIADO],
  [E.PERICIADO]: [E.ARMAZENADO, E.EM_TRANSPORTE],
  // R-06: a perícia também começa em CustodiaComprometida (a marca `custodiaComprometida` permanece).
  [E.CUSTODIA_COMPROMETIDA]: [E.ARMAZENADO, E.EM_TRANSPORTE, E.EM_PERICIA],
  [E.ARMAZENADO]: [E.DESCARTADO],
  [E.DESCARTADO]: [],
});

/**
 * RN21 + S1 + R-06: espelho de estadoAposRecebimento do chaincode (um teste de paridade compara as três implementações). Quem já tem a
 * marca de não conformidade (`jaComprometida`) volta a CustodiaComprometida mesmo com o lacre conferido.
 */
const estadoAposRecebimento = (estadoAnterior, lacreConfere, jaComprometida = false) => (
  jaComprometida || estadoAnterior === E.CUSTODIA_COMPROMETIDA || !lacreConfere ? E.CUSTODIA_COMPROMETIDA : E.RECEBIDO
);

/**
 * Entrada inicial na Central: a remessa saiu de COLETADO, isto é, nenhum recebimento ainda iniciou a cadeia (a recusa devolve o
 * vestígio a COLETADO, então a nova tentativa continua sendo entrada inicial). Aqui o lacre divergente é motivo de RECUSA;
 * depois dela (remessas de Recebido, Periciado ou CustodiaComprometida) é não conformidade (RN21). Usa só dado já gravado.
 */
const ehEntradaInicial = (estadoAnterior) => estadoAnterior === E.COLETADO;

const podeTransitar = (de, para) => Boolean(TRANSICOES[de]?.includes(para));

/** Etapa (1 a 10 do art. 158-B) e fase (externa/interna) de cada estado, gravadas em vestigio.etapa_atual/fase_atual. */
const ETAPA_E_FASE_POR_ESTADO = Object.freeze({
  [E.RECONHECIDO]: { etapa: 1, fase: 'EXTERNA' },
  [E.COLETADO]: { etapa: 4, fase: 'EXTERNA' },
  [E.EM_TRANSPORTE]: { etapa: 6, fase: 'EXTERNA' },
  [E.RECEBIDO]: { etapa: 7, fase: 'INTERNA' },
  [E.CUSTODIA_COMPROMETIDA]: { etapa: 7, fase: 'INTERNA' },
  [E.EM_PERICIA]: { etapa: 8, fase: 'INTERNA' },
  [E.PERICIADO]: { etapa: 8, fase: 'INTERNA' },
  [E.ARMAZENADO]: { etapa: 9, fase: 'INTERNA' },
  [E.DESCARTADO]: { etapa: 10, fase: 'INTERNA' },
});

module.exports = { ESTADOS_DO_VESTIGIO, TRANSICOES, podeTransitar, estadoAposRecebimento, ehEntradaInicial, ETAPA_E_FASE_POR_ESTADO };
