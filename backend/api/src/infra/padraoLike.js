// Autoria: Lucas Barros Mota (2026)
'use strict';

/** Padrão LIKE "contém" com os curingas do texto digitado neutralizados ('|' é o caractere de escape: use `ESCAPE '|'`). */
const contem = (texto) => `%${texto.replace(/[|%_]/g, (c) => `|${c}`)}%`;

module.exports = { contem };
