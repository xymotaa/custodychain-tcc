// Autoria: Lucas Barros Mota (2026)
// Leitor do ledger para o verificador externo: conecta ao peer de uma organização (por padrão a Org2, que não escreve
// no chaincode) com a identidade de cliente dela e só chama funções de LEITURA por `evaluateTransaction` (sem endosso,
// sem ordenação, sem escrita): LerAtivo, HistoricoDoAtivo, ObterOperacaoAssinadaV1 e ResolverDid.
// As bibliotecas gRPC/Fabric são as do gateway (backend/gateway/node_modules, instaladas por `./custody.sh up`): o
// verificador não traz dependência própria.
'use strict';

const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const path = require('node:path');
const { createRequire } = require('node:module');

const LEITURAS_PERMITIDAS = Object.freeze(['LerAtivo', 'HistoricoDoAtivo', 'ObterOperacaoAssinadaV1', 'ResolverDid']);
const PRAZO_DA_LEITURA_MS = 8000;

/** Peer por organização, no layout de backend/network (cryptogen/CA do fabric-samples). */
function configuracaoDaOrg(numero, env = process.env) {
  if (!/^[1-9]$/.test(String(numero))) throw new Error('--org deve ser o número da organização (ex.: 2).');
  const portaPadrao = { 1: 7051, 2: 9051 }[numero] ?? 7051 + (Number(numero) - 1) * 2000;
  const raiz = env.FABRIC_NETWORK_DIR || path.resolve(__dirname, '..', '..', 'network');
  const organizacao = path.join(raiz, 'organizations', 'peerOrganizations', `org${numero}.example.com`);
  return {
    mspId: `Org${numero}MSP`,
    canal: env.CHANNEL_NAME || 'mychannel',
    chaincode: env.CHAINCODE_NAME || 'custodychain',
    endpoint: env.PEER_ENDPOINT || `localhost:${portaPadrao}`,
    aliasDoPeer: env.PEER_HOST_ALIAS || `peer0.org${numero}.example.com`,
    certificadoTls: env.TLS_CERT_PATH || path.join(organizacao, 'peers', `peer0.org${numero}.example.com`, 'tls', 'ca.crt'),
    mspDoUsuario: env.MSP_PATH || path.join(organizacao, 'users', `User1@org${numero}.example.com`, 'msp'),
  };
}

async function primeiroArquivo(diretorio) {
  const [arquivo] = (await fs.readdir(diretorio)).sort();
  if (!arquivo) throw new Error(`Nenhum arquivo em ${diretorio}.`);
  return fs.readFile(path.join(diretorio, arquivo));
}

function carregarBibliotecasDoFabric() {
  const doGateway = createRequire(path.resolve(__dirname, '..', '..', 'gateway', 'package.json'));
  try {
    return { grpc: doGateway('@grpc/grpc-js'), fabric: doGateway('@hyperledger/fabric-gateway') };
  } catch {
    throw new Error('Bibliotecas do Fabric não encontradas: rode "npm install" em backend/gateway (ou ./custody.sh up).');
  }
}

/** Leitor sobre uma função `avaliar(nome, ...argumentos)` já pronta (a CLI e os testes usam o mesmo contrato). */
function leitorSobre(avaliar) {
  const ler = async (funcao, argumento) => {
    if (!LEITURAS_PERMITIDAS.includes(funcao)) throw new Error(`Função não permitida ao verificador: ${funcao}.`);
    return JSON.parse(await avaliar(funcao, argumento));
  };
  return {
    lerAtivo: (assetRef) => ler('LerAtivo', assetRef),
    historico: (assetRef) => ler('HistoricoDoAtivo', assetRef),
    obterOperacao: (operationId) => ler('ObterOperacaoAssinadaV1', operationId),
    resolverDid: (did) => ler('ResolverDid', did),
  };
}

/** Conecta ao peer da organização e devolve { leitor, fechar }. */
async function conectarAoPeer(numeroDaOrg, env = process.env) {
  const config = configuracaoDaOrg(numeroDaOrg, env);
  const { grpc, fabric } = carregarBibliotecasDoFabric();
  const cliente = new grpc.Client(config.endpoint, grpc.credentials.createSsl(await fs.readFile(config.certificadoTls)), {
    'grpc.ssl_target_name_override': config.aliasDoPeer,
  });
  const gateway = fabric.connect({
    client: cliente,
    identity: { mspId: config.mspId, credentials: await primeiroArquivo(path.join(config.mspDoUsuario, 'signcerts')) },
    signer: fabric.signers.newPrivateKeySigner(crypto.createPrivateKey(await primeiroArquivo(path.join(config.mspDoUsuario, 'keystore')))),
    hash: fabric.hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + PRAZO_DA_LEITURA_MS }),
  });
  const contrato = gateway.getNetwork(config.canal).getContract(config.chaincode);
  const avaliar = async (funcao, argumento) => Buffer.from(await contrato.evaluateTransaction(funcao, argumento)).toString('utf8');
  return { leitor: leitorSobre(avaliar), config, fechar: () => { gateway.close(); cliente.close(); } };
}

module.exports = { conectarAoPeer, leitorSobre, configuracaoDaOrg, LEITURAS_PERMITIDAS };
