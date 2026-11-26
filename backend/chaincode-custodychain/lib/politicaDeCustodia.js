// Autoria: Lucas Barros Mota (2026)
// Política de domínio da cadeia de custódia, PURA (sem acesso ao ledger): esquema fechado de cada operação,
// perfis da VC que podem executá-la, tabela de transições e o efeito de cada operação sobre o ativo.
// A política é escrita do zero para o modelo novo: o contrato antigo gravava texto em claro; aqui o payload
// só carrega identificadores opacos, DIDs, hashes, booleanos e inteiros (RN15/RNF17).
//
// Quem toca no ledger (VC, DID, leitura e escrita do ASSET) é o contrato; este módulo só decide.
'use strict';

const { hashCanonico } = require('./compartilhado/c14n.cjs');
const { CODIGOS, erroCC } = require('./erros');

const ESTADOS_DO_VESTIGIO = Object.freeze({
  RECONHECIDO: 'Reconhecido',
  COLETADO: 'Coletado',
  EM_TRANSPORTE: 'EmTransporte',
  RECEBIDO: 'Recebido',
  EM_PERICIA: 'EmPericia',
  PERICIADO: 'Periciado',
  ARMAZENADO: 'Armazenado',
  CUSTODIA_COMPROMETIDA: 'CustodiaComprometida',
  DESCARTADO: 'Descartado',
});
const E = ESTADOS_DO_VESTIGIO;

// Espelho de TRANSICOES em frontend/src/lib/domain/estados.js (um teste compara as duas tabelas).
// D2: a transferência também parte de Recebido, Periciado e CustodiaComprometida (art. 158-F do CPP).
const TRANSICOES = Object.freeze({
  [E.RECONHECIDO]: [E.COLETADO],
  [E.COLETADO]: [E.EM_TRANSPORTE],
  [E.EM_TRANSPORTE]: [E.RECEBIDO, E.CUSTODIA_COMPROMETIDA],
  [E.RECEBIDO]: [E.EM_PERICIA, E.ARMAZENADO, E.EM_TRANSPORTE],
  [E.EM_PERICIA]: [E.PERICIADO],
  [E.PERICIADO]: [E.ARMAZENADO, E.EM_TRANSPORTE],
  [E.CUSTODIA_COMPROMETIDA]: [E.ARMAZENADO, E.EM_TRANSPORTE],
  [E.ARMAZENADO]: [E.DESCARTADO],
  [E.DESCARTADO]: [],
});

/** RN19: a recusa só pode voltar a um estado de onde o transporte é permitido. */
const ESTADOS_DE_ORIGEM_DO_TRANSPORTE = Object.freeze(
  Object.keys(TRANSICOES).filter((estado) => TRANSICOES[estado].includes(E.EM_TRANSPORTE)),
);

const PADRAO_ASSET_REF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PADRAO_HASH_SHA256 = /^[0-9a-f]{64}$/;
const PADRAO_IDENTIFICADOR = /^urn:uuid:[0-9a-fA-F-]{36}$/;
const PADRAO_DID = /^did:legal:(admin|custodian|delegate|expert|judge|prosecutor|lawyer):[a-zA-Z0-9._-]{3,128}$/;
const VERSAO_MAXIMA_DO_LAUDO = 9999;
// Tipos da Res. 478 do CNJ (todos levam o vestígio físico a Descartado). RESTITUICAO é o tipo ANTERIOR: continua válido
// para o ledger ler ativos já destinados e para o histórico, mas a API só aceita os códigos novos em solicitações novas.
const TIPOS_DE_DESTINACAO = Object.freeze([
  'DESCARTE', 'RESTITUICAO', 'TRANSFERENCIA_DEFINITIVA', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS',
]);

// Tipos que uma DETERMINAÇÃO nova aceita: RESTITUICAO é só do fluxo antigo (leitura e histórico).
const TIPOS_DE_DESTINACAO_DETERMINAVEIS = Object.freeze(TIPOS_DE_DESTINACAO.filter((tipo) => tipo !== 'RESTITUICAO'));

