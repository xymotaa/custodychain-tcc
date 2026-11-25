// Autoria: Lucas Barros Mota (2026)
// T-10 no backend: GET/POST /api/usuarios (RN07, 202, outbox, retomada) sobre wallet, gateway e banco FALSOS.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi } = require('../suporte-teste/falsos');

const SENHA_INICIAL = 'senha-inicial-12';
const NOVO = { login: 'central', nome: 'Carla Central', perfil: 'central', senha: SENHA_INICIAL };

const comApi = async (opcoes, corpo) => {
  const api = await iniciarApi(opcoes);
  try { await corpo(api); } finally { await api.fechar(); }
};

const criar = (api, cookie, dados = NOVO) => api.chamar('POST', '/api/usuarios', { corpo: dados, cookie });
const operacoesDe = (api, login) => {
  const usuario = [...api.repositorio.usuarios.values()].find((u) => u.login === login);
  return api.banco.ledger.linhas.filter((linha) => linha.registroOrigemId === usuario?.id);
};
const estados = (api, login) => operacoesDe(api, login).map((linha) => linha.estado);
const usuarioDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login);

/** Roda a outbox avançando o relógio em passos curtos (respeita o backoff) até a condição ser verdadeira. */
async function drenarAte(api, condicao, { passoMs = 5000, maximo = 30 } = {}) {
  for (let i = 0; i < maximo && !condicao(); i += 1) {
    await api.drenar();
    if (!condicao()) api.avancar(passoMs);
  }
  assert.ok(condicao(), 'a condição não foi atingida');
}

test('RN07: sem sessão 401; usuário que não é admin recebe 403 em GET e POST /api/usuarios', async () => {
  await comApi({}, async (api) => {
    assert.equal((await api.chamar('GET', '/api/usuarios')).status, 401);
    assert.equal((await api.chamar('POST', '/api/usuarios', { corpo: NOVO })).status, 401);

    const cookieAdmin = await api.cookieDeEntrada();
    assert.equal((await criar(api, cookieAdmin)).status, 202);
    await api.drenar();
    usuarioDe(api, 'central').deveTrocarSenha = false; // simula quem já trocou a senha
    const cookieCentral = await api.cookieDeEntrada('central', SENHA_INICIAL);

    const lista = await api.chamar('GET', '/api/usuarios', { cookie: cookieCentral });
    const escrita = await criar(api, cookieCentral, { ...NOVO, login: 'outro' });
    assert.equal(lista.status, 403);
    assert.equal(lista.corpo.codigo, 'ACESSO_NEGADO');
    assert.equal(escrita.status, 403);
    assert.equal(usuarioDe(api, 'outro'), undefined, 'nada foi criado');
    assert.equal(api.carteira.identidades.size, 2, 'nem a wallet foi tocada');
  });
});

