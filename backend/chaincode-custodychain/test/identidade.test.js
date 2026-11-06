// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026), adaptado aos códigos CC_* e à ausência de legado v1.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CustodyChainContract = require('../lib/custodyChainContract');
const {
  contexto, gerarIdentidade, assinar, lerDocumento, iniciarComAdmin, comandoRegistro, comandoAtivacao,
  registrarEAtivar, DID_ADMIN, KEY_ID_ADMIN,
} = require('../suporte-teste/harness');

const rejeitaCom = (promessa, codigo) => assert.rejects(promessa, (erro) => {
  assert.match(erro.message, new RegExp(`^${codigo}: `), `esperava ${codigo}, veio: ${erro.message}`);
  return true;
});

test('bootstrap cria um único DID administrador v2 ativo e inicializa a governança', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = gerarIdentidade(DID_ADMIN, KEY_ID_ADMIN);

  const documento = JSON.parse(await contrato.BootstrapAdminDid(ctx, admin.did, admin.keyId, admin.publicKeyMultibase));

  assert.equal(documento.version, 2);
  assert.equal(documento.status, 'ATIVO');
  assert.deepEqual(documento.capabilityInvocation, [admin.keyId]);
  assert.equal(documento.verificationMethod[0].publicKeyMultibase, admin.publicKeyMultibase);
  const governanca = JSON.parse(await contrato.ConsultarGovernancaIdentidadesV1(ctx));
  assert.deepEqual(governanca.activeAdminDids, [admin.did]);
  assert.equal(governanca.revision, 1);

  const outro = gerarIdentidade('did:legal:admin:outro-admin', 'did:legal:admin:outro-admin#auth-1');
  await rejeitaCom(contrato.BootstrapAdminDid(ctx, outro.did, outro.keyId, outro.publicKeyMultibase), 'CC_BOOTSTRAP_CONCLUIDO');
});

test('bootstrap recusa MSP diferente de Org1MSP e argumentos malformados', async () => {
  const contrato = new CustodyChainContract();
  const admin = gerarIdentidade(DID_ADMIN, KEY_ID_ADMIN);
  await rejeitaCom(contrato.BootstrapAdminDid(contexto('Org2MSP'), admin.did, admin.keyId, admin.publicKeyMultibase), 'CC_MSP_NAO_AUTORIZADO');
  const ctx = contexto();
  await rejeitaCom(contrato.BootstrapAdminDid(ctx, 'did:legal:expert:nao-admin', admin.keyId, admin.publicKeyMultibase), 'CC_ARGUMENTO_INVALIDO');
  await rejeitaCom(contrato.BootstrapAdminDid(ctx, admin.did, `${admin.did}#key-1`, admin.publicKeyMultibase), 'CC_ARGUMENTO_INVALIDO');
  await rejeitaCom(contrato.BootstrapAdminDid(ctx, admin.did, admin.keyId, 'z6Mk'), 'CC_ARGUMENTO_INVALIDO');
});

test('registra DID titular pendente com prova de posse e o ativa com o administrador', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const titular = gerarIdentidade('did:legal:expert:teste-titular', 'did:legal:expert:teste-titular#key-1');
  const registro = comandoRegistro(titular, 'did:legal:expert');

  const pendente = JSON.parse(await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(titular.privateKey, registro)));
  assert.equal(pendente.status, 'PENDENTE');
  assert.equal(pendente.ativo, false);

  const ativacao = comandoAtivacao(admin, titular.did);
  const ativo = JSON.parse(await contrato.AtivarDidV2(ctx, JSON.stringify(ativacao), admin.keyId, assinar(admin.privateKey, ativacao)));
  assert.equal(ativo.status, 'ATIVO');
  assert.equal(ativo.didEmissor, admin.did);
  assert.equal(ativo.organizationMspId, 'Org1MSP');
  assert.equal(ativo.documentVersion, 2);
});

