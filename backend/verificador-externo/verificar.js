#!/usr/bin/env node
// Autoria: Lucas Barros Mota (2026)
// Verificador externo (V1) do CustodyChain. Uso:
//   node verificar.js --pacote <arquivo.json> [--anexo <arquivo>] [--org 2]
// Confere o pacote emitido pela API (GET /api/vestigios/:id/pacote-verificacao) contra o LEDGER, lendo só pelo peer da
// organização escolhida (padrão Org2). Não usa a API, o MySQL nem o gateway. Só leituras.
// Saída: 0 = íntegro; 1 = divergente (lista as divergências); 2 = não foi possível verificar (uso, arquivo ou ledger).
'use strict';

const fs = require('node:fs');
const { verificarPacote, ErroDeVerificacao } = require('./src/verificacao');
const { conectarAoPeer } = require('./src/leitorDoPeer');

const SAIDA_INTEGRO = 0;
const SAIDA_DIVERGENTE = 1;
const SAIDA_ERRO = 2;
const LIMITE_DO_PACOTE_BYTES = 1024 * 1024;
const LIMITE_DO_ANEXO_BYTES = 256 * 1024 * 1024;

const USO = 'Uso: node verificar.js --pacote <arquivo.json> [--anexo <arquivo>] [--org 2]';

const MENSAGEM_DA_DIVERGENCIA = Object.freeze({
  ATIVO_AUSENTE_NO_LEDGER: 'o ativo não existe no ledger',
  HASH_DO_VESTIGIO: 'os dados do pacote não geram o hash registrado no ledger',
  ANEXO_DIVERGENTE: 'o anexo não confere com o hash registrado no ledger',
  SEQUENCIA_DO_LEDGER: 'a sequência de operações do ledger é inconsistente',
  OPERACAO_AUSENTE_NO_LEDGER: 'uma operação do histórico não foi encontrada no ledger',
  OPERACAO_ALTERADA: 'o conteúdo de uma operação não corresponde ao seu hash',
  OPERACAO_DE_OUTRO_ATIVO: 'uma operação do histórico não pertence a este ativo',
  DID_AUSENTE_NO_LEDGER: 'o DID de um signatário não existe no ledger',
  CHAVE_DO_SIGNATARIO_AUSENTE: 'a chave de um signatário não consta no DID',
  ASSINATURA_INVALIDA: 'a assinatura de uma operação não confere com a chave do DID',
  ESTADO_DO_ATIVO: 'o estado do ativo não corresponde à última operação',
  ATRIBUTOS_DIVERGENTES: 'os atributos do tipo do pacote não geram o hash registrado no ledger',
});

function lerArgumentos(argv) {
  const opcoes = { org: '2' };
  const conhecidas = new Set(['--pacote', '--anexo', '--org']);
  for (let i = 0; i < argv.length; i += 2) {
    if (!conhecidas.has(argv[i]) || argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new ErroDeVerificacao(USO);
    opcoes[argv[i].slice(2)] = argv[i + 1];
  }
  if (!opcoes.pacote) throw new ErroDeVerificacao(USO);
  return opcoes;
}

function lerArquivo(caminho, limite, descricao) {
  let estatisticas;
  try {
    estatisticas = fs.statSync(caminho);
  } catch {
    throw new ErroDeVerificacao(`${descricao} não encontrado: ${caminho}`);
  }
  if (!estatisticas.isFile() || estatisticas.size > limite) throw new ErroDeVerificacao(`${descricao} inválido ou grande demais: ${caminho}`);
  return fs.readFileSync(caminho);
}

function imprimir(resultado, escrever = console.log) {
  escrever(`Vestígio (assetRef): ${resultado.assetRef}`);
  escrever(`Hash recalculado a partir do pacote: ${resultado.hashRecalculado}`);
  escrever(`Hash registrado no ledger:           ${resultado.hashNoLedger ?? '(ativo ausente)'}`);
  for (const operacao of resultado.operacoes) {
    escrever(`  #${operacao.seq} ${operacao.operation} tx=${operacao.txId ?? '-'} ${operacao.ok ? 'ok' : 'FALHOU'}`);
  }
  if (resultado.integro) {
    escrever('RESULTADO: ÍNTEGRO. Os dados, a cadeia de operações e as assinaturas conferem com o ledger.');
    return;
  }
  escrever('RESULTADO: DIVERGENTE.');
  for (const codigo of resultado.divergencias) escrever(`  ${codigo}: ${MENSAGEM_DA_DIVERGENCIA[codigo] ?? codigo}`);
}

async function principal(argv) {
  const opcoes = lerArgumentos(argv);
  let pacote;
  try {
    pacote = JSON.parse(lerArquivo(opcoes.pacote, LIMITE_DO_PACOTE_BYTES, 'Pacote').toString('utf8'));
  } catch (erro) {
    if (erro instanceof ErroDeVerificacao) throw erro;
    throw new ErroDeVerificacao('O pacote não é um JSON válido.');
  }
  const bytesDoAnexo = opcoes.anexo ? lerArquivo(opcoes.anexo, LIMITE_DO_ANEXO_BYTES, 'Anexo') : null;
  const { leitor, fechar } = await conectarAoPeer(opcoes.org);
  try {
    const resultado = await verificarPacote({ pacote, bytesDoAnexo, leitor });
    imprimir(resultado);
    return resultado.integro ? SAIDA_INTEGRO : SAIDA_DIVERGENTE;
  } finally {
    fechar();
  }
}

if (require.main === module) {
  principal(process.argv.slice(2)).then((codigo) => process.exit(codigo)).catch((erro) => {
    console.error(erro instanceof ErroDeVerificacao ? erro.message : `Não foi possível verificar: ${String(erro?.message ?? erro).split('\n')[0].slice(0, 300)}`);
    process.exit(SAIDA_ERRO);
  });
}

module.exports = { lerArgumentos, imprimir, SAIDA_INTEGRO, SAIDA_DIVERGENTE, SAIDA_ERRO };
