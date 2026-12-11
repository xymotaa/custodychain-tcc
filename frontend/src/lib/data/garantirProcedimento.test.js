// Autoria: Lucas Barros Mota (2026)
// R-08: garantirProcedimento nos dois modos. Mock: mesma semântica de POST /api/processos (cria ou reaproveita pelo número, vínculo de
// criação do sujeito a vínculo, 403 sem vínculo sem revelar nada, 409 de tipo e de situação, aviso do CNJ sem bloqueio). Http: a chamada.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as mock from './mockAdapter.js';
import * as http from './httpAdapter.js';
import { SENHA_DEMO, numeroCnj } from './seeds.js';
import { limparSessao } from '../stores/session.js';
import { dadosAncoraveis } from '../domain/vestigio.js';
import { sha256DeObjeto, jsonCanonico, sha256Hex } from '../crypto/hash.js';

mock.configurarLatencia(0);

beforeEach(async () => {
  limparSessao();
  await mock.reiniciarDemonstracao();
});

const entrar = (login) => mock.login({ login, senha: SENHA_DEMO });
const processosVisiveis = async () => (await mock.pesquisarProcessos({ limite: 100 })).processos;
const NUMERO_DO_IPE = numeroCnj(9000001, 2026, 1);

test('mock: o Agente coletor cria pelo número (forma canônica CNJ) e a Central reaproveita o mesmo procedimento por outra grafia', async () => {
  await entrar('coletor');
  const so = numeroCnj(9000777, 2026, 1).replace(/[^0-9]/g, '');
  const criado = await mock.garantirProcedimento({ numero: ` ${so} `, tipo: 'PROCESSO', nomeOperacao: ' Caso Cedro ' });
  assert.deepEqual({ ...criado, processo: { ...criado.processo, id: undefined } }, {
    processo: { id: undefined, numero: numeroCnj(9000777, 2026, 1), tipo: 'PROCESSO', nomeOperacao: 'Caso Cedro' }, criado: true, avisos: [],
  });
  await entrar('central');
  const reaproveitado = await mock.garantirProcedimento({ numero: numeroCnj(9000777, 2026, 1), tipo: 'PROCESSO' });
  assert.deepEqual(reaproveitado, { processo: criado.processo, criado: false, avisos: [] });
});

test('mock: número livre; dígito verificador CNJ errado é só aviso; formato inválido, tipo ausente e nome longo são recusados', async () => {
  await entrar('coletor');
  const livre = await mock.garantirProcedimento({ numero: 'ipl 55/2026', tipo: 'INQUERITO', nomeOperacao: '' });
  assert.deepEqual([livre.processo.numero, livre.processo.nomeOperacao, livre.criado], ['IPL 55/2026', null, true]);
  const comAviso = await mock.garantirProcedimento({ numero: '9000001-52.2026.8.14.0001', tipo: 'PROCESSO' });
  assert.deepEqual([comAviso.criado, comAviso.avisos], [true, ['CNJ_DIGITO_VERIFICADOR']]);
  await assert.rejects(mock.garantirProcedimento({ numero: 'BO-ABC', tipo: 'INQUERITO' }), /Número do procedimento inválido/);
  await assert.rejects(mock.garantirProcedimento({ numero: 'IPL 56/2026' }), /tipo do procedimento/);
  await assert.rejects(mock.garantirProcedimento({ numero: 'IPL 56/2026', tipo: 'INQUERITO', nomeOperacao: 'x'.repeat(121) }), /até 120/);
});

test('mock: número existente com outro tipo é PROCEDIMENTO_TIPO_DIVERGENTE; Juiz, Defesa, Admin e Perito não criam', async () => {
  await entrar('central');
  await assert.rejects(mock.garantirProcedimento({ numero: NUMERO_DO_IPE, tipo: 'INQUERITO' }),
    (erro) => erro.codigo === 'PROCEDIMENTO_TIPO_DIVERGENTE' && /já está registrado como processo/.test(erro.message));
  for (const login of ['externo', 'defesa', 'admin', 'perito']) {
    await entrar(login);
    await assert.rejects(mock.garantirProcedimento({ numero: 'IPL 57/2026', tipo: 'INQUERITO' }), /permissão/, login);
  }
});

