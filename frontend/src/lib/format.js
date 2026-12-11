// Autoria: Lucas Barros Mota (2026)
import { CONSULTAS } from './domain/consultas.js';
import { ROTULO_PROCEDIMENTO } from './policy.js';

const formatadorDataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const formatarDataHora = (iso) => formatadorDataHora.format(new Date(iso));

export const truncarHash = (hash, inicio = 8, fim = 8) =>
  hash.length <= inicio + fim + 1 ? hash : `${hash.slice(0, inicio)}…${hash.slice(-fim)}`;

export const formatarTamanho = (bytes) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

export const ROTULO_EVENTO = Object.freeze({
  cadastro: 'Cadastro e coleta',
  transferir: 'Transferência registrada',
  receber: 'Recebimento',
  recusar: 'Recusa de recebimento',
  iniciarPericia: 'Início da perícia (lacre rompido)',
  emitirLaudo: 'Laudo emitido',
  resselar: 'Vestígio resselado',
  armazenar: 'Armazenamento',
  determinarDestinacao: 'Destinação determinada',
  executarDestinacao: 'Destinação executada',
  revogarDeterminacao: 'Determinação de destinação revogada',
  // Fluxo anterior (só em registros antigos).
  solicitarDestinacao: 'Destinação solicitada',
  aprovarDestinacao: 'Destinação aprovada',
  recusarDestinacao: 'Destinação recusada',
});

export const ROTULO_DESTINACAO = Object.freeze({
  TRANSFERENCIA_DEFINITIVA: 'Transferência definitiva',
  DESCARTE: 'Descarte',
  ANALISE_DESTRUTIVA: 'Análise destrutiva',
  DEVOLUCAO_INTERESSADO: 'Devolução ao interessado',
  OUTROS: 'Outros',
  RESTITUICAO: 'Devolução ao interessado (anterior)',
});

export const rotuloEvento = (tipo) => ROTULO_EVENTO[tipo] ?? tipo;

/** Situação da ancoragem do cadastro no ledger (RF53): só o modo api a informa. */
export const ROTULO_ANCORAGEM = Object.freeze({
  ANCORADO: 'Ledger',
  PENDENTE: 'Ancoragem pendente',
  FALHA: 'Ancoragem falhou',
});

export const rotuloAncoragem = (ancoragem) => ROTULO_ANCORAGEM[ancoragem] ?? ROTULO_ANCORAGEM.ANCORADO;

/** Carimbo em UTC para documentos impressos ("2026-10-01 10:00:00 UTC"), sem depender do fuso do navegador. */
export const formatarUtc = (iso) => `${new Date(iso).toISOString().slice(0, 19).replace('T', ' ')} UTC`;

/** Resultado do verificador nos relatórios (T-08): rótulo, ícone e tom (nunca só cor). */
export const RESULTADO_DA_VERIFICACAO = Object.freeze({
  INTEGRO: { rotulo: 'Íntegro', icone: 'shield-check', classe: 'text-success' },
  DIVERGENTE: { rotulo: 'Divergente', icone: 'shield-alert', classe: 'text-danger' },
  PENDENTE: { rotulo: 'Ancoragem pendente', icone: 'clock', classe: 'text-warning' },
  FALHA: { rotulo: 'Ancoragem falhou', icone: 'alert', classe: 'text-danger' },
});

const simOuNao = (valor) => (valor ? 'Sim' : 'Não');

/** Dados de transporte (saída ou chegada) como pares [rótulo, valor] para a linha do tempo e os comprovantes. */
export function linhasDoTransporte(transporte) {
  if (!transporte) return [];
  const linhas = [
    ['Saída', transporte.saidaEm && formatarDataHora(transporte.saidaEm)],
    ['Motorista', transporte.motorista],
    ['Placa', transporte.placa],
    ['Rastreamento', transporte.codigoRastreamento],
    ['Chegada', transporte.chegadaEm && formatarDataHora(transporte.chegadaEm)],
    ['Condições adequadas', transporte.condicoesAdequadas === undefined ? null : simOuNao(transporte.condicoesAdequadas)],
    ['Intercorrência', transporte.houveIntercorrencia === undefined ? null : simOuNao(transporte.houveIntercorrencia)],
    ['Descrição da intercorrência', transporte.descricaoIntercorrencia],
  ];
  return linhas.filter(([, valor]) => valor);
}

/** "AAAA-MM-DDTHH:mm" no fuso do navegador, o formato do <input type="datetime-local">. */
export function instanteLocalAgora() {
  const agora = new Date();
  return new Date(agora.getTime() - agora.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Valor de <input type="datetime-local"> para ISO 8601 UTC; texto inválido ou vazio resulta em ''. */
export function paraIsoUtc(valorLocal) {
  const instante = new Date(valorLocal);
  return Number.isNaN(instante.getTime()) ? '' : instante.toISOString();
}

/** R-02: identificador do procedimento, "número · tipo" ("IPL 90001/2026.000123 · Inquérito"). Sem número, só o tipo; sem os dois, ''. */
export function rotuloDoProcedimento({ numero, tipo } = {}) {
  const nomeDoTipo = ROTULO_PROCEDIMENTO[tipo] ?? tipo;
  return [numero, nomeDoTipo].filter(Boolean).join(CONSULTAS.procedimento.separador);
}

/** Nome da operação, texto secundário do procedimento (aceita o procedimento, `nomeOperacao`, ou o vestígio, `procedimentoNome`). */
export const nomeSecundarioDoProcedimento = (origem) => (origem?.nomeOperacao ?? origem?.procedimentoNome ?? '').trim();

/** O procedimento embutido no vestígio (ou item do Arquivo) como `{ numero, tipo, nomeOperacao }`, a entrada dos dois formatadores. */
export const procedimentoDoVestigio = (vestigio) => ({
  numero: vestigio.procedimentoNumero, tipo: vestigio.procedimentoTipo, nomeOperacao: vestigio.procedimentoNome,
});

/** Iniciais do avatar: primeira letra do primeiro e do último nome, em maiúsculas ("?" sem nome). */
export function iniciais(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes.at(-1)[0] : '';
  return `${primeira}${ultima}`.toLocaleUpperCase('pt-BR');
}
