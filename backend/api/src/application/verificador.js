// Autoria: Lucas Barros Mota (2026)
// Verificador de integridade (RF37/RF52): o diferencial do trabalho. Recalcula o hashVestigio e o hash canônico
// de cada envelope A PARTIR DO MYSQL e compara com o que o LEDGER guarda (ASSET, AOP e SOP, lidos pelo
// gateway). Nunca confere o banco contra o próprio banco: se um DBA alterar o vestígio (inclusive derrubando
// o trigger), o hash recalculado deixa de bater com o do ledger e o resultado é Divergente.
// Ledger indisponível NÃO é "Íntegro": a consulta falha com 503 LEDGER_INDISPONIVEL.
'use strict';

const { naoEncontrado, ledgerIndisponivel } = require('../domain/erros');
const { exigirPermissao } = require('../domain/permissoes');
const { calcularHashDoVestigio, dadosAncoraveis } = require('../domain/hashVestigio');
const { lerOperacaoGravada } = require('../domain/envelopeAssinado');
const { hashReproduzidoDoLaudo, hashDosVestigios } = require('../domain/laudo');
const { hashDosAtributos } = require('../domain/atributos');
const { hashDoEncerramento } = require('../domain/destinacao');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { ESTADOS_DO_VESTIGIO } = require('../domain/estadosDoVestigio');
const { ErroDeServico } = require('../infra/clienteDeServico');
const { exigirVestigioVisivel, registrarConsultaExterna, atorEnxergaProcedimento } = require('./precondicoes');

const FORMATO_DO_PACOTE = 'custodychain-pacote-v1';

const DIVERGENCIAS = Object.freeze({
  HASH_DO_VESTIGIO: 'HASH_DO_VESTIGIO',
  ESTADO: 'ESTADO',
  CUSTODIANTE: 'CUSTODIANTE',
  ANEXO_DIVERGENTE: 'ANEXO_DIVERGENTE',
  ANEXO_ALTERADO: 'ANEXO_ALTERADO',
  ANEXO_AUSENTE: 'ANEXO_AUSENTE',
  ATIVO_AUSENTE_NO_LEDGER: 'ATIVO_AUSENTE_NO_LEDGER',
  OPERACAO_AUSENTE_NO_LEDGER: 'OPERACAO_AUSENTE_NO_LEDGER',
  ENVELOPE_ILEGIVEL: 'ENVELOPE_ILEGIVEL',
  ENVELOPE_ALTERADO: 'ENVELOPE_ALTERADO',
  ASSINATURA_DIVERGENTE: 'ASSINATURA_DIVERGENTE',
  OPERACAO_AUSENTE_NO_BANCO: 'OPERACAO_AUSENTE_NO_BANCO',
  ANCORAGEM_INCONSISTENTE: 'ANCORAGEM_INCONSISTENTE',
  SEQUENCIA_DO_LEDGER: 'SEQUENCIA_DO_LEDGER',
  REMESSA_DIVERGENTE: 'REMESSA_DIVERGENTE',
  LAUDO_DIVERGENTE: 'LAUDO_DIVERGENTE',
  DESTINACAO_DIVERGENTE: 'DESTINACAO_DIVERGENTE',
  LACRE_DIVERGENTE: 'LACRE_DIVERGENTE',
  ATRIBUTOS_DIVERGENTES: 'ATRIBUTOS_DIVERGENTES',
  NAO_CONFORMIDADE_OMITIDA: 'NAO_CONFORMIDADE_OMITIDA',
});

const CODIGOS_DE_AUSENCIA = new Set(['CC_ATIVO_NAO_ENCONTRADO', 'CC_OPERACAO_NAO_ENCONTRADA']);

/** Consulta o ledger: devolve null se o item não existe; qualquer outra falha do gateway vira 503. */
async function noLedger(consulta) {
  try {
    return await consulta();
  } catch (erro) {
    if (!(erro instanceof ErroDeServico)) throw erro;
    if (erro.status === 404 && CODIGOS_DE_AUSENCIA.has(erro.codigo)) return null;
    throw ledgerIndisponivel();
  }
}

