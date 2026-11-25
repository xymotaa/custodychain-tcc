// Autoria: Lucas Barros Mota (2026)
// Pré-condições compartilhadas pelos casos de uso que operam sobre um vestígio.
'use strict';

const { naoEncontrado, requisicaoInvalida, ErroAplicacao } = require('../domain/erros');
const { sujeitoAVinculo } = require('../domain/escopoDeAcesso');

const PADRAO_ID = /^[1-9][0-9]{0,17}$/;

async function exigirVestigio(unidade, id) {
  const vestigio = PADRAO_ID.test(String(id)) ? await unidade.vestigios.buscarPorId(id) : null;
  if (!vestigio) throw naoEncontradoDoVestigio();
  return vestigio;
}

const naoEncontradoDoVestigio = () => naoEncontrado('VESTIGIO_NAO_ENCONTRADO', 'Vestígio não encontrado.');

/** `escopo` para os repositórios: só quem é sujeito a vínculo tem; os demais perfis têm a visão global (`undefined`). */
const escopoDeLeitura = (ator, agora) => (sujeitoAVinculo(ator) ? { intervenienteId: ator.id, agora: agora() } : undefined);

/**
 * RN-T10: cada leitura de quem é sujeito a vínculo vai para a trilha encadeada (RN14), permitida ou negada. Se a
 * gravação falhar, a consulta falha (500): sem rastro não há acesso. `entidade` é 'vestigio' com o id, ou a lista
 * ('vestigios', 'processos', 'arquivo') com `registroId` nulo. Os demais perfis não geram este registro.
 */
async function registrarConsultaExterna(unidade, ator, { entidade, registroId = null, permitida, origem = {} }) {
  if (!sujeitoAVinculo(ator)) return;
  await unidade.auditoria.registrar({
    ...origem, intervenienteId: ator.id, acao: permitida ? 'CONSULTA_EXTERNA' : 'CONSULTA_EXTERNA_NEGADA', entidade,
    registroId: registroId !== null && PADRAO_ID.test(String(registroId)) ? registroId : null,
  });
}

/**
 * O vestígio, se o ator pode vê-lo; senão 404 igual ao do inexistente (não revela que existe) e, para quem tem vínculo, o registro da tentativa.
 * PONTO DE EXTENSÃO (RN-T06, sigilo e vista): TODA rota nova que expõe um vestígio deve usar esta função, em vez de
 * `exigirVestigio`; é aqui que regras futuras de visibilidade por vestígio se somam ao vínculo com o procedimento. */
async function exigirVestigioVisivel(unidade, ator, id, { agora = () => new Date(), origem = {}, registrarPermitida = true } = {}) {
  const vestigio = PADRAO_ID.test(String(id)) ? await unidade.vestigios.buscarPorId(id) : null;
  if (!sujeitoAVinculo(ator)) {
    if (!vestigio) throw naoEncontradoDoVestigio();
    return vestigio;
  }
  const visivel = Boolean(vestigio) && await unidade.vinculos.possuiVinculoVigente({
    intervenienteId: ator.id, processoId: vestigio.processoId, agora: agora(),
  });
  if (!visivel || registrarPermitida) await registrarConsultaExterna(unidade, ator, { entidade: 'vestigio', registroId: id, permitida: visivel, origem });
  if (!visivel) throw naoEncontradoDoVestigio();
  return vestigio;
}

/** O ator tem vínculo vigente com o procedimento? Quem não é sujeito a vínculo enxerga todos. */
async function atorEnxergaProcedimento(unidade, ator, processoId, agora) {
  return !sujeitoAVinculo(ator)
    || unidade.vinculos.possuiVinculoVigente({ intervenienteId: ator.id, processoId, agora: agora() });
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

module.exports = {
  PADRAO_ID, PADRAO_SHA256, exigirDescricaoDeAnexo, exigirAnexoEnviado, exigirVestigio, exigirCredencialVigente,
  exigirVestigioVisivel, registrarConsultaExterna, escopoDeLeitura, atorEnxergaProcedimento,
};
