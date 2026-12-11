// Autoria: Lucas Barros Mota (2026)
// Cadastro e consulta de vestígios (T-03, T-02, T-04/05/11). O cadastro é ASSÍNCRONO (D9):
//   1. valida a entrada e RECALCULA o hashVestigio (nunca confia no do navegador);
//   2. a wallet assina COLETA_REGISTRAR com a sessão do usuário (o payload só leva assetRef, hashVestigio,
//      hash do anexo, hash dos atributos do tipo e o id da VC de permissão: nenhum texto de caso chega ao ledger, RN15/RNF17);
//   3. TX1: vestígio "de intenção" (Reconhecido, ancoragem PENDENTE) + lacre + anexo + operação PENDENTE com os
//      bytes exatos do envelope + auditoria (a auditoria guarda só ids, nunca o conteúdo dos atributos). A API responde 202;
//   4. a outbox publica e, na confirmação, a projeção (TX2) leva o vestígio a Coletado/ANCORADO.
'use strict';

const crypto = require('node:crypto');
const { requisicaoInvalida, conflito, naoEncontrado, ErroAplicacao } = require('../domain/erros');
const { sha256Hex } = require('../infra/armazemDeAnexos');
const { exigirPermissao } = require('../domain/permissoes');
const { perfilParaFrontend } = require('../domain/perfis');
const { calcularHashDoVestigio } = require('../domain/hashVestigio');
const { normalizarAtributos, hashDosAtributos } = require('../domain/atributos');
const { ESTADOS_DO_VESTIGIO } = require('../domain/estadosDoVestigio');
const { formatarRotuloRE, formatarRotuloRC } = require('../domain/rotulos');
const { nomeSeguroDeArquivo } = require('../domain/nomeDeArquivo');
const { montarEnvelopeDeOperacao, lerOperacaoGravada } = require('../domain/envelopeAssinado');
const { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado } = require('../domain/tiposDeOperacao');
const { descreverEvento } = require('../domain/linhaDoTempo');
const { VESTIGIOS, ENTIDADES_DE_AUDITORIA } = require('../domain/consultas');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { comWallet } = require('./errosDeServico');
const { consultarVestigios } = require('./consultaDeVestigios');
const {
  exigirVestigioVisivel, exigirCredencialVigente, exigirAnexoEnviado, exigirDescricaoDeAnexo, registrarConsultaExterna, atorEnxergaProcedimento, PADRAO_ID,
} = require('./precondicoes');

const LIMITE_DESCRICAO = 5000;
const PADRAO_VERSAO_DO_LAUDO = /^[1-9][0-9]{0,3}$/;

/** O cliente recebe só nome e tamanho do arquivo; o sha256 já sai como `hashLaudo`. */
const arquivoParaApi = (arquivo) => (arquivo ? { nome: arquivo.nome, tamanho: arquivo.tamanho } : null);
const LIMITE_LACRE = 40;
const LIMITE_LOCAL_COLETA = 200;
// Relógios de navegador e servidor não são idênticos: a coleta "agora" não pode virar "futura" por segundos de diferença.
const TOLERANCIA_DO_RELOGIO_MS = 60 * 1000;
const PADRAO_INSTANTE_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const TENTATIVAS_PARA_GERAR_RE = 10;
const PADRAO_SHA256 = /^[0-9a-f]{64}$/;
const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';
const TIPO_DO_ANEXO_DE_CADASTRO = 'OUTRO';

const LACRE_EM_USO = () => conflito('LACRE_EM_USO', 'Já existe vestígio com este número de lacre.');

/** Só é "em trânsito" depois que o ledger confirmou a remessa (TX2); antes disso o estado de domínio ainda é o anterior. */
const emTransito = ({ estado, remessaPendente }) => (estado === ESTADOS_DO_VESTIGIO.EM_TRANSPORTE && remessaPendente
  ? {
    origemId: remessaPendente.origemId, destinoId: remessaPendente.destinoId, registradaPor: remessaPendente.origemId,
    em: remessaPendente.em.toISOString(), estadoAnterior: remessaPendente.estadoAnterior,
    origemNome: remessaPendente.origemNome, destinoNome: remessaPendente.destinoNome,
  }
  : null);

/** `{ id, nome, cargo, did }` de quem determinou: o DID aparece porque o ledger também o guarda (o verificador o confere). */
const determinanteDaApi = (determinante) => (determinante
  ? { id: determinante.id, nome: determinante.nome, cargo: determinante.cargo, did: determinante.did } : null);

/**
 * Destinação já confirmada pelo ledger. Fluxo atual (DETERMINACAO): quem determinou, quando, o documento da decisão e, depois da
 * execução, quem executou, a matrícula (copiada do executor), data e hora do encerramento, o recibo e o hash que o ledger guarda.
 * Fluxo antigo (SOLICITACAO): os campos de sempre, mantidos para os registros anteriores. A observação é texto do MySQL.
 */
