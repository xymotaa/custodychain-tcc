// Autoria: Lucas Barros Mota (2026)
// Login, sessão e logout da API sobre wallet e repositório FALSOS (o gateway não participa do login).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi, SENHA_ADMIN } = require('../suporte-teste/falsos');

const comApi = async (opcoes, corpo) => {
  const api = await iniciarApi(opcoes);
  try { await corpo(api); } finally { await api.fechar(); }
};
const acoes = (api) => api.eventosDeAuditoria.map((evento) => evento.acao);

test('login correto abre sessão: cookie httpOnly/SameSite=Strict/Path=/api e corpo sem dados internos', async () => {
  await comApi({}, async (api) => {
    const resposta = await api.entrar();
    assert.equal(resposta.status, 200);
    const cookie = resposta.cabecalhos.get('set-cookie');
    assert.match(cookie, /^cc_sessao=[A-Za-z0-9_-]{43};/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Path=\/api/);
    assert.deepEqual(resposta.corpo, {
      usuario: { id: '1', login: 'admin', nome: 'Ana Administradora', perfil: 'administrador', deveTrocarSenha: false },
    });
    assert.doesNotMatch(resposta.texto, /did:legal|senhaHash|hash|keyId|publicKey|handle/i);
    assert.equal(api.carteira.handles.size, 1);
    assert.deepEqual(acoes(api), ['LOGIN_OK']);
    assert.equal(resposta.cabecalhos.get('cache-control'), 'no-store');
  });
});

test('GET /api/sessao devolve o usuário com o cookie e 401 sem ele', async () => {
  await comApi({}, async (api) => {
    const cookie = api.cookieDe(await api.entrar());
    const atual = await api.chamar('GET', '/api/sessao', { cookie });
    assert.equal(atual.status, 200);
    assert.equal(atual.corpo.usuario.login, 'admin');
    const anonima = await api.chamar('GET', '/api/sessao');
    assert.equal(anonima.status, 401);
    assert.equal(anonima.corpo.codigo, 'SESSAO_INVALIDA');
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie: 'cc_sessao=inventado' })).status, 401);
  });
});

test('senha errada falha com mensagem genérica, sem cookie e sem tocar a wallet', async () => {
  await comApi({}, async (api) => {
    const resposta = await api.entrar('admin', 'senha-completamente-errada');
    assert.equal(resposta.status, 401);
    assert.deepEqual(resposta.corpo, { codigo: 'CREDENCIAIS_INVALIDAS', mensagem: 'Usuário ou senha inválidos.' });
    assert.equal(resposta.cabecalhos.get('set-cookie'), null);
    assert.equal(api.carteira.chamadas.abrirSessao, 0);
    assert.deepEqual(acoes(api), ['LOGIN_FALHA']);
  });
});

test('usuário inexistente responde igual à senha errada e gasta o custo do hash (tempo equalizado)', async () => {
  await comApi({}, async (api) => {
    const errada = await api.entrar('admin', 'senha-completamente-errada');
    const inexistente = await api.entrar('fantasma', 'qualquer-senha-longa');
    assert.equal(inexistente.status, errada.status);
    assert.deepEqual(inexistente.corpo, errada.corpo);
    assert.equal(api.falsoChamadas.conferidorFalso, 1, 'rodou o scrypt fictício para o usuário inexistente');

    const medir = async (login, senha) => {
      const inicio = process.hrtime.bigint();
      await api.entrar(login, senha);
      return Number(process.hrtime.bigint() - inicio) / 1e6;
    };
    await medir('admin', 'aquecimento-aquecimento');
    const tempos = { existente: [], inexistente: [] };
    for (let i = 0; i < 3; i += 1) {
      tempos.existente.push(await medir(`admin`, `senha-errada-${i}-xxxxxx`));
      tempos.inexistente.push(await medir(`nao-existe-${i}`, `senha-errada-${i}-xxxxxx`));
    }
    const mediana = (lista) => [...lista].sort((a, b) => a - b)[1];
    const razao = mediana(tempos.inexistente) / mediana(tempos.existente);
    assert.ok(razao > 0.5 && razao < 2, `razão de tempo inexistente/existente fora do esperado: ${razao.toFixed(2)}`);
  });
});