test('admin cria usuário: 202 com os operationIds, GERADO até o ledger confirmar, depois ATIVO com DID ativo e VC válida', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    const resposta = await criar(api, cookie);

    assert.equal(resposta.status, 202);
    assert.equal(resposta.corpo.usuario.situacao, 'GERADO');
    assert.deepEqual(resposta.corpo.operacoes.map((o) => o.tipo), ['DID_REGISTRO', 'DID_ATIVACAO', 'VC_PERMISSAO']);
    const usuario = usuarioDe(api, 'central');
    assert.equal(usuario.situacao, 'GERADO');
    assert.equal(usuario.deveTrocarSenha, true);
    assert.match(usuario.did, /^did:legal:custodian:[0-9a-f]{32}$/);
    assert.ok(!usuario.did.includes('central'), 'o DID nunca deriva do login (RN15/RNF17)');
    assert.match(usuario.senhaHash, /^scrypt\$/);
    assert.ok(!resposta.texto.includes(SENHA_INICIAL));
    assert.equal(api.carteira.identidades.get(usuario.did).keyId, `${usuario.did}#key-1`);
    assert.equal(api.gateway.dids.has(usuario.did), false, 'o ledger só é tocado pela outbox');
    assert.deepEqual(estados(api, 'central'), ['PENDENTE', 'PENDENTE', 'PENDENTE']);

    const recusado = await api.entrar('central', SENHA_INICIAL);
    assert.equal(recusado.status, 401, 'usuário ainda não ativado não entra');
    assert.deepEqual(recusado.corpo, { codigo: 'CREDENCIAIS_INVALIDAS', mensagem: 'Usuário ou senha inválidos.' });

    await api.drenar();
    assert.deepEqual(estados(api, 'central'), ['PUBLICADO', 'PUBLICADO', 'PUBLICADO']);
    const ativo = usuarioDe(api, 'central');
    assert.equal(ativo.situacao, 'ATIVO');
    assert.equal(ativo.identidadeEstado, 'ATIVA');
    assert.equal(ativo.keyId, `${ativo.did}#key-1`);
    assert.equal(api.gateway.dids.get(ativo.did).status, 'ATIVO');
    const [credencial] = api.repositorio.credenciais;
    assert.equal((await api.gateway.verificarCredencial(credencial.identificador)).valido, true);
    assert.equal(api.gateway.credenciais.get(credencial.identificador).credentialSubject.perfil, 'CUSTODIA');
    assert.equal(credencial.emissorId, '1');

    const status = await api.chamar('GET', `/api/operacoes/${resposta.corpo.operacoes[2].operationId}`, { cookie });
    assert.equal(status.status, 200);
    assert.equal(status.corpo.estado, 'PUBLICADO');
    assert.equal(status.corpo.erro, null);
    assert.equal(status.corpo.resultado.tipo, 'VC_PERMISSAO');

    const entrada = await api.entrar('central', SENHA_INICIAL);
    assert.equal(entrada.status, 200);
    assert.equal(entrada.corpo.usuario.deveTrocarSenha, true);
    assert.equal(entrada.corpo.usuario.perfil, 'central');

    const lista = await api.chamar('GET', '/api/usuarios', { cookie });
    assert.deepEqual(lista.corpo.usuarios.map((u) => [u.login, u.perfil, u.situacao, u.simulado]), [
      ['admin', 'administrador', 'ATIVO', false], ['central', 'central', 'ATIVO', false],
    ]);
    assert.ok(!lista.texto.match(/senha|hash|did:legal|keyId/i), 'a listagem não expõe dados internos');
  });
});

test('o gateway recebe exatamente os bytes gravados na TX1 (registro, ativação e VC)', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    await criar(api, cookie);
    const gravados = operacoesDe(api, 'central').map((linha) => linha.envelopeJson);
    await api.drenar();
    assert.deepEqual(api.gateway.publicacoes.map((p) => p.envelopeJson), gravados);
    assert.deepEqual(api.gateway.publicacoes.map((p) => p.agregadoId), Array(3).fill(usuarioDe(api, 'central').did));
  });
});

test('cria um usuário de cada perfil com o método de DID do perfil', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    const casos = [['coletor', 'did:legal:delegate'], ['perito', 'did:legal:expert'], ['externo', 'did:legal:judge'], ['administrador', 'did:legal:admin']];
    for (const [perfil, metodo] of casos) {
      assert.equal((await criar(api, cookie, { ...NOVO, login: `u-${perfil}`, perfil, ...(perfil === 'externo' ? { cargo: 'JUIZ' } : {}) })).status, 202, perfil);
      assert.ok(usuarioDe(api, `u-${perfil}`).did.startsWith(`${metodo}:`), perfil);
    }
    await api.drenar();
    for (const [perfil] of casos) assert.equal(usuarioDe(api, `u-${perfil}`).situacao, 'ATIVO', perfil);
  });
});

test('entrada inválida: login, nome, perfil e senha (mínimo 12) são recusados sem tocar wallet nem banco', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    for (const ruim of [
      { login: 'Maiúsculo!' }, { login: 'ab' }, { nome: '' }, { nome: 'x'.repeat(121) }, { perfil: 'rei' }, { perfil: 'ADMIN' },
      { senha: 'onze-chars-' }, { senha: 'a'.repeat(201) }, { senha: undefined },
    ]) {
      const resposta = await criar(api, cookie, { ...NOVO, ...ruim });
      assert.equal(resposta.status, 400, JSON.stringify(ruim));
      assert.equal(resposta.corpo.codigo, 'REQUISICAO_INVALIDA');
    }
    assert.equal(api.repositorio.usuarios.size, 1);
    assert.equal(api.carteira.identidades.size, 1);
  });
});

