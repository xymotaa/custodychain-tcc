// Autoria: Lucas Barros Mota (2026)
// Cadastro e consulta de vestígios (T-03, T-02, T-04/05/11). O cadastro é ASSÍNCRONO (D9):
//   1. valida a entrada e RECALCULA o hashVestigio (nunca confia no do navegador);
//   2. a wallet assina COLETA_REGISTRAR com a sessão do usuário (o payload só leva assetRef, hashVestigio,
//      hash do anexo e o id da VC de permissão: nenhum texto de caso chega ao ledger, RN15/RNF17);
//   3. TX1: vestígio "de intenção" (Reconhecido, ancoragem PENDENTE) + lacre + anexo + operação PENDENTE com os
//      bytes exatos do envelope + auditoria. A API responde 202;
//   4. a outbox publica e, na confirmação, a projeção (TX2) leva o vestígio a Coletado/ANCORADO.
'use strict';

const crypto = require('node:crypto');
const { requisicaoInvalida, conflito, naoEncontrado, ErroAplicacao } = require('../domain/erros');
const { exigirPermissao } = require('../domain/permissoes');
const { perfilParaFrontend } = require('../domain/perfis');
const { calcularHashDoVestigio } = require('../domain/hashVestigio');
const { ESTADOS_DO_VESTIGIO } = require('../domain/estadosDoVestigio');
const { formatarRotuloRE, formatarRotuloRC } = require('../domain/rotulos');
const { nomeSeguroDeArquivo } = require('../domain/nomeDeArquivo');
const { montarEnvelopeDeOperacao, lerOperacaoGravada } = require('../domain/envelopeAssinado');
const { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado } = require('../domain/tiposDeOperacao');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { comWallet } = require('./errosDeServico');

const LIMITE_DESCRICAO = 5000;
const LIMITE_LACRE = 40;
const TENTATIVAS_PARA_GERAR_RE = 10;
const PADRAO_ID = /^[1-9][0-9]{0,17}$/;
const PADRAO_SHA256 = /^[0-9a-f]{64}$/;
const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';
const TIPO_DO_ANEXO_DE_CADASTRO = 'OUTRO';

const LACRE_EM_USO = () => conflito('LACRE_EM_USO', 'Já existe vestígio com este número de lacre.');

/** Evento do ledger -> tipo de evento que a linha do tempo do frontend conhece. */
const TIPO_DE_EVENTO_NA_LINHA_DO_TEMPO = Object.freeze({
  [EVENTOS.VESTIGIO_COLETA_REGISTRAR]: { tipo: 'cadastro', de: ESTADOS_DO_VESTIGIO.RECONHECIDO, para: ESTADOS_DO_VESTIGIO.COLETADO },
});

const nomeDoEventoSemOrdinal = (evento) => evento.split('#')[0];

const paraVestigioDaApi = (vestigio) => ({
  id: vestigio.id,
  rotuloRE: vestigio.rotuloRE,
  rotuloRC: vestigio.rotuloRC,
  processoId: vestigio.processoId,
  tipo: vestigio.tipo,
  descricao: vestigio.descricao,
  lacre: vestigio.lacre,
  anexo: vestigio.anexo,
  estado: vestigio.estado,
  ancoragem: vestigio.ancoragem,
  responsavelId: vestigio.responsavelId,
  responsavelNome: vestigio.responsavelNome,
  transferencia: null,
  criadoPor: vestigio.criadorId,
  criadoEm: vestigio.criadoEm.toISOString(),
  simulado: false,
});

function validarEntrada(entrada) {
  const { processoId, tipo, descricao, lacre, anexo = null, hashVestigio } = entrada ?? {};
  const texto = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= limite;
  if (typeof processoId !== 'string' || !PADRAO_ID.test(processoId)) throw requisicaoInvalida('Selecione um processo válido.');
  if (!texto(tipo, 80)) throw requisicaoInvalida('Informe o tipo do vestígio.');
  if (!texto(descricao, LIMITE_DESCRICAO)) throw requisicaoInvalida(`Informe a descrição (até ${LIMITE_DESCRICAO} caracteres).`);
  if (!texto(lacre, LIMITE_LACRE)) throw requisicaoInvalida(`Informe o número do lacre (até ${LIMITE_LACRE} caracteres).`);
  if (typeof hashVestigio !== 'string' || !PADRAO_SHA256.test(hashVestigio)) throw requisicaoInvalida('Informe o hash do vestígio.');
  if (anexo !== null && !(typeof anexo === 'object' && PADRAO_SHA256.test(anexo.sha256 ?? '')
      && Number.isSafeInteger(anexo.tamanho) && anexo.tamanho > 0 && texto(anexo.nome, 255))) {
    throw requisicaoInvalida('Anexo inválido: informe nome, tamanho e sha256.');
  }
  return { processoId, tipo: tipo.trim(), descricao: descricao.trim(), lacre: lacre.trim(), anexo, hashVestigio };
}

