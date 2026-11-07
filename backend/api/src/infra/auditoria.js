// Autoria: Lucas Barros Mota (2026)
// Trilha de auditoria encadeada por hash (RN14): hash_registro = SHA-256(hash_anterior + hash canônico dos
// campos do registro). A linha única de auditoria_cabeca é travada (FOR UPDATE) para serializar a cadeia.
// Nunca grava senha, token, corpo de requisição nem o login digitado por quem não foi identificado.
'use strict';

const crypto = require('node:crypto');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { formatarInstante } = require('./instantes');

const LIMITE_IP = 45;
const LIMITE_USER_AGENT = 255;

const cortar = (texto, limite) => (typeof texto === 'string' && texto.length > 0 ? texto.slice(0, limite) : null);

function calcularHashDoRegistro(hashAnterior, campos) {
  return crypto.createHash('sha256').update(hashAnterior + hashCanonico(campos), 'utf8').digest('hex');
}

const HASH_DA_GENESE = '0'.repeat(64);

/** Os campos que entram no hash de um registro, na forma gravada em log_auditoria (ver anexarNaCadeia). */
const camposDoRegistroGravado = (registro) => ({
  acao: registro.acao,
  entidade: registro.entidade,
  registro_id: registro.registro_id === null ? null : Number(registro.registro_id),
  interveniente_id: registro.interveniente_id === null ? null : Number(registro.interveniente_id),
  data_hora: registro.data_hora,
  ip: registro.ip,
  user_agent: registro.user_agent,
});

/**
 * Confere a cadeia da trilha (RN14) sem acessar o banco. `registros` vêm de log_auditoria ordenados por id (com
 * data_hora como texto, como o pool a devolve) e `cabeca` é a linha de auditoria_cabeca. Rupturas:
 *   - `hash_anterior`: o registro não encadeia com o hash do anterior (ou o primeiro não parte da gênese);
 *   - `hash_registro`: o hash gravado não corresponde aos campos do próprio registro (conteúdo alterado);
 *   - `lacuna_de_id`: faltam ids E o encadeamento quebrou ali (registro apagado no meio da trilha);
 *   - `cabeca_divergente`: a cabeça não aponta para o último registro (registro apagado do fim ou cabeça adulterada).
 * Um salto de id com a cadeia intacta NÃO é ruptura: o InnoDB queima ids de INSERTs desfeitos por rollback. Fica como aviso.
 */
function verificarTrilha(registros, cabeca) {
  const rupturas = [];
  const avisos = [];
  let hashEsperado = HASH_DA_GENESE;
  let idAnterior = null;
  for (const registro of registros) {
    const id = Number(registro.id);
    const faltaramIds = idAnterior !== null && id > idAnterior + 1;
    const naoEncadeia = registro.hash_anterior !== hashEsperado;
    if (naoEncadeia) rupturas.push({ id, tipo: faltaramIds ? 'lacuna_de_id' : 'hash_anterior' });
    else if (faltaramIds) avisos.push({ id, tipo: 'id_queimado', detalhe: `ids ${idAnterior + 1} a ${id - 1} ausentes com a cadeia íntegra` });
    if (calcularHashDoRegistro(registro.hash_anterior, camposDoRegistroGravado(registro)) !== registro.hash_registro) {
      rupturas.push({ id, tipo: 'hash_registro' });
    }
    hashEsperado = registro.hash_registro;
    idAnterior = id;
  }
  const ultimo = registros.at(-1);
  const cabecaEsperada = ultimo
    ? { ultimo_id: Number(ultimo.id), ultimo_hash: ultimo.hash_registro }
    : { ultimo_id: null, ultimo_hash: HASH_DA_GENESE };
  const idDaCabeca = cabeca.ultimo_id === null || cabeca.ultimo_id === undefined ? null : Number(cabeca.ultimo_id);
  if (cabeca.ultimo_hash !== cabecaEsperada.ultimo_hash || idDaCabeca !== cabecaEsperada.ultimo_id) {
    rupturas.push({ id: idDaCabeca, tipo: 'cabeca_divergente' });
  }
  return { integra: rupturas.length === 0, total: registros.length, rupturas, avisos };
}

/**
 * Acrescenta um registro à cadeia DENTRO da transação da conexão recebida: trava a linha-cabeça
 * (FOR UPDATE), encadeia pelo último hash e avança a cabeça. Quem chama controla commit e rollback, então
 * a auditoria de uma mudança confirma ou desfaz junto com ela.
 */
async function anexarNaCadeia(conexao, evento, agora = () => new Date()) {
  const { intervenienteId = null, acao, entidade = 'interveniente', registroId = null, ip = null, userAgent = null } = evento;
  const campos = {
    acao,
    entidade,
    registro_id: registroId === null ? null : Number(registroId),
    interveniente_id: intervenienteId === null ? null : Number(intervenienteId),
    data_hora: formatarInstante(agora()),
    ip: cortar(ip, LIMITE_IP),
    user_agent: cortar(userAgent, LIMITE_USER_AGENT),
  };
  const [[cabeca]] = await conexao.query('SELECT ultimo_hash FROM auditoria_cabeca WHERE id = 1 FOR UPDATE');
  const hashRegistro = calcularHashDoRegistro(cabeca.ultimo_hash, campos);
  const [resultado] = await conexao.query(
    `INSERT INTO log_auditoria (interveniente_id, acao, entidade, registro_id, data_hora, ip, user_agent, hash_anterior, hash_registro)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [campos.interveniente_id, acao, entidade, campos.registro_id, campos.data_hora, campos.ip, campos.user_agent, cabeca.ultimo_hash, hashRegistro],
  );
  await conexao.query('UPDATE auditoria_cabeca SET ultimo_id = ?, ultimo_hash = ? WHERE id = 1', [resultado.insertId, hashRegistro]);
}

/** Auditoria que abre e fecha a própria transação (eventos que não acompanham outra mudança). */
function criarAuditoria({ pool, agora = () => new Date() }) {
  return {
    async registrar(evento) {
      const conexao = await pool.getConnection();
      try {
        await conexao.beginTransaction();
        await anexarNaCadeia(conexao, evento, agora);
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

/** Auditoria que participa da transação já aberta em `conexao`. */
function criarAuditoriaNaTransacao(conexao, agora = () => new Date()) {
  return { registrar: (evento) => anexarNaCadeia(conexao, evento, agora) };
}

module.exports = {
  criarAuditoria, criarAuditoriaNaTransacao, calcularHashDoRegistro, verificarTrilha, HASH_DA_GENESE, formatarInstante,
};
