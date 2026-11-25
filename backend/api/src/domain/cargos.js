// Autoria: Lucas Barros Mota (2026)
// Cargo do usuário de perfil EXTERNO. Regra da camada de aplicação (o chaincode só conhece o perfil da VC):
// somente o JUIZ aprova ou recusa destinação; os demais cargos consultam, verificam e geram relatório.
'use strict';

const CARGOS = Object.freeze({ JUIZ: 'JUIZ', MINISTERIO_PUBLICO: 'MINISTERIO_PUBLICO', ADVOGADO: 'ADVOGADO' });
const CODIGOS_DE_CARGO = Object.freeze(Object.values(CARGOS));
const PERFIL_COM_CARGO = 'EXTERNO';

/** `cargo` é obrigatório para o perfil EXTERNO e proibido para os demais. Devolve o cargo a gravar (ou null). */
function cargoParaPerfil(perfilCodigo, cargo) {
  const informado = cargo !== undefined && cargo !== null && cargo !== '';
  if (perfilCodigo !== PERFIL_COM_CARGO) return informado ? { erro: 'O cargo só existe para o perfil Externo.' } : { cargo: null };
  if (!CODIGOS_DE_CARGO.includes(cargo)) return { erro: 'Informe o cargo do usuário externo (juiz, ministério público ou advogado).' };
  return { cargo };
}

const podeAutorizarDestinacaoPeloCargo = (ator) => ator?.cargo === CARGOS.JUIZ;

module.exports = { CARGOS, CODIGOS_DE_CARGO, cargoParaPerfil, podeAutorizarDestinacaoPeloCargo };
