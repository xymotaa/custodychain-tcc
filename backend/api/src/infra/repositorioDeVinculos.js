// Autoria: Lucas Barros Mota (2026)
// Acesso a vinculo_processo: o vínculo do usuário (EXTERNO ou Delegado) ao procedimento, com o documento que o justifica.
// SQL puro e parametrizado; `executor` é o pool ou a conexão de uma transação. Nada é apagado (RN03): revogar é a
// transição vigente 1 -> NULL. Vigente = não revogado E (validade nula ou futura); o vencido continua gravado, mas não dá acesso.
'use strict';

const { lerInstante, formatarInstante } = require('./instantes');

/**
 * Condição SQL "o usuário tem vínculo vigente com o procedimento", para quem filtra listas direto no SQL (ex.:
 * repositorioDeVestigios). `colunaDoProcesso` é uma coluna do SQL chamador (ex.: 'v.processo_id').
 * Devolve o fragmento e os valores, nesta ordem.
 */
function condicaoDeVinculoVigente(colunaDoProcesso, { intervenienteId, agora }) {
  return {
    sql: `EXISTS (SELECT 1 FROM vinculo_processo vp WHERE vp.processo_id = ${colunaDoProcesso}
            AND vp.interveniente_id = ? AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > ?))`,
    valores: [intervenienteId, formatarInstante(agora)],
  };
}

const COLUNAS = `
  vp.id, vp.interveniente_id AS intervenienteId, vp.processo_id AS processoId, pr.numero AS procedimentoNumero, pr.nome_operacao AS procedimentoNome, pr.tipo AS procedimentoTipo,
  vp.documento_tipo AS documentoTipo, vp.documento_numero AS documentoNumero, vp.documento_nome AS documentoNome,
  vp.documento_sha256 AS documentoSha256, vp.documento_tamanho AS documentoTamanho, vp.valida_ate AS validaAte,
  vp.concedido_em AS concedidoEm, vp.concedido_por_id AS concedidoPorId, cp.nome AS concedidoPorNome, vp.vigente, vp.revogado_em AS revogadoEm`;
const BASE = `SELECT ${COLUNAS}
    FROM vinculo_processo vp
    JOIN processo pr ON pr.id = vp.processo_id
    JOIN interveniente cp ON cp.id = vp.concedido_por_id`;

const paraVinculo = (linha) => (linha ? {
  id: String(linha.id),
  intervenienteId: String(linha.intervenienteId),
  processoId: String(linha.processoId),
  procedimentoNumero: linha.procedimentoNumero,
  procedimentoNome: linha.procedimentoNome ?? null,
  procedimentoTipo: linha.procedimentoTipo,
  documento: {
    tipo: linha.documentoTipo, numero: linha.documentoNumero ?? null, nome: linha.documentoNome,
    sha256: linha.documentoSha256, tamanho: Number(linha.documentoTamanho),
  },
  validaAte: linha.validaAte ? lerInstante(linha.validaAte) : null,
  concedidoEm: lerInstante(linha.concedidoEm),
  concedidoPorId: String(linha.concedidoPorId),
  concedidoPorNome: linha.concedidoPorNome,
  revogado: linha.vigente === null || linha.vigente === undefined,
} : null);

function criarRepositorioDeVinculos(executor) {
  return {
    /** Vínculos NÃO revogados do usuário (vigentes e vencidos), do mais antigo ao mais novo. */
    async listarNaoRevogadosDoUsuario(intervenienteId) {
      const [linhas] = await executor.query(`${BASE} WHERE vp.interveniente_id = ? AND vp.vigente = 1 ORDER BY vp.id`, [intervenienteId]);
      return linhas.map(paraVinculo);
    },

    /** O vínculo não revogado do usuário ao procedimento (pode estar vencido), ou null. Trava a linha na transação. */
    async buscarNaoRevogado({ intervenienteId, processoId }) {
      const [linhas] = await executor.query(
        `${BASE} WHERE vp.interveniente_id = ? AND vp.processo_id = ? AND vp.vigente = 1 FOR UPDATE OF vp`, [intervenienteId, processoId],
      );
      return paraVinculo(linhas[0]);
    },

    async buscarPorId(id) {
      const [linhas] = await executor.query(`${BASE} WHERE vp.id = ? LIMIT 1`, [id]);
      return paraVinculo(linhas[0]);
    },

    /** Lança ER_DUP_ENTRY (uq_vinculo_vigente) se já há vínculo vigente do usuário ao procedimento. Devolve o id. */
    async inserir({ intervenienteId, processoId, documento, validaAte = null, concedidoPorId, concedidoEm }) {
      const [resultado] = await executor.query(
        `INSERT INTO vinculo_processo (interveniente_id, processo_id, documento_tipo, documento_numero, documento_nome,
           documento_sha256, documento_tamanho, valida_ate, concedido_por_id, concedido_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [intervenienteId, processoId, documento.tipo, documento.numero ?? null, documento.nome, documento.sha256, documento.tamanho,
          validaAte ? formatarInstante(validaAte) : null, concedidoPorId, formatarInstante(concedidoEm)],
      );
      return String(resultado.insertId);
    },

    /** Revoga (uma vez). Devolve false se já estava revogado. */
    async revogar({ id, revogadoPorId, em }) {
      const [resultado] = await executor.query(
        'UPDATE vinculo_processo SET vigente = NULL, revogado_por_id = ?, revogado_em = ? WHERE id = ? AND vigente = 1',
        [revogadoPorId, formatarInstante(em), id],
      );
      return resultado.affectedRows === 1;
    },

    /** O usuário tem vínculo vigente (não revogado e não vencido) com o procedimento? */
    async possuiVinculoVigente({ intervenienteId, processoId, agora }) {
      const [linhas] = await executor.query(
        `SELECT 1 FROM vinculo_processo vp WHERE vp.interveniente_id = ? AND vp.processo_id = ? AND vp.vigente = 1
            AND (vp.valida_ate IS NULL OR vp.valida_ate > ?) LIMIT 1`,
        [intervenienteId, processoId, formatarInstante(agora)],
      );
      return linhas.length > 0;
    },

    /** Quantos procedimentos o usuário enxerga hoje (legenda do painel). */
    async contarVigentesDoUsuario({ intervenienteId, agora }) {
      const [[{ total }]] = await executor.query(
        `SELECT COUNT(*) AS total FROM vinculo_processo vp WHERE vp.interveniente_id = ? AND vp.vigente = 1
            AND (vp.valida_ate IS NULL OR vp.valida_ate > ?)`,
        [intervenienteId, formatarInstante(agora)],
      );
      return Number(total);
    },
  };
}

module.exports = { criarRepositorioDeVinculos, condicaoDeVinculoVigente };
