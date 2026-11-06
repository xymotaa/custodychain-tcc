// Autoria: Lucas Barros Mota (2026)
// Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026).
// Conexão com o peer Fabric usando UMA identidade de cliente (Org1MSP). O resto do gateway só vê a
// interface { avaliar, submeter, conectado, fechar }, o que permite testar as rotas com um ledger falso.
'use strict';

const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const path = require('node:path');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');

async function lerPrimeiroArquivo(diretorio) {
  const [arquivo] = (await fs.readdir(diretorio)).sort();
  if (!arquivo) throw new Error(`Nenhum arquivo encontrado em: ${diretorio}`);
  return fs.readFile(path.join(diretorio, arquivo));
}

async function conectarFabric(config) {
  const raizTls = await fs.readFile(config.tlsCertPath);
  const cliente = new grpc.Client(config.peerEndpoint, grpc.credentials.createSsl(raizTls), {
    'grpc.ssl_target_name_override': config.peerHostAlias,
  });
  const gateway = connect({
    client: cliente,
    identity: { mspId: config.mspId, credentials: await lerPrimeiroArquivo(path.join(config.mspPath, 'signcerts')) },
    signer: signers.newPrivateKeySigner(crypto.createPrivateKey(await lerPrimeiroArquivo(path.join(config.mspPath, 'keystore')))),
    hash: hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + 5000 }),
    endorseOptions: () => ({ deadline: Date.now() + 15000 }),
    submitOptions: () => ({ deadline: Date.now() + 5000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
  });
  const contrato = gateway.getNetwork(config.channelName).getContract(config.chaincodeName);
  // evaluate/submit devolvem Uint8Array; toString() direto daria a lista de bytes, não o texto.
  const texto = (bytes) => Buffer.from(bytes).toString('utf8');
  return {
    conectado: true,
    avaliar: async (funcao, ...argumentos) => texto(await contrato.evaluateTransaction(funcao, ...argumentos)),
    submeter: async (funcao, ...argumentos) => texto(await contrato.submitTransaction(funcao, ...argumentos)),
    fechar: () => { gateway.close(); cliente.close(); },
  };
}

module.exports = { conectarFabric };
