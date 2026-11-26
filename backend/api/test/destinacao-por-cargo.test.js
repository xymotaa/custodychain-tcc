// Autoria: Lucas Barros Mota (2026)
// Quem DETERMINA, EXECUTA e REVOGA a destinação, conforme o cargo e o tipo do procedimento (Res. 478 do CNJ). Pilha real: o
// chaincode confere o perfil (EXTERNO ou COLETOR) e a API, o cargo. Confirmado em 25/11 (Rodrigo): o juiz determina qualquer tipo
// em qualquer procedimento; o delegado só a devolução ao interessado e só em INQUÉRITO (PIC e notícia de fato não contam);
// o MP, a defesa e o agente coletor nunca determinam.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PROCESSO_IPE, PROCESSO_JATOBA, INQUERITO_AROEIRA, ANEXO_DA_DECISAO, comElencoDeAcesso, armazenarEm, determinarDestinacao, executarDestinacao, enviarDecisao,
  pedidoDeDeterminacao, pedidoDeEncerramento, get, enviar, executar,
} = require('../suporte-teste/elencoDeAcesso');
const {
  podeDecidirDestinacao, TIPOS_DE_DESTINACAO, TIPOS_QUE_O_DELEGADO_DETERMINA, TIPO_DE_DESTINACAO_ANTERIOR, TIPOS_DE_PROCEDIMENTO,
  MENSAGEM_DO_DELEGADO_NO_INQUERITO, MENSAGEM_FORA_DO_INQUERITO, podeRevogarDeterminacao,
} = require('../src/domain/destinacao');
const { CARGOS } = require('../src/domain/cargos');
const { ativoNoLedger } = require('../suporte-teste/cenarioDeVestigios');

const JUSTIFICATIVA = 'A decisão anexada não cobre este material.';
const revogar = (api, cookie, vestigioId) => enviar(api, cookie, vestigioId, { tipo: 'revogarDeterminacao', justificativa: JUSTIFICATIVA });
const resumo = (resposta) => [resposta.status, resposta.corpo.codigo];
const vestigioDe = async (api, cookie, vestigioId) => (await get(api, cookie, `/api/vestigios/${vestigioId}`)).corpo.vestigio;

test('domínio: a matriz cargo x procedimento x tipo (juiz determina tudo; delegado só devolução e só em inquérito; PIC e notícia de fato não são inquérito)', () => {
  const todosOsTipos = [...TIPOS_DE_DESTINACAO, TIPO_DE_DESTINACAO_ANTERIOR];
  assert.deepEqual(Object.keys(TIPOS_DE_PROCEDIMENTO), ['INQUERITO', 'PROCESSO', 'PIC', 'NOTICIA_DE_FATO']);
  for (const procedimentoTipo of Object.values(TIPOS_DE_PROCEDIMENTO)) {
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
  assert.deepEqual(podeDecidirDestinacao({ cargo: CARGOS.DELEGADO, procedimentoTipo: 'PIC', tipoDestinacao: 'DEVOLUCAO_INTERESSADO' }), { permitido: false, mensagem: MENSAGEM_FORA_DO_INQUERITO });
});

test('domínio da revogação: o juiz revoga qualquer determinação; o delegado só a própria; os demais cargos nunca', () => {
  const doJuiz = { id: '10', cargo: CARGOS.JUIZ };
  const doDelegado = { id: '20', cargo: CARGOS.DELEGADO };
  assert.equal(podeRevogarDeterminacao({ ator: doJuiz, determinante: doDelegado }).permitido, true);
  assert.equal(podeRevogarDeterminacao({ ator: doJuiz, determinante: doJuiz }).permitido, true);
  assert.equal(podeRevogarDeterminacao({ ator: doDelegado, determinante: doDelegado }).permitido, true);
  assert.match(podeRevogarDeterminacao({ ator: doDelegado, determinante: doJuiz }).mensagem, /determinada pelo magistrado/);
  assert.match(podeRevogarDeterminacao({ ator: doDelegado, determinante: { id: '21', cargo: CARGOS.DELEGADO } }).mensagem, /que ele mesmo determinou/);
  assert.equal(podeRevogarDeterminacao({ ator: doDelegado, determinante: null }).permitido, false, 'sem determinante: só o magistrado');
  for (const cargo of [CARGOS.MINISTERIO_PUBLICO, CARGOS.ADVOGADO, undefined, null]) {
    assert.equal(podeRevogarDeterminacao({ ator: { id: '20', cargo }, determinante: { id: '20', cargo } }).permitido, false, `${cargo}`);
  }
});

test('revogação: o Juiz revoga a determinação do Delegado; o Delegado revoga a própria, mas NUNCA a do Juiz (403 com mensagem clara)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    await elenco.vincular('juiz', [INQUERITO_AROEIRA]);
    const doDelegado = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await determinarDestinacao({ api, elenco }, doDelegado, { papel: 'delegado' });
    await executar(api, elenco.cookies.juiz, doDelegado, { tipo: 'revogarDeterminacao', justificativa: JUSTIFICATIVA });
    assert.equal((await vestigioDe(api, elenco.cookies.juiz, doDelegado)).destinacao, null, 'o juiz revogou a determinação do delegado');

    const doJuiz = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await determinarDestinacao({ api, elenco }, doJuiz, { papel: 'juiz', tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    const negada = await revogar(api, elenco.cookies.delegado, doJuiz);
    assert.deepEqual(resumo(negada), [403, 'CARGO_SEM_PERMISSAO']);
    assert.equal(negada.corpo.mensagem, 'Esta destinação foi determinada pelo magistrado: o delegado não pode revogá-la.');
    assert.equal((await vestigioDe(api, elenco.cookies.administrador, doJuiz)).destinacao.situacao, 'DETERMINADA', 'nada mudou');
    await executar(api, elenco.cookies.juiz, doJuiz, { tipo: 'revogarDeterminacao', justificativa: JUSTIFICATIVA });
    assert.equal((await vestigioDe(api, elenco.cookies.juiz, doJuiz)).destinacao, null, 'o juiz revoga a própria');
  });
});

