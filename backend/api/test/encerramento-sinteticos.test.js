// Autoria: Lucas Barros Mota (2026)
// `npm run procedimentos:encerrar-sinteticos` (SPEC de 09/12/2026, A.5): só SINTETICO-* sem vestígio e sem vínculo vigente passam a
// ENCERRADO; simulação por padrão; idempotente; trilha a cada encerramento; a regra é reavaliada na hora de encerrar. O SQL real
// roda em banco.integration.test.js (CCTCC_TEST_DB=1, contêiner descartável).
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { criarEncerramentoDeSinteticos, motivoParaManter, MOTIVOS_PARA_MANTER } = require('../src/application/encerramentoDeSinteticos');
const { lerArgumentos, executar } = require('../scripts/encerrar-procedimentos-sinteticos');

const procedimento = (numero, extra = {}) => ({ numero, situacao: 'ATIVO', vestigios: 0, vinculosVigentes: 0, ...extra });

test('motivoParaManter: só o SINTETICO-* ativo (ou suspenso) sem vestígio e sem vínculo vigente pode ser encerrado', () => {
  assert.equal(motivoParaManter(procedimento('SINTETICO-0003')), null);
  assert.equal(motivoParaManter(procedimento('SINTETICO-IPL-0001', { situacao: 'SUSPENSO' })), null);
  assert.equal(motivoParaManter(procedimento('sintetico-0009')), null, 'a collation do MySQL não distingue maiúsculas');
  assert.equal(motivoParaManter(procedimento('0801234-56.2026.8.14.0000')), 'NAO_SINTETICO');
  assert.equal(motivoParaManter(procedimento('X-SINTETICO-0001')), 'NAO_SINTETICO');
  assert.equal(motivoParaManter(procedimento('SINTETICO-0001', { situacao: 'ENCERRADO' })), 'JA_ENCERRADO');
  assert.equal(motivoParaManter(procedimento('SINTETICO-0001', { vestigios: 2 })), 'TEM_VESTIGIO');
  assert.equal(motivoParaManter(procedimento('SINTETICO-0001', { vinculosVigentes: 1 })), 'TEM_VINCULO_VIGENTE');
  for (const motivo of ['NAO_SINTETICO', 'JA_ENCERRADO', 'TEM_VESTIGIO', 'TEM_VINCULO_VIGENTE', 'INEXISTENTE']) {
    assert.equal(typeof MOTIVOS_PARA_MANTER[motivo], 'string', motivo);
  }
});

/**
 * Repositório FALSO com a semântica do SQL: lista os SINTETICO-* e, ao encerrar, relê a linha (`antesDeEncerrar` simula outra
 * transação que muda o estado entre a simulação e o encerramento), decide pela regra recebida, muda só `situacao` e grava a trilha.
 */
function criarRepositorioFalso(linhas, { antesDeEncerrar = () => {} } = {}) {
  const procedimentos = linhas.map((linha, i) => ({ id: String(i + 1), nomeOperacao: null, ...procedimento(linha.numero, linha) }));
  const trilha = [];
  return {
    procedimentos, trilha,
    async listarSinteticos() {
      return structuredClone(procedimentos.filter((p) => p.numero.toUpperCase().startsWith('SINTETICO-')));
    },
    async encerrarSeElegivel(id, instante, decidir) {
      antesDeEncerrar(id, procedimentos);
      const linha = procedimentos.find((p) => p.id === id);
      const motivo = linha ? decidir(linha) : 'INEXISTENTE';
      if (motivo) return { encerrado: false, motivo };
      linha.situacao = 'ENCERRADO';
      trilha.push({ acao: 'PROCEDIMENTO_ENCERRADO', entidade: 'processo', registroId: id, instante: instante.toISOString() });
      return { encerrado: true };
    },
  };
}

const AGORA = new Date('2026-12-09T12:00:00Z');
const BASE = [
  { numero: 'SINTETICO-0001', vestigios: 3 },
  { numero: 'SINTETICO-0002' },
  { numero: 'SINTETICO-0003', vinculosVigentes: 1 },
  { numero: 'SINTETICO-IPL-0001' },
  { numero: 'SINTETICO-0004', situacao: 'ENCERRADO' },
  { numero: '0801234-56.2026.8.14.0000' },
];
const numeros = (lista) => lista.map((p) => p.numero);