test('registro sem prova de posse da chave declarada é recusado', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  await iniciarComAdmin(contrato, ctx);
  const titular = gerarIdentidade('did:legal:expert:sem-posse', 'did:legal:expert:sem-posse#key-1');
  const impostor = gerarIdentidade('did:legal:expert:sem-posse', 'did:legal:expert:sem-posse#key-1');
  const registro = comandoRegistro(titular, 'did:legal:expert');
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(impostor.privateKey, registro)), 'CC_ASSINATURA_INVALIDA');
});

test('registro é idempotente por commandId e conflita se o conteúdo muda', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  await iniciarComAdmin(contrato, ctx);
  const titular = gerarIdentidade('did:legal:judge:idempotente', 'did:legal:judge:idempotente#key-1');
  const registro = comandoRegistro(titular, 'did:legal:judge');
  const assinatura = assinar(titular.privateKey, registro);
  await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinatura);
  const repetido = JSON.parse(await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinatura));
  assert.equal(repetido.status, 'PENDENTE');

  const alterado = { ...registro, enrollmentId: 'urn:uuid:99999999-9999-9999-9999-999999999999' };
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(alterado), assinar(titular.privateKey, alterado)), 'CC_CONFLITO_IDEMPOTENCIA');

  const duplicado = { ...registro, commandId: 'urn:uuid:88888888-8888-8888-8888-888888888888' };
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(duplicado), assinar(titular.privateKey, duplicado)), 'CC_DID_JA_EXISTE');
});

test('aceita os métodos did:legal previstos (inclusive prosecutor e lawyer) e recusa método desconhecido', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  await iniciarComAdmin(contrato, ctx);
  for (const [indice, metodo] of ['custodian', 'delegate', 'expert', 'judge', 'prosecutor', 'lawyer'].entries()) {
    const titular = gerarIdentidade(`did:legal:${metodo}:aleatorio-${metodo}`, `did:legal:${metodo}:aleatorio-${metodo}#key-1`);
    const registro = comandoRegistro(titular, `did:legal:${metodo}`, { commandId: `urn:uuid:00000000-0000-0000-0000-00000000000${indice}` });
    const doc = JSON.parse(await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(titular.privateKey, registro)));
    assert.equal(doc.metodoDid, `did:legal:${metodo}`);
  }
  const estranho = gerarIdentidade('did:legal:hacker:aleatorio-x', 'did:legal:hacker:aleatorio-x#key-1');
  const registro = comandoRegistro(estranho, 'did:legal:hacker');
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(estranho.privateKey, registro)), 'CC_COMANDO_INVALIDO');
});

test('comando expirado ou com relógio adiantado além da tolerância é recusado', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  await iniciarComAdmin(contrato, ctx);
  const titular = gerarIdentidade('did:legal:expert:janela', 'did:legal:expert:janela#key-1');
  const expirado = comandoRegistro(titular, 'did:legal:expert', { issuedAt: '2027-01-15T07:00:00.000Z', expiresAt: '2027-01-15T07:05:00.000Z' });
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(expirado), assinar(titular.privateKey, expirado)), 'CC_JANELA_TEMPORAL');
  const futuro = comandoRegistro(titular, 'did:legal:expert', { issuedAt: '2027-01-15T08:03:00.000Z', expiresAt: '2027-01-15T08:08:00.000Z' });
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(futuro), assinar(titular.privateKey, futuro)), 'CC_JANELA_TEMPORAL');
});

test('ativação exige administrador ativo com capabilityInvocation', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const chave = ctx.stub.createCompositeKey('DID', [admin.did]);
  const documento = await lerDocumento(ctx, admin.did);
  documento.capabilityInvocation = [];
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(documento)));
  const ativacao = comandoAtivacao(admin, 'did:legal:expert:inexistente');
  await rejeitaCom(contrato.AtivarDidV2(ctx, JSON.stringify(ativacao), admin.keyId, assinar(admin.privateKey, ativacao)), 'CC_NAO_AUTORIZADO');
});

