// Autoria: Lucas Barros Mota (2026)
// Regras do "backend simulado" sobre uma base em memória { db, ledger }.
// `db` representa o banco administrável (mutável por quem o administra);
// `ledger` representa o registro ancorado (só recebe hashes, nunca é reescrito).
// Sem DOM, armazenamento ou sessão: quem chama fornece ator e instante.
import { ESTADOS, transitar, estadoAposRecusa, estadoAposRecebimento, ehEntradaInicial } from '../domain/estados.js';
import {
  dadosAncoraveis, gerarRotulos, exigirAprovadorDistinto, lacresConferem, TIPOS_DE_DESTINACAO, MOTIVOS_DE_RECUSA,
  TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO, ROTULO_DO_MOTIVO_DE_RECUSA, LIMITE_DO_DETALHAMENTO_DA_RECUSA,
} from '../domain/vestigio.js';
import { sha256DeObjeto, sha256Hex, jsonCanonico } from '../crypto/hash.js';
import {
  pode, podeUsuario, sujeitoAVinculo, decisaoDeDestinacao, decisaoDeRevogacao, perfisDeDestinoDe, CARGOS, TIPOS_DE_PROCEDIMENTO, ROTULO_PROCEDIMENTO,
} from '../policy.js';
import { interpretarNumeroDoProcedimento, normalizarNomeDaOperacao, LIMITE_DO_NOME_DA_OPERACAO } from '../domain/procedimento.js';
import { errosDaSaida, saidaNormalizada, errosDaChegada, chegadaNormalizada } from '../domain/transporte.js';
import { normalizarAtributos, camposDoTipo } from '../domain/atributos.js';

const HASH_INICIAL = '0'.repeat(64);
const JUSTIFICATIVA_MINIMA = 10;

export const TIPOS_EVENTO = Object.freeze({
  TRANSFERIR: 'transferir',
  RECEBER: 'receber',
  RECUSAR: 'recusar',
  INICIAR_PERICIA: 'iniciarPericia',
  RESSELAR: 'resselar',
  EMITIR_LAUDO: 'emitirLaudo',
  ARMAZENAR: 'armazenar',
  DETERMINAR_DESTINACAO: 'determinarDestinacao',
  EXECUTAR_DESTINACAO: 'executarDestinacao',
  REVOGAR_DETERMINACAO: 'revogarDeterminacao',
});

export const hashDoVestigio = (vestigio) => sha256DeObjeto(dadosAncoraveis(vestigio));

/** Só o hash dos atributos é "ancorado" (como no ledger real); sem atributos não há hash. */
const hashDosAtributos = (atributos) => (atributos ? sha256DeObjeto(atributos) : Promise.resolve(null));

/** Valida os atributos do tipo (mesmas regras da API) e devolve o objeto normalizado, ou null quando não há atributos. */
function atributosValidos(tipo, entrada) {
  const { atributos, erros } = normalizarAtributos(tipo, entrada);
  const chaves = Object.keys(erros);
  const rotuloDe = (chave) => camposDoTipo(tipo).find((campo) => campo.chave === chave)?.rotulo ?? chave;
  exigir(chaves.length === 0, `Atributos do vestígio inválidos. ${chaves.map((chave) => `${rotuloDe(chave)}: ${erros[chave]}`).join(' ')}`);
  return atributos;
}

const hashDoEvento = (evento) =>
  sha256DeObjeto({
    vestigioId: evento.vestigioId, seq: evento.seq, tipo: evento.tipo, de: evento.de, para: evento.para,
    autorId: evento.autorId, em: evento.em, detalhes: evento.detalhes, hashAnterior: evento.hashAnterior,
  });

const lacreVigenteDe = (vestigio) => vestigio.lacreVigente ?? vestigio.lacre;

/** R1: com o lacre rompido o vestígio não segue viagem nem é guardado; o Perito precisa resselá-lo. */
function exigirLacreIntacto(vestigio) {
  exigir(!vestigio.lacreRompido, 'O lacre está rompido: o Perito precisa resselar o vestígio antes de transferi-lo ou guardá-lo.');
}

function exigir(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
}

function exigirAcao(ator, acao) {
  exigir(podeUsuario(ator, acao), 'Seu perfil não tem permissão para esta ação.');
}

const NAO_ENCONTRADO = 'Vestígio não encontrado.';

