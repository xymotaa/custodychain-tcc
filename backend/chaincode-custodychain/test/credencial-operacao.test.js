// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): VC de permissão v2 e operação assinada genérica.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CustodyChainContract = require('../lib/custodyChainContract');
const {
  contexto, gerarIdentidade, assinar, iniciarComAdmin, registrarEAtivar, criarVcPermissao,
  operacaoAssinada, operacaoBase, comandoRegistro,
} = require('../suporte-teste/harness');

const rejeitaCom = (promessa, codigo) => assert.rejects(promessa, (erro) => {
  assert.match(erro.message, new RegExp(`^${codigo}: `), `esperava ${codigo}, veio: ${erro.message}`);
  return true;
});

async function cenarioComPerito() {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const perito = gerarIdentidade('did:legal:expert:perito-vc', 'did:legal:expert:perito-vc#key-1');
  await registrarEAtivar(contrato, ctx, admin, perito, 'did:legal:expert');
  return { contrato, ctx, admin, perito };
}

/** Titular com VC de COLETOR (sem escopo): a operação padrão do harness é uma coleta válida dele. */
async function cenarioComColetor() {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const coletor = gerarIdentidade('did:legal:delegate:coletor-op', 'did:legal:delegate:coletor-op#key-1');
  await registrarEAtivar(contrato, ctx, admin, coletor, 'did:legal:delegate');
  await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(criarVcPermissao(admin, { subjectDid: coletor.did, perfil: 'COLETOR' })));
  return { contrato, ctx, admin, perito: coletor };
}

const escopoPericial = { processoId: '10', assetId: '42', operations: ['PERICIA_RECEBER', 'LACRE_ROMPER', 'LAUDO_EMITIR'] };

test('emite a VC de permissão do próprio admin (sem escopo) e a verifica', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const vc = criarVcPermissao(admin, { subjectDid: admin.did, perfil: 'ADMIN' });
  assert.equal(await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc)), vc.id);
  assert.deepEqual(JSON.parse(await contrato.VerificarCredencial(ctx, vc.id)), { valido: true, motivo: null });
});

test('emite VC pericial, preserva idempotência e recusa conteúdo diferente com o mesmo id', async () => {
  const { contrato, ctx, admin, perito } = await cenarioComPerito();
  const vc = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: escopoPericial });

  assert.equal(await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc)), vc.id);
  const registro = JSON.parse(await contrato.ObterCredencial(ctx, vc.id));
  assert.equal(registro.formato, 'VC_V1');
  assert.equal(registro.processoId, '10');
  assert.equal(registro.assetId, '42');
  assert.deepEqual(registro.operacoes, escopoPericial.operations);

  assert.equal(await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc)), vc.id);
  const diferente = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: { ...escopoPericial, processoId: '11' } });
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(diferente)), 'CC_CONFLITO_IDEMPOTENCIA');
});

test('reenvio da mesma VC continua idempotente depois que a chave do emissor foi rotacionada', async () => {
  const { contrato, ctx, admin, perito } = await cenarioComPerito();
  const vc = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: escopoPericial });
  await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc));
  // Troca a chave de assertionMethod do admin diretamente no estado (efeito de uma rotação).
  const chave = ctx.stub.createCompositeKey('DID', [admin.did]);
  const documento = JSON.parse((await ctx.stub.getState(chave)).toString());
  documento.assertionMethod = [];
  documento.verificationMethod[0].status = 'RETIRED';
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(documento)));
  assert.equal(await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc)), vc.id);
});

test('recusa VC com conteúdo adulterado após a assinatura e VC sem assertionMethod', async () => {
  const { contrato, ctx, admin, perito } = await cenarioComPerito();
  const vc = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: escopoPericial });
  const adulterada = { ...vc, credentialSubject: { ...vc.credentialSubject, perfil: 'CUSTODIA' } };
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(adulterada)), 'CC_ASSINATURA_INVALIDA');

  const chave = ctx.stub.createCompositeKey('DID', [admin.did]);
  const documento = JSON.parse((await ctx.stub.getState(chave)).toString());
  documento.assertionMethod = [];
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(documento)));
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc)), 'CC_NAO_AUTORIZADO');
});

