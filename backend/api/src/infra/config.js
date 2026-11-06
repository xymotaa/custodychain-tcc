// Autoria: Lucas Barros Mota (2026)
'use strict';

const TAMANHO_MINIMO_TOKEN = 32;

function exigirToken(env, nome) {
  const valor = env[nome] ?? '';
  if (valor.length < TAMANHO_MINIMO_TOKEN) {
    throw new Error(`${nome} ausente ou curto demais (mínimo ${TAMANHO_MINIMO_TOKEN} caracteres); rode ./custody.sh up para gerar em backend/.env.`);
  }
  return valor;
}

/** Lê e valida a configuração dos serviços. Falha cedo se faltar token de serviço. */
function lerConfig(env = process.env) {
  const porta = Number(env.API_PORT ?? 3020);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('API_PORT inválida.');
  return {
    host: env.API_HOST ?? '127.0.0.1',
    porta,
    // Cookie Secure só faz sentido com HTTPS (Fatia 5); em HTTP de loopback o navegador o descartaria.
    cookieSeguro: env.API_COOKIE_SECURE === 'true',
    wallet: { url: env.WALLET_URL ?? `http://127.0.0.1:${env.WALLET_PORT ?? 3010}`, token: exigirToken(env, 'WALLET_SERVICE_TOKEN') },
    gateway: { url: env.GATEWAY_URL ?? `http://127.0.0.1:${env.GATEWAY_PORT ?? 3000}`, token: exigirToken(env, 'GATEWAY_SERVICE_TOKEN') },
  };
}

module.exports = { lerConfig };
