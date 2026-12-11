// Autoria: Lucas Barros Mota (2026)
// Monta o FROM/WHERE/ORDER BY das consultas de vestígio (listagem, Arquivo, contagens do Painel). Cada filtro vira uma condição com
// PARÂMETROS LIGADOS (nada do que o usuário digita entra na string SQL) e só traz as junções que ele ou a ordenação exigem: a página sai
// de `SELECT v.id` com junções enxutas, e as colunas completas (SELECIONAR_VESTIGIO) vêm numa segunda consulta só para essas linhas.
// O escopo de vínculo (RN22) entra na contagem e na página pela mesma condição. As buscas exatas (RE, hash, lacre) partem de um índice
// único ou de uma tabela derivada pequena, nunca de uma varredura de `vestigio`.
'use strict';

const { PADRAO_DE_ROTULO_EXATO } = require('../domain/consultas');
const { formatarInstante } = require('./instantes');
const { contem } = require('./padraoLike');
const { condicaoDeVinculoVigente } = require('./repositorioDeVinculos');

const JUNCAO_DO_PROCEDIMENTO = 'JOIN processo pr ON pr.id = v.processo_id';
const JUNCAO_DO_TIPO = 'JOIN tipo_vestigio t ON t.id = v.tipo_vestigio_id';
const JUNCAO_DO_RESPONSAVEL = 'LEFT JOIN interveniente resp ON resp.id = COALESCE(v.custodiante_atual_id, v.criador_id)';

/** Coluna de cada ordenação. "Rótulo" ordena por id: o RE passa de 4 dígitos e a ordem alfabética quebraria. */
const COLUNA_DA_ORDENACAO = Object.freeze({
  cadastro: 'v.id', rotulo: 'v.id', estado: 'v.estado', tipo: 't.descricao', procedimento: 'pr.numero', coleta: 'v.data_hora_coleta',
});
const JUNCAO_DA_ORDENACAO = Object.freeze({ tipo: 'tipo', procedimento: 'procedimento' });

const SITUACOES_DE_DESTINACAO_ATIVA = "('SOLICITADA','APROVADA','DETERMINADA','EXECUTADA')";

/**
 * Condição do filtro de rótulo: formato `RE-AAAA-NNNN` é busca exata pelo índice único; qualquer outro texto é busca por trecho no RE
 * e no RC (sem diferenciar maiúsculas, pela collation).
 */
function condicaoDeRotulo(texto) {
  if (PADRAO_DE_ROTULO_EXATO.test(texto)) return { sql: 'v.rotulo_evidencia = ?', valores: [texto.toUpperCase()] };
  return { sql: "(v.rotulo_evidencia LIKE ? ESCAPE '|' OR v.rotulo_conjunto LIKE ? ESCAPE '|')", valores: [contem(texto), contem(texto)] };
}

/**
 * `filtros` (já normalizados): rotulo, procedimento, processoId, estados[], categoria, hash, responsavel, lacre, coletaDe, coletaAte (Date),
 * custodianteId, transitoParaId, destinacao ('DETERMINADA'|'NENHUMA'), comprometida (true). Devolve as junções dos filtros, o WHERE e os
 * valores, nesta ordem de aparição no SQL (junções primeiro).
 */
