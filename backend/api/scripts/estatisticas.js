// Autoria: Lucas Barros Mota (2026)
// Estatística descritiva PURA para a ferramenta de medição de latência (sem E/S, testável isoladamente).
// Percentis pelo método do posto mais próximo (nearest-rank): p95 de n amostras é o menor valor com pelo menos
// 95% das amostras abaixo ou iguais a ele; sempre um valor realmente observado. Desvio-padrão AMOSTRAL (n - 1).
'use strict';

function exigirAmostras(amostras) {
  if (!Array.isArray(amostras) || amostras.length === 0 || amostras.some((valor) => !Number.isFinite(valor))) {
    throw new RangeError('A amostra precisa ter ao menos um valor numérico finito.');
  }
}

const ordenar = (amostras) => [...amostras].sort((a, b) => a - b);

function media(amostras) {
  exigirAmostras(amostras);
  return amostras.reduce((soma, valor) => soma + valor, 0) / amostras.length;
}

function mediana(amostras) {
  exigirAmostras(amostras);
  const ordenadas = ordenar(amostras);
  const meio = ordenadas.length >> 1;
  return ordenadas.length % 2 === 1 ? ordenadas[meio] : (ordenadas[meio - 1] + ordenadas[meio]) / 2;
}

/** Desvio-padrão amostral; 0 para uma única amostra. */
function desvioPadrao(amostras) {
  exigirAmostras(amostras);
  if (amostras.length === 1) return 0;
  const centro = media(amostras);
  const somaDosQuadrados = amostras.reduce((soma, valor) => soma + (valor - centro) ** 2, 0);
  return Math.sqrt(somaDosQuadrados / (amostras.length - 1));
}

/** Percentil `p` (0 < p <= 100) pelo posto mais próximo. */
function percentil(amostras, p) {
  exigirAmostras(amostras);
  if (!(p > 0 && p <= 100)) throw new RangeError('O percentil deve estar entre 0 (exclusivo) e 100.');
  const ordenadas = ordenar(amostras);
  return ordenadas[Math.ceil((p / 100) * ordenadas.length) - 1];
}

/** Resumo de uma série de tempos em milissegundos. `n` é o número de amostras válidas; `falhas` vem de quem mediu. */
function resumir(amostras, falhas = 0) {
  exigirAmostras(amostras);
  return {
    n: amostras.length,
    falhas,
    mediana: mediana(amostras),
    media: media(amostras),
    desvioPadrao: desvioPadrao(amostras),
    p95: percentil(amostras, 95),
    p99: percentil(amostras, 99),
    minimo: Math.min(...amostras),
    maximo: Math.max(...amostras),
  };
}

module.exports = { media, mediana, desvioPadrao, percentil, resumir };
