// Autoria: Lucas Barros Mota (2026)
// Decide se a falha de uma publicação no gateway é DEFINITIVA (o ledger recusou o conteúdo: repetir não
// adianta) ou TRANSITÓRIA (infraestrutura: repetir os mesmos bytes pode dar certo). A decisão usa o CÓDIGO
// do erro, nunca um trecho de mensagem: os códigos CC_* vêm do contrato único do chaincode.
'use strict';

const { codigos } = require('../../../contracts/chaincode-error-codes.json');

const CODIGOS_CC = new Set(Object.keys(codigos));
const LIMITE_MENSAGEM = 500;

/** Falhas de gateway que dependem do ambiente, não do conteúdo (ex.: token de serviço ainda não corrigido). */
const CODIGOS_DE_AMBIENTE = new Set(['GW_NAO_AUTENTICADO']);
const STATUS_TRANSITORIOS = new Set([408, 429]);

const DEFINITIVA = 'DEFINITIVA';
const TRANSITORIA = 'TRANSITORIA';

function classificarFalhaDePublicacao(erro) {
  const codigo = typeof erro?.codigo === 'string' ? erro.codigo : 'ERRO_DESCONHECIDO';
  const status = Number.isInteger(erro?.status) ? erro.status : 0;
  const mensagem = String(erro?.message ?? '').slice(0, LIMITE_MENSAGEM);
  const resultado = (natureza) => ({ natureza, codigo, mensagem });

  if (CODIGOS_CC.has(codigo)) return resultado(DEFINITIVA);
  if (status === 0 || status >= 500 || STATUS_TRANSITORIOS.has(status) || CODIGOS_DE_AMBIENTE.has(codigo)) {
    return resultado(TRANSITORIA);
  }
  if (status >= 400) return resultado(DEFINITIVA);
  return resultado(TRANSITORIA);
}

module.exports = { classificarFalhaDePublicacao, DEFINITIVA, TRANSITORIA };