/** Vínculo vigente (não revogado e não vencido) do usuário ao procedimento. O mock não grava o log RN-T10 (só a API real). */
export function temVinculoVigente(base, usuarioId, processoId, em) {
  return (base.db.vinculos ?? []).some((v) => v.usuarioId === usuarioId && v.processoId === processoId && !v.revogadoEm
    && (!v.validaAte || Date.parse(v.validaAte) > Date.parse(em)));
}

/** Quem é sujeito a vínculo só enxerga o procedimento vinculado; os demais perfis enxergam todos. */
export const processoVisivel = (base, ator, processoId, em) => !sujeitoAVinculo(ator) || temVinculoVigente(base, ator.id, processoId, em);

export const tipoDoProcedimento = (base, processoId) => base.db.processos.find((p) => p.id === processoId)?.tipo ?? null;

const nomeDoUsuario = (base, id) => base.db.usuarios.find((u) => u.id === id)?.nome ?? null;

/**
 * O vestígio como a API o devolve: com o procedimento (número, nome e tipo), o nome do responsável, a marca persistente de
 * não conformidade e os nomes da remessa em trânsito (os nomes vêm do servidor; a tela não resolve ids).
 */
export function paraRespostaDoVestigio(base, vestigio) {
  const procedimento = base.db.processos.find((p) => p.id === vestigio.processoId);
  return {
    ...vestigio,
    procedimentoNumero: procedimento?.numero ?? null,
    procedimentoNome: procedimento?.nomeOperacao ?? null,
    procedimentoTipo: procedimento?.tipo ?? null,
    responsavelNome: nomeDoUsuario(base, vestigio.responsavelId),
    custodiaComprometida: vestigio.custodiaComprometida === true,
    transferencia: vestigio.transferencia
      ? { ...vestigio.transferencia, origemNome: nomeDoUsuario(base, vestigio.transferencia.origemId), destinoNome: nomeDoUsuario(base, vestigio.transferencia.destinoId) }
      : null,
  };
}

/** Vestígio visível ao ator; fora do vínculo a resposta é a mesma do inexistente (como a API). */
export function obterVisivel(base, vestigioId, ator, em) {
  const vestigio = base.db.vestigios.find((v) => v.id === vestigioId);
  exigir(vestigio && processoVisivel(base, ator, vestigio.processoId, em), NAO_ENCONTRADO);
  return vestigio;
}

/**
 * Trava final de quem determina a destinação, por cargo, tipo do procedimento e tipo da destinação (a API aplica a mesma regra).
 */
function exigirCargoQueDetermina(base, vestigio, ator, tipoDestinacao) {
  const decisao = decisaoDeDestinacao(ator, tipoDoProcedimento(base, vestigio.processoId), tipoDestinacao);
  exigir(decisao.permitido, decisao.mensagem);
}

const PADRAO_SHA256 = /^[0-9a-f]{64}$/;

/** `{ nome, tamanho, sha256 }` bem formado (mesma conferência do servidor para um anexo). */
const descricaoDeArquivoValida = (arquivo) => Boolean(arquivo) && PADRAO_SHA256.test(arquivo.sha256 ?? '')
  && Number.isSafeInteger(arquivo.tamanho) && arquivo.tamanho > 0 && typeof arquivo.nome === 'string' && arquivo.nome.trim().length > 0;

function exigirTexto(valor, campo) {
  exigir(typeof valor === 'string' && valor.trim().length > 0, `Informe ${campo}.`);
}

/** O número do lacre é único (cadastro ou reselagem), sem diferenciar caixa nem espaços nas pontas. */
function exigirLacreLivre(base, numero) {
  const usado = base.db.vestigios.some((v) => [v.lacre, lacreVigenteDe(v)].some((existente) => lacresConferem(existente, numero)));
  exigir(!usado, 'Já existe vestígio com este número de lacre.');
}

function obter(base, vestigioId) {
  const vestigio = base.db.vestigios.find((v) => v.id === vestigioId);
  exigir(vestigio, NAO_ENCONTRADO);
  return vestigio;
}

async function anexarEvento(base, vestigio, { tipo, de, para, ator, detalhes = {}, em }) {
  const eventos = base.db.eventos[vestigio.id] ?? (base.db.eventos[vestigio.id] = []);
  const evento = {
    vestigioId: vestigio.id, seq: eventos.length + 1, tipo, de, para,
    autorId: ator.id, autorNome: ator.nome, autorPerfil: ator.perfil, em, detalhes,
    hashAnterior: eventos.at(-1)?.hash ?? HASH_INICIAL, simulado: true,
  };
  evento.hash = await hashDoEvento(evento);
  // Recibo SIMULADO (não entra no hash do evento): o comprovante mostra txId e bloco como o modo api, rotulados como simulados.
  evento.txId = `sim-${evento.hash.slice(0, 12)}`;
  evento.bloco = eventos.length + 1;
  eventos.push(evento);
  base.ledger[vestigio.id].eventos.push(evento.hash);
  return evento;
}

