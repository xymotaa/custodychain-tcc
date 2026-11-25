// Autoria: Lucas Barros Mota (2026)
// Fatia 5: destinação final em DUAS ETAPAS (D3, RN11/RN16/RN17/RN20). A Central solicita anexando a decisão judicial
// (só o hash vai ao ledger); um ator distinto, com a permissão `autorizar destinação` (somente EXTERNO), aprova e o
// vestígio físico vai a Descartado (o registro digital é perpétuo). Contrato real sobre o stub em memória.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { assinar, operacaoAssinada } = require('../suporte-teste/harness');
const { criarVcPermissao } = require('../suporte-teste/harness');
const {
  ASSET_REF, rejeitaCom, cenario, coletar, remeter, receber, chegarARecebido,
} = require('../suporte-teste/cenarioDeCustodia');
const { NOMES_DAS_OPERACOES } = require('../lib/politicaDeCustodia');

const HASH_DECISAO = '9'.repeat(64);
const HASH_JUSTIFICATIVA = 'e'.repeat(64);
const CREDENCIAL_DO_ADMIN = 'urn:uuid:aaaaaaaa-0000-4000-8000-0000000000a1';

/** Cenário com o admin também apto a aprovar (VC de permissão de perfil ADMIN para o próprio DID). */
async function cenarioDeDestinacao() {
  const c = await cenario();
  await c.contrato.EmitirCredencialPermissaoV2(c.ctx, JSON.stringify(criarVcPermissao(c.admin, {
    subjectDid: c.admin.did, perfil: 'ADMIN', credentialId: CREDENCIAL_DO_ADMIN,
  })));
  c.pessoas.admin = { ...c.admin, credencialId: CREDENCIAL_DO_ADMIN };
  return c;
}

const solicitar = (c, quem = c.pessoas.central, extras = {}) =>
  c.enviar(quem, 'DESTINACAO_SOLICITAR', { tipo: 'DESCARTE', autorizacaoAnexoSha256: HASH_DECISAO, ...extras });
const aprovar = (c, quem, solicitacao, extras = {}) =>
  c.enviar(quem, 'DESTINACAO_APROVAR', { solicitacaoOperationId: solicitacao.operationId, ...extras });
const recusar = (c, quem, solicitacao) =>
  c.enviar(quem, 'DESTINACAO_RECUSAR', { solicitacaoOperationId: solicitacao.operationId, justificativaHash: HASH_JUSTIFICATIVA });

/** Coletado -> ... -> Armazenado, custodiante = Central. */
async function chegarAArmazenado(c) {
  await chegarARecebido(c);
  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
}

test('caminho feliz: a Central solicita, o Externo aprova e o vestígio físico vai a Descartado', async () => {
  const c = await cenarioDeDestinacao();
  const { central, externo } = c.pessoas;
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  let ativo = await c.ativo();
  assert.equal(ativo.estado, 'Armazenado', 'a solicitação não muda o estado');
  assert.deepEqual(ativo.destinacaoPendente, {
    solicitanteDid: central.did, operationId: solicitacao.operationId, tipo: 'DESCARTE', anexoSha256: HASH_DECISAO,
  });

  await aprovar(c, externo, solicitacao);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Descartado');
  assert.equal(ativo.custodianDid, central.did, 'o registro permanece com o último custodiante');
  assert.ok(!('destinacaoPendente' in ativo));
  assert.deepEqual(ativo.destinacao, {
    tipo: 'DESCARTE', anexoSha256: HASH_DECISAO, solicitanteDid: central.did, aprovadorDid: externo.did,
    solicitacaoOperationId: solicitacao.operationId,
  });
});

test('a restituição é um tipo à parte e o Externo a aprova', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c, c.pessoas.central, { tipo: 'RESTITUICAO' });
  await aprovar(c, c.pessoas.externo, solicitacao);
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'Descartado');
  assert.equal(ativo.destinacao.tipo, 'RESTITUICAO');
  assert.equal(ativo.destinacao.aprovadorDid, c.pessoas.externo.did);
});

test('o administrador NÃO aprova nem recusa a destinação (ele só gere perfis e audita)', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  await rejeitaCom(aprovar(c, c.pessoas.admin, solicitacao), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(recusar(c, c.pessoas.admin, solicitacao), 'CC_NAO_AUTORIZADO');
  assert.equal((await c.ativo()).estado, 'Armazenado');
  assert.ok((await c.ativo()).destinacaoPendente, 'a solicitação segue aguardando o Externo');
});

test('o histórico (AOP) lista solicitação e aprovação em ordem de seq, sem lacunas', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  await aprovar(c, c.pessoas.externo, solicitacao);
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.deepEqual(historico.map((item) => item.seq), historico.map((_, i) => i + 1));
  assert.deepEqual(historico.slice(-2).map((item) => [item.operation, item.estadoApos]), [
    ['DESTINACAO_SOLICITAR', 'Armazenado'], ['DESTINACAO_APROVAR', 'Descartado'],
  ]);
  assert.equal((await c.ativo()).seq, historico.length);
});

