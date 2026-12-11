// Autoria: Lucas Barros Mota (2026)
// Vínculo do usuário ao procedimento (F3). SOMENTE o administrador concede e revoga. Quem é sujeito a vínculo (EXTERNO, ou
// COLETOR com cargo DELEGADO) só enxerga os procedimentos em que tem vínculo VIGENTE; cada vínculo exige o documento que o
// justifica (portaria, ofício, procuração, decisão: só o sha256 do arquivo já enviado) e pode ter validade.
// Nada é apagado (RN03): revogar marca o vínculo e o histórico fica. Concessão e revogação entram na trilha encadeada (RN14)
// NA MESMA transação que muda o vínculo. Conceder sobre um vínculo VENCIDO revoga o vencido e cria o novo, também numa transação.
'use strict';

const { requisicaoInvalida, conflito, naoEncontrado, ErroAplicacao } = require('../domain/erros');
const { exigirPermissao } = require('../domain/permissoes');
const { sujeitoAVinculo } = require('../domain/escopoDeAcesso');
const { exigirDescricaoDeAnexo, exigirAnexoEnviado, PADRAO_ID } = require('./precondicoes');
const { nomeSeguroDeArquivo } = require('../domain/nomeDeArquivo');

const TIPOS_DE_DOCUMENTO = Object.freeze(['PORTARIA', 'OFICIO', 'PROCURACAO', 'DECISAO', 'OUTRO']);
const LIMITE_NUMERO_DO_DOCUMENTO = 60;
const PADRAO_INSTANTE_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';

const estaVencido = (vinculo, agora) => vinculo.validaAte !== null && vinculo.validaAte.getTime() <= agora.getTime();

const paraVinculoDaApi = (vinculo, agora) => ({
  id: vinculo.id,
  processoId: vinculo.processoId,
  procedimentoNumero: vinculo.procedimentoNumero,
  procedimentoNome: vinculo.procedimentoNome,
  procedimentoTipo: vinculo.procedimentoTipo,
  documento: vinculo.documento,
  validaAte: vinculo.validaAte?.toISOString() ?? null,
  situacao: estaVencido(vinculo, agora) ? 'VENCIDO' : 'VIGENTE',
  concedidoEm: vinculo.concedidoEm.toISOString(),
  concedidoPorNome: vinculo.concedidoPorNome,
  // R-08: vínculo de criação, que o próprio titular ganhou ao registrar o procedimento (não há coluna própria: quem concedeu é ele mesmo).
  criadoPeloTitular: vinculo.concedidoPorId === vinculo.intervenienteId,
});

/** `validaAte` opcional: ISO 8601 em UTC (sufixo Z), data real e FUTURA. Devolve a Date ou null. */
function validadeValida(valor, agora) {
  if (valor === undefined || valor === null || valor === '') return null;
  const instante = typeof valor === 'string' && PADRAO_INSTANTE_UTC.test(valor) ? new Date(valor) : null;
  if (!instante || Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== valor.slice(0, 10)) {
    throw requisicaoInvalida('A validade do vínculo deve ser uma data e hora em UTC (ISO 8601).');
  }
  if (instante.getTime() <= agora.getTime()) throw requisicaoInvalida('A validade do vínculo deve estar no futuro.');
  return instante;
}

function documentoValido(documento) {
  exigirDescricaoDeAnexo(documento);
  if (!TIPOS_DE_DOCUMENTO.includes(documento.tipo)) throw requisicaoInvalida('Informe o tipo do documento do vínculo.');
  const { numero } = documento;
  if (numero !== undefined && numero !== null
    && (typeof numero !== 'string' || numero.trim().length > LIMITE_NUMERO_DO_DOCUMENTO)) {
    throw requisicaoInvalida(`O número do documento deve ter até ${LIMITE_NUMERO_DO_DOCUMENTO} caracteres.`);
  }
  return {
    tipo: documento.tipo, numero: numero?.trim() || null, nome: nomeSeguroDeArquivo(documento.nome),
    tamanho: documento.tamanho, sha256: documento.sha256,
  };
}

