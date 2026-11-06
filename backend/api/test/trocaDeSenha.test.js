// Autoria: Lucas Barros Mota (2026)
// D1: troca obrigatória de senha COM rotação de chave (dupla prova, outbox, falhas parciais).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi } = require('../suporte-teste/falsos');

const SENHA_INICIAL = 'senha-inicial-12';
const NOVA_SENHA = 'nova-senha-bem-forte';
const NOVO = { login: 'central', nome: 'Carla Central', perfil: 'central', senha: SENHA_INICIAL };

const comApi = async (opcoes, corpo) => {
  const api = await iniciarApi(opcoes);
  try { await corpo(api); } finally { await api.fechar(); }
};
const usuarioDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login);
const trocar = (api, cookie, corpo = { senhaAtual: SENHA_INICIAL, novaSenha: NOVA_SENHA }) =>
  api.chamar('POST', '/api/sessao/senha', { corpo, cookie });
const operacoesDeRotacao = (api, login) =>
  api.banco.ledger.linhas.filter((l) => l.tipoEnvelope === 'DID_ROTACAO' && l.registroOrigemId === usuarioDe(api, login).id);

/** Admin cria o usuário `central`; devolve a sessão dele (senha provisória, deve_trocar_senha=1). */
async function usuarioComSenhaProvisoria(api) {
  const cookieAdmin = await api.cookieDeEntrada();
  assert.equal((await api.chamar('POST', '/api/usuarios', { corpo: NOVO, cookie: cookieAdmin })).status, 202);
  await api.drenar();
  return { cookieAdmin, cookie: await api.cookieDeEntrada('central', SENHA_INICIAL) };
}

test('enquanto deve_trocar_senha=1 a sessão só chama GET /api/sessao, a troca, o logout e a leitura das próprias operações', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).corpo.usuario.deveTrocarSenha, true);

    for (const [metodo, caminho, corpo] of [
      ['GET', '/api/usuarios'], ['POST', '/api/usuarios', NOVO],
    ]) {
      const resposta = await api.chamar(metodo, caminho, { cookie, corpo });
      assert.equal(resposta.status, 403, `${metodo} ${caminho}`);
      assert.equal(resposta.corpo.codigo, 'TROCA_SENHA_OBRIGATORIA');
    }
    assert.equal((await api.chamar('GET', '/api/operacoes/urn:uuid:00000000-0000-0000-0000-000000000000', { cookie })).status, 404,
      'a leitura passa pelo bloqueio (e não acha a operação)');
    assert.equal((await api.chamar('DELETE', '/api/sessao', { cookie })).status, 204);
  });
});

test('o bloqueio vale para qualquer perfil com troca pendente, inclusive administrador', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    api.admin.deveTrocarSenha = true;
    api.repositorio.usuarios.get('1').deveTrocarSenha = true;
    const resposta = await api.chamar('GET', '/api/usuarios', { cookie });
    assert.equal(resposta.status, 403);
    assert.equal(resposta.corpo.codigo, 'TROCA_SENHA_OBRIGATORIA');
  });
});

test('a troca exige sessão e valida a entrada: nova = atual, nova curta, atual errada, corpo incompleto', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    assert.equal((await api.chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: SENHA_INICIAL, novaSenha: NOVA_SENHA } })).status, 401);

    const igual = await trocar(api, cookie, { senhaAtual: SENHA_INICIAL, novaSenha: SENHA_INICIAL });
    assert.equal(igual.status, 400);
    assert.equal(igual.corpo.codigo, 'SENHA_IGUAL');
    assert.equal((await trocar(api, cookie, { senhaAtual: SENHA_INICIAL, novaSenha: 'curta' })).status, 400);
    assert.equal((await trocar(api, cookie, { senhaAtual: SENHA_INICIAL })).status, 400);
    assert.equal((await trocar(api, cookie, { novaSenha: NOVA_SENHA })).status, 400);
    const errada = await trocar(api, cookie, { senhaAtual: 'não-é-esta-senha', novaSenha: NOVA_SENHA });
    assert.equal(errada.status, 403);
    assert.equal(errada.corpo.codigo, 'SENHA_ATUAL_INCORRETA');

    assert.equal(api.carteira.chamadas.prepararRotacao, 0, 'nada chegou à wallet');
    assert.equal(operacoesDeRotacao(api, 'central').length, 0);
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, true);
  });
});

