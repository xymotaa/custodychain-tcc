// Autoria: Lucas Barros Mota (2026)
// Regras puras sobre o vestígio: dados que entram no hash, rótulos RE/RC e RN16.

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

/** Tipos de destinação final do vestígio físico (tabela descarte). O registro digital é perpétuo (RN11). */
export const TIPOS_DE_DESTINACAO = Object.freeze(['DESCARTE', 'RESTITUICAO']);

/** Código de categoria de cada tipo do formulário (o mesmo de tipo_vestigio.categoria no banco; o mock usa a tabela). */
export const CATEGORIA_DO_TIPO = Object.freeze({
  'Aparelho celular': 'APARELHO_CELULAR',
  Computador: 'COMPUTADOR',
  'Mídia de armazenamento': 'MIDIA_ARMAZENAMENTO',
  Documento: 'DOCUMENTO',
  'Material biológico': 'MATERIAL_BIOLOGICO',
  Arma: 'ARMA',
  Outro: 'OUTRO',
});
