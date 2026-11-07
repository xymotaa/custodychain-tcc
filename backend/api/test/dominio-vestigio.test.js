// Autoria: Lucas Barros Mota (2026)
// Regras puras da Fatia 3: hashVestigio (vetores compartilhados com o frontend), paridade da matriz de
// permissões e dos estados com frontend/src/lib, rótulos e nome seguro de arquivo.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalizar } = require('../../shared/c14n.cjs');
const { dadosAncoraveis, calcularHashDoVestigio } = require('../src/domain/hashVestigio');
const { ACOES_POR_PERFIL, pode } = require('../src/domain/permissoes');
const { PERFIL_PARA_FRONTEND } = require('../src/domain/perfis');
const { ESTADOS_DO_VESTIGIO } = require('../src/domain/estadosDoVestigio');
const { formatarRotuloRE, formatarRotuloRC, PADRAO_RE } = require('../src/domain/rotulos');
const { nomeSeguroDeArquivo } = require('../src/domain/nomeDeArquivo');

const { vectors } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'vestigio-hash-vectors.json'), 'utf8'));
const FRONTEND = path.join(__dirname, '..', '..', '..', 'frontend', 'src', 'lib');

for (const vetor of vectors) {
  test(`vetor compartilhado "${vetor.name}": o backend produz o mesmo JSON canônico e hash do frontend`, () => {
    assert.equal(canonicalizar(dadosAncoraveis(vetor.entrada)), vetor.canonical);
    assert.equal(calcularHashDoVestigio(vetor.entrada), vetor.sha256);
  });
}

test('o hash muda com qualquer campo coberto: processo, tipo, descrição, lacre, local, instante da coleta e anexo', () => {
  const base = vectors[0].entrada;
  const hash = calcularHashDoVestigio(base);
  for (const alterado of [{ processoId: '2' }, { tipo: 'Outro' }, { descricao: `${base.descricao}.` }, { lacre: 'LAC-0' }, { localColeta: 'Outro local' }, { dataHoraColeta: '2026-10-06T09:10:00.001Z' }, { anexoSha256: null }]) {
    assert.notEqual(calcularHashDoVestigio({ ...base, ...alterado }), hash, JSON.stringify(alterado));
  }
});

test('paridade: a matriz de permissões da API é a de frontend/src/lib/policy.js, ação por ação', async () => {
  const { ACOES, PERFIS } = await import(path.join(FRONTEND, 'policy.js'));
  assert.deepEqual(Object.keys(ACOES_POR_PERFIL).sort(), Object.keys(ACOES).sort());
  for (const [acao, perfisDoFrontend] of Object.entries(ACOES)) {
    const doBanco = ACOES_POR_PERFIL[acao].map((codigo) => PERFIL_PARA_FRONTEND[codigo]);
    assert.deepEqual([...doBanco].sort(), [...perfisDoFrontend].sort(), acao);
  }
  assert.deepEqual(Object.values(PERFIL_PARA_FRONTEND).sort(), Object.values(PERFIS).sort());
  assert.equal(pode({ perfilCodigo: 'COLETOR' }, 'cadastrar'), true);
  assert.equal(pode({ perfilCodigo: 'PERITO' }, 'cadastrar'), false);
  assert.equal(pode(undefined, 'cadastrar'), false);
});

test('paridade: os 9 estados do vestígio têm os nomes de frontend/src/lib/domain/estados.js e do CHECK do banco', async () => {
  const { ESTADOS } = await import(path.join(FRONTEND, 'domain', 'estados.js'));
  assert.deepEqual(Object.values(ESTADOS_DO_VESTIGIO).sort(), Object.values(ESTADOS).sort());
  const esquema = fs.readFileSync(path.join(__dirname, '..', 'migrations', '001_esquema.sql'), 'utf8');
  const check = /ck_vestigio_estado CHECK \(estado IN \(([^)]*)\)/s.exec(esquema)[1];
  const noBanco = [...check.matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(noBanco.sort(), Object.values(ESTADOS_DO_VESTIGIO).sort());
});

test('rótulos: RE sequencial por ano, RC derivado do processo, formato aceito pela simulação', () => {
  assert.equal(formatarRotuloRE(2026, 7), 'RE-2026-0007');
  assert.equal(formatarRotuloRE(2026, 12345), 'RE-2026-12345');
  assert.equal(formatarRotuloRC(2026, 2), 'RC-2026-002');
  assert.match('RE-2026-0007', PADRAO_RE);
  assert.doesNotMatch("RE-2026-0007' OR 1=1", PADRAO_RE);
});

test('nome de arquivo: ASCII sem espaços nem separadores de caminho, nunca vazio nem oculto', () => {
  assert.equal(nomeSeguroDeArquivo('Foto da Cena — nº 1 (ção).jpg'), 'Foto_da_Cena_n_1_cao_.jpg');
  assert.equal(nomeSeguroDeArquivo('../../etc/passwd'), 'etc_passwd');
  assert.equal(nomeSeguroDeArquivo('..\\..\\x.dll'), 'x.dll');
  assert.equal(nomeSeguroDeArquivo('.bashrc'), 'bashrc');
  assert.equal(nomeSeguroDeArquivo('***'), 'anexo');
  assert.equal(nomeSeguroDeArquivo(undefined), 'anexo');
  assert.ok(nomeSeguroDeArquivo(`${'a'.repeat(300)}.pdf`).length <= 100);
  assert.match(nomeSeguroDeArquivo('relatório final.pdf'), /^[A-Za-z0-9._-]+$/);
});

test('L1: o instante da coleta é normalizado (Date ou ISO sem milissegundos geram o mesmo hash)', () => {
  const base = vectors[0].entrada;
  const hash = calcularHashDoVestigio(base);
  assert.equal(calcularHashDoVestigio({ ...base, dataHoraColeta: new Date(base.dataHoraColeta) }), hash);
  assert.equal(calcularHashDoVestigio({ ...base, dataHoraColeta: base.dataHoraColeta.replace('.000Z', 'Z') }), hash);
});
