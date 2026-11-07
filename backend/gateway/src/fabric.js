// Autoria: Lucas Barros Mota (2026)
// Derivado de leandroloffi/CustodyChain (2024); modificado por Lucas Barros Mota (2026).
// Conexão com o peer Fabric usando UMA identidade de cliente (Org1MSP). O resto do gateway só vê a
// interface { avaliar, submeter, submeterComRecibo, conectado, fechar }, o que permite testar as rotas com um ledger falso.
'use strict';

const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const path = require('node:path');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers, CommitError, StatusCode } = require('@hyperledger/fabric-gateway');

async function lerPrimeiroArquivo(diretorio) {
  const [arquivo] = (await fs.readdir(diretorio)).sort();
  if (!arquivo) throw new Error(`Nenhum arquivo encontrado em: ${diretorio}`);
  return fs.readFile(path.join(diretorio, arquivo));
}

// evaluate/submit devolvem Uint8Array; toString() direto daria a lista de bytes, não o texto.
const texto = (bytes) => Buffer.from(bytes).toString('utf8');

/**
 * C1: submete e espera o commit, devolvendo o resultado, o id da transação e o número do bloco (o recibo que a
 * API grava em registro_ledger). Commit inválido (ex.: MVCC_READ_CONFLICT) lança CommitError, que o gateway traduz
 * em 502 transitório, exatamente como o submitTransaction fazia.
 */
function criarSubmissorComRecibo(contrato) {
  return async (funcao, ...argumentos) => {
    const submetida = await contrato.submitAsync(funcao, { arguments: argumentos });
    const status = await submetida.getStatus();
    const txId = submetida.getTransactionId();
    if (!status.successful) {
      const nome = Object.keys(StatusCode).find((chave) => StatusCode[chave] === status.code) ?? status.code;
      throw new CommitError({
        code: status.code, transactionId: txId, message: `Transaction ${txId} failed to commit with status code ${status.code} (${nome})`,
      });
    }
    return { resultado: texto(submetida.getResult()), txId, bloco: Number(status.blockNumber) };
  };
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

  return {
    conectado: true,
    submeterComRecibo: criarSubmissorComRecibo(contrato),
    avaliar: async (funcao, ...argumentos) => texto(await contrato.evaluateTransaction(funcao, ...argumentos)),
    submeter: async (funcao, ...argumentos) => texto(await contrato.submitTransaction(funcao, ...argumentos)),
    fechar: () => { gateway.close(); cliente.close(); },
  };
}

module.exports = { conectarFabric, criarSubmissorComRecibo };
