// Autoria: Lucas Barros Mota (2026)
// Regras puras sobre o vestígio: dados que entram no hash, rótulos RE/RC e RN16.
import { TIPOS_DE_VESTIGIO } from './atributos.js';
import { ESTADOS } from './estados.js';

/**
 * Conjunto de campos (já aparados) cujo hash é ancorado. Mudar este recorte invalida hashes antigos.
 * L1: o local e o instante da coleta entram no hash; o instante é normalizado para ISO 8601 UTC com milissegundos
 * (a API faz o mesmo; os vetores de backend/contracts/vestigio-hash-vectors.json validam os dois lados).
 */
export function dadosAncoraveis({ processoId, tipo, descricao, lacre, localColeta, dataHoraColeta, anexo }) {
  return {
    processoId,
    tipo: tipo.trim(),
    descricao: descricao.trim(),
    lacre: lacre.trim(),
    localColeta: localColeta.trim(),
    dataHoraColeta: new Date(dataHoraColeta).toISOString(),
    anexoSha256: anexo?.sha256 ?? null,
  };
}

const prefixoRE = (ano) => `RE-${ano}-`;

/**
 * Gera rótulos únicos. RE (evidência) é sequencial por ano; RC (conjunto) é um por processo,
 * reaproveitado pelos vestígios do mesmo processo.
 */
export function gerarRotulos(vestigiosExistentes, processoId, ano = new Date().getFullYear()) {
  const usados = vestigiosExistentes
    .map((v) => v.rotuloRE)
    .filter((r) => r.startsWith(prefixoRE(ano)))
    .map((r) => Number(r.slice(prefixoRE(ano).length)));
  const proximo = Math.max(0, ...usados) + 1;

  const doMesmoProcesso = vestigiosExistentes.find((v) => v.processoId === processoId);
  const conjuntos = new Set(vestigiosExistentes.map((v) => v.rotuloRC));
  const rotuloRC = doMesmoProcesso?.rotuloRC ?? `RC-${ano}-${String(conjuntos.size + 1).padStart(3, '0')}`;

  return { rotuloRE: `${prefixoRE(ano)}${String(proximo).padStart(4, '0')}`, rotuloRC };
}

/** RN16: quem cria o registro não o aprova. */
export function exigirAprovadorDistinto(autorDoRegistroId, aprovadorId) {
  if (autorDoRegistroId === aprovadorId) {
    throw new Error('RN16: quem criou o registro não pode aprová-lo.');
  }
}

/**
 * V0: compara o SHA-256 de um arquivo que a pessoa tem em mãos com o anexo registrado do vestígio. Quando o verificador
 * aponta o vestígio como Íntegro, esse anexo é o mesmo que o ledger guarda; o arquivo nunca sai do navegador.
 * @returns {'CONFERE' | 'DIVERGE' | 'SEM_ANEXO'}
 */
export function conferirArquivo(sha256DoArquivo, vestigio) {
  if (!vestigio.anexo?.sha256) return 'SEM_ANEXO';
  return vestigio.anexo.sha256 === sha256DoArquivo ? 'CONFERE' : 'DIVERGE';
}

export function lacresConferem(esperado, informado) {
  return esperado.trim().toUpperCase() === informado.trim().toUpperCase();
}

/**
 * Tipos de destinação final do vestígio físico (Res. 478 do CNJ; tabela descarte), aceitos em solicitações NOVAS. O registro
 * digital é perpétuo (RN11). GUARDA_CONTRAPROVA fica para a etapa 2.
 */
export const TIPOS_DE_DESTINACAO = Object.freeze(['TRANSFERENCIA_DEFINITIVA', 'DESCARTE', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS']);
/** Tipo anterior: só aparece em registros antigos; solicitações novas não o oferecem. */
export const TIPO_DE_DESTINACAO_ANTERIOR = 'RESTITUICAO';
/** Os tipos que o ledger conhece (a API e o chaincode comparam com esta lista). */
export const TIPOS_DE_DESTINACAO_DO_LEDGER = Object.freeze([...TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR]);
export const TIPO_DE_DESTINACAO_QUE_EXIGE_OBSERVACAO = 'OUTROS';

/** Motivos de recusa de uma remessa (T-04), com o rótulo mostrado (os códigos são os da API). */
export const ROTULO_DO_MOTIVO_DE_RECUSA = Object.freeze({
  VESTIGIO_INCOMPATIVEL: 'Vestígio incompatível com o documento de remessa',
  SEM_NUMERO_BOP_TOMBO: 'Sem número de BOP ou tombo',
  REQUISICAO_SEM_AUTORIDADE: 'Requisição sem autoridade requisitante',
  REQUISICAO_NAO_ASSINADA: 'Requisição não assinada',
  ENTREGADOR_SEM_MATRICULA: 'Entregador sem matrícula',
  FAV_ILEGIVEL: 'FAV ilegível',
  VESTIGIO_SEM_FAV: 'Vestígio sem FAV',
  CHEGADA_FORA_DO_HORARIO: 'Chegada fora do horário',
});
export const MOTIVOS_DE_RECUSA = Object.freeze(Object.keys(ROTULO_DO_MOTIVO_DE_RECUSA));
export const LIMITE_DO_DETALHAMENTO_DA_RECUSA = 2000;

/** Código de categoria de cada tipo do formulário (o mesmo de tipo_vestigio.categoria no banco; o mock usa a tabela). */
export const CATEGORIA_DO_TIPO = Object.freeze(Object.fromEntries(TIPOS_DE_VESTIGIO.map(({ descricao, categoria }) => [descricao, categoria])));

/**
 * R-06: a marca persistente de não conformidade aparece quando o vestígio já foi comprometido e o estado atual JÁ NÃO diz isso
 * (quando está em CustodiaComprometida, o próprio estado a mostra).
 */
export const temMarcaDeNaoConformidade = (vestigio) => vestigio?.custodiaComprometida === true && vestigio.estado !== ESTADOS.CUSTODIA_COMPROMETIDA;
