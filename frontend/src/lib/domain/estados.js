// Autoria: Lucas Barros Mota (2026)
// Máquina de estados do vestígio. Módulo puro: sem DOM, sem armazenamento.
// Nenhuma transição remove o vestígio: "Descartado" é um estado terminal registrado.

export const ESTADOS = Object.freeze({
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

export const ROTULO_ESTADO = Object.freeze({
  [ESTADOS.RECONHECIDO]: 'Reconhecido',
  [ESTADOS.COLETADO]: 'Coletado',
  [ESTADOS.EM_TRANSPORTE]: 'Em transporte',
  [ESTADOS.RECEBIDO]: 'Recebido',
  [ESTADOS.EM_PERICIA]: 'Em perícia',
  [ESTADOS.PERICIADO]: 'Periciado',
  [ESTADOS.ARMAZENADO]: 'Armazenado',
  [ESTADOS.CUSTODIA_COMPROMETIDA]: 'Custódia comprometida',
  [ESTADOS.DESCARTADO]: 'Descartado',
});

const TRANSICOES = Object.freeze({
  [ESTADOS.RECONHECIDO]: [ESTADOS.COLETADO],
  [ESTADOS.COLETADO]: [ESTADOS.EM_TRANSPORTE],
  // Divergência de lacre na conferência leva a CustodiaComprometida (RN21).
  [ESTADOS.EM_TRANSPORTE]: [ESTADOS.RECEBIDO, ESTADOS.CUSTODIA_COMPROMETIDA],
  // D2 (art. 158-F do CPP): depois de recebido, periciado ou comprometido, o vestígio pode ser devolvido à Central.
  [ESTADOS.RECEBIDO]: [ESTADOS.EM_PERICIA, ESTADOS.ARMAZENADO, ESTADOS.EM_TRANSPORTE],
  [ESTADOS.EM_PERICIA]: [ESTADOS.PERICIADO],
  [ESTADOS.PERICIADO]: [ESTADOS.ARMAZENADO, ESTADOS.EM_TRANSPORTE],
  // R-06: o perito também pode periciar o item de custódia comprometida (a marca de não conformidade persiste: ver estadoAposRecebimento).
  [ESTADOS.CUSTODIA_COMPROMETIDA]: [ESTADOS.ARMAZENADO, ESTADOS.EM_TRANSPORTE, ESTADOS.EM_PERICIA],
  [ESTADOS.ARMAZENADO]: [ESTADOS.DESCARTADO], // exige autorização judicial
  [ESTADOS.DESCARTADO]: [],
});

export function estadosSeguintes(estado) {
  assertEstadoConhecido(estado);
  return TRANSICOES[estado];
}

export function podeTransitar(de, para) {
  return estadosSeguintes(de).includes(para);
}

/** Devolve o novo estado ou lança erro: a transição inválida nunca passa em silêncio. */
export function transitar(de, para) {
  if (!podeTransitar(de, para)) {
    throw new Error(`Transição inválida: ${de} -> ${para}`);
  }
  return para;
}

/** RN19: a recusa devolve o vestígio ao estado anterior à remessa, que precisa ser um estado de onde se transporta. */
export function estadoAposRecusa(estadoAnterior) {
  if (!podeTransitar(estadoAnterior, ESTADOS.EM_TRANSPORTE)) {
    throw new Error(`Recusa não se aplica: o estado anterior ${estadoAnterior} não transporta`);
  }
  return estadoAnterior;
}

/**
 * Entrada inicial na Central: a remessa saiu de COLETADO (nenhum recebimento iniciou a cadeia; a recusa devolve a COLETADO).
 * Aí o lacre divergente só permite RECUSAR; depois é não conformidade (RN21). Espelho de ehEntradaInicial da API.
 */
export const ehEntradaInicial = (estadoAnterior) => estadoAnterior === ESTADOS.COLETADO;

/**
 * RN21 + S1 + R-06: lacre divergente compromete a custódia, e a custódia comprometida não é "lavada" por uma remessa
 * seguinte com lacre conferido, nem depois de passar por perícia: `jaComprometida` é a marca persistente do ativo.
 * Espelho de estadoAposRecebimento do chaincode e da API (teste de paridade).
 */
export function estadoAposRecebimento(estadoAnterior, lacreConfere, jaComprometida = false) {
  return jaComprometida || estadoAnterior === ESTADOS.CUSTODIA_COMPROMETIDA || !lacreConfere
    ? ESTADOS.CUSTODIA_COMPROMETIDA
    : ESTADOS.RECEBIDO;
}

export function ehTerminal(estado) {
  return estadosSeguintes(estado).length === 0;
}

function assertEstadoConhecido(estado) {
  if (!(estado in TRANSICOES)) throw new Error(`Estado desconhecido: ${estado}`);
}
