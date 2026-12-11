// Autoria: Lucas Barros Mota (2026)
// Regras puras das listas paginadas no servidor (usadas por DataTable e consultaPaginada.svelte.js).
import { CONSULTAS } from '../domain/consultas.js';

/** Clicar na coluna já ordenada em ordem crescente inverte para decrescente; qualquer outro clique ordena de forma crescente. */
export function ordenacaoDoClique(ordenacaoAtual, ordenarPor) {
  const invertendo = ordenacaoAtual?.ordenarPor === ordenarPor && (ordenacaoAtual.direcao ?? 'asc') === 'asc';
  return { ordenarPor, direcao: invertendo ? 'desc' : 'asc' };
}

export const ultimaPagina = (total, limite) => Math.max(1, Math.ceil(total / limite));

/** Parâmetros da consulta: os filtros APLICADOS (não os digitados), a página, o limite e a ordenação, quando houver. */
export function parametrosDaConsulta({ filtros = {}, pagina = CONSULTAS.paginacao.paginaMinima, limite = CONSULTAS.paginacao.limitePadrao, ordenacao }) {
  return { ...filtros, pagina, limite, ...(ordenacao ? { ordenarPor: ordenacao.ordenarPor, direcao: ordenacao.direcao } : {}) };
}
