// Autoria: Lucas Barros Mota (2026)
// Utilitários das consultas paginadas, iguais no modo mock e no modo api.
import { CONSULTAS } from '../domain/consultas.js';

/**
 * Lê todas as páginas de uma consulta (no limite máximo por página) e junta os itens de `chave`. Só para o que PRECISA do conjunto
 * inteiro (ex.: o relatório de um procedimento); as telas de lista paginam no servidor.
 * @param {(filtros: { pagina: number, limite: number }) => Promise<Record<string, any>>} buscarPagina
 */
export async function lerTodasAsPaginas(buscarPagina, chave) {
  const itens = [];
  for (let pagina = 1; ; pagina += 1) {
    const resposta = await buscarPagina({ pagina, limite: CONSULTAS.paginacao.limiteMaximo });
    itens.push(...resposta[chave]);
    if (resposta[chave].length === 0 || itens.length >= resposta.total) return itens;
  }
}

/** Como `Promise.all(itens.map(fn))`, mas com no máximo `limite` chamadas em andamento; a ordem do resultado é a dos itens. */
export async function mapearComLimite(itens, limite, funcao) {
  const resultados = new Array(itens.length);
  let proximo = 0;
  const trabalhador = async () => {
    while (proximo < itens.length) {
      const indice = proximo;
      proximo += 1;
      resultados[indice] = await funcao(itens[indice], indice);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
  return resultados;
}
