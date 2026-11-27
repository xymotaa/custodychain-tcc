// Autoria: Lucas Barros Mota (2026)
// Registro do ambiente da medição: reaproveita registrarAmbiente() (backend/api/scripts/latencia.js: CPU, memória, SO,
// Docker, Fabric, BatchTimeout, commit) e acrescenta o que é específico do Caliper. Cada leitura que falha vira
// "indisponível" (a medição não deve morrer por causa do registro). Não imprime nomes de contêineres nem segredos.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { registrarAmbiente } = require('../../api/scripts/latencia');
const { RAIZ_DO_BENCHMARK } = require('./rede');

const INDISPONIVEL = 'indisponivel';
const CONFIGTX = path.join(RAIZ_DO_BENCHMARK, '..', 'network', 'configtx', 'configtx.yaml');
const PADRAO_DE_CONTEINER_DA_REDE = /^(peer0\.org[12]\.example\.com|orderer\.example\.com|ca_(org1|org2|orderer)|dev-peer0\..+)$/;

const tentar = (obter, padrao = INDISPONIVEL) => { try { return obter(); } catch { return padrao; } };
const versaoDoPacote = (nome) => JSON.parse(fs.readFileSync(path.join(RAIZ_DO_BENCHMARK, 'node_modules', nome, 'package.json'), 'utf8')).version;
const docker = (...argumentos) => execFileSync('docker', argumentos, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** Diretório de dados do Docker (onde o ledger e as imagens crescem), para a guarda de espaço e o registro. */
const diretorioDeDadosDoDocker = () => tentar(() => docker('info', '--format', '{{.DockerRootDir}}'), '/var/lib/docker');

const contarOutrosConteineres = (nomes) => nomes.split('\n').filter(Boolean).filter((nome) => !PADRAO_DE_CONTEINER_DA_REDE.test(nome)).length;

function lerConfigtx() {
  const texto = fs.readFileSync(CONFIGTX, 'utf8');
  return {
    maxMessageCount: texto.match(/^\s*MaxMessageCount:\s*(\d+)/m)?.[1] ?? INDISPONIVEL,
    nosRaft: (texto.match(/^\s*-\s*Host:/gm) ?? []).length,
  };
}

function lerImplantacao(pastaGerada) {
  return JSON.parse(fs.readFileSync(path.join(pastaGerada, 'implantacao.json'), 'utf8'));
}

function registrarAmbienteDoBenchmark(configuracao) {
  const base = registrarAmbiente();
  const configtx = tentar(lerConfigtx, { maxMessageCount: INDISPONIVEL, nosRaft: INDISPONIVEL });
  const implantacao = tentar(() => lerImplantacao(configuracao.pastaGerada), {});
  return {
    ...base,
    caliper: tentar(() => versaoDoPacote('@hyperledger/caliper-cli')),
    fabricGateway: tentar(() => versaoDoPacote('@hyperledger/fabric-gateway')),
    grpcJs: tentar(() => versaoDoPacote('@grpc/grpc-js')),
    chaincode: {
      nome: implantacao.chaincode ?? configuracao.chaincode, versao: implantacao.versao ?? INDISPONIVEL,
      sequencia: implantacao.sequencia ?? INDISPONIVEL, canal: configuracao.canal,
    },
    // O canal de benchmark é criado por `bench-preparar` com o createChannel padrão (Raft); o modo BFT nunca é usado aqui.
    orderer: { nosRaft: configtx.nosRaft, smartBft: false },
    maxMessageCount: configtx.maxMessageCount,
    discoDoDocker: tentar(() => diretorioDeDadosDoDocker()),
    outrosConteineres: tentar(() => contarOutrosConteineres(docker('ps', '--format', '{{.Names}}'))),
  };
}

module.exports = { registrarAmbienteDoBenchmark, diretorioDeDadosDoDocker, contarOutrosConteineres, lerConfigtx };
