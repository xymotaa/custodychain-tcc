// Autoria: Lucas Barros Mota (2026)
// Etapa 2: destinação em três atos (DETERMINAR, EXECUTAR, REVOGAR). A autoridade (EXTERNO ou COLETOR, o Delegado) determina
// anexando a decisão (só o hash vai ao ledger); a Central custodiante executa com o vestígio Armazenado e o hash do
// encerramento; a autoridade pode revogar a determinação pendente. Contrato real sobre o stub em memória.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { operacaoAssinada } = require('../suporte-teste/harness');
const {
  ASSET_REF, HASH_VESTIGIO, rejeitaCom, cenario, coletar, remeter, receber, chegarARecebido,
} = require('../suporte-teste/cenarioDeCustodia');

const HASH_DECISAO = '9'.repeat(64);
const HASH_ENCERRAMENTO = 'd'.repeat(64);
const HASH_JUSTIFICATIVA = 'e'.repeat(64);

const determinar = (c, quem = c.pessoas.externo, extras = {}) =>
  c.enviar(quem, 'DESTINACAO_DETERMINAR', { tipo: 'DESCARTE', decisaoAnexoSha256: HASH_DECISAO, ...extras });
const executar = (c, quem, determinacao, extras = {}) =>
  c.enviar(quem, 'DESTINACAO_EXECUTAR', { determinacaoOperationId: determinacao.operationId, encerramentoHash: HASH_ENCERRAMENTO, ...extras });
const revogar = (c, quem, determinacao) =>
  c.enviar(quem, 'DESTINACAO_REVOGAR', { determinacaoOperationId: determinacao.operationId, justificativaHash: HASH_JUSTIFICATIVA });

async function chegarAArmazenado(c) {
  await chegarARecebido(c);
  await c.enviar(c.pessoas.central, 'GUARDA_REGISTRAR', {});
}

test('caminho feliz: o Externo determina, a Central custodiante executa e o vestígio físico vai a Descartado', async () => {
  const c = await cenario();
  const { central, externo } = c.pessoas;
  await chegarAArmazenado(c);
  const determinacao = await determinar(c);
  let ativo = await c.ativo();
  assert.equal(ativo.estado, 'Armazenado', 'determinar não muda o estado');
  assert.equal(ativo.custodianDid, central.did, 'nem o custodiante');
  assert.deepEqual(ativo.destinacaoDeterminada, {
    tipo: 'DESCARTE', anexoSha256: HASH_DECISAO, determinanteDid: externo.did, operationId: determinacao.operationId,
  });

  await executar(c, central, determinacao);
  ativo = await c.ativo();
  assert.equal(ativo.estado, 'Descartado');
  assert.equal(ativo.custodianDid, central.did);
  assert.ok(!('destinacaoDeterminada' in ativo));
  assert.deepEqual(ativo.destinacao, {
    tipo: 'DESCARTE', anexoSha256: HASH_DECISAO, determinanteDid: externo.did, executorDid: central.did,
    determinacaoOperationId: determinacao.operationId, encerramentoHash: HASH_ENCERRAMENTO,
  });
  const historico = JSON.parse(await c.contrato.HistoricoDoAtivo(c.ctx, ASSET_REF));
  assert.deepEqual(historico.map((item) => item.seq), historico.map((_, i) => i + 1));
  assert.deepEqual(historico.slice(-2).map((item) => [item.operation, item.estadoApos]), [
    ['DESTINACAO_DETERMINAR', 'Armazenado'], ['DESTINACAO_EXECUTAR', 'Descartado'],
  ]);
});

test('determinar não exige ser o custodiante e vale em qualquer estado diferente de Descartado; o Coletor (Delegado) também determina', async () => {
  const c = await cenario();
  await coletar(c);
  const emColetado = await determinar(c, c.pessoas.coletor, { tipo: 'DEVOLUCAO_INTERESSADO' });
  assert.equal((await c.ativo()).estado, 'Coletado');
  await revogar(c, c.pessoas.coletor, emColetado);
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);
  await determinar(c);
  await receber(c, c.pessoas.central, remessa);
  assert.equal((await c.ativo()).estado, 'Recebido', 'a determinação pendente não trava o ciclo de custódia');
});

