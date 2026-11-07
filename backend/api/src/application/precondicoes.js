// Autoria: Lucas Barros Mota (2026)
// Pré-condições compartilhadas pelos casos de uso que operam sobre um vestígio.
'use strict';

const { naoEncontrado, requisicaoInvalida, ErroAplicacao } = require('../domain/erros');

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

const PADRAO_SHA256 = /^[0-9a-f]{64}$/;
const LIMITE_NOME_DE_ARQUIVO = 255;

/** `{ nome, tamanho, sha256 }` bem formado, ou 400. */
function exigirDescricaoDeAnexo(anexo) {
  const valido = anexo !== null && typeof anexo === 'object' && PADRAO_SHA256.test(anexo.sha256 ?? '')
    && Number.isSafeInteger(anexo.tamanho) && anexo.tamanho > 0
    && typeof anexo.nome === 'string' && anexo.nome.trim().length > 0 && anexo.nome.length <= LIMITE_NOME_DE_ARQUIVO;
  if (!valido) throw requisicaoInvalida('Anexo inválido: informe nome, tamanho e sha256.');
}

/** O arquivo já foi enviado (PUT /api/anexos/:sha256) e tem o tamanho informado; o hash foi recalculado no envio. */
async function exigirAnexoEnviado(armazem, anexo) {
  const tamanho = await armazem.tamanho(anexo.sha256);
  if (tamanho === null) throw new ErroAplicacao(422, 'ANEXO_NAO_ENVIADO', 'Envie o arquivo do anexo antes de continuar.');
  if (tamanho !== anexo.tamanho) throw new ErroAplicacao(422, 'ANEXO_DIVERGENTE', 'O tamanho informado não confere com o arquivo enviado.');
}

module.exports = { PADRAO_ID, PADRAO_SHA256, exigirDescricaoDeAnexo, exigirAnexoEnviado, exigirVestigio, exigirCredencialVigente };
