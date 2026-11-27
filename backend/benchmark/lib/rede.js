// Autoria: Lucas Barros Mota (2026)
// Acesso à rede Fabric do benchmark: guardas de isolamento (canal próprio, disco), resolução das credenciais do
// User1 da Org1 em tempo de execução, geração do networkConfig.yaml do Caliper (SÓ caminhos, nunca PEM) e
// consultas ao qscc (altura e blocos). Nada aqui escreve no ledger; a escrita fica em scripts/preparar.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');
const { common } = require('@hyperledger/fabric-protos');
const crypto = require('node:crypto');

const RAIZ_DO_BENCHMARK = path.resolve(__dirname, '..');
const PADRAO_DO_CANAL_DE_BENCHMARK = /^bench[a-z0-9-]*$/;
const CANAL_DE_PRODUCAO = 'mychannel';
const CANAL_DE_BENCHMARK_PADRAO = 'benchchannel';
const NOME_DO_CHAINCODE_PADRAO = 'custodychain';
const MSP_DA_ORG1 = 'Org1MSP';
const ESPACO_MINIMO_PADRAO_GIB = 5;
const BYTES_POR_GIB = 1024 ** 3;

// ---------------------------------------------------------------------------------------------- guardas (puras)

/** O benchmark só escreve em canal descartável: nome casa `^bench[a-z0-9-]*$` e nunca é o canal da demonstração. */
function validarCanalDeBenchmark(canal) {
  if (canal === CANAL_DE_PRODUCAO || typeof canal !== 'string' || !PADRAO_DO_CANAL_DE_BENCHMARK.test(canal)) {
    throw new Error(`Canal de benchmark inválido: "${canal}". Use um nome que case ${PADRAO_DO_CANAL_DE_BENCHMARK} (nunca ${CANAL_DE_PRODUCAO}).`);
  }
  return canal;
}

/** Exatamente um arquivo `*_sk` no keystore; zero ou vários significa material criptográfico ambíguo. */
function resolverChavePrivada(diretorioDoKeystore, { listar = fs.readdirSync } = {}) {
  const chaves = listar(diretorioDoKeystore).filter((nome) => nome.endsWith('_sk'));
  if (chaves.length !== 1) {
    throw new Error(`O keystore ${diretorioDoKeystore} deveria ter exatamente um arquivo *_sk, mas tem ${chaves.length}.`);
  }
  return path.join(diretorioDoKeystore, chaves[0]);
}

/** /var/lib/docker costuma ser ilegível para quem não é root: mede o primeiro ancestral acessível (mesmo sistema de arquivos). */
function statfsDoPrimeiroCaminhoAcessivel(caminho, statfs) {
  for (let atual = caminho; ; atual = path.dirname(atual)) {
    try {
      return statfs(atual);
    } catch (erro) {
      if (path.dirname(atual) === atual) throw erro;
    }
  }
}

/** Falha cedo se o disco do Docker tem menos espaço livre que o mínimo (o benchmark cresce o ledger e as imagens). */
function exigirEspacoLivre({ caminho, minimoGiB = ESPACO_MINIMO_PADRAO_GIB, statfs = fs.statfsSync }) {
  const informacao = statfsDoPrimeiroCaminhoAcessivel(caminho, statfs);
  const livreGiB = (Number(informacao.bavail) * Number(informacao.bsize)) / BYTES_POR_GIB;
  if (livreGiB < minimoGiB) {
    throw new Error(`Espaço livre insuficiente em ${caminho}: ${livreGiB.toFixed(1)} GiB (mínimo ${minimoGiB} GiB). Ajuste BENCH_ESPACO_MINIMO_GIB só se souber o que faz.`);
  }
  return livreGiB;
}

// ---------------------------------------------------------------------------------------------- configuração

/** Lê a configuração do ambiente (para a VPS basta exportar as variáveis; os padrões são os da rede local). */
function lerConfiguracao(env = process.env) {
  const rede = path.resolve(env.FABRIC_NETWORK_DIR || path.join(RAIZ_DO_BENCHMARK, '..', 'network'));
  const org1 = path.join(rede, 'organizations', 'peerOrganizations', 'org1.example.com');
  const msp = path.join(org1, 'users', 'User1@org1.example.com', 'msp');
  return {
    canal: validarCanalDeBenchmark(env.BENCH_CANAL || CANAL_DE_BENCHMARK_PADRAO),
    canalDeProducao: env.BENCH_CANAL_PRINCIPAL || CANAL_DE_PRODUCAO,
    chaincode: env.BENCH_CHAINCODE || NOME_DO_CHAINCODE_PADRAO,
    mspId: MSP_DA_ORG1,
    peerEndpoint: env.BENCH_PEER_ENDPOINT || 'localhost:7051',
    peerHostAlias: env.BENCH_PEER_HOST_ALIAS || 'peer0.org1.example.com',
    redeDir: rede,
    tlsCertPath: env.BENCH_TLS_CERT_PATH || path.join(org1, 'peers', 'peer0.org1.example.com', 'tls', 'ca.crt'),
    mspPath: msp,
    espacoMinimoGiB: Number(env.BENCH_ESPACO_MINIMO_GIB || ESPACO_MINIMO_PADRAO_GIB),
    pastaGerada: path.join(RAIZ_DO_BENCHMARK, 'gerado'),
  };
}