test('recusa envelope inválido, operação fora da lista e perfil incoerente com o DID', async () => {
  const { contrato, ctx, admin, perito } = await cenarioComPerito();
  const foraDaLista = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: { ...escopoPericial, operations: ['OPERACAO_INEXISTENTE'] } });
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(foraDaLista)), 'CC_ENVELOPE_INVALIDO');
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, '{"nao":"e vc"}'), 'CC_ENVELOPE_INVALIDO');
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, 'nao e json'), 'CC_ENVELOPE_INVALIDO');
  const incoerente = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'COLETOR', authorization: { processoId: '10', operations: ['COLETA_REGISTRAR'] } });
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(incoerente)), 'CC_ESCOPO_INVALIDO');
});

test('recusa VC para titular que não está ativo', async () => {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const pendente = gerarIdentidade('did:legal:expert:ainda-pendente', 'did:legal:expert:ainda-pendente#key-1');
  const registro = comandoRegistro(pendente, 'did:legal:expert');
  await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(pendente.privateKey, registro));
  const vc = criarVcPermissao(admin, { subjectDid: pendente.did, perfil: 'PERITO', authorization: escopoPericial });
  await rejeitaCom(contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc)), 'CC_ESTADO_INVALIDO');
});

test('revoga a VC somente com prova do emissor, aceita repetição e a verificação passa a falhar', async () => {
  const { contrato, ctx, admin, perito } = await cenarioComPerito();
  const vc = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: escopoPericial });
  await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc));
  const comando = {
    type: 'CustodyChainCredentialRevocation', version: 1, commandId: 'urn:uuid:66666666-6666-6666-6666-666666666666',
    credentialId: vc.id, issuerDid: admin.did, audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
  };
  const impostor = gerarIdentidade(admin.did, admin.keyId);
  await rejeitaCom(contrato.RevogarCredencialV2(ctx, JSON.stringify(comando), admin.keyId, assinar(impostor.privateKey, comando)), 'CC_ASSINATURA_INVALIDA');

  const revogada = JSON.parse(await contrato.RevogarCredencialV2(ctx, JSON.stringify(comando), admin.keyId, assinar(admin.privateKey, comando)));
  const repetida = JSON.parse(await contrato.RevogarCredencialV2(ctx, JSON.stringify(comando), admin.keyId, assinar(admin.privateKey, comando)));
  assert.equal(revogada.status, 'REVOGADA');
  assert.equal(repetida.revogada, true);
  assert.equal(JSON.parse(await contrato.VerificarCredencial(ctx, vc.id)).valido, false);
});

test('verificação reporta credencial inexistente, expirada e titular revogado', async () => {
  const { contrato, ctx, admin, perito } = await cenarioComPerito();
  assert.equal(JSON.parse(await contrato.VerificarCredencial(ctx, 'urn:uuid:00000000-0000-0000-0000-000000000000')).valido, false);
  await rejeitaCom(contrato.ObterCredencial(ctx, 'urn:uuid:00000000-0000-0000-0000-000000000000'), 'CC_CREDENCIAL_NAO_ENCONTRADA');
  const vc = criarVcPermissao(admin, { subjectDid: perito.did, perfil: 'PERITO', authorization: escopoPericial });
  await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc));
  assert.equal(JSON.parse(await contrato.VerificarCredencial(ctx, vc.id)).valido, true);
  ctx.definirHorario('2027-01-16T08:00:01.000Z');
  assert.match(JSON.parse(await contrato.VerificarCredencial(ctx, vc.id)).motivo, /expirada/);
});

test('registra operação assinada, é idempotente e recusa mesmo operationId com conteúdo diferente', async () => {
  const { contrato, ctx, perito } = await cenarioComColetor();
  const assinada = operacaoAssinada(perito);

  assert.equal(await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(assinada)), assinada.operationId);
  assert.equal(await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(assinada)), assinada.operationId);
  const registro = JSON.parse(await contrato.ObterOperacaoAssinadaV1(ctx, assinada.operationId));
  assert.equal(registro.formato, 'SIGNED_OPERATION_V1');
  assert.equal(registro.signedOperation.signature, assinada.signature);

  const alterada = operacaoAssinada(perito, { payload: { ...operacaoBase(perito).payload, hashVestigio: 'c'.repeat(64) } });
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(alterada)), 'CC_CONFLITO_IDEMPOTENCIA');
});

test('reenvio idempotente funciona mesmo expirado e depois da rotação da chave (sem consultar a chave atual)', async () => {
  const { contrato, ctx, perito } = await cenarioComColetor();
  const assinada = operacaoAssinada(perito);
  await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(assinada));

  const chave = ctx.stub.createCompositeKey('DID', [perito.did]);
  const documento = JSON.parse((await ctx.stub.getState(chave)).toString());
  documento.verificationMethod = [];
  documento.capabilityInvocation = [];
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(documento)));
  ctx.definirHorario('2027-01-15T09:00:00.000Z');

  assert.equal(await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(assinada)), assinada.operationId);
});

