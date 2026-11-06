// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): chave Ed25519 cifrada por chave derivada da senha
// (scrypt N=32768, r=8, p=1) com AES-256-GCM e AAD = did + keyId. Diferença: o scrypt é ASSÍNCRONO
// (o scryptSync do original bloqueava o laço de eventos por dezenas de ms em cada login).
'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { multikeyDeChavePublica } = require('../../shared/ed25519.cjs');

const scrypt = promisify(crypto.scrypt);

const PARAMETROS_SCRYPT = Object.freeze({ n: 32768, r: 8, p: 1 });
const MAXMEM_SCRYPT = 64 * 1024 * 1024;
const TAMANHO_CHAVE_AES = 32;
const TAMANHO_SALT = 16;
const TAMANHO_IV = 12;
const SENHA_MINIMA = 12;

class SenhaIncorreta extends Error {}

const aad = (did, keyId) => Buffer.from(`custodychain-wallet-v1\0${did}\0${keyId}`, 'utf8');

function derivarChave(senha, salt, { n, r, p }) {
  return scrypt(senha, salt, TAMANHO_CHAVE_AES, { N: n, r, p, maxmem: MAXMEM_SCRYPT });
}

/**
 * Gera um par Ed25519 e devolve a chave pública (Multikey) e a privada já cifrada. `chavePrivada` é o
 * KeyObject (os bytes não saem daqui), para quem precisa usá-la na mesma vida de processo, como a
 * rotação, que assina a dupla prova antes de a chave candidata se tornar a ativa.
 */
async function criarChaveCifrada({ did, keyId, senha, parametros = PARAMETROS_SCRYPT }) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const salt = crypto.randomBytes(TAMANHO_SALT);
  const iv = crypto.randomBytes(TAMANHO_IV);
  const chaveAes = await derivarChave(senha, salt, parametros);
  const pkcs8 = privateKey.export({ format: 'der', type: 'pkcs8' });
  try {
    const cifra = crypto.createCipheriv('aes-256-gcm', chaveAes, iv);
    cifra.setAAD(aad(did, keyId));
    const cifrada = Buffer.concat([cifra.update(pkcs8), cifra.final()]);
    return {
      publicKeyMultibase: multikeyDeChavePublica(publicKey),
      chavePrivada: privateKey,
      cifrada: { cifrada, salt, iv, authTag: cifra.getAuthTag(), ...parametros },
    };
  } finally {
    chaveAes.fill(0);
    pkcs8.fill(0);
  }
}

/** Decifra e devolve um KeyObject (os bytes da chave não saem deste módulo). Lança SenhaIncorreta. */
async function decifrarChavePrivada({ did, keyId, cifrada, salt, iv, authTag, n, r, p }, senha) {
  const chaveAes = await derivarChave(senha, salt, { n, r, p });
  let pkcs8;
  try {
    const decifra = crypto.createDecipheriv('aes-256-gcm', chaveAes, iv);
    decifra.setAAD(aad(did, keyId));
    decifra.setAuthTag(authTag);
    pkcs8 = Buffer.concat([decifra.update(cifrada), decifra.final()]);
    return crypto.createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  } catch {
    throw new SenhaIncorreta();
  } finally {
    chaveAes.fill(0);
    pkcs8?.fill(0);
  }
}

/** Gasta o mesmo custo de um login real para que DID inexistente não seja distinguível pelo tempo. */
async function gastarCustoDeLogin(parametros = PARAMETROS_SCRYPT) {
  const chave = await derivarChave('senha-ficticia', Buffer.alloc(TAMANHO_SALT), parametros);
  chave.fill(0);
}

module.exports = {
  PARAMETROS_SCRYPT, SENHA_MINIMA, SenhaIncorreta,
  criarChaveCifrada, decifrarChavePrivada, gastarCustoDeLogin,
};
