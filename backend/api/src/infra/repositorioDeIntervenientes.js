// Autoria: Lucas Barros Mota (2026)
// Acesso à tabela interveniente (e credencial do próprio interveniente). SQL puro e parametrizado.
// Usa o papel "app" do banco: SELECT/INSERT/UPDATE apenas (RN03).
'use strict';

const { lerInstante, formatarInstante } = require('./instantes');
const { contem } = require('./padraoLike');

const COLUNAS = `
  i.id, i.login, i.nome, i.did, i.senha_hash AS senhaHash, i.deve_trocar_senha AS deveTrocarSenha,
  i.key_id AS keyId, i.public_key_multibase AS publicKeyMultibase,
  i.identidade_estado AS identidadeEstado, i.situacao, p.codigo AS perfilCodigo, p.nome AS perfilNome,
  p.metodo_did AS metodoDid, i.cargo, i.instituicao, i.matricula`;
const BASE = `SELECT ${COLUNAS} FROM interveniente i JOIN perfil p ON p.id = i.perfil_id`;

const paraUsuario = (linha) => (linha ? { ...linha, id: String(linha.id), deveTrocarSenha: Boolean(linha.deveTrocarSenha) } : null);

/** WHERE da busca de usuários; todos os valores vão ligados ao SQL. */
function condicoesDeUsuarios({ texto, perfilCodigo, cargo, instituicao, situacao }) {
  const condicoes = [];
  const valores = [];
  if (texto) {
    condicoes.push("(i.nome LIKE ? ESCAPE '|' OR i.login LIKE ? ESCAPE '|')");
    valores.push(contem(texto), contem(texto));
  }
  for (const [coluna, valor] of [['p.codigo', perfilCodigo], ['i.cargo', cargo], ['i.instituicao', instituicao], ['i.situacao', situacao]]) {
    if (valor) {
      condicoes.push(`${coluna} = ?`);
      valores.push(valor);
    }
  }
  return { onde: condicoes.length ? ` WHERE ${condicoes.join(' AND ')}` : '', valores };
}

