// Autoria: Lucas Barros Mota (2026)
// Crescimento do ledger e códigos de validação, lidos dos BLOCOS do canal de benchmark (qscc GetBlockByNumber).
// Tamanhos: `bytesDoBloco` é o bloco protobuf serializado (não inclui índices nem o estado do peer em disco);
// `bytesDaTransacao` é o envelope serializado. Só transações ENDORSER_TRANSACTION entram na contagem por código.
'use strict';

const { common, peer } = require('@hyperledger/fabric-protos');

const NOME_DO_CODIGO = Object.fromEntries(Object.entries(peer.TxValidationCode).map(([nome, valor]) => [valor, nome]));
const INDICE_DO_FILTRO = common.BlockMetadataIndex.TRANSACTIONS_FILTER;
const TIPO_ENDORSER_TRANSACTION = common.HeaderType.ENDORSER_TRANSACTION;

/** Nome do código de validação (VALID, MVCC_READ_CONFLICT...); desconhecido vira CODIGO_<n>. */
const nomeDoCodigo = (codigo) => NOME_DO_CODIGO[codigo] ?? `CODIGO_${codigo}`;

function lerCabecalhoDoCanal(envelopeBytes) {
  const envelope = common.Envelope.deserializeBinary(envelopeBytes);
  const carga = common.Payload.deserializeBinary(envelope.getPayload_asU8());
  return common.ChannelHeader.deserializeBinary(carga.getHeader().getChannelHeader_asU8());
}

/** Decodifica um bloco serializado: tamanho, e por transação o id, o tipo, o tamanho e o código de validação. */
function decodificarBloco(bytesDoBloco) {
  const bloco = common.Block.deserializeBinary(bytesDoBloco);
  const envelopes = bloco.getData().getDataList_asU8();
  const filtro = bloco.getMetadata().getMetadataList_asU8()[INDICE_DO_FILTRO] ?? new Uint8Array();
  return {
    numero: Number(bloco.getHeader().getNumber()),
    bytesDoBloco: bytesDoBloco.length,
    transacoes: envelopes.map((envelope, posicao) => {
      const cabecalho = lerCabecalhoDoCanal(envelope);
      return {
        txId: cabecalho.getTxId(),
        tipo: cabecalho.getType(),
        bytesDaTransacao: envelope.length,
        codigo: nomeDoCodigo(filtro[posicao]),
      };
    }),
  };
}

/** Lê os blocos [de, ate) do canal, em ordem. Exige o qscc: `conexao.consultarQscc` (ver lib/rede.js). */
async function lerBlocos(conexao, canal, de, ate) {
  const blocos = [];
  for (let numero = de; numero < ate; numero += 1) {
    blocos.push(decodificarBloco(await conexao.consultarQscc(canal, 'GetBlockByNumber', canal, String(numero))));
  }
  return blocos;
}

const soma = (valores) => valores.reduce((total, valor) => total + valor, 0);

/** Crescimento do ledger no intervalo lido: bytes por bloco, por transação e total, e a contagem por código. */
function resumirCrescimento(blocos) {
  const transacoes = blocos.flatMap((bloco) => bloco.transacoes.filter((tx) => tx.tipo === TIPO_ENDORSER_TRANSACTION));
  const contagemPorCodigo = {};
  for (const tx of transacoes) contagemPorCodigo[tx.codigo] = (contagemPorCodigo[tx.codigo] ?? 0) + 1;
  const bytesTotais = soma(blocos.map((bloco) => bloco.bytesDoBloco));
  return {
    blocos: blocos.length,
    transacoes: transacoes.length,
    bytesTotais,
    bytesPorBloco: blocos.length ? bytesTotais / blocos.length : null,
    bytesPorTransacao: transacoes.length ? soma(transacoes.map((tx) => tx.bytesDaTransacao)) / transacoes.length : null,
    contagemPorCodigo,
  };
}

/** Índice txId -> { codigo, bytesDaTransacao, bloco } para cruzar com as transações medidas pelo Caliper. */
function indexarTransacoes(blocos) {
  const indice = new Map();
  for (const bloco of blocos) {
    for (const tx of bloco.transacoes) indice.set(tx.txId, { codigo: tx.codigo, bytesDaTransacao: tx.bytesDaTransacao, bloco: bloco.numero });
  }
  return indice;
}

module.exports = { nomeDoCodigo, decodificarBloco, lerBlocos, resumirCrescimento, indexarTransacoes };
