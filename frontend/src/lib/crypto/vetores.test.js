// Autoria: Lucas Barros Mota (2026)
// O hash do vestígio (v2, L1: com local e instante da coleta) calculado no navegador precisa ser idêntico ao que a API recalcula: os dois lados são
// testados contra os mesmos vetores de backend/contracts/vestigio-hash-vectors.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dadosAncoraveis } from '../domain/vestigio.js';
import { jsonCanonico, sha256DeObjeto } from './hash.js';

const ARQUIVO = fileURLToPath(new URL('../../../../backend/contracts/vestigio-hash-vectors.json', import.meta.url));
const { vectors } = JSON.parse(readFileSync(ARQUIVO, 'utf8'));

for (const vetor of vectors) {
  test(`vetor compartilhado "${vetor.name}": mesmo JSON canônico e mesmo SHA-256 do backend`, async () => {
    const { anexoSha256, ...resto } = vetor.entrada;
    const ancoravel = dadosAncoraveis({ ...resto, anexo: anexoSha256 ? { sha256: anexoSha256 } : null });
    assert.equal(jsonCanonico(ancoravel), vetor.canonical);
    assert.equal(await sha256DeObjeto(ancoravel), vetor.sha256);
  });
}
