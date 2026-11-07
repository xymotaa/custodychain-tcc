// Autoria: Lucas Barros Mota (2026)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { revalidarSessaoLocal } from './sessaoInicial.js';
import * as http from './data/httpAdapter.js';
import { sessao, definirSessao, limparSessao } from './stores/session.js';

const USUARIO = { id: '1', login: 'admin', nome: 'Ana', perfil: 'administrador', deveTrocarSenha: false };
const resposta = (status, corpo) => ({ ok: status < 400, status, text: async () => JSON.stringify(corpo) });

beforeEach(() => limparSessao());

test('modo mock (sem consulta) ou sem sessão local: nada é consultado', async () => {
  assert.equal(await revalidarSessaoLocal({ consultarSessao: undefined, possuiSessaoLocal: () => true }), 'ignorada');
  let consultas = 0;
  const consultarSessao = async () => { consultas += 1; return USUARIO; };
  assert.equal(await revalidarSessaoLocal({ consultarSessao, possuiSessaoLocal: () => false }), 'ignorada');
  assert.equal(consultas, 0);
});

test('modo api: sessão local com servidor que responde 401 é limpa (o usuário volta ao login)', async () => {
  definirSessao(USUARIO);
  http.configurarFetch(async () => resposta(401, { codigo: 'SESSAO_INVALIDA', mensagem: 'Sessão inexistente ou expirada.' }));
  const desfecho = await revalidarSessaoLocal({ consultarSessao: http.sessaoAtual, possuiSessaoLocal: () => get(sessao) !== null });
  assert.equal(desfecho, 'invalida');
  assert.equal(get(sessao), null);
});

test('modo api: sessão válida é mantida e atualizada; falha de rede não derruba a sessão local', async () => {
  definirSessao({ ...USUARIO, nome: 'Nome antigo' });
  http.configurarFetch(async () => resposta(200, { usuario: USUARIO }));
  assert.equal(await revalidarSessaoLocal({ consultarSessao: http.sessaoAtual, possuiSessaoLocal: () => get(sessao) !== null }), 'valida');
  assert.equal(get(sessao).nome, 'Ana');

  http.configurarFetch(async () => { throw new TypeError('fetch failed'); });
  assert.equal(await revalidarSessaoLocal({ consultarSessao: http.sessaoAtual, possuiSessaoLocal: () => get(sessao) !== null }), 'indeterminada');
  assert.notEqual(get(sessao), null);
});