test('perfis: só EXTERNO e COLETOR determinam e revogam; só CUSTODIA executa', async () => {
  const c = await cenario();
  const { central, outraCentral, perito, externo, coletor } = c.pessoas;
  await chegarAArmazenado(c);
  for (const pessoa of [central, outraCentral, perito]) await rejeitaCom(determinar(c, pessoa), 'CC_NAO_AUTORIZADO');
  const determinacao = await determinar(c, coletor);
  for (const pessoa of [perito, externo, coletor]) await rejeitaCom(executar(c, pessoa, determinacao), 'CC_NAO_AUTORIZADO');
  for (const pessoa of [central, perito]) await rejeitaCom(revogar(c, pessoa, determinacao), 'CC_NAO_AUTORIZADO');
  assert.ok((await c.ativo()).destinacaoDeterminada, 'a determinação segue pendente');
});

test('DETERMINAR: RESTITUICAO, tipo desconhecido, GUARDA_CONTRAPROVA e texto livre são CC_PAYLOAD_INVALIDO', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  for (const tipo of ['RESTITUICAO', 'GUARDA_CONTRAPROVA', 'INCINERAR']) {
    await rejeitaCom(determinar(c, c.pessoas.externo, { tipo }), 'CC_PAYLOAD_INVALIDO');
  }
  await rejeitaCom(determinar(c, c.pessoas.externo, { observacao: 'cumpre o ofício' }), 'CC_PAYLOAD_INVALIDO');
  await rejeitaCom(determinar(c, c.pessoas.externo, { decisaoAnexoSha256: 'decisao.pdf' }), 'CC_PAYLOAD_INVALIDO');
  for (const tipo of ['DESCARTE', 'TRANSFERENCIA_DEFINITIVA', 'ANALISE_DESTRUTIVA', 'DEVOLUCAO_INTERESSADO', 'OUTROS']) {
    const outro = await cenario();
    await chegarAArmazenado(outro);
    await determinar(outro, outro.pessoas.externo, { tipo });
    assert.equal((await outro.ativo()).destinacaoDeterminada.tipo, tipo);
  }
});

test('DETERMINAR: determinação dupla e vestígio Descartado são recusados; revogar libera nova determinação', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const primeira = await determinar(c);
  await rejeitaCom(determinar(c, c.pessoas.coletor), 'CC_DESTINACAO_PENDENTE');
  await revogar(c, c.pessoas.externo, primeira);
  const antes = await c.ativo();
  assert.ok(!('destinacaoDeterminada' in antes));
  assert.equal(antes.estado, 'Armazenado');
  const segunda = await determinar(c, c.pessoas.externo, { tipo: 'TRANSFERENCIA_DEFINITIVA' });
  await executar(c, c.pessoas.central, segunda);
  await rejeitaCom(determinar(c), 'CC_TRANSICAO_INVALIDA');
});

test('coexistência com o fluxo antigo: solicitação pendente bloqueia a determinação e a determinação bloqueia a solicitação', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const solicitacao = await c.enviar(c.pessoas.central, 'DESTINACAO_SOLICITAR', { tipo: 'DESCARTE', autorizacaoAnexoSha256: HASH_DECISAO });
  await rejeitaCom(determinar(c), 'CC_DESTINACAO_PENDENTE');
  await c.enviar(c.pessoas.externo, 'DESTINACAO_RECUSAR', { solicitacaoOperationId: solicitacao.operationId, justificativaHash: HASH_JUSTIFICATIVA });
  const determinacao = await determinar(c);
  await rejeitaCom(
    c.enviar(c.pessoas.central, 'DESTINACAO_SOLICITAR', { tipo: 'DESCARTE', autorizacaoAnexoSha256: HASH_DECISAO }), 'CC_DESTINACAO_PENDENTE',
  );
  await executar(c, c.pessoas.central, determinacao);
  assert.equal((await c.ativo()).estado, 'Descartado');
});

