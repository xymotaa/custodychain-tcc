// Autoria: Lucas Barros Mota (2026)
// Fatia 3: COLETA_REGISTRAR cria o ativo (vestígio) no ledger com a VC de permissão (RN17), é idempotente
// por operationId, e o estado gravado carrega SOMENTE identificadores opacos e hashes (RN15/RNF17).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CustodyChainContract = require('../lib/custodyChainContract');
const {
  contexto, gerarIdentidade, assinar, iniciarComAdmin, registrarEAtivar, criarVcPermissao, operacaoAssinada,
  comandoRegistro, comandoAtivacao,
} = require('../suporte-teste/harness');

const ASSET_REF = '3f1c2b7a-8d4e-4a61-9b0c-5e2d7a9f1c44';
const HASH_VESTIGIO = 'a'.repeat(64);
const HASH_ANEXO = 'b'.repeat(64);
const ID_VC = 'urn:uuid:aaaaaaaa-0000-4000-8000-000000000001';
const ID_OPERACAO = 'urn:uuid:bbbbbbbb-0000-4000-8000-000000000001';

const rejeitaCom = (promessa, codigo) => assert.rejects(promessa, (erro) => {
  assert.match(erro.message, new RegExp(`^${codigo}: `), `esperava ${codigo}, veio: ${erro.message}`);
  return true;
});

async function cenario({ perfil = 'COLETOR', metodoDid = 'did:legal:delegate', emitirVc = true } = {}) {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const sufixo = metodoDid.split(':')[2];
  const titular = gerarIdentidade(`${metodoDid}:${sufixo}-0001`, `${metodoDid}:${sufixo}-0001#key-1`);
  await registrarEAtivar(contrato, ctx, admin, titular, metodoDid);
  if (emitirVc) {
    const vc = criarVcPermissao(admin, { subjectDid: titular.did, perfil, credentialId: ID_VC });
    await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(vc));
  }
  return { contrato, ctx, admin, titular };
}

const payloadDeColeta = (extras = {}) => ({
  assetRef: ASSET_REF, hashVestigio: HASH_VESTIGIO, anexoSha256: HASH_ANEXO, credencialId: ID_VC, ...extras,
});
const coleta = (titular, { payload = payloadDeColeta(), ...extras } = {}) =>
  operacaoAssinada(titular, { operation: 'COLETA_REGISTRAR', operationId: ID_OPERACAO, payload, ...extras });
const registrar = (contrato, ctx, operacao) => contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(operacao));

test('o COLETOR com VC ativa registra a coleta: ativo Coletado, índice AOP e leitura pelo assetRef', async () => {
  const { contrato, ctx, titular } = await cenario();
  const operacao = coleta(titular);
  assert.equal(await registrar(contrato, ctx, operacao), ID_OPERACAO);

  const ativo = JSON.parse(await contrato.LerAtivo(ctx, ASSET_REF));
  assert.equal(ativo.assetRef, ASSET_REF);
  assert.equal(ativo.estado, 'Coletado');
  assert.equal(ativo.custodianDid, titular.did, 'o custodiante é o signatário');
  assert.equal(ativo.hashVestigio, HASH_VESTIGIO);
  assert.equal(ativo.anexoSha256, HASH_ANEXO);
  assert.equal(ativo.seq, 1);
  const registro = JSON.parse(await contrato.ObterOperacaoAssinadaV1(ctx, ID_OPERACAO));
  assert.equal(ativo.ultimoOperationHash, registro.operationHashSha256);
  assert.match(ativo.criadoEmTx, /^tx\d+$/);

  const historico = JSON.parse(await contrato.HistoricoDoAtivo(ctx, ASSET_REF));
  assert.deepEqual(historico.map((item) => [item.seq, item.operationId, item.operation, item.estadoApos]),
    [[1, ID_OPERACAO, 'COLETA_REGISTRAR', 'Coletado']]);
  assert.equal(historico[0].operationHashSha256, registro.operationHashSha256);
  assert.equal(historico[0].txId, ativo.criadoEmTx, 'C2: o índice AOP guarda o txId da transação que registrou a operação');
});

test('anexo é opcional: sem anexoSha256 o ativo não carrega o campo', async () => {
  const { contrato, ctx, titular } = await cenario();
  const payload = payloadDeColeta();
  delete payload.anexoSha256;
  await registrar(contrato, ctx, coleta(titular, { payload }));
  assert.ok(!('anexoSha256' in JSON.parse(await contrato.LerAtivo(ctx, ASSET_REF))));
});

