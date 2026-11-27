// Autoria: Lucas Barros Mota (2026)
// Leitura de blocos com fabric-protos: blocos sintéticos montados no teste (nenhum peer envolvido).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { common, peer } = require('@hyperledger/fabric-protos');
const { decodificarBloco, resumirCrescimento, indexarTransacoes } = require('../lib/blocos');

function envelopeDe(txId, tipo, enchimento = 0) {
  const cabecalhoDoCanal = new common.ChannelHeader().setType(tipo).setTxId(txId);
  const cabecalho = new common.Header().setChannelHeader(cabecalhoDoCanal.serializeBinary());
  const carga = new common.Payload().setHeader(cabecalho).setData(new Uint8Array(enchimento));
  return new common.Envelope().setPayload(carga.serializeBinary()).serializeBinary();
}

function blocoDe(numero, transacoes) {
  const codigos = Uint8Array.from(transacoes.map((tx) => tx.codigo));
  const metadados = [new Uint8Array(), new Uint8Array(), codigos, new Uint8Array(), new Uint8Array()];
  return new common.Block()
    .setHeader(new common.BlockHeader().setNumber(numero))
    .setData(new common.BlockData().setDataList(transacoes.map((tx) => envelopeDe(tx.id, tx.tipo ?? common.HeaderType.ENDORSER_TRANSACTION, tx.enchimento))))
    .setMetadata(new common.BlockMetadata().setMetadataList(metadados))
    .serializeBinary();
}

const VALID = peer.TxValidationCode.VALID;
const MVCC = peer.TxValidationCode.MVCC_READ_CONFLICT;

test('decodifica o número, o tamanho e o código de validação de cada transação', () => {
  const bloco = decodificarBloco(blocoDe(7, [{ id: 'a', codigo: VALID }, { id: 'b', codigo: MVCC }]));

  assert.equal(bloco.numero, 7);
  assert.deepEqual(bloco.transacoes.map((tx) => [tx.txId, tx.codigo]), [['a', 'VALID'], ['b', 'MVCC_READ_CONFLICT']]);
  assert.ok(bloco.bytesDoBloco > 0 && bloco.transacoes.every((tx) => tx.bytesDaTransacao > 0));
});

test('o resumo de crescimento conta por código e ignora transações de configuração', () => {
  const blocos = [
    decodificarBloco(blocoDe(1, [{ id: 'a', codigo: VALID, enchimento: 100 }, { id: 'b', codigo: MVCC, enchimento: 100 }])),
    decodificarBloco(blocoDe(2, [{ id: 'c', codigo: VALID, enchimento: 100 }, { id: 'cfg', codigo: VALID, tipo: common.HeaderType.CONFIG }])),
  ];

  const resumo = resumirCrescimento(blocos);

  assert.deepEqual(resumo.contagemPorCodigo, { VALID: 2, MVCC_READ_CONFLICT: 1 });
  assert.equal(resumo.blocos, 2);
  assert.equal(resumo.transacoes, 3);
  assert.equal(resumo.bytesTotais, blocos[0].bytesDoBloco + blocos[1].bytesDoBloco);
  assert.ok(resumo.bytesPorTransacao > 100);
});

test('o índice por txId permite cruzar as transações do Caliper com o bloco e o código', () => {
  const indice = indexarTransacoes([decodificarBloco(blocoDe(4, [{ id: 'x', codigo: MVCC }]))]);

  assert.equal(indice.get('x').codigo, 'MVCC_READ_CONFLICT');
  assert.equal(indice.get('x').bloco, 4);
  assert.equal(indice.has('inexistente'), false);
});