const destinacaoDaApi = (destinacao) => (destinacao ? {
  id: destinacao.id, fluxo: destinacao.fluxo, tipo: destinacao.tipo, situacao: destinacao.situacao, observacao: destinacao.observacao,
  solicitanteId: destinacao.solicitanteId, anexo: destinacao.anexo,
  // No fluxo atual a conclusão é a data e hora do encerramento informada pela Central; no antigo, quando o ledger confirmou a aprovação.
  executadaEm: (destinacao.dataHoraEncerramento ?? destinacao.executadaEm)?.toISOString() ?? null,
  numeroDocumentoEncerramento: destinacao.numeroDocumentoEncerramento, localDestinacao: destinacao.localDestinacao,
  // Responsável pelo encerramento no fluxo antigo = quem solicitou (Central).
  responsavel: { nome: destinacao.solicitanteNome, perfil: destinacao.solicitantePerfil, matricula: destinacao.solicitanteMatricula },
  determinante: determinanteDaApi(destinacao.determinante),
  determinadaEm: destinacao.determinadaEm?.toISOString() ?? null,
  numeroDocumentoDecisao: destinacao.numeroDocumentoDecisao,
  executor: destinacao.executor ? { nome: destinacao.executor.nome, perfil: destinacao.executor.perfil, matricula: destinacao.executor.matricula } : null,
  dataHoraEncerramento: destinacao.dataHoraEncerramento?.toISOString() ?? null,
  recibo: destinacao.recibo,
  encerramentoHash: destinacao.encerramentoHash,
} : null);

const paraVestigioDaApi = (vestigio) => ({
  id: vestigio.id,
  rotuloRE: vestigio.rotuloRE,
  rotuloRC: vestigio.rotuloRC,
  processoId: vestigio.processoId,
  procedimentoNumero: vestigio.procedimentoNumero,
  procedimentoNome: vestigio.procedimentoNome,
  procedimentoTipo: vestigio.procedimentoTipo,
  custodiaComprometida: vestigio.custodiaComprometida,
  tipo: vestigio.tipo,
  descricao: vestigio.descricao,
  lacre: vestigio.lacre,
  lacreRompido: vestigio.lacreRompido,
  localColeta: vestigio.localColeta,
  dataHoraColeta: vestigio.dataHoraColeta?.toISOString() ?? null,
  anexo: vestigio.anexo,
  estado: vestigio.estado,
  categoria: vestigio.categoria,
  atributos: vestigio.atributos ?? null,
  ancoragem: vestigio.ancoragem,
  destinacao: destinacaoDaApi(vestigio.destinacao),
  responsavelId: vestigio.responsavelId,
  responsavelNome: vestigio.responsavelNome,
  transferencia: emTransito(vestigio),
  criadoPor: vestigio.criadorId,
  criadoEm: vestigio.criadoEm.toISOString(),
  simulado: false,
});

/** L1: ISO 8601 em UTC (sufixo Z), data real e não futura. Devolve a forma canônica (toISOString). */
function instanteDeColetaValido(valor, agora) {
  if (typeof valor !== 'string' || !PADRAO_INSTANTE_UTC.test(valor)) return null;
  const instante = new Date(valor);
  if (Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== valor.slice(0, 10)) return null;
  return instante.getTime() <= agora.getTime() + TOLERANCIA_DO_RELOGIO_MS ? instante : null;
}

function validarEntrada(entrada, agora) {
  const { processoId, tipo, descricao, lacre, localColeta, dataHoraColeta, anexo = null, hashVestigio, atributos } = entrada ?? {};
  const texto = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= limite;
  if (typeof processoId !== 'string' || !PADRAO_ID.test(processoId)) throw requisicaoInvalida('Selecione um processo válido.');
  if (!texto(tipo, 80)) throw requisicaoInvalida('Informe o tipo do vestígio.');
  if (!texto(descricao, LIMITE_DESCRICAO)) throw requisicaoInvalida(`Informe a descrição (até ${LIMITE_DESCRICAO} caracteres).`);
  if (!texto(lacre, LIMITE_LACRE)) throw requisicaoInvalida(`Informe o número do lacre (até ${LIMITE_LACRE} caracteres).`);
  if (!texto(localColeta, LIMITE_LOCAL_COLETA)) throw requisicaoInvalida(`Informe o local da coleta (até ${LIMITE_LOCAL_COLETA} caracteres).`);
  const instanteDaColeta = instanteDeColetaValido(dataHoraColeta, agora);
  if (!instanteDaColeta) throw requisicaoInvalida('Informe a data e hora da coleta em UTC (ISO 8601), sem data futura.');
  if (typeof hashVestigio !== 'string' || !PADRAO_SHA256.test(hashVestigio)) throw requisicaoInvalida('Informe o hash do vestígio.');
  if (anexo !== null) exigirDescricaoDeAnexo(anexo);
  return {
    processoId, tipo: tipo.trim(), descricao: descricao.trim(), lacre: lacre.trim(), localColeta: localColeta.trim(),
    dataHoraColeta: instanteDaColeta.toISOString(), anexo, hashVestigio, atributos,
  };
}

