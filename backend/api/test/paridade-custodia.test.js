// Autoria: Lucas Barros Mota (2026)
// Paridade das regras de custódia entre as três implementações: frontend (estados.js, policy.js), API
// (estadosDoVestigio.js, permissoes.js, laudo.js) e chaincode (politicaDeCustodia.js). Cada uma vive em seu
// próprio pacote, então estes testes é que impedem que divirjam.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TRANSICOES, ESTADOS_DO_VESTIGIO, ETAPA_E_FASE_POR_ESTADO, estadoAposRecebimento } = require('../src/domain/estadosDoVestigio');
const { ACOES_POR_PERFIL, ACOES_POR_CARGO, CARGOS_DO_EXTERNO_POR_ACAO, perfisDeDestinoDe } = require('../src/domain/permissoes');
const { TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR, TIPOS_QUE_O_DELEGADO_DETERMINA, TIPOS_DE_PROCEDIMENTO, podeDecidirDestinacao } = require('../src/domain/destinacao');
const { MOTIVOS_DE_RECUSA, ROTULO_DO_MOTIVO_DE_RECUSA } = require('../src/domain/recusa');
const { CARGOS, ROTULO_DO_CARGO, INSTITUICOES, cargoParaPerfil } = require('../src/domain/cargos');
const { hashDosVestigios, hashDoLaudo, lacresConferem } = require('../src/domain/laudo');
const politica = require('../../chaincode-custodychain/lib/politicaDeCustodia');
const { EVENTOS } = require('../src/domain/tiposDeOperacao');
const { classificarFalhaDePublicacao, DEFINITIVA } = require('../src/domain/classificarFalha');

const ACAO_DA_OPERACAO = {
  COLETA_REGISTRAR: 'cadastrar', REMESSA_CRIAR: 'movimentar', REMESSA_RECEBER: 'receber', REMESSA_RECUSAR: 'receber',
  PERICIA_INICIAR: 'iniciarPericia', LACRE_RESSELAR: 'resselar', LAUDO_EMITIR: 'emitirLaudo', GUARDA_REGISTRAR: 'armazenar',
  DESTINACAO_DETERMINAR: 'autorizarDestinacao', DESTINACAO_REVOGAR: 'autorizarDestinacao', DESTINACAO_EXECUTAR: 'executarDestinacao',
};
// O fluxo anterior (solicitar, aprovar, recusar) saiu do chaincode (CC_OPERACAO_DESCONHECIDA), da API, do mock e da matriz de ações.
// Os EVENTOS da outbox dele ficam só para projetar e mostrar na linha do tempo registros já gravados no ledger antigo.
const OPERACOES_DO_FLUXO_ANTIGO = ['DESTINACAO_SOLICITAR', 'DESTINACAO_APROVAR', 'DESTINACAO_RECUSAR'];

test('a tabela de transições da API é a do frontend (estados.js) e a do chaincode (D2)', async () => {
  const { ESTADOS, estadosSeguintes } = await import('../../../frontend/src/lib/domain/estados.js');
  assert.deepEqual(Object.values(ESTADOS_DO_VESTIGIO).sort(), Object.values(ESTADOS).sort());
  for (const estado of Object.values(ESTADOS)) {
    assert.deepEqual([...TRANSICOES[estado]].sort(), [...estadosSeguintes(estado)].sort(), `frontend: ${estado}`);
    assert.deepEqual([...TRANSICOES[estado]].sort(), [...politica.TRANSICOES[estado]].sort(), `chaincode: ${estado}`);
  }
  assert.deepEqual(Object.keys(ETAPA_E_FASE_POR_ESTADO).sort(), Object.values(ESTADOS).sort());
});