test('ativar DID inexistente devolve CC_DID_NAO_ENCONTRADO e DID já ativo devolve CC_ESTADO_INVALIDO', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const inexistente = comandoAtivacao(admin, 'did:legal:expert:inexistente');
  await rejeitaCom(contrato.AtivarDidV2(ctx, JSON.stringify(inexistente), admin.keyId, assinar(admin.privateKey, inexistente)), 'CC_DID_NAO_ENCONTRADO');

  const titular = gerarIdentidade('did:legal:expert:ja-ativo', 'did:legal:expert:ja-ativo#key-1');
  await registrarEAtivar(contrato, ctx, admin, titular, 'did:legal:expert');
  const novamente = comandoAtivacao(admin, titular.did, { commandId: 'urn:uuid:44444444-4444-4444-4444-444444444444' });
  await rejeitaCom(contrato.AtivarDidV2(ctx, JSON.stringify(novamente), admin.keyId, assinar(admin.privateKey, novamente)), 'CC_ESTADO_INVALIDO');
});

test('ResolverDid devolve o documento e CC_DID_NAO_ENCONTRADO quando não existe', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  assert.equal(JSON.parse(await contrato.ResolverDid(ctx, admin.did)).status, 'ATIVO');
  await rejeitaCom(contrato.ResolverDid(ctx, 'did:legal:expert:nao-existe'), 'CC_DID_NAO_ENCONTRADO');
  await rejeitaCom(contrato.ResolverDid(ctx, 'qualquer-coisa'), 'CC_ARGUMENTO_INVALIDO');
});

function comandoRotacao(atual, nova, extras = {}) {
  return {
    type: 'CustodyChainDidKeyRotation', version: 1,
    commandId: 'urn:uuid:12121212-1212-1212-1212-121212121212',
    subjectDid: atual.did, expectedDocumentVersion: 2, currentKeyId: atual.keyId,
    newVerificationMethod: { id: nova.keyId, type: 'Multikey', controller: atual.did, publicKeyMultibase: nova.publicKeyMultibase },
    algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1', audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z', nonce: '0123456789abcdefghijkl',
    ...extras,
  };
}

test('rotaciona a chave com prova da chave atual e da nova; reenvio posterior é idempotente', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const atual = gerarIdentidade('did:legal:expert:rotacao', 'did:legal:expert:rotacao#key-1');
  const nova = gerarIdentidade('did:legal:expert:rotacao', 'did:legal:expert:rotacao#key-2');
  await registrarEAtivar(contrato, ctx, admin, atual, 'did:legal:expert');
  const comando = comandoRotacao(atual, nova);

  const rotacionado = JSON.parse(await contrato.RotacionarChaveDidV2(ctx, JSON.stringify(comando), assinar(atual.privateKey, comando), assinar(nova.privateKey, comando)));
  assert.equal(rotacionado.documentVersion, 3);
  assert.equal(rotacionado.keySequence, 2);
  assert.deepEqual(rotacionado.capabilityInvocation, [nova.keyId]);
  assert.equal(rotacionado.verificationMethod[0].status, 'RETIRED');
  assert.equal(rotacionado.verificationMethod[1].status, 'ACTIVE');

  ctx.definirHorario('2027-01-15T09:00:00.000Z');
  const repetido = JSON.parse(await contrato.RotacionarChaveDidV2(ctx, JSON.stringify(comando), assinar(atual.privateKey, comando), assinar(nova.privateKey, comando)));
  assert.equal(repetido.documentVersion, 3);
});

test('rotação sem prova de posse da nova chave é recusada', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const atual = gerarIdentidade('did:legal:custodian:sem-posse', 'did:legal:custodian:sem-posse#key-1');
  const nova = gerarIdentidade('did:legal:custodian:sem-posse', 'did:legal:custodian:sem-posse#key-2');
  const atacante = gerarIdentidade('did:legal:custodian:sem-posse', 'did:legal:custodian:sem-posse#key-3');
  await registrarEAtivar(contrato, ctx, admin, atual, 'did:legal:custodian');
  const comando = comandoRotacao(atual, nova);
  await rejeitaCom(contrato.RotacionarChaveDidV2(ctx, JSON.stringify(comando), assinar(atual.privateKey, comando), assinar(atacante.privateKey, comando)), 'CC_ASSINATURA_INVALIDA');
});

