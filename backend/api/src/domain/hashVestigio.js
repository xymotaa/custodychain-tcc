// Autoria: Lucas Barros Mota (2026)
// hashVestigio = SHA-256 do JSON canônico (custodychain-json-c14n-v1) dos campos operacionais do vestígio,
// incluindo o número do lacre e o hash do anexo. É o ÚNICO derivado do vestígio que vai ao ledger (RN15):
// o texto em si fica no MySQL. O navegador calcula o mesmo valor (frontend/src/lib/domain/vestigio.js) e a
// API NUNCA confia nele: recalcula e recusa divergência. Os vetores compartilhados estão em
// backend/contracts/vestigio-hash-vectors.json. Mudar este recorte invalida os hashes já ancorados.
'use strict';

const { hashCanonico } = require('../../../shared/c14n.cjs');

/** Campos aparados, na mesma forma que o frontend usa (`dadosAncoraveis`). */
function dadosAncoraveis({ processoId, tipo, descricao, lacre, anexoSha256 }) {
  return {
    processoId: String(processoId),
    tipo: tipo.trim(),
    descricao: descricao.trim(),
    lacre: lacre.trim(),
    anexoSha256: anexoSha256 ?? null,
  };
}

const calcularHashDoVestigio = (campos) => hashCanonico(dadosAncoraveis(campos));

module.exports = { dadosAncoraveis, calcularHashDoVestigio };