const campo = Object.freeze({
  assetRef: (v) => typeof v === 'string' && PADRAO_ASSET_REF.test(v),
  hash: (v) => typeof v === 'string' && PADRAO_HASH_SHA256.test(v),
  identificador: (v) => typeof v === 'string' && PADRAO_IDENTIFICADOR.test(v),
  did: (v) => typeof v === 'string' && PADRAO_DID.test(v),
  booleano: (v) => typeof v === 'boolean',
  versao: (v) => Number.isInteger(v) && v >= 1 && v <= VERSAO_MAXIMA_DO_LAUDO,
  tipoDeDestinacao: (v) => TIPOS_DE_DESTINACAO.includes(v),
  tipoDeDestinacaoDeterminavel: (v) => TIPOS_DE_DESTINACAO_DETERMINAVEIS.includes(v),
});

// Perfis da VC com a permissão `autorizar destinação` (espelhada em policy.js e permissoes.js). É o TETO do perfil: o
// COLETOR entra porque o Delegado é COLETOR com cargo; quem de fato decide (juiz, ou delegado em inquérito e só em
// certos tipos) é regra de aplicação, aplicada pela API com o cargo e o tipo do procedimento. O ledger não conhece cargo.
const PERFIS_QUE_AUTORIZAM_DESTINACAO = Object.freeze(['EXTERNO', 'COLETOR']);