test('rotação com versão de documento desatualizada devolve CC_VERSAO_CONFLITANTE', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const atual = gerarIdentidade('did:legal:expert:versao', 'did:legal:expert:versao#key-1');
  const nova = gerarIdentidade('did:legal:expert:versao', 'did:legal:expert:versao#key-2');
  await registrarEAtivar(contrato, ctx, admin, atual, 'did:legal:expert');
  const comando = comandoRotacao(atual, nova, { expectedDocumentVersion: 1 });
  await rejeitaCom(contrato.RotacionarChaveDidV2(ctx, JSON.stringify(comando), assinar(atual.privateKey, comando), assinar(nova.privateKey, comando)), 'CC_VERSAO_CONFLITANTE');
});

test('recuperação administrativa substitui a chave comprometida com dupla prova', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const perdida = gerarIdentidade('did:legal:delegate:recuperacao', 'did:legal:delegate:recuperacao#key-1');
  const candidata = gerarIdentidade('did:legal:delegate:recuperacao', 'did:legal:delegate:recuperacao#key-2');
  await registrarEAtivar(contrato, ctx, admin, perdida, 'did:legal:delegate');
  const pedido = {
    type: 'CustodyChainDidKeyRecoveryRequest', version: 1, requestId: 'urn:uuid:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    subjectDid: perdida.did, expectedDocumentVersion: 2, algorithm: 'Ed25519',
    canonicalization: 'custodychain-json-c14n-v1', audience: 'custodychain-ledger', nonce: 'abcdefghijklmnopqrstuv',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z', commandId: 'urn:uuid:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    newVerificationMethod: { id: candidata.keyId, type: 'Multikey', controller: perdida.did, publicKeyMultibase: candidata.publicKeyMultibase },
  };
  const comando = {
    type: 'CustodyChainDidKeyRecovery', version: 1, commandId: 'urn:uuid:cccccccc-cccc-cccc-cccc-cccccccccccc',
    actorDid: admin.did, subjectDid: perdida.did, reason: 'LOST_KEY', recoveryRequest: pedido,
    audience: 'custodychain-ledger', issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
  };

  const recuperado = JSON.parse(await contrato.RecuperarChaveDidV2(ctx, JSON.stringify(comando), admin.keyId,
    assinar(admin.privateKey, comando), assinar(candidata.privateKey, pedido)));
  assert.deepEqual(recuperado.capabilityInvocation, [candidata.keyId]);
  assert.equal(recuperado.verificationMethod[0].status, 'COMPROMISED');
  assert.equal(recuperado.recoveredByDid, admin.did);

  const comandoOutro = { ...comando, commandId: 'urn:uuid:dddddddd-dddd-dddd-dddd-dddddddddddd', recoveryRequest: { ...pedido, expectedDocumentVersion: 3 } };
  await rejeitaCom(contrato.RecuperarChaveDidV2(ctx, JSON.stringify(comandoOutro), admin.keyId,
    assinar(admin.privateKey, comandoOutro), assinar(perdida.privateKey, comandoOutro.recoveryRequest)), 'CC_COMANDO_INVALIDO');
});

function comandoRevogacao(admin, subjectDid, extras = {}) {
  return {
    type: 'CustodyChainDidRevocation', version: 1, commandId: 'urn:uuid:abababab-1111-1111-1111-111111111111',
    actorDid: admin.did, subjectDid, expectedDocumentVersion: 2, expectedGovernanceRevision: 1,
    reason: 'ADMINISTRATIVE_REVOCATION', algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1',
    audience: 'custodychain-ledger', issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    nonce: 'abcdefghijklmnopqrstuvwx', ...extras,
  };
}

