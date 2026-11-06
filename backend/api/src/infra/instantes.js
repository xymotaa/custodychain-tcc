// Autoria: Lucas Barros Mota (2026)
'use strict';

/** DATETIME(6) em UTC, no formato aceito pelo MySQL. */
function formatarInstante(data) {
  return data.toISOString().replace('T', ' ').replace('Z', '000');
}

/** Inverso de formatarInstante (o pool usa timezone 'Z' e dateStrings). */
function lerInstante(texto) {
  return texto === null || texto === undefined ? null : new Date(`${texto.replace(' ', 'T')}Z`);
}

module.exports = { formatarInstante, lerInstante };
