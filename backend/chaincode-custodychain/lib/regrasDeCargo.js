// Autoria: Lucas Barros Mota (2026)
// Cargo do titular da VC de permissão, PURO (sem ledger). O cargo é a claim `cargo` de credentialSubject, assinada
// pelo admin na emissão; o chaincode o impõe nas operações que dependem dele e NEGA quando ele falta (fail-closed).
// Cópia de backend/contracts/regras-de-cargo.json (o chaincode é empacotado sozinho; um teste compara as duas).
// O que continua só na API: tipo do procedimento (inquérito x PIC), vínculo ao procedimento e a instituição da defesa.
'use strict';

const { CODIGOS, erroCC } = require('./erros');

const CARGOS = Object.freeze({
  JUIZ: 'JUIZ', MINISTERIO_PUBLICO: 'MINISTERIO_PUBLICO', ADVOGADO: 'ADVOGADO', DELEGADO: 'DELEGADO',
});

const PADRAO_CARGO = /^[A-Z_]{3,30}$/;

// Perfil da VC -> cargos válidos e se o cargo é obrigatório (EXTERNO: sempre; COLETOR: só o Delegado tem cargo).
const CARGOS_POR_PERFIL = Object.freeze({
  EXTERNO: Object.freeze({ obrigatorio: true, validos: Object.freeze([CARGOS.JUIZ, CARGOS.MINISTERIO_PUBLICO, CARGOS.ADVOGADO]) }),
  COLETOR: Object.freeze({ obrigatorio: false, validos: Object.freeze([CARGOS.DELEGADO]) }),
});

// Operação -> perfil -> cargos aceitos. Perfil ausente da tabela da operação não depende de cargo (COLETOR cadastra com
// ou sem cargo; CUSTODIA e PERITO não têm cargo). Perfil presente exige cargo da lista: cargo ausente nega.
const CARGOS_POR_OPERACAO = Object.freeze({
  COLETA_REGISTRAR: Object.freeze({ EXTERNO: Object.freeze([CARGOS.MINISTERIO_PUBLICO]) }),
  REMESSA_CRIAR: Object.freeze({ EXTERNO: Object.freeze([CARGOS.MINISTERIO_PUBLICO]) }),
  DESTINACAO_DETERMINAR: Object.freeze({ EXTERNO: Object.freeze([CARGOS.JUIZ]), COLETOR: Object.freeze([CARGOS.DELEGADO]) }),
  DESTINACAO_REVOGAR: Object.freeze({ EXTERNO: Object.freeze([CARGOS.JUIZ]), COLETOR: Object.freeze([CARGOS.DELEGADO]) }),
});

/** Res. 478: no inquérito o Delegado só determina a devolução ao interessado (o tipo do procedimento é regra da API). */
const TIPOS_QUE_O_DELEGADO_DETERMINA = Object.freeze(['DEVOLUCAO_INTERESSADO']);

/** Tipos de guarda (a execução mantém o vestígio Armazenado em vez de levá-lo a Descartado): só o Juiz determina. */
const TIPOS_DE_GUARDA = Object.freeze(['DEPOSITO', 'GUARDA_CONTRAPROVA']);

// Delegado e Ministério Público só enviam à Central de Custódia (Delegado > Transporte > Custódia, 27/11). O Agente coletor
// (COLETOR sem cargo) não consta aqui e mantém o comportamento anterior.
const PERFIS_DE_DESTINO_POR_CARGO_REMETENTE = Object.freeze({
  [CARGOS.DELEGADO]: Object.freeze(['CUSTODIA']),
  [CARGOS.MINISTERIO_PUBLICO]: Object.freeze(['CUSTODIA']),
});

const negado = (mensagem) => erroCC(CODIGOS.CARGO_SEM_PERMISSAO, mensagem);

/** Cargo coerente com o perfil, ou null. A claim é a fonte; o registro CRED guarda uma cópia (`cargo`). */
function cargoDaCredencial(registro) {
  const cargo = registro?.cargo ?? registro?.verifiableCredential?.credentialSubject?.cargo ?? null;
  return cargo !== null && CARGOS_POR_PERFIL[registro.perfil]?.validos.includes(cargo) ? cargo : null;
}

/** Emissão: o cargo é opcional no formato, mas precisa ser coerente com o perfil (CC_ESCOPO_INVALIDO). Roda sempre. */
function validarCargoParaPerfil(perfil, cargo) {
  const regra = CARGOS_POR_PERFIL[perfil];
  const informado = cargo !== undefined;
  const coerente = regra
    ? (informado ? regra.validos.includes(cargo) : !regra.obrigatorio)
    : !informado;
  if (!coerente) throw erroCC(CODIGOS.ESCOPO_INVALIDO, 'O cargo da VC de permissão não é coerente com o perfil.');
}

/** Cargo bem formado na VC (formato; a coerência com o perfil é `validarCargoParaPerfil`). */
const cargoBemFormado = (cargo) => cargo === undefined || (typeof cargo === 'string' && PADRAO_CARGO.test(cargo));

function exigirCargoDaOperacao(operacao, perfil, cargo) {
  const aceitos = CARGOS_POR_OPERACAO[operacao]?.[perfil];
  if (aceitos && !aceitos.includes(cargo)) {
    throw negado(`O cargo do signatário não pode executar ${operacao}.`);
  }
}

function exigirTipoDeDestinacaoDoCargo(cargo, tipo) {
  if (cargo === CARGOS.DELEGADO && !TIPOS_QUE_O_DELEGADO_DETERMINA.includes(tipo)) {
    throw negado('O delegado só determina a devolução ao interessado.');
  }
}

function exigirRevogacaoDoCargo(cargo, determinanteDid, signerDid) {
  if (cargo === CARGOS.DELEGADO && determinanteDid !== signerDid) {
    throw negado('O delegado só revoga a determinação que ele mesmo fez.');
  }
}

/** Delegado e MP só enviam à Central; `perfilDoDestino` vem da VC do destinatário, já conferida como dele. */
function exigirDestinoDoCargo(cargoRemetente, perfilDoDestino) {
  const permitidos = PERFIS_DE_DESTINO_POR_CARGO_REMETENTE[cargoRemetente];
  if (permitidos && !permitidos.includes(perfilDoDestino)) {
    throw negado('O delegado e o Ministério Público só enviam à Central de Custódia.');
  }
}

module.exports = {
  CARGOS, CARGOS_POR_PERFIL, CARGOS_POR_OPERACAO, TIPOS_QUE_O_DELEGADO_DETERMINA, TIPOS_DE_GUARDA, PERFIS_DE_DESTINO_POR_CARGO_REMETENTE,
  cargoDaCredencial, validarCargoParaPerfil, cargoBemFormado, exigirCargoDaOperacao, exigirTipoDeDestinacaoDoCargo,
  exigirRevogacaoDoCargo, exigirDestinoDoCargo,
};
