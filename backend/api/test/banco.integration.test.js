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
const { criarUnidadeDeTrabalho } = require('../src/infra/unidadeDeTrabalho');
const { criarProjetores } = require('../src/application/projetores');
const { criarProcessadorDaOutbox } = require('../src/application/outbox');
const { calcularHashDoRegistro } = require('../src/infra/auditoria');
const { definirContratoDoLedger } = require('../suporte-teste/contratoDoLedger');
const { definirContratoDeVestigios } = require('../suporte-teste/contratoDeVestigios');
const { definirContratoDeCustodia } = require('../suporte-teste/contratoDeCustodia');
const { definirContratoDeVinculos } = require('../suporte-teste/contratoDeVinculos');
const { definirContratoDeConsultas } = require('../suporte-teste/contratoDeConsultas');
const { criarCasosDeUsoDeVestigios } = require('../src/application/vestigios');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');
const adulteracao = require('../scripts/adulteracao');
const { criarEncerramentoDeSinteticos } = require('../src/application/encerramentoDeSinteticos');
const { criarRepositorioDeProcedimentosSinteticos } = require('../src/infra/repositorioDeProcedimentosSinteticos');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { criarArmazemDeAnexos } = require('../src/infra/armazemDeAnexos');
const { criarCasosDeProcessos } = require('../src/application/processos');

