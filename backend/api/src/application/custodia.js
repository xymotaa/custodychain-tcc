// Autoria: Lucas Barros Mota (2026)
// Ciclo de custódia (T-04, T-05, T-07, T-11): transferir, receber, recusar, iniciar perícia, emitir laudo, armazenar e a destinação final.
// Todo evento é ASSÍNCRONO (D9), como o cadastro:
//   1. valida permissão (policy.js), custódia, estado (tabela de transições) e RN16 contra o MySQL, para o usuário
//      receber o erro na hora; o chaincode repete as regras e é a autoridade;
//   2. a wallet assina a operação com a sessão do usuário (b2). O payload só leva identificadores opacos, hashes,
//      booleanos e inteiros: nenhum texto de caso chega ao ledger (RN15/RNF17);
//   3. TX1 (com o vestígio travado): confere de novo que nada mudou, recusa se já houver operação aberta no vestígio
//      (409), grava a intenção (remessa PENDENTE, laudo) e a linha PENDENTE da outbox com os bytes do envelope;
//   4. a outbox publica e a TX2 (projetores.js) aplica estado, custodiante, perícia, armazenamento e lacre.
// Destinação final (Res. 478, três atos): `determinarDestinacao` (a autoridade, com a decisão anexada; o cargo e o tipo do
// procedimento decidem quem pode), `executarDestinacao` (a Central custodiante, com o vestígio Armazenado; RN16: não é quem
// determinou) e `revogarDeterminacao` (o magistrado, ou o delegado só a que ele determinou, enquanto não executada). Só a execução leva o vestígio FÍSICO a
// Descartado (RN11: o registro digital e os anexos são perpétuos; nada é excluído). O fluxo antigo (solicitar, aprovar,
// recusar) permanece só no chaincode e na leitura do histórico: não há mais evento da API para ele.
// Lacre divergente: na entrada inicial na Central (remessa que saiu de Coletado) o recebimento é recusado (409
// LACRE_DIVERGENTE_NA_ENTRADA); depois, prosseguir registra a não conformidade e leva a CustodiaComprometida (RN21).
// Conferência de lacre: o número digitado é comparado AQUI com lacre.numero do MySQL e descartado; ao ledger e ao
// banco vai somente o booleano `lacreConfere` (D8).
'use strict';

const crypto = require('node:crypto');
const { requisicaoInvalida, conflito, ErroAplicacao } = require('../domain/erros');
const { exigirPermissao, pode, perfisDeDestinoDe } = require('../domain/permissoes');
const { perfilParaFrontend } = require('../domain/perfis');
const { ESTADOS_DO_VESTIGIO: E, podeTransitar, estadoAposRecebimento, ehEntradaInicial } = require('../domain/estadosDoVestigio');
const { calcularHashDoVestigio } = require('../domain/hashVestigio');
const { comecaComoPdf, hashDosVestigios, lacresConferem, PREFIXO_DO_PDF } = require('../domain/laudo');
const { montarEnvelopeDeOperacao } = require('../domain/envelopeAssinado');
const { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado } = require('../domain/tiposDeOperacao');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { comWallet } = require('./errosDeServico');
const { nomeSeguroDeArquivo } = require('../domain/nomeDeArquivo');
const {
  TIPOS_DE_DESTINACAO, TIPO_DA_ETAPA_2, FLUXOS_DE_DESTINACAO, podeDecidirDestinacao, podeRevogarDeterminacao, ehAutoridadeDeDestinacao, hashDoEncerramento,
} = require('../domain/destinacao');
const { MOTIVOS_DE_RECUSA, LIMITE_DETALHAMENTO, motivosNormalizados, hashDaRecusa } = require('../domain/recusa');
const { normalizarTransporteDeSaida, normalizarTransporteDeChegada, hashDoTransporte } = require('../domain/transporte');
const {
  exigirVestigio, exigirVestigioVisivel, exigirCredencialVigente, exigirDescricaoDeAnexo, exigirAnexoEnviado, PADRAO_ID,
} = require('./precondicoes');

const LIMITE_LACRE = 40;
const LIMITE_JUSTIFICATIVA = 2000;
const JUSTIFICATIVA_MINIMA = 10;
const TIPO_DO_ANEXO_DE_LAUDO = 'LAUDO';
const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';
const LIMITE_OBSERVACAO = 2000;
const LIMITE_DOCUMENTO_DE_ENCERRAMENTO = 60;
const LIMITE_LOCAL_DA_DESTINACAO = 200;
const TIPO_QUE_EXIGE_OBSERVACAO = 'OUTROS';
const TIPO_DO_ANEXO_DE_AUTORIZACAO = 'AUTORIZACAO';
const LIMITE_NUMERO_DO_DOCUMENTO_DA_DECISAO = 60;
const PADRAO_INSTANTE_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
// Relógios de navegador e servidor não são idênticos: "agora" não pode virar "futuro" por segundos de diferença.
const TOLERANCIA_DO_RELOGIO_MS = 60 * 1000;

