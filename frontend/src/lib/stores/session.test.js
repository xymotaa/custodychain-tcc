// Autoria: Lucas Barros Mota (2026)
// Sessão de exibição: o sinal de troca de senha obrigatória só existe quando o servidor o informa (modo api).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { sessao, definirSessao, limparSessao, trocaDeSenhaPendente } from './session.js';

beforeEach(() => limparSessao());

const BASE = { id: '1', nome: 'Ana', login: 'ana', perfil: 'central', senha: 'nunca-guardar' };

test('sem deveTrocarSenha (modo simulado) a sessão guarda só os dados de exibição e não há troca pendente', () => {
  definirSessao(BASE);
  assert.deepEqual(get(sessao), { id: '1', nome: 'Ana', login: 'ana', perfil: 'central' });
  assert.equal(get(trocaDeSenhaPendente), false);
});

test('deveTrocarSenha=true do servidor marca a troca pendente; false a libera', () => {
  definirSessao({ ...BASE, deveTrocarSenha: true });
  assert.equal(get(sessao).deveTrocarSenha, true);
  assert.equal(get(trocaDeSenhaPendente), true);
  definirSessao({ ...BASE, deveTrocarSenha: false });
  assert.equal(get(trocaDeSenhaPendente), false);
});

test('sem sessão não há troca pendente', () => {
  assert.equal(get(trocaDeSenhaPendente), false);
});
