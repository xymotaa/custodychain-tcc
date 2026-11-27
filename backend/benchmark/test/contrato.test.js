// Autoria: Lucas Barros Mota (2026)
// Contrato do benchmark contra o chaincode REAL em processo (stub em memória do harness do chaincode): o preparo e a carga
// usam os mesmos builders de produção, então se o contrato do chaincode mudar este teste quebra antes da VPS.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const CustodyChainContract = require('../../chaincode-custodychain/lib/custodyChainContract');
const { contexto } = require('../../chaincode-custodychain/suporte-teste/harness');
const { gerarIdentidadesDoBenchmark, assinarOperacao, emitirCredencialDePermissao } = require('../lib/identidades');
const { prepararLedger } = require('../lib/preparo');

function ledgerEmMemoria() {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  ctx.definirHorario(new Date().toISOString()); // a janela das operações usa o relógio real
  const transporte = {
    submeter: async (funcao, ...argumentos) => contrato[funcao](ctx, ...argumentos),
    avaliar: async (funcao, ...argumentos) => contrato[funcao](ctx, ...argumentos),
  };
  return { contrato, ctx, transporte };
}

const novoAsset = () => crypto.randomUUID();
const coletaDe = (identidades, assetRef = novoAsset()) => assinarOperacao(identidades.coletor, 'COLETA_REGISTRAR', {
  assetRef, hashVestigio: crypto.randomBytes(32).toString('hex'), credencialId: identidades.coletor.credencialId,
});
const remessaDe = (identidades, assetRef) => assinarOperacao(identidades.coletor, 'REMESSA_CRIAR', {
  assetRef, destinoDid: identidades.central.did, destinoCredencialId: identidades.central.credencialId, credencialId: identidades.coletor.credencialId,
});

test('o preparo faz bootstrap, registro, ativação e VC, e o ativo de leitura fica legível', async () => {
  const { transporte } = ledgerEmMemoria();
  const identidades = gerarIdentidadesDoBenchmark();

  const { ativoDeLeitura } = await prepararLedger({ transporte, identidades });

  const ativo = JSON.parse(await transporte.avaliar('LerAtivo', ativoDeLeitura));
  assert.equal(ativo.assetRef, ativoDeLeitura);
  assert.equal(ativo.estado, 'Coletado');
  assert.match(identidades.coletor.credencialId, /^urn:uuid:/);
  assert.match(identidades.central.credencialId, /^urn:uuid:/);
});

test('o preparo é reexecutável sobre o mesmo ledger (passos já feitos são tolerados)', async () => {
  const { transporte } = ledgerEmMemoria();
  const identidades = gerarIdentidadesDoBenchmark();
  await prepararLedger({ transporte, identidades });

  await assert.doesNotReject(prepararLedger({ transporte, identidades }));
});

test('a carga de escrita (COLETA_REGISTRAR assinada na hora) é aceita pelo chaincode, com ativos distintos', async () => {
  const { contrato, ctx, transporte } = ledgerEmMemoria();
  const identidades = gerarIdentidadesDoBenchmark();
  await prepararLedger({ transporte, identidades });

  const primeiro = novoAsset();
  const segundo = novoAsset();
  await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(coletaDe(identidades, primeiro)));
  await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(coletaDe(identidades, segundo)));

  assert.ok(JSON.parse(await contrato.LerAtivo(ctx, primeiro)));
  assert.ok(JSON.parse(await contrato.LerAtivo(ctx, segundo)));
});

test('a contenção: o primeiro REMESSA_CRIAR no ativo vale e o segundo é recusado como erro de domínio', async () => {
  const { contrato, ctx, transporte } = ledgerEmMemoria();
  const identidades = gerarIdentidadesDoBenchmark();
  await prepararLedger({ transporte, identidades });
  const assetRef = novoAsset();
  await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(coletaDe(identidades, assetRef)));

  await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(remessaDe(identidades, assetRef)));

  await assert.rejects(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(remessaDe(identidades, assetRef))), /CC_TRANSICAO_INVALIDA/);
});

test('cada operação montada traz operationId e nonce novos e janela atual', () => {
  const { coletor } = gerarIdentidadesDoBenchmark();
  const carga = { assetRef: novoAsset(), hashVestigio: 'a'.repeat(64), credencialId: 'urn:uuid:aaaaaaaa-0000-4000-8000-000000000001' };

  const a = assinarOperacao(coletor, 'COLETA_REGISTRAR', carga);
  const b = assinarOperacao(coletor, 'COLETA_REGISTRAR', carga);

  assert.notEqual(a.operationId, b.operationId);
  assert.notEqual(a.nonce, b.nonce);
  assert.ok(Math.abs(Date.parse(a.timestamp) - Date.now()) < 5_000);
});

test('o gerador de VC aceita o claim cargo opcional e a VC segue válida sem ele', () => {
  const { admin, coletor } = gerarIdentidadesDoBenchmark();

  const comCargo = emitirCredencialDePermissao({ admin, titular: coletor, cargo: 'DELEGADO' });
  const semCargo = emitirCredencialDePermissao({ admin, titular: coletor });

  assert.equal(comCargo.credentialSubject.cargo, 'DELEGADO');
  assert.equal('cargo' in semCargo.credentialSubject, false);
  assert.equal(comCargo.proof.verificationMethod, admin.keyId);
});
