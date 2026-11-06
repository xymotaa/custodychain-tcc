// Autoria: Lucas Barros Mota (2026)
// Outbox genérica sobre a tabela registro_ledger. SQL puro e parametrizado; `executor` é o pool ou a
// conexão de uma transação. Todo instante vem do chamador (relógio injetável), nunca de NOW() do MySQL.
//
// Estados: PENDENTE -> PROCESSANDO (lease) -> PUBLICADO | FALHA; transitória volta a PENDENTE.
// Só quem reivindicou a linha (lease_token) pode concluí-la; um lease vencido pode ser retomado por outra
// instância. Operações do mesmo agregado só avançam em ordem de id.
'use strict';

const crypto = require('node:crypto');
const { formatarInstante, lerInstante } = require('./instantes');

const ESTADOS_ABERTOS = "('PENDENTE','PROCESSANDO')";
const ERRNO_DEADLOCK = 1213;
const ERRNO_TEMPO_DE_LOCK = 1205;

const COLUNAS = `id, operation_id AS operationId, tipo_envelope AS tipoEnvelope, envelope_json AS envelopeJson,
  hash_canonico AS hashCanonico, comando_json AS comandoJson, agregado_id AS agregadoId,
  solicitante_id AS solicitanteId, entidade_origem AS entidadeOrigem, registro_origem_id AS registroOrigemId,
  evento, vestigio_id AS vestigioId, estado, tentativas, lease_ate AS leaseAte, lease_token AS leaseToken,
  proxima_tentativa_em AS proximaTentativaEm, expires_at AS expiraEm, tx_hash AS txHash, bloco,
  erro, erro_codigo AS erroCodigo, criado_em AS criadoEm, ancorado_em AS ancoradoEm`;

const paraOperacao = (linha) => (linha ? {
  ...linha,
  id: String(linha.id),
  registroOrigemId: String(linha.registroOrigemId),
  vestigioId: linha.vestigioId === null ? null : String(linha.vestigioId),
  solicitanteId: linha.solicitanteId === null ? null : String(linha.solicitanteId),
  leaseAte: lerInstante(linha.leaseAte),
  proximaTentativaEm: lerInstante(linha.proximaTentativaEm),
  expiraEm: lerInstante(linha.expiraEm),
  ancoradoEm: lerInstante(linha.ancoradoEm),
} : null);

/** Falha de concorrência do próprio InnoDB: quem chama simplesmente tenta de novo no próximo ciclo. */
const erroDeConcorrencia = (erro) => erro?.errno === ERRNO_DEADLOCK || erro?.errno === ERRNO_TEMPO_DE_LOCK;

