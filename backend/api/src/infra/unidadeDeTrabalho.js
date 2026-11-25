// Autoria: Lucas Barros Mota (2026)
// Transação MySQL que entrega os repositórios ligados à MESMA conexão: o que muda o estado, a auditoria e a
// outbox confirmam ou desfazem juntos. Fora de `executar`, os repositórios usam o pool (leituras, claim).
'use strict';

const { criarRepositorioDeIntervenientes } = require('./repositorioDeIntervenientes');
const { criarRepositorioDeLedger } = require('./repositorioDeLedger');
const { criarRepositorioDeVestigios } = require('./repositorioDeVestigios');
const { criarRepositorioDeCustodia } = require('./repositorioDeCustodia');
const { criarRepositorioDeVinculos } = require('./repositorioDeVinculos');
const { criarAuditoria, criarAuditoriaNaTransacao } = require('./auditoria');

function criarUnidadeDeTrabalho({ pool, agora = () => new Date() }) {
  return {
    intervenientes: criarRepositorioDeIntervenientes(pool),
    ledger: criarRepositorioDeLedger(pool),
    vestigios: criarRepositorioDeVestigios(pool),
    custodia: criarRepositorioDeCustodia(pool),
    vinculos: criarRepositorioDeVinculos(pool),
    auditoria: criarAuditoria({ pool, agora }),

    /** Roda `trabalho(repositorios)` em uma transação: commit se resolver, rollback se lançar. */
    async executar(trabalho) {
      const conexao = await pool.getConnection();
      try {
        await conexao.beginTransaction();
        const resultado = await trabalho({
          intervenientes: criarRepositorioDeIntervenientes(conexao),
          ledger: criarRepositorioDeLedger(conexao),
          vestigios: criarRepositorioDeVestigios(conexao),
          custodia: criarRepositorioDeCustodia(conexao),
          vinculos: criarRepositorioDeVinculos(conexao),
          auditoria: criarAuditoriaNaTransacao(conexao, agora),
        });
        await conexao.commit();
        return resultado;
      } catch (erro) {
        await conexao.rollback().catch(() => {});
        throw erro;
      } finally {
        conexao.release();
      }
    },
  };
}

module.exports = { criarUnidadeDeTrabalho };
