// Autoria: Lucas Barros Mota (2026)
// Rótulos de vestígio. RE (evidência) é sequencial por ano; RC (conjunto) é um por processo. Ambos são
// gerados no servidor, de forma determinística: o RE sai do maior número já gravado (+1) e a unicidade é
// garantida pelo UNIQUE do banco (quem perde a corrida tenta de novo); o RC deriva do identificador do
// processo, então não há corrida entre vestígios do mesmo processo nem de processos diferentes.
'use strict';

const DIGITOS_DO_RE = 4;
const DIGITOS_DO_RC = 3;

const prefixoDoRE = (ano) => `RE-${ano}-`;
const formatarRotuloRE = (ano, numero) => `${prefixoDoRE(ano)}${String(numero).padStart(DIGITOS_DO_RE, '0')}`;
const formatarRotuloRC = (ano, processoId) => `RC-${ano}-${String(processoId).padStart(DIGITOS_DO_RC, '0')}`;

/** Formato aceito por `./custody.sh simular-adulteracao <RE>`. */
const PADRAO_RE = /^RE-\d{4}-\d{4,}$/;

module.exports = { prefixoDoRE, formatarRotuloRE, formatarRotuloRC, PADRAO_RE };
