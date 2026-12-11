// Autoria: Lucas Barros Mota (2026)
// F3: o vínculo do usuário (Externo ou Delegado) ao procedimento. Só o ADMIN concede e revoga, com o documento que o
// justifica; nada é apagado (RN03); concessão e revogação entram na trilha encadeada (RN14) na mesma transação.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  PROCESSO_IPE, PROCESSO_JATOBA, INQUERITO_AROEIRA, comElencoDeAcesso, cadastrarEm, eventosDeAuditoria, get,
} = require('../suporte-teste/elencoDeAcesso');

const CONTEUDO = Buffer.from('Portaria sintética nº 1/2026: designa o usuário para atuar no procedimento.');
const SHA = crypto.createHash('sha256').update(CONTEUDO).digest('hex');
const DOCUMENTO = { tipo: 'PORTARIA', numero: '1/2026', nome: 'portaria 1-2026.pdf', tamanho: CONTEUDO.length, sha256: SHA };

const enviarDocumento = (api, cookie, conteudo = CONTEUDO) => api.chamar('PUT', `/api/anexos/${crypto.createHash('sha256').update(conteudo).digest('hex')}`, {
  bruto: conteudo, tipo: 'application/octet-stream', cookie,
});
const conceder = (api, cookie, usuarioId, corpo) => api.chamar('POST', `/api/usuarios/${usuarioId}/vinculos`, { corpo, cookie });
const revogar = (api, cookie, usuarioId, vinculoId) => api.chamar('POST', `/api/usuarios/${usuarioId}/vinculos/${vinculoId}/revogar`, { corpo: {}, cookie });
const listar = (api, cookie, usuarioId) => get(api, cookie, `/api/usuarios/${usuarioId}/vinculos`);
const codigo = (resposta) => [resposta.status, resposta.corpo.codigo];

test('o admin concede o vínculo com o documento; o usuário passa a ver o procedimento e a concessão fica na trilha', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    const noIpe = await cadastrarEm(api, elenco, PROCESSO_IPE);
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}`)).status, 404);
    assert.equal((await enviarDocumento(api, admin)).status, 201);

    const resposta = await conceder(api, admin, elenco.id('juiz'), { processoId: PROCESSO_IPE, documento: DOCUMENTO });
    assert.equal(resposta.status, 201, resposta.texto);
    const { vinculo } = resposta.corpo;
    assert.deepEqual(
      { ...vinculo, id: undefined, concedidoEm: undefined },
      {
        id: undefined, processoId: PROCESSO_IPE, procedimentoNumero: 'SINTETICO-0001', procedimentoNome: 'Caso Ipê', procedimentoTipo: 'PROCESSO', documento: { ...DOCUMENTO, nome: 'portaria_1-2026.pdf' },
        validaAte: null, situacao: 'VIGENTE', concedidoEm: undefined, concedidoPorNome: 'Ana Administradora', criadoPeloTitular: false,
      },
    );
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}`)).status, 200);

    const concedidos = eventosDeAuditoria(api, 'VINCULO_CONCEDIDO');
    assert.deepEqual(concedidos.map(({ acao, entidade, registroId, intervenienteId }) => ({ acao, entidade, registroId, intervenienteId })), [
      { acao: 'VINCULO_CONCEDIDO', entidade: 'vinculo_processo', registroId: vinculo.id, intervenienteId: api.admin.id },
    ]);
    assert.deepEqual((await listar(api, admin, elenco.id('juiz'))).corpo.vinculos.map((v) => v.id), [vinculo.id]);
  });
});

test('vale também para o Delegado (COLETOR com cargo); validade futura aparece e o vínculo dura até vencer', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    await enviarDocumento(api, admin);
    const validaAte = new Date(api.relogio.agora + 10 * 60 * 1000).toISOString();
    const resposta = await conceder(api, admin, elenco.id('delegado'), { processoId: INQUERITO_AROEIRA, documento: DOCUMENTO, validaAte });
    assert.deepEqual([resposta.status, resposta.corpo.vinculo.validaAte, resposta.corpo.vinculo.procedimentoTipo], [201, validaAte, 'INQUERITO']);
    assert.deepEqual((await get(api, elenco.cookies.delegado, '/api/processos')).corpo.processos.map((p) => p.id), [INQUERITO_AROEIRA]);
    api.avancar(15 * 60 * 1000);
    assert.deepEqual((await get(api, elenco.cookies.delegado, '/api/processos')).corpo.processos, []);
    assert.deepEqual((await listar(api, admin, elenco.id('delegado'))).corpo.vinculos.map((v) => v.situacao), ['VENCIDO'], 'o vencido continua listado');
  });
});

