// Autoria: Lucas Barros Mota (2026)
// Verificação externa (V1) de um vestígio: confia SOMENTE no ledger. Recebe o pacote que a API emite
// (`custodychain-pacote-v1`: assetRef e os dados ancoráveis do vestígio), recalcula o hashVestigio e o confere com o
// ativo gravado, percorre a cadeia de operações do ledger (sequência, hash de cada operação, encadeamento da última com
// o ativo) e valida cada assinatura Ed25519 com a chave publicada no DID do signatário. Nada é lido da API nem do MySQL.
//
// `leitor` é a única porta para o ledger e só tem leituras: lerAtivo, historico, obterOperacao, resolverDid.
// Função pura sobre o leitor: o teste usa o chaincode real em memória; a CLI usa o peer da Org2.
'use strict';

const crypto = require('node:crypto');
const { hashCanonico } = require('../../shared/c14n.cjs');
const { verificarAssinaturaCanonica } = require('../../shared/ed25519.cjs');

const FORMATO_DO_PACOTE = 'custodychain-pacote-v1';
const CAMPOS_ANCORAVEIS = Object.freeze(['anexoSha256', 'dataHoraColeta', 'descricao', 'lacre', 'localColeta', 'processoId', 'tipo']);
const PADRAO_ASSET_REF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PADRAO_SHA256 = /^[0-9a-f]{64}$/;

const DIVERGENCIAS = Object.freeze({
  ATIVO_AUSENTE_NO_LEDGER: 'ATIVO_AUSENTE_NO_LEDGER',
  HASH_DO_VESTIGIO: 'HASH_DO_VESTIGIO',
  ANEXO_DIVERGENTE: 'ANEXO_DIVERGENTE',
  SEQUENCIA_DO_LEDGER: 'SEQUENCIA_DO_LEDGER',
  OPERACAO_AUSENTE_NO_LEDGER: 'OPERACAO_AUSENTE_NO_LEDGER',
  OPERACAO_ALTERADA: 'OPERACAO_ALTERADA',
  OPERACAO_DE_OUTRO_ATIVO: 'OPERACAO_DE_OUTRO_ATIVO',
  DID_AUSENTE_NO_LEDGER: 'DID_AUSENTE_NO_LEDGER',
  CHAVE_DO_SIGNATARIO_AUSENTE: 'CHAVE_DO_SIGNATARIO_AUSENTE',
  ASSINATURA_INVALIDA: 'ASSINATURA_INVALIDA',
  ESTADO_DO_ATIVO: 'ESTADO_DO_ATIVO',
  ATRIBUTOS_DIVERGENTES: 'ATRIBUTOS_DIVERGENTES',
});

/** Pacote malformado ou argumento inválido: erro de uso (saída 2), não divergência. */
class ErroDeVerificacao extends Error {}

/** O leitor lança com o texto do erro do chaincode; só estes códigos significam "não existe no ledger". */
const ehAusencia = (erro, codigo) => String(erro?.message ?? erro).includes(codigo);

async function lerOuAusente(leitura, codigoDeAusencia) {
  try {
    return await leitura();
  } catch (erro) {
    if (ehAusencia(erro, codigoDeAusencia)) return null;
    throw erro;
  }
}

/** `atributos` é opcional (pacotes anteriores não o têm): ausente ou nulo = vestígio sem atributos. */
const ehAtributosValidos = (atributos) => atributos === undefined || atributos === null
  || (typeof atributos === 'object' && !Array.isArray(atributos));

function validarPacote(pacote) {
  const ok = pacote && typeof pacote === 'object' && pacote.formato === FORMATO_DO_PACOTE
    && PADRAO_ASSET_REF.test(pacote.assetRef ?? '') && pacote.dadosAncoraveis && typeof pacote.dadosAncoraveis === 'object'
    && Object.keys(pacote.dadosAncoraveis).sort().join(',') === [...CAMPOS_ANCORAVEIS].sort().join(',')
    && (pacote.dadosAncoraveis.anexoSha256 === null || PADRAO_SHA256.test(pacote.dadosAncoraveis.anexoSha256))
    && ehAtributosValidos(pacote.atributos);
  if (!ok) throw new ErroDeVerificacao(`Pacote inválido: esperado "${FORMATO_DO_PACOTE}" com assetRef, os campos ${CAMPOS_ANCORAVEIS.join(', ')} e, opcionalmente, os atributos do tipo.`);
}

const sha256DosBytes = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** Atributos do tipo: o hash canônico do que o pacote traz tem de ser o `atributosHash` do ativo (ambos ausentes = ok). */
function conferirAtributos(atributos, ativo) {
  let hashRecalculado;
  try {
    hashRecalculado = atributos ? hashCanonico(atributos) : null;
  } catch {
    return [DIVERGENCIAS.ATRIBUTOS_DIVERGENTES]; // valor sem forma canônica (ex.: número não inteiro)
  }
  return hashRecalculado === (ativo.atributosHash ?? null) ? [] : [DIVERGENCIAS.ATRIBUTOS_DIVERGENTES];
}

