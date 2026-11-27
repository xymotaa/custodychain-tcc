// Autoria: Lucas Barros Mota (2026)
// Escrita: COLETA_REGISTRAR de um ativo novo por transação (assetRef e hash únicos), assinada na hora pelo coletor sintético.
// Cada coleta toca só chaves próprias (ASSET, AOP, SOP): não há chave quente compartilhada, logo não há MVCC esperado.
'use strict';

const { WorkloadModuleBase } = require('@hyperledger/caliper-core');
const crypto = require('node:crypto');
const { assinarOperacao } = require('../lib/identidades');
const { carregarOuFalhar, hashAleatorio, enviarOperacaoAssinada } = require('./comum');

class RegistrarColeta extends WorkloadModuleBase {
  async initializeWorkloadModule(...argumentos) {
    await super.initializeWorkloadModule(...argumentos);
    const { identidades } = carregarOuFalhar();
    this.coletor = identidades.coletor;
    this.credencialDoColetor = identidades.coletor.credencialId;
  }

  async submitTransaction() {
    const operacao = assinarOperacao(this.coletor, 'COLETA_REGISTRAR', {
      assetRef: crypto.randomUUID(), hashVestigio: hashAleatorio(), credencialId: this.credencialDoColetor,
    });
    return enviarOperacaoAssinada(this.sutAdapter, operacao);
  }
}

module.exports.createWorkloadModule = () => new RegistrarColeta();
