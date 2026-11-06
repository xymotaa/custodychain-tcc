// Autoria: Lucas Barros Mota (2026)
// Trilha de auditoria encadeada por hash (RN14): hash_registro = SHA-256(hash_anterior + hash canônico dos
// campos do registro). A linha única de auditoria_cabeca é travada (FOR UPDATE) para serializar a cadeia.
// Nunca grava senha, token, corpo de requisição nem o login digitado por quem não foi identificado.
'use strict';

const crypto = require('node:crypto');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const LIMITE_IP = 45;
const LIMITE_USER_AGENT = 255;

/** DATETIME(6) em UTC, no formato aceito pelo MySQL. */
function formatarInstante(data) {
  return data.toISOString().replace('T', ' ').replace('Z', '000');
}

const cortar = (texto, limite) => (typeof texto === 'string' && texto.length > 0 ? texto.slice(0, limite) : null);

function calcularHashDoRegistro(hashAnterior, campos) {
  return crypto.createHash('sha256').update(hashAnterior + hashCanonico(campos), 'utf8').digest('hex');
}

function criarAuditoria({ pool, agora = () => new Date() }) {
  return {
    async registrar({ intervenienteId = null, acao, entidade = 'interveniente', registroId = null, ip = null, userAgent = null }) {
      const campos = {
        acao,
        entidade,
        registro_id: registroId === null ? null : Number(registroId),
        interveniente_id: intervenienteId === null ? null : Number(intervenienteId),
        data_hora: formatarInstante(agora()),
        ip: cortar(ip, LIMITE_IP),
        user_agent: cortar(userAgent, LIMITE_USER_AGENT),
      };
      const conexao = await pool.getConnection();
      try {
        await conexao.beginTransaction();
        const [[cabeca]] = await conexao.query('SELECT ultimo_hash FROM auditoria_cabeca WHERE id = 1 FOR UPDATE');
        const hashRegistro = calcularHashDoRegistro(cabeca.ultimo_hash, campos);
        const [resultado] = await conexao.query(
          `INSERT INTO log_auditoria (interveniente_id, acao, entidade, registro_id, data_hora, ip, user_agent, hash_anterior, hash_registro)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [campos.interveniente_id, acao, entidade, campos.registro_id, campos.data_hora, campos.ip, campos.user_agent, cabeca.ultimo_hash, hashRegistro],
        );
        await conexao.query('UPDATE auditoria_cabeca SET ultimo_id = ?, ultimo_hash = ? WHERE id = 1', [resultado.insertId, hashRegistro]);
        await conexao.commit();
      } catch (erro) {
        await conexao.rollback();
        throw erro;
      } finally {
        conexao.release();
      }
    },
  };
}

module.exports = { criarAuditoria, calcularHashDoRegistro, formatarInstante };
