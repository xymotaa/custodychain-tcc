// Autoria: Lucas Barros Mota (2026)
// Hash de senha de login: scrypt assíncrono, formato autodescritivo
// `scrypt$N$r$p$salt(base64)$hash(base64)`, comparação em tempo constante.
'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);

const PARAMETROS = Object.freeze({ n: 32768, r: 8, p: 1 });
const TAMANHO_HASH = 32;
const TAMANHO_SALT = 16;
const MAXMEM = 64 * 1024 * 1024;
const PADRAO = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/;

function calcular(senha, salt, { n, r, p }, tamanho) {
  return scrypt(senha, salt, tamanho, { N: n, r, p, maxmem: MAXMEM });
}

async function gerarHashDeSenha(senha, parametros = PARAMETROS) {
  const salt = crypto.randomBytes(TAMANHO_SALT);
  const hash = await calcular(senha, salt, parametros, TAMANHO_HASH);
  return `scrypt$${parametros.n}$${parametros.r}$${parametros.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

/** true se a senha confere com o hash serializado; qualquer hash malformado conta como "não confere". */
async function conferirSenha(senha, hashSerializado) {
  const partes = PADRAO.exec(hashSerializado ?? '');
  if (!partes) return false;
  const [, n, r, p, saltBase64, hashBase64] = partes;
  const esperado = Buffer.from(hashBase64, 'base64');
  const obtido = await calcular(senha, Buffer.from(saltBase64, 'base64'), { n: Number(n), r: Number(r), p: Number(p) }, esperado.length);
  return esperado.length === obtido.length && crypto.timingSafeEqual(esperado, obtido);
}

/**
 * Gasta o custo de uma conferência real contra um hash fictício (criado uma vez por processo), para que
 * usuário inexistente, bloqueado ou inativo não seja distinguível de senha errada pelo tempo.
 */
function criarConferidorFalso(parametros = PARAMETROS) {
  let hashFalso;
  return async function conferirContraHashFalso(senha) {
    hashFalso ??= gerarHashDeSenha('hash-fictício-para-equalizar-tempo', parametros);
    await conferirSenha(senha, await hashFalso);
    return false;
  };
}

module.exports = { PARAMETROS, gerarHashDeSenha, conferirSenha, criarConferidorFalso };