test('perfil sem permissão: só a Central solicita e só Externo e Coletor (Delegado) respondem', async () => {
  const c = await cenarioDeDestinacao();
  const { coletor, perito, externo, central } = c.pessoas;
  await chegarAArmazenado(c);
  await rejeitaCom(solicitar(c, coletor), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(solicitar(c, perito), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(solicitar(c, externo), 'CC_NAO_AUTORIZADO');
  const solicitacao = await solicitar(c);
  await rejeitaCom(aprovar(c, central, solicitacao), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(aprovar(c, perito, solicitacao), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(recusar(c, perito, solicitacao), 'CC_NAO_AUTORIZADO');
  assert.equal((await c.ativo()).estado, 'Armazenado');
});

test('o COLETOR (Delegado, cargo é regra da API) aprova e recusa: o perfil está no teto de quem autoriza', async () => {
  const c = await cenarioDeDestinacao();
  const { coletor } = c.pessoas;
  await chegarAArmazenado(c);
  const primeira = await solicitar(c);
  await recusar(c, coletor, primeira);
  assert.ok(!('destinacaoPendente' in await c.ativo()));
  const segunda = await solicitar(c, c.pessoas.central, { tipo: 'DEVOLUCAO_INTERESSADO' });
  await aprovar(c, coletor, segunda);
  const ativo = await c.ativo();
  assert.equal(ativo.estado, 'Descartado');
  assert.equal(ativo.destinacao.aprovadorDid, coletor.did);
});

test('RN16 vale para o COLETOR: se ele foi o solicitante gravado, não responde à própria solicitação', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  const chave = `ASSET:${ASSET_REF}`;
  const ativo = JSON.parse(c.ctx.estado.get(chave).toString());
  ativo.destinacaoPendente.solicitanteDid = c.pessoas.coletor.did;
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(ativo)));
  await rejeitaCom(aprovar(c, c.pessoas.coletor, solicitacao), 'CC_RN16_MESMO_ATOR');
  await rejeitaCom(recusar(c, c.pessoas.coletor, solicitacao), 'CC_RN16_MESMO_ATOR');
});

test('os tipos da Res. 478 são aceitos, o desconhecido (e GUARDA_CONTRAPROVA, da etapa 2) é CC_PAYLOAD_INVALIDO', async () => {
  for (const tipo of ['DESCARTE', 'TRANSFERENCIA_DEFINITIVA', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS']) {
    const c = await cenarioDeDestinacao();
    await chegarAArmazenado(c);
    const solicitacao = await solicitar(c, c.pessoas.central, { tipo });
    await aprovar(c, c.pessoas.externo, solicitacao);
    assert.equal((await c.ativo()).destinacao.tipo, tipo);
  }
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  for (const tipo of ['GUARDA_CONTRAPROVA', 'INCINERAR']) {
    const payload = { assetRef: ASSET_REF, tipo, autorizacaoAnexoSha256: HASH_DECISAO, credencialId: c.pessoas.central.credencialId };
    const assinada = operacaoAssinada(c.pessoas.central, { operationId: c.novoId(), operation: 'DESTINACAO_SOLICITAR', payload });
    await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(assinada)), 'CC_PAYLOAD_INVALIDO');
  }
});

test('só o custodiante atual solicita', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  await rejeitaCom(solicitar(c, c.pessoas.outraCentral), 'CC_NAO_E_CUSTODIANTE');
});

test('RN16: quem solicitou não aprova nem recusa a própria solicitação (defesa mesmo que o estado tenha sido adulterado)', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  // Pela matriz, quem solicita (Central) nunca pode aprovar; o teste força o ledger a ter o Externo como solicitante.
  const chave = `ASSET:${ASSET_REF}`;
  const ativo = JSON.parse(c.ctx.estado.get(chave).toString());
  ativo.destinacaoPendente.solicitanteDid = c.pessoas.externo.did;
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(ativo)));
  await rejeitaCom(aprovar(c, c.pessoas.externo, solicitacao), 'CC_RN16_MESMO_ATOR');
  await rejeitaCom(recusar(c, c.pessoas.externo, solicitacao), 'CC_RN16_MESMO_ATOR');
});