// Esquema FECHADO por operação: campo fora da lista, ausente ou de formato errado é CC_PAYLOAD_INVALIDO.
// `perfis` são os perfis da VC de permissão (a mesma matriz de frontend/src/lib/policy.js, por perfil do banco).
const OPERACOES = Object.freeze({
  COLETA_REGISTRAR: {
    // O EXTERNO entra no teto do perfil por causa do Ministério Público (cadastra a FAV); quem de fato pode é regra da API (cargo).
    perfis: ['COLETOR', 'CUSTODIA', 'EXTERNO'],
    obrigatorios: { assetRef: campo.assetRef, hashVestigio: campo.hash, credencialId: campo.identificador },
    // Atributos do tipo (série, IMEI, placa...): só o hash do JSON canônico vai ao ledger (RN15).
    opcionais: { anexoSha256: campo.hash, atributosHash: campo.hash },
  },
  REMESSA_CRIAR: {
    // EXTERNO: o Ministério Público que cadastrou o vestígio é o custodiante inicial e precisa poder encaminhá-lo à Central.
    perfis: ['COLETOR', 'CUSTODIA', 'PERITO', 'EXTERNO'],
    obrigatorios: {
      assetRef: campo.assetRef, destinoDid: campo.did, destinoCredencialId: campo.identificador, credencialId: campo.identificador,
    },
    // Dados de transporte (saída, motorista, placa, rastreamento): só o hash do JSON canônico vai ao ledger (RN15).
    opcionais: { transporteHash: campo.hash },
  },
  REMESSA_RECEBER: {
    perfis: ['CUSTODIA', 'PERITO'],
    obrigatorios: {
      assetRef: campo.assetRef, remessaOperationId: campo.identificador, lacreConfere: campo.booleano, credencialId: campo.identificador,
    },
    // Dados da chegada (horário, condições, intercorrência): só o hash do JSON canônico vai ao ledger (RN15).
    opcionais: { transporteHash: campo.hash },
  },
  REMESSA_RECUSAR: {
    perfis: ['CUSTODIA', 'PERITO'],
    obrigatorios: {
      assetRef: campo.assetRef, remessaOperationId: campo.identificador, justificativaHash: campo.hash, credencialId: campo.identificador,
    },
  },
  // R1: iniciar a perícia ROMPE o lacre; ao ledger vai só o hash da justificativa (o texto fica no MySQL).
  PERICIA_INICIAR: {
    perfis: ['PERITO'],
    obrigatorios: { assetRef: campo.assetRef, justificativaHash: campo.hash, credencialId: campo.identificador },
  },
  // R1: o Perito reseala o vestígio periciado. `hashLacre` = SHA-256(c14n-v1 { lacreAnterior, lacreNovo, justificativa });
  // os números dos lacres e o texto ficam só no MySQL (D8).
  LACRE_RESSELAR: {
    perfis: ['PERITO'],
    obrigatorios: { assetRef: campo.assetRef, hashLacre: campo.hash, credencialId: campo.identificador },
  },
  LAUDO_EMITIR: {
    perfis: ['PERITO'],
    obrigatorios: {
      assetRef: campo.assetRef, hashLaudo: campo.hash, hashVestigios: campo.hash, laudoVersao: campo.versao, credencialId: campo.identificador,
    },
    opcionais: { laudoAnteriorHash: campo.hash },
  },
  GUARDA_REGISTRAR: {
    perfis: ['CUSTODIA'],
    obrigatorios: { assetRef: campo.assetRef, credencialId: campo.identificador },
  },
  // D3 (duas etapas): a Central SOLICITA anexando a decisão judicial (só o hash dela vai ao ledger) e um ator
  // DISTINTO, com a permissão `autorizar destinação` (EXTERNO ou COLETOR, como em frontend/src/lib/policy.js), APROVA.
  DESTINACAO_SOLICITAR: {
    perfis: ['CUSTODIA'],
    obrigatorios: {
      assetRef: campo.assetRef, tipo: campo.tipoDeDestinacao, autorizacaoAnexoSha256: campo.hash, credencialId: campo.identificador,
    },
  },
  // Fluxo ATUAL (etapa 2), em três atos: a autoridade DETERMINA anexando a decisão (só o hash vai ao ledger), a Central
  // custodiante EXECUTA (encerramentoHash amarra documento, local, data e hora, matrícula e recibo, textos só no MySQL)
  // e a autoridade pode REVOGAR a determinação enquanto não executada. Quem determina não precisa ser o custodiante.
  DESTINACAO_DETERMINAR: {
    perfis: PERFIS_QUE_AUTORIZAM_DESTINACAO,
    obrigatorios: {
      assetRef: campo.assetRef, tipo: campo.tipoDeDestinacaoDeterminavel, decisaoAnexoSha256: campo.hash, credencialId: campo.identificador,
    },
  },
  DESTINACAO_EXECUTAR: {
    perfis: ['CUSTODIA'],
    obrigatorios: {
      assetRef: campo.assetRef, determinacaoOperationId: campo.identificador, encerramentoHash: campo.hash, credencialId: campo.identificador,
    },
  },
  DESTINACAO_REVOGAR: {
    perfis: PERFIS_QUE_AUTORIZAM_DESTINACAO,
    obrigatorios: {
      assetRef: campo.assetRef, determinacaoOperationId: campo.identificador, justificativaHash: campo.hash, credencialId: campo.identificador,
    },
  },
  DESTINACAO_APROVAR: {
    perfis: PERFIS_QUE_AUTORIZAM_DESTINACAO,
    obrigatorios: { assetRef: campo.assetRef, solicitacaoOperationId: campo.identificador, credencialId: campo.identificador },
  },
  DESTINACAO_RECUSAR: {
    perfis: PERFIS_QUE_AUTORIZAM_DESTINACAO,
    obrigatorios: {
      assetRef: campo.assetRef, solicitacaoOperationId: campo.identificador, justificativaHash: campo.hash, credencialId: campo.identificador,
    },
  },
});

const NOMES_DAS_OPERACOES = Object.freeze(Object.keys(OPERACOES));

const operacaoConhecida = (nome) => typeof nome === 'string' && Object.hasOwn(OPERACOES, nome);