test('S1: o estado após o recebimento é o mesmo no frontend, na API e no chaincode, para todo estado anterior', async () => {
  const { ESTADOS, estadoAposRecebimento: doFrontend } = await import('../../../frontend/src/lib/domain/estados.js');
  for (const anterior of Object.values(ESTADOS)) {
    for (const lacreConfere of [true, false]) {
      const esperado = estadoAposRecebimento(anterior, lacreConfere);
      assert.equal(doFrontend(anterior, lacreConfere), esperado, `frontend: ${anterior}/${lacreConfere}`);
      assert.equal(politica.estadoAposRecebimento(anterior, lacreConfere), esperado, `chaincode: ${anterior}/${lacreConfere}`);
    }
  }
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
  const eventosDoFluxoAntigo = eventos.filter((nome) => OPERACOES_DO_FLUXO_ANTIGO.includes(nome));
  assert.deepEqual(eventosDoFluxoAntigo.sort(), [...OPERACOES_DO_FLUXO_ANTIGO].sort(), 'o evento do fluxo antigo segue para ler registros já gravados');
  assert.deepEqual(eventos.filter((nome) => !OPERACOES_DO_FLUXO_ANTIGO.includes(nome)).sort(), [...politica.NOMES_DAS_OPERACOES].sort());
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

test('toda ação de permissions.js existe em policy.js com os mesmos perfis, e vice-versa', async () => {
  const { ACOES, PERFIS } = await import('../../../frontend/src/lib/policy.js');
  const perfilDoBanco = { [PERFIS.ADMINISTRADOR]: 'ADMIN', [PERFIS.CENTRAL]: 'CUSTODIA', [PERFIS.COLETOR]: 'COLETOR', [PERFIS.PERITO]: 'PERITO', [PERFIS.EXTERNO]: 'EXTERNO' };
  assert.deepEqual(Object.keys(ACOES_POR_PERFIL).sort(), Object.keys(ACOES).sort());
  for (const [acao, perfis] of Object.entries(ACOES)) {
    assert.deepEqual([...ACOES_POR_PERFIL[acao]].sort(), perfis.map((perfil) => perfilDoBanco[perfil]).sort(), acao);
  }
});

test('destinação em três atos: o teto de quem determina e revoga é EXTERNO e COLETOR (Delegado) na API, no frontend e no chaincode; só CUSTODIA executa; o ADMIN não decide', () => {
  assert.deepEqual([...ACOES_POR_PERFIL.autorizarDestinacao].sort(), ['COLETOR', 'EXTERNO']);
  assert.deepEqual(ACOES_POR_PERFIL.executarDestinacao, ['CUSTODIA']);
  assert.ok(!('solicitarDestinacao' in ACOES_POR_PERFIL), 'o fluxo anterior saiu da matriz');
  for (const operacao of ['DESTINACAO_DETERMINAR', 'DESTINACAO_REVOGAR']) {
    assert.deepEqual([...politica.OPERACOES[operacao].perfis].sort(), ['COLETOR', 'EXTERNO'], operacao);
  }
  assert.deepEqual(politica.OPERACOES.DESTINACAO_EXECUTAR.perfis, ['CUSTODIA']);
  assert.deepEqual([...politica.PERFIS_QUE_AUTORIZAM_DESTINACAO].sort(), ['COLETOR', 'EXTERNO']);
  assert.ok(!ACOES_POR_PERFIL.autorizarDestinacao.includes('ADMIN'));
});

test('MP cadastra e encaminha: o EXTERNO está no teto de cadastrar e movimentar em todas as pontas (o cargo é regra da API, do frontend e, pela claim da VC, do chaincode)', async () => {
  const front = await import('../../../frontend/src/lib/policy.js');
  for (const acao of ['cadastrar', 'movimentar']) {
    assert.ok(ACOES_POR_PERFIL[acao].includes('EXTERNO'), `API ${acao}`);
    assert.ok(front.ACOES[acao].includes('externo'), `frontend ${acao}`);
    assert.deepEqual([...CARGOS_DO_EXTERNO_POR_ACAO[acao]], [CARGOS.MINISTERIO_PUBLICO], `API ${acao}`);
    assert.equal(front.podeUsuario({ perfil: 'externo', cargo: 'MINISTERIO_PUBLICO' }, acao), true);
    assert.equal(front.podeUsuario({ perfil: 'externo', cargo: 'JUIZ' }, acao), false);
  }
  assert.ok(politica.OPERACOES.COLETA_REGISTRAR.perfis.includes('EXTERNO'));
  assert.ok(politica.OPERACOES.REMESSA_CRIAR.perfis.includes('EXTERNO'), 'sem REMESSA_CRIAR o ativo do MP ficaria preso com ele');
  assert.ok(!politica.OPERACOES.GUARDA_REGISTRAR.perfis.includes('EXTERNO'));
});

test('paridade da API com o frontend: ações por cargo, rótulos e tipos que o delegado determina', async () => {
  const front = await import('../../../frontend/src/lib/policy.js');
  assert.deepEqual(ACOES_POR_CARGO, front.ACOES_POR_CARGO);
  assert.deepEqual(TIPOS_QUE_O_DELEGADO_DETERMINA, front.TIPOS_QUE_O_DELEGADO_DETERMINA);
  assert.deepEqual(CARGOS, front.CARGOS);
  assert.deepEqual(TIPOS_DE_PROCEDIMENTO, front.TIPOS_DE_PROCEDIMENTO);
  assert.deepEqual(ROTULO_DO_CARGO, front.ROTULO_CARGO);
  assert.deepEqual(INSTITUICOES, front.INSTITUICOES);
  // A decisão por cargo x procedimento x tipo é a mesma nas duas pontas, para todas as combinações.
  for (const cargo of [...Object.values(CARGOS), undefined]) {
    for (const procedimentoTipo of Object.values(TIPOS_DE_PROCEDIMENTO)) {
      for (const tipoDestinacao of [...TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR]) {
        assert.deepEqual(
          podeDecidirDestinacao({ cargo, procedimentoTipo, tipoDestinacao }),
          front.decisaoDeDestinacao({ cargo }, procedimentoTipo, tipoDestinacao), `${cargo} ${procedimentoTipo} ${tipoDestinacao}`,
        );
      }
    }
  }
});

test('paridade: tipos de destinação (API, frontend e chaincode) e motivos de recusa (API e frontend)', async () => {
  const dominio = await import('../../../frontend/src/lib/domain/vestigio.js');
  assert.deepEqual([...TIPOS_DE_DESTINACAO], [...dominio.TIPOS_DE_DESTINACAO]);
  assert.equal(TIPO_DE_DESTINACAO_ANTERIOR, dominio.TIPO_DE_DESTINACAO_ANTERIOR);
  assert.deepEqual([...politica.TIPOS_DE_DESTINACAO].sort(), [...TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR].sort());
  assert.deepEqual([...dominio.TIPOS_DE_DESTINACAO_DO_LEDGER].sort(), [...politica.TIPOS_DE_DESTINACAO].sort());
  assert.deepEqual([...MOTIVOS_DE_RECUSA], [...dominio.MOTIVOS_DE_RECUSA]);
  assert.deepEqual(ROTULO_DO_MOTIVO_DE_RECUSA, dominio.ROTULO_DO_MOTIVO_DE_RECUSA);
  const { ROTULO_DESTINACAO } = await import('../../../frontend/src/lib/format.js');
  assert.deepEqual(Object.keys(ROTULO_DESTINACAO).sort(), [...politica.TIPOS_DE_DESTINACAO].sort(), 'todo tipo do ledger tem rótulo na tela');
});

test('paridade: os tipos de documento do vínculo são os mesmos na API e no frontend', async () => {
  const { TIPOS_DE_DOCUMENTO } = require('../src/application/vinculos');
  const { TIPOS_DE_DOCUMENTO_DO_VINCULO } = await import('../../../frontend/src/lib/domain/vinculo.js');
  assert.deepEqual([...TIPOS_DE_DOCUMENTO], [...TIPOS_DE_DOCUMENTO_DO_VINCULO]);
});

test('os códigos CC_* novos do chaincode estão no contrato de erros que o gateway e a outbox leem', () => {
  const { codigos } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'chaincode-error-codes.json'), 'utf8'));
  assert.equal(codigos.CC_DESTINACAO_INEXISTENTE, 404);
  assert.equal(codigos.CC_DESTINACAO_PENDENTE, 409);
  assert.equal(codigos.CC_CARGO_SEM_PERMISSAO, 403);
  assert.equal(codigos.CC_LACRE_DIVERGENTE_NA_ENTRADA, 409);
  for (const codigo of ['CC_CARGO_SEM_PERMISSAO', 'CC_LACRE_DIVERGENTE_NA_ENTRADA']) {
    const falha = classificarFalhaDePublicacao(Object.assign(new Error(codigo), { status: codigos[codigo], codigo }));
    assert.equal(falha.natureza, DEFINITIVA, `${codigo}: repetir não adianta`);
  }
});