test('RN17: VC revogada ou expirada de quem solicita ou aprova bloqueia a operação', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  const revogar = (pessoa, commandId) => {
    const comando = {
      type: 'CustodyChainCredentialRevocation', version: 1, commandId, credentialId: pessoa.credencialId, issuerDid: c.admin.did,
      audience: 'custodychain-ledger', issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    };
    return c.contrato.RevogarCredencialV2(c.ctx, JSON.stringify(comando), c.admin.keyId, assinar(c.admin.privateKey, comando));
  };
  await revogar(c.pessoas.externo, 'urn:uuid:66666666-6666-6666-6666-666666666601');
  await rejeitaCom(aprovar(c, c.pessoas.externo, solicitacao), 'CC_CREDENCIAL_INVALIDA');
  assert.equal((await c.ativo()).estado, 'Armazenado');
});

test('RN17: a VC revogada de quem solicita bloqueia a solicitação', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const comando = {
    type: 'CustodyChainCredentialRevocation', version: 1, commandId: 'urn:uuid:66666666-6666-6666-6666-666666666602',
    credentialId: c.pessoas.central.credencialId, issuerDid: c.admin.did, audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
  };
  await c.contrato.RevogarCredencialV2(c.ctx, JSON.stringify(comando), c.admin.keyId, assinar(c.admin.privateKey, comando));
  await rejeitaCom(solicitar(c), 'CC_CREDENCIAL_INVALIDA');
  assert.ok(!('destinacaoPendente' in await c.ativo()));
});

test('solicitação inexistente, de outro id ou já respondida é CC_DESTINACAO_INEXISTENTE', async () => {
  const c = await cenarioDeDestinacao();
  const { externo } = c.pessoas;
  await chegarAArmazenado(c);
  await rejeitaCom(aprovar(c, externo, { operationId: c.novoId() }), 'CC_DESTINACAO_INEXISTENTE');
  const solicitacao = await solicitar(c);
  await rejeitaCom(aprovar(c, externo, { operationId: c.novoId() }), 'CC_DESTINACAO_INEXISTENTE');
  await recusar(c, externo, solicitacao);
  await rejeitaCom(aprovar(c, externo, solicitacao), 'CC_DESTINACAO_INEXISTENTE');
  await rejeitaCom(recusar(c, externo, solicitacao), 'CC_DESTINACAO_INEXISTENTE');
});

test('a recusa limpa a pendência sem mudar o estado e a Central pode solicitar de novo', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const primeira = await solicitar(c);
  const antes = await c.ativo();
  await recusar(c, c.pessoas.externo, primeira);
  const depois = await c.ativo();
  assert.equal(depois.estado, 'Armazenado');
  assert.ok(!('destinacaoPendente' in depois));
  assert.equal(depois.seq, antes.seq + 1);
  const segunda = await solicitar(c, c.pessoas.central, { tipo: 'RESTITUICAO' });
  assert.equal((await c.ativo()).destinacaoPendente.operationId, segunda.operationId);
  await aprovar(c, c.pessoas.externo, segunda);
  assert.equal((await c.ativo()).destinacao.tipo, 'RESTITUICAO');
});

test('estado inválido: só Armazenado solicita; duas solicitações abertas ou depois de Descartado são recusadas', async () => {
  const c = await cenarioDeDestinacao();
  await coletar(c);
  await rejeitaCom(solicitar(c, c.pessoas.coletor), 'CC_NAO_AUTORIZADO');
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);
  await receber(c, c.pessoas.central, remessa);
  await rejeitaCom(solicitar(c), 'CC_TRANSICAO_INVALIDA'); // Recebido

  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
  const solicitacao = await solicitar(c);
  await rejeitaCom(solicitar(c), 'CC_DESTINACAO_PENDENTE');
  await aprovar(c, c.pessoas.externo, solicitacao);
  await rejeitaCom(solicitar(c), 'CC_TRANSICAO_INVALIDA'); // Descartado é terminal
  await rejeitaCom(c.enviar(c.pessoas.central, 'REMESSA_CRIAR', {
    destinoDid: c.pessoas.perito.did, destinoCredencialId: c.pessoas.perito.credencialId,
  }), 'CC_TRANSICAO_INVALIDA');
  await rejeitaCom(c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {}), 'CC_TRANSICAO_INVALIDA');
});

test('idempotência: replay sem escrita, conflito de conteúdo e envelope expirado', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  const antes = new Map(c.ctx.estado);
  assert.equal(await c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(solicitacao)), solicitacao.operationId);
  assert.deepEqual([...c.ctx.estado.entries()], [...antes.entries()], 'o mesmo id e hash não escreve nada');

  const alterada = operacaoAssinada(c.pessoas.central, { ...solicitacao, payload: { ...solicitacao.payload, tipo: 'RESTITUICAO' } });
  await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(alterada)), 'CC_CONFLITO_IDEMPOTENCIA');

  const expirada = operacaoAssinada(c.pessoas.externo, {
    operationId: c.novoId(), operation: 'DESTINACAO_APROVAR', timestamp: '2027-01-15T07:00:00.000Z', expiresAt: '2027-01-15T07:05:00.000Z',
    payload: { assetRef: ASSET_REF, solicitacaoOperationId: solicitacao.operationId, credencialId: c.pessoas.externo.credencialId },
  });
  await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(expirada)), 'CC_JANELA_TEMPORAL');

  // Replay da aprovação depois de concluída: o ledger devolve o mesmo resultado sem reaplicar.
  const aprovacao = await aprovar(c, c.pessoas.externo, solicitacao);
  const aposAprovar = new Map(c.ctx.estado);
  assert.equal(await c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(aprovacao)), aprovacao.operationId);
  assert.deepEqual([...c.ctx.estado.entries()], [...aposAprovar.entries()]);
});