test('senha atual errada repetida bloqueia temporariamente (429), como no login', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    for (let i = 0; i < 5; i += 1) await trocar(api, cookie, { senhaAtual: `errada-numero-${i}-xx`, novaSenha: NOVA_SENHA });
    const bloqueada = await trocar(api, cookie, { senhaAtual: SENHA_INICIAL, novaSenha: NOVA_SENHA });
    assert.equal(bloqueada.status, 429);
    assert.equal(bloqueada.corpo.codigo, 'MUITAS_TENTATIVAS');
  });
});

test('troca: 202, estado anterior intacto até o ledger confirmar; depois senha, chave e flag mudam juntas e a sessão segue viva', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    const antes = { ...usuarioDe(api, 'central') };

    const resposta = await trocar(api, cookie);
    assert.equal(resposta.status, 202);
    assert.match(resposta.corpo.operationId, /^urn:uuid:/);
    assert.ok(!resposta.texto.includes(NOVA_SENHA));
    const [linha] = operacoesDeRotacao(api, 'central');
    assert.equal(linha.estado, 'PENDENTE');
    const corpoGravado = JSON.parse(linha.envelopeJson);
    assert.equal(corpoGravado.command.type, 'CustodyChainDidKeyRotation');
    assert.equal(corpoGravado.command.currentKeyId, antes.keyId);
    assert.equal(corpoGravado.command.newVerificationMethod.id, `${antes.did}#key-2`);
    assert.ok(corpoGravado.currentKeyProof.signature && corpoGravado.newKeyProof.signature, 'dupla prova');
    assert.ok(!linha.comandoJson.includes(NOVA_SENHA), 'só o hash da nova senha é guardado');

    // Antes da confirmação: tudo como estava.
    const intocado = usuarioDe(api, 'central');
    assert.equal(intocado.senhaHash, antes.senhaHash);
    assert.equal(intocado.keyId, antes.keyId);
    assert.equal(intocado.deveTrocarSenha, true);
    assert.equal((await api.chamar('GET', '/api/usuarios', { cookie })).corpo.codigo, 'TROCA_SENHA_OBRIGATORIA');
    assert.equal((await api.entrar('central', SENHA_INICIAL)).status, 200, 'a senha antiga ainda entra');
    assert.deepEqual(api.carteira.chamadas.confirmarRotacao, []);

    await api.drenar();
    const depois = usuarioDe(api, 'central');
    assert.notEqual(depois.senhaHash, antes.senhaHash);
    assert.equal(depois.keyId, `${antes.did}#key-2`);
    assert.notEqual(depois.publicKeyMultibase, antes.publicKeyMultibase);
    assert.equal(depois.deveTrocarSenha, false);
    assert.deepEqual(api.carteira.chamadas.confirmarRotacao, [{ did: antes.did, keyId: `${antes.did}#key-2`, publicKeyMultibase: depois.publicKeyMultibase }]);

    const documento = api.gateway.dids.get(antes.did);
    assert.deepEqual(documento.verificationMethod.map((m) => [m.id, m.status]), [[antes.keyId, 'RETIRED'], [`${antes.did}#key-2`, 'ACTIVE']]);
    assert.equal((await api.chamar('GET', `/api/operacoes/${resposta.corpo.operationId}`, { cookie })).corpo.estado, 'PUBLICADO');
    assert.equal(api.eventosDeAuditoria.filter((e) => e.acao === 'SENHA_TROCADA').length, 1);

    // A sessão aberta continua valendo e já não é bloqueada.
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).corpo.usuario.deveTrocarSenha, false);
    assert.equal((await api.chamar('GET', '/api/usuarios', { cookie })).corpo.codigo, 'ACESSO_NEGADO', 'passou pelo bloqueio; falta só o perfil');

    // A senha antiga morreu; a nova entra com a chave nova.
    assert.equal((await api.entrar('central', SENHA_INICIAL)).status, 401);
    const nova = await api.entrar('central', NOVA_SENHA);
    assert.equal(nova.status, 200);
    assert.equal(nova.corpo.usuario.deveTrocarSenha, false);
  });
});