test('mock: o Delegado cria com vínculo de criação (termo OUTRO com o hash do JSON canônico) e passa a enxergar o procedimento', async () => {
  await entrar('delegado');
  const { processo, criado } = await mock.garantirProcedimento({ numero: 'IPL 58/2026', tipo: 'INQUERITO' });
  assert.equal(criado, true);
  assert.ok((await processosVisiveis()).some((p) => p.id === processo.id));

  const dados = { processoId: processo.id, tipo: 'Celular', descricao: 'Aparelho', lacre: 'LAC-R08-1', localColeta: 'Sala 3', dataHoraColeta: '2026-10-01T10:00:00.000Z', anexo: null };
  const vestigio = await mock.cadastrarVestigio({ ...dados, hashVestigio: await sha256DeObjeto(dadosAncoraveis(dados)) });
  assert.equal((await mock.obterVestigio(vestigio.id)).processoId, processo.id);

  await entrar('admin');
  const vinculo = (await mock.listarVinculos('u-delegado')).find((v) => v.processoId === processo.id);
  assert.deepEqual([vinculo.criadoPeloTitular, vinculo.documento.tipo, vinculo.documento.nome, vinculo.validaAte], [true, 'OUTRO', `termo-registro-procedimento-${processo.id}.json`, null]);
  const termo = jsonCanonico({
    documento: 'TERMO_DE_REGISTRO_DE_PROCEDIMENTO', versao: 1, processoId: processo.id, numero: 'IPL 58/2026', tipo: 'INQUERITO', intervenienteId: 'u-delegado', registradoEm: vinculo.concedidoEm,
  });
  assert.equal(vinculo.documento.sha256, await sha256Hex(termo));
  assert.ok((await mock.listarVinculos('u-delegado')).filter((v) => v.processoId !== processo.id).every((v) => v.criadoPeloTitular === false));
});

test('mock: sujeito a vínculo sobre número existente sem vínculo recebe PROCEDIMENTO_SEM_VINCULO sem revelar nada, mesmo com outro tipo; com vínculo reaproveita', async () => {
  await entrar('delegado');
  for (const tipo of ['PROCESSO', 'INQUERITO']) {
    await assert.rejects(mock.garantirProcedimento({ numero: NUMERO_DO_IPE, tipo }), (erro) => erro.codigo === 'PROCEDIMENTO_SEM_VINCULO'
      && erro.message === 'Este número já está registrado e você não tem vínculo com ele. Peça o vínculo ao administrador.');
  }
  await entrar('mp'); // o MP tem vínculo com o Ipê na semente
  const { processo, criado } = await mock.garantirProcedimento({ numero: NUMERO_DO_IPE, tipo: 'PROCESSO' });
  assert.deepEqual([processo.id, criado], ['proc-ipe', false]);
});

test('http: garantirProcedimento faz POST /api/processos com o nome aparado (ou sem ele) e devolve o corpo; o erro chega com o código', async () => {
  const chamadas = [];
  const respostas = [
    { ok: true, status: 201, text: async () => JSON.stringify({ processo: { id: '9', numero: 'IPL 1/2026', tipo: 'INQUERITO', nomeOperacao: 'Caso' }, criado: true, avisos: [] }) },
    { ok: false, status: 403, text: async () => JSON.stringify({ codigo: 'PROCEDIMENTO_SEM_VINCULO', mensagem: 'Este número já está registrado e você não tem vínculo com ele.' }) },
  ];
  http.configurarFetch(async (url, opcoes) => { chamadas.push({ url, ...opcoes }); return respostas.shift(); });
  const resultado = await http.garantirProcedimento({ numero: 'IPL 1/2026', tipo: 'INQUERITO', nomeOperacao: '  Caso ' });
  assert.deepEqual([resultado.criado, resultado.processo.id], [true, '9']);
  assert.deepEqual([chamadas[0].url, chamadas[0].method, JSON.parse(chamadas[0].body)], ['/api/processos', 'POST', { numero: 'IPL 1/2026', tipo: 'INQUERITO', nomeOperacao: 'Caso' }]);
  await assert.rejects(http.garantirProcedimento({ numero: 'IPL 1/2026', tipo: 'INQUERITO', nomeOperacao: '' }),
    (erro) => erro.status === 403 && erro.codigo === 'PROCEDIMENTO_SEM_VINCULO');
  assert.deepEqual(JSON.parse(chamadas[1].body), { numero: 'IPL 1/2026', tipo: 'INQUERITO' });
});