function criarCasosDeUsoDeVestigios({
  unidade, carteira, armazem, acordarWorker = () => {}, aoPerderSessao = () => {},
  agora = () => new Date(), gerarUuid = () => crypto.randomUUID(), gerarNonce,
}) {
  const naWallet = (ator, chamada) => comWallet(chamada, { aoPerderSessao: () => aoPerderSessao(ator) });

  const listarProcessos = () => unidade.vestigios.listarProcessos();

  async function listarVestigios() {
    return (await unidade.vestigios.listar()).map(paraVestigioDaApi);
  }

  async function exigirVestigio(id) {
    const vestigio = PADRAO_ID.test(String(id)) ? await unidade.vestigios.buscarPorId(id) : null;
    if (!vestigio) throw naoEncontrado('VESTIGIO_NAO_ENCONTRADO', 'Vestígio não encontrado.');
    return vestigio;
  }

  async function obterVestigio({ id }) {
    return paraVestigioDaApi(await exigirVestigio(id));
  }

  /** Linha do tempo a partir do MySQL; cada item diz se o ledger já confirmou (RF15/RF53). */
  async function linhaDoTempo({ id }) {
    const vestigio = await exigirVestigio(id);
    const operacoes = (await unidade.ledger.listarDoVestigio(vestigio.id)).filter((operacao) => operacao.estado !== 'FALHA');
    const autores = new Map();
    const autorDe = async (intervenienteId) => {
      if (!autores.has(intervenienteId)) autores.set(intervenienteId, await unidade.intervenientes.buscarPorId(intervenienteId));
      return autores.get(intervenienteId);
    };
    const eventos = [];
    for (const [indice, operacao] of operacoes.entries()) {
      const evento = TIPO_DE_EVENTO_NA_LINHA_DO_TEMPO[nomeDoEventoSemOrdinal(operacao.evento)];
      const autor = await autorDe(operacao.solicitanteId);
      eventos.push({
        vestigioId: vestigio.id,
        seq: indice + 1,
        ...evento,
        autorId: operacao.solicitanteId,
        autorNome: autor?.nome ?? 'Desconhecido',
        autorPerfil: autor ? perfilParaFrontend(autor.perfilCodigo) : null,
        em: (operacao.ancoradoEm ?? operacao.criadoEm).toISOString(),
        detalhes: {},
        hash: lerOperacaoGravada(operacao.envelopeJson)?.hash ?? operacao.hashCanonico,
        confirmado: operacao.estado === 'PUBLICADO',
        simulado: false,
      });
    }
    return eventos;
  }

  async function exigirAnexoEnviado(anexo) {
    const tamanho = await armazem.tamanho(anexo.sha256);
    if (tamanho === null) throw new ErroAplicacao(422, 'ANEXO_NAO_ENVIADO', 'Envie o arquivo do anexo antes de cadastrar o vestígio.');
    if (tamanho !== anexo.tamanho) throw new ErroAplicacao(422, 'ANEXO_DIVERGENTE', 'O tamanho informado não confere com o arquivo enviado.');
  }

  async function exigirCredencialVigente(ator) {
    const credencial = await unidade.intervenientes.buscarCredencialDePermissaoVigente(ator.id);
    if (!credencial || credencial.validaAte.getTime() <= agora().getTime()) {
      throw new ErroAplicacao(403, 'SEM_CREDENCIAL_VIGENTE', 'Você não possui credencial de permissão vigente. Procure o administrador.');
    }
    return credencial.identificador;
  }

  /** TX1. Tenta de novo se outra requisição tomou o mesmo número de RE (o UNIQUE do banco decide). */
  async function gravarNaOutbox(dados) {
    for (let tentativa = 1; ; tentativa += 1) {
      try {
        return await unidade.executar((tx) => gravarIntencao(tx, dados));
      } catch (erro) {
        if (erro?.code === ERRNO_DUPLICADO && /uq_lacre_numero/.test(erro.message)) throw LACRE_EM_USO();
        const perdeuCorridaDoRE = erro?.code === ERRNO_DUPLICADO && /uq_vestigio_rotulo_evidencia/.test(erro.message);
        if (!perdeuCorridaDoRE || tentativa >= TENTATIVAS_PARA_GERAR_RE) throw erro;
      }
    }
  }

  async function gravarIntencao(tx, { ator, origem, dados, processo, tipo, assetRef, envelope, assinada }) {
    const ano = agora().getUTCFullYear();
    const rotuloRE = formatarRotuloRE(ano, await tx.vestigios.proximoNumeroDoRE(ano));
    const rotuloRC = await tx.vestigios.buscarRotuloDeConjunto(processo.id) ?? formatarRotuloRC(ano, processo.id);
    const vestigioId = await tx.vestigios.inserir({
      processoId: processo.id, tipoId: tipo.id, rotuloRE, rotuloRC, descricao: dados.descricao,
      hashVestigio: dados.hashVestigio, assetRef, criadorId: ator.id, estado: ESTADOS_DO_VESTIGIO.RECONHECIDO,
    });
    await tx.vestigios.inserirLacre({ vestigioId, numero: dados.lacre, aplicadoPorId: ator.id, aplicadoEm: agora() });
    if (dados.anexo) {
      await tx.vestigios.inserirAnexo({
        vestigioId, tipo: TIPO_DO_ANEXO_DE_CADASTRO, nomeArquivo: nomeSeguroDeArquivo(dados.anexo.nome),
        caminhoRelativo: dados.anexo.sha256, hashSha256: dados.anexo.sha256, tamanhoBytes: dados.anexo.tamanho, enviadoPorId: ator.id,
      });
    }
    const corpo = { operation: assinada };
    await tx.ledger.inserirPendente({
      operationId: envelope.operationId, tipoEnvelope: TIPOS_DE_OPERACAO.OPERACAO_ASSINADA, envelopeJson: JSON.stringify(corpo),
      hashCanonico: hashCanonico(corpo), comandoJson: JSON.stringify({ vestigioId, autorId: ator.id }),
      agregadoId: assetRef, solicitanteId: ator.id, entidadeOrigem: 'vestigio', registroOrigemId: vestigioId,
      evento: eventoNumerado(EVENTOS.VESTIGIO_COLETA_REGISTRAR, 1), expiraEm: new Date(envelope.expiresAt), vestigioId,
    });
    await tx.auditoria.registrar({
      ...origem, intervenienteId: ator.id, acao: 'VESTIGIO_CADASTRADO', entidade: 'vestigio', registroId: vestigioId,
    });
    return tx.vestigios.buscarPorId(vestigioId);
  }

  async function cadastrarVestigio({ ator, entrada, origem = {} }) {
    exigirPermissao(ator, 'cadastrar');
    const dados = validarEntrada(entrada);
    const hashRecalculado = calcularHashDoVestigio({ ...dados, anexoSha256: dados.anexo?.sha256 });
    if (hashRecalculado !== dados.hashVestigio) {
      throw new ErroAplicacao(422, 'HASH_DIVERGENTE', 'O hash informado não corresponde aos dados do vestígio.');
    }
    const processo = await unidade.vestigios.buscarProcessoPorId(dados.processoId);
    if (!processo) throw requisicaoInvalida('Selecione um processo válido.');
    const tipo = await unidade.vestigios.buscarTipoPorDescricao(dados.tipo);
    if (!tipo) throw requisicaoInvalida('Tipo de vestígio desconhecido.');
    if (dados.anexo) await exigirAnexoEnviado(dados.anexo);
    const credencialId = await exigirCredencialVigente(ator);

    const assetRef = gerarUuid();
    const envelope = montarEnvelopeDeOperacao({
      operation: 'COLETA_REGISTRAR',
      payload: {
        assetRef, hashVestigio: hashRecalculado, credencialId,
        ...(dados.anexo ? { anexoSha256: dados.anexo.sha256 } : {}),
      },
      signerDid: ator.did, keyId: ator.keyId, agora, gerarUuid, ...(gerarNonce ? { gerarNonce } : {}),
    });
    const assinada = await naWallet(ator, () => carteira.assinarOperacao(ator.handleDaWallet, envelope));

    const vestigio = await gravarNaOutbox({ ator, origem, dados, processo, tipo, assetRef, envelope, assinada });
    acordarWorker();
    return { operationId: envelope.operationId, vestigio: paraVestigioDaApi(vestigio) };
  }

  return { listarProcessos, listarVestigios, obterVestigio, linhaDoTempo, cadastrarVestigio };
}

module.exports = { criarCasosDeUsoDeVestigios };