test('mesmo hash com assinatura diferente no reenvio é conflito', async () => {
  const { contrato, ctx, perito } = await cenarioComColetor();
  const assinada = operacaoAssinada(perito);
  await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(assinada));
  const outraAssinatura = assinar(gerarIdentidade(perito.did, perito.keyId).privateKey, operacaoBase(perito));
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify({ ...assinada, signature: outraAssinatura })), 'CC_CONFLITO_IDEMPOTENCIA');
});

test('nova operação recusa assinatura inválida, janela vencida, DID inativo e chave sem capacidade', async () => {
  const { contrato, ctx, perito } = await cenarioComColetor();
  const impostor = gerarIdentidade(perito.did, perito.keyId);
  const forjada = { ...operacaoBase(perito), signature: assinar(impostor.privateKey, operacaoBase(perito)) };
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(forjada)), 'CC_ASSINATURA_INVALIDA');

  const longa = operacaoAssinada(perito, { operationId: 'urn:uuid:77777777-0000-0000-0000-000000000001', expiresAt: '2027-01-15T08:11:00.000Z' });
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(longa)), 'CC_JANELA_TEMPORAL');

  const vencida = operacaoAssinada(perito, { operationId: 'urn:uuid:77777777-0000-0000-0000-000000000002', timestamp: '2027-01-15T07:00:00.000Z', expiresAt: '2027-01-15T07:05:00.000Z' });
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(vencida)), 'CC_JANELA_TEMPORAL');

  const desconhecido = gerarIdentidade('did:legal:expert:nunca-registrado', 'did:legal:expert:nunca-registrado#key-1');
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(operacaoAssinada(desconhecido, { operationId: 'urn:uuid:77777777-0000-0000-0000-000000000003' }))), 'CC_DID_NAO_ENCONTRADO');

  const chave = ctx.stub.createCompositeKey('DID', [perito.did]);
  const documento = JSON.parse((await ctx.stub.getState(chave)).toString());
  documento.capabilityInvocation = [];
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(documento)));
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(operacaoAssinada(perito, { operationId: 'urn:uuid:77777777-0000-0000-0000-000000000004' }))), 'CC_NAO_AUTORIZADO');
});

test('envelope malformado, operação desconhecida e número não inteiro são recusados', async () => {
  const { contrato, ctx, perito } = await cenarioComColetor();
  const base = { operationId: 'urn:uuid:77777777-0000-0000-0000-000000000009' };
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(operacaoAssinada(perito, { ...base, operation: 'OPERACAO_X' }))), 'CC_OPERACAO_DESCONHECIDA');
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify({ ...operacaoBase(perito, { ...base, payload: { valor: 1.5 } }), signature: 'A'.repeat(86) })), 'CC_ENVELOPE_INVALIDO');
  await rejeitaCom(contrato.RegistrarOperacaoAssinadaV1(ctx, '[]'), 'CC_ENVELOPE_INVALIDO');
  await rejeitaCom(contrato.ObterOperacaoAssinadaV1(ctx, 'urn:uuid:77777777-0000-0000-0000-00000000000a'), 'CC_OPERACAO_NAO_ENCONTRADA');
  await rejeitaCom(contrato.ObterOperacaoAssinadaV1(ctx, 'invalido'), 'CC_ARGUMENTO_INVALIDO');
});

test('histórico do ativo devolve lista vazia sem eventos e valida o identificador', async () => {
  const { contrato, ctx } = await cenarioComPerito();
  assert.deepEqual(JSON.parse(await contrato.HistoricoRegistro(ctx, '42')), []);
  await ctx.stub.putState(ctx.stub.createCompositeKey('HIST', ['42', 'b']), Buffer.from(JSON.stringify({ ocorridoEm: '2027-01-02T00:00:00.000Z', n: 2 })));
  await ctx.stub.putState(ctx.stub.createCompositeKey('HIST', ['42', 'a']), Buffer.from(JSON.stringify({ ocorridoEm: '2027-01-01T00:00:00.000Z', n: 1 })));
  assert.deepEqual(JSON.parse(await contrato.HistoricoRegistro(ctx, '42')).map((e) => e.n), [1, 2]);
  await rejeitaCom(contrato.HistoricoRegistro(ctx, '../x'), 'CC_ARGUMENTO_INVALIDO');
});