function criarCasosDeUsoDeVestigios({
  unidade, carteira, armazem, acordarWorker = () => {}, aoPerderSessao = () => {},
  agora = () => new Date(), gerarUuid = () => crypto.randomUUID(), gerarNonce,
}) {
  const naWallet = (ator, chamada) => comWallet(chamada, { aoPerderSessao: () => aoPerderSessao(ator) });

  const visibilidade = (origem) => ({ agora, origem });

  /** Listagem paginada, filtrada e ordenada no servidor (contrato: backend/contracts/consultas.json). */
  async function pesquisarVestigios({ ator, consulta = {}, origem = {} }) {
    const { vestigios, total, pagina, limite } = await consultarVestigios({
      unidade, ator, consulta, definicao: VESTIGIOS, entidade: ENTIDADES_DE_AUDITORIA.vestigios, origem, agora,
    });
    return { vestigios: vestigios.map(paraVestigioDaApi), total, pagina, limite };
  }

  /** DP-7: o laudo vigente (versão, hash e instante); o texto só sai em `listarLaudos`. */
  async function obterVestigio({ ator, id, origem = {} }) {
    const vestigio = await exigirVestigioVisivel(unidade, ator, id, visibilidade(origem));
    const vigente = await unidade.custodia.buscarLaudoVigente(vestigio.id);
    return {
      ...paraVestigioDaApi(vestigio),
      laudoVigente: vigente
        ? { versao: vigente.versao, hashLaudo: vigente.hashLaudo, emitidoEm: vigente.assinadoEm.toISOString(), arquivo: arquivoParaApi(vigente.arquivo) }
        : null,
    };
  }

  /** DP-7: todas as versões confirmadas pelo ledger (RN05: nenhuma é sobrescrita), da mais antiga à mais nova. */
  async function listarLaudos({ ator, id, origem = {} }) {
    exigirPermissao(ator, 'verificar');
    // PONTO DE EXTENSÃO (RN-T05): a regra futura de quem lê o texto do laudo entra aqui, depois da visibilidade do vestígio.
    const vestigio = await exigirVestigioVisivel(unidade, ator, id, visibilidade(origem));
    const confirmados = await unidade.custodia.listarLaudosConfirmados(vestigio.id);
    return confirmados.map((laudo, indice) => ({
      versao: laudo.versao, hashLaudo: laudo.hashLaudo, conteudo: laudo.conteudo, arquivo: arquivoParaApi(laudo.arquivo),
      emitidoEm: laudo.assinadoEm.toISOString(), vigente: indice === confirmados.length - 1,
    }));
  }

  /**
   * Download do PDF de uma versão confirmada. Mesma permissão e mesmo vínculo de `listarLaudos`; fora do vínculo é 404 e a
   * tentativa fica na trilha (CONSULTA_EXTERNA_NEGADA). Todo download concedido, de qualquer perfil, grava LAUDO_BAIXADO (RN14).
   * O arquivo só é servido se o SHA-256 recalculado agora ainda é o do laudo gravado e ancorado no ledger.
   */
  async function baixarArquivoDoLaudo({ ator, id, versao, origem = {} }) {
    exigirPermissao(ator, 'verificar');
    const vestigio = await exigirVestigioVisivel(unidade, ator, id, { ...visibilidade(origem), registrarPermitida: false });
    const laudo = PADRAO_VERSAO_DO_LAUDO.test(String(versao))
      ? (await unidade.custodia.listarLaudosConfirmados(vestigio.id)).find((candidato) => candidato.versao === Number(versao))
      : null;
    // Quem é sujeito a vínculo viu o vestígio: a tentativa que não vira download (404/409) também é uma leitura e fica na trilha.
    const registrarLeituraSemDownload = () => registrarConsultaExterna(unidade, ator, { entidade: 'vestigio', registroId: id, permitida: true, origem });
    if (!laudo?.arquivo) {
      await registrarLeituraSemDownload();
      throw naoEncontrado('ARQUIVO_DO_LAUDO_INEXISTENTE', 'Esta versão do laudo não tem arquivo para baixar.');
    }
    const conteudo = await armazem.ler(laudo.arquivo.sha256);
    if (conteudo === null || sha256Hex(conteudo) !== laudo.arquivo.sha256) {
      await registrarLeituraSemDownload();
      throw conflito('ARQUIVO_DO_LAUDO_ALTERADO', 'O arquivo guardado deste laudo não confere com o hash registrado. Procure o administrador.');
    }
    await unidade.auditoria.registrar({
      ...origem, intervenienteId: ator.id, acao: 'LAUDO_BAIXADO', entidade: 'laudo', registroId: laudo.id,
    });
    return { conteudo, nome: laudo.arquivo.nome };
  }

  /** Linha do tempo a partir do MySQL; cada item diz se o ledger já confirmou (RF15/RF53). */
  async function linhaDoTempo({ ator, id, origem = {} }) {
    const vestigio = await exigirVestigioVisivel(unidade, ator, id, visibilidade(origem));
    const operacoes = (await unidade.ledger.listarDoVestigio(vestigio.id)).filter((operacao) => operacao.estado !== 'FALHA');
    const autores = new Map();
    const autorDe = async (intervenienteId) => {
      if (!autores.has(intervenienteId)) autores.set(intervenienteId, await unidade.intervenientes.buscarPorId(intervenienteId));
      return autores.get(intervenienteId);
    };
    const eventos = [];
    for (const [indice, operacao] of operacoes.entries()) {
      const evento = descreverEvento(operacao.evento, operacao.comandoJson);
      const autor = await autorDe(operacao.solicitanteId);
      eventos.push({
        vestigioId: vestigio.id,
        seq: indice + 1,
        ...evento,
        autorId: operacao.solicitanteId,
        autorNome: autor?.nome ?? 'Desconhecido',
        autorPerfil: autor ? perfilParaFrontend(autor.perfilCodigo) : null,
        em: (operacao.ancoradoEm ?? operacao.criadoEm).toISOString(),
        hash: lerOperacaoGravada(operacao.envelopeJson)?.hash ?? operacao.hashCanonico,
        confirmado: operacao.estado === 'PUBLICADO',
        // C3: recibo da transação que o gateway devolveu na confirmação (nulo enquanto não confirmada).
        txId: operacao.txHash ?? null,
        bloco: operacao.bloco === null || operacao.bloco === undefined ? null : Number(operacao.bloco),
        simulado: false,
      });
    }
    return eventos;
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
      localColeta: dados.localColeta, dataHoraColeta: new Date(dados.dataHoraColeta), atributos: dados.atributos,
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
    const dados = validarEntrada(entrada, agora());
    const hashRecalculado = calcularHashDoVestigio({ ...dados, anexoSha256: dados.anexo?.sha256 });
    if (hashRecalculado !== dados.hashVestigio) {
      throw new ErroAplicacao(422, 'HASH_DIVERGENTE', 'O hash informado não corresponde aos dados do vestígio.');
    }
    const processo = await unidade.vestigios.buscarProcessoPorId(dados.processoId);
    // Procedimento fora do vínculo tem a mesma resposta do inexistente: o Delegado não descobre procedimentos alheios.
    if (!processo || !await atorEnxergaProcedimento(unidade, ator, processo.id, agora)) throw requisicaoInvalida('Selecione um processo válido.');
    const tipo = await unidade.vestigios.buscarTipoPorDescricao(dados.tipo);
    if (!tipo) throw requisicaoInvalida('Tipo de vestígio desconhecido.');
    dados.atributos = normalizarAtributos(tipo.categoria, dados.atributos);
    const atributosHash = hashDosAtributos(dados.atributos);
    if (dados.anexo) await exigirAnexoEnviado(armazem, dados.anexo);
    const credencialId = await exigirCredencialVigente({ unidade, ator, agora });

    const assetRef = gerarUuid();
    const envelope = montarEnvelopeDeOperacao({
      operation: 'COLETA_REGISTRAR',
      payload: {
        assetRef, hashVestigio: hashRecalculado, credencialId,
        ...(dados.anexo ? { anexoSha256: dados.anexo.sha256 } : {}),
        ...(atributosHash ? { atributosHash } : {}),
      },
      signerDid: ator.did, keyId: ator.keyId, agora, gerarUuid, ...(gerarNonce ? { gerarNonce } : {}),
    });
    const assinada = await naWallet(ator, () => carteira.assinarOperacao(ator.handleDaWallet, envelope));

    const vestigio = await gravarNaOutbox({ ator, origem, dados, processo, tipo, assetRef, envelope, assinada });
    acordarWorker();
    return { operationId: envelope.operationId, vestigio: paraVestigioDaApi(vestigio) };
  }

  return { pesquisarVestigios, obterVestigio, listarLaudos, baixarArquivoDoLaudo, linhaDoTempo, cadastrarVestigio };
}

module.exports = { criarCasosDeUsoDeVestigios };
