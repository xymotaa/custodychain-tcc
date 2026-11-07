// Autoria: Lucas Barros Mota (2026)
'use strict';

const path = require('node:path');

const TAMANHO_MINIMO_TOKEN = 32;

function lerConfig(env = process.env) {
  const cryptoPath = env.CRYPTO_PATH
    || path.resolve(__dirname, '..', '..', 'network', 'organizations', 'peerOrganizations', 'org1.example.com');
  return {
    host: env.GATEWAY_HOST || '127.0.0.1',
    port: Number(env.GATEWAY_PORT || 3000),
    serviceToken: env.GATEWAY_SERVICE_TOKEN || '',
    channelName: env.CHANNEL_NAME || 'mychannel',
    chaincodeName: env.CHAINCODE_NAME || 'custodychain',
    mspId: env.MSP_ID || 'Org1MSP',
    peerEndpoint: env.PEER_ENDPOINT || 'localhost:7051',
    peerHostAlias: env.PEER_HOST_ALIAS || 'peer0.org1.example.com',
    tlsCertPath: env.TLS_CERT_PATH || path.resolve(cryptoPath, 'peers', 'peer0.org1.example.com', 'tls', 'ca.crt'),
    // Certificado e chave do servidor HTTPS do gateway (CA local do projeto, gerada por ./custody.sh up).
    tlsServidorCertPath: env.GATEWAY_TLS_CERT || '',
    tlsServidorKeyPath: env.GATEWAY_TLS_KEY || '',
    mspPath: env.MSP_PATH || path.resolve(cryptoPath, 'users', 'User1@org1.example.com', 'msp'),
  };
}

/** Falha cedo (design by contract): sem token forte ou com MSP errado o gateway não sobe. */
function validarConfig(config) {
  if (config.serviceToken.length < TAMANHO_MINIMO_TOKEN) {
    throw new Error(`GATEWAY_SERVICE_TOKEN é obrigatório (mínimo ${TAMANHO_MINIMO_TOKEN} caracteres).`);
  }
  if (config.mspId !== 'Org1MSP') {
    throw new Error('O gateway deve usar a identidade Org1MSP (única identidade de escrita do chaincode).');
  }
  if (!config.tlsServidorCertPath || !config.tlsServidorKeyPath) {
    throw new Error('GATEWAY_TLS_CERT e GATEWAY_TLS_KEY são obrigatórios: o gateway escuta somente em HTTPS (rode ./custody.sh up).');
  }
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('GATEWAY_PORT inválida.');
  }
}

module.exports = { lerConfig, validarConfig };
