// Autoria: Lucas Barros Mota (2026)
'use strict';

const path = require('node:path');

const TAMANHO_MINIMO_TOKEN = 32;
const LIMITE_PADRAO_DE_ANEXO_MB = 25;
const BYTES_POR_MB = 1024 * 1024;
const CONCORRENCIA_PADRAO_DA_OUTBOX = 4;
const CONCORRENCIA_MAXIMA_DA_OUTBOX = 8; // abaixo do connectionLimit do pool (10): cada laço usa uma conexão por vez
const DIRETORIO_PADRAO_DE_ANEXOS = path.resolve(__dirname, '..', '..', 'data', 'anexos');

function exigirToken(env, nome) {
  const valor = env[nome] ?? '';
  if (valor.length < TAMANHO_MINIMO_TOKEN) {
    throw new Error(`${nome} ausente ou curto demais (mínimo ${TAMANHO_MINIMO_TOKEN} caracteres); rode ./custody.sh up para gerar em backend/.env.`);
  }
  return valor;
}

/** O gateway só fala HTTPS (RNF03): a URL precisa ser https e a CA local do projeto é obrigatória. */
function lerConfigDoGateway(env) {
  const url = env.GATEWAY_URL ?? `https://127.0.0.1:${env.GATEWAY_PORT ?? 3000}`;
  if (!url.startsWith('https://')) throw new Error('GATEWAY_URL deve usar https:// (o gateway só escuta em HTTPS).');
  const caminhoDaCa = env.GATEWAY_CA_CERT ?? '';
  if (!caminhoDaCa) throw new Error('GATEWAY_CA_CERT ausente: informe a CA local do projeto; rode ./custody.sh up para gerá-la.');
  return { url, token: exigirToken(env, 'GATEWAY_SERVICE_TOKEN'), caminhoDaCa };
}

/** Lê e valida a configuração dos serviços. Falha cedo se faltar token de serviço. */
function lerConfig(env = process.env) {
  const porta = Number(env.API_PORT ?? 3020);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('API_PORT inválida.');
  const limiteDeAnexoMb = Number(env.ANEXO_LIMITE_MB ?? LIMITE_PADRAO_DE_ANEXO_MB);
  if (!Number.isFinite(limiteDeAnexoMb) || limiteDeAnexoMb <= 0) throw new Error('ANEXO_LIMITE_MB inválido.');
  const concorrenciaDaOutbox = Number(env.OUTBOX_CONCORRENCIA ?? CONCORRENCIA_PADRAO_DA_OUTBOX);
  if (!Number.isInteger(concorrenciaDaOutbox) || concorrenciaDaOutbox < 1 || concorrenciaDaOutbox > CONCORRENCIA_MAXIMA_DA_OUTBOX) {
    throw new Error(`OUTBOX_CONCORRENCIA inválida (inteiro de 1 a ${CONCORRENCIA_MAXIMA_DA_OUTBOX}).`);
  }
  return {
    host: env.API_HOST ?? '127.0.0.1',
    porta,
    // Cookie Secure só faz sentido com HTTPS (Fatia 5); em HTTP de loopback o navegador o descartaria.
    cookieSeguro: env.API_COOKIE_SECURE === 'true',
    // Diretório gitignored (backend/**/anexos/), criado com permissão 0700 no primeiro envio.
    anexos: { diretorio: env.ANEXOS_DIR ?? DIRETORIO_PADRAO_DE_ANEXOS, limiteBytes: Math.floor(limiteDeAnexoMb * BYTES_POR_MB) },
    outbox: { concorrencia: concorrenciaDaOutbox },
    wallet: { url: env.WALLET_URL ?? `http://127.0.0.1:${env.WALLET_PORT ?? 3010}`, token: exigirToken(env, 'WALLET_SERVICE_TOKEN') },
    gateway: lerConfigDoGateway(env),
  };
}

module.exports = { lerConfig };
