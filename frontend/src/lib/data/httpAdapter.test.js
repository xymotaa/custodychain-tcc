// Autoria: Lucas Barros Mota (2026)
// httpAdapter com fetch falso: login/logout/sessão, usuários (202 + polling), troca de senha e operações ainda não implementadas.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as http from './httpAdapter.js';
import { sessao, limparSessao } from '../stores/session.js';
import { get } from 'svelte/store';

const resposta = (status, corpo) => ({ ok: status < 400, status, text: async () => (corpo === undefined ? '' : JSON.stringify(corpo)) });
const ADMIN = { id: '1', login: 'admin', nome: 'Ana', perfil: 'administrador', deveTrocarSenha: false };

let chamadas;
const falso = (...respostas) => {
  chamadas = [];
  http.configurarFetch(async (url, opcoes) => { chamadas.push({ url, ...opcoes }); return respostas.shift(); });
};

let esperas;
beforeEach(() => {
  limparSessao();
  esperas = [];
  http.configurarEspera(async (ms) => { esperas.push(ms); });
});

test('login chama POST /api/sessao com JSON e define a sessão de exibição (sem senha)', async () => {
  falso(resposta(200, { usuario: ADMIN }));
  const usuario = await http.login({ login: ' admin ', senha: 'senha-longa-123' });
  assert.deepEqual(usuario, ADMIN);
  assert.equal(chamadas[0].url, '/api/sessao');
  assert.equal(chamadas[0].method, 'POST');
  assert.equal(chamadas[0].credentials, 'same-origin');
  assert.deepEqual(JSON.parse(chamadas[0].body), { login: 'admin', senha: 'senha-longa-123' });
  assert.deepEqual(get(sessao), { id: '1', nome: 'Ana', login: 'admin', perfil: 'administrador', deveTrocarSenha: false });
});

test('login com credenciais inválidas lança mensagem genérica e não cria sessão', async () => {
  falso(resposta(401, { codigo: 'CREDENCIAIS_INVALIDAS', mensagem: 'x' }));
  await assert.rejects(http.login({ login: 'admin', senha: 'errada' }), /Usuário ou senha inválidos/);
  assert.equal(get(sessao), null);
});

test('login com API fora do ar e erro do servidor viram mensagens claras', async () => {
  http.configurarFetch(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), /Não foi possível falar com o servidor/);
  falso(resposta(503, { codigo: 'SERVICO_INDISPONIVEL', mensagem: 'Serviço temporariamente indisponível.' }));
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), /temporariamente indisponível/);
});

test('logout chama DELETE /api/sessao e limpa a sessão local mesmo se a API falhar', async () => {
  falso(resposta(200, { usuario: ADMIN }), resposta(204));
  await http.login({ login: 'admin', senha: 'senha-longa-123' });
  await http.logout();
  assert.equal(chamadas[1].method, 'DELETE');
  assert.equal(get(sessao), null);

  falso(resposta(200, { usuario: ADMIN }));
  await http.login({ login: 'admin', senha: 'senha-longa-123' });
  http.configurarFetch(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(http.logout());
  assert.equal(get(sessao), null);
});

test('sessaoAtual devolve o usuário ou null (e limpa o estado) em 401', async () => {
  falso(resposta(200, { usuario: ADMIN }));
  assert.equal((await http.sessaoAtual()).login, 'admin');
  falso(resposta(401, { codigo: 'SESSAO_INVALIDA', mensagem: 'x' }));
  assert.equal(await http.sessaoAtual(), null);
  assert.equal(get(sessao), null);
});

test('as demais operações do contrato falham com "não implementado nesta fatia"', async () => {
  for (const operacao of ['listarProcessos', 'listarVestigios', 'obterVestigio', 'cadastrarVestigio', 'registrarEvento', 'linhaDoTempo', 'verificarIntegridade']) {
    await assert.rejects(http[operacao](), /não implementado nesta fatia/, operacao);
  }
});

test('resposta não-JSON (ex.: página de erro do proxy) vira erro claro, não SyntaxError', async () => {
  http.configurarFetch(async () => ({ ok: false, status: 502, text: async () => '<html>Bad Gateway</html>' }));
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), (erro) => erro.status === 502 && !(erro instanceof SyntaxError)
    && /Falha ao processar/.test(erro.message));
});