/** Hash que amarra o laudo aos vestígios periciados (RN13). Hoje há um vestígio por ativo. */
const hashDosVestigios = (hashVestigio) => hashCanonico({ hashesVestigio: [hashVestigio] });

function validarPayload(nomeDaOperacao, payload) {
  const { obrigatorios, opcionais = {} } = OPERACOES[nomeDaOperacao];
  const permitidos = { ...obrigatorios, ...opcionais };
  const valido = Object.keys(payload).every((nome) => Object.hasOwn(permitidos, nome))
    && Object.entries(obrigatorios).every(([nome, valida]) => valida(payload[nome]))
    && Object.entries(opcionais).every(([nome, valida]) => payload[nome] === undefined || valida(payload[nome]));
  if (!valido) {
    const nomes = Object.keys(permitidos).join(', ');
    throw erroCC(CODIGOS.PAYLOAD_INVALIDO, `Payload de ${nomeDaOperacao} inválido: apenas ${nomes}.`);
  }
  return payload;
}

function exigirTransicao(de, para) {
  if (!TRANSICOES[de]?.includes(para)) {
    throw erroCC(CODIGOS.TRANSICAO_INVALIDA, `Transição inválida: ${de} -> ${para}.`);
  }
}

function exigirCustodiante(ativo, signerDid) {
  if (ativo.custodianDid !== signerDid) {
    throw erroCC(CODIGOS.NAO_E_CUSTODIANTE, 'Somente o custodiante atual pode executar esta operação.');
  }
}

/** A remessa pendente do ativo, conferida com o operationId informado. */
function exigirRemessaPendente(ativo, remessaOperationId) {
  if (ativo.estado !== E.EM_TRANSPORTE) {
    throw erroCC(CODIGOS.TRANSICAO_INVALIDA, `Não há remessa em andamento: o ativo está em ${ativo.estado}.`);
  }
  const pendente = ativo.transferenciaPendente;
  if (!pendente || pendente.remessaOperationId !== remessaOperationId) {
    throw erroCC(CODIGOS.REMESSA_INEXISTENTE, 'Remessa pendente inexistente para este ativo.');
  }
  return pendente;
}

function exigirDestinatario(pendente, signerDid) {
  if (pendente.destinoDid !== signerDid) {
    throw erroCC(CODIGOS.NAO_E_DESTINATARIO, 'Somente o destinatário da remessa pode recebê-la ou recusá-la.');
  }
}

const semRemessaPendente = ({ transferenciaPendente, ...restante }) => restante;

function criarRemessa(ativo, payload, signerDid, operationId) {
  exigirCustodiante(ativo, signerDid);
  exigirTransicao(ativo.estado, E.EM_TRANSPORTE);
  exigirLacreIntacto(ativo);
  if (payload.destinoDid === signerDid) {
    throw erroCC(CODIGOS.RN16_MESMO_ATOR, 'RN16: o destinatário da remessa não pode ser quem a criou.');
  }
  return {
    ...ativo,
    estado: E.EM_TRANSPORTE,
    transferenciaPendente: {
      destinoDid: payload.destinoDid, remessaOperationId: operationId, criadaPor: signerDid, estadoAnterior: ativo.estado,
    },
  };
}

/**
 * RN21 + S1: lacre divergente compromete a custódia, e a custódia comprometida não é "lavada" por uma remessa
 * seguinte com lacre conferido. Espelhado em estados.js (frontend) e estadosDoVestigio.js (API); um teste compara.
 */
const estadoAposRecebimento = (estadoAnterior, lacreConfere) => (
  estadoAnterior === E.CUSTODIA_COMPROMETIDA || !lacreConfere ? E.CUSTODIA_COMPROMETIDA : E.RECEBIDO
);

