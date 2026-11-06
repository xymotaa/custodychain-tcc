// Autoria: Lucas Barros Mota (2026)
// Fallback do nome do responsável: só o administrador lista usuários na API real (403 para os demais perfis).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listarUsuariosSePermitido, criarResolvedorDeNome } from './consultas.js';

const erroHttp = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

test('listarUsuariosSePermitido: 403 vira lista vazia; outros erros continuam falhando', async () => {
  assert.deepEqual(await listarUsuariosSePermitido(() => Promise.reject(erroHttp(403))), []);
  assert.deepEqual(await listarUsuariosSePermitido(() => Promise.resolve([{ id: 'u1', nome: 'Ana' }])), [{ id: 'u1', nome: 'Ana' }]);
  await assert.rejects(listarUsuariosSePermitido(() => Promise.reject(erroHttp(500))), { status: 500 });
});

test('nome do responsável: do cadastro de usuários; sem ele, do próprio vestígio; senão "Desconhecido"', () => {
  const vestigios = [{ responsavelId: 'u2', responsavelNome: 'Bruno (do vestígio)' }];
  const comUsuarios = criarResolvedorDeNome([{ id: 'u2', nome: 'Bruno Silva' }], vestigios);
  assert.equal(comUsuarios('u2'), 'Bruno Silva');

  const semUsuarios = criarResolvedorDeNome([], vestigios); // o que acontece após o 403
  assert.equal(semUsuarios('u2'), 'Bruno (do vestígio)');
  assert.equal(semUsuarios('u9'), 'Desconhecido');
});
