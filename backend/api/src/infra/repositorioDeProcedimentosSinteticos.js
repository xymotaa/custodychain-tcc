// Autoria: Lucas Barros Mota (2026)
// SQL do encerramento dos procedimentos SINTETICO-* (ver application/encerramentoDeSinteticos.js). Usa só o papel da aplicação
// (SELECT, INSERT, UPDATE): muda `processo.situacao` e grava a trilha; nada é apagado (RN03).
'use strict';

const { criarAuditoriaNaTransacao } = require('./auditoria');
const { formatarInstante } = require('./instantes');
const { PREFIXO_DOS_SINTETICOS, SITUACAO_ENCERRADA } = require('../application/encerramentoDeSinteticos');

const ACAO_DE_ENCERRAMENTO = 'PROCEDIMENTO_ENCERRADO';

// Vigente = não revogado E validade nula ou futura (mesma regra de repositorioDeVinculos.js).
const SELECIONAR = `
  SELECT pr.id, pr.numero, pr.nome_operacao AS nomeOperacao, pr.situacao,
         (SELECT COUNT(*) FROM vestigio v WHERE v.processo_id = pr.id) AS vestigios,
         (SELECT COUNT(*) FROM vinculo_processo vp WHERE vp.processo_id = pr.id
             AND vp.vigente = 1 AND (vp.valida_ate IS NULL OR vp.valida_ate > ?)) AS vinculosVigentes
    FROM processo pr`;

const paraProcedimento = (linha) => ({
  id: String(linha.id), numero: linha.numero, nomeOperacao: linha.nomeOperacao ?? null, situacao: linha.situacao,
  vestigios: Number(linha.vestigios), vinculosVigentes: Number(linha.vinculosVigentes),
});

function criarRepositorioDeProcedimentosSinteticos(pool) {
  return {
    async listarSinteticos(instante) {
      const [linhas] = await pool.query(`${SELECIONAR} WHERE pr.numero LIKE ? ORDER BY pr.numero`,
        [formatarInstante(instante), `${PREFIXO_DOS_SINTETICOS}%`]);
      return linhas.map(paraProcedimento);
    },

    // Primeiro trava a linha do procedimento (leitura com trava, que ainda não fixa o retrato da transação): um cadastro de
    // vestígio concorrente segura a linha-mãe pela FK, então esperamos ele terminar. Só depois as contagens são lidas, já vendo-o.
    async encerrarSeElegivel(id, instante, decidir) {
      const conexao = await pool.getConnection();
      try {
        await conexao.beginTransaction();
        await conexao.query('SELECT id FROM processo WHERE id = ? FOR UPDATE', [id]);
        const [[linha]] = await conexao.query(`${SELECIONAR} WHERE pr.id = ?`, [formatarInstante(instante), id]);
        const motivo = linha ? decidir(paraProcedimento(linha)) : 'INEXISTENTE';
        if (motivo) {
          await conexao.rollback();
          return { encerrado: false, motivo };
        }
        await conexao.query('UPDATE processo SET situacao = ? WHERE id = ?', [SITUACAO_ENCERRADA, id]);
        await criarAuditoriaNaTransacao(conexao, () => instante).registrar({ acao: ACAO_DE_ENCERRAMENTO, entidade: 'processo', registroId: id });
        await conexao.commit();
        return { encerrado: true };
      } catch (erro) {
        await conexao.rollback().catch(() => {});
        throw erro;
      } finally {
        conexao.release();
      }
    },
  };
}

module.exports = { criarRepositorioDeProcedimentosSinteticos, ACAO_DE_ENCERRAMENTO };