test('login duplicado: 409 e nada novo; duas criações simultâneas do mesmo login resultam em uma só (reserva na TX1)', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    assert.equal((await criar(api, cookie)).status, 202);
    await api.drenar();
    const repetido = await criar(api, cookie, { ...NOVO, nome: 'Outra Pessoa', senha: 'outra-senha-longa' });
    assert.equal(repetido.status, 409);
    assert.equal(repetido.corpo.codigo, 'LOGIN_EM_USO');
    assert.equal((await criar(api, cookie, { ...NOVO, login: 'admin' })).corpo.codigo, 'LOGIN_EM_USO', 'ATIVO nunca é retomado');
    assert.equal(operacoesDe(api, 'central').length, 3);
  });

  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    const [a, b] = await Promise.all([criar(api, cookie), criar(api, cookie, { ...NOVO, nome: 'Concorrente' })]);
    assert.deepEqual([a.status, b.status].sort(), [202, 409]);
    assert.equal([...api.repositorio.usuarios.values()].filter((u) => u.login === 'central').length, 1);
    assert.equal(api.banco.ledger.linhas.length, 3, 'só o vencedor enfileirou operações');
    assert.equal(api.eventosDeAuditoria.filter((e) => e.acao === 'USUARIO_CRIADO').length, 1);
  });
});

test('falha na wallet ANTES da TX1 (identidade, prova de posse, assinatura do admin): 503, nada gravado', async () => {
  for (const metodo of ['criarIdentidade', 'assinarRegistroDeDid', 'assinarComando', 'assinarCredencial']) {
    await comApi({}, async (api) => {
      const cookie = await api.cookieDeEntrada();
      api.carteira.falharNaProxima(metodo);
      const resposta = await criar(api, cookie);
      assert.equal(resposta.status, 503, metodo);
      assert.equal(resposta.corpo.codigo, 'SERVICO_INDISPONIVEL');
      assert.equal(usuarioDe(api, 'central'), undefined, `${metodo}: login não ficou reservado`);
      assert.equal(api.banco.ledger.linhas.length, 0, metodo);

      assert.equal((await criar(api, cookie)).status, 202, `${metodo}: o admin consegue tentar de novo`);
    });
  }
});

test('sessão da wallet do admin expirada: 401 SESSAO_INVALIDA, a sessão da API cai e nada é gravado', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    api.carteira.handles.clear();
    const resposta = await criar(api, cookie);
    assert.equal(resposta.status, 401);
    assert.equal(resposta.corpo.codigo, 'SESSAO_INVALIDA');
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 401);
    assert.equal(usuarioDe(api, 'central'), undefined);
    assert.equal(api.banco.ledger.linhas.length, 0);
  });
});

test('falha ao gravar a TX1 (auditoria): rollback total, sem usuário nem operações, e o login não fica preso', async () => {
  await comApi({ auditoriaFalha: (evento) => evento.acao === 'USUARIO_CRIADO' }, async (api) => {
    const cookie = await api.cookieDeEntrada();
    const resposta = await criar(api, cookie);
    assert.equal(resposta.status, 500);
    assert.equal(usuarioDe(api, 'central'), undefined);
    assert.equal(api.banco.ledger.linhas.length, 0);
    api.banco.falhas.auditoria = null;
    assert.equal((await criar(api, cookie)).status, 202);
  });
});

