// Autoria: Lucas Barros Mota (2026)
// Procedimentos (processo judicial, inquérito, PIC, notícia de fato).
//   - pesquisar: busca paginada por número ou nome da operação e por tipo. Só os ATIVOS, ordenados por número. Quem é sujeito a vínculo
//     só recebe os procedimentos vinculados a ele (RN22) e cada leitura entra na trilha (RN-T10).
//   - garantir (R-08): o cadastro do vestígio informa o NÚMERO do procedimento; se ele já existe, é reaproveitado; se não, é criado. Quem
//     é sujeito a vínculo e cria ganha, na mesma transação, o vínculo de criação (termo gerado pela API); sobre um procedimento que já
//     existe ele nunca ganha vínculo automático: sem vínculo, 403 sem revelar tipo, nome nem id. Só no MySQL: nada vai ao ledger (RN15),
//     e o hashVestigio continua usando o id do procedimento.
'use strict';

const crypto = require('node:crypto');
const { canonicalizar } = require('../../../shared/c14n.cjs');
const { PROCESSOS, ENTIDADES_DE_AUDITORIA } = require('../domain/consultas');
const { requisicaoInvalida, conflito, ErroAplicacao } = require('../domain/erros');
const { exigirPermissao } = require('../domain/permissoes');
const { sujeitoAVinculo } = require('../domain/escopoDeAcesso');
const {
  interpretarNumeroDoProcedimento, normalizarNomeDaOperacao, termoDeRegistroDoProcedimento, nomeDoArquivoDoTermo, TAMANHO_DO_NUMERO,
  LIMITE_DO_NOME_DA_OPERACAO,
} = require('../domain/procedimento');
const { lerPaginacao, lerTexto, lerEscolha } = require('./parametrosDeConsulta');
const { registrarConsultaExterna, escopoDeLeitura } = require('./precondicoes');

const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';
const SITUACAO_ATIVA = 'ATIVO';
const ENTIDADE_PROCESSO = 'processo';
const TIPO_DO_DOCUMENTO_DO_TERMO = 'OUTRO';

const ROTULO_DO_TIPO = Object.freeze({ INQUERITO: 'inquérito', PROCESSO: 'processo', PIC: 'PIC', NOTICIA_DE_FATO: 'notícia de fato' });

const semVinculo = () => new ErroAplicacao(
  403, 'PROCEDIMENTO_SEM_VINCULO', 'Este número já está registrado e você não tem vínculo com ele. Peça o vínculo ao administrador.',
);

const paraProcessoDaApi = ({ id, numero, tipo, nomeOperacao }) => ({ id, numero, tipo, nomeOperacao: nomeOperacao ?? null });

/** Tipo e nome da operação válidos e o número interpretado (o formato só é exigido para criar; a busca vem antes). */
function pedidoValido(entrada) {
  const { numero, tipo, nomeOperacao } = entrada ?? {};
  if (!PROCESSOS.tipos.includes(tipo)) throw requisicaoInvalida('Selecione o tipo do procedimento.');
  const nome = normalizarNomeDaOperacao(nomeOperacao);
  if (nome === undefined || (nome && nome.length > LIMITE_DO_NOME_DA_OPERACAO)) {
    throw requisicaoInvalida(`O nome da operação deve ter até ${LIMITE_DO_NOME_DA_OPERACAO} caracteres.`);
  }
  const interpretacao = interpretarNumeroDoProcedimento(numero);
  if (interpretacao.chavesDeBusca.length === 0) throw requisicaoInvalida('Informe o número do procedimento.');
  return { ...interpretacao, tipo, nomeOperacao: nome };
}

const formatoInvalido = () => requisicaoInvalida(
  `Número do procedimento inválido: use letras, dígitos, espaço, ponto, barra ou hífen (de ${TAMANHO_DO_NUMERO.minimo} a ${TAMANHO_DO_NUMERO.maximo} caracteres, com ao menos um dígito).`,
);