function criarRepositorioDeLedger(executor, { gerarToken = () => crypto.randomBytes(16).toString('hex') } = {}) {
  return {
    /** Insere a linha PENDENTE com os bytes exatos do envelope. Lança ER_DUP_ENTRY se operationId/origem+evento já existem. */
    async inserirPendente({
      operationId, tipoEnvelope, envelopeJson, hashCanonico, comandoJson = null, agregadoId, solicitanteId,
      entidadeOrigem, registroOrigemId, evento, expiraEm, vestigioId = null,
    }) {
      const [resultado] = await executor.query(
        `INSERT INTO registro_ledger (operation_id, tipo_envelope, envelope_json, hash_canonico, comando_json,
           agregado_id, solicitante_id, entidade_origem, registro_origem_id, evento, vestigio_id, estado, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDENTE', ?)`,
        [operationId, tipoEnvelope, envelopeJson, hashCanonico, comandoJson, agregadoId, solicitanteId,
          entidadeOrigem, registroOrigemId, evento, vestigioId, formatarInstante(expiraEm)],
      );
      return String(resultado.insertId);
    },

    async existeOperacaoAberta(agregadoId) {
      const [linhas] = await executor.query(
        `SELECT 1 FROM registro_ledger WHERE agregado_id = ? AND estado IN ${ESTADOS_ABERTOS} LIMIT 1`, [agregadoId],
      );
      return linhas.length > 0;
    },

    /** Quantas operações a origem já teve com este nome de evento (para numerar a tentativa seguinte). */
    async contarEventos({ entidadeOrigem, registroOrigemId, prefixoDoEvento }) {
      const [[{ total }]] = await executor.query(
        'SELECT COUNT(*) AS total FROM registro_ledger WHERE entidade_origem = ? AND registro_origem_id = ? AND evento LIKE ?',
        [entidadeOrigem, registroOrigemId, `${prefixoDoEvento}#%`],
      );
      return Number(total);
    },

    async buscarPorOperationId(operationId) {
      const [linhas] = await executor.query(`SELECT ${COLUNAS} FROM registro_ledger WHERE operation_id = ? LIMIT 1`, [operationId]);
      return paraOperacao(linhas[0]);
    },

    /** Operações de uma origem (ex.: as etapas de criação de um usuário), em ordem. */
    async listarDaOrigem({ entidadeOrigem, registroOrigemId }) {
      const [linhas] = await executor.query(
        `SELECT ${COLUNAS} FROM registro_ledger WHERE entidade_origem = ? AND registro_origem_id = ? ORDER BY id`,
        [entidadeOrigem, registroOrigemId],
      );
      return linhas.map(paraOperacao);
    },

    /** Operações do vestígio (todas as situações), em ordem: base da linha do tempo e do verificador. */
    async listarDoVestigio(vestigioId) {
      const [linhas] = await executor.query(
        `SELECT ${COLUNAS} FROM registro_ledger WHERE vestigio_id = ? ORDER BY id`, [vestigioId],
      );
      return linhas.map(paraOperacao);
    },

    /**
     * Reivindica atomicamente (UM UPDATE) a operação mais antiga que pode andar: PENDENTE com a próxima
     * tentativa vencida, ou PROCESSANDO com lease vencido, sem nenhuma operação anterior aberta no mesmo
     * agregado. Devolve a operação com o lease_token novo ou null.
     */
    async reivindicarProxima({ agora, duracaoDoLeaseMs }) {
      const token = gerarToken();
      const instante = formatarInstante(agora);
      try {
        const [resultado] = await executor.query(
          `UPDATE registro_ledger r
              SET r.estado = 'PROCESSANDO', r.lease_ate = ?, r.lease_token = ?, r.tentativas = r.tentativas + 1
            WHERE ((r.estado = 'PENDENTE' AND (r.proxima_tentativa_em IS NULL OR r.proxima_tentativa_em <= ?))
                   OR (r.estado = 'PROCESSANDO' AND r.lease_ate <= ?))
              AND NOT EXISTS (SELECT 1 FROM (SELECT id, agregado_id, estado FROM registro_ledger) anterior
                               WHERE anterior.agregado_id = r.agregado_id AND anterior.id < r.id
                                 AND anterior.estado IN ${ESTADOS_ABERTOS})
            ORDER BY r.id LIMIT 1`,
          [formatarInstante(new Date(agora.getTime() + duracaoDoLeaseMs)), token, instante, instante],
        );
        if (resultado.affectedRows === 0) return null;
      } catch (erro) {
        if (erroDeConcorrencia(erro)) return null;
        throw erro;
      }
      const [linhas] = await executor.query(`SELECT ${COLUNAS} FROM registro_ledger WHERE lease_token = ? LIMIT 1`, [token]);
      return paraOperacao(linhas[0]);
    },

    /** true se a conclusão valeu; false se o lease já não é de quem chama (outra instância assumiu). */
    async marcarPublicada({ id, leaseToken, agora, txHash = null, bloco = null }) {
      const [resultado] = await executor.query(
        `UPDATE registro_ledger SET estado = 'PUBLICADO', ancorado_em = ?, tx_hash = ?, bloco = ?, erro = NULL,
                erro_codigo = NULL, lease_ate = NULL, lease_token = NULL, proxima_tentativa_em = NULL
          WHERE id = ? AND estado = 'PROCESSANDO' AND lease_token = ?`,
        [formatarInstante(agora), txHash, bloco, id, leaseToken],
      );
      return resultado.affectedRows === 1;
    },

    /** Transitória: volta a PENDENTE, sem tocar no payload, na assinatura nem no operation_id. */
    async devolverParaPendente({ id, leaseToken, proximaTentativaEm, erroCodigo, erro }) {
      const [resultado] = await executor.query(
        `UPDATE registro_ledger SET estado = 'PENDENTE', proxima_tentativa_em = ?, erro_codigo = ?, erro = ?,
                lease_ate = NULL, lease_token = NULL
          WHERE id = ? AND estado = 'PROCESSANDO' AND lease_token = ?`,
        [formatarInstante(proximaTentativaEm), erroCodigo, erro, id, leaseToken],
      );
      return resultado.affectedRows === 1;
    },

    /**
     * Definitiva: FALHA com diagnóstico. As operações seguintes do mesmo agregado ainda PENDENTES dependiam
     * desta (foram assinadas juntas) e falham com DEPENDENCIA_FALHOU em vez de ficarem presas para sempre.
     */
    async marcarFalha({ id, leaseToken, agregadoId, erroCodigo, erro }) {
      const [resultado] = await executor.query(
        `UPDATE registro_ledger SET estado = 'FALHA', erro_codigo = ?, erro = ?, lease_ate = NULL, lease_token = NULL,
                proxima_tentativa_em = NULL
          WHERE id = ? AND estado = 'PROCESSANDO' AND lease_token = ?`,
        [erroCodigo, erro, id, leaseToken],
      );
      if (resultado.affectedRows !== 1) return false;
      if (agregadoId) {
        await executor.query(
          `UPDATE registro_ledger SET estado = 'FALHA', erro_codigo = 'DEPENDENCIA_FALHOU',
                  erro = 'Uma operação anterior do mesmo agregado falhou.', proxima_tentativa_em = NULL
            WHERE agregado_id = ? AND id > ? AND estado = 'PENDENTE'`,
          [agregadoId, id],
        );
      }
      return true;
    },

    async contarPorEstado() {
      const [linhas] = await executor.query('SELECT estado, COUNT(*) AS total FROM registro_ledger GROUP BY estado');
      return Object.fromEntries(linhas.map((linha) => [linha.estado, Number(linha.total)]));
    },
  };
}

module.exports = { criarRepositorioDeLedger };
