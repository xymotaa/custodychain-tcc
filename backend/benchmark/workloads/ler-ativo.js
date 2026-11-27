// Autoria: Lucas Barros Mota (2026)
// Leitura: LerAtivo (evaluate, sem ordenação) do ativo semeado por `npm run preparar`.
'use strict';

const { WorkloadModuleBase } = require('@hyperledger/caliper-core');
const { carregarOuFalhar, lerAtivoPeloCaliper } = require('./comum');

class LerAtivo extends WorkloadModuleBase {
  async initializeWorkloadModule(...argumentos) {
    await super.initializeWorkloadModule(...argumentos);
    this.assetRef = carregarOuFalhar().ativoDeLeitura;
  }

  async submitTransaction() {
    return lerAtivoPeloCaliper(this.sutAdapter, this.assetRef);
  }
}

module.exports.createWorkloadModule = () => new LerAtivo();