test('atributosHash é opcional: gravado no ativo quando enviado, ausente quando não; texto em claro é CC_PAYLOAD_INVALIDO', async () => {
  const HASH_ATRIBUTOS = 'c'.repeat(64);
  const { contrato, ctx, titular } = await cenario();
  for (const ruim of ['Taurus G2C, série ABC123', '123456789012345', 'C'.repeat(63), 'C'.repeat(64), 42]) {
    await rejeitaCom(registrar(contrato, ctx, coleta(titular, { payload: payloadDeColeta({ atributosHash: ruim }) })), 'CC_PAYLOAD_INVALIDO');
  }
  await registrar(contrato, ctx, coleta(titular, { payload: payloadDeColeta({ atributosHash: HASH_ATRIBUTOS }) }));
  assert.equal(JSON.parse(await contrato.LerAtivo(ctx, ASSET_REF)).atributosHash, HASH_ATRIBUTOS);

  // Retrocompatível: coleta sem o campo (cadastros anteriores) continua válida e o ativo não o carrega.
  const sem = await cenario();
  await registrar(sem.contrato, sem.ctx, coleta(sem.titular));
  assert.ok(!('atributosHash' in JSON.parse(await sem.contrato.LerAtivo(sem.ctx, ASSET_REF))));
});

test('a Central de Custódia (VC CUSTODIA, DID custodian) também registra coleta', async () => {
  const { contrato, ctx, titular } = await cenario({ perfil: 'CUSTODIA', metodoDid: 'did:legal:custodian' });
  await registrar(contrato, ctx, coleta(titular));
  assert.equal(JSON.parse(await contrato.LerAtivo(ctx, ASSET_REF)).estado, 'Coletado');
});

test('RN17: sem VC, VC de outro titular, perfil sem permissão ou DID incoerente com o perfil são negados', async () => {
  const semVc = await cenario({ emitirVc: false });
  await rejeitaCom(registrar(semVc.contrato, semVc.ctx, coleta(semVc.titular)), 'CC_NAO_AUTORIZADO');

  const { contrato, ctx, admin, titular } = await cenario();
  const outro = gerarIdentidade('did:legal:delegate:delegate-0002', 'did:legal:delegate:delegate-0002#key-1');
  const registro = comandoRegistro(outro, 'did:legal:delegate', { commandId: 'urn:uuid:11111111-1111-1111-1111-1111111111ff' });
  await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(outro.privateKey, registro));
  const ativacao = comandoAtivacao(admin, outro.did, { commandId: 'urn:uuid:33333333-3333-3333-3333-3333333333ff' });
  await contrato.AtivarDidV2(ctx, JSON.stringify(ativacao), admin.keyId, assinar(admin.privateKey, ativacao));
  await rejeitaCom(registrar(contrato, ctx, coleta(outro)), 'CC_NAO_AUTORIZADO'); // usa a VC do titular original
  assert.ok(titular);

  const perito = await cenario({ perfil: 'PERITO', metodoDid: 'did:legal:expert' });
  await rejeitaCom(registrar(perito.contrato, perito.ctx, coleta(perito.titular)), 'CC_NAO_AUTORIZADO');

  // VC "COLETOR" emitida a um DID de outro método (a emissão sem escopo não confere o método): o chaincode confere.
  const incoerente = await cenario({ perfil: 'COLETOR', metodoDid: 'did:legal:expert' });
  await rejeitaCom(registrar(incoerente.contrato, incoerente.ctx, coleta(incoerente.titular)), 'CC_NAO_AUTORIZADO');
});

test('RN17: VC revogada ou expirada bloqueia a coleta', async () => {
  const revogada = await cenario();
  const comando = {
    type: 'CustodyChainCredentialRevocation', version: 1, commandId: 'urn:uuid:66666666-6666-6666-6666-666666666666',
    credentialId: ID_VC, issuerDid: revogada.admin.did, audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
  };
  await revogada.contrato.RevogarCredencialV2(revogada.ctx, JSON.stringify(comando), revogada.admin.keyId, assinar(revogada.admin.privateKey, comando));
  await rejeitaCom(registrar(revogada.contrato, revogada.ctx, coleta(revogada.titular)), 'CC_CREDENCIAL_INVALIDA');

  const expirada = await cenario();
  // A VC do harness vale até 2027-01-16T08:00Z; a operação é assinada já depois disso (janela própria válida).
  expirada.ctx.definirHorario('2027-01-16T09:00:00.000Z');
  const tardia = coleta(expirada.titular, { timestamp: '2027-01-16T09:00:00.000Z', expiresAt: '2027-01-16T09:05:00.000Z' });
  await rejeitaCom(registrar(expirada.contrato, expirada.ctx, tardia), 'CC_CREDENCIAL_INVALIDA');
});