test('inquérito: o Delegado determina a devolução ao interessado e a Central executa; os dados do encerramento ficam só no MySQL', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'delegado', observacao: 'Retirada pelo proprietário, texto que não vai ao ledger' });

    const determinado = await vestigioDe(api, elenco.cookies.delegado, vestigioId);
    assert.deepEqual(
      [determinado.procedimentoTipo, determinado.estado, determinado.destinacao.situacao, determinado.destinacao.executadaEm, determinado.destinacao.determinante.cargo],
      ['INQUERITO', 'Armazenado', 'DETERMINADA', null, 'DELEGADO'],
    );

    await executarDestinacao({ api, elenco }, vestigioId);
    const vestigio = await vestigioDe(api, elenco.cookies.delegado, vestigioId);
    assert.equal(vestigio.estado, 'Descartado');
    assert.deepEqual([vestigio.destinacao.numeroDocumentoEncerramento, vestigio.destinacao.localDestinacao, vestigio.destinacao.situacao],
      ['TERMO-2026/42', 'Balcão de entregas da Central', 'EXECUTADA']);
    assert.equal(vestigio.destinacao.anexo.sha256, ANEXO_DA_DECISAO.sha256);

    const assetRef = api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef;
    const ativo = await ativoNoLedger(api, assetRef);
    assert.equal(ativo.destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
    const noLedger = JSON.stringify([ativo, await api.ledger.avaliar('HistoricoDoAtivo', assetRef)]);
    for (const texto of ['TERMO-2026/42', 'Balcão de entregas', 'proprietário', 'DEC-2026/42']) assert.ok(!noLedger.includes(texto), `ledger não contém "${texto}"`);
    assert.equal((await api.chamar('GET', `/api/vestigios/${vestigioId}/integridade`, { cookie: elenco.cookies.administrador })).corpo.integro, true);
  });
});

test('inquérito: o Delegado NÃO determina os outros tipos (403 CARGO_SEM_PERMISSAO com a mensagem do inquérito); o Juiz determina', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    await elenco.vincular('juiz', [INQUERITO_AROEIRA]);
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await enviarDecisao(api, elenco.cookies.delegado);
    const resposta = await enviar(api, elenco.cookies.delegado, vestigioId, pedidoDeDeterminacao({ tipoDestinacao: 'DESCARTE' }));
    assert.deepEqual(resumo(resposta), [403, 'CARGO_SEM_PERMISSAO']);
    assert.equal(resposta.corpo.mensagem, MENSAGEM_DO_DELEGADO_NO_INQUERITO);
    assert.equal((await vestigioDe(api, elenco.cookies.administrador, vestigioId)).destinacao, null, 'nada foi gravado');

    await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'juiz', tipoDestinacao: 'DESCARTE' });
    await executarDestinacao({ api, elenco }, vestigioId);
    assert.equal((await vestigioDe(api, elenco.cookies.administrador, vestigioId)).estado, 'Descartado');
  });
});