test('esquema fechado: texto livre, tipo desconhecido, hash malformado ou campo ausente é CC_PAYLOAD_INVALIDO', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const solicitacao = await solicitar(c);
  const casos = [
    [c.pessoas.central, 'DESTINACAO_SOLICITAR', { tipo: 'DESCARTE', autorizacaoAnexoSha256: HASH_DECISAO, observacao: 'cumpre o ofício 12/2026' }],
    [c.pessoas.central, 'DESTINACAO_SOLICITAR', { tipo: 'INCINERAR', autorizacaoAnexoSha256: HASH_DECISAO }],
    [c.pessoas.central, 'DESTINACAO_SOLICITAR', { tipo: 'DESCARTE', autorizacaoAnexoSha256: 'decisao.pdf' }],
    [c.pessoas.central, 'DESTINACAO_SOLICITAR', { tipo: 'DESCARTE' }],
    [c.pessoas.externo, 'DESTINACAO_APROVAR', { solicitacaoOperationId: solicitacao.operationId, justificativa: 'ok' }],
    [c.pessoas.externo, 'DESTINACAO_APROVAR', { solicitacaoOperationId: 'qualquer' }],
    [c.pessoas.externo, 'DESTINACAO_RECUSAR', { solicitacaoOperationId: solicitacao.operationId, justificativaHash: 'sem fundamento' }],
    [c.pessoas.externo, 'DESTINACAO_RECUSAR', { solicitacaoOperationId: solicitacao.operationId }],
  ];
  for (const [pessoa, operacao, campos] of casos) {
    const payload = { assetRef: ASSET_REF, ...campos, credencialId: pessoa.credencialId };
    const assinada = operacaoAssinada(pessoa, { operationId: c.novoId(), operation: operacao, payload });
    await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(assinada)), 'CC_PAYLOAD_INVALIDO');
  }
});

test('RN15: depois da destinação completa nada no ledger (SOP, ASSET, AOP) é texto de caso', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const primeira = await solicitar(c);
  await recusar(c, c.pessoas.externo, primeira);
  const segunda = await solicitar(c, c.pessoas.central, { tipo: 'RESTITUICAO' });
  await aprovar(c, c.pessoas.externo, segunda);

  const formatosPermitidos = [
    /^[0-9a-f]{64}$/,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    /^urn:uuid:[0-9a-f-]{36}$/,
    /^did:legal:[a-z]+:[a-zA-Z0-9._-]+(#[a-z]+-\d+)?$/,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    /^[A-Za-z0-9_-]{22,128}$/,
    /^(SIGNED_OPERATION_V1|CustodyChainSignedOperation|Ed25519|custodychain-json-c14n-v1|custodychain-ledger)$/,
    new RegExp(`^(${NOMES_DAS_OPERACOES.join('|')})$`),
    /^(Coletado|EmTransporte|Recebido|Armazenado|Descartado)$/,
    /^(DESCARTE|RESTITUICAO)$/,
    /^tx\d+$/,
  ];
  const strings = (valor) => {
    if (typeof valor === 'string') return [valor];
    if (valor && typeof valor === 'object') return Object.values(valor).flatMap(strings);
    return [];
  };
  const chaves = [...c.ctx.estado.keys()].filter((chave) => /^(SOP|ASSET|AOP):/.test(chave));
  for (const chave of chaves) {
    for (const texto of strings(JSON.parse(c.ctx.estado.get(chave).toString()))) {
      assert.ok(formatosPermitidos.some((formato) => formato.test(texto)), `${chave} guarda texto fora do formato opaco: ${texto}`);
    }
  }
});

test('RN11: nenhuma operação apaga estado (o registro digital é perpétuo)', async () => {
  const c = await cenarioDeDestinacao();
  await chegarAArmazenado(c);
  const chavesAntes = new Set(c.ctx.estado.keys());
  const solicitacao = await solicitar(c);
  await aprovar(c, c.pessoas.externo, solicitacao);
  for (const chave of chavesAntes) assert.ok(c.ctx.estado.has(chave), `${chave} foi apagada`);
  assert.equal(JSON.parse(c.ctx.estado.get(`ASSET:${ASSET_REF}`).toString()).hashVestigio, 'a'.repeat(64));
});
