// Autoria: Lucas Barros Mota (2026)
// Contenção MVCC: todos os workers disparam REMESSA_CRIAR sobre o MESMO ativo (o k-ésimo de cada worker mira o ativo k),
// quase ao mesmo tempo. Os ativos são semeados em initializeWorkloadModule (fora da medição: o tx observer só grava
// depois da ativação da rodada); cada worker semeia uma fatia e todos esperam o conjunto completo existir.
//
// Resultado esperado por ativo: UMA transação VÁLIDA (a primeira ordenada) e as demais falham de dois jeitos:
//   - MVCC_READ_CONFLICT: foram endossadas na versão antiga do ativo e ordenadas depois da vencedora (aparecem no bloco
//     com esse código);
//   - erro de domínio no endosso (o chaincode recusa porque o ativo já saiu de Coletado): nunca chegam a um bloco.
// A distinção é feita pela análise cruzando os txIds com os blocos (ver scripts/analisar.js e lib/blocos.js).
'use strict';

const { WorkloadModuleBase } = require('@hyperledger/caliper-core');
const { assinarOperacao } = require('../lib/identidades');
const {
  carregarOuFalhar, hashAleatorio, assetRefDeterministico, enviarOperacaoAssinada, lerAtivoPeloCaliper,
} = require('./comum');

const SEMEADURAS_SIMULTANEAS = 5;
const PRAZO_PARA_ATIVOS_EXISTIREM_MS = 120_000;
const INTERVALO_DA_ESPERA_MS = 1_000;

const esperar = (tempo) => new Promise((resolver) => { setTimeout(resolver, tempo); });

class Contencao extends WorkloadModuleBase {
  async initializeWorkloadModule(workerIndex, totalWorkers, roundIndex, roundArguments, sutAdapter, sutContext) {
    await super.initializeWorkloadModule(workerIndex, totalWorkers, roundIndex, roundArguments, sutAdapter, sutContext);
    const execucao = process.env.CCTCC_BENCH_EXECUCAO;
    if (!execucao) throw new Error('CCTCC_BENCH_EXECUCAO ausente: rode a contenção por `npm run contencao`.');
    this.totalDeAtivos = Number(roundArguments.ativos);
    if (!Number.isInteger(this.totalDeAtivos) || this.totalDeAtivos < 1) throw new Error('A rodada de contenção exige arguments.ativos (inteiro >= 1).');
    const { identidades } = carregarOuFalhar();
    this.coletor = identidades.coletor;
    this.central = identidades.central;
    this.ativos = Array.from({ length: this.totalDeAtivos }, (_, k) => assetRefDeterministico(`${execucao}:${roundIndex}:${k}`));
    this.proximo = 0;

    await this.semearMinhaFatia(workerIndex, totalWorkers);
    await this.esperarTodosOsAtivos();
  }

  async semearMinhaFatia(workerIndex, totalWorkers) {
    const meus = this.ativos.filter((_, k) => k % totalWorkers === workerIndex);
    for (let inicio = 0; inicio < meus.length; inicio += SEMEADURAS_SIMULTANEAS) {
      const resultados = await Promise.all(meus.slice(inicio, inicio + SEMEADURAS_SIMULTANEAS).map((assetRef) => this.semear(assetRef)));
      if (resultados.some((resultado) => resultado.GetStatus() !== 'success')) throw new Error('Falha ao semear ativos da contenção; a rodada foi abortada.');
    }
  }

  semear(assetRef) {
    const operacao = assinarOperacao(this.coletor, 'COLETA_REGISTRAR', {
      assetRef, hashVestigio: hashAleatorio(), credencialId: this.coletor.credencialId,
    });
    return enviarOperacaoAssinada(this.sutAdapter, operacao);
  }

  async esperarTodosOsAtivos() {
    const limite = Date.now() + PRAZO_PARA_ATIVOS_EXISTIREM_MS;
    for (const assetRef of this.ativos) {
      while ((await lerAtivoPeloCaliper(this.sutAdapter, assetRef)).GetStatus() !== 'success') {
        if (Date.now() > limite) throw new Error('Os ativos da contenção não ficaram disponíveis a tempo.');
        await esperar(INTERVALO_DA_ESPERA_MS);
      }
    }
  }

  async submitTransaction() {
    const assetRef = this.ativos[this.proximo % this.totalDeAtivos];
    this.proximo += 1;
    const operacao = assinarOperacao(this.coletor, 'REMESSA_CRIAR', {
      assetRef, destinoDid: this.central.did, destinoCredencialId: this.central.credencialId, credencialId: this.coletor.credencialId,
    });
    return enviarOperacaoAssinada(this.sutAdapter, operacao);
  }
}

module.exports.createWorkloadModule = () => new Contencao();