test('simular só lista: nada muda e nada vai à trilha', async () => {
  const repositorio = criarRepositorioFalso(BASE);
  const antes = structuredClone(repositorio.procedimentos);
  const { aEncerrar, mantidos } = await criarEncerramentoDeSinteticos({ repositorio, agora: () => AGORA }).simular();
  assert.deepEqual(numeros(aEncerrar), ['SINTETICO-0002', 'SINTETICO-IPL-0001']);
  assert.deepEqual(mantidos.map((p) => [p.numero, p.motivo]),
    [['SINTETICO-0001', 'TEM_VESTIGIO'], ['SINTETICO-0003', 'TEM_VINCULO_VIGENTE'], ['SINTETICO-0004', 'JA_ENCERRADO']]);
  assert.deepEqual(repositorio.procedimentos, antes);
  assert.deepEqual(repositorio.trilha, []);
});

test('aplicar encerra só os elegíveis, grava um registro na trilha por encerramento e não toca no procedimento real', async () => {
  const repositorio = criarRepositorioFalso(BASE);
  const { encerrados, mantidos } = await criarEncerramentoDeSinteticos({ repositorio, agora: () => AGORA }).aplicar();
  assert.deepEqual(numeros(encerrados), ['SINTETICO-0002', 'SINTETICO-IPL-0001']);
  assert.equal(mantidos.length, 3);
  const situacao = Object.fromEntries(repositorio.procedimentos.map((p) => [p.numero, p.situacao]));
  assert.deepEqual(situacao, {
    'SINTETICO-0001': 'ATIVO', 'SINTETICO-0002': 'ENCERRADO', 'SINTETICO-0003': 'ATIVO', 'SINTETICO-IPL-0001': 'ENCERRADO',
    'SINTETICO-0004': 'ENCERRADO', '0801234-56.2026.8.14.0000': 'ATIVO',
  });
  assert.deepEqual(repositorio.trilha, [
    { acao: 'PROCEDIMENTO_ENCERRADO', entidade: 'processo', registroId: '2', instante: AGORA.toISOString() },
    { acao: 'PROCEDIMENTO_ENCERRADO', entidade: 'processo', registroId: '4', instante: AGORA.toISOString() },
  ]);
});

test('aplicar é idempotente: a segunda execução não encerra nada nem grava trilha', async () => {
  const repositorio = criarRepositorioFalso(BASE);
  const encerramento = criarEncerramentoDeSinteticos({ repositorio, agora: () => AGORA });
  await encerramento.aplicar();
  const segunda = await encerramento.aplicar();
  assert.deepEqual(segunda.encerrados, []);
  assert.equal(repositorio.trilha.length, 2);
  assert.ok(segunda.mantidos.every((p) => p.motivo !== null));
});

test('aplicar reavalia na hora de encerrar: vestígio ou vínculo que surgiu depois da simulação mantém o procedimento', async () => {
  const repositorio = criarRepositorioFalso([{ numero: 'SINTETICO-0002' }, { numero: 'SINTETICO-0003' }], {
    antesDeEncerrar: (id, procedimentos) => {
      const linha = procedimentos.find((p) => p.id === id);
      if (linha.numero === 'SINTETICO-0002') linha.vestigios = 1;
      if (linha.numero === 'SINTETICO-0003') linha.vinculosVigentes = 1;
    },
  });
  const { encerrados, mantidos } = await criarEncerramentoDeSinteticos({ repositorio, agora: () => AGORA }).aplicar();
  assert.deepEqual(encerrados, []);
  assert.deepEqual(mantidos.map((p) => p.motivo), ['TEM_VESTIGIO', 'TEM_VINCULO_VIGENTE']);
  assert.deepEqual(repositorio.trilha, []);
});

test('o script simula por padrão, só aplica com --aplicar e recusa qualquer outro argumento', async () => {
  assert.deepEqual(lerArgumentos([]), { aplicar: false });
  assert.deepEqual(lerArgumentos(['--aplicar']), { aplicar: true });
  for (const invalido of [['--apply'], ['--aplicar', 'sim'], ['-a']]) {
    assert.throws(() => lerArgumentos(invalido), /Argumento desconhecido/);
  }

  const repositorio = criarRepositorioFalso(BASE);
  const encerramento = criarEncerramentoDeSinteticos({ repositorio, agora: () => AGORA });
  const linhas = [];
  await executar({ aplicar: false, encerramento, escrever: (linha) => linhas.push(linha) });
  assert.match(linhas[0], /^SIMULAÇÃO \(nada foi alterado\)\. Seriam encerrados: 2\.$/);
  assert.ok(linhas.some((linha) => linha.includes('SINTETICO-0001: tem vestígio cadastrado')));
  assert.match(linhas.at(-1), /-- --aplicar$/);
  assert.deepEqual(repositorio.trilha, []);

  linhas.length = 0;
  await executar({ aplicar: true, encerramento, escrever: (linha) => linhas.push(linha) });
  assert.equal(linhas[0], 'Encerrados agora: 2.');
  assert.equal(repositorio.trilha.length, 2);
});