export async function criarVestigio(base, entrada, ator, em) {
  exigirAcao(ator, 'cadastrar');
  const { processoId, tipo, descricao, lacre, localColeta, dataHoraColeta, anexo = null, hashVestigio } = entrada;
  exigir(base.db.processos.some((p) => p.id === processoId) && processoVisivel(base, ator, processoId, em), 'Selecione um processo válido.');
  exigirTexto(tipo, 'o tipo do vestígio');
  exigirTexto(descricao, 'a descrição');
  exigirTexto(lacre, 'o número do lacre');
  exigirTexto(localColeta, 'o local da coleta');
  exigir(Number.isFinite(Date.parse(dataHoraColeta)) && Date.parse(dataHoraColeta) <= Date.parse(em), 'Informe a data e hora da coleta, sem data futura.');
  exigirLacreLivre(base, lacre);
  const atributos = atributosValidos(tipo.trim(), entrada.atributos);

  const rotulos = gerarRotulos(base.db.vestigios, processoId, new Date(em).getFullYear());
  const vestigio = {
    id: `v-${String(base.db.vestigios.length + 1).padStart(3, '0')}`,
    ...rotulos, processoId, tipo: tipo.trim(), descricao: descricao.trim(), lacre: lacre.trim().toUpperCase(), lacreVigente: lacre.trim().toUpperCase(), lacreRompido: false, anexo, atributos,
    localColeta: localColeta.trim(), dataHoraColeta: new Date(dataHoraColeta).toISOString(),
    estado: ESTADOS.RECONHECIDO, responsavelId: ator.id, transferencia: null, custodiaComprometida: false,
    criadoPor: ator.id, criadoEm: em, simulado: true,
  };
  const hashCalculado = await hashDoVestigio(vestigio);
  exigir(hashCalculado === hashVestigio, 'O hash informado não corresponde aos dados do vestígio.');

  base.db.vestigios.push(vestigio);
  base.ledger[vestigio.id] = {
    hashVestigio: hashCalculado, atributosHash: await hashDosAtributos(atributos), eventos: [], ancoradoEm: em, txId: `sim-${hashCalculado.slice(0, 12)}`,
  };
  vestigio.estado = transitar(ESTADOS.RECONHECIDO, ESTADOS.COLETADO);
  await anexarEvento(base, vestigio, { tipo: 'cadastro', de: ESTADOS.RECONHECIDO, para: ESTADOS.COLETADO, ator, em, detalhes: { hashVestigio: hashCalculado } });
  return vestigio;
}

// R-08: procedimento pelo número (mesma semântica de POST /api/processos). O mock não grava a trilha (CONSULTA_EXTERNA, PROCEDIMENTO_CRIADO).

const SITUACAO_ATIVA = 'ATIVO';
const erroComCodigo = (mensagem, codigo) => Object.assign(new Error(mensagem), { codigo });
const tipoNaFrase = (tipo) => (tipo === TIPOS_DE_PROCEDIMENTO.PIC ? 'PIC' : (ROTULO_PROCEDIMENTO[tipo] ?? tipo).toLowerCase());
const paraProcedimentoDaResposta = ({ id, numero, tipo, nomeOperacao }) => ({ id, numero, tipo, nomeOperacao: nomeOperacao ?? null });

function pedidoDeProcedimentoValido({ numero, tipo, nomeOperacao } = {}) {
  exigir(Object.values(TIPOS_DE_PROCEDIMENTO).includes(tipo), 'Selecione o tipo do procedimento.');
  const nome = normalizarNomeDaOperacao(nomeOperacao);
  exigir(nome !== undefined && (!nome || nome.length <= LIMITE_DO_NOME_DA_OPERACAO), `O nome da operação deve ter até ${LIMITE_DO_NOME_DA_OPERACAO} caracteres.`);
  const interpretacao = interpretarNumeroDoProcedimento(numero);
  exigir(interpretacao.chavesDeBusca.length > 0, 'Informe o número do procedimento.');
  return { ...interpretacao, tipo, nomeOperacao: nome };
}

const procedimentoPeloNumero = (base, chaves) => {
  const procurados = chaves.map((chave) => chave.toUpperCase());
  return base.db.processos.find((p) => procurados.includes(p.numero.toUpperCase())) ?? null;
};

