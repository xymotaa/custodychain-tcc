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