test('EXECUTAR: só o custodiante atual, só com o vestígio Armazenado e com o id da determinação pendente', async () => {
  const c = await cenario();
  const { central, outraCentral } = c.pessoas;
  await chegarARecebido(c);
  const determinacao = await determinar(c);
  await rejeitaCom(executar(c, central, determinacao), 'CC_TRANSICAO_INVALIDA'); // Recebido: ainda não foi guardado
  await c.enviar(central, 'GUARDA_REGISTRAR', {});
  await rejeitaCom(executar(c, outraCentral, determinacao), 'CC_NAO_E_CUSTODIANTE');
  await rejeitaCom(executar(c, central, { operationId: c.novoId() }), 'CC_DESTINACAO_INEXISTENTE');
  assert.equal((await c.ativo()).estado, 'Armazenado');
  await executar(c, central, determinacao);
  await rejeitaCom(executar(c, central, determinacao), 'CC_DESTINACAO_INEXISTENTE');
});

test('EXECUTAR sem determinação (ou depois de revogada) é CC_DESTINACAO_INEXISTENTE', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  await rejeitaCom(executar(c, c.pessoas.central, { operationId: c.novoId() }), 'CC_DESTINACAO_INEXISTENTE');
  const determinacao = await determinar(c);
  await revogar(c, c.pessoas.externo, determinacao);
  await rejeitaCom(executar(c, c.pessoas.central, determinacao), 'CC_DESTINACAO_INEXISTENTE');
  await rejeitaCom(revogar(c, c.pessoas.externo, determinacao), 'CC_DESTINACAO_INEXISTENTE');
});

test('RN16 por DID: quem determinou não executa (defesa mesmo que o determinante gravado seja o custodiante)', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const determinacao = await determinar(c);
  const chave = `ASSET:${ASSET_REF}`;
  const ativo = JSON.parse(c.ctx.estado.get(chave).toString());
  ativo.destinacaoDeterminada.determinanteDid = c.pessoas.central.did;
  c.ctx.estado.set(chave, Buffer.from(JSON.stringify(ativo)));
  await rejeitaCom(executar(c, c.pessoas.central, determinacao), 'CC_RN16_MESMO_ATOR');
  assert.equal(JSON.parse(c.ctx.estado.get(chave).toString()).estado, 'Armazenado');
});

test('EXECUTAR: encerramentoHash e determinacaoOperationId são obrigatórios e têm formato fechado', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const determinacao = await determinar(c);
  const { central } = c.pessoas;
  const tentar = (payload) => {
    const assinada = operacaoAssinada(central, {
      operationId: c.novoId(), operation: 'DESTINACAO_EXECUTAR', payload: { assetRef: ASSET_REF, ...payload, credencialId: central.credencialId },
    });
    return c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(assinada));
  };
  await rejeitaCom(tentar({ determinacaoOperationId: determinacao.operationId }), 'CC_PAYLOAD_INVALIDO');
  await rejeitaCom(tentar({ encerramentoHash: HASH_ENCERRAMENTO }), 'CC_PAYLOAD_INVALIDO');
  await rejeitaCom(tentar({ determinacaoOperationId: determinacao.operationId, encerramentoHash: 'TERMO-1' }), 'CC_PAYLOAD_INVALIDO');
  await rejeitaCom(
    tentar({ determinacaoOperationId: determinacao.operationId, encerramentoHash: HASH_ENCERRAMENTO, local: 'Pátio' }), 'CC_PAYLOAD_INVALIDO',
  );
});

test('REVOGAR: justificativaHash obrigatório; o estado e o custodiante não mudam', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const determinacao = await determinar(c);
  const { externo } = c.pessoas;
  const assinada = operacaoAssinada(externo, {
    operationId: c.novoId(), operation: 'DESTINACAO_REVOGAR',
    payload: { assetRef: ASSET_REF, determinacaoOperationId: determinacao.operationId, credencialId: externo.credencialId },
  });
  await rejeitaCom(c.contrato.RegistrarOperacaoAssinadaV1(c.ctx, JSON.stringify(assinada)), 'CC_PAYLOAD_INVALIDO');
  const antes = await c.ativo();
  await revogar(c, externo, determinacao);
  const depois = await c.ativo();
  assert.deepEqual([depois.estado, depois.custodianDid, depois.seq], [antes.estado, antes.custodianDid, antes.seq + 1]);
});

