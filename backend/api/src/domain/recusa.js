// Autoria: Lucas Barros Mota (2026)
// Recusa de remessa (T-04): ao menos um motivo enumerado e detalhamento livre opcional. Os códigos e o detalhamento
// ficam no MySQL; ao ledger vai só `justificativaHash`.
'use strict';

const { hashCanonico } = require('../../../shared/c14n.cjs');

const LIMITE_DETALHAMENTO = 2000;

/** Códigos aceitos e rótulos mostrados na linha do tempo (o frontend espelha os códigos; um teste compara). */
const ROTULO_DO_MOTIVO_DE_RECUSA = Object.freeze({
  VESTIGIO_INCOMPATIVEL: 'Vestígio incompatível com o documento de remessa',
  SEM_NUMERO_BOP_TOMBO: 'Sem número de BOP ou tombo',
  REQUISICAO_SEM_AUTORIDADE: 'Requisição sem autoridade requisitante',
  REQUISICAO_NAO_ASSINADA: 'Requisição não assinada',
  ENTREGADOR_SEM_MATRICULA: 'Entregador sem matrícula',
  FAV_ILEGIVEL: 'FAV ilegível',
  VESTIGIO_SEM_FAV: 'Vestígio sem FAV',
  CHEGADA_FORA_DO_HORARIO: 'Chegada fora do horário',
});
const MOTIVOS_DE_RECUSA = Object.freeze(Object.keys(ROTULO_DO_MOTIVO_DE_RECUSA));

/** Motivos ordenados e sem repetição (a ordem de marcação não muda o hash). */
const motivosNormalizados = (motivos) => [...new Set(motivos)].sort();

/** SHA-256 do JSON canônico { motivos, detalhamento }; sem detalhamento, `detalhamento` é null. */
const hashDaRecusa = ({ motivos, detalhamento = null }) => hashCanonico({ motivos: motivosNormalizados(motivos), detalhamento });

module.exports = { MOTIVOS_DE_RECUSA, ROTULO_DO_MOTIVO_DE_RECUSA, LIMITE_DETALHAMENTO, motivosNormalizados, hashDaRecusa };
