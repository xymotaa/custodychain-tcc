// Autoria: Lucas Barros Mota (2026)
// Os 9 estados do vestígio, com os nomes exatos de frontend/src/lib/domain/estados.js e do CHECK do banco
// (um teste compara com o frontend). Nesta fatia só RECONHECIDO (intenção gravada) e COLETADO (confirmado).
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

module.exports = { ESTADOS_DO_VESTIGIO };