function reaproveitarProcedimento(base, existente, pedido, ator, em) {
  if (sujeitoAVinculo(ator) && !temVinculoVigente(base, ator.id, existente.id, em)) {
    throw erroComCodigo('Este número já está registrado e você não tem vínculo com ele. Peça o vínculo ao administrador.', 'PROCEDIMENTO_SEM_VINCULO');
  }
  if ((existente.situacao ?? SITUACAO_ATIVA) !== SITUACAO_ATIVA) {
    throw erroComCodigo(`O procedimento ${existente.numero} não está ativo e não recebe novos vestígios.`, 'PROCEDIMENTO_INATIVO');
  }
  if (existente.tipo !== pedido.tipo) {
    throw erroComCodigo(`O número ${existente.numero} já está registrado como ${tipoNaFrase(existente.tipo)}.`, 'PROCEDIMENTO_TIPO_DIVERGENTE');
  }
  return { processo: paraProcedimentoDaResposta(existente), criado: false, avisos: pedido.avisos };
}

/** D2 do R-08: o termo de registro (JSON canônico) justifica o vínculo de criação; o mock guarda só nome, tamanho e hash, como a API. */
async function vinculoDeCriacao(base, processo, ator, em) {
  const termo = jsonCanonico({
    documento: 'TERMO_DE_REGISTRO_DE_PROCEDIMENTO', versao: 1, processoId: processo.id, numero: processo.numero, tipo: processo.tipo, intervenienteId: ator.id, registradoEm: em,
  });
  const vinculos = (base.db.vinculos ??= []);
  vinculos.push({
    id: `vn-${vinculos.length + 1}`, usuarioId: ator.id, processoId: processo.id, validaAte: null, concedidoPorId: ator.id, concedidoEm: em, revogadoEm: null,
    documento: { tipo: 'OUTRO', numero: null, nome: `termo-registro-procedimento-${processo.id}.json`, tamanho: new TextEncoder().encode(termo).length, sha256: await sha256Hex(termo) },
  });
}

function proximoIdDeProcedimento(base) {
  let sequencial = base.db.processos.length + 1;
  while (base.db.processos.some((p) => p.id === `proc-${sequencial}`)) sequencial += 1;
  return `proc-${sequencial}`;
}

/** Cria ou reaproveita o procedimento pelo número. -> { processo: { id, numero, tipo, nomeOperacao }, criado, avisos } */
export async function garantirProcedimento(base, entrada, ator, em) {
  exigirAcao(ator, 'cadastrar');
  const pedido = pedidoDeProcedimentoValido(entrada);
  const existente = procedimentoPeloNumero(base, pedido.chavesDeBusca);
  if (existente) return reaproveitarProcedimento(base, existente, pedido, ator, em);
  exigir(pedido.formatoValido, 'Número do procedimento inválido: use letras, dígitos, espaço, ponto, barra ou hífen (de 3 a 40 caracteres, com ao menos um dígito).');
  const processo = { id: proximoIdDeProcedimento(base), numero: pedido.numero, tipo: pedido.tipo, nomeOperacao: pedido.nomeOperacao, situacao: SITUACAO_ATIVA };
  base.db.processos.push(processo);
  if (sujeitoAVinculo(ator)) await vinculoDeCriacao(base, processo, ator, em);
  return { processo: paraProcedimentoDaResposta(processo), criado: true, avisos: pedido.avisos };
}

