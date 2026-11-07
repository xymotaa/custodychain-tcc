// Autoria: Lucas Barros Mota (2026)
// Pré-condições compartilhadas pelos casos de uso que operam sobre um vestígio.
'use strict';

const { naoEncontrado, ErroAplicacao } = require('../domain/erros');

const PADRAO_ID = /^[1-9][0-9]{0,17}$/;

async function exigirVestigio(unidade, id) {
  const vestigio = PADRAO_ID.test(String(id)) ? await unidade.vestigios.buscarPorId(id) : null;
  if (!vestigio) throw naoEncontrado('VESTIGIO_NAO_ENCONTRADO', 'Vestígio não encontrado.');
  return vestigio;
}

/** Identificador (urn:uuid) da VC de permissão vigente do usuário; sem ela o ledger recusaria a operação (RN17). */
async function exigirCredencialVigente({ unidade, ator, agora }) {
  const credencial = await unidade.intervenientes.buscarCredencialDePermissaoVigente(ator.id);
  if (!credencial || credencial.validaAte.getTime() <= agora().getTime()) {
    throw new ErroAplicacao(403, 'SEM_CREDENCIAL_VIGENTE', 'Você não possui credencial de permissão vigente. Procure o administrador.');
  }
  return credencial.identificador;
}

module.exports = { PADRAO_ID, exigirVestigio, exigirCredencialVigente };