function criarCasosDeProcessos({ unidade, armazem, agora = () => new Date() }) {
  async function pesquisar({ ator, consulta = {}, origem = {} }) {
    const { pagina, limite, deslocamento } = lerPaginacao(consulta);
    const filtro = { texto: lerTexto(consulta.texto, 'texto'), tipo: lerEscolha(consulta.tipo, PROCESSOS.tipos, 'tipo'), escopo: escopoDeLeitura(ator, agora) };
    await registrarConsultaExterna(unidade, ator, { entidade: ENTIDADES_DE_AUDITORIA.processos, permitida: true, origem });
    const [processos, total] = await Promise.all([
      unidade.vestigios.pesquisarProcessos({ ...filtro, limite, deslocamento }),
      unidade.vestigios.contarProcessos(filtro),
    ]);
    return { processos, total, pagina, limite };
  }

  /**
   * O procedimento que já existe com o número. Sujeito a vínculo: sem vínculo vigente é 403 (mesmo que o tipo ou a situação difiram,
   * para não revelar nada) e a tentativa entra na trilha; com vínculo, a leitura entra na trilha. Depois, para todos: não ATIVO é 409 e
   * tipo diferente é 409 citando o registrado.
   */
  async function reaproveitar({ ator, existente, pedido, origem }) {
    if (sujeitoAVinculo(ator)) {
      const vinculado = await unidade.vinculos.possuiVinculoVigente({ intervenienteId: ator.id, processoId: existente.id, agora: agora() });
      await registrarConsultaExterna(unidade, ator, { entidade: ENTIDADE_PROCESSO, registroId: existente.id, permitida: vinculado, origem });
      if (!vinculado) throw semVinculo();
    }
    if (existente.situacao !== SITUACAO_ATIVA) {
      throw conflito('PROCEDIMENTO_INATIVO', `O procedimento ${existente.numero} não está ativo e não recebe novos vestígios.`);
    }
    if (existente.tipo !== pedido.tipo) {
      throw conflito('PROCEDIMENTO_TIPO_DIVERGENTE', `O número ${existente.numero} já está registrado como ${ROTULO_DO_TIPO[existente.tipo] ?? existente.tipo}.`);
    }
    return { processo: paraProcessoDaApi(existente), criado: false, avisos: pedido.avisos };
  }

  /** D2: o termo (JSON canônico) vai ao armazém por sha256 e o vínculo do próprio titular o referencia, na transação da criação. */
  async function concederVinculoDeCriacao(tx, { ator, processoId, pedido, instante, origem }) {
    const termo = Buffer.from(canonicalizar(termoDeRegistroDoProcedimento({
      processoId, numero: pedido.numero, tipo: pedido.tipo, intervenienteId: ator.id, registradoEm: instante.toISOString(),
    })), 'utf8');
    const sha256 = crypto.createHash('sha256').update(termo).digest('hex');
    await armazem.gravar(sha256, termo); // endereçado pelo conteúdo: se a transação desfizer, o arquivo órfão não é referenciado por nada
    const vinculoId = await tx.vinculos.inserir({
      intervenienteId: ator.id, processoId, validaAte: null, concedidoPorId: ator.id, concedidoEm: instante,
      documento: { tipo: TIPO_DO_DOCUMENTO_DO_TERMO, numero: null, nome: nomeDoArquivoDoTermo(processoId), sha256, tamanho: termo.length },
    });
    await tx.auditoria.registrar({ ...origem, intervenienteId: ator.id, acao: 'VINCULO_CONCEDIDO', entidade: 'vinculo_processo', registroId: vinculoId });
  }

  /** Procedimento, trilha e (para quem é sujeito a vínculo) o vínculo de criação: tudo ou nada. Lança ER_DUP_ENTRY se perder a corrida. */
  async function criar({ ator, pedido, origem }) {
    const instante = agora();
    const id = await unidade.executar(async (tx) => {
      const processoId = await tx.vestigios.inserirProcesso({ numero: pedido.numero, tipo: pedido.tipo, nomeOperacao: pedido.nomeOperacao });
      await tx.auditoria.registrar({ ...origem, intervenienteId: ator.id, acao: 'PROCEDIMENTO_CRIADO', entidade: ENTIDADE_PROCESSO, registroId: processoId });
      if (sujeitoAVinculo(ator)) await concederVinculoDeCriacao(tx, { ator, processoId, pedido, instante, origem });
      return processoId;
    });
    return { processo: { id, numero: pedido.numero, tipo: pedido.tipo, nomeOperacao: pedido.nomeOperacao }, criado: true, avisos: pedido.avisos };
  }

  /** R-08: cria ou reaproveita o procedimento pelo número. -> { processo: { id, numero, tipo, nomeOperacao }, criado, avisos } */
  async function garantir({ ator, entrada, origem = {} }) {
    exigirPermissao(ator, 'cadastrar');
    const pedido = pedidoValido(entrada);
    const existente = await unidade.vestigios.buscarProcessoPorNumeros(pedido.chavesDeBusca);
    if (existente) return reaproveitar({ ator, existente, pedido, origem });
    if (!pedido.formatoValido) throw formatoInvalido();
    try {
      return await criar({ ator, pedido, origem });
    } catch (erro) {
      if (erro?.code !== ERRNO_DUPLICADO || !/uq_processo_numero/.test(erro.message)) throw erro;
      // Outro cadastro criou o mesmo número entre a busca e o INSERT: vale o que ganhou a corrida.
      const vencedor = await unidade.vestigios.buscarProcessoPorNumeros(pedido.chavesDeBusca);
      if (!vencedor) throw erro;
      return reaproveitar({ ator, existente: vencedor, pedido, origem });
    }
  }

  return { pesquisar, garantir };
}

module.exports = { criarCasosDeProcessos };
