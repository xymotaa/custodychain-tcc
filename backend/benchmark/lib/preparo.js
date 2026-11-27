// Autoria: Lucas Barros Mota (2026)
// Preparo do canal de benchmark: cria no ledger as identidades sintéticas (admin, coletor e central), suas VCs de permissão
// e o ativo que as rodadas de leitura consultam. Depende só de um "transporte" ({ submeter, avaliar }), então roda contra o
// peer real (scripts/preparar.js) ou contra o chaincode em processo (testes). Reexecutar é seguro: passos já feitos
// (códigos CC_BOOTSTRAP_CONCLUIDO, CC_DID_JA_EXISTE e, na ativação, CC_ESTADO_INVALIDO) são tolerados.
'use strict';

const crypto = require('node:crypto');
const {
  argumentosDeRegistro, argumentosDeAtivacao, emitirCredencialDePermissao, assinarOperacao,
} = require('./identidades');

const JA_FEITO_NO_BOOTSTRAP = ['CC_BOOTSTRAP_CONCLUIDO', 'CC_DID_JA_EXISTE'];
const JA_FEITO_NO_REGISTRO = ['CC_DID_JA_EXISTE'];
const JA_FEITO_NA_ATIVACAO = ['CC_ESTADO_INVALIDO'];

/** Executa o passo; se falhar com um dos códigos "já feito", segue. Qualquer outro erro sobe com o passo identificado. */
async function executarPasso(descricao, acao, jaFeito = []) {
  try {
    await acao();
  } catch (erro) {
    if (jaFeito.some((codigo) => String(erro.message).includes(codigo))) return;
    throw new Error(`Falha no passo "${descricao}": ${erro.message}`, { cause: erro });
  }
}

/**
 * Prepara o ledger do canal. Muta `identidades.coletor.credencialId` e `identidades.central.credencialId`.
 * Devolve { ativoDeLeitura } (assetRef de um ativo recém-coletado, estável, para as rodadas de leitura).
 */
async function prepararLedger({ transporte, identidades, relogio = {} }) {
  const { admin, coletor, central } = identidades;
  await executarPasso('bootstrap do administrador', () => transporte.submeter('BootstrapAdminDid', admin.did, admin.keyId, admin.publicKeyMultibase), JA_FEITO_NO_BOOTSTRAP);
  for (const titular of [coletor, central]) {
    await executarPasso(`registro do DID ${titular.papel}`, () => transporte.submeter('RegistrarDidV2Pendente', ...argumentosDeRegistro(titular, relogio)), JA_FEITO_NO_REGISTRO);
    await executarPasso(`ativação do DID ${titular.papel}`, () => transporte.submeter('AtivarDidV2', ...argumentosDeAtivacao(admin, titular, relogio)), JA_FEITO_NA_ATIVACAO);
    const credencial = emitirCredencialDePermissao({ admin, titular }, relogio);
    await executarPasso(`VC de permissão ${titular.papel}`, () => transporte.submeter('EmitirCredencialPermissaoV2', JSON.stringify(credencial)));
    titular.credencialId = credencial.id;
  }
  const ativoDeLeitura = crypto.randomUUID();
  const coleta = assinarOperacao(coletor, 'COLETA_REGISTRAR', {
    assetRef: ativoDeLeitura, hashVestigio: crypto.randomBytes(32).toString('hex'), credencialId: coletor.credencialId,
  }, relogio);
  await executarPasso('coleta do ativo de leitura', () => transporte.submeter('RegistrarOperacaoAssinadaV1', JSON.stringify(coleta)));
  await executarPasso('leitura do ativo semeado', () => transporte.avaliar('LerAtivo', ativoDeLeitura));
  return { ativoDeLeitura };
}

module.exports = { prepararLedger };
