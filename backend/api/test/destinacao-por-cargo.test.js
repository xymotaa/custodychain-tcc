// Autoria: Lucas Barros Mota (2026)
// F7 e decisão por CARGO: tipos da Res. 478, dados do encerramento (só no MySQL) e quem decide cada tipo conforme o cargo e o
// tipo do procedimento (inquérito ou processo). Pilha real: o chaincode confere o perfil (EXTERNO ou COLETOR) e a API, o cargo.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PROCESSO_IPE, INQUERITO_AROEIRA, ANEXO_DA_DECISAO, comElencoDeAcesso, armazenarEm, solicitarDestinacao, enviarDecisao, pedidoDeDestinacao,
  get, enviar, executar,
} = require('../suporte-teste/elencoDeAcesso');
const { podeDecidirDestinacao, TIPOS_DE_DESTINACAO, TIPOS_QUE_O_DELEGADO_DETERMINA, TIPO_DE_DESTINACAO_ANTERIOR } = require('../src/domain/destinacao');
const { CARGOS } = require('../src/domain/cargos');
const { ativoNoLedger } = require('../suporte-teste/cenarioDeVestigios');

const MENSAGEM_DO_DELEGADO_NO_INQUERITO = 'No inquérito, o delegado só determina: devolução ao interessado.';
const decidir = (api, cookie, vestigioId, tipo = 'aprovarDestinacao') => enviar(api, cookie, vestigioId, tipo === 'recusarDestinacao'
  ? { tipo, justificativa: 'A decisão anexada não cobre este material.' } : { tipo });
const resumo = (resposta) => [resposta.status, resposta.corpo.codigo];

test('domínio: a matriz cargo x procedimento x tipo de destinação (juiz decide tudo; delegado só devolução, só em inquérito)', () => {
  const todosOsTipos = [...TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR];
  for (const procedimentoTipo of ['INQUERITO', 'PROCESSO']) {
    for (const tipoDestinacao of todosOsTipos) {
      const rotulo = `${procedimentoTipo} ${tipoDestinacao}`;
      assert.equal(podeDecidirDestinacao({ cargo: CARGOS.JUIZ, procedimentoTipo, tipoDestinacao }).permitido, true, `juiz ${rotulo}`);
      const delegado = podeDecidirDestinacao({ cargo: CARGOS.DELEGADO, procedimentoTipo, tipoDestinacao });
      assert.equal(delegado.permitido, procedimentoTipo === 'INQUERITO' && TIPOS_QUE_O_DELEGADO_DETERMINA.includes(tipoDestinacao), `delegado ${rotulo}`);
      for (const cargo of [CARGOS.MINISTERIO_PUBLICO, CARGOS.ADVOGADO, undefined, null]) {
        assert.equal(podeDecidirDestinacao({ cargo, procedimentoTipo, tipoDestinacao }).permitido, false, `${cargo} ${rotulo}`);
      }
    }
  }
  assert.deepEqual(TIPOS_QUE_O_DELEGADO_DETERMINA, ['DEVOLUCAO_INTERESSADO']);
  assert.deepEqual(podeDecidirDestinacao({ cargo: CARGOS.DELEGADO, procedimentoTipo: 'INQUERITO', tipoDestinacao: 'DESCARTE' }), { permitido: false, mensagem: MENSAGEM_DO_DELEGADO_NO_INQUERITO });
});

