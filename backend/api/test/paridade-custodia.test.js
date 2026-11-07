// Autoria: Lucas Barros Mota (2026)
// Paridade das regras de custódia entre as três implementações: frontend (estados.js, policy.js), API
// (estadosDoVestigio.js, permissoes.js, laudo.js) e chaincode (politicaDeCustodia.js). Cada uma vive em seu
// próprio pacote, então estes testes é que impedem que divirjam.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TRANSICOES, ESTADOS_DO_VESTIGIO, ETAPA_E_FASE_POR_ESTADO } = require('../src/domain/estadosDoVestigio');
const { ACOES_POR_PERFIL } = require('../src/domain/permissoes');
const { hashDosVestigios, hashDoLaudo, lacresConferem } = require('../src/domain/laudo');
const politica = require('../../chaincode-custodychain/lib/politicaDeCustodia');
const { EVENTOS } = require('../src/domain/tiposDeOperacao');

const ACAO_DA_OPERACAO = {
  COLETA_REGISTRAR: 'cadastrar', REMESSA_CRIAR: 'movimentar', REMESSA_RECEBER: 'receber', REMESSA_RECUSAR: 'receber',
  PERICIA_INICIAR: 'iniciarPericia', LAUDO_EMITIR: 'emitirLaudo', GUARDA_REGISTRAR: 'armazenar',
};

test('a tabela de transições da API é a do frontend (estados.js) e a do chaincode (D2)', async () => {
  const { ESTADOS, estadosSeguintes } = await import('../../../frontend/src/lib/domain/estados.js');
  assert.deepEqual(Object.values(ESTADOS_DO_VESTIGIO).sort(), Object.values(ESTADOS).sort());
  for (const estado of Object.values(ESTADOS)) {
    assert.deepEqual([...TRANSICOES[estado]].sort(), [...estadosSeguintes(estado)].sort(), `frontend: ${estado}`);
    assert.deepEqual([...TRANSICOES[estado]].sort(), [...politica.TRANSICOES[estado]].sort(), `chaincode: ${estado}`);
  }
  assert.deepEqual(Object.keys(ETAPA_E_FASE_POR_ESTADO).sort(), Object.values(ESTADOS).sort());
});

test('os perfis de cada operação do chaincode são os das ações da API, que são os de frontend/src/lib/policy.js', async () => {
  const { ACOES, PERFIS } = await import('../../../frontend/src/lib/policy.js');
  const perfilDoBanco = { [PERFIS.ADMINISTRADOR]: 'ADMIN', [PERFIS.CENTRAL]: 'CUSTODIA', [PERFIS.COLETOR]: 'COLETOR', [PERFIS.PERITO]: 'PERITO', [PERFIS.EXTERNO]: 'EXTERNO' };
  assert.deepEqual(Object.keys(ACAO_DA_OPERACAO).sort(), [...politica.NOMES_DAS_OPERACOES].sort());
  for (const [operacao, acao] of Object.entries(ACAO_DA_OPERACAO)) {
    const doFrontend = ACOES[acao].map((perfil) => perfilDoBanco[perfil]).sort();
    assert.deepEqual([...ACOES_POR_PERFIL[acao]].sort(), doFrontend, `API: ${acao}`);
    assert.deepEqual([...politica.OPERACOES[operacao].perfis].sort(), doFrontend, `chaincode: ${operacao}`);
  }
});

test('cada operação do chaincode tem um evento da outbox, e vice-versa', () => {
  const eventos = Object.values(EVENTOS).filter((nome) => nome.startsWith('VESTIGIO_')).map((nome) => nome.replace('VESTIGIO_', ''));
  assert.deepEqual(eventos.sort(), [...politica.NOMES_DAS_OPERACOES].sort());
});

test('hashDosVestigios (RN13) da API é o mesmo que o chaincode recalcula', () => {
  const hashVestigio = 'ab'.repeat(32);
  assert.equal(hashDosVestigios(hashVestigio), politica.hashDosVestigios(hashVestigio));
  assert.match(hashDosVestigios(hashVestigio), /^[0-9a-f]{64}$/);
});

test('hash do laudo: SHA-256 do texto aparado; conferência de lacre sem caixa nem espaços nas pontas', () => {
  assert.equal(hashDoLaudo('  texto  '), hashDoLaudo('texto'));
  assert.notEqual(hashDoLaudo('texto'), hashDoLaudo('Texto'));
  assert.match(hashDoLaudo('x'), /^[0-9a-f]{64}$/);
  assert.equal(lacresConferem('LAC-1', ' lac-1 '), true);
  assert.equal(lacresConferem('LAC-1', 'LAC-2'), false);
});

test('o contrato de operações do chaincode é o lido pelo gateway (backend/contracts/operacoes-assinadas.json)', () => {
  const { operacoes } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'operacoes-assinadas.json'), 'utf8'));
  assert.deepEqual([...operacoes].sort(), [...politica.NOMES_DAS_OPERACOES].sort());
});