test('5 falhas bloqueiam o login por 15 min, mesmo com a senha certa; depois libera', async () => {
  await comApi({}, async (api) => {
    for (let i = 0; i < 5; i += 1) assert.equal((await api.entrar('admin', `errada-${i}-xxxxxxxxxx`)).status, 401);
    assert.deepEqual(acoes(api), ['LOGIN_FALHA', 'LOGIN_FALHA', 'LOGIN_FALHA', 'LOGIN_FALHA', 'LOGIN_BLOQUEADO']);

    const bloqueado = await api.entrar('admin', SENHA_ADMIN);
    assert.equal(bloqueado.status, 401);
    assert.equal(bloqueado.corpo.codigo, 'CREDENCIAIS_INVALIDAS', 'mesma mensagem genérica');
    assert.equal(api.carteira.chamadas.abrirSessao, 0, 'nem chegou à wallet');

    api.relogio.agora += 14 * 60 * 1000;
    assert.equal((await api.entrar('admin', SENHA_ADMIN)).status, 401, 'ainda dentro dos 15 min');
    api.relogio.agora += 61 * 1000;
    assert.equal((await api.entrar('admin', SENHA_ADMIN)).status, 200);
    assert.equal((await api.entrar('admin', 'errada-de-novo-xxxxx')).status, 401);
  });
});

test('o bloqueio vale para logins inexistentes também e o sucesso zera o contador', async () => {
  await comApi({}, async (api) => {
    for (let i = 0; i < 4; i += 1) await api.entrar('admin', `errada-${i}-xxxxxxxxxx`);
    assert.equal((await api.entrar('admin', SENHA_ADMIN)).status, 200);
    for (let i = 0; i < 4; i += 1) await api.entrar('admin', `errada-${i}-yyyyyyyyyy`);
    assert.equal((await api.entrar('admin', SENHA_ADMIN)).status, 200, 'o contador tinha zerado no sucesso');
    for (let i = 0; i < 5; i += 1) await api.entrar('fantasma', `qualquer-${i}-xxxxxxxxx`);
    assert.ok(api.limitador.estaBloqueado('fantasma'));
  });
});

test('divergência de chave pública entre wallet e MySQL bloqueia o login e é auditada', async () => {
  await comApi({}, async (api) => {
    api.carteira.chaveDevolvida = 'z6MkOutraChaveQualquerQueNaoConfere';
    const resposta = await api.entrar();
    assert.equal(resposta.status, 403);
    assert.equal(resposta.corpo.codigo, 'IDENTIDADE_INCONSISTENTE');
    assert.equal(resposta.cabecalhos.get('set-cookie'), null);
    assert.deepEqual(acoes(api), ['LOGIN_CHAVE_DIVERGENTE']);
    assert.equal(api.carteira.handles.size, 0, 'o handle aberto na wallet foi encerrado');
    assert.equal(api.sessoes.quantidade, 0);
  });
});

test('divergência de keyId também bloqueia', async () => {
  await comApi({}, async (api) => {
    api.carteira.identidades.get(api.admin.did).keyId = `${api.admin.did}#auth-2`;
    assert.equal((await api.entrar()).status, 403);
    assert.deepEqual(acoes(api), ['LOGIN_CHAVE_DIVERGENTE']);
  });
});

test('senha igual no MySQL mas que a wallet não aceita é inconsistência auditada, não credencial inválida', async () => {
  await comApi({}, async (api) => {
    api.carteira.identidades.get(api.admin.did).senha = 'outra-senha-na-wallet';
    const resposta = await api.entrar();
    assert.equal(resposta.status, 403);
    assert.deepEqual(acoes(api), ['LOGIN_FALHA_WALLET']);
  });
});

test('token de serviço recusado pela wallet é falha de infraestrutura (503), não divergência de identidade', async () => {
  await comApi({}, async (api) => {
    api.carteira.forcarTokenRecusado = true;
    const resposta = await api.entrar();
    assert.equal(resposta.status, 503);
    assert.deepEqual(acoes(api), []);
  });
});

test('logout encerra a sessão da API, invalida o handle na wallet e limpa o cookie', async () => {
  await comApi({}, async (api) => {
    const cookie = api.cookieDe(await api.entrar());
    const [handle] = [...api.carteira.handles.keys()];
    await api.carteira.assinarOperacao(handle);

    const saida = await api.chamar('DELETE', '/api/sessao', { cookie });
    assert.equal(saida.status, 204);
    assert.match(saida.cabecalhos.get('set-cookie'), /^cc_sessao=;.*Max-Age=0/);
    assert.deepEqual(api.carteira.chamadas.encerrarSessao, [handle]);
    await assert.rejects(api.carteira.assinarOperacao(handle), (erro) => erro.status === 401);
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 401);
    assert.deepEqual(acoes(api), ['LOGIN_OK', 'LOGOUT']);
    assert.equal((await api.chamar('DELETE', '/api/sessao', { cookie })).status, 204, 'logout repetido é inofensivo');
  });
});

