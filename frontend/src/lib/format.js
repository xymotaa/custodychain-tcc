// Autoria: Lucas Barros Mota (2026)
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
  solicitarDestinacao: 'Destinação solicitada',
  aprovarDestinacao: 'Destinação aprovada',
  recusarDestinacao: 'Destinação recusada',
});

export const ROTULO_DESTINACAO = Object.freeze({
  DESCARTE: 'Descarte',
  RESTITUICAO: 'Restituição',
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
