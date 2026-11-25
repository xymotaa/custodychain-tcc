// Autoria: Lucas Barros Mota (2026)
// Verificações estáticas das migrations (rodam sem banco).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pasta = path.join(__dirname, '..', 'migrations');
const arquivos = fs.readdirSync(pasta).filter((nome) => nome.endsWith('.sql')).sort();
const ler = (nome) => fs.readFileSync(path.join(pasta, nome), 'utf8');

test('migrations seguem NNN_nome.sql, sem lacunas na numeração', () => {
  arquivos.forEach((nome, indice) => {
    assert.match(nome, /^\d{3}_[a-z0-9_]+\.sql$/);
    assert.equal(Number(nome.slice(0, 3)), indice + 1);
  });
});

test('esquema não usa tipo JSON, CASCADE nem SET NULL em FK (RN03, reprodutibilidade byte a byte)', () => {
  const esquema = ler('001_esquema.sql').replace(/--.*$/gm, '');
  assert.doesNotMatch(esquema, /\bJSON\b/i);
  assert.doesNotMatch(esquema, /ON DELETE (CASCADE|SET NULL)/i);
});

test('toda tabela de domínio tem trigger BEFORE DELETE com SIGNAL', () => {
  const tabelas = [...ler('001_esquema.sql').matchAll(/^CREATE TABLE (\w+)/gm)].map((m) => m[1]);
  const protecao = ler('002_protecao_rn03.sql');
  assert.ok(tabelas.length >= 16);
  for (const tabela of tabelas) {
    assert.match(protecao, new RegExp(`CREATE TRIGGER trg_${tabela}_bd BEFORE DELETE ON ${tabela}\\b`), tabela);
    assert.match(protecao, new RegExp(`CREATE TRIGGER trg_${tabela}_bu BEFORE UPDATE ON ${tabela}\\b`), tabela);
  }
  assert.match(protecao, /SIGNAL SQLSTATE '45000'/);
});

// ---------------------------------------------------------------------------------------------- migrations 012 e 013

const semComentarios = (sql) => sql.replace(/--.*$/gm, '');

/** Corpo do `CREATE TRIGGER nome` mais recente definido nas migrations até `ate` (exclusive), ou null. */
function corpoDoTrigger(nome, ate) {
  const definicoes = arquivos.filter((arquivo) => arquivo < ate)
    .flatMap((arquivo) => [...semComentarios(ler(arquivo)).matchAll(new RegExp(`CREATE TRIGGER ${nome} [\\s\\S]*?\\nEND;`, 'g'))].map((m) => m[0]));
  return definicoes.at(-1) ?? null;
}

const colunasDoTrigger = (corpo) => new Set([...corpo.matchAll(/OLD\.(\w+)/g)].map((m) => m[1]));

test('012/013: cada trigger de UPDATE recriado mantém TODAS as colunas protegidas da versão anterior e acrescenta as novas', () => {
  const casos = [
    ['trg_processo_bu', '012_vinculo_e_procedimento.sql', ['tipo']],
    ['trg_interveniente_bu', '012_vinculo_e_procedimento.sql', ['instituicao']],
    ['trg_descarte_bu', '013_destinacao_e_recusa.sql', ['numero_documento_encerramento', 'local_destinacao']],
    ['trg_movimentacao_bu', '013_destinacao_e_recusa.sql', ['motivos_recusa']],
  ];
  for (const [nome, migration, novas] of casos) {
    const anterior = corpoDoTrigger(nome, migration);
    const atual = corpoDoTrigger(nome, '999');
    assert.ok(anterior && atual, nome);
    assert.match(semComentarios(ler(migration)), new RegExp(`DROP TRIGGER ${nome};\\s*\\n\\s*CREATE TRIGGER ${nome} `), `${nome}: DROP e CREATE na mesma migration`);
    const protegidasAntes = colunasDoTrigger(anterior);
    const protegidasAgora = colunasDoTrigger(atual);
    for (const coluna of protegidasAntes) assert.ok(protegidasAgora.has(coluna), `${nome} perdeu a proteção de ${coluna}`);
    for (const coluna of novas) assert.ok(protegidasAgora.has(coluna) && !protegidasAntes.has(coluna), `${nome} deve passar a proteger ${coluna}`);
    assert.match(atual, /SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: coluna imutável em/);
  }
});

