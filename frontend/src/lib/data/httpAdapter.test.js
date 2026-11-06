// Autoria: Lucas Barros Mota (2026)
// httpAdapter com fetch falso: login/logout/sessão e operações ainda não implementadas.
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

beforeEach(() => limparSessao());

test('login chama POST /api/sessao com JSON e define a sessão de exibição (sem senha)', async () => {
  falso(resposta(200, { usuario: ADMIN }));
  const usuario = await http.login({ login: ' admin ', senha: 'senha-longa-123' });
  assert.deepEqual(usuario, ADMIN);
  assert.equal(chamadas[0].url, '/api/sessao');
  assert.equal(chamadas[0].method, 'POST');
  assert.equal(chamadas[0].credentials, 'same-origin');
  assert.deepEqual(JSON.parse(chamadas[0].body), { login: 'admin', senha: 'senha-longa-123' });
  assert.deepEqual(get(sessao), { id: '1', nome: 'Ana', login: 'admin', perfil: 'administrador' });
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
  for (const operacao of ['listarProcessos', 'listarVestigios', 'obterVestigio', 'cadastrarVestigio', 'registrarEvento', 'linhaDoTempo', 'verificarIntegridade', 'listarUsuarios', 'criarUsuario']) {
    await assert.rejects(http[operacao](), /não implementado nesta fatia/, operacao);
  }
});

test('resposta não-JSON (ex.: página de erro do proxy) vira erro claro, não SyntaxError', async () => {
  http.configurarFetch(async () => ({ ok: false, status: 502, text: async () => '<html>Bad Gateway</html>' }));
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), (erro) => erro.status === 502 && !(erro instanceof SyntaxError)
    && /Falha ao processar/.test(erro.message));
});