/** Caminhos das credenciais do User1; a chave privada é resolvida AGORA (o nome `<hash>_sk` muda a cada rede). */
function resolverCredenciaisDoUsuario(configuracao) {
  const certificados = path.join(configuracao.mspPath, 'signcerts');
  const [certificado, ...outros] = fs.readdirSync(certificados).filter((nome) => nome.endsWith('.pem'));
  if (!certificado || outros.length > 0) throw new Error(`Esperava exatamente um certificado .pem em ${certificados}.`);
  return {
    certificado: path.join(certificados, certificado),
    chavePrivada: resolverChavePrivada(path.join(configuracao.mspPath, 'keystore')),
  };
}

/**
 * networkConfig.yaml do Caliper (conector peer-gateway). Contém somente CAMINHOS: o Caliper lê os PEM do disco; nenhum
 * material criptográfico é copiado para arquivo gerado.
 */
function montarNetworkConfig(configuracao, credenciais) {
  return [
    '# Gerado por scripts/preparar.js; contém só caminhos (nenhum PEM). Não editar.',
    'name: custodychain-benchmark',
    'version: "2.0.0"',
    'caliper:',
    '  blockchain: fabric',
    'channels:',
    `  - channelName: ${configuracao.canal}`,
    '    contracts:',
    `      - id: ${configuracao.chaincode}`,
    'organizations:',
    `  - mspid: ${configuracao.mspId}`,
    '    identities:',
    '      certificates:',
    '        - name: User1',
    '          clientPrivateKey:',
    `            path: ${JSON.stringify(credenciais.chavePrivada)}`,
    '          clientSignedCert:',
    `            path: ${JSON.stringify(credenciais.certificado)}`,
    '    peers:',
    `      - endpoint: ${configuracao.peerEndpoint}`,
    '        tlsCACerts:',
    `          path: ${JSON.stringify(configuracao.tlsCertPath)}`,
    '        grpcOptions:',
    `          ssl-target-name-override: ${configuracao.peerHostAlias}`,
    '',
  ].join('\n');
}

function escreverNetworkConfig(configuracao, credenciais) {
  fs.mkdirSync(configuracao.pastaGerada, { recursive: true });
  const destino = path.join(configuracao.pastaGerada, 'networkConfig.yaml');
  fs.writeFileSync(destino, montarNetworkConfig(configuracao, credenciais));
  return destino;
}

// ---------------------------------------------------------------------------------------------- conexão com o peer

/** Abre uma conexão fabric-gateway com o User1 da Org1. `fechar()` libera gateway e cliente gRPC. */
function conectar(configuracao) {
  const credenciais = resolverCredenciaisDoUsuario(configuracao);
  const cliente = new grpc.Client(configuracao.peerEndpoint, grpc.credentials.createSsl(fs.readFileSync(configuracao.tlsCertPath)), {
    'grpc.ssl_target_name_override': configuracao.peerHostAlias,
  });
  const gateway = connect({
    client: cliente,
    identity: { mspId: configuracao.mspId, credentials: fs.readFileSync(credenciais.certificado) },
    signer: signers.newPrivateKeySigner(crypto.createPrivateKey(fs.readFileSync(credenciais.chavePrivada))),
    hash: hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + 15_000 }),
    endorseOptions: () => ({ deadline: Date.now() + 30_000 }),
    submitOptions: () => ({ deadline: Date.now() + 15_000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 90_000 }),
  });
  const texto = (bytes) => Buffer.from(bytes).toString('utf8');
  return {
    credenciais,
    contrato: (canal, nome) => gateway.getNetwork(canal).getContract(nome),
    avaliar: async (canal, nome, funcao, ...argumentos) => texto(await gateway.getNetwork(canal).getContract(nome).evaluateTransaction(funcao, ...argumentos)),
    submeter: async (canal, nome, funcao, ...argumentos) => texto(await gateway.getNetwork(canal).getContract(nome).submitTransaction(funcao, ...argumentos)),
    consultarQscc: (canal, funcao, ...argumentos) => gateway.getNetwork(canal).getContract('qscc').evaluateTransaction(funcao, ...argumentos),
    fechar: () => { gateway.close(); cliente.close(); },
  };
}

/** Altura (número de blocos) do canal pelo qscc; null se o canal não existe ou não responde. */
async function lerAltura(conexao, canal) {
  try {
    const informacao = common.BlockchainInfo.deserializeBinary(await conexao.consultarQscc(canal, 'GetChainInfo', canal));
    return Number(informacao.getHeight());
  } catch {
    return null;
  }
}

module.exports = {
  RAIZ_DO_BENCHMARK, CANAL_DE_PRODUCAO, CANAL_DE_BENCHMARK_PADRAO, PADRAO_DO_CANAL_DE_BENCHMARK,
  validarCanalDeBenchmark, resolverChavePrivada, exigirEspacoLivre, lerConfiguracao, resolverCredenciaisDoUsuario,
  montarNetworkConfig, escreverNetworkConfig, conectar, lerAltura,
};