test('012: vinculo_processo tem triggers BEFORE DELETE e BEFORE UPDATE (RN03), a revogação é única e os CHECKs de tipo e vigência existem', () => {
  const sql = semComentarios(ler('012_vinculo_e_procedimento.sql'));
  assert.match(sql, /CREATE TRIGGER trg_vinculo_processo_bd BEFORE DELETE ON vinculo_processo\b[\s\S]*?SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RN03: exclusão negada em vinculo_processo'/);
  const atualizacao = corpoDoTrigger('trg_vinculo_processo_bu', '999');
  assert.match(atualizacao, /BEFORE UPDATE ON vinculo_processo\b/);
  for (const coluna of ['id', 'interveniente_id', 'processo_id', 'documento_tipo', 'documento_numero', 'documento_nome', 'documento_sha256', 'documento_tamanho', 'valida_ate', 'concedido_por_id', 'concedido_em']) {
    assert.ok(colunasDoTrigger(atualizacao).has(coluna), `${coluna} deve ser imutável`);
  }
  assert.match(atualizacao, /OLD\.vigente IS NULL/, 'depois de revogado, nenhuma alteração');
  assert.doesNotMatch(atualizacao, /OLD\.(revogado_por_id|revogado_em)/, 'só estas duas e `vigente` evoluem (a transição 1 -> NULL)');
  assert.match(sql, /UNIQUE KEY uq_vinculo_vigente \(interveniente_id, processo_id, vigente\)/);
  assert.match(sql, /vigente\s+TINYINT\(1\) NULL DEFAULT 1/);
  assert.match(sql, /ck_vinculo_documento_tipo CHECK \(documento_tipo IN \('PORTARIA','OFICIO','PROCURACAO','DECISAO','OUTRO'\)\)/);
  assert.match(sql, /ck_vinculo_vigencia CHECK \(\s*\(vigente = 1 AND revogado_por_id IS NULL AND revogado_em IS NULL\)\s*OR \(vigente IS NULL AND revogado_por_id IS NOT NULL AND revogado_em IS NOT NULL\)\)/);
  assert.doesNotMatch(sql, /ON DELETE (CASCADE|SET NULL)/i);
  assert.equal([...sql.matchAll(/FOREIGN KEY/g)].length, 4);
});

test('012: processo.tipo (INQUERITO|PROCESSO, padrão PROCESSO), inquérito sintético idempotente, cargo DELEGADO e instituição OAB|DPE', () => {
  const sql = semComentarios(ler('012_vinculo_e_procedimento.sql'));
  assert.match(sql, /ADD COLUMN tipo VARCHAR\(10\) NOT NULL DEFAULT 'PROCESSO'/);
  assert.match(sql, /ck_processo_tipo CHECK \(tipo IN \('INQUERITO','PROCESSO'\)\)/);
  assert.match(sql, /INSERT INTO processo \(numero, nome_operacao, orgao_origem, situacao, tipo\)\s+SELECT 'SINTETICO-IPL-0001', 'Caso Aroeira', 'Órgão sintético de demonstração', 'ATIVO', 'INQUERITO'\s+WHERE NOT EXISTS \(SELECT 1 FROM processo WHERE numero = 'SINTETICO-IPL-0001'\)/);
  assert.match(sql, /DROP CHECK ck_interveniente_cargo/);
  assert.match(sql, /ck_interveniente_cargo CHECK \(cargo IS NULL OR cargo IN \('JUIZ','MINISTERIO_PUBLICO','ADVOGADO','DELEGADO'\)\)/);
  assert.match(sql, /ck_interveniente_instituicao CHECK \(instituicao IS NULL OR instituicao IN \('OAB','DPE'\)\)/);
  assert.doesNotMatch(sql, /UPDATE interveniente|INSERT INTO vinculo_processo/, 'nenhum vínculo automático nem alteração de usuários existentes');
});

test('013: descarte aceita os tipos da Res. 478 (e o anterior), sem GUARDA_CONTRAPROVA; encerramento e motivos de recusa ficam só no MySQL', () => {
  const sql = semComentarios(ler('013_destinacao_e_recusa.sql'));
  assert.match(sql, /DROP CHECK ck_descarte_tipo/);
  assert.match(sql, /MODIFY tipo VARCHAR\(30\) NOT NULL/);
  assert.match(sql, /ck_descarte_tipo CHECK \(tipo IN\s+\('DESCARTE','RESTITUICAO','TRANSFERENCIA_DEFINITIVA','ANALISE_DESTRUTIVA','DEVOLUCAO_INTERESSADO','OUTROS'\)\)/);
  assert.doesNotMatch(sql, /GUARDA_CONTRAPROVA/);
  assert.match(sql, /ADD COLUMN numero_documento_encerramento VARCHAR\(60\) NULL/);
  assert.match(sql, /ADD COLUMN local_destinacao VARCHAR\(200\) NULL/);
  assert.match(sql, /ALTER TABLE movimentacao ADD COLUMN motivos_recusa JSON NULL/);
  assert.match(corpoDoTrigger('trg_movimentacao_bu', '999'), /OLD\.motivos_recusa IS NOT NULL AND NOT \(OLD\.motivos_recusa <=> NEW\.motivos_recusa\)/, 'preenchida uma vez');
});