test('revogação DID exige prova, é idempotente e não permite auto-revogação nem remover o último admin', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const titular = gerarIdentidade('did:legal:expert:revogado', 'did:legal:expert:revogado#key-1');
  await registrarEAtivar(contrato, ctx, admin, titular, 'did:legal:expert');
  const comando = comandoRevogacao(admin, titular.did);

  const revogado = JSON.parse(await contrato.RevogarDidV2Assinado(ctx, JSON.stringify(comando), admin.keyId, assinar(admin.privateKey, comando)));
  assert.equal(revogado.status, 'REVOGADO');
  assert.equal(revogado.ativo, false);
  const repetido = JSON.parse(await contrato.RevogarDidV2Assinado(ctx, JSON.stringify(comando), admin.keyId, assinar(admin.privateKey, comando)));
  assert.equal(repetido.status, 'REVOGADO');

  const auto = comandoRevogacao(admin, admin.did, { commandId: 'urn:uuid:abababab-2222-2222-2222-222222222222', expectedGovernanceRevision: 2 });
  await rejeitaCom(contrato.RevogarDidV2Assinado(ctx, JSON.stringify(auto), admin.keyId, assinar(admin.privateKey, auto)), 'CC_AUTO_REVOGACAO');
});

test('revogação com assinatura inválida, governança desatualizada ou último admin é recusada', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const segundo = gerarIdentidade('did:legal:admin:segundo-admin', 'did:legal:admin:segundo-admin#key-1');
  await registrarEAtivar(contrato, ctx, admin, segundo, 'did:legal:admin');
  const impostor = gerarIdentidade(admin.did, admin.keyId);

  const desatualizada = comandoRevogacao(admin, segundo.did, { expectedGovernanceRevision: 1 });
  await rejeitaCom(contrato.RevogarDidV2Assinado(ctx, JSON.stringify(desatualizada), admin.keyId, assinar(admin.privateKey, desatualizada)), 'CC_VERSAO_CONFLITANTE');

  const valida = comandoRevogacao(admin, segundo.did, { expectedGovernanceRevision: 2, commandId: 'urn:uuid:abababab-3333-3333-3333-333333333333' });
  await rejeitaCom(contrato.RevogarDidV2Assinado(ctx, JSON.stringify(valida), admin.keyId, assinar(impostor.privateKey, valida)), 'CC_ASSINATURA_INVALIDA');
  await contrato.RevogarDidV2Assinado(ctx, JSON.stringify(valida), admin.keyId, assinar(admin.privateKey, valida));

  // Agora só resta o admin original: o segundo revogado não pode revogá-lo (e ninguém revoga o último).
  const doSegundo = comandoRevogacao(segundo, admin.did, { expectedGovernanceRevision: 3, commandId: 'urn:uuid:abababab-4444-4444-4444-444444444444', expectedDocumentVersion: 1 });
  await rejeitaCom(contrato.RevogarDidV2Assinado(ctx, JSON.stringify(doSegundo), segundo.keyId, assinar(segundo.privateKey, doSegundo)), 'CC_NAO_AUTORIZADO');
});

test('escrita de identidade exige Org1MSP em todas as funções de escrita', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const titular = gerarIdentidade('did:legal:expert:msp', 'did:legal:expert:msp#key-1');
  const registro = comandoRegistro(titular, 'did:legal:expert');
  ctx.definirMsp('Org2MSP');
  await rejeitaCom(contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(titular.privateKey, registro)), 'CC_MSP_NAO_AUTORIZADO');
  const ativacao = comandoAtivacao(admin, titular.did);
  await rejeitaCom(contrato.AtivarDidV2(ctx, JSON.stringify(ativacao), admin.keyId, assinar(admin.privateKey, ativacao)), 'CC_MSP_NAO_AUTORIZADO');
  const rotacao = comandoRotacao(titular, titular);
  await rejeitaCom(contrato.RotacionarChaveDidV2(ctx, JSON.stringify(rotacao), 'x', 'y'), 'CC_MSP_NAO_AUTORIZADO');
});