const REGRAS_DE_CARGO = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'regras-de-cargo.json'), 'utf8'));

test('espelho: o cargo da API (cargos.js, destinacao.js, permissoes.js) é o de backend/contracts/regras-de-cargo.json, o mesmo que o chaincode impõe', () => {
  for (const [perfil, { obrigatorio, validos }] of Object.entries(REGRAS_DE_CARGO.cargosPorPerfil)) {
    for (const cargo of validos) assert.equal(cargoParaPerfil(perfil, cargo).erro, undefined, `${perfil}/${cargo}`);
    assert.equal(cargoParaPerfil(perfil, undefined).erro !== undefined, obrigatorio, `${perfil} sem cargo`);
    const invalido = Object.values(CARGOS).find((cargo) => !validos.includes(cargo));
    assert.notEqual(cargoParaPerfil(perfil, invalido).erro, undefined, `${perfil}/${invalido}`);
  }
  for (const perfil of ['ADMIN', 'CUSTODIA', 'PERITO']) {
    assert.ok(!(perfil in REGRAS_DE_CARGO.cargosPorPerfil));
    assert.notEqual(cargoParaPerfil(perfil, CARGOS.JUIZ).erro, undefined, `${perfil} não tem cargo`);
  }
  assert.deepEqual(Object.values(CARGOS).sort(), [...new Set(Object.values(REGRAS_DE_CARGO.cargosPorPerfil).flatMap(({ validos }) => validos))].sort());
  assert.deepEqual([...TIPOS_QUE_O_DELEGADO_DETERMINA], REGRAS_DE_CARGO.tiposQueODelegadoDetermina);
  // Cadastrar e movimentar: só o MP entre os externos (COLETA_REGISTRAR e REMESSA_CRIAR no chaincode).
  assert.deepEqual([...CARGOS_DO_EXTERNO_POR_ACAO.cadastrar], REGRAS_DE_CARGO.cargosPorOperacao.COLETA_REGISTRAR.EXTERNO);
  assert.deepEqual([...CARGOS_DO_EXTERNO_POR_ACAO.movimentar], REGRAS_DE_CARGO.cargosPorOperacao.REMESSA_CRIAR.EXTERNO);
  // Determinar e revogar: Juiz (EXTERNO) e Delegado (COLETOR); a API decide pelo mesmo cargo.
  for (const operacao of ['DESTINACAO_DETERMINAR', 'DESTINACAO_REVOGAR']) {
    assert.deepEqual(REGRAS_DE_CARGO.cargosPorOperacao[operacao], { EXTERNO: [CARGOS.JUIZ], COLETOR: [CARGOS.DELEGADO] }, operacao);
  }
  // Destino único: perfisDeDestinoDe (API) e perfisDeDestinoPorCargoRemetente (chaincode) dizem o mesmo.
  for (const [cargo, perfisDeDestino] of Object.entries(REGRAS_DE_CARGO.perfisDeDestinoPorCargoRemetente)) {
    const perfilDoRemetente = Object.entries(REGRAS_DE_CARGO.cargosPorPerfil).find(([, { validos }]) => validos.includes(cargo))[0];
    assert.deepEqual([...perfisDeDestinoDe({ perfilCodigo: perfilDoRemetente, cargo })], perfisDeDestino, cargo);
  }
  for (const tipo of REGRAS_DE_CARGO.tiposDeGuarda) assert.ok(!TIPOS_DE_DESTINACAO.includes(tipo), `${tipo}: a API ainda recusa (400)`);
});