test('rejeição definitiva do ledger no registro: tudo FALHA, usuário segue GERADO sem entrar; o mesmo POST retoma e conclui', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    api.gateway.falharAntes(api.gateway.definitiva('CC_ASSINATURA_INVALIDA', 400));
    const resposta = await criar(api, cookie);
    await api.drenar();

    assert.deepEqual(estados(api, 'central'), ['FALHA', 'FALHA', 'FALHA']);
    const falha = await api.chamar('GET', `/api/operacoes/${resposta.corpo.operacoes[0].operationId}`, { cookie });
    assert.equal(falha.corpo.estado, 'FALHA');
    assert.equal(falha.corpo.erro.codigo, 'CC_ASSINATURA_INVALIDA');
    const dependente = await api.chamar('GET', `/api/operacoes/${resposta.corpo.operacoes[2].operationId}`, { cookie });
    assert.equal(dependente.corpo.erro.codigo, 'DEPENDENCIA_FALHOU');
    assert.equal(usuarioDe(api, 'central').situacao, 'GERADO');
    assert.equal(usuarioDe(api, 'central').identidadeEstado, 'DESCONHECIDA', 'sem mudança de estado de domínio');
    assert.equal((await api.entrar('central', SENHA_INICIAL)).status, 401);

    const retomada = await criar(api, cookie);
    assert.equal(retomada.status, 202);
    assert.equal(retomada.corpo.usuario.id, resposta.corpo.usuario.id, 'mesmo usuário, mesmo DID');
    assert.equal(api.repositorio.usuarios.size, 2);
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').situacao, 'ATIVO');
    assert.deepEqual(operacoesDe(api, 'central').map((l) => l.evento),
      ['USUARIO_REGISTRAR_DID#1', 'USUARIO_ATIVAR_DID#1', 'USUARIO_EMITIR_VC#1', 'USUARIO_REGISTRAR_DID#2', 'USUARIO_ATIVAR_DID#2', 'USUARIO_EMITIR_VC#2']);
    assert.equal(api.eventosDeAuditoria.filter((e) => e.acao === 'USUARIO_RETOMADO').length, 1);
  });
});

test('falha transitória em qualquer etapa: tenta de novo com os mesmos bytes e o usuário termina ATIVO', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    await criar(api, cookie);
    const bytes = operacoesDe(api, 'central').map((l) => l.envelopeJson);
    api.gateway.falharAntes(api.gateway.transitoria()); // registro: 502
    await api.drenar();
    assert.deepEqual(estados(api, 'central'), ['PENDENTE', 'PENDENTE', 'PENDENTE']);

    api.avancar(2000);
    await api.processador.processarProxima(); // registro confirmado
    api.gateway.falharAntes(api.gateway.semResposta()); // a ativação (2ª etapa) cai no meio
    await drenarAte(api, () => usuarioDe(api, 'central').situacao === 'ATIVO');

    const tentativasDoRegistro = api.gateway.publicacoes.filter((p) => p.tipoEnvelope === 'DID_REGISTRO');
    assert.ok(tentativasDoRegistro.length >= 2);
    for (const publicada of api.gateway.publicacoes) assert.ok(bytes.includes(publicada.envelopeJson));
    assert.equal(api.gateway.dids.size, 2, 'o DID foi registrado uma única vez');
  });
});

test('etapa do meio recusada: a anterior fica confirmada e o POST seguinte assina só o que falta', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    await criar(api, cookie);
    const registro = operacoesDe(api, 'central')[0];
    await api.processador.processarProxima(); // o registro passa
    assert.equal((await api.banco.ledger.buscarPorOperationId(registro.operationId)).estado, 'PUBLICADO');
    api.gateway.falharAntes(api.gateway.definitiva('CC_NAO_AUTORIZADO', 403)); // a ativação é recusada
    await api.drenar();
    assert.deepEqual(estados(api, 'central'), ['PUBLICADO', 'FALHA', 'FALHA']);
    assert.equal(usuarioDe(api, 'central').identidadeEstado, 'PENDENTE_ATIVACAO');

    const retomada = await criar(api, cookie);
    assert.deepEqual(retomada.corpo.operacoes.map((o) => o.tipo), ['DID_ATIVACAO', 'VC_PERMISSAO'], 'o registro não é refeito');
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').situacao, 'ATIVO');
  });
});