test('inquérito: o Delegado aprova a devolução ao interessado e o vestígio vai a Descartado, com os dados do encerramento só no MySQL', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await solicitarDestinacao({ api, elenco }, vestigioId, { observacao: 'Retirada pelo proprietário, texto que não vai ao ledger' });

    const pendente = (await get(api, elenco.cookies.delegado, `/api/vestigios/${vestigioId}`)).corpo.vestigio;
    assert.deepEqual([pendente.procedimentoTipo, pendente.estado, pendente.destinacao.situacao, pendente.destinacao.executadaEm], ['INQUERITO', 'Armazenado', 'SOLICITADA', null]);

    await executar(api, elenco.cookies.delegado, vestigioId, { tipo: 'aprovarDestinacao' });
    const { vestigio } = (await get(api, elenco.cookies.delegado, `/api/vestigios/${vestigioId}`)).corpo;
    assert.equal(vestigio.estado, 'Descartado');
    assert.deepEqual(
      { ...vestigio.destinacao, id: undefined, anexo: undefined, solicitanteId: undefined, executadaEm: typeof vestigio.destinacao.executadaEm },
      {
        id: undefined, tipo: 'DEVOLUCAO_INTERESSADO', situacao: 'APROVADA', observacao: 'Retirada pelo proprietário, texto que não vai ao ledger',
        solicitanteId: undefined, anexo: undefined, executadaEm: 'string', numeroDocumentoEncerramento: 'TERMO-2026/42', localDestinacao: 'Balcão de entregas da Central',
        responsavel: { nome: 'Carlos Central', perfil: 'central', matricula: null },
      },
    );
    assert.equal(vestigio.destinacao.anexo.sha256, ANEXO_DA_DECISAO.sha256);

    // Ao ledger só vai o código do tipo e os hashes; nada do encerramento.
    const ativo = await ativoNoLedger(api, api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef);
    assert.equal(ativo.destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
    const noLedger = JSON.stringify([ativo, await api.ledger.avaliar('HistoricoDoAtivo', ativo.assetRef ?? api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef)]);
    for (const texto of ['TERMO-2026/42', 'Balcão de entregas', 'proprietário']) assert.ok(!noLedger.includes(texto), `ledger não contém "${texto}"`);
    assert.equal((await api.chamar('GET', `/api/vestigios/${vestigioId}/integridade`, { cookie: elenco.cookies.administrador })).corpo.integro, true);
  });
});

test('inquérito: o Delegado NÃO decide os outros tipos (403 CARGO_SEM_PERMISSAO com a mensagem do inquérito); o Juiz decide', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    await elenco.vincular('juiz', [INQUERITO_AROEIRA]);
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await solicitarDestinacao({ api, elenco }, vestigioId, { tipoDestinacao: 'DESCARTE' });
    for (const tipo of ['aprovarDestinacao', 'recusarDestinacao']) {
      const resposta = await decidir(api, elenco.cookies.delegado, vestigioId, tipo);
      assert.deepEqual(resumo(resposta), [403, 'CARGO_SEM_PERMISSAO'], tipo);
      assert.equal(resposta.corpo.mensagem, MENSAGEM_DO_DELEGADO_NO_INQUERITO);
    }
    assert.equal((await get(api, elenco.cookies.administrador, `/api/vestigios/${vestigioId}`)).corpo.vestigio.destinacao.situacao, 'SOLICITADA');
    await executar(api, elenco.cookies.juiz, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.equal((await get(api, elenco.cookies.administrador, `/api/vestigios/${vestigioId}`)).corpo.vestigio.estado, 'Descartado');
  });
});

test('processo judicial: o Delegado vinculado não decide nem a devolução (403); o Juiz decide qualquer tipo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [PROCESSO_IPE]);
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const vestigioId = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    await solicitarDestinacao({ api, elenco }, vestigioId, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    const resposta = await decidir(api, elenco.cookies.delegado, vestigioId);
    assert.deepEqual(resumo(resposta), [403, 'CARGO_SEM_PERMISSAO']);
    assert.equal(resposta.corpo.mensagem, 'Em processo judicial, a destinação é decidida pelo magistrado.');
    await executar(api, elenco.cookies.juiz, vestigioId, { tipo: 'recusarDestinacao', justificativa: 'A decisão anexada não cobre este material.' });
    assert.equal((await get(api, elenco.cookies.juiz, `/api/vestigios/${vestigioId}`)).corpo.vestigio.destinacao, null);
  });
});

test('MP, Defesa e Agente coletor nunca decidem: 403 CARGO_SEM_PERMISSAO (inquérito e processo), sem mudar nada', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    for (const papel of ['mp', 'defesa']) await elenco.vincular(papel, [PROCESSO_IPE, INQUERITO_AROEIRA]);
    const noProcesso = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const noInquerito = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    for (const vestigioId of [noProcesso, noInquerito]) await solicitarDestinacao({ api, elenco }, vestigioId);
    for (const papel of ['mp', 'defesa', 'agente']) {
      for (const vestigioId of [noProcesso, noInquerito]) {
        for (const tipo of ['aprovarDestinacao', 'recusarDestinacao']) {
          assert.deepEqual(resumo(await decidir(api, elenco.cookies[papel], vestigioId, tipo)), [403, 'CARGO_SEM_PERMISSAO'], `${papel} ${vestigioId} ${tipo}`);
        }
      }
    }
    for (const vestigioId of [noProcesso, noInquerito]) {
      assert.equal((await get(api, elenco.cookies.administrador, `/api/vestigios/${vestigioId}`)).corpo.vestigio.destinacao.situacao, 'SOLICITADA');
    }
    // MP e Defesa consultam: a decisão é visível (a tela só esconde os botões).
    assert.equal((await get(api, elenco.cookies.mp, `/api/vestigios/${noInquerito}`)).corpo.vestigio.destinacao.situacao, 'SOLICITADA');
  });
});

