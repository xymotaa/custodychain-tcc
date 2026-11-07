// Autoria: Lucas Barros Mota (2026)
// hashVestigio = SHA-256 do JSON canônico (custodychain-json-c14n-v1) dos campos operacionais do vestígio,
// incluindo o número do lacre e o hash do anexo. É o ÚNICO derivado do vestígio que vai ao ledger (RN15):
// o texto em si fica no MySQL. O navegador calcula o mesmo valor (frontend/src/lib/domain/vestigio.js) e a
// API NUNCA confia nele: recalcula e recusa divergência. Os vetores compartilhados estão em
// backend/contracts/vestigio-hash-vectors.json. Mudar este recorte invalida os hashes já ancorados.
'use strict';

const { hashCanonico } = require('../../../shared/c14n.cjs');

/**
 * Campos aparados, na mesma forma que o frontend usa (`dadosAncoraveis`). L1: o local e o instante da coleta fazem
 * parte do hash; o instante é normalizado para ISO UTC com milissegundos (aceita Date ou texto ISO).
 */
function dadosAncoraveis({ processoId, tipo, descricao, lacre, anexoSha256, localColeta, dataHoraColeta }) {
  return {
    processoId: String(processoId),
    tipo: tipo.trim(),
    descricao: descricao.trim(),
    lacre: lacre.trim(),
    localColeta: localColeta.trim(),
    dataHoraColeta: new Date(dataHoraColeta).toISOString(),
    anexoSha256: anexoSha256 ?? null,
  };
}

const calcularHashDoVestigio = (campos) => hashCanonico(dadosAncoraveis(campos));

module.exports = { dadosAncoraveis, calcularHashDoVestigio };
