// Autoria: Lucas Barros Mota (2026)
// Tx observer do Caliper: grava UMA linha JSON por transação finalizada em
// $CCTCC_BENCH_SAIDA/transacoes-w<worker>.jsonl (um arquivo por worker, sem disputa de escrita). É a fonte da análise
// própria (percentis, vazão, falhas); o resultado devolvido pelo contrato não é gravado.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const TxObserverInterface = require('@hyperledger/caliper-core/lib/worker/tx-observers/tx-observer-interface');

class GravarTransacoes extends TxObserverInterface {
  constructor(messenger, workerIndex, pastaDeSaida) {
    super(messenger, workerIndex);
    this.arquivo = path.join(pastaDeSaida, `transacoes-w${workerIndex}.jsonl`);
  }

  txFinished(resultados) {
    const lista = Array.isArray(resultados) ? resultados : [resultados];
    const linhas = lista.map((resultado) => JSON.stringify({
      rodada: this.roundLabel,
      worker: this.workerIndex,
      txId: resultado.GetID(),
      status: resultado.GetStatus(),
      criadoEm: resultado.GetTimeCreate(),
      finalEm: resultado.GetTimeFinal(),
    }));
    fs.appendFileSync(this.arquivo, `${linhas.join('\n')}\n`);
  }
}

function createTxObserver(options, messenger, workerIndex) {
  const pasta = process.env.CCTCC_BENCH_SAIDA;
  if (!pasta) throw new Error('CCTCC_BENCH_SAIDA ausente: rode a medição por `npm run smoke|medir|contencao`.');
  fs.mkdirSync(pasta, { recursive: true });
  return new GravarTransacoes(messenger, workerIndex, pasta);
}

module.exports.createTxObserver = createTxObserver;