test('processo judicial: o Delegado vinculado não determina nem a devolução (403); o Juiz determina qualquer tipo e a revogação segue a mesma regra', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [PROCESSO_IPE]);
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const vestigioId = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    await enviarDecisao(api, elenco.cookies.delegado);
    const resposta = await enviar(api, elenco.cookies.delegado, vestigioId, pedidoDeDeterminacao());
    assert.deepEqual(resumo(resposta), [403, 'CARGO_SEM_PERMISSAO']);
    assert.equal(resposta.corpo.mensagem, MENSAGEM_FORA_DO_INQUERITO);

    await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'juiz', tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    assert.deepEqual(resumo(await revogar(api, elenco.cookies.delegado, vestigioId)), [403, 'CARGO_SEM_PERMISSAO'], 'em processo o Delegado não revoga');
    await executar(api, elenco.cookies.juiz, vestigioId, { tipo: 'revogarDeterminacao', justificativa: JUSTIFICATIVA });
    assert.equal((await vestigioDe(api, elenco.cookies.juiz, vestigioId)).destinacao, null);
  });
});

test('PIC e notícia de fato: o Delegado vinculado não determina (não são inquérito); o Juiz determina; o MP nunca', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const [, jatoba, buriti] = api.banco.vestigios.processos;
    Object.assign(jatoba, { tipo: 'PIC' });
    Object.assign(buriti, { tipo: 'NOTICIA_DE_FATO' });
    const procedimentos = [['PIC', PROCESSO_JATOBA], ['NOTICIA_DE_FATO', '3']];
    for (const papel of ['delegado', 'juiz', 'mp']) await elenco.vincular(papel, procedimentos.map(([, id]) => id));
    for (const [tipo, procedimentoId] of procedimentos) {
      const vestigioId = await armazenarEm({ api, elenco }, procedimentoId);
      assert.equal((await vestigioDe(api, elenco.cookies.juiz, vestigioId)).procedimentoTipo, tipo);
      await enviarDecisao(api, elenco.cookies.delegado);
      for (const papel of ['delegado', 'mp']) {
        const resposta = await enviar(api, elenco.cookies[papel], vestigioId, pedidoDeDeterminacao());
        assert.deepEqual(resumo(resposta), [403, 'CARGO_SEM_PERMISSAO'], `${papel} ${tipo}`);
      }
      await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'juiz', tipoDestinacao: 'DESCARTE' });
      await executarDestinacao({ api, elenco }, vestigioId);
      assert.equal((await vestigioDe(api, elenco.cookies.juiz, vestigioId)).estado, 'Descartado', tipo);
    }
  });
});

test('MP, Defesa e Agente coletor nunca determinam nem revogam: 403 CARGO_SEM_PERMISSAO (inquérito e processo), sem mudar nada', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    for (const papel of ['mp', 'defesa', 'juiz']) await elenco.vincular(papel, [PROCESSO_IPE, INQUERITO_AROEIRA]);
    const noProcesso = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const noInquerito = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    for (const papel of ['mp', 'defesa', 'agente']) await enviarDecisao(api, elenco.cookies[papel]);
    for (const papel of ['mp', 'defesa', 'agente']) {
      for (const vestigioId of [noProcesso, noInquerito]) {
        assert.deepEqual(resumo(await enviar(api, elenco.cookies[papel], vestigioId, pedidoDeDeterminacao())), [403, 'CARGO_SEM_PERMISSAO'], `${papel} ${vestigioId} determinar`);
      }
    }
    for (const vestigioId of [noProcesso, noInquerito]) {
      await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'juiz', tipoDestinacao: 'DESCARTE' });
    }
    for (const papel of ['mp', 'defesa', 'agente']) {
      for (const vestigioId of [noProcesso, noInquerito]) {
        assert.deepEqual(resumo(await revogar(api, elenco.cookies[papel], vestigioId)), [403, 'CARGO_SEM_PERMISSAO'], `${papel} ${vestigioId} revogar`);
      }
    }
    for (const vestigioId of [noProcesso, noInquerito]) {
      assert.equal((await vestigioDe(api, elenco.cookies.administrador, vestigioId)).destinacao.situacao, 'DETERMINADA');
    }
    // MP e Defesa consultam: a destinação é visível (a tela só esconde os botões).
    assert.equal((await vestigioDe(api, elenco.cookies.mp, noInquerito)).destinacao.situacao, 'DETERMINADA');
  });
});

