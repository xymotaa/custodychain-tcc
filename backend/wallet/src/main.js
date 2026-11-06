// Autoria: Lucas Barros Mota (2026)
// Ponto de entrada da wallet. Variáveis (backend/.env): WALLET_SERVICE_TOKEN (obrigatória, >= 32 chars),
// WALLET_PORT (padrão 3010), WALLET_HOST (padrão 127.0.0.1), WALLET_DB_PATH (padrão data/wallet.db).
'use strict';

const path = require('node:path');
const { Armazenamento } = require('./armazenamento');
const { RepositorioSessoes } = require('./sessoes');
const { ServicoWallet } = require('./servico');
const { criarServidorWallet } = require('./servidor');

const TAMANHO_MINIMO_TOKEN = 32;
const INTERVALO_LIMPEZA_MS = 60 * 1000;

function iniciar(env = process.env) {
  const serviceToken = env.WALLET_SERVICE_TOKEN || '';
  if (serviceToken.length < TAMANHO_MINIMO_TOKEN) {
    throw new Error(`WALLET_SERVICE_TOKEN é obrigatório (mínimo ${TAMANHO_MINIMO_TOKEN} caracteres).`);
  }
  const host = env.WALLET_HOST || '127.0.0.1';
  const porta = Number(env.WALLET_PORT || 3010);
  const armazenamento = new Armazenamento(env.WALLET_DB_PATH || path.resolve(__dirname, '..', 'data', 'wallet.db'));
  const sessoes = new RepositorioSessoes();
  const servico = new ServicoWallet({ armazenamento, sessoes });
  const servidor = criarServidorWallet({ servico, serviceToken, registrar: (linha) => console.log(`wallet: ${linha}`) });

  const limpeza = setInterval(() => sessoes.removerExpiradas(), INTERVALO_LIMPEZA_MS);
  limpeza.unref();
  servidor.listen(porta, host, () => console.log(`Wallet CustodyChain em http://${host}:${porta}`));

  const encerrar = () => {
    servidor.close();
    armazenamento.fechar();
    process.exit(0);
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}

try {
  iniciar();
} catch (erro) {
  console.error('Falha ao iniciar a wallet:', erro.message);
  process.exit(1);
}