const habilitado = process.env.CCTCC_TEST_DB === '1';
const BANCO_TESTE = process.env.MYSQL_TEST_DATABASE ?? 'custodychain_test';
const ERRNO_SIGNAL = 1644; // ER_SIGNAL_EXCEPTION: SIGNAL SQLSTATE '45000' dos triggers
const ERRNO_PRIVILEGIO = 1142; // ER_TABLEACCESS_DENIED_ERROR
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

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
      ['001_esquema.sql', '002_protecao_rn03.sql', '003_seed_dominio.sql', '004_revisao_rn16_perfil.sql',
        '005_outbox_e_rotacao_de_chave.sql', '006_cadastro_de_vestigio.sql', '007_ciclo_de_custodia.sql', '008_destinacao_final.sql',
        '009_cargo_do_externo.sql', '010_dados_de_transporte.sql', '011_atributos_do_vestigio.sql', '012_vinculo_e_procedimento.sql',
        '013_destinacao_e_recusa.sql', '014_destinacao_determinada.sql', '015_escala_e_nao_conformidade.sql']);
    assert.deepEqual(await aplicarMigrations(ddl), []);

    const [perfis] = await app.query('SELECT codigo FROM perfil ORDER BY id');
    assert.deepEqual(perfis.map((l) => l.codigo), ['ADMIN', 'CUSTODIA', 'COLETOR', 'PERITO', 'EXTERNO']);
    const [[{ total }]] = await app.query('SELECT COUNT(*) AS total FROM tipo_vestigio');
    assert.equal(total, 17, '7 do catálogo original + 7 rótulos do formulário (006) + 3 do catálogo de atributos (011)');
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

  test('011: os atributos do tipo são imutáveis depois do cadastro (RN03), inclusive para apagá-los; vestígio sem atributos segue editável nas colunas mutáveis', async () => {
    const id = await criarVestigio();
    const atributos = JSON.stringify({ calibre: '.40', numeroSerie: 'SINT-0001' });
    const [[semAtributos]] = await app.query('SELECT atributos FROM vestigio WHERE id = ?', [id]);
    assert.equal(semAtributos.atributos, null);
    await assert.rejects(app.query('UPDATE vestigio SET atributos = ? WHERE id = ?', [atributos, id]),
      rejeitadoCom(ERRNO_SIGNAL, /RN03: coluna imutável em vestigio/), 'nem preencher depois do cadastro');

    const processoId = await criarProcesso();
    const [inserido] = await app.query(
      `INSERT INTO vestigio (processo_id, tipo_vestigio_id, rotulo_evidencia, rotulo_conjunto, descricao, hash_sha256, atributos)
       VALUES (?, 1, ?, 'RC-2026-001', 'Pistola', ?, ?)`, [processoId, `RE-${crypto.randomUUID()}`.slice(0, 40), HASH_A, atributos]);
    const [[gravado]] = await app.query('SELECT atributos FROM vestigio WHERE id = ?', [inserido.insertId]);
    assert.deepEqual(gravado.atributos, { calibre: '.40', numeroSerie: 'SINT-0001' }, 'o driver devolve a coluna JSON como objeto');
    for (const novo of [JSON.stringify({ calibre: '.40', numeroSerie: 'SINT-9999' }), null]) {
      await assert.rejects(app.query('UPDATE vestigio SET atributos = ? WHERE id = ?', [novo, inserido.insertId]),
        rejeitadoCom(ERRNO_SIGNAL, /RN03: coluna imutável em vestigio/));
    }
    await app.query('UPDATE vestigio SET atributos = ? WHERE id = ?', [JSON.stringify({ numeroSerie: 'SINT-0001', calibre: '.40' }), inserido.insertId]); // mesmo valor: não é alteração
    await app.query("UPDATE vestigio SET estado = 'Coletado', etapa_atual = 2 WHERE id = ?", [inserido.insertId]);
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

  test('interveniente: perfil_id, did e login imutáveis; a chave só muda em par (rotação) e nunca é apagada', async () => {
    const id = await criarInterveniente();
    await assert.rejects(app.query('UPDATE interveniente SET perfil_id = 1 WHERE id = ?', [id]),
      rejeitadoCom(ERRNO_SIGNAL, /RN03: coluna imutável em interveniente/));
    await assert.rejects(app.query("UPDATE interveniente SET login = 'outro' WHERE id = ?", [id]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("UPDATE interveniente SET key_id = 'k#1' WHERE id = ?", [id]), rejeitadoCom(ERRNO_SIGNAL),
      'preencher só metade da chave');
    await app.query("UPDATE interveniente SET key_id = 'k#1', public_key_multibase = 'zAbc' WHERE id = ?", [id]);
    await assert.rejects(app.query("UPDATE interveniente SET public_key_multibase = 'zOutra' WHERE id = ?", [id]),
      rejeitadoCom(ERRNO_SIGNAL), 'mesma key_id com outra chave pública');
    await assert.rejects(app.query("UPDATE interveniente SET key_id = 'k#2' WHERE id = ?", [id]), rejeitadoCom(ERRNO_SIGNAL),
      'nova key_id com a mesma chave pública');
    await assert.rejects(app.query('UPDATE interveniente SET key_id = NULL, public_key_multibase = NULL WHERE id = ?', [id]),
      rejeitadoCom(ERRNO_SIGNAL), 'apagar a chave');
    await app.query("UPDATE interveniente SET key_id = 'k#2', public_key_multibase = 'zNova' WHERE id = ?", [id]); // rotação
    await app.query('UPDATE interveniente SET deve_trocar_senha = 0 WHERE id = ?', [id]);
    const [[linha]] = await app.query('SELECT key_id, public_key_multibase FROM interveniente WHERE id = ?', [id]);
    assert.deepEqual({ ...linha }, { key_id: 'k#2', public_key_multibase: 'zNova' });
  });

  test('registro_ledger: solicitante_id é imutável; lease e erro acompanham o andamento', async () => {
    const solicitante = await criarInterveniente();
    const outro = await criarInterveniente();
    const [r] = await app.query(
      `INSERT INTO registro_ledger (operation_id, tipo_envelope, envelope_json, hash_canonico, solicitante_id,
         entidade_origem, registro_origem_id, evento) VALUES (?, 'DID_REGISTRO', '{}', ?, ?, 'interveniente', ?, 'E#1')`,
      [`urn:uuid:${crypto.randomUUID()}`, HASH_A, solicitante, solicitante]);
    await assert.rejects(app.query('UPDATE registro_ledger SET solicitante_id = ? WHERE id = ?', [outro, r.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await app.query(
      "UPDATE registro_ledger SET estado = 'PROCESSANDO', lease_token = ?, erro_codigo = 'X', erro = 'y' WHERE id = ?", ['f'.repeat(32), r.insertId]);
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

  test('movimentacao (migration 007): estado anterior e operação da remessa imutáveis, lacre_confere preenchido uma vez, situação FALHA válida', async () => {
    const criador = await criarInterveniente();
    const vestigioId = await criarVestigio();
    const operacao = `urn:uuid:${crypto.randomUUID()}`;
    const [m] = await app.query(
      `INSERT INTO movimentacao (vestigio_id, tipo, etapa, criado_por_id, estado_anterior, remessa_operation_id)
       VALUES (?, 'REMESSA', 6, ?, 'Recebido', ?)`, [vestigioId, criador, operacao]);
    await assert.rejects(app.query("UPDATE movimentacao SET estado_anterior = 'Coletado' WHERE id = ?", [m.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('UPDATE movimentacao SET remessa_operation_id = ? WHERE id = ?', [`urn:uuid:${crypto.randomUUID()}`, m.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("UPDATE movimentacao SET estado_anterior = 'Inventado' WHERE id = ?", [m.insertId]), (erro) => erro.errno === 3819 || erro.errno === ERRNO_SIGNAL);
    await assert.rejects(app.query(
      "INSERT INTO movimentacao (vestigio_id, tipo, etapa, criado_por_id, estado_anterior) VALUES (?, 'REMESSA', 6, ?, 'Inventado')", [vestigioId, criador]),
    (erro) => erro.errno === 3819);
    await assert.rejects(app.query(
      "INSERT INTO movimentacao (vestigio_id, tipo, etapa, criado_por_id, remessa_operation_id) VALUES (?, 'REMESSA', 6, ?, ?)", [vestigioId, criador, operacao]),
    (erro) => erro.code === 'ER_DUP_ENTRY');

    await app.query('UPDATE movimentacao SET lacre_confere = 0 WHERE id = ?', [m.insertId]);
    await assert.rejects(app.query('UPDATE movimentacao SET lacre_confere = 1 WHERE id = ?', [m.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await app.query("UPDATE movimentacao SET situacao = 'FALHA' WHERE id = ?", [m.insertId]);
    await assert.rejects(app.query("UPDATE movimentacao SET situacao = 'INVENTADA' WHERE id = ?", [m.insertId]), (erro) => erro.errno === 3819);
  });

  test('descarte (migration 008): situação válida, operação única, did_magistrado nulo até a aprovação e imutável depois; nada se apaga (RN11)', async () => {
    const solicitante = await criarInterveniente();
    const aprovador = await criarInterveniente();
    const vestigioId = await criarVestigio();
    const [a] = await app.query(
      "INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'AUTORIZACAO', 'decisao.pdf', ?)", [vestigioId, HASH_A]);
    const operacao = `urn:uuid:${crypto.randomUUID()}`;
    const [d] = await app.query(
      `INSERT INTO descarte (vestigio_id, tipo, autorizacao_anexo_id, solicitado_por_id, observacao, solicitacao_operation_id)
       VALUES (?, 'DESCARTE', ?, ?, 'ofício sintético', ?)`, [vestigioId, a.insertId, solicitante, operacao]);
    const [[linha]] = await app.query('SELECT situacao, did_magistrado AS didMagistrado FROM descarte WHERE id = ?', [d.insertId]);
    assert.deepEqual({ ...linha }, { situacao: 'PENDENTE', didMagistrado: null });
    await assert.rejects(app.query(
      `INSERT INTO descarte (vestigio_id, tipo, autorizacao_anexo_id, solicitado_por_id, solicitacao_operation_id)
       VALUES (?, 'DESCARTE', ?, ?, ?)`, [vestigioId, a.insertId, solicitante, operacao]), (erro) => erro.code === 'ER_DUP_ENTRY');
    await assert.rejects(app.query("UPDATE descarte SET situacao = 'INVENTADA' WHERE id = ?", [d.insertId]), (erro) => erro.errno === 3819);

    await app.query("UPDATE descarte SET situacao = 'SOLICITADA' WHERE id = ?", [d.insertId]);
    await assert.rejects(app.query("UPDATE descarte SET observacao = 'outra' WHERE id = ?", [d.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("UPDATE descarte SET tipo = 'RESTITUICAO' WHERE id = ?", [d.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('UPDATE descarte SET solicitacao_operation_id = ? WHERE id = ?', [`urn:uuid:${crypto.randomUUID()}`, d.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query(
      "UPDATE descarte SET situacao = 'APROVADA', aprovado_por_id = ? WHERE id = ?", [solicitante, d.insertId]), (erro) => erro.errno === 3819);
    await app.query(
      "UPDATE descarte SET situacao = 'APROVADA', aprovado_por_id = ?, did_magistrado = 'did:legal:judge:x', executado_em = UTC_TIMESTAMP(6) WHERE id = ?", [aprovador, d.insertId]);
    await assert.rejects(app.query("UPDATE descarte SET did_magistrado = 'did:legal:judge:y' WHERE id = ?", [d.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(ddl.query('DELETE FROM descarte WHERE id = ?', [d.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('DELETE FROM descarte WHERE id = ?', [d.insertId]), rejeitadoCom(ERRNO_PRIVILEGIO));
  });

  test('vinculo_processo (migration 012): nada se apaga, só a revogação (vigente 1 -> NULL) evolui, uma vez; um vigente por usuário e procedimento', async () => {
    const titular = await criarInterveniente();
    const admin = await criarInterveniente();
    const processoId = await criarProcesso();
    const inserir = () => app.query(
      `INSERT INTO vinculo_processo (interveniente_id, processo_id, documento_tipo, documento_nome, documento_sha256, documento_tamanho, concedido_por_id)
       VALUES (?, ?, 'PORTARIA', 'portaria.pdf', ?, 10, ?)`, [titular, processoId, HASH_A, admin]);
    const [v] = await inserir();
    await assert.rejects(inserir(), (erro) => erro.code === 'ER_DUP_ENTRY' && /uq_vinculo_vigente/.test(erro.message));
    await assert.rejects(app.query("UPDATE vinculo_processo SET documento_nome = 'outro.pdf' WHERE id = ?", [v.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('UPDATE vinculo_processo SET valida_ate = UTC_TIMESTAMP(6) WHERE id = ?', [v.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('UPDATE vinculo_processo SET vigente = NULL WHERE id = ?', [v.insertId]), (erro) => erro.errno === 3819, 'revogar exige quem e quando (CHECK)');
    await app.query('UPDATE vinculo_processo SET vigente = NULL, revogado_por_id = ?, revogado_em = UTC_TIMESTAMP(6) WHERE id = ?', [admin, v.insertId]);
    await assert.rejects(app.query('UPDATE vinculo_processo SET revogado_em = UTC_TIMESTAMP(6) WHERE id = ?', [v.insertId]), rejeitadoCom(ERRNO_SIGNAL), 'revogado não se altera');
    await assert.rejects(app.query('UPDATE vinculo_processo SET vigente = 1, revogado_por_id = NULL, revogado_em = NULL WHERE id = ?', [v.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await inserir(); // depois de revogado cabe um novo vigente
    await assert.rejects(ddl.query('DELETE FROM vinculo_processo WHERE id = ?', [v.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query('DELETE FROM vinculo_processo WHERE id = ?', [v.insertId]), rejeitadoCom(ERRNO_PRIVILEGIO));
    await assert.rejects(app.query("INSERT INTO vinculo_processo (interveniente_id, processo_id, documento_tipo, documento_nome, documento_sha256, documento_tamanho, concedido_por_id) VALUES (?, ?, 'RECIBO', 'x', ?, 1, ?)", [titular, processoId, HASH_A, admin]), (erro) => erro.errno === 3819);
  });

  test('processo.tipo (012): INQUERITO ou PROCESSO, imutável; interveniente.cargo DELEGADO e instituição só OAB/DPE, imutáveis depois de preenchidos', async () => {
    const [[aroeira]] = await app.query("SELECT id, tipo FROM processo WHERE numero = 'SINTETICO-IPL-0001'");
    assert.equal(aroeira.tipo, 'INQUERITO');
    const processoId = await criarProcesso();
    assert.equal((await app.query('SELECT tipo FROM processo WHERE id = ?', [processoId]))[0][0].tipo, 'PROCESSO');
    await assert.rejects(app.query("UPDATE processo SET tipo = 'INQUERITO' WHERE id = ?", [processoId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("INSERT INTO processo (numero, tipo) VALUES (?, 'OUTRO')", [`P-${crypto.randomUUID()}`]), (erro) => erro.errno === 3819);
    await assert.rejects(app.query('UPDATE processo SET numero = ? WHERE id = ?', ['mudou', processoId]), rejeitadoCom(ERRNO_SIGNAL), 'a proteção anterior continua');

    const id = await criarInterveniente();
    await app.query("UPDATE interveniente SET cargo = 'DELEGADO' WHERE id = ?", [id]);
    await assert.rejects(app.query("UPDATE interveniente SET cargo = 'JUIZ' WHERE id = ?", [id]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("UPDATE interveniente SET cargo = 'ESTAGIARIO' WHERE id = ?", [await criarInterveniente()]), (erro) => erro.errno === 3819);
    const outro = await criarInterveniente();
    await assert.rejects(app.query("UPDATE interveniente SET instituicao = 'CRM' WHERE id = ?", [outro]), (erro) => erro.errno === 3819);
    await app.query("UPDATE interveniente SET instituicao = 'DPE' WHERE id = ?", [outro]);
    await assert.rejects(app.query("UPDATE interveniente SET instituicao = 'OAB' WHERE id = ?", [outro]), rejeitadoCom(ERRNO_SIGNAL));
  });

  test('descarte e movimentacao (013): tipos da Res. 478, dados de encerramento imutáveis e motivos de recusa preenchidos uma vez', async () => {
    const solicitante = await criarInterveniente();
    const vestigioId = await criarVestigio();
    const [a] = await app.query("INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'AUTORIZACAO', 'decisao.pdf', ?)", [vestigioId, HASH_A]);
    const novo = (tipo) => app.query(
      `INSERT INTO descarte (vestigio_id, tipo, autorizacao_anexo_id, solicitado_por_id, solicitacao_operation_id, numero_documento_encerramento, local_destinacao)
       VALUES (?, ?, ?, ?, ?, 'TERMO-1', 'Pátio da Central')`, [vestigioId, tipo, a.insertId, solicitante, `urn:uuid:${crypto.randomUUID()}`]);
    for (const tipo of ['TRANSFERENCIA_DEFINITIVA', 'DESCARTE', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS', 'RESTITUICAO']) await novo(tipo);
    await assert.rejects(novo('GUARDA_CONTRAPROVA'), (erro) => erro.errno === 3819, 'etapa 2');
    const [[d]] = await app.query("SELECT id FROM descarte WHERE tipo = 'OUTROS' AND vestigio_id = ?", [vestigioId]);
    await assert.rejects(app.query("UPDATE descarte SET local_destinacao = 'Outro lugar' WHERE id = ?", [d.id]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("UPDATE descarte SET numero_documento_encerramento = 'TERMO-2' WHERE id = ?", [d.id]), rejeitadoCom(ERRNO_SIGNAL));
    await app.query("UPDATE descarte SET situacao = 'SOLICITADA' WHERE id = ?", [d.id]); // a proteção da 008 continua permitindo o desfecho

    const destino = await criarInterveniente();
    const [m] = await app.query(
      "INSERT INTO movimentacao (vestigio_id, tipo, etapa, origem_id, destino_id, criado_por_id) VALUES (?, 'REMESSA', 6, ?, ?, ?)", [vestigioId, solicitante, destino, solicitante]);
    await app.query("UPDATE movimentacao SET motivos_recusa = ? WHERE id = ?", [JSON.stringify(['FAV_ILEGIVEL']), m.insertId]);
    await assert.rejects(app.query("UPDATE movimentacao SET motivos_recusa = ? WHERE id = ?", [JSON.stringify(['VESTIGIO_SEM_FAV']), m.insertId]), rejeitadoCom(ERRNO_SIGNAL));
    await assert.rejects(app.query("UPDATE movimentacao SET motorista = 'Outro' WHERE id = ?", [m.insertId]), rejeitadoCom(ERRNO_SIGNAL), 'a proteção da 010 continua');
  });

  test('descarte (014): determinação sem solicitante, RN16 na execução, colunas da determinação imutáveis e as de execução preenchidas uma única vez', async () => {
    const determinante = await criarInterveniente();
    const executor = await criarInterveniente();
    const vestigioId = await criarVestigio();
    const [a] = await app.query("INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'AUTORIZACAO', 'decisao.pdf', ?)", [vestigioId, HASH_A]);
    const operacao = () => `urn:uuid:${crypto.randomUUID()}`;
    const determinar = (extras = {}) => app.query(
      `INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, solicitado_por_id, situacao, fluxo, determinado_por_id,
         determinacao_operation_id, numero_documento_decisao)
       VALUES (?, 'DESCARTE', 'did:legal:judge:abc', ?, ?, 'PENDENTE', 'DETERMINACAO', ?, ?, 'DEC-1/2026')`,
      [vestigioId, a.insertId, extras.solicitante ?? null, extras.determinante ?? determinante, operacao()]);

    // CHECKs: a determinação não tem solicitante e exige quem determinou; fluxo e situações são fechados.
    await assert.rejects(determinar({ solicitante: executor }), (erro) => erro.errno === 3819, 'DETERMINACAO com solicitante');
    await assert.rejects(app.query(
      `INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, situacao, fluxo, determinacao_operation_id)
       VALUES (?, 'DESCARTE', 'did:legal:judge:abc', ?, 'PENDENTE', 'DETERMINACAO', ?)`, [vestigioId, a.insertId, operacao()]), (erro) => erro.errno === 3819, 'DETERMINACAO sem determinante');
    await assert.rejects(app.query(
      `INSERT INTO descarte (vestigio_id, tipo, did_magistrado, autorizacao_anexo_id, solicitado_por_id, fluxo) VALUES (?, 'DESCARTE', 'did:legal:judge:abc', ?, ?, 'OUTRO')`,
      [vestigioId, a.insertId, executor]), (erro) => erro.errno === 3819, 'fluxo desconhecido');
    const [d] = await determinar();
    for (const situacao of ['DETERMINADA', 'EXECUTADA', 'REVOGADA']) {
      await assert.rejects(app.query("UPDATE descarte SET situacao = 'INVENTADA' WHERE id = ?", [d.insertId]), (erro) => erro.errno === 3819);
      await app.query('UPDATE descarte SET situacao = ? WHERE id = ?', [situacao, d.insertId]);
    }
    await app.query("UPDATE descarte SET situacao = 'DETERMINADA' WHERE id = ?", [d.insertId]);

    // Imutáveis desde o INSERT.
    for (const [coluna, valor] of [['fluxo', 'SOLICITACAO'], ['determinado_por_id', executor], ['determinacao_operation_id', operacao()], ['numero_documento_decisao', 'DEC-2/2026']]) {
      await assert.rejects(app.query(`UPDATE descarte SET ${coluna} = ? WHERE id = ?`, [valor, d.insertId]), rejeitadoCom(ERRNO_SIGNAL), coluna);
    }
    // RN16 no banco: quem determinou não executa.
    await assert.rejects(app.query('UPDATE descarte SET executado_por_id = ? WHERE id = ?', [determinante, d.insertId]), (erro) => erro.errno === 3819);

    // Preenchidas uma única vez: NULL -> valor passa; mudar depois é recusado.
    const [r] = await app.query("INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'RECIBO', 'recibo.pdf', ?)", [vestigioId, HASH_B]);
    await app.query(
      `UPDATE descarte SET situacao = 'EXECUTADA', executado_por_id = ?, execucao_operation_id = ?, executor_matricula = 'MAT-1', data_hora_encerramento = UTC_TIMESTAMP(6),
         numero_documento_encerramento = 'TERMO-1', local_destinacao = 'Pátio', recibo_anexo_id = ?, encerramento_hash = ?, determinada_em = UTC_TIMESTAMP(6) WHERE id = ?`,
      [executor, operacao(), r.insertId, HASH_A, d.insertId]);
    for (const [coluna, valor] of [
      ['executado_por_id', determinante], ['execucao_operation_id', operacao()], ['executor_matricula', 'MAT-2'], ['data_hora_encerramento', new Date('2020-01-01T00:00:00Z')],
      ['numero_documento_encerramento', 'TERMO-2'], ['local_destinacao', 'Outro'], ['recibo_anexo_id', a.insertId], ['encerramento_hash', HASH_B], ['determinada_em', new Date('2020-01-01T00:00:00Z')],
    ]) {
      await assert.rejects(app.query(`UPDATE descarte SET ${coluna} = ? WHERE id = ?`, [valor, d.insertId]), (erro) => [ERRNO_SIGNAL, 3819].includes(erro.errno), coluna);
    }
    await app.query("UPDATE descarte SET motivo_revogacao = 'x' WHERE id = ?", [d.insertId]);
    await assert.rejects(app.query("UPDATE descarte SET motivo_revogacao = 'y' WHERE id = ?", [d.insertId]), rejeitadoCom(ERRNO_SIGNAL), 'motivo_revogacao preenche uma vez');
    await assert.rejects(ddl.query('DELETE FROM descarte WHERE id = ?', [d.insertId]), rejeitadoCom(ERRNO_SIGNAL), 'nada é apagado');
  });

  test('anexo.tipo (014) aceita RECIBO; processo.tipo aceita PIC e NOTICIA_DE_FATO e continua imutável', async () => {
    const vestigioId = await criarVestigio();
    await app.query("INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'RECIBO', 'recibo.pdf', ?)", [vestigioId, HASH_A]);
    await assert.rejects(app.query("INSERT INTO anexo (vestigio_id, tipo, nome_arquivo, hash_sha256) VALUES (?, 'PLANILHA', 'x.xls', ?)", [vestigioId, HASH_A]), (erro) => erro.errno === 3819);
    // Só os tipos novos: INQUERITO e PROCESSO já têm a imutabilidade provada na 012, e inserir outro INQUERITO aqui contaminaria
    // a contagem de inquéritos do contrato de vínculos, que roda no mesmo banco.
    for (const tipo of ['PIC', 'NOTICIA_DE_FATO']) {
      const [p] = await app.query('INSERT INTO processo (numero, tipo) VALUES (?, ?)', [`P-${crypto.randomUUID()}`, tipo]);
      const outro = tipo === 'PIC' ? 'NOTICIA_DE_FATO' : 'PIC';
      await assert.rejects(app.query('UPDATE processo SET tipo = ? WHERE id = ?', [outro, p.insertId]), rejeitadoCom(ERRNO_SIGNAL), tipo);
    }
    await assert.rejects(app.query("INSERT INTO processo (numero, tipo) VALUES (?, 'AUDIENCIA')", [`P-${crypto.randomUUID()}`]), (erro) => erro.errno === 3819);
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

  // ------------------------------------------------------------------ vestígios sobre MySQL real

  describe('vestígios sobre MySQL real', () => {
    const unidade = () => criarUnidadeDeTrabalho({ pool: app });

    definirContratoDeVestigios({ test, criarAmbiente: async () => ({ unidade: unidade() }) });
    definirContratoDeCustodia({ test, criarAmbiente: async () => ({ unidade: unidade() }) });
    definirContratoDeVinculos({ test, criarAmbiente: async () => ({ unidade: unidade() }) });
    definirContratoDeConsultas({ test, criarAmbiente: async () => ({ unidade: unidade() }) });

    // R-08: a corrida real pelo mesmo número novo (UNIQUE uq_processo_numero + ER_DUP_ENTRY tratado como existente) e o trigger intacto.
    test('R-08 corrida no MySQL: Agente e Central dão o mesmo id (um cria, o outro reaproveita); dois Delegados dão um vínculo e um 403', async () => {
      const banco = unidade();
      const diretorio = await fs.mkdtemp(path.join(os.tmpdir(), 'cctcc-r08-'));
      try {
        const casos = criarCasosDeProcessos({ unidade: banco, armazem: criarArmazemDeAnexos({ diretorio }) });
        const ator = async (perfilCodigo, cargo = null) => {
          const sufixo = crypto.randomUUID().replaceAll('-', '');
          const id = await banco.intervenientes.criarGerado({ perfilCodigo, login: `r08-${sufixo.slice(0, 12)}`, nome: 'R08', did: `did:legal:delegate:${sufixo}`, senhaHash: 'h', cargo });
          return { id: String(id), perfilCodigo, cargo };
        };
        const corrida = (atores, numero) => Promise.allSettled(atores.map((a) => casos.garantir({ ator: a, entrada: { numero, tipo: 'INQUERITO' } })));

        for (let rodada = 0; rodada < 5; rodada += 1) {
          const numero = `IPL ${crypto.randomUUID().slice(0, 8).toUpperCase()}/2027`;
          const resultados = await corrida([await ator('COLETOR'), await ator('CUSTODIA')], numero);
          assert.deepEqual(resultados.map((r) => r.status), ['fulfilled', 'fulfilled'], JSON.stringify(resultados.map((r) => r.reason?.message)));
          assert.deepEqual(resultados.map((r) => r.value.criado).sort(), [false, true]);
          assert.equal(resultados[0].value.processo.id, resultados[1].value.processo.id);
          const [[{ total }]] = await app.query('SELECT COUNT(*) AS total FROM processo WHERE numero = ?', [numero]);
          assert.equal(Number(total), 1);
        }

        const numero = `IPL ${crypto.randomUUID().slice(0, 8).toUpperCase()}/2027`;
        const delegados = [await ator('COLETOR', 'DELEGADO'), await ator('COLETOR', 'DELEGADO')];
        const resultados = await corrida(delegados, numero);
        const criou = resultados.findIndex((r) => r.status === 'fulfilled');
        assert.notEqual(criou, -1);
        const perdedor = resultados[1 - criou];
        assert.deepEqual([perdedor.status, perdedor.reason?.codigo], ['rejected', 'PROCEDIMENTO_SEM_VINCULO']);
        const processoId = resultados[criou].value.processo.id;
        const [vinculos] = await app.query('SELECT interveniente_id AS titular, concedido_por_id AS concedente, documento_tipo AS tipo, documento_sha256 AS sha FROM vinculo_processo WHERE processo_id = ?', [processoId]);
        assert.deepEqual(vinculos.map((v) => [String(v.titular), String(v.concedente), v.tipo]), [[delegados[criou].id, delegados[criou].id, 'OUTRO']]);
        assert.ok(await criarArmazemDeAnexos({ diretorio }).existe(vinculos[0].sha), 'o termo foi gravado no armazém');
        const [trilha] = await app.query("SELECT acao FROM log_auditoria WHERE interveniente_id = ? AND acao IN ('PROCEDIMENTO_CRIADO','VINCULO_CONCEDIDO') ORDER BY id", [delegados[criou].id]);
        assert.deepEqual(trilha.map((t) => t.acao), ['PROCEDIMENTO_CRIADO', 'VINCULO_CONCEDIDO']);

        await assert.rejects(app.query('UPDATE processo SET numero = ? WHERE id = ?', ['mudou', processoId]), rejeitadoCom(ERRNO_SIGNAL), 'trg_processo_bu intacto');
        await assert.rejects(app.query("UPDATE processo SET tipo = 'PROCESSO' WHERE id = ?", [processoId]), rejeitadoCom(ERRNO_SIGNAL));
      } finally {
        await fs.rm(diretorio, { recursive: true, force: true });
      }
    });

    const prepararColetor = async (banco) => {
      const sufixo = crypto.randomUUID().replaceAll('-', '');
      const id = await banco.intervenientes.criarGerado({ perfilCodigo: 'COLETOR', login: `col-${sufixo.slice(0, 10)}`, nome: 'Coletor', did: `did:legal:delegate:${sufixo}`, senhaHash: 'h' });
      await banco.intervenientes.inserirCredencialDePermissao({
        identificador: `urn:uuid:${crypto.randomUUID()}`, titularId: id, emissorId: id, emitidaEm: new Date(), validaAte: new Date(Date.now() + 86_400_000),
      });
      return { id, did: `did:legal:delegate:${sufixo}`, keyId: `did:legal:delegate:${sufixo}#key-1`, perfilCodigo: 'COLETOR', handleDaWallet: 'h' };
    };
    const casosDeUso = (banco) => criarCasosDeUsoDeVestigios({
      unidade: banco,
      carteira: { assinarOperacao: async (_handle, envelope) => ({ ...envelope, signature: 'A'.repeat(86) }) },
      armazem: { tamanho: async () => 10 },
    });
    const entrada = (lacre) => {
      const base = { processoId: '1', tipo: 'Aparelho celular', descricao: 'Smartphone preto.', lacre, localColeta: 'Rua A, 1', dataHoraColeta: '2026-10-01T10:00:00.000Z', anexo: null,
        atributos: { tipoAparelho: 'Smartphone', marca: 'Marca sintética', imei1: 'IMEI-SINTETICO-01' } };
      return { ...base, hashVestigio: calcularHashDoVestigio(base) };
    };

    test('cadastros simultâneos: RE único e sequencial (UNIQUE + nova tentativa), uma operação PENDENTE e auditoria por vestígio', async () => {
      const banco = unidade();
      const ator = await prepararColetor(banco);
      const cadastros = casosDeUso(banco);
      const SIMULTANEOS = 6;
      const sufixo = crypto.randomUUID().slice(0, 8);
      const resultados = await Promise.all(Array.from({ length: SIMULTANEOS }, (_, i) =>
        cadastros.cadastrarVestigio({ ator, entrada: entrada(`LAC-${sufixo}-${i}`) })));

      const rotulos = resultados.map(({ vestigio }) => vestigio.rotuloRE);
      assert.equal(new Set(rotulos).size, SIMULTANEOS, `REs repetidos: ${rotulos}`);
      const numeros = rotulos.map((r) => Number(r.slice(-4))).sort((a, b) => a - b);
      assert.equal(numeros.at(-1) - numeros[0], SIMULTANEOS - 1, 'sem buracos na sequência');
      for (const { vestigio, operationId } of resultados) {
        assert.deepEqual([vestigio.estado, vestigio.ancoragem], ['Reconhecido', 'PENDENTE']);
        const operacoes = await banco.ledger.listarDoVestigio(vestigio.id);
        assert.deepEqual(operacoes.map((o) => [o.operationId, o.estado]), [[operationId, 'PENDENTE']]);
        const [[auditoria]] = await app.query("SELECT COUNT(*) AS n FROM log_auditoria WHERE acao = 'VESTIGIO_CADASTRADO' AND registro_id = ?", [vestigio.id]);
        assert.equal(auditoria.n, 1);
      }
      await assert.rejects(cadastros.cadastrarVestigio({ ator, entrada: entrada(`LAC-${sufixo}-0`) }), { codigo: 'LACRE_EM_USO' });
      const [[orfaos]] = await app.query("SELECT COUNT(*) AS n FROM vestigio WHERE descricao = 'Smartphone preto.' AND id NOT IN (SELECT vestigio_id FROM lacre)");
      assert.equal(orfaos.n, 0, 'o lacre repetido desfez a transação inteira');
    });

    test('simular-adulteração: altera a descrição sem deixar o trigger caído; o trigger volta a proteger; restaurar desfaz', async () => {
      const banco = unidade();
      const criador = await prepararColetor(banco);
      const { vestigio } = await casosDeUso(banco).cadastrarVestigio({ ator: criador, entrada: entrada(`LAC-ADULT-${crypto.randomUUID().slice(0, 8)}`) });
      const lerDescricao = async () => (await app.query('SELECT descricao FROM vestigio WHERE id = ?', [vestigio.id]))[0][0].descricao;
      const triggerExiste = async () => (await ddl.query('SELECT COUNT(*) AS n FROM information_schema.triggers WHERE trigger_schema = ? AND trigger_name = ?', [BANCO_TESTE, adulteracao.TRIGGER]))[0][0].n === 1;
      const opcoes = { rotuloRE: vestigio.rotuloRE };

      // Sem a simulação, a aplicação não consegue alterar a descrição (RN03).
      await assert.rejects(app.query("UPDATE vestigio SET descricao = 'x' WHERE id = ?", [vestigio.id]), rejeitadoCom(ERRNO_SIGNAL));

      await adulteracao.simularAdulteracao(ddl, opcoes);
      assert.equal(await lerDescricao(), `Smartphone preto.${adulteracao.MARCADOR}`);
      assert.equal(await triggerExiste(), true, 'a proteção foi recriada imediatamente');
      await assert.rejects(app.query("UPDATE vestigio SET descricao = 'x' WHERE id = ?", [vestigio.id]), rejeitadoCom(ERRNO_SIGNAL));
      await assert.rejects(adulteracao.simularAdulteracao(ddl, opcoes), /já está adulterado/);
      await assert.rejects(adulteracao.simularAdulteracao(ddl, { ...opcoes, rotuloRE: 'RE-0000-0000' }), /não encontrado/);

      assert.deepEqual(await adulteracao.restaurarAdulteracao(ddl, opcoes), { restaurado: true });
      assert.equal(await lerDescricao(), 'Smartphone preto.');
      assert.deepEqual(await adulteracao.restaurarAdulteracao(ddl, opcoes), { restaurado: false });
      assert.equal(await triggerExiste(), true);
      await adulteracao.simularAdulteracao(ddl, opcoes); // o ensaio da banca pode ser repetido
      await adulteracao.restaurarAdulteracao(ddl, opcoes);
      assert.equal(await lerDescricao(), 'Smartphone preto.');
    });

    test('proteção perdida (processo morto entre DROP e CREATE) é recriada IDÊNTICA à migration; repetir é no-op', async () => {
      const banco = unidade();
      const criador = await prepararColetor(banco);
      const { vestigio } = await casosDeUso(banco).cadastrarVestigio({ ator: criador, entrada: entrada(`LAC-PERDA-${crypto.randomUUID().slice(0, 8)}`) });
      const original = await adulteracao.lerDefinicaoDoTrigger(ddl, BANCO_TESTE);
      const normalizar = (sql) => sql.replace(/\s+/g, ' ').trim();
      assert.equal(normalizar(original), normalizar(await adulteracao.definicaoDaMigration()), 'a migration vigente é a fonte da definição');

      await ddl.query(`DROP TRIGGER ${adulteracao.TRIGGER}`); // como se o processo tivesse morrido entre o DROP e o CREATE
      assert.deepEqual(await adulteracao.garantirProtecao(ddl), { recriado: true });
      assert.equal(await adulteracao.lerDefinicaoDoTrigger(ddl, BANCO_TESTE), original, 'o trigger recriado é idêntico ao original');
      assert.deepEqual(await adulteracao.garantirProtecao(ddl), { recriado: false });
      assert.equal(await adulteracao.lerDefinicaoDoTrigger(ddl, BANCO_TESTE), original);
      await assert.rejects(app.query("UPDATE vestigio SET descricao = 'x' WHERE id = ?", [vestigio.id]), rejeitadoCom(ERRNO_SIGNAL));
    });
  });

  // ------------------------------------------------------------------ outbox sobre MySQL real

  describe('outbox sobre MySQL real', () => {
    const unidade = () => criarUnidadeDeTrabalho({ pool: app });

    definirContratoDoLedger({
      test,
      criarAmbiente: async () => {
        await ddl.query('TRUNCATE TABLE registro_ledger'); // isola cada cenário (DELETE é negado pelo trigger; TRUNCATE só o DDL faz)
        return { unidade: unidade() };
      },
    });

    test('TX2 de verdade: projeção + PUBLICADO + auditoria encadeada confirmam juntas; falha na projeção desfaz tudo', async () => {
      await ddl.query('TRUNCATE TABLE registro_ledger');
      const banco = unidade();
      const sufixo = crypto.randomUUID().replaceAll('-', '');
      const did = `did:legal:custodian:${sufixo}`;
      const admin = await banco.intervenientes.criarGerado({ perfilCodigo: 'ADMIN', login: `adm-${sufixo.slice(0, 8)}`, nome: 'Admin', did: `did:legal:admin:${sufixo}`, senhaHash: 'h' });
      const alvo = await banco.intervenientes.criarGerado({ perfilCodigo: 'CUSTODIA', login: `usr-${sufixo.slice(0, 8)}`, nome: 'Alvo', did, senhaHash: 'h' });
      const agora = new Date();
      const credencialId = `urn:uuid:${crypto.randomUUID()}`;
      const etapas = [
        ['USUARIO_REGISTRAR_DID', 'DID_REGISTRO', { intervenienteId: alvo, keyId: `${did}#key-1`, publicKeyMultibase: 'z6MkTeste' }],
        ['USUARIO_ATIVAR_DID', 'DID_ATIVACAO', { intervenienteId: alvo }],
        ['USUARIO_EMITIR_VC', 'VC_PERMISSAO', { intervenienteId: alvo, emissorId: admin, credencialId, emitidaEm: agora.toISOString(), validaAte: new Date(agora.getTime() + 86400000).toISOString() }],
      ];
      for (const [evento, tipo, comando] of etapas) {
        await banco.ledger.inserirPendente({
          operationId: `urn:uuid:${crypto.randomUUID()}`, tipoEnvelope: tipo, envelopeJson: '{"x": 1}', hashCanonico: HASH_A,
          comandoJson: JSON.stringify(comando), agregadoId: did, solicitanteId: admin, entidadeOrigem: 'interveniente',
          registroOrigemId: alvo, evento: `${evento}#1`, expiraEm: new Date(agora.getTime() + 600000),
        });
      }

      let falharProjecao = true;
      const projetores = criarProjetores({ carteira: {} });
      const comFalha = { ...projetores, USUARIO_ATIVAR_DID: async (...args) => { if (falharProjecao) throw new Error('queda'); return projetores.USUARIO_ATIVAR_DID(...args); } };
      const publicadas = [];
      const processador = criarProcessadorDaOutbox({
        unidade: banco, gateway: { publicar: async (op) => { publicadas.push(op.id); return {}; } }, projetores: comFalha,
        agora: () => new Date(), aleatorio: () => 0,
      });

      assert.equal(await processador.processarProxima(), true); // registro: ok
      assert.equal(await processador.processarProxima(), true); // ativação: projeção cai -> PENDENTE com backoff
      const [[meio]] = await app.query('SELECT identidade_estado, situacao FROM interveniente WHERE id = ?', [alvo]);
      assert.deepEqual({ ...meio }, { identidade_estado: 'PENDENTE_ATIVACAO', situacao: 'GERADO' }, 'a TX2 que falhou não deixou rastro');
      const [[auditorias]] = await app.query("SELECT COUNT(*) AS n FROM log_auditoria WHERE acao = 'OPERACAO_PUBLICADA' AND registro_id IN (SELECT id FROM registro_ledger WHERE agregado_id = ?)", [did]);
      assert.equal(auditorias.n, 1, 'só a TX2 do registro foi auditada');

      falharProjecao = false;
      await app.query("UPDATE registro_ledger SET proxima_tentativa_em = NULL WHERE agregado_id = ?", [did]);
      while (await processador.processarProxima()) { /* ativação e VC */ }
      const [[fim]] = await app.query('SELECT identidade_estado, situacao FROM interveniente WHERE id = ?', [alvo]);
      assert.deepEqual({ ...fim }, { identidade_estado: 'ATIVA', situacao: 'ATIVO' });
      const [[credenciais]] = await app.query('SELECT COUNT(*) AS n FROM credencial WHERE identificador = ?', [credencialId]);
      assert.equal(credenciais.n, 1);
      const [operacoes] = await app.query('SELECT estado, tentativas FROM registro_ledger WHERE agregado_id = ? ORDER BY id', [did]);
      assert.deepEqual(operacoes.map((o) => o.estado), ['PUBLICADO', 'PUBLICADO', 'PUBLICADO']);
      assert.equal(operacoes[1].tentativas, 2);
    });

    test('duas instâncias da API processando ao mesmo tempo: cada operação é publicada uma vez e a auditoria não bifurca', async () => {
      await ddl.query('TRUNCATE TABLE registro_ledger');
      const banco = unidade();
      const sufixo = crypto.randomUUID().replaceAll('-', '');
      const solicitante = await banco.intervenientes.criarGerado({ perfilCodigo: 'ADMIN', login: `adm-${sufixo.slice(0, 8)}`, nome: 'Admin', did: `did:legal:admin:${sufixo}`, senhaHash: 'h' });
      const TOTAL = 16;
      const [[cabecaAntes]] = await app.query('SELECT ultimo_id, ultimo_hash FROM auditoria_cabeca WHERE id = 1');
      for (let i = 0; i < TOTAL; i += 1) {
        await banco.ledger.inserirPendente({
          operationId: `urn:uuid:${crypto.randomUUID()}`, tipoEnvelope: 'OPERACAO_ASSINADA', envelopeJson: '{}', hashCanonico: HASH_A,
          agregadoId: `did:legal:delegate:${sufixo}-${i % 4}`, solicitanteId: solicitante, entidadeOrigem: 'interveniente',
          registroOrigemId: solicitante, evento: `TESTE#${i}`, expiraEm: new Date(Date.now() + 600000),
        });
      }
      const publicacoes = [];
      const instancia = () => criarProcessadorDaOutbox({
        unidade: criarUnidadeDeTrabalho({ pool: app }),
        gateway: { publicar: async (op) => { publicacoes.push({ id: op.id, agregado: op.agregadoId }); await new Promise((r) => setImmediate(r)); return {}; } },
        projetores: { TESTE: async () => {} },
      });
      const [a, b] = [instancia(), instancia()];
      const rodar = async (processador) => { while (await processador.processarProxima()) { /* drena */ } };
      await Promise.all([rodar(a), rodar(b), rodar(a), rodar(b)]);
      await rodar(a); // recolhe o que algum deadlock tenha adiado

      assert.equal(publicacoes.length, TOTAL);
      assert.equal(new Set(publicacoes.map((p) => p.id)).size, TOTAL, 'nenhuma operação publicada duas vezes');
      for (let agregado = 0; agregado < 4; agregado += 1) {
        const ids = publicacoes.filter((p) => p.agregado.endsWith(`-${agregado}`)).map((p) => Number(p.id));
        assert.deepEqual(ids, [...ids].sort((x, y) => x - y), `agregado ${agregado} publicado fora de ordem`);
      }
      const [estados] = await app.query('SELECT DISTINCT estado FROM registro_ledger');
      assert.deepEqual(estados, [{ estado: 'PUBLICADO' }]);

      const [cadeia] = await app.query(
        `SELECT id, hash_anterior, hash_registro, acao, entidade, registro_id, interveniente_id, data_hora, ip, user_agent
           FROM log_auditoria WHERE id > ? ORDER BY id`, [cabecaAntes.ultimo_id ?? 0]);
      assert.equal(cadeia.length, TOTAL, 'uma linha de auditoria por TX2');
      assert.equal(cadeia[0].hash_anterior, cabecaAntes.ultimo_hash, 'a cadeia desta rodada parte da cabeça anterior');
      for (let i = 1; i < cadeia.length; i += 1) {
        assert.equal(cadeia[i].hash_anterior, cadeia[i - 1].hash_registro, `elo ${i}: a cadeia bifurcou`);
      }
      const [[cabeca]] = await app.query('SELECT ultimo_hash FROM auditoria_cabeca WHERE id = 1');
      assert.equal(cabeca.ultimo_hash, cadeia.at(-1).hash_registro);
      const ultimo = cadeia.at(-1);
      const recalculado = calcularHashDoRegistro(ultimo.hash_anterior, {
        acao: ultimo.acao, entidade: ultimo.entidade, registro_id: Number(ultimo.registro_id),
        interveniente_id: ultimo.interveniente_id === null ? null : Number(ultimo.interveniente_id),
        data_hora: ultimo.data_hora, ip: ultimo.ip, user_agent: ultimo.user_agent,
      });
      assert.equal(recalculado, ultimo.hash_registro, 'o hash do último elo é reproduzível');
    });
  });

  // ---------------------------------------------- procedimentos SINTETICO-* (npm run procedimentos:encerrar-sinteticos)
  // Último do arquivo: o `aplicar` também encerra os SINTETICO-* das migrations que estiverem sem vestígio, e nenhum teste roda depois.

  test('encerrar sintéticos no MySQL real: só os sem vestígio e sem vínculo vigente, com trilha, idempotente e sem apagar', async () => {
    const sufixo = crypto.randomUUID().slice(0, 8).toUpperCase();
    const inserir = async (rotulo) => (await app.query("INSERT INTO processo (numero, tipo) VALUES (?, 'PROCESSO')", [`SINTETICO-T${sufixo}-${rotulo}`]))[0].insertId;
    const [vazio, comVestigio, comVinculo, comVinculoVencido, comVinculoRevogado] =
      [await inserir('VAZIO'), await inserir('VESTIGIO'), await inserir('VINCULO'), await inserir('VENCIDO'), await inserir('REVOGADO')];
    const real = (await app.query("INSERT INTO processo (numero) VALUES (?)", [`0800${sufixo}-REAL`]))[0].insertId;
    await app.query(
      `INSERT INTO vestigio (processo_id, tipo_vestigio_id, rotulo_evidencia, rotulo_conjunto, descricao, hash_sha256)
       VALUES (?, 1, ?, 'RC-2026-001', 'Vestígio do teste', ?)`, [comVestigio, `RE-T-${sufixo}`, HASH_A]);
    const [usuario, admin] = [await criarInterveniente(), await criarInterveniente()];
    const vincular = (processoId, validaAte) => app.query(
      `INSERT INTO vinculo_processo (interveniente_id, processo_id, documento_tipo, documento_nome, documento_sha256, documento_tamanho, valida_ate, concedido_por_id)
       VALUES (?, ?, 'OFICIO', 'oficio.pdf', ?, 10, ?, ?)`, [usuario, processoId, HASH_B, validaAte, admin]);
    await vincular(comVinculo, null);
    await vincular(comVinculoVencido, '2020-01-01 00:00:00.000000');
    const [revogado] = await vincular(comVinculoRevogado, null);
    await app.query('UPDATE vinculo_processo SET vigente = NULL, revogado_por_id = ?, revogado_em = UTC_TIMESTAMP(6) WHERE id = ?', [admin, revogado.insertId]);

    const repositorio = criarRepositorioDeProcedimentosSinteticos(app);
    const encerramento = criarEncerramentoDeSinteticos({ repositorio });
    const situacao = async () => Object.fromEntries((await app.query('SELECT id, situacao FROM processo WHERE id IN (?)',
      [[vazio, comVestigio, comVinculo, comVinculoVencido, comVinculoRevogado, real]]))[0].map((l) => [Number(l.id), l.situacao]));
    const [[cabecaAntes]] = await app.query('SELECT ultimo_id FROM auditoria_cabeca WHERE id = 1');

    const simulacao = await encerramento.simular();
    const doTeste = (lista) => lista.filter((p) => p.numero.includes(`T${sufixo}`)).map((p) => p.numero.split('-').at(-1)).sort();
    assert.deepEqual(doTeste(simulacao.aEncerrar), ['REVOGADO', 'VAZIO', 'VENCIDO']);
    assert.deepEqual(Object.values(await situacao()).filter((s) => s !== 'ATIVO'), [], 'a simulação não altera nada');

    const aplicacao = await encerramento.aplicar();
    assert.deepEqual(doTeste(aplicacao.encerrados), ['REVOGADO', 'VAZIO', 'VENCIDO']);
    assert.deepEqual(await situacao(), {
      [vazio]: 'ENCERRADO', [comVestigio]: 'ATIVO', [comVinculo]: 'ATIVO', [comVinculoVencido]: 'ENCERRADO', [comVinculoRevogado]: 'ENCERRADO', [real]: 'ATIVO',
    });
    const [trilha] = await app.query(
      "SELECT registro_id, interveniente_id FROM log_auditoria WHERE id > ? AND acao = 'PROCEDIMENTO_ENCERRADO' AND entidade = 'processo'",
      [cabecaAntes.ultimo_id ?? 0]);
    assert.equal(trilha.length, aplicacao.encerrados.length, 'um registro na trilha por encerramento');
    assert.ok([vazio, comVinculoVencido, comVinculoRevogado].every((id) => trilha.some((l) => Number(l.registro_id) === id)));
    assert.ok(trilha.every((l) => l.interveniente_id === null), 'ato do script, sem usuário');

    const segunda = await encerramento.aplicar();
    assert.deepEqual(segunda.encerrados, [], 'idempotente');
    const [[{ n }]] = await app.query('SELECT COUNT(*) AS n FROM processo WHERE id IN (?)', [[vazio, comVestigio, comVinculo, comVinculoVencido, comVinculoRevogado, real]]);
    assert.equal(Number(n), 6, 'nada foi apagado');
  });
});
