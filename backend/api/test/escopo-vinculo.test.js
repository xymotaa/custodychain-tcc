// Autoria: Lucas Barros Mota (2026)
// F4/F5: quem é sujeito a vínculo (Externo, Delegado) só enxerga o que está vinculado a ele, rota por rota, e cada leitura
// sua entra na trilha (CONSULTA_EXTERNA / CONSULTA_EXTERNA_NEGADA). Recurso fora do vínculo é 404 igual ao inexistente; lista
// filtrada nunca é erro. Pilha real em processo (API + wallet + gateway + chaincode sobre stub em memória).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PROCESSO_IPE, PROCESSO_JATOBA, INQUERITO_AROEIRA, comElencoDeAcesso, cadastrarEm, armazenarEm, eventosDeAuditoria, get, enviar,
} = require('../suporte-teste/elencoDeAcesso');
const { entradaDe, cadastrar } = require('../suporte-teste/cenarioDeVestigios');

const ROTAS_DO_VESTIGIO = ['', '/laudos', '/laudos/1/arquivo', '/linha-do-tempo', '/integridade', '/pacote-verificacao'];
const SUJEITOS = ['juiz', 'mp', 'defesa', 'delegado'];
const SEM_VINCULO_ALGUM = ['agente', 'central', 'perito', 'administrador'];

/** Dois vestígios: um em Ipê (processo 1) e outro em Jatobá (processo 2). */
async function doisProcessos({ api, elenco }) {
  return { noIpe: await cadastrarEm(api, elenco, PROCESSO_IPE), noJatoba: await cadastrarEm(api, elenco, PROCESSO_JATOBA) };
}

test('sem vínculo: listas vazias, total 0 no arquivo e 404 igual ao inexistente em TODAS as rotas do vestígio', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe } = await doisProcessos({ api, elenco });
    const armazenado = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const hash = api.banco.vestigios.linhas.find((v) => v.id === armazenado).hashGravado;
    for (const papel of SUJEITOS) {
      const cookie = elenco.cookies[papel];
      assert.deepEqual((await get(api, cookie, '/api/processos')).corpo, { processos: [], total: 0, pagina: 1, limite: 20 }, papel);
      assert.deepEqual((await get(api, cookie, '/api/vestigios')).corpo, { vestigios: [], total: 0, pagina: 1, limite: 20 }, papel);
      for (const consulta of ['', `?hash=${hash}`, '?procedimento=Ipê', '?categoria=APARELHO_CELULAR']) {
        const arquivo = (await get(api, cookie, `/api/arquivo${consulta}`)).corpo;
        assert.deepEqual([arquivo.itens, arquivo.total], [[], 0], `${papel} arquivo${consulta}`);
      }
      for (const sufixo of ROTAS_DO_VESTIGIO) {
        const existente = await get(api, cookie, `/api/vestigios/${noIpe}${sufixo}`);
        const inexistente = await get(api, cookie, `/api/vestigios/999${sufixo}`);
        assert.equal(existente.status, 404, `${papel} ${sufixo}`);
        assert.deepEqual(existente.corpo, inexistente.corpo, `${papel} ${sufixo}: não revela que o vestígio existe`);
        assert.equal(existente.corpo.codigo, 'VESTIGIO_NAO_ENCONTRADO');
      }
    }
  });
});