function criarCasosDeVinculos({ unidade, armazem, agora = () => new Date() }) {
  async function exigirUsuarioSujeitoAVinculo(usuarioId) {
    const usuario = PADRAO_ID.test(String(usuarioId)) ? await unidade.intervenientes.buscarPorId(usuarioId) : null;
    if (!usuario) throw naoEncontrado('USUARIO_NAO_ENCONTRADO', 'Usuário não encontrado.');
    if (!sujeitoAVinculo(usuario)) {
      throw new ErroAplicacao(422, 'VINCULO_NAO_APLICAVEL', 'Só o usuário externo ou o delegado tem vínculo com procedimento.');
    }
    return usuario;
  }

  /** Vínculos não revogados do usuário (vigentes e vencidos); os revogados não aparecem. */
  async function listar({ ator, usuarioId }) {
    exigirPermissao(ator, 'gerirVinculos');
    const usuario = await exigirUsuarioSujeitoAVinculo(usuarioId);
    const instante = agora();
    return (await unidade.vinculos.listarNaoRevogadosDoUsuario(usuario.id)).map((vinculo) => paraVinculoDaApi(vinculo, instante));
  }

  async function conceder({ ator, usuarioId, entrada, origem = {} }) {
    exigirPermissao(ator, 'gerirVinculos');
    const usuario = await exigirUsuarioSujeitoAVinculo(usuarioId);
    const { processoId, documento, validaAte } = entrada ?? {};
    if (typeof processoId !== 'string' || !PADRAO_ID.test(processoId) || !await unidade.vestigios.buscarProcessoPorId(processoId)) {
      throw requisicaoInvalida('Selecione um processo válido.');
    }
    if (documento === null || typeof documento !== 'object') throw requisicaoInvalida('Informe o documento do vínculo.');
    const documentoNormalizado = documentoValido(documento);
    const validade = validadeValida(validaAte, agora());
    await exigirAnexoEnviado(armazem, documentoNormalizado);

    const id = await unidade.executar(async (tx) => {
      await tx.intervenientes.travarPorId(usuario.id); // serializa concessões concorrentes ao mesmo usuário
      const instante = agora();
      const atual = await tx.vinculos.buscarNaoRevogado({ intervenienteId: usuario.id, processoId });
      if (atual && !estaVencido(atual, instante)) {
        throw conflito('VINCULO_JA_VIGENTE', 'Este usuário já tem vínculo vigente com o procedimento. Revogue-o antes de conceder outro.');
      }
      if (atual) {
        await tx.vinculos.revogar({ id: atual.id, revogadoPorId: ator.id, em: instante });
        await tx.auditoria.registrar({
          ...origem, intervenienteId: ator.id, acao: 'VINCULO_REVOGADO', entidade: 'vinculo_processo', registroId: atual.id,
        });
      }
      let novoId;
      try {
        novoId = await tx.vinculos.inserir({
          intervenienteId: usuario.id, processoId, documento: documentoNormalizado, validaAte: validade, concedidoPorId: ator.id, concedidoEm: instante,
        });
      } catch (erro) {
        if (erro?.code === ERRNO_DUPLICADO) throw conflito('VINCULO_JA_VIGENTE', 'Este usuário já tem vínculo vigente com o procedimento.');
        throw erro;
      }
      await tx.auditoria.registrar({
        ...origem, intervenienteId: ator.id, acao: 'VINCULO_CONCEDIDO', entidade: 'vinculo_processo', registroId: novoId,
      });
      return novoId;
    });
    return paraVinculoDaApi(await unidade.vinculos.buscarPorId(id), agora());
  }

  async function revogar({ ator, usuarioId, vinculoId, origem = {} }) {
    exigirPermissao(ator, 'gerirVinculos');
    const usuario = await exigirUsuarioSujeitoAVinculo(usuarioId);
    const vinculo = PADRAO_ID.test(String(vinculoId)) ? await unidade.vinculos.buscarPorId(vinculoId) : null;
    if (!vinculo || vinculo.intervenienteId !== usuario.id) throw naoEncontrado('VINCULO_NAO_ENCONTRADO', 'Vínculo não encontrado.');
    const jaRevogado = () => conflito('VINCULO_JA_REVOGADO', 'Este vínculo já foi revogado.');
    if (vinculo.revogado) throw jaRevogado();
    const instante = agora();
    await unidade.executar(async (tx) => {
      if (!await tx.vinculos.revogar({ id: vinculo.id, revogadoPorId: ator.id, em: instante })) throw jaRevogado();
      await tx.auditoria.registrar({
        ...origem, intervenienteId: ator.id, acao: 'VINCULO_REVOGADO', entidade: 'vinculo_processo', registroId: vinculo.id,
      });
    });
    return { id: vinculo.id, revogadoEm: instante.toISOString() };
  }

  return { listar, conceder, revogar };
}

module.exports = { criarCasosDeVinculos, TIPOS_DE_DOCUMENTO, estaVencido };