test('falha na wallet (chave candidata ou dupla prova): 503, nada enfileirado, usuário continua com a senha antiga', async () => {
  for (const metodo of ['prepararRotacao', 'assinarRotacao']) {
    await comApi({}, async (api) => {
      const { cookie } = await usuarioComSenhaProvisoria(api);
      api.carteira.falharNaProxima(metodo);
      const resposta = await trocar(api, cookie);
      assert.equal(resposta.status, 503, metodo);
      assert.equal(operacoesDeRotacao(api, 'central').length, 0, metodo);
      assert.equal(usuarioDe(api, 'central').deveTrocarSenha, true);
      assert.equal((await api.entrar('central', SENHA_INICIAL)).status, 200, `${metodo}: não ficou sem acesso`);
      assert.equal((await trocar(api, cookie)).status, 202, `${metodo}: dá para tentar de novo`);
    });
  }
});

test('wallet sem a sessão do usuário: 401 SESSAO_INVALIDA e a sessão da API cai', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    api.carteira.handles.clear();
    const resposta = await trocar(api, cookie);
    assert.equal(resposta.status, 401);
    assert.equal(resposta.corpo.codigo, 'SESSAO_INVALIDA');
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 401);
  });
});

test('gateway/ledger fora do ar na troca: a leitura do DID falha com 503 e nada é gravado', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    const resolver = api.gateway.resolverDid;
    api.gateway.resolverDid = async () => { throw api.gateway.semResposta(); };
    const resposta = await trocar(api, cookie);
    api.gateway.resolverDid = resolver;
    assert.equal(resposta.status, 503);
    assert.equal(operacoesDeRotacao(api, 'central').length, 0);
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, true);
  });
});

test('ledger com outra chave ativa que a registrada: 409 IDENTIDADE_DIVERGENTE e nada é enfileirado', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    api.gateway.dids.get(usuarioDe(api, 'central').did).verificationMethod[0].publicKeyMultibase = 'z6MkOutraChave';
    const resposta = await trocar(api, cookie);
    assert.equal(resposta.status, 409);
    assert.equal(resposta.corpo.codigo, 'IDENTIDADE_DIVERGENTE');
    assert.equal(operacoesDeRotacao(api, 'central').length, 0);
  });
});

test('transitória no gateway: a troca conclui sozinha com os mesmos bytes (wallet e MySQL só mudam na confirmação)', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    await trocar(api, cookie);
    const [linha] = operacoesDeRotacao(api, 'central');
    api.gateway.falharAntes(api.gateway.transitoria(), api.gateway.semResposta());

    await api.drenar();
    assert.equal(linha.estado, 'PENDENTE');
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, true);
    assert.deepEqual(api.carteira.chamadas.confirmarRotacao, [], 'a wallet só promove a candidata depois do ledger');
    api.avancar(2000);
    await api.drenar();
    api.avancar(4000);
    await api.drenar();

    assert.equal(linha.estado, 'PUBLICADO');
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, false);
    const rotacoes = api.gateway.publicacoes.filter((p) => p.tipoEnvelope === 'DID_ROTACAO');
    assert.equal(rotacoes.length, 3);
    assert.ok(rotacoes.every((p) => p.envelopeJson === linha.envelopeJson));
  });
});

test('rejeição definitiva na rotação: FALHA, usuário preserva acesso e flag, wallet NÃO promove a candidata; dá para tentar de novo', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    const antes = { ...usuarioDe(api, 'central') };
    const resposta = await trocar(api, cookie);
    api.gateway.falharAntes(api.gateway.definitiva('CC_VERSAO_CONFLITANTE'));
    await api.drenar();

    const status = await api.chamar('GET', `/api/operacoes/${resposta.corpo.operationId}`, { cookie });
    assert.equal(status.corpo.estado, 'FALHA');
    assert.equal(status.corpo.erro.codigo, 'CC_VERSAO_CONFLITANTE');
    const depois = usuarioDe(api, 'central');
    assert.equal(depois.senhaHash, antes.senhaHash);
    assert.equal(depois.keyId, antes.keyId);
    assert.equal(depois.deveTrocarSenha, true);
    assert.deepEqual(api.carteira.chamadas.confirmarRotacao, []);
    assert.equal(api.carteira.identidades.get(antes.did).keyId, antes.keyId, 'a chave ativa da wallet não mudou');
    assert.equal((await api.entrar('central', SENHA_INICIAL)).status, 200);

    assert.equal((await trocar(api, cookie)).status, 202);
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, false);
    assert.deepEqual(operacoesDeRotacao(api, 'central').map((l) => l.evento), ['SENHA_ROTACIONAR_CHAVE#1', 'SENHA_ROTACIONAR_CHAVE#2']);
  });
});