test('o formato final do ativo Descartado só tem hashes, DIDs, ids e códigos (RN15)', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  await executar(c, c.pessoas.central, await determinar(c));
  const formatos = [
    /^[0-9a-f]{64}$/, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, /^urn:uuid:[0-9a-f-]{36}$/,
    /^did:legal:[a-z]+:[a-zA-Z0-9._-]+(#[a-z]+-\d+)?$/, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, /^[A-Za-z0-9_-]{22,128}$/,
    /^(Coletado|EmTransporte|Recebido|Armazenado|Descartado)$/, /^DESCARTE$/, /^tx\d+$/,
  ];
  const strings = (valor) => (typeof valor === 'string' ? [valor] : (valor && typeof valor === 'object' ? Object.values(valor).flatMap(strings) : []));
  const ativo = JSON.parse(c.ctx.estado.get(`ASSET:${ASSET_REF}`).toString());
  for (const texto of strings(ativo)) assert.ok(formatos.some((formato) => formato.test(texto)), `texto fora do formato opaco: ${texto}`);
  assert.equal(ativo.hashVestigio, HASH_VESTIGIO);
});

test('nenhuma operação nova apaga estado (RN11)', async () => {
  const c = await cenario();
  await chegarAArmazenado(c);
  const chavesAntes = new Set(c.ctx.estado.keys());
  const determinacao = await determinar(c);
  await revogar(c, c.pessoas.externo, determinacao);
  await executar(c, c.pessoas.central, await determinar(c));
  for (const chave of chavesAntes) assert.ok(c.ctx.estado.has(chave), `${chave} foi apagada`);
});

test('COLETA_REGISTRAR para EXTERNO (Ministério Público): vira o custodiante inicial e encaminha o vestígio à Central', async () => {
  const c = await cenario();
  const { externo, central, perito } = c.pessoas;
  await c.enviar(externo, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  let ativo = await c.ativo();
  assert.deepEqual([ativo.estado, ativo.custodianDid, ativo.seq], ['Coletado', externo.did, 1]);
  await rejeitaCom(c.enviar(externo, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO }), 'CC_ATIVO_JA_EXISTE');
  // O EXTERNO não executa atos de custódia além de coletar e encaminhar.
  await rejeitaCom(c.enviar(externo, 'GUARDA_REGISTRAR', {}), 'CC_NAO_AUTORIZADO');
  await rejeitaCom(c.enviar(externo, 'PERICIA_INICIAR', { justificativaHash: HASH_JUSTIFICATIVA }), 'CC_NAO_AUTORIZADO');
  // Só o custodiante encaminha, e a RN16 vale: a remessa não pode ser dele para ele mesmo.
  await rejeitaCom(c.enviar(c.pessoas.outraCentral, 'REMESSA_CRIAR', { destinoDid: central.did, destinoCredencialId: central.credencialId }), 'CC_NAO_E_CUSTODIANTE');
  await rejeitaCom(remeter(c, externo, externo), 'CC_RN16_MESMO_ATOR');
  const remessa = await remeter(c, externo, central);
  await receber(c, central, remessa);
  ativo = await c.ativo();
  assert.deepEqual([ativo.estado, ativo.custodianDid], ['Recebido', central.did]);
  await c.enviar(central, 'REMESSA_CRIAR', { destinoDid: perito.did, destinoCredencialId: perito.credencialId });
  assert.equal((await c.ativo()).estado, 'EmTransporte');
});

test('o EXTERNO que coletou não pode mandar a remessa a quem não recebe, e a Central recusada devolve o vestígio a ele', async () => {
  const c = await cenario();
  const { externo, central, coletor } = c.pessoas;
  await c.enviar(externo, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
  await rejeitaCom(remeter(c, externo, coletor), 'CC_DESTINO_INVALIDO');
  const remessa = await remeter(c, externo, central);
  await c.enviar(central, 'REMESSA_RECUSAR', { remessaOperationId: remessa.operationId, justificativaHash: HASH_JUSTIFICATIVA });
  const ativo = await c.ativo();
  assert.deepEqual([ativo.estado, ativo.custodianDid], ['Coletado', externo.did]);
});
