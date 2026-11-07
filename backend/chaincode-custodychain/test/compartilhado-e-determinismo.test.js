// Autoria: Lucas Barros Mota (2026)
// Garante que a cópia empacotada do código compartilhado concorda com backend/shared e com os vetores,
// que o relógio não quebra em 2038 e que o chaincode não usa fontes de não determinismo.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const CustodyChainContract = require('../lib/custodyChainContract');
const { canonicalizar, hashCanonico, NOME_CANONICALIZACAO } = require('../lib/compartilhado/c14n.cjs');
const { CODIGOS } = require('../lib/erros');
const { contexto, gerarIdentidade, iniciarComAdmin, registrarEAtivar, assinar } = require('../suporte-teste/harness');

const RAIZ = path.join(__dirname, '..');
const BACKEND = path.join(RAIZ, '..');
const { canonicalization, vectors } = JSON.parse(fs.readFileSync(path.join(BACKEND, 'contracts', 'signed-operation-v1-vectors.json'), 'utf8'));

test('a cópia empacotada de c14n e ed25519 é idêntica à fonte em backend/shared', () => {
  for (const arquivo of ['c14n.cjs', 'ed25519.cjs']) {
    assert.equal(
      fs.readFileSync(path.join(RAIZ, 'lib', 'compartilhado', arquivo), 'utf8'),
      fs.readFileSync(path.join(BACKEND, 'shared', arquivo), 'utf8'),
      `${arquivo} divergiu: rode "npm run sync-compartilhado"`,
    );
  }
});

for (const vetor of vectors) {
  test(`vetor "${vetor.name}": canonicalização e sha256 do chaincode`, () => {
    assert.equal(canonicalization, NOME_CANONICALIZACAO);
    assert.equal(canonicalizar(vetor.unsigned), vetor.canonical);
    assert.equal(hashCanonico(vetor.unsigned), vetor.sha256);
  });

  test(`vetor "${vetor.name}": a assinatura do vetor vale no contrato e só a política de custódia o recusa (payload fora do esquema fechado)`, async () => {
    const contrato = new CustodyChainContract();
    const ctx = contexto('Org1MSP', '2026-10-06T12:00:30.000Z');
    const admin = await iniciarComAdmin(contrato, ctx);
    ctx.definirHorario('2026-10-06T12:00:30.000Z');
    const signatario = gerarIdentidade(vetor.unsigned.signerDid, vetor.unsigned.keyId);
    // Comandos de registro/ativação do harness usam a janela de 2027; avança o relógio só para eles.
    ctx.definirHorario('2027-01-15T08:00:00.000Z');
    await registrarEAtivar(contrato, ctx, admin, signatario, 'did:legal:expert');
    ctx.definirHorario('2026-10-06T12:00:30.000Z');

    const assinada = { ...vetor.unsigned, signature: assinar(signatario.privateKey, vetor.unsigned) };
    // Chegar a CC_PAYLOAD_INVALIDO prova que envelope, assinatura sobre o hash canônico e janela do vetor passaram.
    await assert.rejects(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(assinada)), /^Error: CC_PAYLOAD_INVALIDO: /);
    await assert.rejects(contrato.ObterOperacaoAssinadaV1(ctx, vetor.unsigned.operationId), /^Error: CC_OPERACAO_NAO_ENCONTRADA: /);
  });
}

test('relógio funciona além de 2038 (seconds como Long do protobuf, sem .low)', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto('Org1MSP', '2040-06-01T12:34:56.789Z');
  assert.equal(contrato._agora(ctx), '2040-06-01T12:34:56.789Z');
});

test('o código do chaincode não usa relógio local, aleatoriedade nem deleteState', () => {
  const fontes = ['custodyChainContract.js', 'erros.js'].map((nome) => fs.readFileSync(path.join(RAIZ, 'lib', nome), 'utf8')).join('\n');
  const codigo = fontes.split('\n').filter((linha) => !linha.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(codigo, /Date\.now\(|new Date\(\)|Math\.random|randomUUID|randomBytes|deleteState|putPrivateData/);
});

test('os códigos de erro do chaincode coincidem com backend/contracts/chaincode-error-codes.json', () => {
  const { codigos } = JSON.parse(fs.readFileSync(path.join(BACKEND, 'contracts', 'chaincode-error-codes.json'), 'utf8'));
  assert.deepEqual(Object.values(CODIGOS).sort(), Object.keys(codigos).sort());
  const fonte = fs.readFileSync(path.join(RAIZ, 'lib', 'custodyChainContract.js'), 'utf8');
  const usados = new Set([...fonte.matchAll(/CODIGOS\.([A-Z_]+)/g)].map((m) => `CC_${m[1]}`));
  for (const codigo of usados) assert.ok(codigo in codigos, `${codigo} não está no contrato de códigos`);
});

test('toda função pública do contrato é uma transação conhecida e nada legado v1 foi portado', () => {
  const publicas = Object.getOwnPropertyNames(CustodyChainContract.prototype)
    .filter((nome) => nome !== 'constructor' && !nome.startsWith('_'));
  for (const legado of ['GerarDid', 'AtivarDid', 'EmitirCredencialPermissao', 'EmitirCredencialCoC', 'RevogarCredencial', 'RevogarDidV2', 'MigrarAdminDidLegadoParaV2']) {
    assert.ok(!publicas.includes(legado), `${legado} não deveria existir`);
  }
  assert.ok(publicas.includes('BootstrapAdminDid') && publicas.includes('RegistrarOperacaoAssinadaV1'));
});

test('sufixo de DID é livre de dado pessoal por construção do formato (só [a-zA-Z0-9._-])', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const sufixo = crypto.randomBytes(16).toString('hex');
  const titular = gerarIdentidade(`did:legal:expert:${sufixo}`, `did:legal:expert:${sufixo}#key-1`);
  await registrarEAtivar(contrato, ctx, admin, titular, 'did:legal:expert');
  assert.equal(JSON.parse(await contrato.ResolverDid(ctx, titular.did)).status, 'ATIVO');
});