// ------------------------------------------------------------------ usuários e troca de senha (API assíncrona)

const OP1 = 'urn:uuid:11111111-1111-1111-1111-111111111111';
const OP2 = 'urn:uuid:22222222-2222-2222-2222-222222222222';
const OP3 = 'urn:uuid:33333333-3333-3333-3333-333333333333';
const estado = (estadoDaOperacao, erro = null) => resposta(200, { operationId: OP1, estado: estadoDaOperacao, erro, resultado: null });
const NOVO = { nome: ' Carla Central ', login: ' central ', senha: 'senha-inicial-12', perfil: 'central' };

test('listarUsuarios chama GET /api/usuarios e devolve a lista (dados reais: simulado=false)', async () => {
  const usuarios = [{ id: '1', login: 'admin', nome: 'Ana', perfil: 'administrador', situacao: 'ATIVO', simulado: false }];
  falso(resposta(200, { usuarios }));
  assert.deepEqual(await http.listarUsuarios(), usuarios);
  assert.equal(chamadas[0].url, '/api/usuarios');
  assert.equal(chamadas[0].method, 'GET');
});

test('listarUsuarios propaga 403 como erro com a mensagem do servidor', async () => {
  falso(resposta(403, { codigo: 'ACESSO_NEGADO', mensagem: 'Seu perfil não tem permissão para esta operação.' }));
  await assert.rejects(http.listarUsuarios(), (erro) => erro.status === 403 && /não tem permissão/.test(erro.message));
});

test('criarUsuario esconde o 202: envia o cadastro, consulta cada operação até PUBLICADO e resolve com o usuário ATIVO', async () => {
  falso(
    resposta(202, { usuario: { id: '7', login: 'central', nome: 'Carla Central', perfil: 'central', situacao: 'GERADO', simulado: false },
      operacoes: [{ operationId: OP1, tipo: 'DID_REGISTRO' }, { operationId: OP2, tipo: 'DID_ATIVACAO' }, { operationId: OP3, tipo: 'VC_PERMISSAO' }] }),
    estado('PENDENTE'), estado('PROCESSANDO'), estado('PUBLICADO'), // OP1
    resposta(200, { operationId: OP2, estado: 'PUBLICADO', erro: null, resultado: {} }),
    resposta(200, { operationId: OP3, estado: 'PUBLICADO', erro: null, resultado: {} }),
  );
  const usuario = await http.criarUsuario(NOVO);

  assert.equal(usuario.situacao, 'ATIVO');
  assert.equal(usuario.id, '7');
  assert.equal(chamadas[0].method, 'POST');
  assert.equal(chamadas[0].url, '/api/usuarios');
  assert.deepEqual(JSON.parse(chamadas[0].body), { nome: 'Carla Central', login: 'central', senha: 'senha-inicial-12', perfil: 'central' });
  assert.deepEqual(chamadas.slice(1).map((c) => c.url), [`/api/operacoes/${encodeURIComponent(OP1)}`, `/api/operacoes/${encodeURIComponent(OP1)}`,
    `/api/operacoes/${encodeURIComponent(OP1)}`, `/api/operacoes/${encodeURIComponent(OP2)}`, `/api/operacoes/${encodeURIComponent(OP3)}`]);
  assert.deepEqual(esperas, [500, 500], 'espera entre as consultas, nunca depois do PUBLICADO');
});

test('criarUsuario: operação em FALHA vira erro legível (sem o 202 aparecer para a tela)', async () => {
  falso(
    resposta(202, { usuario: { id: '7' }, operacoes: [{ operationId: OP1 }] }),
    estado('FALHA', { codigo: 'CC_ESTADO_INVALIDO', mensagem: 'DID não está pendente' }),
  );
  await assert.rejects(http.criarUsuario(NOVO), (erro) => erro.codigo === 'CC_ESTADO_INVALIDO' && /não foi concluída/.test(erro.message));

  falso(resposta(202, { usuario: { id: '7' }, operacoes: [{ operationId: OP1 }] }), estado('FALHA', { codigo: 'EXPIRADA', mensagem: 'x' }));
  await assert.rejects(http.criarUsuario(NOVO), /tempo para concluir a operação expirou/);
});