test('middleware revalida o usuário: desativado perde a sessão e o handle da wallet', async () => {
  await comApi({}, async (api) => {
    const cookie = api.cookieDe(await api.entrar());
    api.repositorio.usuarios.get('1').situacao = 'REVOGADO';
    const resposta = await api.chamar('GET', '/api/sessao', { cookie });
    assert.equal(resposta.status, 401);
    assert.match(resposta.cabecalhos.get('set-cookie'), /Max-Age=0/);
    assert.equal(api.carteira.handles.size, 0);
    api.repositorio.usuarios.get('1').situacao = 'ATIVO';
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 401, 'a sessão não ressuscita');
  });
});

test('usuário inativo com senha certa recebe a mesma resposta genérica', async () => {
  await comApi({}, async (api) => {
    api.repositorio.usuarios.get('1').identidadeEstado = 'AUSENTE_NO_LEDGER';
    const resposta = await api.entrar();
    assert.equal(resposta.status, 401);
    assert.equal(resposta.corpo.codigo, 'CREDENCIAIS_INVALIDAS');
    assert.equal(api.carteira.chamadas.abrirSessao, 0);
    assert.deepEqual(acoes(api), ['LOGIN_NEGADO_INATIVO']);
  });
});

test('sessão expira por ociosidade (30 min) e por teto absoluto (8 h)', async () => {
  await comApi({}, async (api) => {
    const cookie = api.cookieDe(await api.entrar());
    api.relogio.agora += 29 * 60 * 1000;
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 200);
    api.relogio.agora += 31 * 60 * 1000;
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 401);
  });
  await comApi({}, async (api) => {
    const cookie = api.cookieDe(await api.entrar());
    for (let i = 0; i < 19; i += 1) {
      api.relogio.agora += 25 * 60 * 1000;
      assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 200);
    }
    api.relogio.agora += 25 * 60 * 1000;
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).status, 401);
  });
});

test('falha de auditoria do LOGIN_OK nega o login; de eventos negativos não muda a resposta', async () => {
  await comApi({ auditoriaFalha: (evento) => evento.acao === 'LOGIN_OK' }, async (api) => {
    const resposta = await api.entrar();
    assert.equal(resposta.status, 503);
    assert.equal(api.carteira.handles.size, 0);
    assert.equal(api.sessoes.quantidade, 0);
  });
  await comApi({ auditoriaFalha: () => true }, async (api) => {
    assert.equal((await api.entrar('admin', 'errada-errada-errada')).status, 401);
    assert.ok(api.logsDeErro.some((linha) => linha.includes('LOGIN_FALHA')));
  });
});

test('wallet fora do ar após senha correta devolve 503 genérico', async () => {
  await comApi({}, async (api) => {
    api.carteira.forcarIndisponibilidade = true;
    const resposta = await api.entrar();
    assert.equal(resposta.status, 503);
    assert.equal(resposta.corpo.codigo, 'SERVICO_INDISPONIVEL');
  });
});

test('escritas exigem application/json; corpo inválido, vazio ou grande demais vira 400/415 sem stack', async () => {
  await comApi({}, async (api) => {
    const texto = await api.chamar('POST', '/api/sessao', { bruto: 'login=admin', tipo: 'text/plain' });
    assert.equal(texto.status, 415);
    const semTipo = await api.chamar('POST', '/api/sessao', { bruto: '{}', tipo: null });
    assert.equal(semTipo.status, 415);
    const quebrado = await api.chamar('POST', '/api/sessao', { bruto: '{"login":"admin","senha":"x' });
    assert.equal(quebrado.status, 400);
    assert.deepEqual(Object.keys(quebrado.corpo).sort(), ['codigo', 'mensagem']);
    assert.doesNotMatch(quebrado.texto, /at |\.js:|SyntaxError|senha/);
    const vazio = await api.chamar('POST', '/api/sessao', { corpo: {} });
    assert.equal(vazio.status, 400);
    const grande = await api.chamar('POST', '/api/sessao', { corpo: { login: 'admin', senha: 'x'.repeat(40_000) } });
    assert.equal(grande.status, 400);
    const naoTexto = await api.chamar('POST', '/api/sessao', { corpo: { login: { $ne: 1 }, senha: 123 } });
    assert.equal(naoTexto.status, 400);
    assert.equal((await api.chamar('GET', '/api/inexistente')).status, 404);
    assert.equal(acoes(api).length, 0, 'entradas malformadas não geram evento de login');
  });
});

