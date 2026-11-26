// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): validação de forma, canonicalização e assinatura das
// entradas assinadas ANTES de gastar uma transação Fabric. O chaincode repete e é a autoridade; aqui
// só se evita enviar lixo. Canonicalização e verificação vêm de backend/shared (mesmos vetores).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { verificarAssinaturaCanonica, multikeyValido, assinaturaBase64UrlValida } = require('../../shared/ed25519.cjs');
const { canonicalizar } = require('../../shared/c14n.cjs');
const { requisicaoInvalida, ErroGateway } = require('./erros');

const CANONICALIZACAO = 'custodychain-json-c14n-v1';
const AUDIENCIA = 'custodychain-ledger';
const VALIDADE_MAXIMA_OPERACAO_MS = 10 * 60 * 1000;

const PADRAO_DID = /^did:legal:(admin|custodian|delegate|expert|judge|prosecutor|lawyer):[a-zA-Z0-9._-]{3,128}$/;
const PADRAO_IDENTIFICADOR = /^urn:uuid:[0-9a-fA-F-]{36}$/;
const PADRAO_NONCE = /^[A-Za-z0-9_-]{22,128}$/;
const PADRAO_ID_NUMERICO = /^[1-9][0-9]*$/;
const PADRAO_ASSET_REF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Operações que o chaincode executa (backend/contracts/operacoes-assinadas.json, a mesma lista da política dele).
// O gateway só recusa o nome desconhecido antes de gastar uma transação; esquema e regras são do chaincode.
const ARQUIVO_OPERACOES = path.resolve(__dirname, '..', '..', 'contracts', 'operacoes-assinadas.json');
const OPERACOES_SUPORTADAS = new Set(JSON.parse(fs.readFileSync(ARQUIVO_OPERACOES, 'utf8')).operacoes);
const OPERACOES_EM_VC = new Set([
  'PERICIA_INICIAR', 'PERICIA_RECEBER', 'LACRE_ROMPER', 'LACRE_RESSELAR', 'LAUDO_EMITIR', 'AMOSTRA_FRACIONAR', 'AMOSTRA_UNIFICAR',
  'AMOSTRA_CONSUMIR', 'AMOSTRA_EXAURIR', 'COLETA_REGISTRAR', 'REMESSA_CRIAR', 'REMESSA_RECEBER',
  'REMESSA_RECUSAR', 'GUARDA_REGISTRAR', 'DESTINACAO_SOLICITAR', 'DESTINACAO_APROVAR', 'DESTINACAO_RECUSAR',
  'DESTINACAO_DETERMINAR', 'DESTINACAO_EXECUTAR', 'DESTINACAO_REVOGAR',
]);

const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const ehTexto = (valor) => typeof valor === 'string' && valor.length > 0;

function exigir(condicao, mensagem) {
  if (!condicao) throw requisicaoInvalida(mensagem);
}

function exigirCanonicalizavel(valor, mensagem) {
  try {
    canonicalizar(valor);
  } catch {
    throw requisicaoInvalida(mensagem);
  }
}

function validarComandoDid(comando, tipoEsperado) {
  exigir(ehObjeto(comando) && comando.type === tipoEsperado && comando.version === 1
    && ehTexto(comando.commandId) && ehTexto(comando.issuedAt) && ehTexto(comando.expiresAt)
    && comando.audience === AUDIENCIA, 'Contrato do comando DID inválido.');
  exigirCanonicalizavel(comando, 'Comando DID não canonicalizável (apenas inteiros são aceitos).');
}

function verificarProva(valor, assinatura, multikey, mensagem = 'Assinatura DID inválida.') {
  exigir(multikeyValido(multikey) && assinaturaBase64UrlValida(assinatura), mensagem);
  exigirCanonicalizavel(valor, mensagem);
  exigir(verificarAssinaturaCanonica(valor, assinatura, multikey), mensagem);
}