test('Fabric confirmou mas a projeção nunca rodou até expirar: o POST seguinte reconcilia com o ledger', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    api.falhas.projecao = () => true; // o MySQL "caiu": a projeção nunca conclui
    await criar(api, cookie);
    await drenarAte(api, () => estados(api, 'central').every((s) => s === 'FALHA'), { passoMs: 120_000, maximo: 12 });
    assert.equal(api.gateway.dids.get(usuarioDe(api, 'central').did).status, 'PENDENTE', 'o ledger registrou o DID');
    assert.equal(usuarioDe(api, 'central').identidadeEstado, 'DESCONHECIDA', 'o MySQL não soube');

    api.falhas.projecao = null;
    const retomada = await criar(api, cookie);
    assert.deepEqual(retomada.corpo.operacoes.map((o) => o.tipo), ['DID_ATIVACAO', 'VC_PERMISSAO'], 'o registro não é refeito');
    assert.equal(usuarioDe(api, 'central').identidadeEstado, 'PENDENTE_ATIVACAO', 'o já confirmado no ledger foi projetado na TX1');
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').situacao, 'ATIVO');
  });
});

test('retomada: senha diferente, perfil diferente ou operação em andamento são recusados com 409', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    await criar(api, cookie);
    const emAndamento = await criar(api, cookie);
    assert.equal(emAndamento.status, 409);
    assert.equal(emAndamento.corpo.codigo, 'OPERACAO_EM_ANDAMENTO');

    api.gateway.falharAntes(api.gateway.definitiva('CC_ASSINATURA_INVALIDA', 400));
    await api.drenar();
    assert.equal((await criar(api, cookie, { ...NOVO, senha: 'outra-senha-longa' })).corpo.codigo, 'RETOMADA_SENHA_DIVERGENTE');
    assert.equal((await criar(api, cookie, { ...NOVO, perfil: 'perito' })).corpo.codigo, 'LOGIN_EM_USO');
    assert.equal((await criar(api, cookie)).status, 202);
  });
});

test('GET /api/operacoes/:id: dono e admin veem; outro usuário e id inválido recebem 404', async () => {
  await comApi({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    await criar(api, cookieAdmin);
    await criar(api, cookieAdmin, { ...NOVO, login: 'perito', perfil: 'perito' });
    await api.drenar();
    for (const login of ['central', 'perito']) {
      usuarioDe(api, login).deveTrocarSenha = false;
    }
    const cookieCentral = await api.cookieDeEntrada('central', SENHA_INICIAL);
    const operationId = operacoesDe(api, 'perito')[0].operationId;

    assert.equal((await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: cookieAdmin })).status, 200);
    const alheia = await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: cookieCentral });
    assert.equal(alheia.status, 404);
    assert.equal(alheia.corpo.codigo, 'OPERACAO_NAO_ENCONTRADA');
    assert.equal((await api.chamar('GET', '/api/operacoes/qualquer-coisa', { cookie: cookieAdmin })).status, 404);
    assert.equal((await api.chamar('GET', '/api/operacoes/urn:uuid:00000000-0000-0000-0000-000000000000', { cookie: cookieAdmin })).status, 404);
    assert.equal((await api.chamar('GET', `/api/operacoes/${operationId}`)).status, 401);
  });
});

test('B2: o cargo é obrigatório e válido para o Externo, proibido para os demais, e volta na sessão e na lista', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    for (const ruim of [{ cargo: undefined }, { cargo: 'DESEMBARGADOR' }, { cargo: 'juiz' }]) {
      const resposta = await criar(api, cookie, { ...NOVO, login: 'u-ext', perfil: 'externo', ...ruim });
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], JSON.stringify(ruim));
    }
    const comCargoIndevido = await criar(api, cookie, { ...NOVO, perfil: 'perito', cargo: 'JUIZ' });
    assert.deepEqual([comCargoIndevido.status, comCargoIndevido.corpo.codigo], [400, 'REQUISICAO_INVALIDA']);
    assert.equal(api.repositorio.usuarios.size, 1, 'nada foi gravado nas recusas');

    const criado = await criar(api, cookie, { ...NOVO, login: 'u-ext', perfil: 'externo', cargo: 'ADVOGADO' });
    assert.equal(criado.status, 202);
    assert.equal(criado.corpo.usuario.cargo, 'ADVOGADO');
    await api.drenar();
    const lista = (await api.chamar('GET', '/api/usuarios', { cookie })).corpo.usuarios;
    assert.equal(lista.find((u) => u.login === 'u-ext').cargo, 'ADVOGADO');
    assert.ok(!('cargo' in lista.find((u) => u.login === 'admin')), 'perfis sem cargo não o expõem');
  });
});