function criarCasosDoVerificador({ unidade, gateway, armazem, agora = () => new Date() }) {
  async function conferirOperacao(operacao, itemDoIndice) {
    const gravada = lerOperacaoGravada(operacao.envelopeJson);
    if (!gravada) return [DIVERGENCIAS.ENVELOPE_ILEGIVEL];
    const noLedgerDaOperacao = await noLedger(() => gateway.obterOperacao(operacao.operationId));
    if (!noLedgerDaOperacao || itemDoIndice?.operationId !== operacao.operationId) {
      return [DIVERGENCIAS.OPERACAO_AUSENTE_NO_LEDGER];
    }
    const divergencias = [];
    if (noLedgerDaOperacao.operationHashSha256 !== gravada.hash || itemDoIndice.operationHashSha256 !== gravada.hash) {
      divergencias.push(DIVERGENCIAS.ENVELOPE_ALTERADO);
    }
    if (noLedgerDaOperacao.signedOperation?.signature !== gravada.assinatura) divergencias.push(DIVERGENCIAS.ASSINATURA_DIVERGENTE);
    return divergencias;
  }

  async function conferirAnexo(vestigio, ativo) {
    if ((vestigio.anexo?.sha256 ?? null) !== (ativo.anexoSha256 ?? null)) return [DIVERGENCIAS.ANEXO_DIVERGENTE];
    if (!vestigio.anexo) return [];
    const emDisco = await armazem.calcularSha256(vestigio.anexo.sha256);
    if (emDisco === null) return [DIVERGENCIAS.ANEXO_AUSENTE];
    return emDisco === vestigio.anexo.sha256 ? [] : [DIVERGENCIAS.ANEXO_ALTERADO];
  }

  /** A decisão e o recibo anexados à destinação também têm de continuar intactos no armazém (RN11: nada é apagado). */
  async function conferirAnexosDaDestinacao(vestigio) {
    if (!vestigio.destinacao) return [];
    const divergencias = [];
    for (const anexo of [vestigio.destinacao.anexo, vestigio.destinacao.recibo]) {
      if (!anexo) continue;
      const emDisco = await armazem.calcularSha256(anexo.sha256);
      if (emDisco === null) divergencias.push(DIVERGENCIAS.ANEXO_AUSENTE);
      else if (emDisco !== anexo.sha256) divergencias.push(DIVERGENCIAS.ANEXO_ALTERADO);
    }
    return divergencias;
  }

  /**
   * O ASSET do ledger contra o MySQL. Se o ledger já aplicou operações cuja projeção (TX2) ainda não terminou no
   * MySQL, o banco está só ATRASADO, não adulterado: estado, custodiante, remessa e laudo não são comparados até a
   * projeção terminar (as operações continuam conferidas uma a uma pelo conjunto de operationId).
   */
  function conferirAtivo(vestigio, ativo, hashRecalculado, { laudo, bancoAtrasado, estadoProjetado }) {
    const divergencias = [];
    if (hashRecalculado !== ativo.hashVestigio) divergencias.push(DIVERGENCIAS.HASH_DO_VESTIGIO);
    divergencias.push(...conferirAtributos(vestigio, ativo));
    if (bancoAtrasado) {
      // Atraso não é carta branca: o MySQL tem de estar exatamente no estado da última operação JÁ projetada
      // (PUBLICADA). Um estado revertido ou adiantado por fora do fluxo continua Divergente.
      if (estadoProjetado !== undefined && vestigio.estado !== estadoProjetado) divergencias.push(DIVERGENCIAS.ESTADO);
      return divergencias;
    }
    if (vestigio.estado !== ativo.estado) divergencias.push(DIVERGENCIAS.ESTADO);
    if (vestigio.responsavelDid !== ativo.custodianDid) divergencias.push(DIVERGENCIAS.CUSTODIANTE);
    divergencias.push(...conferirNaoConformidade(vestigio, ativo));
    divergencias.push(...conferirRemessa(vestigio, ativo), ...conferirLaudo(ativo, laudo, hashRecalculado), ...conferirDestinacao(vestigio, ativo), ...conferirLacre(vestigio, ativo));
    return divergencias;
  }

  /**
   * R-06: o ledger diz que o vestígio já teve não conformidade de lacre (a marca `custodiaComprometida`, o estado CustodiaComprometida ou uma
   * remessa pendente que saiu desse estado) e o MySQL zerou a marca. Só neste sentido: marca no MySQL com o ledger sem ela NÃO é divergência
   * (ativos anteriores à marca, que o MySQL preencheu pela regra derivada na migration 015).
   */
  function conferirNaoConformidade(vestigio, ativo) {
    const ledgerDizComprometido = ativo.custodiaComprometida === true || ativo.estado === ESTADOS_DO_VESTIGIO.CUSTODIA_COMPROMETIDA
      || ativo.transferenciaPendente?.estadoAnterior === ESTADOS_DO_VESTIGIO.CUSTODIA_COMPROMETIDA;
    return ledgerDizComprometido && !vestigio.custodiaComprometida ? [DIVERGENCIAS.NAO_CONFORMIDADE_OMITIDA] : [];
  }

  /**
   * Atributos do tipo (série, IMEI, placa...): o hash do JSON canônico do que o MySQL guarda tem de ser o `atributosHash`
   * ancorado. Vestígio sem atributos e ledger sem `atributosHash` (cadastros anteriores) continuam Íntegros.
   */
  function conferirAtributos(vestigio, ativo) {
    let hashDoBanco;
    try {
      hashDoBanco = hashDosAtributos(vestigio.atributos);
    } catch {
      return [DIVERGENCIAS.ATRIBUTOS_DIVERGENTES]; // valor sem forma canônica: o banco foi alterado por fora da API
    }
    return hashDoBanco === (ativo.atributosHash ?? null) ? [] : [DIVERGENCIAS.ATRIBUTOS_DIVERGENTES];
  }

  /**
   * Destinação: o que o MySQL guarda tem de reproduzir o ledger, nos dois formatos. Fluxo atual: a determinação pendente
   * (tipo, hash da decisão, DID de quem determinou, operação) e a destinação concluída, cujo `encerramentoHash` é RECALCULADO
   * dos textos do MySQL (documento, local, data e hora, matrícula e recibo): alterar um deles por fora vira Divergente. Fluxo
   * antigo (registros anteriores): a solicitação pendente e a aprovada, como sempre.
   */
  function conferirDestinacao(vestigio, ativo) {
    const decisao = vestigio.destinacao;
    const noBanco = (situacao) => (decisao?.situacao === situacao ? decisao : null);
    const concluidaNoLedger = ativo.destinacao ?? null;
    const confere = (doBanco, doLedger, iguais) => (!doBanco && !doLedger) || Boolean(doBanco && doLedger && iguais(doBanco, doLedger));

    const solicitadaConfere = confere(noBanco('SOLICITADA'), ativo.destinacaoPendente ?? null, (banco, ledger) => ledger.tipo === banco.tipo
      && ledger.anexoSha256 === banco.anexo.sha256 && ledger.solicitanteDid === banco.solicitanteDid
      && ledger.operationId === banco.solicitacaoOperationId);
    const aprovadaConfere = confere(noBanco('APROVADA'), concluidaNoLedger?.determinanteDid ? null : concluidaNoLedger, (banco, ledger) => ledger.tipo === banco.tipo
      && ledger.anexoSha256 === banco.anexo.sha256 && ledger.solicitanteDid === banco.solicitanteDid
      && ledger.aprovadorDid === banco.aprovadorDid && ledger.solicitacaoOperationId === banco.solicitacaoOperationId);
    const determinadaConfere = confere(noBanco('DETERMINADA'), ativo.destinacaoDeterminada ?? null, (banco, ledger) => ledger.tipo === banco.tipo
      && ledger.anexoSha256 === banco.anexo.sha256 && ledger.determinanteDid === banco.determinante?.did
      && ledger.operationId === banco.determinacaoOperationId);
    const executadaConfere = confere(noBanco('EXECUTADA'), concluidaNoLedger?.determinanteDid ? concluidaNoLedger : null, (banco, ledger) => ledger.tipo === banco.tipo
      && ledger.anexoSha256 === banco.anexo.sha256 && ledger.determinanteDid === banco.determinante?.did
      && ledger.executorDid === banco.executor?.did && ledger.determinacaoOperationId === banco.determinacaoOperationId
      && ledger.encerramentoHash === encerramentoDoBanco(banco));
    return solicitadaConfere && aprovadaConfere && determinadaConfere && executadaConfere ? [] : [DIVERGENCIAS.DESTINACAO_DIVERGENTE];
  }

  /** `encerramentoHash` recalculado dos campos do MySQL; uma data ilegível ou ausente nunca reproduz o hash do ledger. */
  function encerramentoDoBanco(destinacao) {
    try {
      return hashDoEncerramento({
        numeroDocumentoEncerramento: destinacao.numeroDocumentoEncerramento, localDestinacao: destinacao.localDestinacao,
        dataHoraEncerramento: destinacao.dataHoraEncerramento, executorMatricula: destinacao.executor?.matricula ?? null,
        reciboSha256: destinacao.recibo?.sha256 ?? null,
      });
    } catch {
      return null;
    }
  }

  /**
   * R1: o lacre do MySQL tem de reproduzir o ledger: rompido ou não e, depois de uma reselagem, o hashLacre (que amarra
   * o número anterior, o novo e o motivo do rompimento, todos textos que só o MySQL guarda).
   */
  function conferirLacre(vestigio, ativo) {
    if (vestigio.lacreRompido !== (ativo.lacreRompido === true)) return [DIVERGENCIAS.LACRE_DIVERGENTE];
    const reselado = vestigio.lacreAnteriorNumero !== null;
    if (reselado !== Boolean(ativo.hashLacre)) return [DIVERGENCIAS.LACRE_DIVERGENTE];
    if (!reselado) return [];
    const esperado = hashCanonico({
      lacreAnterior: vestigio.lacreAnteriorNumero, lacreNovo: vestigio.lacreVigente, justificativa: vestigio.lacreAnteriorJustificativa,
    });
    return esperado === ativo.hashLacre ? [] : [DIVERGENCIAS.LACRE_DIVERGENTE];
  }

  function conferirRemessa(vestigio, ativo) {
    const noBanco = vestigio.estado === ESTADOS_DO_VESTIGIO.EM_TRANSPORTE ? vestigio.remessaPendente : null;
    const noLedger = ativo.transferenciaPendente ?? null;
    if (!noBanco && !noLedger) return [];
    const igual = noBanco && noLedger
      && noBanco.destinoDid === noLedger.destinoDid && noBanco.remessaOperationId === noLedger.remessaOperationId
      && noBanco.estadoAnterior === noLedger.estadoAnterior;
    return igual ? [] : [DIVERGENCIAS.REMESSA_DIVERGENTE];
  }

  /** RN05/RN13: o laudo vigente do MySQL tem de reproduzir o hash e a versão do ledger, e estar amarrado ao vestígio. */
  function conferirLaudo(ativo, laudo, hashRecalculado) {
    if (!ativo.hashLaudo && !laudo) return [];
    const reproduz = ativo.hashLaudo && laudo
      && ativo.laudoVersao === laudo.versao
      && hashReproduzidoDoLaudo(laudo) === ativo.hashLaudo
      && laudo.hashLaudo === ativo.hashLaudo
      && laudo.hashVestigios === hashDosVestigios(hashRecalculado);
    return reproduz ? [] : [DIVERGENCIAS.LAUDO_DIVERGENTE];
  }

  /** O PDF do laudo vigente tem de continuar íntegro no armazém (os laudos antigos, em texto, não têm arquivo). */
  async function conferirArquivoDoLaudo(laudo) {
    if (!laudo?.arquivo) return [];
    const emDisco = await armazem.calcularSha256(laudo.arquivo.sha256);
    if (emDisco === null) return [DIVERGENCIAS.ANEXO_AUSENTE];
    return emDisco === laudo.arquivo.sha256 ? [] : [DIVERGENCIAS.ANEXO_ALTERADO];
  }

  /** O que o ledger diz de si mesmo: seq contínua e ultimoOperationHash igual ao da última operação do histórico. */
  function conferirSequencia(ativo, historico) {
    const ultimo = historico.at(-1);
    const continua = historico.every((item, indice) => item.seq === indice + 1);
    const coerente = ultimo && continua && ativo.seq === ultimo.seq && ativo.ultimoOperationHash === ultimo.operationHashSha256;
    return coerente ? [] : [DIVERGENCIAS.SEQUENCIA_DO_LEDGER];
  }

  /**
   * O histórico do ledger e as linhas do MySQL são comparados por CONJUNTO de operationId, não por contagem:
   * operação do ledger que o banco não conhece = linha apagada no banco; PUBLICADO ausente do ledger = histórico
   * adulterado. PENDENTE/PROCESSANDO podem estar ou não no ledger (a confirmação pode ter ocorrido sem a TX2).
   */
  function conferirConjuntoDeOperacoes(historico, registros) {
    const conhecidas = new Set(registros.map((registro) => registro.operationId));
    return historico.some((item) => !conhecidas.has(item.operationId)) ? [DIVERGENCIAS.OPERACAO_AUSENTE_NO_BANCO] : [];
  }

  async function conferirNoLedger(vestigio, operacoes, registros, hashRecalculado, laudo) {
    const ativo = await noLedger(() => gateway.lerAtivo(vestigio.assetRef));
    if (!ativo) {
      return { ativo: null, divergencias: [DIVERGENCIAS.ATIVO_AUSENTE_NO_LEDGER], eventos: operacoes.map((_, i) => ({ seq: i + 1, ok: false })) };
    }
    const historico = await noLedger(() => gateway.historicoDoAtivo(vestigio.assetRef)) ?? [];
    const idsNoLedger = new Set(historico.map((item) => item.operationId));
    const bancoAtrasado = registros.some((registro) => ['PENDENTE', 'PROCESSANDO'].includes(registro.estado) && idsNoLedger.has(registro.operationId));
    const publicados = new Set(registros.filter((registro) => registro.estado === 'PUBLICADO').map((registro) => registro.operationId));
    const estadoProjetado = historico.findLast((item) => publicados.has(item.operationId))?.estadoApos;
    const divergencias = [
      ...conferirAtivo(vestigio, ativo, hashRecalculado, { laudo, bancoAtrasado, estadoProjetado }), ...await conferirAnexo(vestigio, ativo), ...await conferirAnexosDaDestinacao(vestigio), ...await conferirArquivoDoLaudo(laudo),
      ...conferirSequencia(ativo, historico),
    ];
    divergencias.push(...conferirConjuntoDeOperacoes(historico, registros));
    const itemPorOperacao = new Map(historico.map((item) => [item.operationId, item]));

    const eventos = [];
    for (const [indice, operacao] of operacoes.entries()) {
      if (operacao.estado !== 'PUBLICADO') {
        eventos.push({ seq: indice + 1, ok: null, txId: null, bloco: null });
        continue;
      }
      const item = itemPorOperacao.get(operacao.operationId);
      const falhas = await conferirOperacao(operacao, item);
      divergencias.push(...falhas);
      // C3: o txId é o do ÍNDICE DO LEDGER (autoridade); o bloco é o do recibo guardado no MySQL.
      eventos.push({
        seq: indice + 1, ok: falhas.length === 0, txId: item?.txId ?? null,
        bloco: operacao.bloco === null || operacao.bloco === undefined ? null : Number(operacao.bloco),
      });
    }
    return { ativo, divergencias, eventos };
  }

  async function verificarIntegridade({ ator, id, origem = {} }) {
    exigirPermissao(ator, 'verificar');
    // Vestígio e operações vêm de UM snapshot (mesma transação): lidos separadamente, uma TX2 confirmada entre as
    // duas leituras pareceria ANCORAGEM_INCONSISTENTE (falso Divergente) quando é só ancoragem em andamento.
    const lido = /^[1-9][0-9]{0,17}$/.test(String(id))
      ? await unidade.executar(async (repos) => {
        const encontrado = await repos.vestigios.buscarPorId(id);
        // O vínculo é conferido no MESMO snapshot, antes de qualquer chamada ao ledger (o 404 não acorda o gateway).
        const visivel = encontrado && await atorEnxergaProcedimento(repos, ator, encontrado.processoId, agora);
        await registrarConsultaExterna(repos, ator, { entidade: 'vestigio', registroId: id, permitida: Boolean(visivel), origem });
        return visivel ? {
          vestigio: encontrado,
          registros: await repos.ledger.listarDoVestigio(encontrado.id),
          laudo: await repos.custodia.buscarLaudoVigente(encontrado.id),
        } : null;
      })
      : await registrarConsultaExterna(unidade, ator, { entidade: 'vestigio', permitida: false, origem }).then(() => null);
    if (!lido) throw naoEncontrado('VESTIGIO_NAO_ENCONTRADO', 'Vestígio não encontrado.');
    const { vestigio } = lido;

    const hashRecalculado = calcularHashDoVestigio({ ...vestigio, anexoSha256: vestigio.anexo?.sha256 });
    const operacoes = lido.registros.filter((operacao) => operacao.estado !== 'FALHA');
    const temConfirmada = operacoes.some((operacao) => operacao.estado === 'PUBLICADO');
    const base = { vestigioId: vestigio.id, simulado: false, hashRecalculado, ancoragem: vestigio.ancoragem };

    if (!temConfirmada && vestigio.ancoragem !== 'ANCORADO') {
      return {
        ...base, situacao: vestigio.ancoragem === 'FALHA' ? 'FALHA' : 'PENDENTE', integro: false, hashRegistrado: null,
        eventos: operacoes.map((_, i) => ({ seq: i + 1, ok: null, txId: null, bloco: null })), ancoradoEm: null, txId: null, divergencias: [],
      };
    }

    // Vestígio ANCORADO sem nenhuma linha PUBLICADA (linhas apagadas) também exige conferir o ledger.
    const { ativo, divergencias, eventos } = temConfirmada || vestigio.ancoragem === 'ANCORADO'
      ? await conferirNoLedger(vestigio, operacoes, lido.registros, hashRecalculado, lido.laudo)
      : { ativo: null, divergencias: [], eventos: [] };
    if (temConfirmada !== (vestigio.ancoragem === 'ANCORADO')) divergencias.push(DIVERGENCIAS.ANCORAGEM_INCONSISTENTE);

    const unicas = [...new Set(divergencias)];
    return {
      ...base, situacao: 'VERIFICADO', integro: unicas.length === 0,
      hashRegistrado: ativo?.hashVestigio ?? null, eventos, ancoradoEm: ativo?.criadoEm ?? null,
      txId: ativo?.criadoEmTx ?? null, divergencias: unicas,
    };
  }

  /**
   * V1: o pacote que o verificador externo (backend/verificador-externo) confere SÓ contra o ledger: o assetRef, os
   * dados ancoráveis (os mesmos que geram o hashVestigio) e os atributos do tipo (conferidos pelo `atributosHash`). Contém texto de caso, por isso é restrito a quem verifica e
   * cada emissão é auditada.
   */
  async function emitirPacoteDeVerificacao({ ator, id, origem = {} }) {
    exigirPermissao(ator, 'verificar');
    // Fora do vínculo é 404 ANTES da auditoria do pacote; o pacote emitido grava só PACOTE_VERIFICACAO_EMITIDO.
    const vestigio = await exigirVestigioVisivel(unidade, ator, id, { agora, origem, registrarPermitida: false });
    await unidade.auditoria.registrar({
      ...origem, intervenienteId: ator.id, acao: 'PACOTE_VERIFICACAO_EMITIDO', entidade: 'vestigio', registroId: vestigio.id,
    });
    return {
      formato: FORMATO_DO_PACOTE,
      assetRef: vestigio.assetRef,
      dadosAncoraveis: dadosAncoraveis({ ...vestigio, anexoSha256: vestigio.anexo?.sha256 }),
      atributos: vestigio.atributos ?? null,
    };
  }

  return { verificarIntegridade, emitirPacoteDeVerificacao };
}

module.exports = { criarCasosDoVerificador, DIVERGENCIAS };