test('erro interno devolve 500 genérico e o log não contém senha nem corpo', async () => {
  await comApi({}, async (api) => {
    api.repositorio.buscarPorLogin = async () => { throw new Error(`falha com senha=${SENHA_ADMIN}`); };
    const resposta = await api.entrar();
    assert.equal(resposta.status, 500);
    assert.deepEqual(resposta.corpo, { codigo: 'ERRO_INTERNO', mensagem: 'Erro interno. Tente novamente.' });
    assert.ok(api.logsDeErro.length > 0);
    assert.ok(!api.logsDeErro.join('\n').includes(SENHA_ADMIN));
    assert.doesNotMatch(resposta.texto, /senha=|Error:|\.js/);
  });
});

test('não há CORS na API: nenhuma resposta traz Access-Control-*', async () => {
  await comApi({}, async (api) => {
    const resposta = await fetch(`${api.base}/api/sessao`, { headers: { origin: 'http://localhost:5173' } });
    assert.equal(resposta.headers.get('access-control-allow-origin'), null);
  });
});

// ---------------------------------------------------------------- Fatia 5: endurecimento do login

test('rate limit por IP: passado o teto da janela, POST /api/sessao responde 429 genérico, mesmo com a senha certa', async () => {
  await comApi({ limiteDeLogin: { teto: 5, janelaMs: 60_000 } }, async (api) => {
    for (let i = 0; i < 5; i += 1) assert.equal((await api.entrar('fantasma', 'qualquer-senha')).status, 401);
    const barrada = await api.entrar('admin', SENHA_ADMIN);
    assert.equal(barrada.status, 429);
    assert.deepEqual(barrada.corpo, { codigo: 'MUITAS_TENTATIVAS', mensagem: 'Muitas tentativas. Aguarde alguns minutos.' });
    assert.equal(barrada.cabecalhos.get('set-cookie'), null);
    assert.equal(api.carteira.chamadas.abrirSessao, 0, 'nem chega à wallet');

    api.avancar(60_001);
    assert.equal((await api.entrar('admin', SENHA_ADMIN)).status, 200, 'a janela seguinte volta a atender');
  });
});

test('rate limit: a resposta é a mesma para usuário que existe ou não e o tempo continua equalizado', async () => {
  await comApi({ limiteDeLogin: { teto: 2 } }, async (api) => {
    await api.entrar('admin', 'errada-errada-1');
    await api.entrar('fantasma', 'errada-errada-1');
    const [a, b] = [await api.entrar('admin', 'errada-errada-1'), await api.entrar('fantasma', 'errada-errada-1')];
    assert.deepEqual([a.status, a.corpo], [b.status, b.corpo]);
    assert.ok(api.falsoChamadas.conferidorFalso >= 1, 'usuário inexistente gasta o mesmo custo do hash');
  });
});

test('auditoria de usuário INEXISTENTE é agregada por janela e IP, sem perder o encadeamento: uma linha + um resumo', async () => {
  await comApi({ limiteDeLogin: { teto: 1000 } }, async (api) => {
    for (let i = 0; i < 50; i += 1) await api.entrar(`fantasma-${i}`, 'senha-qualquer-1');
    assert.deepEqual(acoes(api), ['LOGIN_FALHA'], 'a tabela não infla: 50 tentativas, 1 linha');

    api.avancar(15 * 60 * 1000 + 1);
    await api.casosDeUsoDeSessao.descarregarAuditoriaAgregada();
    const resumo = api.eventosDeAuditoria.at(-1);
    assert.deepEqual([resumo.acao, resumo.entidade, resumo.registroId], ['LOGIN_FALHA_AGREGADA', 'sessao', 49]);
    assert.equal(acoes(api).length, 2);
    await api.casosDeUsoDeSessao.descarregarAuditoriaAgregada();
    assert.equal(acoes(api).length, 2, 'o resumo é gravado uma só vez');

    // Nova falha depois da janela abre outra janela e também fecha a anterior com o resumo.
    for (let i = 0; i < 3; i += 1) await api.entrar('outro-fantasma', 'senha-qualquer-1');
    api.avancar(15 * 60 * 1000 + 1);
    await api.entrar('mais-um', 'senha-qualquer-1');
    assert.deepEqual(acoes(api).slice(2), ['LOGIN_FALHA', 'LOGIN_FALHA_AGREGADA', 'LOGIN_FALHA']);
  });
});

test('falhas de usuário REAL continuam com uma linha por falha (o bloqueio por login já as limita)', async () => {
  await comApi({ limiteDeLogin: { teto: 1000 } }, async (api) => {
    for (let i = 0; i < 3; i += 1) await api.entrar('admin', 'senha-errada-12');
    assert.deepEqual(acoes(api), ['LOGIN_FALHA', 'LOGIN_FALHA', 'LOGIN_FALHA']);
    assert.ok(api.eventosDeAuditoria.every((e) => e.intervenienteId === api.admin.id));
  });
});
