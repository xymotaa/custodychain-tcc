// Autoria: Lucas Barros Mota (2026)
// custody.sh nunca pode derrubar a rede Fabric nem usar limpeza global do Docker
// (o `network.sh down` já destruiu um laboratório do usuário; ver claude.md).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'custody.sh'), 'utf8');
// Linhas de comentário podem citar o comando proibido para explicar a regra.
const codigo = script.split('\n').filter((linha) => !linha.trim().startsWith('#')).join('\n');

test('custody.sh não chama network.sh down nem prune', () => {
  assert.doesNotMatch(codigo, /network\.sh\s+down/);
  assert.doesNotMatch(codigo, /prune/);
});

test('custody.sh não usa filtros globais do Docker nem toca contêineres alheios', () => {
  assert.doesNotMatch(codigo, /docker\s+(rm|stop|kill|rmi)\s+.*\$\(/);
  assert.doesNotMatch(codigo, /docker\s+ps\b/);
  assert.doesNotMatch(codigo, /lab-|supabase_|custodychain-ipfs|custodychain-lab-mysql/);
});

test('custody.sh usa set -euo pipefail e só opera no projeto compose cctcc', () => {
  assert.match(script, /^set -euo pipefail$/m);
  assert.match(codigo, /docker compose -p cctcc/);
});

test('custody.sh só sinaliza processos pelo PID file validado e nunca por nome ou em lote', () => {
  assert.doesNotMatch(codigo, /\b(pkill|killall)\b/);
  assert.doesNotMatch(codigo, /kill\s+(-\w+\s+)?(-1|0)\b/);
  const matadores = codigo.split('\n').filter((linha) => /(^|[\s;(&|])kill\s/.test(linha) && !/kill\s+-0/.test(linha));
  assert.deepEqual(matadores.map((linha) => linha.trim()), ['kill "$pid"']);
  assert.match(codigo, /\/proc\/\$pid\/cmdline/, 'o PID precisa ser conferido também pela linha de comando');
});

test('custody.sh não remove nem derruba nada além dos próprios PID files e do tarball do chaincode', () => {
  assert.doesNotMatch(codigo, /rm\s+-\w*[rR]/);
  assert.doesNotMatch(codigo, /docker\s+compose\b.*\bdown\b/);
  const remocoes = codigo.split('\n').filter((linha) => /\brm\s/.test(linha)).map((linha) => linha.trim());
  assert.deepEqual(remocoes, [
    'rm -f "$(arquivo_pid "$nome")"',
    'rm -f "$(arquivo_pid "$nome")"',
    'rm -f "$FABRIC_NETWORK_DIR/$NOME_CHAINCODE.tar.gz"',
  ]);
});