function montarFiltros(filtros, escopo) {
  const juncoes = new Map(); // nome -> { sql, valores }
  const condicoes = [];
  const valores = [];
  const exigir = (nome, sql, valoresDaJuncao = []) => juncoes.set(nome, { sql, valores: valoresDaJuncao });
  const condicao = (sql, ...valoresDaCondicao) => { condicoes.push(sql); valores.push(...valoresDaCondicao); };

  if (filtros.rotulo) {
    const { sql, valores: valoresDoRotulo } = condicaoDeRotulo(filtros.rotulo);
    condicao(sql, ...valoresDoRotulo);
  }
  if (filtros.procedimento) {
    exigir('procedimento', JUNCAO_DO_PROCEDIMENTO);
    condicao("(pr.numero LIKE ? ESCAPE '|' OR pr.nome_operacao LIKE ? ESCAPE '|')", contem(filtros.procedimento), contem(filtros.procedimento));
  }
  if (filtros.processoId) condicao('v.processo_id = ?', filtros.processoId);
  if (filtros.estados?.length) condicao(`v.estado IN (${filtros.estados.map(() => '?').join(', ')})`, ...filtros.estados);
  if (filtros.categoria) {
    exigir('tipo', JUNCAO_DO_TIPO);
    condicao('t.categoria = ?', filtros.categoria);
  }
  if (filtros.hash) {
    // Hash do vestígio OU de qualquer anexo dele: uma tabela derivada minúscula (união dos dois índices) que conduz a junção.
    exigir('hash', 'JOIN (SELECT id FROM vestigio WHERE hash_sha256 = ? UNION SELECT vestigio_id FROM anexo WHERE hash_sha256 = ?) hh ON hh.id = v.id', [filtros.hash, filtros.hash]);
  }
  if (filtros.responsavel) {
    exigir('responsavel', JUNCAO_DO_RESPONSAVEL);
    condicao("resp.nome LIKE ? ESCAPE '|'", contem(filtros.responsavel));
  }
  if (filtros.lacre) condicao('v.id IN (SELECT lx.vestigio_id FROM lacre lx WHERE lx.numero = ?)', filtros.lacre);
  if (filtros.coletaDe) condicao('v.data_hora_coleta >= ?', formatarInstante(filtros.coletaDe));
  if (filtros.coletaAte) condicao('v.data_hora_coleta <= ?', formatarInstante(filtros.coletaAte));
  if (filtros.custodianteId) condicao('v.custodiante_atual_id = ?', filtros.custodianteId);
  if (filtros.transitoParaId) {
    condicao("EXISTS (SELECT 1 FROM movimentacao mt WHERE mt.vestigio_id = v.id AND mt.destino_id = ? AND mt.situacao = 'PENDENTE')", filtros.transitoParaId);
  }
  if (filtros.destinacao === 'DETERMINADA') {
    condicao("EXISTS (SELECT 1 FROM descarte dd WHERE dd.vestigio_id = v.id AND dd.situacao = 'DETERMINADA')");
  } else if (filtros.destinacao === 'NENHUMA') {
    condicao(`NOT EXISTS (SELECT 1 FROM descarte dn WHERE dn.vestigio_id = v.id AND dn.situacao IN ${SITUACOES_DE_DESTINACAO_ATIVA})`);
  }
  if (filtros.comprometida) condicao('v.custodia_comprometida = 1');
  if (escopo) {
    const vinculo = condicaoDeVinculoVigente('v.processo_id', escopo);
    condicao(vinculo.sql, ...vinculo.valores);
  }
  return { juncoes, condicoes, valores };
}

/** Texto das junções (e seus valores) na ordem em que aparecem; os valores das junções vêm antes dos do WHERE. */
function textoDasJuncoes(juncoes) {
  const lista = [...juncoes.values()];
  return { sql: lista.map((juncao) => ` ${juncao.sql}`).join(''), valores: lista.flatMap((juncao) => juncao.valores) };
}

/** FROM + WHERE de contagem: só as junções que os filtros exigem. */
function montarContagem(filtros, escopo) {
  const { juncoes, condicoes, valores } = montarFiltros(filtros, escopo);
  const textoDeJuncoes = textoDasJuncoes(juncoes);
  return {
    sql: `FROM vestigio v${textoDeJuncoes.sql}${condicoes.length ? ` WHERE ${condicoes.join(' AND ')}` : ''}`,
    valores: [...textoDeJuncoes.valores, ...valores],
  };
}

/** FROM + WHERE + ORDER BY da página de ids: junções dos filtros mais a que a ordenação exigir. Desempate sempre por v.id. */
function montarPaginaDeIds(filtros, escopo, { campo, direcao }) {
  const { juncoes, condicoes, valores } = montarFiltros(filtros, escopo);
  const juncaoDaOrdenacao = JUNCAO_DA_ORDENACAO[campo];
  if (juncaoDaOrdenacao === 'tipo' && !juncoes.has('tipo')) juncoes.set('tipo', { sql: JUNCAO_DO_TIPO, valores: [] });
  if (juncaoDaOrdenacao === 'procedimento' && !juncoes.has('procedimento')) juncoes.set('procedimento', { sql: JUNCAO_DO_PROCEDIMENTO, valores: [] });
  const textoDeJuncoes = textoDasJuncoes(juncoes);
  const sentido = direcao === 'desc' ? 'DESC' : 'ASC';
  const coluna = COLUNA_DA_ORDENACAO[campo];
  const ordem = coluna === 'v.id' ? `v.id ${sentido}` : `${coluna} ${sentido}, v.id ${sentido}`;
  return {
    sql: `SELECT v.id FROM vestigio v${textoDeJuncoes.sql}${condicoes.length ? ` WHERE ${condicoes.join(' AND ')}` : ''} ORDER BY ${ordem} LIMIT ? OFFSET ?`,
    valores: [...textoDeJuncoes.valores, ...valores],
  };
}

module.exports = { condicaoDeRotulo, montarContagem, montarPaginaDeIds, COLUNA_DA_ORDENACAO };
