// Autoria: Lucas Barros Mota (2026)
// R-07 (revisão do Rodrigo, 09/12/2026): "dados não aparecem para a Defensoria Pública depois de cadastrar os vínculos". Percorre o
// fluxo completo SÓ por rotas HTTP, na pilha real em processo: o admin cria o usuário Externo/ADVOGADO da DPE (e outro da OAB), o usuário
// troca a senha provisória e entra; sem vínculo tudo é vazio e 404; o admin concede o vínculo pela API e o usuário passa a ver o
// procedimento em todas as consultas; vínculo com validade vence com o relógio; DPE e OAB se comportam de forma idêntica.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  PROCESSO_IPE, comElencoDeAcesso, cadastrarEm, armazenarEm, eventosDeAuditoria, get,
} = require('../suporte-teste/elencoDeAcesso');
const { SENHA_INICIAL, NOVA_SENHA } = require('../suporte-teste/cenarioDeVestigios');

const PROCESSO_BURITI = '3'; // PROCESSO sem nenhum vestígio no cenário
const UMA_HORA_MS = 60 * 60 * 1000;
const CONTEUDO_DA_PORTARIA = Buffer.from('Portaria sintética de designação da Defensoria Pública para atuar no procedimento.');
const SHA_DA_PORTARIA = crypto.createHash('sha256').update(CONTEUDO_DA_PORTARIA).digest('hex');
const PORTARIA = { tipo: 'PORTARIA', numero: '7/2026', nome: 'portaria-7-2026.pdf', tamanho: CONTEUDO_DA_PORTARIA.length, sha256: SHA_DA_PORTARIA };

/** O admin cria o defensor pela API; o defensor entra com a senha provisória e é obrigado a trocá-la antes de qualquer consulta. */
async function criarDefensor(api, cookieAdmin, { login, instituicao }) {
  const criado = await api.chamar('POST', '/api/usuarios', {
    corpo: { login, nome: `Defensor ${instituicao}`, senha: SENHA_INICIAL, perfil: 'externo', cargo: 'ADVOGADO', instituicao }, cookie: cookieAdmin,
  });
  assert.equal(criado.status, 202, criado.texto);
  await api.drenar();
  const cookie = await api.cookieDeEntrada(login, SENHA_INICIAL);
  const bloqueado = await get(api, cookie, '/api/vestigios');
  assert.deepEqual([bloqueado.status, bloqueado.corpo.codigo], [403, 'TROCA_SENHA_OBRIGATORIA'], 'a senha provisória exige troca antes de consultar');
  const troca = await api.chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: SENHA_INICIAL, novaSenha: NOVA_SENHA }, cookie });
  assert.equal(troca.status, 202, troca.texto);
  await api.drenar();
  return { id: criado.corpo.usuario.id, cookie: await api.cookieDeEntrada(login, NOVA_SENHA), instituicao, entrarDeNovo: () => api.cookieDeEntrada(login, NOVA_SENHA) };
}

async function conceder(api, cookieAdmin, usuarioId, processoId, validaAte) {
  const envio = await api.chamar('PUT', `/api/anexos/${SHA_DA_PORTARIA}`, { bruto: CONTEUDO_DA_PORTARIA, tipo: 'application/octet-stream', cookie: cookieAdmin });
  assert.ok(envio.status === 200 || envio.status === 201, envio.texto);
  return api.chamar('POST', `/api/usuarios/${usuarioId}/vinculos`, {
    corpo: { processoId, documento: PORTARIA, ...(validaAte ? { validaAte } : {}) }, cookie: cookieAdmin,
  });
}

const idsDe = (lista, chave) => lista.corpo[chave].map((item) => item.id).sort();