test('revogar: o usuário perde o acesso, o vínculo some da lista, nada é apagado e a revogação fica na trilha', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    await enviarDocumento(api, admin);
    const { vinculo } = (await conceder(api, admin, elenco.id('mp'), { processoId: PROCESSO_IPE, documento: DOCUMENTO })).corpo;
    const noIpe = await cadastrarEm(api, elenco, PROCESSO_IPE);
    assert.equal((await get(api, elenco.cookies.mp, `/api/vestigios/${noIpe}`)).status, 200);

    const revogacao = await revogar(api, admin, elenco.id('mp'), vinculo.id);
    assert.deepEqual([revogacao.status, revogacao.corpo.vinculo.id, typeof revogacao.corpo.vinculo.revogadoEm], [200, vinculo.id, 'string']);
    assert.equal((await get(api, elenco.cookies.mp, `/api/vestigios/${noIpe}`)).status, 404);
    assert.deepEqual((await listar(api, admin, elenco.id('mp'))).corpo.vinculos, []);
    assert.equal(api.banco.vinculos.linhas.length, 1, 'a linha continua gravada (RN03)');
    assert.equal(eventosDeAuditoria(api, 'VINCULO_REVOGADO').length, 1);
    assert.deepEqual(codigo(await revogar(api, admin, elenco.id('mp'), vinculo.id)), [409, 'VINCULO_JA_REVOGADO']);

    // Depois de revogado, o mesmo usuário pode receber um vínculo novo ao mesmo procedimento.
    assert.equal((await conceder(api, admin, elenco.id('mp'), { processoId: PROCESSO_IPE, documento: DOCUMENTO })).status, 201);
    assert.equal((await get(api, elenco.cookies.mp, `/api/vestigios/${noIpe}`)).status, 200);
  });
});

test('conceder sobre um vínculo VENCIDO revoga o vencido e cria o novo, e as duas coisas ficam na trilha', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    await enviarDocumento(api, admin);
    const validaAte = new Date(api.relogio.agora + 10 * 60 * 1000).toISOString();
    const { vinculo: vencido } = (await conceder(api, admin, elenco.id('defesa'), { processoId: PROCESSO_IPE, documento: DOCUMENTO, validaAte })).corpo;
    assert.deepEqual(codigo(await conceder(api, admin, elenco.id('defesa'), { processoId: PROCESSO_IPE, documento: DOCUMENTO })), [409, 'VINCULO_JA_VIGENTE']);

    api.avancar(15 * 60 * 1000);
    const renovado = await conceder(api, admin, elenco.id('defesa'), { processoId: PROCESSO_IPE, documento: DOCUMENTO });
    assert.equal(renovado.status, 201, renovado.texto);
    assert.notEqual(renovado.corpo.vinculo.id, vencido.id);
    assert.deepEqual((await listar(api, admin, elenco.id('defesa'))).corpo.vinculos.map((v) => [v.id, v.situacao]), [[renovado.corpo.vinculo.id, 'VIGENTE']]);
    assert.equal(api.banco.vinculos.linhas.length, 2);
    assert.deepEqual(eventosDeAuditoria(api, 'VINCULO_').map((e) => [e.acao, e.registroId]), [
      ['VINCULO_CONCEDIDO', vencido.id], ['VINCULO_REVOGADO', vencido.id], ['VINCULO_CONCEDIDO', renovado.corpo.vinculo.id],
    ]);
  });
});

test('atomicidade: se a auditoria falha, a concessão e a revogação são desfeitas (500, nada muda)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    await enviarDocumento(api, admin);
    api.banco.falhas.auditoria = (evento) => evento.acao === 'VINCULO_CONCEDIDO';
    assert.equal((await conceder(api, admin, elenco.id('juiz'), { processoId: PROCESSO_IPE, documento: DOCUMENTO })).status, 500);
    assert.equal(api.banco.vinculos.linhas.length, 0);

    api.banco.falhas.auditoria = null;
    const { vinculo } = (await conceder(api, admin, elenco.id('juiz'), { processoId: PROCESSO_IPE, documento: DOCUMENTO })).corpo;
    api.banco.falhas.auditoria = (evento) => evento.acao === 'VINCULO_REVOGADO';
    assert.equal((await revogar(api, admin, elenco.id('juiz'), vinculo.id)).status, 500);
    assert.deepEqual((await listar(api, admin, elenco.id('juiz'))).corpo.vinculos.map((v) => v.id), [vinculo.id], 'continua vigente');
  });
});

test('permissão: só o ADMIN gere vínculos (403 ACESSO_NEGADO) e quem não entrou é 401', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    for (const papel of ['agente', 'central', 'perito', 'juiz', 'delegado']) {
      const cookie = elenco.cookies[papel];
      assert.deepEqual(codigo(await listar(api, cookie, elenco.id('juiz'))), [403, 'ACESSO_NEGADO'], papel);
      assert.deepEqual(codigo(await conceder(api, cookie, elenco.id('juiz'), { processoId: PROCESSO_IPE, documento: DOCUMENTO })), [403, 'ACESSO_NEGADO'], papel);
      assert.deepEqual(codigo(await revogar(api, cookie, elenco.id('juiz'), '1')), [403, 'ACESSO_NEGADO'], papel);
    }
    assert.equal((await listar(api, undefined, elenco.id('juiz'))).status, 401);
    for (const papel of ['perito', 'mp', 'defesa']) {
      const status = (await enviarDocumento(api, elenco.cookies[papel])).status;
      // 201 no primeiro envio e 200 quando o arquivo (mesmo conteúdo) já existe.
      assert.equal([200, 201].includes(status), papel !== 'defesa', `${papel} (${status}): só quem cadastra, executa, determina, emite laudo ou gere vínculos envia arquivos`);
      if (papel === 'defesa') assert.equal(status, 403);
    }
  });
});