const comandos = {
  async [TIPOS_EVENTO.TRANSFERIR](base, vestigio, ator, { destinoId, transporte }, em) {
    exigirAcao(ator, 'movimentar');
    exigir(vestigio.responsavelId === ator.id, 'Só o responsável pela custódia pode transferir o vestígio.');
    exigirLacreIntacto(vestigio);
    const destino = base.db.usuarios.find((u) => u.id === destinoId);
    exigir(destino, 'Selecione o destinatário.');
    exigir(destino.id !== ator.id, 'O destino deve ser diferente da origem.');
    exigir(pode(destino.perfil, 'receber'), 'O destinatário precisa ter perfil de recebimento.');
    exigir(perfisDeDestinoDe(ator).includes(destino.perfil), 'Este perfil só envia à Central de Custódia.');
    const novoEstado = transitar(vestigio.estado, ESTADOS.EM_TRANSPORTE);
    const transferencia = { origemId: ator.id, destinoId, registradaPor: ator.id, em, estadoAnterior: vestigio.estado };
    if (transporte !== undefined) exigir(Object.keys(errosDaSaida(transporte, Date.parse(em))).length === 0, 'Dados de transporte inválidos.');
    const detalhes = { origemId: ator.id, destinoId, ...(transporte ? { transporte: saidaNormalizada(transporte) } : {}) };
    return { novoEstado, transferencia, detalhes };
  },

  async [TIPOS_EVENTO.RECEBER](base, vestigio, ator, { lacreInformado, transporte }, em) {
    const { transferencia } = exigirTransferenciaParaMim(vestigio, ator);
    exigirTexto(lacreInformado, 'o número do lacre conferido');
    if (transporte !== undefined) {
      exigir(typeof transporte.condicoesAdequadas === 'boolean' && typeof transporte.houveIntercorrencia === 'boolean'
        && Object.keys(errosDaChegada(transporte, Date.parse(em))).length === 0, 'Dados de chegada inválidos.');
    }
    const lacreConfere = lacresConferem(lacreVigenteDe(vestigio), lacreInformado);
    exigir(lacreConfere || !ehEntradaInicial(transferencia.estadoAnterior),
      'O lacre não confere com o registrado. Na chegada inicial o recebimento não pode prosseguir: recuse a remessa.');
    const novoEstado = transitar(vestigio.estado, estadoAposRecebimento(transferencia.estadoAnterior, lacreConfere, vestigio.custodiaComprometida === true));
    const detalhes = { origemId: transferencia.origemId, lacreConferido: lacreConfere, ...(transporte ? { transporte: chegadaNormalizada(transporte) } : {}) };
    // RN21: divergência fica registrada e não é revertida silenciosamente.
    if (!lacreConfere) Object.assign(detalhes, { lacreEsperado: lacreVigenteDe(vestigio), lacreInformado: lacreInformado.trim() });
    return { novoEstado, responsavelId: ator.id, transferencia: null, detalhes };
  },

  // T-04: recusa com ao menos um motivo da lista e detalhamento livre opcional (a API grava o hash de { motivos, detalhamento }).
  async [TIPOS_EVENTO.RECUSAR](base, vestigio, ator, { motivos, detalhamento }) {
    const { transferencia } = exigirTransferenciaParaMim(vestigio, ator);
    exigir(Array.isArray(motivos) && motivos.length > 0 && motivos.every((m) => MOTIVOS_DE_RECUSA.includes(m)), 'Informe ao menos um motivo da recusa, entre os motivos oferecidos.');
    exigir(detalhamento === undefined || detalhamento === null || (typeof detalhamento === 'string' && detalhamento.length <= LIMITE_DO_DETALHAMENTO_DA_RECUSA),
      `O detalhamento da recusa deve ter até ${LIMITE_DO_DETALHAMENTO_DA_RECUSA} caracteres.`);
    const unicos = [...new Set(motivos)].sort();
    return {
      novoEstado: estadoAposRecusa(transferencia.estadoAnterior), responsavelId: transferencia.origemId, transferencia: null,
      detalhes: { motivos: unicos.map((m) => ROTULO_DO_MOTIVO_DE_RECUSA[m]), justificativa: detalhamento?.trim() || null, origemId: transferencia.origemId },
    };
  },

  // R1: iniciar a perícia ROMPE o lacre; a justificativa (mín. 10 caracteres) fica na linha do tempo.
  async [TIPOS_EVENTO.INICIAR_PERICIA](base, vestigio, ator, { justificativa }) {
    exigirAcao(ator, 'iniciarPericia');
    exigirResponsavel(vestigio, ator);
    const novoEstado = transitar(vestigio.estado, ESTADOS.EM_PERICIA);
    exigir(typeof justificativa === 'string' && justificativa.trim().length >= JUSTIFICATIVA_MINIMA,
      `Informe a justificativa do rompimento do lacre com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
    return { novoEstado, lacreRompido: true, detalhes: { lacreRompido: true, justificativa: justificativa.trim() } };
  },

  // R1: o Perito reseala o vestígio periciado com um número de lacre novo; o estado não muda.
  async [TIPOS_EVENTO.RESSELAR](base, vestigio, ator, { novoLacre }) {
    exigirAcao(ator, 'resselar');
    exigirResponsavel(vestigio, ator);
    exigir(vestigio.estado === ESTADOS.PERICIADO && vestigio.lacreRompido, 'A reselagem exige o vestígio Periciado com o lacre rompido.');
    exigirTexto(novoLacre, 'o número do novo lacre');
    exigirLacreLivre(base, novoLacre);
    return { novoEstado: vestigio.estado, lacreVigente: novoLacre.trim().toUpperCase(), lacreRompido: false, detalhes: { lacreRompido: false } };
  },

  // RN05: a primeira emissão leva EmPericia a Periciado; uma nova versão (vestígio já Periciado) acrescenta outra versão
  // sem mudar o estado e sem sobrescrever a anterior (mesma regra do chaincode e da API).
  // O laudo é um PDF: `laudo` traz só os metadados ({ nome, tamanho, sha256 }); o arquivo não é guardado no modo simulado.
  async [TIPOS_EVENTO.EMITIR_LAUDO](base, vestigio, ator, { laudo: arquivo }, em) {
    exigirAcao(ator, 'emitirLaudo');
    exigirResponsavel(vestigio, ator);
    exigir(descricaoDeArquivoValida(arquivo), 'Escolha o arquivo PDF do laudo.');
    const novoEstado = vestigio.estado === ESTADOS.PERICIADO ? ESTADOS.PERICIADO : transitar(vestigio.estado, ESTADOS.PERICIADO);
    const anteriores = base.db.laudos?.[vestigio.id] ?? [];
    exigir(anteriores.at(-1)?.hashLaudo !== arquivo.sha256, 'Este arquivo já é o laudo vigente. Envie o PDF corrigido para emitir uma nova versão.');
    const laudo = {
      versao: anteriores.length + 1, hashLaudo: arquivo.sha256, conteudo: null,
      arquivo: { nome: arquivo.nome, tamanho: arquivo.tamanho }, emitidoEm: em,
    };
    return { novoEstado, laudo, detalhes: { laudoVersao: laudo.versao } };
  },

  async [TIPOS_EVENTO.ARMAZENAR](base, vestigio, ator) {
    exigirAcao(ator, 'armazenar');
    exigirResponsavel(vestigio, ator);
    exigirLacreIntacto(vestigio);
    return { novoEstado: transitar(vestigio.estado, ESTADOS.ARMAZENADO), detalhes: {} };
  },

  // Destinação em três atos. 1) A autoridade DETERMINA (juiz em qualquer procedimento; delegado só a devolução, só em inquérito),
  // anexando a decisão (o mock guarda só nome, tamanho e hash, como a API). O estado e o responsável não mudam.
  async [TIPOS_EVENTO.DETERMINAR_DESTINACAO](base, vestigio, ator, { tipoDestinacao, anexo, numeroDocumentoDecisao, observacao }, em) {
    exigirAcao(ator, 'autorizarDestinacao');
    exigirCargoQueDetermina(base, vestigio, ator, tipoDestinacao);
    exigir(tipoDestinacao !== 'GUARDA_CONTRAPROVA', 'A guarda da contraprova está disponível na etapa 2.');
    exigir(TIPOS_DE_DESTINACAO.includes(tipoDestinacao), 'Escolha o tipo de destinação.');
    exigir(vestigio.estado !== ESTADOS.DESCARTADO, 'Este vestígio já foi destinado.');
    exigir(!vestigio.destinacao, 'Já existe uma destinação determinada para este vestígio.');
    exigir(anexo?.sha256 && anexo.nome, 'Anexe a decisão que determina a destinação.');
    exigir(tipoDestinacao !== TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO || observacao?.trim(), 'Descreva a destinação em "outros" na observação.');
    const destinacao = {
      id: `d-${base.db.vestigios.indexOf(vestigio) + 1}-${(base.db.eventos[vestigio.id]?.length ?? 0) + 1}`,
      fluxo: 'DETERMINACAO', tipo: tipoDestinacao, situacao: 'DETERMINADA', observacao: observacao?.trim() || null, solicitanteId: null,
      anexo: { nome: anexo.nome, tamanho: anexo.tamanho, sha256: anexo.sha256 },
      determinante: { id: ator.id, nome: ator.nome, cargo: ator.cargo ?? null }, determinadaEm: em,
      numeroDocumentoDecisao: numeroDocumentoDecisao?.trim() || null,
      executor: null, dataHoraEncerramento: null, recibo: null, encerramentoHash: null,
      numeroDocumentoEncerramento: null, localDestinacao: null, executadaEm: null, responsavel: null,
    };
    return { novoEstado: vestigio.estado, destinacao, detalhes: { tipoDestinacao, anexoSha256: anexo.sha256 } };
  },

  // 2) A Central custodiante EXECUTA com o vestígio Armazenado (RN16: não é quem determinou). A matrícula é a do executor na
  // sessão. O vestígio físico vai a Descartado; o registro digital permanece (RN11).
  async [TIPOS_EVENTO.EXECUTAR_DESTINACAO](base, vestigio, ator, { numeroDocumentoEncerramento, localDestinacao, dataHoraEncerramento, recibo }, em) {
    exigirAcao(ator, 'executarDestinacao');
    exigirResponsavel(vestigio, ator);
    const destinacao = exigirDeterminacaoAguardando(vestigio);
    exigir(destinacao.determinante.id !== ator.id, 'RN16: quem determinou a destinação não pode executá-la.');
    const novoEstado = transitar(vestigio.estado, ESTADOS.DESCARTADO);
    exigirTexto(numeroDocumentoEncerramento, 'o número do documento de encerramento');
    exigirTexto(localDestinacao, 'o local da destinação');
    const instante = dataHoraEncerramento ? Date.parse(dataHoraEncerramento) : Date.parse(em);
    exigir(Number.isFinite(instante) && instante <= Date.parse(em), 'A data e hora do encerramento não pode ser futura.');
    exigir(instante >= Date.parse(destinacao.determinadaEm), 'A data e hora do encerramento não pode ser anterior à determinação.');
    const encerradaEm = new Date(instante).toISOString();
    return {
      novoEstado,
      destinacao: {
        ...destinacao, situacao: 'EXECUTADA', numeroDocumentoEncerramento: numeroDocumentoEncerramento.trim(), localDestinacao: localDestinacao.trim(),
        dataHoraEncerramento: encerradaEm, executadaEm: encerradaEm, recibo: recibo ? { nome: recibo.nome, tamanho: recibo.tamanho, sha256: recibo.sha256 } : null,
        executor: { nome: ator.nome, perfil: ator.perfil, matricula: ator.matricula ?? null },
      },
      detalhes: { tipoDestinacao: destinacao.tipo, anexoSha256: destinacao.anexo.sha256 },
    };
  },

  // 3) O magistrado REVOGA qualquer determinação e o delegado só a própria, enquanto não executada; a destinação some e pode ser
  // determinada de novo.
  async [TIPOS_EVENTO.REVOGAR_DETERMINACAO](base, vestigio, ator, { justificativa }) {
    exigirAcao(ator, 'autorizarDestinacao');
    exigir(ator.cargo === CARGOS.JUIZ || ator.cargo === CARGOS.DELEGADO, decisaoDeRevogacao(ator).mensagem);
    const determinacao = exigirDeterminacaoAguardando(vestigio);
    const decisao = decisaoDeRevogacao(ator, determinacao.determinante);
    exigir(decisao.permitido, decisao.mensagem);
    exigir(typeof justificativa === 'string' && justificativa.trim().length >= JUSTIFICATIVA_MINIMA, `Informe a justificativa da revogação com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
    return { novoEstado: vestigio.estado, destinacao: null, detalhes: { justificativa: justificativa.trim() } };
  },
};

function exigirTransferenciaParaMim(vestigio, ator) {
  exigir(pode(ator.perfil, 'receber'), 'Seu perfil não tem permissão para esta ação.');
  exigir(vestigio.estado === ESTADOS.EM_TRANSPORTE && vestigio.transferencia, 'Este vestígio não está em trânsito.');
  exigir(vestigio.transferencia.destinoId === ator.id, 'Este vestígio foi enviado a outro responsável.');
  exigirAprovadorDistinto(vestigio.transferencia.registradaPor, ator.id);
  return vestigio;
}

/** T-04: confere o lacre ANTES de registrar o recebimento, sem gravar nada. Devolve só o booleano, como a API. */
export function conferirLacreDaRemessa(base, vestigioId, lacreInformado, ator) {
  const vestigio = obter(base, vestigioId);
  exigirTransferenciaParaMim(vestigio, ator);
  exigirTexto(lacreInformado, 'o número do lacre conferido');
  const confere = lacresConferem(lacreVigenteDe(vestigio), lacreInformado);
  return { confere, podeProsseguir: confere || !ehEntradaInicial(vestigio.transferencia.estadoAnterior) };
}

function exigirDeterminacaoAguardando(vestigio) {
  exigir(vestigio.destinacao?.fluxo === 'DETERMINACAO' && vestigio.destinacao.situacao === 'DETERMINADA', 'Não há destinação determinada aguardando execução.');
  return vestigio.destinacao;
}

function exigirResponsavel(vestigio, ator) {
  exigir(vestigio.responsavelId === ator.id, 'Só o responsável pela custódia pode executar esta ação.');
}

export async function aplicarEvento(base, { vestigioId, tipo, ...parametros }, ator, em) {
  const vestigio = obterVisivel(base, vestigioId, ator, em);
  const comando = comandos[tipo];
  exigir(comando, `Evento desconhecido: ${tipo}`);
  const de = vestigio.estado;
  const resultado = await comando(base, vestigio, ator, parametros, em);

  // R-06: a marca de não conformidade nunca é removida (mesma regra do chaincode).
  if (de === ESTADOS.CUSTODIA_COMPROMETIDA || resultado.novoEstado === ESTADOS.CUSTODIA_COMPROMETIDA) vestigio.custodiaComprometida = true;
  vestigio.estado = resultado.novoEstado;
  if ('responsavelId' in resultado) vestigio.responsavelId = resultado.responsavelId;
  if ('transferencia' in resultado) vestigio.transferencia = resultado.transferencia;
  if ('destinacao' in resultado) vestigio.destinacao = resultado.destinacao;
  if ('lacreRompido' in resultado) vestigio.lacreRompido = resultado.lacreRompido;
  if ('lacreVigente' in resultado) vestigio.lacreVigente = resultado.lacreVigente;
  if (resultado.laudo) {
    const laudos = (base.db.laudos ??= {});
    laudos[vestigio.id] = [...(laudos[vestigio.id] ?? []), resultado.laudo];
    vestigio.laudoVigente = {
      versao: resultado.laudo.versao, hashLaudo: resultado.laudo.hashLaudo, emitidoEm: resultado.laudo.emitidoEm, arquivo: resultado.laudo.arquivo,
    };
  }
  return anexarEvento(base, vestigio, { tipo, de, para: resultado.novoEstado, ator, detalhes: resultado.detalhes, em });
}

export async function verificar(base, vestigioId) {
  const vestigio = obter(base, vestigioId);
  const ancorado = base.ledger[vestigioId];
  const hashRecalculado = await hashDoVestigio(vestigio);
  const eventos = base.db.eventos[vestigioId] ?? [];

  let hashAnterior = HASH_INICIAL;
  const resultadoEventos = [];
  for (const [i, evento] of eventos.entries()) {
    const recalculado = await hashDoEvento({ ...evento, hashAnterior });
    resultadoEventos.push({ seq: evento.seq, ok: recalculado === ancorado.eventos[i] });
    hashAnterior = recalculado;
  }
  const eventosIntegros = resultadoEventos.every((e) => e.ok) && eventos.length === ancorado.eventos.length;
  const atributosIntegros = (await hashDosAtributos(vestigio.atributos ?? null)) === (ancorado.atributosHash ?? null);
  return {
    vestigioId, simulado: true, integro: hashRecalculado === ancorado.hashVestigio && eventosIntegros && atributosIntegros,
    hashRegistrado: ancorado.hashVestigio, hashRecalculado, eventos: resultadoEventos,
    ancoradoEm: ancorado.ancoradoEm, txId: ancorado.txId,
  };
}

/** DP-7: versões do laudo (a mais nova é a vigente). Só quem verifica lê; o mock guarda só os metadados do PDF (`arquivo`), como a API. */
export function listarLaudosDoVestigio(base, vestigioId, ator) {
  exigirAcao(ator, 'verificar');
  obterVisivel(base, vestigioId, ator, new Date().toISOString());
  const laudos = base.db.laudos?.[vestigioId] ?? [];
  return laudos.map((l, i) => ({ ...l, vigente: i === laudos.length - 1 }));
}

/** T-08: as partes cruas de um comprovante, lidas da base (a composição é de relatorios.js, igual à do modo api). */
export async function reunirPartesDoComprovante(base, vestigioId, ator) {
  exigirAcao(ator, 'gerarRelatorio');
  const vestigio = obterVisivel(base, vestigioId, ator, new Date().toISOString());
  return {
    vestigio,
    processo: base.db.processos.find((p) => p.id === vestigio.processoId),
    eventos: base.db.eventos[vestigioId] ?? [],
    integridade: await verificar(base, vestigioId),
    laudos: listarLaudosDoVestigio(base, vestigioId, ator),
  };
}

/** Simula um administrador de banco alterando o dado sem passar pelo ledger. */
export function adulterarNoBanco(base, vestigioId) {
  const vestigio = obter(base, vestigioId);
  vestigio.descricao = `${vestigio.descricao} (alterada diretamente no banco)`;
  return vestigio;
}