test('perfil sem a ação é 403 ACESSO_NEGADO antes da busca; quem decide mas não tem vínculo recebe 404; Admin, Perito e Central não decidem', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await solicitarDestinacao({ api, elenco }, vestigioId);
    for (const papel of ['administrador', 'perito', 'central']) {
      for (const alvo of [vestigioId, '999']) assert.deepEqual(resumo(await decidir(api, elenco.cookies[papel], alvo)), [403, 'ACESSO_NEGADO'], `${papel} ${alvo}`);
    }
    for (const papel of ['juiz', 'delegado']) {
      assert.deepEqual(resumo(await decidir(api, elenco.cookies[papel], vestigioId)), [404, 'VESTIGIO_NAO_ENCONTRADO'], `${papel} sem vínculo`);
    }
    // O Delegado não solicita (só a Central), mesmo vinculado.
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    await enviarDecisao(api, elenco.cookies.agente);
    assert.deepEqual(resumo(await enviar(api, elenco.cookies.delegado, vestigioId, pedidoDeDestinacao())), [403, 'ACESSO_NEGADO']);
  });
});

test('RN16 com o Delegado: a solicitação é da Central; quem a respondeu não a responde de novo e a pendência some', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await solicitarDestinacao({ api, elenco }, vestigioId);
    await executar(api, elenco.cookies.delegado, vestigioId, { tipo: 'recusarDestinacao', justificativa: 'A decisão anexada não cobre este material.' });
    assert.deepEqual(resumo(await decidir(api, elenco.cookies.delegado, vestigioId)), [409, 'DESTINACAO_INEXISTENTE']);
    assert.equal((await get(api, elenco.cookies.central, `/api/vestigios/${vestigioId}`)).corpo.vestigio.destinacao, null);
  });
});

test('solicitação: GUARDA_CONTRAPROVA é 400 (etapa 2), RESTITUICAO só vale para registros antigos, OUTROS exige observação e o encerramento é obrigatório', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const vestigioId = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    await enviarDecisao(api, elenco.cookies.central);
    const pedir = async (extras) => {
      const resposta = await enviar(api, elenco.cookies.central, vestigioId, pedidoDeDestinacao(extras));
      return [resposta.status, resposta.corpo.codigo, resposta.corpo.mensagem];
    };
    assert.deepEqual(await pedir({ tipoDestinacao: 'GUARDA_CONTRAPROVA' }), [400, 'REQUISICAO_INVALIDA', 'A guarda da contraprova está disponível na etapa 2.']);
    assert.equal((await pedir({ tipoDestinacao: 'RESTITUICAO' }))[0], 400);
    assert.equal((await pedir({ tipoDestinacao: 'INCINERAR' }))[0], 400);
    assert.equal((await pedir({ tipoDestinacao: 'OUTROS' }))[0], 400, 'OUTROS sem observação');
    assert.equal((await pedir({ tipoDestinacao: 'OUTROS', observacao: '   ' }))[0], 400);
    assert.equal((await pedir({ numeroDocumentoEncerramento: undefined }))[0], 400);
    assert.equal((await pedir({ numeroDocumentoEncerramento: 'N'.repeat(61) }))[0], 400);
    assert.equal((await pedir({ localDestinacao: '  ' }))[0], 400);
    assert.equal((await pedir({ localDestinacao: 'L'.repeat(201) }))[0], 400);
    assert.equal(api.banco.custodia.descartes.length, 0, 'nenhuma tentativa inválida gravou');
    assert.equal((await pedir({ tipoDestinacao: 'OUTROS', observacao: 'Entrega à instituição de ensino, conforme o termo.' }))[0], 202);
  });
});

test('cada tipo da Res. 478 vai ao ledger como código e leva o vestígio a Descartado', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    for (const tipoDestinacao of ['TRANSFERENCIA_DEFINITIVA', 'ANALISE_DESTRUTIVA', 'DESCARTE']) {
      const vestigioId = await armazenarEm({ api, elenco }, PROCESSO_IPE);
      await solicitarDestinacao({ api, elenco }, vestigioId, { tipoDestinacao });
      await executar(api, elenco.cookies.juiz, vestigioId, { tipo: 'aprovarDestinacao' });
      const ativo = await ativoNoLedger(api, api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef);
      assert.deepEqual([ativo.estado, ativo.destinacao.tipo], ['Descartado', tipoDestinacao]);
    }
  });
});
