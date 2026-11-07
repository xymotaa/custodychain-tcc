// Autoria: Lucas Barros Mota (2026)
// `./custody.sh verificar-trilha` (F2): conferência da cadeia de auditoria (RN14) sobre uma cadeia SINTÉTICA em
// memória, sem banco. Cada adulteração precisa ser acusada com o id e o tipo certos.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { calcularHashDoRegistro, verificarTrilha, HASH_DA_GENESE, formatarInstante } = require('../src/infra/auditoria');
const { imprimir } = require('../scripts/verificar-trilha');

const T0 = Date.parse('2027-01-15T08:00:00.000Z');

/** Monta `quantidade` registros encadeados exatamente como anexarNaCadeia os grava, com os ids informados. */
function cadeiaSintetica(quantidade, ids = Array.from({ length: quantidade }, (_, i) => i + 1)) {
  const registros = [];
  let hashAnterior = HASH_DA_GENESE;
  for (const [indice, id] of ids.entries()) {
    const campos = {
      acao: indice % 2 ? 'SESSAO_ABERTA' : 'VESTIGIO_CADASTRADO', entidade: 'vestigio', registro_id: 10 + indice,
      interveniente_id: indice === 2 ? null : 1, data_hora: formatarInstante(new Date(T0 + indice * 1000)),
      ip: indice === 0 ? '127.0.0.1' : null, user_agent: null,
    };
    const hashRegistro = calcularHashDoRegistro(hashAnterior, campos);
    registros.push({ id, ...campos, hash_anterior: hashAnterior, hash_registro: hashRegistro });
    hashAnterior = hashRegistro;
  }
  return { registros, cabeca: { ultimo_id: ids.at(-1) ?? null, ultimo_hash: hashAnterior } };
}

const copia = (valor) => structuredClone(valor);

test('trilha íntegra: nenhuma ruptura; ids como texto (BIGINT do MySQL) também valem', () => {
  const { registros, cabeca } = cadeiaSintetica(6);
  assert.deepEqual(verificarTrilha(registros, cabeca), { integra: true, total: 6, rupturas: [], avisos: [] });
  const comoTexto = registros.map((r) => ({ ...r, id: String(r.id), registro_id: String(r.registro_id), interveniente_id: r.interveniente_id === null ? null : String(r.interveniente_id) }));
  assert.equal(verificarTrilha(comoTexto, { ...cabeca, ultimo_id: String(cabeca.ultimo_id) }).integra, true);
});

test('trilha vazia: a cabeça precisa estar na gênese', () => {
  assert.equal(verificarTrilha([], { ultimo_id: null, ultimo_hash: HASH_DA_GENESE }).integra, true);
  assert.deepEqual(verificarTrilha([], { ultimo_id: 3, ultimo_hash: 'a'.repeat(64) }).rupturas.map((r) => r.tipo), ['cabeca_divergente']);
});

test('conteúdo adulterado: hash_registro, no id do registro alterado', () => {
  const { registros, cabeca } = cadeiaSintetica(5);
  registros[2].acao = 'ACAO_FORJADA';
  assert.deepEqual(verificarTrilha(registros, cabeca).rupturas, [{ id: 3, tipo: 'hash_registro' }]);
});

test('registro regravado com o hash recalculado: o seguinte deixa de encadear (hash_anterior)', () => {
  const { registros, cabeca } = cadeiaSintetica(5);
  registros[1].acao = 'ACAO_FORJADA';
  const { id: _id, hash_anterior: anterior, hash_registro: _antigo, ...campos } = registros[1];
  registros[1].hash_registro = calcularHashDoRegistro(anterior, campos);
  const { rupturas } = verificarTrilha(registros, cabeca);
  assert.ok(rupturas.some((r) => r.id === 3 && r.tipo === 'hash_anterior'), JSON.stringify(rupturas));
});

test('registro apagado no meio: lacuna_de_id no primeiro registro depois do buraco', () => {
  const { registros, cabeca } = cadeiaSintetica(5);
  const semOTerceiro = registros.filter((r) => r.id !== 3);
  assert.deepEqual(verificarTrilha(semOTerceiro, cabeca).rupturas, [{ id: 4, tipo: 'lacuna_de_id' }]);
});

test('hash_anterior trocado sem lacuna de id: tipo hash_anterior', () => {
  const { registros, cabeca } = cadeiaSintetica(4);
  registros[3].hash_anterior = 'f'.repeat(64);
  assert.deepEqual(verificarTrilha(registros, cabeca).rupturas.map((r) => [r.id, r.tipo]), [[4, 'hash_anterior'], [4, 'hash_registro']]);
});

test('primeiro registro que não parte da gênese: hash_anterior', () => {
  const { registros, cabeca } = cadeiaSintetica(3);
  registros.shift();
  assert.deepEqual(verificarTrilha(registros, cabeca).rupturas, [{ id: 2, tipo: 'hash_anterior' }]);
});

test('último registro apagado (ou cabeça adulterada): cabeca_divergente', () => {
  const { registros, cabeca } = cadeiaSintetica(4);
  assert.deepEqual(verificarTrilha(registros.slice(0, 3), cabeca).rupturas, [{ id: 4, tipo: 'cabeca_divergente' }]);
  assert.deepEqual(verificarTrilha(registros, { ...cabeca, ultimo_hash: '1'.repeat(64) }).rupturas, [{ id: 4, tipo: 'cabeca_divergente' }]);
  assert.deepEqual(verificarTrilha(registros, { ...cabeca, ultimo_id: 9 }).rupturas, [{ id: 9, tipo: 'cabeca_divergente' }]);
});

test('salto de id com a cadeia íntegra (id queimado por rollback) é aviso, não ruptura', () => {
  const { registros, cabeca } = cadeiaSintetica(4, [1, 2, 5, 6]);
  const resultado = verificarTrilha(registros, cabeca);
  assert.equal(resultado.integra, true);
  assert.deepEqual(resultado.avisos.map((a) => [a.id, a.tipo]), [[5, 'id_queimado']]);
});

test('a verificação não altera a entrada', () => {
  const { registros, cabeca } = cadeiaSintetica(4);
  const antes = copia({ registros, cabeca });
  verificarTrilha(registros, cabeca);
  assert.deepEqual({ registros, cabeca }, antes);
});

test('saída: íntegra em uma linha; ruptura lista id e tipo; avisos não derrubam', () => {
  const linhas = [];
  imprimir({ integra: true, total: 4, rupturas: [], avisos: [{ id: 5, tipo: 'id_queimado', detalhe: 'ids 3 a 4 ausentes' }] }, (l) => linhas.push(l));
  assert.match(linhas.join('\n'), /Aviso: registro 5/);
  assert.match(linhas.at(-1), /Trilha de auditoria íntegra: 4 registro\(s\)/);

  const ruptura = [];
  imprimir({ integra: false, total: 4, rupturas: [{ id: 3, tipo: 'hash_registro' }, { id: null, tipo: 'cabeca_divergente' }], avisos: [] }, (l) => ruptura.push(l));
  assert.match(ruptura[0], /COM RUPTURA: 2 problema/);
  assert.match(ruptura[1], /id=3 tipo=hash_registro/);
  assert.match(ruptura[2], /id=cabeça tipo=cabeca_divergente/);
});
