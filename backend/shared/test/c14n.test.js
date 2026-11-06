// Autoria: Lucas Barros Mota (2026)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { NOME_CANONICALIZACAO, canonicalizar, hashCanonico } = require('../c14n.cjs');

const arquivoVetores = path.join(__dirname, '..', '..', 'contracts', 'signed-operation-v1-vectors.json');
const { canonicalization, vectors } = JSON.parse(fs.readFileSync(arquivoVetores, 'utf8'));

test('os vetores declaram a mesma canonicalização implementada', () => {
  assert.equal(canonicalization, NOME_CANONICALIZACAO);
  assert.ok(vectors.length > 0);
});

for (const vetor of vectors) {
  test(`vetor "${vetor.name}": forma canônica byte a byte`, () => {
    assert.equal(canonicalizar(vetor.unsigned), vetor.canonical);
  });

  test(`vetor "${vetor.name}": sha256 da forma canônica`, () => {
    const esperado = crypto.createHash('sha256').update(vetor.canonical, 'utf8').digest('hex');
    assert.equal(vetor.sha256, esperado, 'o próprio vetor está inconsistente');
    assert.equal(hashCanonico(vetor.unsigned), vetor.sha256);
  });
}

test('ordena chaves em todos os níveis e preserva a ordem dos arrays', () => {
  assert.equal(canonicalizar({ b: [3, 1, 2], a: { z: 1, y: null } }), '{"a":{"y":null,"z":1},"b":[3,1,2]}');
});

test('ordena por code unit, não por locale', () => {
  assert.equal(canonicalizar({ a: 1, B: 2, é: 3 }), '{"B":2,"a":1,"é":3}');
});

test('emite UTF-8 sem escapar caracteres não ASCII', () => {
  assert.equal(Buffer.from(canonicalizar({ nome: 'perícia' })).toString('hex'),
    Buffer.from('{"nome":"perícia"}').toString('hex'));
});

test('rejeita números não inteiros, não finitos e valores não JSON', () => {
  for (const invalido of [1.5, NaN, Infinity, 2 ** 60, undefined, () => 1, new Date(), 10n]) {
    assert.throws(() => canonicalizar({ valor: invalido }), `deveria rejeitar ${String(invalido)}`);
  }
});

// Vetores adicionais (criados na revisão; o arquivo oficial de vetores permanece intacto).
// Os esperados seguem o algoritmo do projeto antigo: JSON.stringify de chaves/strings + Object.keys().sort().
test('escapes de strings idênticos ao JSON.stringify (aspas, barra, controle, separadores Unicode)', () => {
  assert.equal(canonicalizar({ t: 'a"b\\c\n\u0001 ' }), '{"t":"a\\"b\\\\c\\n\\u0001 "}');
});

test('ordena chaves por code unit UTF-16 (par substituto antes de U+FFFF), como StringComparer.Ordinal', () => {
  assert.equal(canonicalizar({ '￿': 1, '\u{1F600}': 2 }), '{"\u{1F600}":2,"￿":1}');
});

test('aceita objetos e arrays vazios, aninhamento e inteiros negativos', () => {
  assert.equal(canonicalizar({ b: {}, a: [], c: [-1, 0, { z: [] }] }), '{"a":[],"b":{},"c":[-1,0,{"z":[]}]}');
});
