// Autoria: Lucas Barros Mota (2026)
// C1: o recibo (txId e bloco) vem de submitAsync + getStatus; commit inválido continua sendo 502 transitório.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { StatusCode } = require('@hyperledger/fabric-gateway');
const { criarSubmissorComRecibo } = require('../src/fabric');
const { traduzirErro } = require('../src/erros');

const contratoFalso = ({ successful, code = StatusCode.SUCCESS, blockNumber = 42n }) => ({
  submitAsync: async (funcao, { arguments: argumentos }) => ({
    getTransactionId: () => `tx-${funcao}-${argumentos.length}`,
    getResult: () => Buffer.from('urn:uuid:11111111-1111-4111-8111-111111111111'),
    getStatus: async () => ({ successful, code, blockNumber }),
  }),
});

test('commit confirmado devolve o resultado, o txId e o número do bloco', async () => {
  const submeter = criarSubmissorComRecibo(contratoFalso({ successful: true }));
  assert.deepEqual(await submeter('RegistrarOperacaoAssinadaV1', '{}'), {
    resultado: 'urn:uuid:11111111-1111-4111-8111-111111111111', txId: 'tx-RegistrarOperacaoAssinadaV1-1', bloco: 42,
  });
});

test('MVCC_READ_CONFLICT no commit vira 502 transitório (GW_LEDGER_INDISPONIVEL), sem vazar detalhes', async () => {
  const submeter = criarSubmissorComRecibo(contratoFalso({ successful: false, code: StatusCode.MVCC_READ_CONFLICT }));
  await assert.rejects(submeter('RegistrarOperacaoAssinadaV1', '{}'), (erro) => {
    assert.match(erro.message, /MVCC_READ_CONFLICT/);
    const { status, corpo } = traduzirErro(erro);
    assert.equal(status, 502);
    assert.equal(corpo.codigo, 'GW_LEDGER_INDISPONIVEL');
    return true;
  });
});