test('com vínculo a UM procedimento: só ele aparece (listas, arquivo, rotas) e o outro é 404; quem não é sujeito vê tudo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe, noJatoba } = await doisProcessos({ api, elenco });
    const armazenadoNoIpe = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const armazenadoNoJatoba = await armazenarEm({ api, elenco }, PROCESSO_JATOBA);
    for (const papel of ['juiz', 'mp', 'defesa']) await elenco.vincular(papel, [PROCESSO_IPE]);
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    const noInquerito = await cadastrarEm(api, elenco, INQUERITO_AROEIRA);

    for (const papel of ['juiz', 'mp', 'defesa']) {
      const cookie = elenco.cookies[papel];
      assert.deepEqual((await get(api, cookie, '/api/processos')).corpo.processos.map((p) => p.id), [PROCESSO_IPE], papel);
      assert.deepEqual((await get(api, cookie, '/api/vestigios')).corpo.vestigios.map((v) => v.id), [noIpe, armazenadoNoIpe], papel);
      assert.deepEqual((await get(api, cookie, '/api/arquivo')).corpo.itens.map((v) => v.id), [armazenadoNoIpe], papel);
      assert.equal((await get(api, cookie, `/api/vestigios/${noIpe}`)).status, 200);
      assert.equal((await get(api, cookie, `/api/vestigios/${noIpe}/linha-do-tempo`)).status, 200);
      assert.equal((await get(api, cookie, `/api/vestigios/${noIpe}/integridade`)).status, 200);
      assert.equal((await get(api, cookie, `/api/vestigios/${noIpe}/laudos`)).status, 200);
      assert.equal((await get(api, cookie, `/api/vestigios/${noIpe}/pacote-verificacao`)).status, 200);
      for (const alvo of [noJatoba, armazenadoNoJatoba, noInquerito]) {
        for (const sufixo of ROTAS_DO_VESTIGIO) assert.equal((await get(api, cookie, `/api/vestigios/${alvo}${sufixo}`)).status, 404, `${papel} ${alvo}${sufixo}`);
      }
    }
    // O Delegado só tem o inquérito; o tipo do procedimento acompanha o procedimento e o vestígio.
    const doDelegado = await get(api, elenco.cookies.delegado, '/api/processos');
    assert.deepEqual(doDelegado.corpo.processos, [{ id: INQUERITO_AROEIRA, numero: 'SINTETICO-IPL-0001', tipo: 'INQUERITO', nomeOperacao: 'Caso Aroeira' }]);
    const vestigioDoDelegado = (await get(api, elenco.cookies.delegado, `/api/vestigios/${noInquerito}`)).corpo.vestigio;
    assert.equal(vestigioDoDelegado.procedimentoTipo, 'INQUERITO');
    assert.equal((await get(api, elenco.cookies.delegado, `/api/vestigios/${noIpe}`)).status, 404);

    for (const papel of SEM_VINCULO_ALGUM) {
      const cookie = elenco.cookies[papel];
      assert.equal((await get(api, cookie, '/api/vestigios')).corpo.vestigios.length, 5, papel);
      assert.equal((await get(api, cookie, '/api/processos')).corpo.processos.length, 4, papel);
      assert.equal((await get(api, cookie, `/api/vestigios/${noJatoba}`)).status, 200, papel);
    }
  });
});

test('vínculo vencido e vínculo revogado não dão acesso (404)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe, noJatoba } = await doisProcessos({ api, elenco });
    const instanteDoVencimento = new Date(api.relogio.agora + 10 * 60 * 1000);
    const vinculos = api.banco.unidade.vinculos;
    const conceder = (papel, processoId, validaAte = null) => vinculos.inserir({
      intervenienteId: elenco.id(papel), processoId, documento: { tipo: 'OFICIO', nome: 'oficio.pdf', tamanho: 3, sha256: 'd'.repeat(64) },
      validaAte, concedidoPorId: api.admin.id, concedidoEm: new Date(api.relogio.agora),
    });
    await conceder('juiz', PROCESSO_IPE, instanteDoVencimento);
    const revogado = await conceder('juiz', PROCESSO_JATOBA);
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}`)).status, 200);
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noJatoba}`)).status, 200);

    api.avancar(15 * 60 * 1000);
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}`)).status, 404, 'vencido');
    assert.deepEqual((await get(api, elenco.cookies.juiz, '/api/processos')).corpo.processos.map((p) => p.id), [PROCESSO_JATOBA]);

    await vinculos.revogar({ id: revogado, revogadoPorId: api.admin.id, em: new Date(api.relogio.agora) });
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noJatoba}`)).status, 404, 'revogado');
    assert.deepEqual((await get(api, elenco.cookies.juiz, '/api/vestigios')).corpo, { vestigios: [], total: 0, pagina: 1, limite: 20 });
  });
});