function escopoBemFormado(authorization) {
  if (authorization === undefined) return true;
  return ehObjeto(authorization)
    && PADRAO_ID_NUMERICO.test(authorization.processoId)
    && (authorization.assetId === undefined || PADRAO_ID_NUMERICO.test(authorization.assetId))
    && Array.isArray(authorization.operations) && authorization.operations.length > 0
    && new Set(authorization.operations).size === authorization.operations.length
    && authorization.operations.every((operacao) => OPERACOES_EM_VC.has(operacao));
}

function validarVcPermissao(credencial) {
  exigir(ehObjeto(credencial)
    && Array.isArray(credencial.type)
    && credencial.type.includes('VerifiableCredential')
    && credencial.type.includes('CustodyChainPermissionCredential')
    && PADRAO_IDENTIFICADOR.test(credencial.id) && ehTexto(credencial.issuer)
    && escopoBemFormado(credencial.credentialSubject?.authorization)
    && ehObjeto(credencial.proof) && credencial.proof.verificationMethod?.startsWith?.(`${credencial.issuer}#`) === true,
  'Envelope da VC de permissão inválido.');
  exigirCanonicalizavel(credencial, 'VC de permissão não canonicalizável (apenas inteiros são aceitos).');
}

function verificarProvaVc(credencial, multikey) {
  const { proof, ...semProva } = credencial;
  exigir(proof.type === 'CustodyChainEd25519Signature2026' && proof.proofPurpose === 'assertionMethod'
    && proof.canonicalization === CANONICALIZACAO, 'Prova da VC de permissão inválida.');
  verificarProva(semProva, proof.proofValue, multikey, 'Prova da VC de permissão inválida.');
}

function validarOperacaoAssinada(operacao) {
  exigir(ehObjeto(operacao)
    && operacao.type === 'CustodyChainSignedOperation' && operacao.version === 1
    && PADRAO_IDENTIFICADOR.test(operacao.operationId)
    && ehObjeto(operacao.payload)
    && PADRAO_DID.test(operacao.signerDid)
    && ehTexto(operacao.keyId) && operacao.keyId.startsWith(`${operacao.signerDid}#`)
    && operacao.algorithm === 'Ed25519'
    && operacao.canonicalization === CANONICALIZACAO
    && operacao.audience === AUDIENCIA
    && PADRAO_NONCE.test(operacao.nonce)
    && assinaturaBase64UrlValida(operacao.signature), 'Envelope da operação assinada inválido.');
  if (!OPERACOES_SUPORTADAS.has(operacao.operation)) {
    throw new ErroGateway(400, 'CC_OPERACAO_DESCONHECIDA', 'Operação desconhecida: não há política de custódia para ela.');
  }
  const emitidaEm = Date.parse(operacao.timestamp);
  const expiraEm = Date.parse(operacao.expiresAt);
  exigir(Number.isFinite(emitidaEm) && Number.isFinite(expiraEm)
    && expiraEm > emitidaEm && expiraEm - emitidaEm <= VALIDADE_MAXIMA_OPERACAO_MS,
  'Janela temporal da operação assinada inválida.');
  exigirCanonicalizavel(operacao, 'Operação não canonicalizável (apenas inteiros são aceitos).');
}

/** Primeira chave com a capacidade pedida (ex.: capabilityInvocation) no documento resolvido do ledger. */
function localizarChave(documento, keyId, capacidade, mensagem) {
  const metodo = documento?.verificationMethod?.find((item) => item.id === keyId);
  exigir(metodo && documento[capacidade]?.includes(keyId), mensagem);
  return metodo;
}

module.exports = {
  PADRAO_DID,
  PADRAO_IDENTIFICADOR,
  PADRAO_ID_NUMERICO,
  PADRAO_ASSET_REF,
  exigir,
  ehTexto,
  validarComandoDid,
  verificarProva,
  validarVcPermissao,
  verificarProvaVc,
  validarOperacaoAssinada,
  localizarChave,
};