function receberRemessa(ativo, payload, signerDid) {
  const pendente = exigirRemessaPendente(ativo, payload.remessaOperationId);
  exigirDestinatario(pendente, signerDid);
  if (pendente.criadaPor === signerDid) {
    throw erroCC(CODIGOS.RN16_MESMO_ATOR, 'RN16: quem criou a remessa não pode recebê-la.');
  }
  // RN21: divergência de lacre não é revertida em silêncio; a custódia é comprometida e fica registrada.
  const estado = estadoAposRecebimento(pendente.estadoAnterior, payload.lacreConfere);
  exigirTransicao(ativo.estado, estado);
  return { ...semRemessaPendente(ativo), estado, custodianDid: signerDid };
}

function recusarRemessa(ativo, payload, signerDid) {
  const pendente = exigirRemessaPendente(ativo, payload.remessaOperationId);
  exigirDestinatario(pendente, signerDid);
  // RN19: volta ao estado anterior à remessa, com o custodiante que a criou.
  if (!ESTADOS_DE_ORIGEM_DO_TRANSPORTE.includes(pendente.estadoAnterior)) {
    throw erroCC(CODIGOS.TRANSICAO_INVALIDA, `Estado anterior inválido para a recusa: ${pendente.estadoAnterior}.`);
  }
  return { ...semRemessaPendente(ativo), estado: pendente.estadoAnterior, custodianDid: pendente.criadaPor };
}

/** R1: enquanto o lacre estiver rompido o vestígio não segue viagem nem é guardado. */
function exigirLacreIntacto(ativo) {
  if (ativo.lacreRompido === true) {
    throw erroCC(CODIGOS.LACRE_ROMPIDO, 'O lacre está rompido: resele o vestígio antes de transferi-lo ou guardá-lo.');
  }
}

function iniciarPericia(ativo, _payload, signerDid) {
  exigirCustodiante(ativo, signerDid);
  exigirTransicao(ativo.estado, E.EM_PERICIA);
  return { ...ativo, estado: E.EM_PERICIA, lacreRompido: true };
}

/** R1: só o custodiante, com o vestígio Periciado e o lacre rompido; o estado não muda. */
function resselarLacre(ativo, payload, signerDid) {
  exigirCustodiante(ativo, signerDid);
  if (ativo.estado !== E.PERICIADO || ativo.lacreRompido !== true) {
    throw erroCC(CODIGOS.TRANSICAO_INVALIDA, 'A reselagem exige o vestígio Periciado com o lacre rompido.');
  }
  return { ...ativo, hashLacre: payload.hashLacre, lacreRompido: false };
}

/**
 * RN05/RN13: o laudo nunca sobrescreve. A primeira emissão leva EmPericia -> Periciado; uma nova versão é outra
 * operação sobre o ativo já Periciado (o estado não muda) com `laudoVersao` MAIOR que a gravada e
 * `laudoAnteriorHash` igual ao hash do laudo vigente. Lacunas de versão são aceitas: uma emissão recusada pelo
 * ledger deixa a numeração do banco à frente, e o ledger só precisa recusar regressão e repetição.
 */
function emitirLaudo(ativo, payload, signerDid) {
  exigirCustodiante(ativo, signerDid);
  const novaVersao = ativo.estado === E.PERICIADO;
  if (!novaVersao) exigirTransicao(ativo.estado, E.PERICIADO);
  if (payload.hashVestigios !== hashDosVestigios(ativo.hashVestigio)) {
    throw erroCC(CODIGOS.LAUDO_VINCULO_INVALIDO, 'RN13: o laudo não está amarrado ao hash dos vestígios do ativo.');
  }
  const versaoVigente = ativo.laudoVersao ?? 0;
  if (payload.laudoVersao <= versaoVigente) {
    throw erroCC(CODIGOS.LAUDO_VERSAO_INVALIDA, `RN05: a versão do laudo deve ser maior que a vigente (${versaoVigente}).`);
  }
  if (payload.laudoAnteriorHash !== ativo.hashLaudo) {
    throw erroCC(CODIGOS.LAUDO_VERSAO_INVALIDA, 'RN05: laudoAnteriorHash deve ser o hash do laudo vigente.');
  }
  return { ...ativo, estado: E.PERICIADO, laudoVersao: payload.laudoVersao, hashLaudo: payload.hashLaudo };
}