test('/integridade fora do vínculo é 404 SEM chamar o gateway; dentro do vínculo consulta o ledger', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe } = await doisProcessos({ api, elenco });
    const chamadasAoLedger = [];
    const lerAtivoOriginal = api.gateway.lerAtivo;
    api.gateway.lerAtivo = async (...argumentos) => { chamadasAoLedger.push(argumentos); return lerAtivoOriginal(...argumentos); };
    try {
      assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}/integridade`)).status, 404);
      assert.equal((await get(api, elenco.cookies.juiz, '/api/vestigios/999/integridade')).status, 404);
      assert.equal((await get(api, elenco.cookies.juiz, '/api/vestigios/abc/integridade')).status, 404);
      assert.deepEqual(chamadasAoLedger, [], 'o 404 não acorda o gateway');
      await elenco.vincular('juiz', [PROCESSO_IPE]);
      const resposta = await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}/integridade`);
      assert.deepEqual([resposta.status, resposta.corpo.integro], [200, true]);
      assert.equal(chamadasAoLedger.length, 1);
    } finally {
      api.gateway.lerAtivo = lerAtivoOriginal;
    }
  });
});

test('/pacote-verificacao: fora do vínculo é 404 antes da auditoria do pacote; dentro grava SÓ PACOTE_VERIFICACAO_EMITIDO', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe } = await doisProcessos({ api, elenco });
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}/pacote-verificacao`)).status, 404);
    assert.deepEqual(eventosDeAuditoria(api, 'PACOTE'), []);
    assert.equal(eventosDeAuditoria(api, 'CONSULTA_EXTERNA_NEGADA').length, 1);

    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const antes = api.banco.auditoria.eventos.length;
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${noIpe}/pacote-verificacao`)).status, 200);
    assert.deepEqual(api.banco.auditoria.eventos.slice(antes).map((e) => e.acao), ['PACOTE_VERIFICACAO_EMITIDO']);
  });
});

test('RN-T10: cada leitura de quem é sujeito a vínculo grava CONSULTA_EXTERNA (permitida) ou _NEGADA, com a entidade e o id', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe, noJatoba } = await doisProcessos({ api, elenco });
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const juiz = elenco.cookies.juiz;
    const registrar = async (caminho) => {
      const antes = api.banco.auditoria.eventos.length;
      await get(api, juiz, caminho);
      return api.banco.auditoria.eventos.slice(antes).map(({ acao, entidade, registroId, intervenienteId }) => ({ acao, entidade, registroId, intervenienteId }));
    };
    const eu = elenco.id('juiz');
    const evento = (acao, entidade, registroId = null) => [{ acao, entidade, registroId, intervenienteId: eu }];

    assert.deepEqual(await registrar('/api/processos'), evento('CONSULTA_EXTERNA', 'processos'));
    assert.deepEqual(await registrar('/api/vestigios'), evento('CONSULTA_EXTERNA', 'vestigios'));
    assert.deepEqual(await registrar('/api/arquivo'), evento('CONSULTA_EXTERNA', 'arquivo'));
    for (const sufixo of ['', '/laudos', '/linha-do-tempo', '/integridade']) {
      assert.deepEqual(await registrar(`/api/vestigios/${noIpe}${sufixo}`), evento('CONSULTA_EXTERNA', 'vestigio', noIpe), sufixo);
      assert.deepEqual(await registrar(`/api/vestigios/${noJatoba}${sufixo}`), evento('CONSULTA_EXTERNA_NEGADA', 'vestigio', noJatoba), sufixo);
      assert.deepEqual(await registrar(`/api/vestigios/999${sufixo}`), evento('CONSULTA_EXTERNA_NEGADA', 'vestigio', '999'), sufixo);
    }
    // Id malformado: tentativa negada com registro nulo (o id não é numérico).
    assert.deepEqual(await registrar('/api/vestigios/abc'), evento('CONSULTA_EXTERNA_NEGADA', 'vestigio', null));
    assert.deepEqual(await registrar('/api/vestigios/abc/integridade'), evento('CONSULTA_EXTERNA_NEGADA', 'vestigio', null));
  });
});