/** Cadeia do ledger: seq 1..n sem lacunas, ativo no mesmo seq, última operação encadeada e estado final coerente. */
function conferirSequencia(ativo, historico) {
  const ultimo = historico.at(-1);
  const contigua = historico.every((item, indice) => item.seq === indice + 1);
  if (!ultimo || !contigua || ativo.seq !== ultimo.seq || ativo.ultimoOperationHash !== ultimo.operationHashSha256) {
    return [DIVERGENCIAS.SEQUENCIA_DO_LEDGER];
  }
  return ultimo.estadoApos === ativo.estado ? [] : [DIVERGENCIAS.ESTADO_DO_ATIVO];
}

/** Uma operação do índice: existe, o hash confere, é deste ativo e a assinatura vale para a chave publicada no DID. */
async function conferirOperacao(item, assetRef, leitor) {
  const registro = await lerOuAusente(() => leitor.obterOperacao(item.operationId), 'CC_OPERACAO_NAO_ENCONTRADA');
  if (!registro) return [DIVERGENCIAS.OPERACAO_AUSENTE_NO_LEDGER];
  const { signature, ...semAssinatura } = registro.signedOperation ?? {};
  if (hashCanonico(semAssinatura) !== registro.operationHashSha256 || registro.operationHashSha256 !== item.operationHashSha256) {
    return [DIVERGENCIAS.OPERACAO_ALTERADA];
  }
  if (semAssinatura.payload?.assetRef !== assetRef || semAssinatura.signerDid !== item.signerDid) return [DIVERGENCIAS.OPERACAO_DE_OUTRO_ATIVO];

  const documento = await lerOuAusente(() => leitor.resolverDid(semAssinatura.signerDid), 'CC_DID_NAO_ENCONTRADO');
  if (!documento) return [DIVERGENCIAS.DID_AUSENTE_NO_LEDGER];
  const chave = documento.verificationMethod?.find((metodo) => metodo.id === semAssinatura.keyId);
  if (!chave) return [DIVERGENCIAS.CHAVE_DO_SIGNATARIO_AUSENTE];
  let assinaturaValida = false;
  try {
    assinaturaValida = verificarAssinaturaCanonica(semAssinatura, signature, chave.publicKeyMultibase);
  } catch {
    assinaturaValida = false;
  }
  return assinaturaValida ? [] : [DIVERGENCIAS.ASSINATURA_INVALIDA];
}

/**
 * @param {{ pacote: object, bytesDoAnexo?: Buffer, leitor: object }} entrada
 * @returns {Promise<{ integro: boolean, assetRef: string, hashRecalculado: string, hashNoLedger: string|null,
 *   operacoes: { seq: number, operationId: string, operation: string, txId: string|null, ok: boolean }[],
 *   divergencias: string[] }>}
 */
async function verificarPacote({ pacote, bytesDoAnexo = null, leitor }) {
  validarPacote(pacote);
  const { assetRef, dadosAncoraveis } = pacote;
  const hashRecalculado = hashCanonico(dadosAncoraveis);
  const resultado = { assetRef, hashRecalculado, hashNoLedger: null, operacoes: [] };

  const ativo = await lerOuAusente(() => leitor.lerAtivo(assetRef), 'CC_ATIVO_NAO_ENCONTRADO');
  if (!ativo) return { ...resultado, integro: false, divergencias: [DIVERGENCIAS.ATIVO_AUSENTE_NO_LEDGER] };
  resultado.hashNoLedger = ativo.hashVestigio;

  const divergencias = [];
  if (hashRecalculado !== ativo.hashVestigio) divergencias.push(DIVERGENCIAS.HASH_DO_VESTIGIO);
  if ((dadosAncoraveis.anexoSha256 ?? null) !== (ativo.anexoSha256 ?? null)) divergencias.push(DIVERGENCIAS.ANEXO_DIVERGENTE);
  if (bytesDoAnexo && sha256DosBytes(bytesDoAnexo) !== (ativo.anexoSha256 ?? null)) divergencias.push(DIVERGENCIAS.ANEXO_DIVERGENTE);

  divergencias.push(...conferirAtributos(pacote.atributos ?? null, ativo));

  const historico = await leitor.historico(assetRef);
  divergencias.push(...conferirSequencia(ativo, historico));
  for (const item of historico) {
    const falhas = await conferirOperacao(item, assetRef, leitor);
    divergencias.push(...falhas);
    resultado.operacoes.push({ seq: item.seq, operationId: item.operationId, operation: item.operation, txId: item.txId ?? null, ok: falhas.length === 0 });
  }
  const unicas = [...new Set(divergencias)];
  return { ...resultado, integro: unicas.length === 0, divergencias: unicas };
}

module.exports = { verificarPacote, ErroDeVerificacao, DIVERGENCIAS, FORMATO_DO_PACOTE, CAMPOS_ANCORAVEIS };