const sha256DoTexto = (texto) => crypto.createHash('sha256').update(texto, 'utf8').digest('hex');
const textoValido = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= limite;

/** Justificativa de texto livre (mín. 10 caracteres), aparada. O texto vai só ao MySQL; ao ledger, o hash. */
function justificativaValida(valor, deQue) {
  if (!textoValido(valor, LIMITE_JUSTIFICATIVA) || valor.trim().length < JUSTIFICATIVA_MINIMA) {
    throw requisicaoInvalida(`Informe a justificativa ${deQue} com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
  }
  return valor.trim();
}

const proibido = (codigo, mensagem) => new ErroAplicacao(403, codigo, mensagem);
const transicaoInvalida = (mensagem) => conflito('TRANSICAO_INVALIDA', mensagem);

function exigirCustodiante(vestigio, ator) {
  if (vestigio.custodianteId !== ator.id) {
    throw proibido('NAO_E_CUSTODIANTE', 'Só o responsável pela custódia pode executar esta ação.');
  }
}

/** R1: com o lacre rompido o vestígio não segue viagem nem é guardado; é preciso resselá-lo (T-09). */
function exigirLacreIntacto(vestigio) {
  if (vestigio.lacreRompido) {
    throw conflito('LACRE_ROMPIDO', 'O lacre está rompido: o Perito precisa resselar o vestígio antes de transferi-lo ou guardá-lo.');
  }
}

/** Na entrada inicial na Central o lacre divergente não pode ser aceito: só resta recusar (T-04). Depois, é não conformidade (RN21). */
function exigirLacreConferidoNaEntradaInicial(remessa, lacreConfere) {
  if (!lacreConfere && ehEntradaInicial(remessa.estadoAnterior)) {
    throw conflito('LACRE_DIVERGENTE_NA_ENTRADA', 'O lacre não confere com o registrado. Na chegada inicial o recebimento não pode prosseguir: recuse a remessa.');
  }
}

function exigirTransicao(vestigio, para) {
  if (!podeTransitar(vestigio.estado, para)) {
    throw transicaoInvalida(`Esta ação não é possível com o vestígio em ${vestigio.estado}.`);
  }
}

/** A remessa em trânsito que o ator pode receber ou recusar (destino certo, RN16). */
function exigirRemessaParaMim(vestigio, ator) {
  const remessa = vestigio.remessaPendente;
  if (vestigio.estado !== E.EM_TRANSPORTE || !remessa) throw transicaoInvalida('Este vestígio não está em trânsito.');
  if (remessa.destinoId !== ator.id) throw proibido('NAO_E_DESTINATARIO', 'Este vestígio foi enviado a outro responsável.');
  if (remessa.origemId === ator.id) throw proibido('RN16_MESMO_ATOR', 'RN16: quem registrou a transferência não pode aprová-la.');
  return remessa;
}

/** A determinação que o ledger já confirmou e que ainda aguarda a execução da Central. */
function exigirDeterminacaoAguardando(vestigio) {
  const { destinacao } = vestigio;
  if (destinacao?.fluxo !== FLUXOS_DE_DESTINACAO.DETERMINACAO || destinacao.situacao !== 'DETERMINADA') {
    throw conflito('DESTINACAO_INEXISTENTE', 'Não há destinação determinada aguardando execução para este vestígio.');
  }
  return destinacao;
}

/**
 * Trava final de quem DETERMINA a destinação, pelo CARGO e pelo tipo do procedimento e da destinação (camada de aplicação:
 * o chaincode só conhece o perfil da VC). O Agente coletor sem cargo, o MP e a defesa nunca determinam. A revogação tem regra
 * própria (`exigirPoderRevogar`).
 */
function exigirCargoQueDetermina(ator, vestigio, tipoDestinacao) {
  const decisao = podeDecidirDestinacao({ cargo: ator.cargo, procedimentoTipo: vestigio.procedimentoTipo, tipoDestinacao });
  if (decisao.permitido) return;
  throw proibido('CARGO_SEM_PERMISSAO', decisao.mensagem);
}

/** Magistrado revoga qualquer determinação; delegado só a própria (domain/destinacao.js). */
function exigirPoderRevogar(ator, determinacao) {
  const decisao = podeRevogarDeterminacao({ ator, determinante: determinacao.determinante });
  if (!decisao.permitido) throw proibido('CARGO_SEM_PERMISSAO', decisao.mensagem);
}

/** Texto opcional e aparado, ou null se ausente; fora do limite é 400. */
function textoOpcional(valor, limite, nomeDoCampo) {
  if (valor === undefined || valor === null) return null;
  if (!textoValido(valor, limite)) throw requisicaoInvalida(`${nomeDoCampo} deve ter até ${limite} caracteres.`);
  return valor.trim();
}

/** Recusa de remessa: ao menos um motivo da lista e detalhamento livre opcional. Devolve `{ motivos, detalhamento }` normalizados. */
function motivosDaRecusaValidos({ motivos, detalhamento }) {
  const validos = Array.isArray(motivos) && motivos.length > 0 && motivos.length <= MOTIVOS_DE_RECUSA.length
    && motivos.every((motivo) => typeof motivo === 'string' && MOTIVOS_DE_RECUSA.includes(motivo));
  if (!validos) throw requisicaoInvalida('Informe ao menos um motivo da recusa, entre os motivos oferecidos.');
  if (detalhamento !== undefined && detalhamento !== null && (typeof detalhamento !== 'string' || detalhamento.length > LIMITE_DETALHAMENTO)) {
    throw requisicaoInvalida(`O detalhamento da recusa deve ter até ${LIMITE_DETALHAMENTO} caracteres.`);
  }
  return { motivos: motivosNormalizados(motivos), detalhamento: detalhamento?.trim() || null };
}

/** ISO UTC (sufixo Z), não futuro (com tolerância de relógio) nem anterior à determinação; ausente = agora. Devolve a forma canônica. */
function criarValidadorDoInstanteDeEncerramento(agora) {
  return (valor, determinadaEm) => {
    if (valor === undefined || valor === null) return agora().toISOString();
    const instante = typeof valor === 'string' && PADRAO_INSTANTE_UTC.test(valor) ? new Date(valor) : null;
    if (!instante || Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== valor.slice(0, 10)) {
      throw requisicaoInvalida('Informe a data e hora do encerramento em UTC (ISO 8601).');
    }
    if (instante.getTime() > agora().getTime() + TOLERANCIA_DO_RELOGIO_MS) {
      throw requisicaoInvalida('A data e hora do encerramento não pode ser futura.');
    }
    if (determinadaEm && instante.getTime() < determinadaEm.getTime()) {
      throw requisicaoInvalida('A data e hora do encerramento não pode ser anterior à determinação.');
    }
    return instante.toISOString();
  };
}

function criarCasosDeUsoDeCustodia({
  unidade, carteira, armazem, acordarWorker = () => {}, aoPerderSessao = () => {},
  agora = () => new Date(), gerarUuid = () => crypto.randomUUID(), gerarNonce,
}) {
  const naWallet = (ator, chamada) => comWallet(chamada, { aoPerderSessao: () => aoPerderSessao(ator) });
  const instanteDoEncerramento = criarValidadorDoInstanteDeEncerramento(agora);

  /** O laudo é um PDF de verdade: confere os primeiros bytes do arquivo já guardado, não o nome nem o content-type. */
  async function exigirArquivoPdf(laudo) {
    const inicio = await armazem.lerInicio(laudo.sha256, PREFIXO_DO_PDF.length);
    if (!comecaComoPdf(inicio)) throw new ErroAplicacao(422, 'LAUDO_NAO_E_PDF', 'O laudo deve ser um arquivo PDF.');
  }

  /** Destinatário apto: ativo, com identidade ativa, perfil que recebe (policy.js) e VC de permissão vigente. */
  async function exigirDestinatarioApto(destinoId, ator) {
    if (typeof destinoId !== 'string' || !PADRAO_ID.test(destinoId)) throw requisicaoInvalida('Selecione o destinatário.');
    if (destinoId === ator.id) throw requisicaoInvalida('O destino deve ser diferente da origem.');
    const destino = await unidade.intervenientes.buscarPorId(destinoId);
    if (!destino || !pode(destino, 'receber')) throw new ErroAplicacao(422, 'DESTINO_INVALIDO', 'O destinatário precisa ter perfil de recebimento.');
    if (!perfisDeDestinoDe(ator).includes(destino.perfilCodigo)) {
      throw new ErroAplicacao(422, 'DESTINO_INVALIDO', 'Este perfil só envia à Central de Custódia.');
    }
    const credencial = await unidade.intervenientes.buscarCredencialDePermissaoVigente(destino.id);
    const apto = destino.situacao === 'ATIVO' && destino.identidadeEstado === 'ATIVA'
      && credencial && credencial.validaAte.getTime() > agora().getTime();
    if (!apto) throw new ErroAplicacao(422, 'DESTINO_INVALIDO', 'O destinatário não está apto a receber (sem credencial vigente).');
    return { destino, credencialId: credencial.identificador };
  }

  // Cada especificação valida o pedido contra o estado lido e devolve o que a operação precisa:
  //   payload (sem assetRef e credencialId), comando (privado, vai para comando_json), de/para da linha do tempo e,
  //   se há o que gravar na TX1, `gravarIntencao(tx, contexto)` devolvendo campos extras do comando.
  const ESPECIFICACOES = {
    transferir: {
      acao: 'movimentar', operacao: 'REMESSA_CRIAR', evento: EVENTOS.VESTIGIO_REMESSA_CRIAR, parametros: ['destinoId', 'transporte'],
      async preparar({ vestigio, ator, parametros }) {
        exigirCustodiante(vestigio, ator);
        exigirTransicao(vestigio, E.EM_TRANSPORTE);
        exigirLacreIntacto(vestigio);
        const { destino, credencialId } = await exigirDestinatarioApto(parametros.destinoId, ator);
        // Dados de transporte (RF13): opcionais na API; no ledger vai só o hash (RN15), fora do hashVestigio.
        const transporte = parametros.transporte === undefined ? null : normalizarTransporteDeSaida(parametros.transporte, agora());
        return {
          payload: { destinoDid: destino.did, destinoCredencialId: credencialId, ...(transporte ? { transporteHash: hashDoTransporte(transporte) } : {}) },
          comando: { autorId: ator.id, destinoId: destino.id, de: vestigio.estado, para: E.EM_TRANSPORTE, ...(transporte ? { transporte } : {}) },
          async gravarIntencao(tx, { envelope }) {
            const movimentacaoId = await tx.custodia.inserirRemessa({
              vestigioId: vestigio.id, origemId: ator.id, destinoId: destino.id, criadoPorId: ator.id,
              estadoAnterior: vestigio.estado, remessaOperationId: envelope.operationId,
              saidaEm: transporte ? new Date(transporte.saidaEm) : agora(), transporte,
            });
            return { movimentacaoId };
          },
        };
      },
    },

    receber: {
      acao: 'receber', operacao: 'REMESSA_RECEBER', evento: EVENTOS.VESTIGIO_REMESSA_RECEBER, parametros: ['lacreInformado', 'transporte'],
      async preparar({ vestigio, ator, parametros }) {
        const remessa = exigirRemessaParaMim(vestigio, ator);
        if (!textoValido(parametros.lacreInformado, LIMITE_LACRE)) throw requisicaoInvalida('Informe o número do lacre conferido.');
        // O número digitado é usado só nesta comparação: não vai ao banco, ao comando nem ao ledger.
        // R1: confere-se o lacre VIGENTE (o do cadastro pode ter sido substituído numa reselagem).
        const lacreConfere = lacresConferem(vestigio.lacreVigente, parametros.lacreInformado);
        exigirLacreConferidoNaEntradaInicial(remessa, lacreConfere);
        // Dados da chegada (RF14): opcionais na API; no ledger vai só o hash (RN15).
        const chegada = parametros.transporte === undefined ? null : normalizarTransporteDeChegada(parametros.transporte, agora());
        return {
          payload: { remessaOperationId: remessa.remessaOperationId, lacreConfere, ...(chegada ? { transporteHash: hashDoTransporte(chegada) } : {}) },
          comando: {
            autorId: ator.id, movimentacaoId: remessa.movimentacaoId, origemId: remessa.origemId, lacreConfere,
            de: E.EM_TRANSPORTE, para: estadoAposRecebimento(remessa.estadoAnterior, lacreConfere, vestigio.custodiaComprometida), ...(chegada ? { chegada } : {}),
          },
        };
      },
    },

    recusar: {
      acao: 'receber', operacao: 'REMESSA_RECUSAR', evento: EVENTOS.VESTIGIO_REMESSA_RECUSAR, parametros: ['motivos', 'detalhamento'],
      async preparar({ vestigio, ator, parametros }) {
        const remessa = exigirRemessaParaMim(vestigio, ator);
        const recusa = motivosDaRecusaValidos(parametros);
        return {
          // RN19: ao ledger vai só o hash do JSON canônico { motivos, detalhamento }; os códigos e o texto ficam no MySQL.
          payload: { remessaOperationId: remessa.remessaOperationId, justificativaHash: hashDaRecusa(recusa) },
          comando: {
            autorId: ator.id, movimentacaoId: remessa.movimentacaoId, origemId: remessa.origemId, ...recusa,
            de: E.EM_TRANSPORTE, para: remessa.estadoAnterior,
          },
        };
      },
    },

    iniciarPericia: {
      acao: 'iniciarPericia', operacao: 'PERICIA_INICIAR', evento: EVENTOS.VESTIGIO_PERICIA_INICIAR, parametros: ['justificativa'],
      async preparar({ vestigio, ator, parametros }) {
        exigirCustodiante(vestigio, ator);
        exigirTransicao(vestigio, E.EM_PERICIA);
        const justificativa = justificativaValida(parametros.justificativa, 'do rompimento do lacre');
        return {
          // R1: iniciar a perícia rompe o lacre. Ao ledger vai só o hash; o texto fica no MySQL (lacre.justificativa_rompimento).
          payload: { justificativaHash: sha256DoTexto(justificativa) },
          comando: { autorId: ator.id, processoId: vestigio.processoId, justificativa, de: vestigio.estado, para: E.EM_PERICIA },
        };
      },
    },

    resselar: {
      acao: 'resselar', operacao: 'LACRE_RESSELAR', evento: EVENTOS.VESTIGIO_LACRE_RESSELAR, parametros: ['novoLacre'],
      async preparar({ vestigio, ator, parametros }) {
        exigirCustodiante(vestigio, ator);
        if (vestigio.estado !== E.PERICIADO || !vestigio.lacreRompido) {
          throw transicaoInvalida('A reselagem exige o vestígio Periciado com o lacre rompido.');
        }
        if (!textoValido(parametros.novoLacre, LIMITE_LACRE)) throw requisicaoInvalida('Informe o número do novo lacre.');
        const lacreNovo = parametros.novoLacre.trim().toUpperCase();
        return {
          // hashLacre amarra os dois números e o motivo do rompimento; os textos ficam só no MySQL (D8).
          payload: {
            hashLacre: hashCanonico({
              lacreAnterior: vestigio.lacreVigente, lacreNovo, justificativa: vestigio.lacreVigenteJustificativa,
            }),
          },
          comando: { autorId: ator.id, de: vestigio.estado, para: vestigio.estado },
          // O lacre novo é reservado já na TX1 (UNIQUE: LACRE_EM_USO) e só vira o vigente quando o ledger confirma.
          async gravarIntencao(tx) {
            const lacreNovoId = await tx.vestigios.inserirLacre({
              vestigioId: vestigio.id, numero: lacreNovo, aplicadoPorId: ator.id, aplicadoEm: agora(),
              lacreAnteriorId: vestigio.lacreVigenteId, situacao: 'SUBSTITUIDO',
            });
            return { lacreNovoId };
          },
        };
      },
    },

    emitirLaudo: {
      acao: 'emitirLaudo', operacao: 'LAUDO_EMITIR', evento: EVENTOS.VESTIGIO_LAUDO_EMITIR, parametros: ['laudo'],
      async preparar({ vestigio, ator, parametros }) {
        exigirCustodiante(vestigio, ator);
        // Nova versão (RN05) é permitida com o vestígio já Periciado; a primeira emissão parte de EmPericia.
        if (vestigio.estado !== E.PERICIADO) exigirTransicao(vestigio, E.PERICIADO);
        const { laudo } = parametros;
        exigirDescricaoDeAnexo(laudo);
        await exigirAnexoEnviado(armazem, laudo);
        await exigirArquivoPdf(laudo);
        const vigente = await unidade.custodia.buscarLaudoVigente(vestigio.id);
        // O hash do laudo é o do arquivo: o mesmo PDF reenviado seria uma "versão" sem nada de novo (RN05).
        if (vigente?.hashLaudo === laudo.sha256) throw conflito('LAUDO_REPETIDO', 'Este arquivo já é o laudo vigente. Envie o PDF corrigido para emitir uma nova versão.');
        const hashVestigios = hashDosVestigios(calcularHashDoVestigio({ ...vestigio, anexoSha256: vestigio.anexo?.sha256 }));
        const laudoVersao = (await unidade.custodia.maiorVersaoDoLaudo(vestigio.id)) + 1;
        return {
          // RN15: ao ledger vão só os hashes; o PDF fica no armazém do servidor.
          payload: { hashLaudo: laudo.sha256, hashVestigios, laudoVersao, ...(vigente ? { laudoAnteriorHash: vigente.hashLaudo } : {}) },
          comando: { autorId: ator.id, laudoVersao, de: vestigio.estado, para: E.PERICIADO },
          async gravarIntencao(tx) {
            const pericia = await tx.custodia.buscarUltimaPericia(vestigio.id);
            if (!pericia) throw conflito('PERICIA_INEXISTENTE', 'Não há perícia registrada para este vestígio.');
            const anexoPdfId = await tx.vestigios.inserirAnexo({
              vestigioId: vestigio.id, tipo: TIPO_DO_ANEXO_DE_LAUDO, nomeArquivo: nomeSeguroDeArquivo(laudo.nome),
              caminhoRelativo: laudo.sha256, hashSha256: laudo.sha256, tamanhoBytes: laudo.tamanho, enviadoPorId: ator.id,
            });
            const laudoId = await tx.custodia.inserirLaudo({
              periciaId: pericia.id, numero: `LD-${vestigio.rotuloRE}`, versao: laudoVersao, laudoAnteriorId: vigente?.id ?? null,
              anexoPdfId, hashLaudo: laudo.sha256, hashVestigios,
            });
            return { laudoId };
          },
        };
      },
    },

    determinarDestinacao: {
      acao: 'autorizarDestinacao', operacao: 'DESTINACAO_DETERMINAR', evento: EVENTOS.VESTIGIO_DESTINACAO_DETERMINAR,
      parametros: ['tipoDestinacao', 'anexo', 'numeroDocumentoDecisao', 'observacao'],
      async preparar({ vestigio, ator, parametros }) {
        const { tipoDestinacao, anexo } = parametros;
        exigirCargoQueDetermina(ator, vestigio, tipoDestinacao);
        if (tipoDestinacao === TIPO_DA_ETAPA_2) throw requisicaoInvalida('A guarda da contraprova está disponível na etapa 2.');
        if (!TIPOS_DE_DESTINACAO.includes(tipoDestinacao)) throw requisicaoInvalida('Escolha o tipo de destinação.');
        if (vestigio.estado === E.DESCARTADO) throw transicaoInvalida('Este vestígio já foi destinado.');
        if (vestigio.destinacao) throw conflito('DESTINACAO_PENDENTE', 'Já existe uma destinação determinada ou solicitada para este vestígio.');
        exigirDescricaoDeAnexo(anexo);
        const numeroDocumentoDecisao = textoOpcional(parametros.numeroDocumentoDecisao, LIMITE_NUMERO_DO_DOCUMENTO_DA_DECISAO, 'O número do documento da decisão');
        const observacao = textoOpcional(parametros.observacao, LIMITE_OBSERVACAO, 'A observação');
        if (tipoDestinacao === TIPO_QUE_EXIGE_OBSERVACAO && observacao === null) {
          throw requisicaoInvalida(`Descreva a destinação em "outros" na observação (até ${LIMITE_OBSERVACAO} caracteres).`);
        }
        await exigirAnexoEnviado(armazem, anexo);
        return {
          // RN15: ao ledger vão só o tipo e o hash da decisão; o arquivo, o número do documento e a observação ficam no servidor.
          payload: { tipo: tipoDestinacao, decisaoAnexoSha256: anexo.sha256 },
          comando: { autorId: ator.id, tipoDestinacao, de: vestigio.estado, para: vestigio.estado },
          async gravarIntencao(tx, { envelope }) {
            const decisaoAnexoId = await tx.vestigios.inserirAnexo({
              vestigioId: vestigio.id, tipo: TIPO_DO_ANEXO_DE_AUTORIZACAO, nomeArquivo: nomeSeguroDeArquivo(anexo.nome),
              caminhoRelativo: anexo.sha256, hashSha256: anexo.sha256, tamanhoBytes: anexo.tamanho, enviadoPorId: ator.id,
            });
            const descarteId = await tx.custodia.inserirDeterminacao({
              vestigioId: vestigio.id, tipo: tipoDestinacao, decisaoAnexoId, determinadoPorId: ator.id, didDeterminante: ator.did,
              numeroDocumentoDecisao, observacao, determinacaoOperationId: envelope.operationId,
            });
            return { descarteId };
          },
        };
      },
    },

    executarDestinacao: {
      acao: 'executarDestinacao', operacao: 'DESTINACAO_EXECUTAR', evento: EVENTOS.VESTIGIO_DESTINACAO_EXECUTAR,
      parametros: ['numeroDocumentoEncerramento', 'localDestinacao', 'dataHoraEncerramento', 'recibo'],
      async preparar({ vestigio, ator, parametros }) {
        exigirCustodiante(vestigio, ator);
        const determinacao = exigirDeterminacaoAguardando(vestigio);
        if (determinacao.determinante.id === ator.id) {
          throw proibido('RN16_MESMO_ATOR', 'RN16: quem determinou a destinação não pode executá-la.');
        }
        exigirTransicao(vestigio, E.DESCARTADO);
        const { numeroDocumentoEncerramento, localDestinacao, recibo = null } = parametros;
        if (!textoValido(numeroDocumentoEncerramento, LIMITE_DOCUMENTO_DE_ENCERRAMENTO)) {
          throw requisicaoInvalida(`Informe o número do documento de encerramento (até ${LIMITE_DOCUMENTO_DE_ENCERRAMENTO} caracteres).`);
        }
        if (!textoValido(localDestinacao, LIMITE_LOCAL_DA_DESTINACAO)) {
          throw requisicaoInvalida(`Informe o local da destinação (até ${LIMITE_LOCAL_DA_DESTINACAO} caracteres).`);
        }
        const dataHoraEncerramento = instanteDoEncerramento(parametros.dataHoraEncerramento, determinacao.determinadaEm);
        if (recibo !== null) {
          exigirDescricaoDeAnexo(recibo);
          await exigirAnexoEnviado(armazem, recibo);
        }
        // A matrícula é a do executor na sessão (nunca digitada); vazia não bloqueia o encerramento.
        const executorMatricula = ator.matricula ?? null;
        const encerramento = {
          numeroDocumentoEncerramento: numeroDocumentoEncerramento.trim(), localDestinacao: localDestinacao.trim(),
          dataHoraEncerramento, executorMatricula, reciboSha256: recibo?.sha256 ?? null,
        };
        return {
          // RN15: ao ledger vai só o hash do encerramento; os textos ficam no MySQL (comando da outbox, projetado na confirmação).
          payload: { determinacaoOperationId: determinacao.determinacaoOperationId, encerramentoHash: hashDoEncerramento(encerramento) },
          comando: {
            autorId: ator.id, descarteId: determinacao.id, tipoDestinacao: determinacao.tipo, custodianteId: vestigio.custodianteId,
            ...encerramento, recibo, encerramentoHash: hashDoEncerramento(encerramento), de: E.ARMAZENADO, para: E.DESCARTADO,
          },
        };
      },
    },

    revogarDeterminacao: {
      acao: 'autorizarDestinacao', operacao: 'DESTINACAO_REVOGAR', evento: EVENTOS.VESTIGIO_DESTINACAO_REVOGAR, parametros: ['justificativa'],
      async preparar({ vestigio, ator, parametros }) {
        if (!ehAutoridadeDeDestinacao(ator)) throw proibido('CARGO_SEM_PERMISSAO', podeRevogarDeterminacao({ ator }).mensagem);
        const determinacao = exigirDeterminacaoAguardando(vestigio);
        exigirPoderRevogar(ator, determinacao);
        const motivo = justificativaValida(parametros.justificativa, 'da revogação');
        return {
          payload: { determinacaoOperationId: determinacao.determinacaoOperationId, justificativaHash: sha256DoTexto(motivo) },
          comando: { autorId: ator.id, descarteId: determinacao.id, tipoDestinacao: determinacao.tipo, motivo, de: vestigio.estado, para: vestigio.estado },
        };
      },
    },

    armazenar: {
      acao: 'armazenar', operacao: 'GUARDA_REGISTRAR', evento: EVENTOS.VESTIGIO_GUARDA_REGISTRAR, parametros: [],
      async preparar({ vestigio, ator }) {
        exigirCustodiante(vestigio, ator);
        exigirTransicao(vestigio, E.ARMAZENADO);
        exigirLacreIntacto(vestigio);
        return { payload: {}, comando: { autorId: ator.id, de: vestigio.estado, para: E.ARMAZENADO } };
      },
    },
  };

  /** Mesma impressão do vestígio no momento da leitura: se mudar até o TX1, outro evento passou na frente. */
  const assinaturaDoEstado = (vestigio) => [
    vestigio.estado, vestigio.custodianteId, vestigio.remessaPendente?.movimentacaoId ?? '', vestigio.destinacao?.id ?? '',
    vestigio.lacreVigenteId,
  ].join('|');

  async function gravarIntencao(tx, { ator, origem, vestigio, especificacao, preparado, envelope, assinada }) {
    await tx.vestigios.travarPorId(vestigio.id);
    const atual = await tx.vestigios.buscarPorId(vestigio.id);
    if (assinaturaDoEstado(atual) !== assinaturaDoEstado(vestigio)) {
      throw conflito('ESTADO_MUDOU', 'O vestígio mudou de situação enquanto o pedido era preparado. Atualize e tente de novo.');
    }
    if (await tx.ledger.existeOperacaoAberta(vestigio.assetRef)) {
      throw conflito('OPERACAO_EM_ANDAMENTO', 'Já existe uma operação em andamento para este vestígio. Aguarde a confirmação.');
    }
    const extras = await preparado.gravarIntencao?.(tx, { envelope }) ?? {};
    const corpo = { operation: assinada };
    const ordinal = 1 + await tx.ledger.contarEventos({
      entidadeOrigem: 'vestigio', registroOrigemId: vestigio.id, prefixoDoEvento: especificacao.evento,
    });
    await tx.ledger.inserirPendente({
      operationId: envelope.operationId, tipoEnvelope: TIPOS_DE_OPERACAO.OPERACAO_ASSINADA, envelopeJson: JSON.stringify(corpo),
      hashCanonico: hashCanonico(corpo), comandoJson: JSON.stringify({ vestigioId: vestigio.id, ...preparado.comando, ...extras }),
      agregadoId: vestigio.assetRef, solicitanteId: ator.id, entidadeOrigem: 'vestigio', registroOrigemId: vestigio.id,
      evento: eventoNumerado(especificacao.evento, ordinal), expiraEm: new Date(envelope.expiresAt), vestigioId: vestigio.id,
    });
    await tx.auditoria.registrar({
      ...origem, intervenienteId: ator.id, acao: 'CUSTODIA_SOLICITADA', entidade: 'vestigio', registroId: vestigio.id,
    });
  }

  /** Aceita só os parâmetros que o tipo conhece: o que sobra é erro do cliente, não é ignorado em silêncio. */
  function parametrosDoTipo(especificacao, entrada) {
    const { tipo, ...parametros } = entrada;
    const desconhecidos = Object.keys(parametros).filter((nome) => !especificacao.parametros.includes(nome));
    if (desconhecidos.length > 0) throw requisicaoInvalida(`Parâmetro não aceito: ${desconhecidos.join(', ')}.`);
    return parametros;
  }

  async function registrarEvento({ ator, vestigioId, entrada, origem = {} }) {
    const tipo = entrada?.tipo;
    const especificacao = typeof tipo === 'string' && Object.hasOwn(ESPECIFICACOES, tipo) ? ESPECIFICACOES[tipo] : null;
    if (!especificacao) throw requisicaoInvalida('Evento desconhecido.');
    exigirPermissao(ator, especificacao.acao);
    const parametros = parametrosDoTipo(especificacao, entrada);

    // Quem é sujeito a vínculo (Juiz, Delegado) só age em vestígio de procedimento vinculado: fora dele é 404, igual ao inexistente.
    const vestigio = await exigirVestigioVisivel(unidade, ator, vestigioId, { agora, origem, registrarPermitida: false });
    if (vestigio.ancoragem !== 'ANCORADO') throw conflito('VESTIGIO_NAO_ANCORADO', 'O cadastro do vestígio ainda não foi confirmado pelo ledger.');
    if (await unidade.ledger.existeOperacaoAberta(vestigio.assetRef)) {
      throw conflito('OPERACAO_EM_ANDAMENTO', 'Já existe uma operação em andamento para este vestígio. Aguarde a confirmação.');
    }
    const preparado = await especificacao.preparar({ vestigio, ator, parametros });
    const credencialId = await exigirCredencialVigente({ unidade, ator, agora });

    const envelope = montarEnvelopeDeOperacao({
      operation: especificacao.operacao,
      payload: { assetRef: vestigio.assetRef, ...preparado.payload, credencialId },
      signerDid: ator.did, keyId: ator.keyId, agora, gerarUuid, ...(gerarNonce ? { gerarNonce } : {}),
    });
    const assinada = await naWallet(ator, () => carteira.assinarOperacao(ator.handleDaWallet, envelope));

    try {
      await unidade.executar((tx) => gravarIntencao(tx, { ator, origem, vestigio, especificacao, preparado, envelope, assinada }));
    } catch (erro) {
      if (erro?.code === ERRNO_DUPLICADO && /uq_lacre_numero/.test(erro.message)) throw conflito('LACRE_EM_USO', 'Já existe vestígio com este número de lacre.');
      if (erro?.code === ERRNO_DUPLICADO) throw conflito('OPERACAO_CONCORRENTE', 'Outra operação sobre este vestígio passou na frente. Tente de novo.');
      throw erro;
    }
    acordarWorker();
    return { operationId: envelope.operationId };
  }

  /** Candidatos a destinatário de uma remessa (T-05): só quem pode transferir os vê. */
  async function listarDestinatarios({ ator }) {
    exigirPermissao(ator, 'movimentar');
    const aptos = await unidade.intervenientes.listarAptosPorPerfis({ perfisCodigos: perfisDeDestinoDe(ator), agora: agora() });
    return aptos
      .filter((usuario) => usuario.id !== ator.id && pode(usuario, 'receber'))
      .map((usuario) => ({ id: usuario.id, nome: usuario.nome, perfil: perfilParaFrontend(usuario.perfilCodigo) }));
  }

  /**
   * T-04: confere o lacre ANTES de registrar o recebimento, sem gravar nada (nem auditoria). Responde só booleanos
   * (D8: o número do lacre registrado nunca sai da API): `confere` e `podeProsseguir` (se, divergindo o lacre, o recebimento
   * ainda pode seguir como não conformidade; false na entrada inicial, onde só cabe recusar). Só a quem pode receber esta
   * remessa, o que limita o uso da consulta como oráculo do número.
   */
  async function conferirLacre({ ator, vestigioId, lacreInformado }) {
    exigirPermissao(ator, 'receber');
    if (!textoValido(lacreInformado, LIMITE_LACRE)) throw requisicaoInvalida('Informe o número do lacre conferido.');
    const vestigio = await exigirVestigio(unidade, vestigioId);
    const remessa = exigirRemessaParaMim(vestigio, ator);
    const confere = lacresConferem(vestigio.lacreVigente, lacreInformado);
    return { confere, podeProsseguir: confere || !ehEntradaInicial(remessa.estadoAnterior) };
  }

  return { registrarEvento, listarDestinatarios, conferirLacre };
}

module.exports = { criarCasosDeUsoDeCustodia };