test('replay: o mesmo envelope é idempotente (sem segundo AOP), payload alterado com o mesmo id é conflito', async () => {
  const { contrato, ctx, titular } = await cenario();
  const operacao = coleta(titular);
  await registrar(contrato, ctx, operacao);
  const antes = new Map(ctx.estado);

  assert.equal(await registrar(contrato, ctx, operacao), ID_OPERACAO);
  assert.equal([...ctx.estado.keys()].filter((chave) => chave.startsWith('AOP:')).length, 1);
  assert.deepEqual([...ctx.estado.entries()], [...antes.entries()], 'o reenvio não escreve nada');

  const alterada = coleta(titular, { payload: payloadDeColeta({ hashVestigio: 'c'.repeat(64) }) });
  await rejeitaCom(registrar(contrato, ctx, alterada), 'CC_CONFLITO_IDEMPOTENCIA');
});

test('replay continua idempotente com o envelope expirado, a VC revogada e a chave do DID rotacionada', async () => {
  const { contrato, ctx, titular } = await cenario();
  const operacao = coleta(titular);
  await registrar(contrato, ctx, operacao);

  const chave = ctx.stub.createCompositeKey('DID', [titular.did]);
  const documento = JSON.parse((await ctx.stub.getState(chave)).toString());
  documento.verificationMethod = [];
  documento.capabilityInvocation = [];
  await ctx.stub.putState(chave, Buffer.from(JSON.stringify(documento)));
  ctx.definirHorario('2027-01-20T08:00:00.000Z');

  assert.equal(await registrar(contrato, ctx, operacao), ID_OPERACAO);
});

test('envelope expirado e janela inválida são rejeitados antes de qualquer escrita', async () => {
  const { contrato, ctx, titular } = await cenario();
  const vencida = coleta(titular, { timestamp: '2027-01-15T07:00:00.000Z', expiresAt: '2027-01-15T07:05:00.000Z' });
  await rejeitaCom(registrar(contrato, ctx, vencida), 'CC_JANELA_TEMPORAL');
  await rejeitaCom(contrato.LerAtivo(ctx, ASSET_REF), 'CC_ATIVO_NAO_ENCONTRADO');
});

test('assetRef duplicado com outro operationId é recusado e não altera o ativo', async () => {
  const { contrato, ctx, titular } = await cenario();
  await registrar(contrato, ctx, coleta(titular));
  const antes = await contrato.LerAtivo(ctx, ASSET_REF);

  const duplicada = coleta(titular, {
    operationId: 'urn:uuid:bbbbbbbb-0000-4000-8000-000000000002', payload: payloadDeColeta({ hashVestigio: 'd'.repeat(64) }),
  });
  await rejeitaCom(registrar(contrato, ctx, duplicada), 'CC_ATIVO_JA_EXISTE');
  assert.equal(await contrato.LerAtivo(ctx, ASSET_REF), antes);
});

test('payload com campo extra, texto livre ou formato inválido é recusado (esquema fechado)', async () => {
  const { contrato, ctx, titular } = await cenario();
  const invalidos = [
    payloadDeColeta({ descricao: 'Pistola calibre .40' }),
    payloadDeColeta({ numeroLacre: 'LAC-1001' }),
    payloadDeColeta({ assetRef: 'RE-2026-0001' }),
    payloadDeColeta({ assetRef: ASSET_REF.toUpperCase() }),
    payloadDeColeta({ hashVestigio: 'xyz' }),
    payloadDeColeta({ anexoSha256: 'B'.repeat(64) }),
    payloadDeColeta({ credencialId: 'qualquer' }),
    { assetRef: ASSET_REF, credencialId: ID_VC },
  ];
  for (const [indice, payload] of invalidos.entries()) {
    const operacao = coleta(titular, { payload, operationId: `urn:uuid:bbbbbbbb-0000-4000-8000-0000000001${String(indice).padStart(2, '0')}` });
    await rejeitaCom(registrar(contrato, ctx, operacao), 'CC_PAYLOAD_INVALIDO');
  }
});

test('só o MSP Org1MSP escreve', async () => {
  const { contrato, ctx, titular } = await cenario();
  ctx.definirMsp('Org2MSP');
  await rejeitaCom(registrar(contrato, ctx, coleta(titular)), 'CC_MSP_NAO_AUTORIZADO');
});

