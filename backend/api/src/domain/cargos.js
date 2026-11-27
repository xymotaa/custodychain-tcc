// Autoria: Lucas Barros Mota (2026)
// Cargo do usuário. A API o valida e o grava; o admin o assina na claim `cargo` da VC de permissão (comandosDid.js) e o chaincode
// o impõe nas operações que dependem dele (backend/contracts/regras-de-cargo.json). A instituição da defesa e o vínculo ficam só na API:
//   EXTERNO (cargo obrigatório): JUIZ (magistrado), MINISTERIO_PUBLICO ou ADVOGADO (defesa; `instituicao` OAB ou DPE opcional);
//   COLETOR (cargo opcional): DELEGADO. O COLETOR sem cargo é o Agente coletor.
// Os demais perfis não têm cargo.
'use strict';

const CARGOS = Object.freeze({
  JUIZ: 'JUIZ', MINISTERIO_PUBLICO: 'MINISTERIO_PUBLICO', ADVOGADO: 'ADVOGADO', DELEGADO: 'DELEGADO',
});
const INSTITUICOES = Object.freeze({ OAB: 'OAB', DPE: 'DPE' });
const CODIGOS_DE_INSTITUICAO = Object.freeze(Object.values(INSTITUICOES));

/** Rótulos exibidos (espelhados em frontend/src/lib/policy.js; um teste compara). */
const ROTULO_DO_CARGO = Object.freeze({
  [CARGOS.JUIZ]: 'Magistrado (juiz)',
  [CARGOS.MINISTERIO_PUBLICO]: 'Ministério Público',
  [CARGOS.ADVOGADO]: 'Defesa',
  [CARGOS.DELEGADO]: 'Delegado',
});

const REGRA_POR_PERFIL = Object.freeze({
  EXTERNO: { obrigatorio: true, validos: [CARGOS.JUIZ, CARGOS.MINISTERIO_PUBLICO, CARGOS.ADVOGADO] },
  COLETOR: { obrigatorio: false, validos: [CARGOS.DELEGADO] },
});
const CODIGOS_DE_CARGO = Object.freeze(Object.values(CARGOS));

const estaPreenchido = (valor) => valor !== undefined && valor !== null && valor !== '';

/** Devolve `{ cargo, instituicao }` a gravar (nulos quando não se aplicam) ou `{ erro }` com a mensagem ao usuário. */
function cargoParaPerfil(perfilCodigo, cargo, instituicao) {
  const regra = REGRA_POR_PERFIL[perfilCodigo];
  if (!regra) {
    return estaPreenchido(cargo) || estaPreenchido(instituicao)
      ? { erro: 'Este perfil não tem cargo.' } : { cargo: null, instituicao: null };
  }
  if (!estaPreenchido(cargo)) {
    return regra.obrigatorio ? { erro: 'Informe o cargo do usuário externo (magistrado, ministério público ou defesa).' } : { cargo: null, instituicao: null };
  }
  if (!regra.validos.includes(cargo)) {
    return { erro: perfilCodigo === 'COLETOR' ? 'O único cargo do agente coletor é delegado.' : 'Cargo inválido para o perfil externo.' };
  }
  if (estaPreenchido(instituicao) && cargo !== CARGOS.ADVOGADO) return { erro: 'A instituição só se aplica à defesa.' };
  if (estaPreenchido(instituicao) && !CODIGOS_DE_INSTITUICAO.includes(instituicao)) return { erro: 'Instituição inválida (OAB ou DPE).' };
  return { cargo, instituicao: estaPreenchido(instituicao) ? instituicao : null };
}

module.exports = { CARGOS, CODIGOS_DE_CARGO, INSTITUICOES, CODIGOS_DE_INSTITUICAO, ROTULO_DO_CARGO, cargoParaPerfil };