test('R-07: do cadastro do defensor (DPE ou OAB) ao vínculo, tudo aparece para os dois do mesmo modo e some quando o vínculo vence', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    const dpe = await criarDefensor(api, admin, { login: 'defensor-dpe', instituicao: 'DPE' });
    const oab = await criarDefensor(api, admin, { login: 'defensor-oab', instituicao: 'OAB' });
    const noIpeColetado = await cadastrarEm(api, elenco, PROCESSO_IPE);
    const noIpeArmazenado = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const doIpe = [noIpeColetado, noIpeArmazenado].sort();

    // Sem vínculo: nada aparece e o detalhe é 404 (RN22), sem aviso.
    for (const defensor of [dpe, oab]) {
      assert.deepEqual((await get(api, defensor.cookie, '/api/processos')).corpo.processos, [], defensor.instituicao);
      assert.deepEqual((await get(api, defensor.cookie, '/api/vestigios')).corpo.vestigios, [], defensor.instituicao);
      assert.equal((await get(api, defensor.cookie, '/api/arquivo')).corpo.total, 0, defensor.instituicao);
      assert.equal((await get(api, defensor.cookie, `/api/vestigios/${noIpeColetado}`)).status, 404, defensor.instituicao);
    }

    // Vínculo sem validade ao Ipê (2 vestígios, 1 Armazenado), concedido pela API.
    for (const defensor of [dpe, oab]) {
      const concedido = await conceder(api, admin, defensor.id, PROCESSO_IPE);
      assert.equal(concedido.status, 201, concedido.texto);
      assert.equal(concedido.corpo.vinculo.situacao, 'VIGENTE');
    }
    for (const defensor of [dpe, oab]) {
      const { cookie, instituicao } = defensor;
      assert.deepEqual(idsDe(await get(api, cookie, '/api/processos'), 'processos'), [PROCESSO_IPE], instituicao);
      assert.deepEqual(idsDe(await get(api, cookie, '/api/vestigios'), 'vestigios'), doIpe, instituicao);
      const arquivo = (await get(api, cookie, '/api/arquivo')).corpo;
      assert.deepEqual([arquivo.total, arquivo.itens.map((item) => item.id)], [1, [noIpeArmazenado]], instituicao);
      for (const sufixo of ['', '/linha-do-tempo', '/integridade', '/laudos']) {
        const resposta = await get(api, cookie, `/api/vestigios/${noIpeArmazenado}${sufixo}`);
        assert.equal(resposta.status, 200, `${instituicao} ${sufixo}: ${resposta.texto}`);
      }
      assert.equal((await get(api, cookie, `/api/vestigios/${noIpeArmazenado}/integridade`)).corpo.integro, true, instituicao);

      // Painel, movimentações e o que o relatório do procedimento consulta (lista por procedimento, comprovante e linha do tempo).
      const painel = (await get(api, cookie, '/api/painel')).corpo;
      assert.deepEqual([painel.porEstado.Coletado, painel.porEstado.Armazenado, painel.procedimentosVisiveis], [1, 1, 1], instituicao);
      const movimentacoes = (await get(api, cookie, '/api/movimentacoes')).corpo;
      assert.deepEqual([movimentacoes.total, new Set(movimentacoes.movimentacoes.map((m) => m.vestigioId))], [2, new Set([noIpeArmazenado])], `${instituicao}: transferir e receber do armazenado`);
      assert.deepEqual(idsDe(await get(api, cookie, `/api/vestigios?processoId=${PROCESSO_IPE}`), 'vestigios'), doIpe, instituicao);
      for (const id of doIpe) assert.equal((await get(api, cookie, `/api/vestigios/${id}/linha-do-tempo`)).status, 200, `${instituicao} linha do tempo ${id}`);
    }

    // O cartão "Seus vínculos": o procedimento do Ipê, vigente, com os 2 vestígios.
    for (const defensor of [dpe, oab]) {
      const { vinculos } = (await get(api, defensor.cookie, '/api/meus-vinculos')).corpo;
      assert.deepEqual(vinculos.map((v) => [v.processo.id, v.situacao, v.vestigios]), [[PROCESSO_IPE, 'VIGENTE', 2]], defensor.instituicao);
    }

    // Cada consulta de quem é sujeito a vínculo deixa um CONSULTA_EXTERNA na trilha.
    const consultas = eventosDeAuditoria(api, 'CONSULTA_EXTERNA');
    assert.ok(consultas.some((e) => e.intervenienteId === dpe.id && e.entidade === 'vestigios'));
    assert.ok(consultas.some((e) => e.intervenienteId === oab.id && e.entidade === 'arquivo'));

    // Vínculo com validade (+1h) a um procedimento SEM vestígio: o procedimento aparece e as listas de vestígio continuam as do Ipê.
    const validaAte = new Date(api.relogio.agora + UMA_HORA_MS).toISOString();
    assert.equal((await conceder(api, admin, dpe.id, PROCESSO_BURITI, validaAte)).status, 201);
    assert.deepEqual(idsDe(await get(api, dpe.cookie, '/api/processos'), 'processos'), [PROCESSO_IPE, PROCESSO_BURITI].sort());
    assert.deepEqual(idsDe(await get(api, dpe.cookie, '/api/vestigios'), 'vestigios'), doIpe);
    const comBuriti = (await get(api, dpe.cookie, '/api/meus-vinculos')).corpo.vinculos.find((v) => v.processo.id === PROCESSO_BURITI);
    assert.deepEqual([comBuriti.situacao, comBuriti.vestigios, comBuriti.validaAte], ['VIGENTE', 0, validaAte], 'a tela explica a lista vazia: o procedimento não tem vestígios');

    // O relógio avança além da validade: o vínculo vence e o procedimento sai, o do Ipê (sem validade) segue.
    api.avancar(2 * UMA_HORA_MS);
    // A sessão ociosa expira em 30 minutos: o defensor entra de novo (o vínculo, não a sessão, é o que se mede aqui).
    for (const defensor of [dpe, oab]) defensor.cookie = await defensor.entrarDeNovo();
    assert.deepEqual(idsDe(await get(api, dpe.cookie, '/api/processos'), 'processos'), [PROCESSO_IPE]);
    assert.deepEqual(idsDe(await get(api, oab.cookie, '/api/processos'), 'processos'), [PROCESSO_IPE]);
    const vencido = (await get(api, dpe.cookie, '/api/meus-vinculos')).corpo.vinculos.find((v) => v.processo.id === PROCESSO_BURITI);
    assert.deepEqual([vencido.situacao, vencido.vestigios, vencido.validaAte], ['VENCIDO', null, validaAte], 'o vencido continua listado, com a data');

    // Validade já passada não é aceita ao conceder.
    const passada = new Date(api.relogio.agora - UMA_HORA_MS).toISOString();
    const recusada = await conceder(api, await api.cookieDeEntrada(), oab.id, PROCESSO_BURITI, passada);
    assert.deepEqual([recusada.status, recusada.corpo.codigo], [400, 'REQUISICAO_INVALIDA']);
  });
});
