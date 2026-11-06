// Autoria: Lucas Barros Mota (2026)
// Erros do gateway e tradução dos erros do chaincode. O chaincode inicia a mensagem com
// `CC_<CODIGO>:`; aqui o código (nunca um trecho de texto) decide o status HTTP.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ARQUIVO_CODIGOS = path.resolve(__dirname, '..', '..', 'contracts', 'chaincode-error-codes.json');
const STATUS_POR_CODIGO_CC = Object.freeze(JSON.parse(fs.readFileSync(ARQUIVO_CODIGOS, 'utf8')).codigos);
const PADRAO_CODIGO_CC = /\b(CC_[A-Z0-9_]+):\s*/;

/** Erro de requisição reconhecido pelo próprio gateway (antes de chegar ao ledger). */
class ErroGateway extends Error {
  constructor(status, codigo, mensagem) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

const requisicaoInvalida = (mensagem) => new ErroGateway(400, 'GW_REQUISICAO_INVALIDA', mensagem);

function mensagemDoErroFabric(erro) {
  const detalhes = erro?.details;
  if (Array.isArray(detalhes) && detalhes.length > 0) {
    return detalhes.map((detalhe) => detalhe?.message || String(detalhe)).join(' ');
  }
  return (typeof detalhes === 'string' && detalhes) || erro?.message || '';
}

/**
 * Converte qualquer erro em { status, corpo }. Erros sem código CC_* (rede, timeout, peer fora)
 * viram 502 com mensagem genérica: detalhes internos não vão ao cliente.
 */
function traduzirErro(erro) {
  if (erro instanceof ErroGateway) {
    return { status: erro.status, corpo: { codigo: erro.codigo, mensagem: erro.message } };
  }
  const mensagem = mensagemDoErroFabric(erro);
  const encontrado = PADRAO_CODIGO_CC.exec(mensagem);
  const codigo = encontrado?.[1];
  if (codigo && Object.hasOwn(STATUS_POR_CODIGO_CC, codigo)) {
    const texto = mensagem.slice(encontrado.index + encontrado[0].length).split('\n')[0].trim();
    return { status: STATUS_POR_CODIGO_CC[codigo], corpo: { codigo, mensagem: texto || codigo } };
  }
  return {
    status: 502,
    corpo: { codigo: 'GW_LEDGER_INDISPONIVEL', mensagem: 'Falha ao comunicar com a rede Fabric.' },
  };
}

module.exports = { ErroGateway, requisicaoInvalida, traduzirErro, STATUS_POR_CODIGO_CC };