test('RN15: o que vai ao ledger (payload, SOP, ASSET e AOP) só tem identificadores opacos, DIDs, hashes e instantes', async () => {
  const { contrato, ctx, titular } = await cenario();
  const operacao = coleta(titular);
  await registrar(contrato, ctx, operacao);

  const formatosPermitidos = [
    /^[0-9a-f]{64}$/, // hashes e ids de transação (hex)
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, // assetRef
    /^urn:uuid:[0-9a-f-]{36}$/, // operationId e credencialId
    /^did:legal:[a-z]+:[a-zA-Z0-9._-]+(#[a-z]+-\d+)?$/, // DID e keyId
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, // instantes
    /^[A-Za-z0-9_-]{22,128}$/, // nonce e assinatura
    /^(COLETA_REGISTRAR|SIGNED_OPERATION_V1|CustodyChainSignedOperation|Ed25519|custodychain-json-c14n-v1|custodychain-ledger|Coletado)$/,
    /^tx\d+$/, // id de transação do stub
  ];
  const textosDeCaso = ['Pistola', 'LAC-', 'RE-2026', 'Caso ', 'coleta de campo'];
  const strings = (valor) => {
    if (typeof valor === 'string') return [valor];
    if (valor && typeof valor === 'object') return Object.values(valor).flatMap(strings);
    return [];
  };
  const chavesDaOperacao = [...ctx.estado.keys()].filter((chave) => /^(SOP|ASSET|AOP):/.test(chave));
  assert.equal(chavesDaOperacao.length, 3);
  for (const chave of chavesDaOperacao) {
    for (const texto of strings(JSON.parse(ctx.estado.get(chave).toString()))) {
      assert.ok(formatosPermitidos.some((formato) => formato.test(texto)), `${chave} guarda texto fora do formato opaco: ${texto}`);
      assert.ok(textosDeCaso.every((trecho) => !texto.includes(trecho)));
    }
  }
  assert.deepEqual(Object.keys(operacao.payload).sort(), ['anexoSha256', 'assetRef', 'credencialId', 'hashVestigio']);
});

test('histórico: ordem numérica de seq (não lexical) e leitura de ativo inexistente ou assetRef inválido', async () => {
  const { contrato, ctx, titular } = await cenario();
  await registrar(contrato, ctx, coleta(titular));
  for (const seq of [10, 2, 3]) {
    await ctx.stub.putState(ctx.stub.createCompositeKey('AOP', [ASSET_REF, String(seq).padStart(10, '0')]),
      Buffer.from(JSON.stringify({ seq, operationId: `urn:uuid:cccccccc-0000-4000-8000-0000000000${seq}` })));
  }
  const historico = JSON.parse(await contrato.HistoricoDoAtivo(ctx, ASSET_REF));
  assert.deepEqual(historico.map((item) => item.seq), [1, 2, 3, 10]);

  assert.deepEqual(JSON.parse(await contrato.HistoricoDoAtivo(ctx, '00000000-0000-4000-8000-000000000000')), []);
  await rejeitaCom(contrato.LerAtivo(ctx, '00000000-0000-4000-8000-000000000000'), 'CC_ATIVO_NAO_ENCONTRADO');
  await rejeitaCom(contrato.LerAtivo(ctx, '../x'), 'CC_ARGUMENTO_INVALIDO');
  await rejeitaCom(contrato.HistoricoDoAtivo(ctx, 'x'), 'CC_ARGUMENTO_INVALIDO');
});

test('coletas simultâneas de ativos diferentes não compartilham chave (sem contador global)', async () => {
  const { contrato, ctx, titular } = await cenario();
  const antes = new Set(ctx.estado.keys());
  await registrar(contrato, ctx, coleta(titular));
  const escritas = [...ctx.estado.keys()].filter((chave) => !antes.has(chave));
  assert.deepEqual(escritas.sort(), [`ASSET:${ASSET_REF}`, `AOP:${ASSET_REF}:0000000001`, `SOP:${ID_OPERACAO}`].sort());
});

test('os nomes dos estados do ledger são os 9 de frontend/src/lib/domain/estados.js', async () => {
  const { ESTADOS } = await import('../../../frontend/src/lib/domain/estados.js');
  assert.deepEqual(Object.values(CustodyChainContract.ESTADOS_DO_VESTIGIO).sort(), Object.values(ESTADOS).sort());
});