test('perfil sem a ação é 403 ACESSO_NEGADO antes da busca; quem determina mas não tem vínculo recebe 404; Admin, Perito e Central não determinam', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    for (const papel of ['administrador', 'perito', 'central']) {
      for (const alvo of [vestigioId, '999']) {
        assert.deepEqual(resumo(await enviar(api, elenco.cookies[papel], alvo, pedidoDeDeterminacao())), [403, 'ACESSO_NEGADO'], `${papel} ${alvo}`);
      }
    }
    for (const papel of ['juiz', 'delegado']) {
      assert.deepEqual(resumo(await enviar(api, elenco.cookies[papel], vestigioId, pedidoDeDeterminacao())), [404, 'VESTIGIO_NAO_ENCONTRADO'], `${papel} sem vínculo`);
      assert.deepEqual(resumo(await revogar(api, elenco.cookies[papel], vestigioId)), [404, 'VESTIGIO_NAO_ENCONTRADO'], `${papel} sem vínculo revogando`);
    }
    // O Delegado não executa (só a Central), mesmo vinculado.
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    assert.deepEqual(resumo(await enviar(api, elenco.cookies.delegado, vestigioId, pedidoDeEncerramento())), [403, 'ACESSO_NEGADO']);
  });
});

test('RN16 com o Delegado: ele determinou, então não executa; a Central executa e quem revogou não deixa execução pendente', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('delegado', [INQUERITO_AROEIRA]);
    const vestigioId = await armazenarEm({ api, elenco }, INQUERITO_AROEIRA);
    await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'delegado' });
    await executar(api, elenco.cookies.delegado, vestigioId, { tipo: 'revogarDeterminacao', justificativa: JUSTIFICATIVA });
    assert.deepEqual(resumo(await enviar(api, elenco.cookies.central, vestigioId, pedidoDeEncerramento())), [409, 'DESTINACAO_INEXISTENTE']);
    assert.deepEqual(resumo(await revogar(api, elenco.cookies.delegado, vestigioId)), [409, 'DESTINACAO_INEXISTENTE'], 'quem determina e não há determinação recebe o erro da ausência');
    assert.equal((await vestigioDe(api, elenco.cookies.central, vestigioId)).destinacao, null);
  });
});

test('determinação: GUARDA_CONTRAPROVA é 400 (etapa 2), RESTITUICAO só vale para registros antigos e OUTROS exige observação', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const vestigioId = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    await enviarDecisao(api, elenco.cookies.juiz);
    const pedir = async (extras) => {
      const resposta = await enviar(api, elenco.cookies.juiz, vestigioId, pedidoDeDeterminacao(extras));
      return [resposta.status, resposta.corpo.codigo, resposta.corpo.mensagem];
    };
    assert.deepEqual(await pedir({ tipoDestinacao: 'GUARDA_CONTRAPROVA' }), [400, 'REQUISICAO_INVALIDA', 'A guarda da contraprova está disponível na etapa 2.']);
    assert.equal((await pedir({ tipoDestinacao: 'RESTITUICAO' }))[0], 400);
    assert.equal((await pedir({ tipoDestinacao: 'INCINERAR' }))[0], 400);
    assert.equal((await pedir({ tipoDestinacao: 'OUTROS' }))[0], 400, 'OUTROS sem observação');
    assert.equal(api.banco.custodia.descartes.length, 0, 'nenhuma tentativa inválida gravou');
    assert.equal((await pedir({ tipoDestinacao: 'OUTROS', observacao: 'Entrega à instituição de ensino, conforme o termo.' }))[0], 202);
  });
});

test('cada tipo da Res. 478 vai ao ledger como código e leva o vestígio a Descartado', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    for (const tipoDestinacao of ['TRANSFERENCIA_DEFINITIVA', 'ANALISE_DESTRUTIVA', 'DESCARTE']) {
      const vestigioId = await armazenarEm({ api, elenco }, PROCESSO_IPE);
      await determinarDestinacao({ api, elenco }, vestigioId, { papel: 'juiz', tipoDestinacao });
      await executarDestinacao({ api, elenco }, vestigioId);
      const ativo = await ativoNoLedger(api, api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef);
      assert.deepEqual([ativo.estado, ativo.destinacao.tipo], ['Descartado', tipoDestinacao]);
    }
  });
});