function criarRepositorioDeIntervenientes(executor) {
  return {
    async buscarPorLogin(login) {
      const [linhas] = await executor.query(`${BASE} WHERE i.login = ? LIMIT 1`, [login]);
      return paraUsuario(linhas[0]);
    },

    async buscarPorId(id) {
      const [linhas] = await executor.query(`${BASE} WHERE i.id = ? LIMIT 1`, [id]);
      return paraUsuario(linhas[0]);
    },

    /**
     * Página de usuários (T-10). `texto` casa com o nome OU o login (contém; a collation ignora maiúsculas e acentos); os demais filtros são
     * iguais ao valor. Ordem: nome e depois id. A contagem usa as mesmas condições.
     */
    async pesquisar({ filtros = {}, limite, deslocamento }) {
      const { onde, valores } = condicoesDeUsuarios(filtros);
      const [linhas] = await executor.query(`${BASE}${onde} ORDER BY i.nome, i.id LIMIT ? OFFSET ?`, [...valores, limite, deslocamento]);
      return linhas.map(paraUsuario);
    },

    async contar({ filtros = {} }) {
      const { onde, valores } = condicoesDeUsuarios(filtros);
      const [[{ total }]] = await executor.query(`SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id${onde}`, valores);
      return Number(total);
    },

    /** `{ <id>: nome }` dos usuários pedidos (rótulos da linha do tempo e das movimentações, numa só consulta). */
    async nomesPorIds(ids) {
      if (ids.length === 0) return {};
      const [linhas] = await executor.query('SELECT id, nome FROM interveniente WHERE id IN (?)', [ids]);
      return Object.fromEntries(linhas.map((linha) => [String(linha.id), linha.nome]));
    },

    /** Usuários ativos, com identidade ativa e VC de permissão vigente, dos perfis dados (candidatos a destinatário). */
    async listarAptosPorPerfis({ perfisCodigos, agora }) {
      const [linhas] = await executor.query(
        `${BASE} WHERE i.situacao = 'ATIVO' AND i.identidade_estado = 'ATIVA' AND p.codigo IN (?)
            AND EXISTS (SELECT 1 FROM credencial c WHERE c.titular_id = i.id AND c.tipo = 'PERMISSAO'
                          AND c.situacao = 'VIGENTE' AND c.valida_ate > ?)
          ORDER BY i.id`,
        [perfisCodigos, formatarInstante(agora)],
      );
      return linhas.map(paraUsuario);
    },

    async buscarMetodoDid(perfilCodigo) {
      const [linhas] = await executor.query('SELECT metodo_did AS metodoDid FROM perfil WHERE codigo = ?', [perfilCodigo]);
      return linhas[0]?.metodoDid ?? null;
    },

    /** Lê a linha travando-a até o fim da transação: serializa quem decide sobre o mesmo interveniente. */
    async travarPorId(id) {
      const [linhas] = await executor.query(`${BASE} WHERE i.id = ? FOR UPDATE`, [id]);
      return paraUsuario(linhas[0]);
    },

    async existeAdminAtivo() {
      const [linhas] = await executor.query(
        `SELECT 1 FROM interveniente i JOIN perfil p ON p.id = i.perfil_id
         WHERE p.codigo = 'ADMIN' AND i.situacao = 'ATIVO' LIMIT 1`,
      );
      return linhas.length > 0;
    },

    /**
     * Cria o interveniente GERADO, sem chave e com troca de senha obrigatória. Reserva login e DID: lança
     * ER_DUP_ENTRY se qualquer um já existe.
     */
    async criarGerado({ perfilCodigo, login, nome, did, senhaHash, cargo = null, instituicao = null, matricula = null }) {
      const [resultado] = await executor.query(
        `INSERT INTO interveniente (perfil_id, login, nome, did, senha_hash, deve_trocar_senha, identidade_estado, situacao, cargo, instituicao, matricula)
         SELECT id, ?, ?, ?, ?, 1, 'DESCONHECIDA', 'GERADO', ?, ?, ? FROM perfil WHERE codigo = ?`,
        [login, nome, did, senhaHash, cargo, instituicao, matricula, perfilCodigo],
      );
      return String(resultado.insertId);
    },

    /** Cria o administrador ainda sem chave: o estado só vira ATIVA depois do registro no ledger. */
    async criarAdminPendente({ login, nome, did, senhaHash }) {
      const [resultado] = await executor.query(
        `INSERT INTO interveniente (perfil_id, login, nome, did, senha_hash, deve_trocar_senha, identidade_estado, situacao)
         SELECT id, ?, ?, ?, ?, 0, 'PENDENTE_ATIVACAO', 'GERADO' FROM perfil WHERE codigo = 'ADMIN'`,
        [login, nome, did, senhaHash],
      );
      return String(resultado.insertId);
    },

    /** Preenche a projeção da identidade (chave só pode ser gravada uma vez; trigger RN03). */
    async ativarIdentidade({ id, keyId, publicKeyMultibase }) {
      await executor.query(
        `UPDATE interveniente
            SET key_id = ?, public_key_multibase = ?, identidade_estado = 'ATIVA', situacao = 'ATIVO',
                ativado_em = COALESCE(ativado_em, UTC_TIMESTAMP(6))
          WHERE id = ?`,
        [keyId, publicKeyMultibase, id],
      );
    },

    /** Confirmado o registro do DID no ledger: grava a chave (uma vez) e marca a ativação como pendente. */
    async projetarRegistroDeDid({ id, keyId, publicKeyMultibase }) {
      await executor.query(
        `UPDATE interveniente SET key_id = ?, public_key_multibase = ?, identidade_estado = 'PENDENTE_ATIVACAO'
          WHERE id = ? AND identidade_estado IN ('DESCONHECIDA','PENDENTE_ATIVACAO') AND (key_id IS NULL OR key_id = ?)`,
        [keyId, publicKeyMultibase, id, keyId],
      );
    },

    /** Confirmada a ativação do DID no ledger. */
    async projetarAtivacaoDeDid({ id }) {
      await executor.query("UPDATE interveniente SET identidade_estado = 'ATIVA' WHERE id = ? AND identidade_estado = 'PENDENTE_ATIVACAO'", [id]);
    },

    /** Confirmada a VC de permissão: o usuário passa a poder entrar. */
    async projetarUsuarioAtivo({ id }) {
      await executor.query(
        `UPDATE interveniente SET situacao = 'ATIVO', ativado_em = COALESCE(ativado_em, UTC_TIMESTAMP(6))
          WHERE id = ? AND situacao = 'GERADO'`,
        [id],
      );
    },

    /** Confirmada a rotação no ledger: nova senha, nova chave e fim da troca obrigatória, de uma vez. */
    async aplicarRotacaoDeChave({ id, senhaHash, keyId, publicKeyMultibase }) {
      await executor.query(
        'UPDATE interveniente SET senha_hash = ?, key_id = ?, public_key_multibase = ?, deve_trocar_senha = 0 WHERE id = ?',
        [senhaHash, keyId, publicKeyMultibase, id],
      );
    },

    /** Reset administrativo confirmado no ledger: senha provisória, chave nova e troca obrigatória (D1), de uma vez. */
    async aplicarResetDeSenha({ id, senhaHash, keyId, publicKeyMultibase }) {
      await executor.query(
        'UPDATE interveniente SET senha_hash = ?, key_id = ?, public_key_multibase = ?, deve_trocar_senha = 1 WHERE id = ?',
        [senhaHash, keyId, publicKeyMultibase, id],
      );
    },

    /** Administradores ativos com VC vigente: quem ainda consegue assinar as ações administrativas (RN17). */
    async contarAdministradoresAptos(agora) {
      const [[{ total }]] = await executor.query(
        `SELECT COUNT(*) AS total FROM interveniente i JOIN perfil p ON p.id = i.perfil_id
          WHERE p.codigo = 'ADMIN' AND i.situacao = 'ATIVO' AND i.identidade_estado = 'ATIVA'
            AND EXISTS (SELECT 1 FROM credencial c WHERE c.titular_id = i.id AND c.tipo = 'PERMISSAO'
                          AND c.situacao = 'VIGENTE' AND c.valida_ate > ?)`,
        [formatarInstante(agora)],
      );
      return Number(total);
    },

    /** Confirmada a revogação no ledger (RN17): a VC deixa de ser vigente. Condicional, então reaplicar é inofensivo. */
    async revogarCredencial({ identificador }) {
      await executor.query("UPDATE credencial SET situacao = 'REVOGADA' WHERE identificador = ? AND situacao = 'VIGENTE'", [identificador]);
    },

    async atualizarSenhaHash({ id, senhaHash }) {
      await executor.query('UPDATE interveniente SET senha_hash = ? WHERE id = ?', [senhaHash, id]);
    },

    async buscarCredencialDePermissaoVigente(titularId) {
      const [linhas] = await executor.query(
        `SELECT identificador, valida_ate AS validaAte FROM credencial
          WHERE titular_id = ? AND tipo = 'PERMISSAO' AND situacao = 'VIGENTE'
          ORDER BY id DESC LIMIT 1`,
        [titularId],
      );
      return linhas[0] ? { identificador: linhas[0].identificador, validaAte: lerInstante(linhas[0].validaAte) } : null;
    },

    async inserirCredencialDePermissao({ identificador, titularId, emissorId, emitidaEm, validaAte }) {
      await executor.query(
        `INSERT INTO credencial (identificador, tipo, situacao, titular_id, emissor_id, emitida_em, valida_ate)
         VALUES (?, 'PERMISSAO', 'VIGENTE', ?, ?, ?, ?)`,
        [identificador, titularId, emissorId, emitidaEm, validaAte],
      );
    },
  };
}

module.exports = { criarRepositorioDeIntervenientes };