test('erros: usuário inexistente, alvo não sujeito, documento não enviado ou divergente, já vigente, validade no passado, vínculo inexistente', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    const corpo = { processoId: PROCESSO_IPE, documento: DOCUMENTO };
    assert.deepEqual(codigo(await conceder(api, admin, '999', corpo)), [404, 'USUARIO_NAO_ENCONTRADO']);
    assert.deepEqual(codigo(await conceder(api, admin, 'abc', corpo)), [404, 'USUARIO_NAO_ENCONTRADO']);
    assert.deepEqual(codigo(await listar(api, admin, '999')), [404, 'USUARIO_NAO_ENCONTRADO']);
    for (const papel of ['agente', 'central', 'perito']) {
      assert.deepEqual(codigo(await conceder(api, admin, elenco.id(papel), corpo)), [422, 'VINCULO_NAO_APLICAVEL'], papel);
    }
    assert.deepEqual(codigo(await listar(api, admin, elenco.id('central'))), [422, 'VINCULO_NAO_APLICAVEL']);

    assert.deepEqual(codigo(await conceder(api, admin, elenco.id('juiz'), corpo)), [422, 'ANEXO_NAO_ENVIADO']);
    await enviarDocumento(api, admin);
    assert.deepEqual(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, documento: { ...DOCUMENTO, tamanho: 3 } })), [422, 'ANEXO_DIVERGENTE']);
    assert.equal(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, documento: { ...DOCUMENTO, tipo: 'RECIBO' } }))[0], 400);
    assert.equal(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, documento: { ...DOCUMENTO, sha256: 'x' } }))[0], 400);
    assert.equal(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, documento: { ...DOCUMENTO, numero: 'n'.repeat(61) } }))[0], 400);
    assert.equal(codigo(await conceder(api, admin, elenco.id('juiz'), { processoId: PROCESSO_IPE }))[0], 400);
    assert.equal(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, processoId: '999' }))[0], 400);
    assert.equal(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, processoId: 'x' }))[0], 400);
    for (const validaAte of [new Date(api.relogio.agora - 1000).toISOString(), new Date(api.relogio.agora).toISOString(), 'amanhã', '2999-02-30T00:00:00.000Z']) {
      assert.deepEqual(codigo(await conceder(api, admin, elenco.id('juiz'), { ...corpo, validaAte })), [400, 'REQUISICAO_INVALIDA'], validaAte);
    }
    assert.equal(api.banco.vinculos.linhas.length, 0, 'nenhuma tentativa inválida gravou');

    assert.equal((await conceder(api, admin, elenco.id('juiz'), corpo)).status, 201);
    assert.deepEqual(codigo(await conceder(api, admin, elenco.id('juiz'), corpo)), [409, 'VINCULO_JA_VIGENTE']);
    assert.equal((await conceder(api, admin, elenco.id('juiz'), { ...corpo, processoId: PROCESSO_JATOBA })).status, 201, 'outro procedimento é outro vínculo');

    assert.deepEqual(codigo(await revogar(api, admin, elenco.id('juiz'), '999')), [404, 'VINCULO_NAO_ENCONTRADO']);
    assert.deepEqual(codigo(await revogar(api, admin, elenco.id('juiz'), 'abc')), [404, 'VINCULO_NAO_ENCONTRADO']);
    assert.deepEqual(codigo(await revogar(api, admin, '999', '1')), [404, 'USUARIO_NAO_ENCONTRADO']);
    // O vínculo de outro usuário não se revoga pela rota deste.
    const doJuiz = (await listar(api, admin, elenco.id('juiz'))).corpo.vinculos[0].id;
    assert.deepEqual(codigo(await revogar(api, admin, elenco.id('mp'), doJuiz)), [404, 'VINCULO_NAO_ENCONTRADO']);
  });
});

test('o administrador nunca é sujeito a vínculo nem tem acesso reduzido por isso', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    assert.deepEqual(codigo(await conceder(api, admin, String(api.admin.id), { processoId: PROCESSO_IPE, documento: DOCUMENTO })), [422, 'VINCULO_NAO_APLICAVEL']);
    const noJatoba = await cadastrarEm(api, elenco, PROCESSO_JATOBA);
    assert.equal((await get(api, admin, `/api/vestigios/${noJatoba}`)).status, 200);
  });
});