test('criarUsuario: passou de ~15 s sem concluir lança EM_ANDAMENTO (a operação segue no servidor)', async () => {
  http.configurarFetch(async (url, opcoes) => {
    if (opcoes.method === 'POST') return resposta(202, { usuario: { id: '7' }, operacoes: [{ operationId: OP1 }] });
    return estado('PENDENTE');
  });
  await assert.rejects(http.criarUsuario(NOVO), (erro) => erro.codigo === 'EM_ANDAMENTO' && /continua em andamento/.test(erro.message));
  assert.equal(esperas.reduce((total, ms) => total + ms, 0), 15_500);
});

test('criarUsuario: erros do POST chegam como mensagens do servidor (login em uso, senha curta, sem permissão)', async () => {
  falso(resposta(409, { codigo: 'LOGIN_EM_USO', mensagem: 'Este login já está em uso.' }));
  await assert.rejects(http.criarUsuario(NOVO), (erro) => erro.status === 409 && erro.message === 'Este login já está em uso.');
  falso(resposta(400, { codigo: 'REQUISICAO_INVALIDA', mensagem: 'A senha deve ter entre 12 e 200 caracteres.' }));
  await assert.rejects(http.criarUsuario({ ...NOVO, senha: 'curta' }), /pelo menos|entre 12/);
  assert.equal(chamadas.length, 1, 'nenhuma consulta de operação quando o POST falha');
});

test('trocarSenha: POST /api/sessao/senha, espera a rotação confirmar e resolve com a sessão já liberada', async () => {
  const liberado = { ...ADMIN, perfil: 'central', login: 'central', deveTrocarSenha: false };
  falso(
    resposta(200, { usuario: { ...liberado, deveTrocarSenha: true } }), // login
    resposta(202, { operationId: OP1 }),
    estado('PENDENTE'), estado('PUBLICADO'),
    resposta(200, { usuario: liberado }), // GET /api/sessao depois da confirmação
  );
  await http.login({ login: 'central', senha: 'provisoria-12345' });
  assert.equal(get(sessao).deveTrocarSenha, true);

  const usuario = await http.trocarSenha({ senhaAtual: 'provisoria-12345', novaSenha: 'nova-senha-bem-forte' });

  assert.equal(usuario.deveTrocarSenha, false);
  assert.equal(get(sessao).deveTrocarSenha, false, 'a tela é liberada pelo estado da sessão');
  assert.equal(chamadas[1].url, '/api/sessao/senha');
  assert.deepEqual(JSON.parse(chamadas[1].body), { senhaAtual: 'provisoria-12345', novaSenha: 'nova-senha-bem-forte' });
  assert.equal(chamadas.at(-1).url, '/api/sessao');
});

test('trocarSenha: senha atual incorreta e rotação em FALHA viram erros e mantêm a troca pendente', async () => {
  falso(resposta(403, { codigo: 'SENHA_ATUAL_INCORRETA', mensagem: 'A senha atual está incorreta.' }));
  await assert.rejects(http.trocarSenha({ senhaAtual: 'x', novaSenha: 'nova-senha-bem-forte' }), /senha atual está incorreta/);

  falso(resposta(202, { operationId: OP1 }), estado('FALHA', { codigo: 'CC_VERSAO_CONFLITANTE', mensagem: 'versão' }));
  await assert.rejects(http.trocarSenha({ senhaAtual: 'x', novaSenha: 'nova-senha-bem-forte' }), (erro) => erro.codigo === 'CC_VERSAO_CONFLITANTE');
});

test('401 SESSAO_INVALIDA em qualquer chamada limpa a sessão local (volta ao login)', async () => {
  falso(resposta(200, { usuario: ADMIN }), resposta(401, { codigo: 'SESSAO_INVALIDA', mensagem: 'Sessão inexistente ou expirada.' }));
  await http.login({ login: 'admin', senha: 'senha-longa-123' });
  assert.ok(get(sessao));
  await assert.rejects(http.listarUsuarios());
  assert.equal(get(sessao), null);
});

test('403 TROCA_SENHA_OBRIGATORIA chega com o código para a tela decidir', async () => {
  falso(resposta(403, { codigo: 'TROCA_SENHA_OBRIGATORIA', mensagem: 'Troque a senha provisória antes de continuar.' }));
  await assert.rejects(http.listarUsuarios(), (erro) => erro.codigo === 'TROCA_SENHA_OBRIGATORIA' && erro.status === 403);
});
