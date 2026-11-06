// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): Multikey Ed25519 (multibase base58btc, multicodec 0xed01)
// e verificação de assinatura sobre a forma canônica. Fonte única para wallet, gateway e API;
// o chaincode mantém cópia idêntica (testada em chaincode-custodychain/test/compartilhado.test.js).
'use strict';

const crypto = require('node:crypto');
const { canonicalizar } = require('./c14n.cjs');

const ALFABETO_BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const PREFIXO_MULTICODEC_ED25519 = Buffer.from([0xed, 0x01]);
const PREFIXO_SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
const TAMANHO_CHAVE_PUBLICA = 32;
const TAMANHO_ASSINATURA = 64;
const PADRAO_MULTIKEY = /^z[1-9A-HJ-NP-Za-km-z]{40,64}$/;
const PADRAO_ASSINATURA_BASE64URL = /^[A-Za-z0-9_-]{86}$/;

function codificarBase58(bytes) {
  const digitos = [0];
  for (const byte of bytes) {
    let transporte = byte;
    for (let indice = 0; indice < digitos.length; indice += 1) {
      const valor = digitos[indice] * 256 + transporte;
      digitos[indice] = valor % 58;
      transporte = Math.floor(valor / 58);
    }
    while (transporte > 0) {
      digitos.push(transporte % 58);
      transporte = Math.floor(transporte / 58);
    }
  }
  let zerosIniciais = 0;
  while (zerosIniciais < bytes.length && bytes[zerosIniciais] === 0) zerosIniciais += 1;
  return '1'.repeat(zerosIniciais) + digitos.reverse().map((digito) => ALFABETO_BASE58[digito]).join('');
}

function decodificarBase58(texto) {
  const bytes = [0];
  for (const caractere of texto) {
    let transporte = ALFABETO_BASE58.indexOf(caractere);
    if (transporte < 0) throw new Error('Chave pública Multikey inválida.');
    for (let indice = 0; indice < bytes.length; indice += 1) {
      transporte += bytes[indice] * 58;
      bytes[indice] = transporte & 0xff;
      transporte >>= 8;
    }
    while (transporte > 0) {
      bytes.push(transporte & 0xff);
      transporte >>= 8;
    }
  }
  return Buffer.from(bytes.reverse());
}

function multikeyValido(valor) {
  return typeof valor === 'string' && PADRAO_MULTIKEY.test(valor);
}

function assinaturaBase64UrlValida(valor) {
  return typeof valor === 'string' && PADRAO_ASSINATURA_BASE64URL.test(valor);
}

/** Codifica os 32 bytes da chave pública Ed25519 como Multikey ("z6Mk..."). */
function codificarMultikeyEd25519(chavePublicaBruta) {
  if (chavePublicaBruta.length !== TAMANHO_CHAVE_PUBLICA) {
    throw new Error('Uma chave pública Ed25519 deve ter 32 bytes.');
  }
  return `z${codificarBase58(Buffer.concat([PREFIXO_MULTICODEC_ED25519, chavePublicaBruta]))}`;
}

/** Devolve os 32 bytes brutos da chave pública contida no Multikey. */
function decodificarMultikeyEd25519(multikey) {
  if (typeof multikey !== 'string' || !multikey.startsWith('z')) {
    throw new Error('Chave pública Multikey inválida.');
  }
  const bytes = decodificarBase58(multikey.slice(1));
  if (bytes.length !== 34 || !bytes.subarray(0, 2).equals(PREFIXO_MULTICODEC_ED25519)) {
    throw new Error('Chave pública Ed25519 Multikey inválida.');
  }
  return bytes.subarray(2);
}

function multikeyDeChavePublica(chavePublica) {
  const spki = chavePublica.export({ format: 'der', type: 'spki' });
  return codificarMultikeyEd25519(spki.subarray(PREFIXO_SPKI_ED25519.length));
}

function chavePublicaDeMultikey(multikey) {
  const bruta = decodificarMultikeyEd25519(multikey);
  return crypto.createPublicKey({
    key: Buffer.concat([PREFIXO_SPKI_ED25519, bruta]), format: 'der', type: 'spki',
  });
}

/** Assina a forma canônica de `valor` e devolve Base64URL sem padding. */
function assinarCanonico(valor, chavePrivada) {
  return crypto.sign(null, Buffer.from(canonicalizar(valor), 'utf8'), chavePrivada).toString('base64url');
}

/** true somente se a assinatura Base64URL cobrir exatamente a forma canônica de `valor`. */
function verificarAssinaturaCanonica(valor, assinaturaBase64Url, multikey) {
  if (!assinaturaBase64UrlValida(assinaturaBase64Url)) return false;
  const assinatura = Buffer.from(assinaturaBase64Url, 'base64url');
  if (assinatura.length !== TAMANHO_ASSINATURA) return false;
  return crypto.verify(null, Buffer.from(canonicalizar(valor), 'utf8'), chavePublicaDeMultikey(multikey), assinatura);
}

module.exports = {
  multikeyValido,
  assinaturaBase64UrlValida,
  codificarMultikeyEd25519,
  decodificarMultikeyEd25519,
  multikeyDeChavePublica,
  chavePublicaDeMultikey,
  assinarCanonico,
  verificarAssinaturaCanonica,
};
