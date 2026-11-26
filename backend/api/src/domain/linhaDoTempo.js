// Autoria: Lucas Barros Mota (2026)
// Como cada operação da outbox aparece na linha do tempo do vestígio (mesmos tipos de evento do mock do frontend).
// Os estados "de" e "para" e os detalhes vêm do comando gravado na TX1 (comando_json), que só existe no MySQL.
'use strict';

const { EVENTOS, nomeDoEvento } = require('./tiposDeOperacao');
const { ESTADOS_DO_VESTIGIO } = require('./estadosDoVestigio');
const { ROTULO_DO_MOTIVO_DE_RECUSA } = require('./recusa');

const DESCRICOES = Object.freeze({
  [EVENTOS.VESTIGIO_COLETA_REGISTRAR]: () => ({
    tipo: 'cadastro', de: ESTADOS_DO_VESTIGIO.RECONHECIDO, para: ESTADOS_DO_VESTIGIO.COLETADO, detalhes: {},
  }),
  [EVENTOS.VESTIGIO_REMESSA_CRIAR]: (c) => ({
    tipo: 'transferir', de: c.de, para: c.para, detalhes: { origemId: c.autorId, destinoId: c.destinoId, ...(c.transporte ? { transporte: c.transporte } : {}) },
  }),
  // A conferência de lacre mostra só o resultado: o número digitado nunca foi gravado (D8).
  [EVENTOS.VESTIGIO_REMESSA_RECEBER]: (c) => ({
    tipo: 'receber', de: c.de, para: c.para, detalhes: { origemId: c.origemId, lacreConferido: c.lacreConfere, ...(c.chegada ? { transporte: c.chegada } : {}) },
  }),
  [EVENTOS.VESTIGIO_REMESSA_RECUSAR]: (c) => ({
    // Recusas novas trazem motivos enumerados (mostrados pelo rótulo) e o detalhamento; as antigas, só o texto (`motivo`).
    tipo: 'recusar', de: c.de, para: c.para, detalhes: {
      origemId: c.origemId,
      ...(c.motivos ? { motivos: c.motivos.map((codigo) => ROTULO_DO_MOTIVO_DE_RECUSA[codigo] ?? codigo) } : {}),
      justificativa: c.detalhamento ?? c.motivo ?? null,
    },
  }),
  // R1: iniciar a perícia rompe o lacre (a justificativa é texto do MySQL; ao ledger vai só o hash).
  [EVENTOS.VESTIGIO_PERICIA_INICIAR]: (c) => ({
    tipo: 'iniciarPericia', de: c.de, para: c.para, detalhes: { lacreRompido: true, justificativa: c.justificativa },
  }),
  [EVENTOS.VESTIGIO_LAUDO_EMITIR]: (c) => ({
    tipo: 'emitirLaudo', de: c.de, para: c.para, detalhes: { laudoVersao: c.laudoVersao },
  }),
  // Os números dos lacres ficam fora da linha do tempo: só o fato de a reselagem ter ocorrido.
  [EVENTOS.VESTIGIO_LACRE_RESSELAR]: (c) => ({ tipo: 'resselar', de: c.de, para: c.para, detalhes: { lacreRompido: false } }),
  [EVENTOS.VESTIGIO_DESTINACAO_SOLICITAR]: (c) => ({
    tipo: 'solicitarDestinacao', de: c.de, para: c.para, detalhes: { tipoDestinacao: c.tipoDestinacao },
  }),
  [EVENTOS.VESTIGIO_DESTINACAO_APROVAR]: (c) => ({ tipo: 'aprovarDestinacao', de: c.de, para: c.para, detalhes: {} }),
  [EVENTOS.VESTIGIO_DESTINACAO_RECUSAR]: (c) => ({
    tipo: 'recusarDestinacao', de: c.de, para: c.para, detalhes: { justificativa: c.motivo },
  }),
  // Fluxo atual: determinar (autoridade), executar (Central, leva a Descartado) e revogar. Os textos do encerramento ficam fora
  // da linha do tempo (só no MySQL); o tipo e o motivo da revogação aparecem como nos demais eventos.
  [EVENTOS.VESTIGIO_DESTINACAO_DETERMINAR]: (c) => ({
    tipo: 'determinarDestinacao', de: c.de, para: c.para, detalhes: { tipoDestinacao: c.tipoDestinacao },
  }),
  [EVENTOS.VESTIGIO_DESTINACAO_EXECUTAR]: (c) => ({
    tipo: 'executarDestinacao', de: c.de, para: c.para, detalhes: { tipoDestinacao: c.tipoDestinacao },
  }),
  [EVENTOS.VESTIGIO_DESTINACAO_REVOGAR]: (c) => ({
    tipo: 'revogarDeterminacao', de: c.de, para: c.para, detalhes: { justificativa: c.motivo },
  }),
  [EVENTOS.VESTIGIO_GUARDA_REGISTRAR]: (c) => ({ tipo: 'armazenar', de: c.de, para: c.para, detalhes: {} }),
});

/** `{ tipo, de, para, detalhes }` da operação, ou null se o evento não é de vestígio. */
function descreverEvento(evento, comandoJson) {
  const descrever = DESCRICOES[nomeDoEvento(evento)];
  if (!descrever) return null;
  return descrever(comandoJson ? JSON.parse(comandoJson) : {});
}

module.exports = { descreverEvento };