function registrarGuarda(ativo, _payload, signerDid) {
  exigirCustodiante(ativo, signerDid);
  exigirTransicao(ativo.estado, E.ARMAZENADO);
  exigirLacreIntacto(ativo);
  return { ...ativo, estado: E.ARMAZENADO };
}

/** A solicitação pendente do ativo, conferida com o operationId informado. */
function exigirDestinacaoPendente(ativo, solicitacaoOperationId) {
  const pendente = ativo.destinacaoPendente;
  if (!pendente || pendente.operationId !== solicitacaoOperationId) {
    throw erroCC(CODIGOS.DESTINACAO_INEXISTENTE, 'Solicitação de destinação inexistente ou já respondida para este ativo.');
  }
  return pendente;
}

const semDestinacaoPendente = ({ destinacaoPendente, ...restante }) => restante;

function solicitarDestinacao(ativo, payload, signerDid, operationId) {
  exigirCustodiante(ativo, signerDid);
  exigirTransicao(ativo.estado, E.DESCARTADO);
  if (ativo.destinacaoPendente || ativo.destinacaoDeterminada) {
    throw erroCC(CODIGOS.DESTINACAO_PENDENTE, 'Já existe uma destinação solicitada ou determinada para este ativo.');
  }
  return {
    ...ativo,
    destinacaoPendente: {
      solicitanteDid: signerDid, operationId, tipo: payload.tipo, anexoSha256: payload.autorizacaoAnexoSha256,
    },
  };
}

/** RN16: quem solicitou não responde à própria solicitação. */
function exigirRespondenteDistinto(pendente, signerDid) {
  if (pendente.solicitanteDid === signerDid) {
    throw erroCC(CODIGOS.RN16_MESMO_ATOR, 'RN16: quem solicitou a destinação não pode aprová-la nem recusá-la.');
  }
}

/**
 * RN11: o registro digital é perpétuo; `Descartado` descreve o vestígio FÍSICO (descarte ou restituição). O ativo
 * continua no ledger com a decisão registrada e o custodiante que o guardava.
 */
function aprovarDestinacao(ativo, payload, signerDid) {
  const pendente = exigirDestinacaoPendente(ativo, payload.solicitacaoOperationId);
  exigirRespondenteDistinto(pendente, signerDid);
  exigirTransicao(ativo.estado, E.DESCARTADO);
  return {
    ...semDestinacaoPendente(ativo),
    estado: E.DESCARTADO,
    destinacao: {
      tipo: pendente.tipo, anexoSha256: pendente.anexoSha256, solicitanteDid: pendente.solicitanteDid,
      aprovadorDid: signerDid, solicitacaoOperationId: pendente.operationId,
    },
  };
}

/** A recusa só limpa a pendência: o estado não muda e a Central pode solicitar de novo. */
function recusarDestinacao(ativo, payload, signerDid) {
  const pendente = exigirDestinacaoPendente(ativo, payload.solicitacaoOperationId);
  exigirRespondenteDistinto(pendente, signerDid);
  return semDestinacaoPendente(ativo);
}

/** A determinação pendente do ativo, conferida com o operationId informado. */
function exigirDeterminacaoPendente(ativo, determinacaoOperationId) {
  const determinada = ativo.destinacaoDeterminada;
  if (!determinada || determinada.operationId !== determinacaoOperationId) {
    throw erroCC(CODIGOS.DESTINACAO_INEXISTENTE, 'Determinação de destinação inexistente, já executada ou revogada para este ativo.');
  }
  return determinada;
}

const semDestinacaoDeterminada = ({ destinacaoDeterminada, ...restante }) => restante;

