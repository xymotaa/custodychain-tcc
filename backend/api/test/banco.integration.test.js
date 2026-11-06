// Autoria: Lucas Barros Mota (2026)
// Teste de integração OPT-IN: precisa do cctcc-mysql no ar e de CCTCC_TEST_DB=1.
// Recria o banco descartável MYSQL_TEST_DATABASE (nunca o banco da aplicação).
'use strict';

const { before, after, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const { opcoesConexao } = require('../src/infra/mysql');
const { aplicarMigrations } = require('../scripts/migrate');

const habilitado = process.env.CCTCC_TEST_DB === '1';
const BANCO_TESTE = process.env.MYSQL_TEST_DATABASE ?? 'custodychain_test';
const ERRNO_SIGNAL = 1644; // ER_SIGNAL_EXCEPTION: SIGNAL SQLSTATE '45000' dos triggers
const ERRNO_PRIVILEGIO = 1142; // ER_TABLEACCESS_DENIED_ERROR
const HASH_A = 'a'.repeat(64);

describe('banco MySQL (RN03, esquema, auditoria)', { skip: !habilitado && 'defina CCTCC_TEST_DB=1' }, () => {
  let ddl;
  let app;

  before(async () => {
    assert.match(BANCO_TESTE, /_test$/, 'recusado: o banco de teste deve terminar em _test');
    assert.notEqual(BANCO_TESTE, process.env.MYSQL_DATABASE, 'recusado: o banco de teste é o banco da aplicação');
    const semBanco = { ...opcoesConexao('ddl', null), multipleStatements: true };
    const admin = await mysql.createConnection(semBanco);
    await admin.query(`DROP DATABASE IF EXISTS \`${BANCO_TESTE}\``);
    await admin.query(`CREATE DATABASE \`${BANCO_TESTE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    await admin.end();

    ddl = await mysql.createConnection({ ...opcoesConexao('ddl', BANCO_TESTE), multipleStatements: true });
    await aplicarMigrations(ddl);
    app = mysql.createPool({ ...opcoesConexao('app', BANCO_TESTE), connectionLimit: 10 });
  });

  after(async () => {
    await app?.end();
    await ddl?.end();
  });

  const criarProcesso = async () => {
    const [r] = await app.query('INSERT INTO processo (numero) VALUES (?)', [`P-${crypto.randomUUID()}`]);
    return r.insertId;
  };

  const criarVestigio = async () => {
    const processoId = await criarProcesso();
    const rotulo = `RE-${crypto.randomUUID()}`.slice(0, 40);
    const [r] = await app.query(
      `INSERT INTO vestigio (processo_id, tipo_vestigio_id, rotulo_evidencia, rotulo_conjunto, descricao, hash_sha256)
       VALUES (?, 1, ?, 'RC-2026-001', 'Pistola calibre .40', ?)`, [processoId, rotulo, HASH_A]);
    return r.insertId;
  };

  const rejeitadoCom = (errno, trecho) => (erro) => {
    assert.equal(erro.errno, errno, erro.message);
    if (trecho) assert.match(erro.message, trecho);
    return true;
  };

  test('migrations aplicam do zero, são idempotentes e o seed de domínio existe', async () => {
    const [aplicadas] = await app.query('SELECT versao FROM schema_migrations ORDER BY versao');
    assert.deepEqual(aplicadas.map((l) => l.versao),
      ['001_esquema.sql', '002_protecao_rn03.sql', '003_seed_dominio.sql', '004_revisao_rn16_perfil.sql']);
    assert.deepEqual(await aplicarMigrations(ddl), []);

    const [perfis] = await app.query('SELECT codigo FROM perfil ORDER BY id');
    assert.deepEqual(perfis.map((l) => l.codigo), ['ADMIN', 'CUSTODIA', 'COLETOR', 'PERITO', 'EXTERNO']);
    const [[{ total }]] = await app.query('SELECT COUNT(*) AS total FROM tipo_vestigio');
    assert.equal(total, 7);
    const [[{ usuarios }]] = await app.query('SELECT COUNT(*) AS usuarios FROM interveniente');
    assert.equal(usuarios, 0, 'a fatia 0 não cria usuários');
  });

  test('nenhuma FK usa CASCADE ou SET NULL', async () => {
    const [regras] = await app.query(
      `SELECT DISTINCT delete_rule AS regra FROM information_schema.referential_constraints
       WHERE constraint_schema = ?`, [BANCO_TESTE]);
    assert.deepEqual(regras, [{ regra: 'RESTRICT' }]);
  });

  test('usuário da aplicação não tem privilégio de DELETE, DROP, ALTER nem TRIGGER', async () => {
    const processoId = await criarProcesso();
    await assert.rejects(app.query('DELETE FROM processo WHERE id = ?', [processoId]), rejeitadoCom(ERRNO_PRIVILEGIO));
    await assert.rejects(app.query('DROP TABLE processo'), rejeitadoCom(ERRNO_PRIVILEGIO));
    await assert.rejects(app.query('ALTER TABLE processo ADD COLUMN x INT'), rejeitadoCom(ERRNO_PRIVILEGIO));
    await assert.rejects(app.query('DROP TRIGGER trg_processo_bd'), (erro) => erro.errno === 1142 || erro.errno === 1227);
  });

  test('o trigger nega DELETE até para o usuário de DDL (segunda camada)', async () => {
    const processoId = await criarProcesso();
    await assert.rejects(ddl.query('DELETE FROM processo WHERE id = ?', [processoId]),
      rejeitadoCom(ERRNO_SIGNAL, /RN03: exclusão negada em processo/));
    const [[{ total }]] = await app.query('SELECT COUNT(*) AS total FROM processo WHERE id = ?', [processoId]);
    assert.equal(total, 1);
  });

  test('UPDATE de coluna imutável do vestígio é negado; de coluna mutável é permitido', async () => {
    const id = await criarVestigio();
    for (const [coluna, valor] of [['descricao', 'adulterada'], ['rotulo_evidencia', 'RE-X'],
      ['hash_sha256', 'b'.repeat(64)], ['criado_em', '2000-01-01 00:00:00']]) {
      await assert.rejects(app.query(`UPDATE vestigio SET ${coluna} = ? WHERE id = ?`, [valor, id]),
        rejeitadoCom(ERRNO_SIGNAL, /RN03: coluna imutável em vestigio/), coluna);
    }
    await app.query("UPDATE vestigio SET estado = 'Coletado', etapa_atual = 2 WHERE id = ?", [id]);
    const [[linha]] = await app.query('SELECT estado, descricao, hash_sha256 FROM vestigio WHERE id = ?', [id]);
    assert.deepEqual(linha, { estado: 'Coletado', descricao: 'Pistola calibre .40', hash_sha256: HASH_A });
  });

  test('o CHECK rejeita estado fora dos 9 estados do domínio', async () => {
    const id = await criarVestigio();
    await assert.rejects(app.query("UPDATE vestigio SET estado = 'Inventado' WHERE id = ?", [id]),
      (erro) => erro.errno === 3819); // ER_CHECK_CONSTRAINT_VIOLATED
  });

  test('registro_ledger: envelope imutável, andamento do outbox mutável, origem única', async () => {
    const envelope = '{"b":1,"a":2}'; // ordem preservada byte a byte (LONGTEXT, não JSON)
    const inserir = () => app.query(
      `INSERT INTO registro_ledger (operation_id, tipo_envelope, envelope_json, hash_canonico,
         entidade_origem, registro_origem_id, evento) VALUES (?, 'SIGNED_OPERATION', ?, ?, 'vestigio', 7, 'CADASTRO')`,
      [`urn:uuid:${crypto.randomUUID()}`, envelope, HASH_A]);
    const [r] = await inserir();

    const [[lido]] = await app.query('SELECT envelope_json, estado FROM registro_ledger WHERE id = ?', [r.insertId]);
    assert.equal(lido.envelope_json, envelope);
    assert.equal(lido.estado, 'PENDENTE');

    await assert.rejects(app.query('UPDATE registro_ledger SET envelope_json = ? WHERE id = ?', ['{}', r.insertId]),
      rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('UPDATE registro_ledger SET hash_canonico = ? WHERE id = ?', ['c'.repeat(64), r.insertId]),
      rejeitadoCom(ERRNO_SIGNAL));
    await app.query("UPDATE registro_ledger SET estado = 'PROCESSANDO', tentativas = 1 WHERE id = ?", [r.insertId]);

    await assert.rejects(inserir(), (erro) => erro.code === 'ER_DUP_ENTRY'); // idempotência por origem+evento
  });

  const criarInterveniente = async (perfilId = 3) => {
    const sufixo = crypto.randomUUID().slice(0, 8);
    const [r] = await app.query(
      `INSERT INTO interveniente (perfil_id, login, nome, did, senha_hash) VALUES (?, ?, 'Teste', ?, 'hash')`,
      [perfilId, `u-${sufixo}`, `did:legal:delegate:${sufixo}`]);
    return r.insertId;
  };

  test('interveniente: perfil_id e did imutáveis; chave pública preenchida uma vez', async () => {
    const id = await criarInterveniente();
    await assert.rejects(app.query('UPDATE interveniente SET perfil_id = 1 WHERE id = ?', [id]),
      rejeitadoCom(ERRNO_SIGNAL, /RN03: coluna imutável em interveniente/));
    await app.query("UPDATE interveniente SET key_id = 'k#1', public_key_multibase = 'zAbc' WHERE id = ?", [id]);
    await assert.rejects(app.query("UPDATE interveniente SET public_key_multibase = 'zOutra' WHERE id = ?", [id]),
      rejeitadoCom(ERRNO_SIGNAL));
    await app.query('UPDATE interveniente SET deve_trocar_senha = 0 WHERE id = ?', [id]);
  });

  test('RN16: o banco recusa aprovador igual ao criador em movimentacao e descarte', async () => {
    const quem = await criarInterveniente();
    const outro = await criarInterveniente();
    const vestigioId = await criarVestigio();
    const [m] = await app.query(
      "INSERT INTO movimentacao (vestigio_id, tipo, etapa, criado_por_id) VALUES (?, 'REMESSA', 1, ?)", [vestigioId, quem]);
    await assert.rejects(app.query('UPDATE movimentacao SET aprovado_por_id = ? WHERE id = ?', [quem, m.insertId]),
      (erro) => erro.errno === 3819);
    await app.query('UPDATE movimentacao SET aprovado_por_id = ? WHERE id = ?', [outro, m.insertId]);

    const [a] = await app.query(
      "INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'AUTORIZACAO', 'a.pdf', ?)", [vestigioId, HASH_A]);
    const [d] = await app.query(
      `INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, solicitado_por_id)
       VALUES (?, 'DESCARTE', 'did:legal:judge:x', ?, ?)`, [vestigioId, a.insertId, quem]);
    await assert.rejects(app.query('UPDATE descarte SET aprovado_por_id = ? WHERE id = ?', [quem, d.insertId]),
      (erro) => erro.errno === 3819);
    await app.query('UPDATE descarte SET aprovado_por_id = ? WHERE id = ?', [outro, d.insertId]);
  });

  test('REPLACE e INSERT ... ON DUPLICATE KEY UPDATE não contornam a proteção', async () => {
    await assert.rejects(app.query(
      "REPLACE INTO perfil (id, codigo, nome, metodo_did) VALUES (1, 'ADMIN', 'x', 'did:legal:admin')"),
    rejeitadoCom(ERRNO_PRIVILEGIO));
    await assert.rejects(app.query(
      "INSERT INTO perfil (id, codigo, nome, metodo_did) VALUES (1, 'XX', 'x', 'y') ON DUPLICATE KEY UPDATE codigo = 'XX'"),
    rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('TRUNCATE TABLE perfil'), rejeitadoCom(ERRNO_PRIVILEGIO));
  });

  test('log_auditoria é totalmente imutável', async () => {
    await app.query(`INSERT INTO log_auditoria (acao, entidade, hash_anterior, hash_registro) VALUES ('X','y',?,?)`,
      [HASH_A, crypto.randomBytes(32).toString('hex')]);
    await assert.rejects(app.query("UPDATE log_auditoria SET acao = 'Z'"), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('DELETE FROM log_auditoria'), rejeitadoCom(ERRNO_PRIVILEGIO));
  });

  test('cadeia de auditoria não bifurca com inserções concorrentes (SELECT ... FOR UPDATE na cabeça)', async () => {
    const GENESE = '0'.repeat(64);
    const TOTAL = 30;

    async function anexarRegistro(sequencia) {
      const conexao = await app.getConnection();
      try {
        await conexao.beginTransaction();
        const [[cabeca]] = await conexao.query('SELECT ultimo_hash FROM auditoria_cabeca WHERE id = 1 FOR UPDATE');
        const hashRegistro = crypto.createHash('sha256')
          .update(`${cabeca.ultimo_hash}|ACAO|vestigio|${sequencia}`).digest('hex');
        const [r] = await conexao.query(
          `INSERT INTO log_auditoria (acao, entidade, registro_id, hash_anterior, hash_registro)
           VALUES ('ACAO', 'vestigio', ?, ?, ?)`, [sequencia, cabeca.ultimo_hash, hashRegistro]);
        await conexao.query('UPDATE auditoria_cabeca SET ultimo_id = ?, ultimo_hash = ? WHERE id = 1', [r.insertId, hashRegistro]);
        await conexao.commit();
      } catch (erro) {
        await conexao.rollback();
        throw erro;
      } finally {
        conexao.release();
      }
    }

    await Promise.all(Array.from({ length: TOTAL }, (_, i) => anexarRegistro(i)));

    const [linhas] = await app.query(
      "SELECT hash_anterior, hash_registro FROM log_auditoria WHERE acao = 'ACAO' ORDER BY id");
    assert.equal(linhas.length, TOTAL);
    assert.equal(linhas[0].hash_anterior, GENESE);
    for (let i = 1; i < TOTAL; i += 1) {
      assert.equal(linhas[i].hash_anterior, linhas[i - 1].hash_registro, `elo ${i}: a cadeia bifurcou`);
    }
    const [[cabeca]] = await app.query('SELECT ultimo_hash FROM auditoria_cabeca WHERE id = 1');
    assert.equal(cabeca.ultimo_hash, linhas[TOTAL - 1].hash_registro);
  });
});
