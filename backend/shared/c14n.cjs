// Autoria: Lucas Barros Mota (2026)
// Canonicalização `custodychain-json-c14n-v1`: chaves de objeto em ordem lexical (code units
// UTF-16, igual a StringComparer.Ordinal do C# antigo), arrays na ordem original, sem espaços,
// UTF-8. Fonte única: API, wallet e gateway devem importar este módulo (assinar e verificar
// precisam produzir exatamente os mesmos bytes).
'use strict';

const crypto = require('node:crypto');

const NOME_CANONICALIZACAO = 'custodychain-json-c14n-v1';

/** Só inteiros seguros são aceitos: ponto flutuante não tem forma canônica estável entre linguagens. */
function canonicalizarNumero(valor) {
  if (!Number.isSafeInteger(valor)) {
    throw new Error('Número não inteiro (ou fora do intervalo seguro) não pode ser canonicalizado.');
  }
  return String(valor);
}

function canonicalizar(valor) {
  if (valor === null || typeof valor === 'string' || typeof valor === 'boolean') {
    return JSON.stringify(valor);
  }
  if (typeof valor === 'number') return canonicalizarNumero(valor);
  if (Array.isArray(valor)) return `[${valor.map(canonicalizar).join(',')}]`;
  if (typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype) {
    const campos = Object.keys(valor)
      .sort()
      .map((chave) => `${JSON.stringify(chave)}:${canonicalizar(valor[chave])}`);
    return `{${campos.join(',')}}`;
  }
  throw new Error(`Tipo não canonicalizável: ${typeof valor}.`);
}

/** SHA-256 hexadecimal minúsculo dos bytes UTF-8 da forma canônica. */
function hashCanonico(valor) {
  return crypto.createHash('sha256').update(canonicalizar(valor), 'utf8').digest('hex');
}

module.exports = { NOME_CANONICALIZACAO, canonicalizar, hashCanonico };