test('ledger confirmou e o MySQL falhou na projeção: nada pela metade e o reenvio idempotente conclui (retomável)', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    const antes = { ...usuarioDe(api, 'central') };
    await trocar(api, cookie);
    api.falhas.projecao = (evento) => evento === 'SENHA_ROTACIONAR_CHAVE';

    await api.drenar();
    const [linha] = operacoesDeRotacao(api, 'central');
    assert.equal(linha.estado, 'PENDENTE');
    assert.equal(linha.erroCodigo, 'PROJECAO_FALHOU');
    assert.equal(api.gateway.dids.get(antes.did).documentVersion, 3, 'o ledger JÁ rotacionou');
    assert.equal(usuarioDe(api, 'central').senhaHash, antes.senhaHash, 'o MySQL não mudou nada');
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, true);

    api.falhas.projecao = null;
    api.avancar(2000);
    await api.drenar();
    assert.equal(linha.estado, 'PUBLICADO');
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, false);
    assert.equal(usuarioDe(api, 'central').keyId, `${antes.did}#key-2`);
    assert.equal(api.gateway.dids.get(antes.did).documentVersion, 3, 'o reenvio foi idempotente no ledger');
    assert.equal((await api.entrar('central', NOVA_SENHA)).status, 200);
  });
});

test('a wallet falha ao promover a candidata: a projeção inteira é desfeita e refeita no reenvio', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    await trocar(api, cookie);
    api.carteira.falharNaProxima('confirmarRotacao');

    await api.drenar();
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, true);
    api.avancar(2000);
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, false);
    assert.equal(api.carteira.chamadas.confirmarRotacao.length, 1, 'só a segunda chamada chegou a ser registrada pela wallet');
    assert.equal(operacoesDeRotacao(api, 'central')[0].tentativas, 2);
  });
});

test('segunda troca com a primeira em andamento: 409 OPERACAO_EM_ANDAMENTO', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    assert.equal((await trocar(api, cookie)).status, 202);
    const segunda = await trocar(api, cookie, { senhaAtual: SENHA_INICIAL, novaSenha: 'mais-outra-senha-forte' });
    assert.equal(segunda.status, 409);
    assert.equal(segunda.corpo.codigo, 'OPERACAO_EM_ANDAMENTO');
    assert.equal(operacoesDeRotacao(api, 'central').length, 1);
  });
});

test('o admin do bootstrap nasce sem troca obrigatória e pode trocar a senha voluntariamente', async () => {
  await comApi({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    assert.equal(api.repositorio.usuarios.get('1').deveTrocarSenha, false);
    assert.equal((await api.chamar('GET', '/api/usuarios', { cookie })).status, 200);
    const resposta = await trocar(api, cookie, { senhaAtual: 'senha-do-admin-123', novaSenha: NOVA_SENHA });
    assert.equal(resposta.status, 202);
    await api.drenar();
    assert.equal((await api.entrar('admin', NOVA_SENHA)).status, 200);
    assert.equal((await api.entrar('admin', 'senha-do-admin-123')).status, 401);
  });
});

test('duplo clique: duas trocas simultâneas do mesmo usuário não preparam duas candidatas (a segunda é 409)', async () => {
  await comApi({}, async (api) => {
    const { cookie } = await usuarioComSenhaProvisoria(api);
    const [a, b] = await Promise.all([trocar(api, cookie), trocar(api, cookie)]);
    assert.deepEqual([a.status, b.status].sort(), [202, 409]);
    assert.equal(operacoesDeRotacao(api, 'central').length, 1);
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').deveTrocarSenha, false);
  });
});