/** A autoridade determina; o estado e o custodiante não mudam. Só um destino por vez (determinação ou solicitação antiga). */
function determinarDestinacao(ativo, payload, signerDid, operationId) {
  if (ativo.estado === E.DESCARTADO) {
    throw erroCC(CODIGOS.TRANSICAO_INVALIDA, 'O vestígio já foi destinado (Descartado).');
  }
  if (ativo.destinacaoPendente || ativo.destinacaoDeterminada) {
    throw erroCC(CODIGOS.DESTINACAO_PENDENTE, 'Já existe uma destinação solicitada ou determinada para este ativo.');
  }
  return {
    ...ativo,
    destinacaoDeterminada: {
      tipo: payload.tipo, anexoSha256: payload.decisaoAnexoSha256, determinanteDid: signerDid, operationId,
    },
  };
}

/**
 * RN11: o registro digital é perpétuo; `Descartado` descreve o vestígio FÍSICO. Só o custodiante (a Central) executa,
 * com o vestígio Armazenado, e RN16: quem executa não é quem determinou.
 */
function executarDestinacao(ativo, payload, signerDid) {
  exigirCustodiante(ativo, signerDid);
  const determinada = exigirDeterminacaoPendente(ativo, payload.determinacaoOperationId);
  if (determinada.determinanteDid === signerDid) {
    throw erroCC(CODIGOS.RN16_MESMO_ATOR, 'RN16: quem determinou a destinação não pode executá-la.');
  }
  exigirTransicao(ativo.estado, E.DESCARTADO);
  return {
    ...semDestinacaoDeterminada(ativo),
    estado: E.DESCARTADO,
    destinacao: {
      tipo: determinada.tipo, anexoSha256: determinada.anexoSha256, determinanteDid: determinada.determinanteDid, executorDid: signerDid,
      determinacaoOperationId: determinada.operationId, encerramentoHash: payload.encerramentoHash,
    },
  };
}

/** A revogação só limpa a determinação pendente: o estado não muda e a autoridade pode determinar de novo. */
function revogarDeterminacao(ativo, payload) {
  exigirDeterminacaoPendente(ativo, payload.determinacaoOperationId);
  return semDestinacaoDeterminada(ativo);
}

const EFEITOS = Object.freeze({
  DESTINACAO_DETERMINAR: determinarDestinacao,
  DESTINACAO_EXECUTAR: executarDestinacao,
  DESTINACAO_REVOGAR: revogarDeterminacao,
  DESTINACAO_SOLICITAR: solicitarDestinacao,
  DESTINACAO_APROVAR: aprovarDestinacao,
  DESTINACAO_RECUSAR: recusarDestinacao,
  REMESSA_CRIAR: criarRemessa,
  REMESSA_RECEBER: receberRemessa,
  REMESSA_RECUSAR: recusarRemessa,
  PERICIA_INICIAR: iniciarPericia,
  LACRE_RESSELAR: resselarLacre,
  LAUDO_EMITIR: emitirLaudo,
  GUARDA_REGISTRAR: registrarGuarda,
});

/** Próximo conteúdo do ASSET (sem seq e ultimoOperationHash, que o contrato acrescenta). Lança CC_* se a regra falha. */
function aplicarOperacao({ nomeDaOperacao, payload, ativo, signerDid, operationId }) {
  return EFEITOS[nomeDaOperacao](ativo, payload, signerDid, operationId);
}

module.exports = {
  ESTADOS_DO_VESTIGIO, TRANSICOES, OPERACOES, NOMES_DAS_OPERACOES, operacaoConhecida, validarPayload,
  TIPOS_DE_DESTINACAO, TIPOS_DE_DESTINACAO_DETERMINAVEIS, PERFIS_QUE_AUTORIZAM_DESTINACAO, aplicarOperacao, hashDosVestigios, estadoAposRecebimento, PADRAO_ASSET_REF, PADRAO_HASH_SHA256, PADRAO_DID,
};