test('Admin, Central, Perito e Agente coletor não geram CONSULTA_EXTERNA nem sofrem escopo (regressão)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe, noJatoba } = await doisProcessos({ api, elenco });
    const armazenado = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const antes = api.banco.auditoria.eventos.length;
    for (const papel of SEM_VINCULO_ALGUM) {
      const cookie = elenco.cookies[papel];
      for (const alvo of [noIpe, noJatoba]) assert.equal((await get(api, cookie, `/api/vestigios/${alvo}`)).status, 200, papel);
      assert.equal((await get(api, cookie, '/api/vestigios')).corpo.vestigios.length, 3, papel);
      if (papel !== 'agente') {
        assert.equal((await get(api, cookie, '/api/arquivo')).corpo.total, 1, papel);
        assert.equal((await get(api, cookie, `/api/vestigios/${armazenado}/integridade`)).status, 200, papel);
        assert.equal((await get(api, cookie, `/api/vestigios/${noIpe}/linha-do-tempo`)).status, 200, papel);
      }
    }
    assert.deepEqual(api.banco.auditoria.eventos.slice(antes).filter((e) => e.acao.startsWith('CONSULTA_EXTERNA')), []);
    assert.equal((await get(api, elenco.cookies.agente, '/api/arquivo')).status, 403, 'o Agente coletor (sem cargo) continua sem Arquivo');
  });
});

test('se a gravação do log falha, a consulta falha com 500: sem rastro não há acesso (permitida ou negada)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { noIpe, noJatoba } = await doisProcessos({ api, elenco });
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    api.banco.falhas.auditoria = (evento) => evento.acao.startsWith('CONSULTA_EXTERNA');
    const juiz = elenco.cookies.juiz;
    for (const caminho of ['/api/processos', '/api/vestigios', '/api/arquivo', `/api/vestigios/${noIpe}`, `/api/vestigios/${noIpe}/integridade`, `/api/vestigios/${noJatoba}`, `/api/vestigios/${noJatoba}/linha-do-tempo`]) {
      const resposta = await get(api, juiz, caminho);
      assert.equal(resposta.status, 500, caminho);
      assert.equal(resposta.corpo.codigo, 'ERRO_INTERNO');
    }
    // Quem não é sujeito a vínculo não depende do log.
    assert.equal((await get(api, elenco.cookies.central, `/api/vestigios/${noJatoba}`)).status, 200);
  });
});

test('Delegado: cadastra só em procedimento vinculado (fora dele é o mesmo 400 do processo inexistente) e só age em vestígio vinculado', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    const delegado = elenco.cookies.delegado;
    const tentar = async (processoId) => {
      const resposta = await cadastrar(api, delegado, entradaDe({ processoId, lacre: `LAC-D-${processoId}` }));
      return [resposta.status, resposta.corpo.codigo, resposta.corpo.mensagem];
    };
    assert.deepEqual(await tentar(PROCESSO_IPE), [400, 'REQUISICAO_INVALIDA', 'Selecione um processo válido.']);
    assert.deepEqual(await tentar('999'), [400, 'REQUISICAO_INVALIDA', 'Selecione um processo válido.'], 'idêntico ao inexistente');
    assert.equal((await tentar(INQUERITO_AROEIRA))[0], 202);
    await api.drenar();
    assert.equal(api.banco.vestigios.linhas.length, 1);

    // O Agente coletor (sem cargo) cadastra em qualquer procedimento, como antes.
    assert.equal((await cadastrar(api, elenco.cookies.agente, entradaDe({ processoId: PROCESSO_IPE, lacre: 'LAC-AGENTE' }))).status, 202);
    await api.drenar();

    // Evento sobre vestígio fora do vínculo: 404 (antes de qualquer outra regra); o Perito, sem a ação, continua 403 antes da busca.
    const noIpe = api.banco.vestigios.linhas.find((v) => v.processoId === PROCESSO_IPE).id;
    const resposta = await enviar(api, delegado, noIpe, { tipo: 'transferir', destinoId: elenco.id('central') });
    assert.deepEqual([resposta.status, resposta.corpo.codigo], [404, 'VESTIGIO_NAO_ENCONTRADO']);
    const semAcao = await enviar(api, elenco.cookies.perito, '999', { tipo: 'revogarDeterminacao', justificativa: 'Revogação sem determinação.' });
    assert.deepEqual([semAcao.status, semAcao.corpo.codigo], [403, 'ACESSO_NEGADO']);
    assert.equal(eventosDeAuditoria(api, 'CONSULTA_EXTERNA_NEGADA').length, 1, 'a escrita negada também deixa rastro');
  });
});
