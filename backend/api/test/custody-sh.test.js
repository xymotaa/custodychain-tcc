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

// ------------------------------------------------------------------------- Fatia 3: demonstração e upgrade

const { spawnSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..', '..', '..');
const SCRIPT_DE_ADULTERACAO = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'adulteracao.js'), 'utf8');
const codigoDoScript = SCRIPT_DE_ADULTERACAO.split('\n').filter((linha) => !linha.trim().startsWith('//')).join('\n');
const rodar = (...argumentos) => spawnSync('bash', [path.join(RAIZ, 'custody.sh'), ...argumentos], { input: '', encoding: 'utf8', timeout: 20_000 });

test('simular-adulteracao e restaurar-adulteracao existem e exigem um RE válido', () => {
  for (const comando of ['simular-adulteracao', 'restaurar-adulteracao']) {
    assert.match(script, new RegExp(`${comando}\\)`));
    for (const invalido of [[], ['RE-2026'], ["RE-2026-0001'; DROP TABLE vestigio; --"], ['qualquer coisa']]) {
      const resultado = rodar(comando, ...invalido);
      assert.equal(resultado.status, 1, `${comando} ${invalido}`);
      assert.match(resultado.stderr, /Informe o rótulo de evidência/);
    }
  }
});

test('simular-adulteracao recusa rodar sem a confirmação digitada ou com confirmação diferente do RE', { skip: !fs.existsSync(path.join(RAIZ, 'backend', '.env')) && 'sem backend/.env' }, () => {
  const semConfirmacao = rodar('simular-adulteracao', 'RE-2026-0001');
  assert.equal(semConfirmacao.status, 1);
  assert.match(semConfirmacao.stderr, /nada foi alterado/);
  const errada = spawnSync('bash', [path.join(RAIZ, 'custody.sh'), 'simular-adulteracao', 'RE-2026-0001'], { input: 'RE-2026-0002\n', encoding: 'utf8', timeout: 20_000 });
  assert.equal(errada.status, 1);
  assert.match(errada.stderr, /nada foi alterado/);
});

test('simular-adulteracao: confirmação antes do Node, trap que recria a proteção e nenhum comando destrutivo global', () => {
  const funcao = codigo.slice(codigo.indexOf('cmd_simular_adulteracao() {'), codigo.indexOf('cmd_restaurar_adulteracao() {'));
  assert.ok(funcao.indexOf('read -r confirmacao') < funcao.indexOf('executar_adulteracao simular'), 'a confirmação vem antes da simulação');
  assert.match(funcao, /trap 'executar_adulteracao proteger \|\| true' EXIT INT TERM/);
  assert.doesNotMatch(codigo, /DROP\s+(DATABASE|SCHEMA|TABLE)|TRUNCATE|DELETE\s+FROM|MYSQL_ROOT|mysql\s+-u|mysqladmin/i);
  assert.doesNotMatch(codigo, /docker\s+exec|docker\s+compose.*\bexec\b/);
});

test('adulteracao.js só mexe em vestigio e no trigger trg_vestigio_bu do banco do projeto, sem apagar dado', () => {
  assert.doesNotMatch(codigoDoScript, /DROP\s+(DATABASE|SCHEMA|TABLE)|TRUNCATE|DELETE\s+FROM|ALTER\s+TABLE|GRANT|CREATE\s+(DATABASE|USER)/i);
  assert.doesNotMatch(codigoDoScript, /\bUSE [`\w]/, 'não troca de banco');
  assert.doesNotMatch(codigoDoScript, /MYSQL_ROOT|'root'|"root"/);
  const dropTrigger = [...codigoDoScript.matchAll(/DROP TRIGGER ([^`'"\s;]+)/g)].map((m) => m[1]);
  assert.deepEqual(dropTrigger, ['${TRIGGER}']);
  assert.match(codigoDoScript, /const TRIGGER = 'trg_vestigio_bu'/);
  const tabelasAlteradas = [...codigoDoScript.matchAll(/UPDATE\s+(\$\{TABELA\}|\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(tabelasAlteradas)], ['${TABELA}']);
  assert.match(codigoDoScript, /const TABELA = 'vestigio'/);
  assert.match(codigoDoScript, /opcoesConexao\('ddl', banco\)/, 'conecta com o papel DDL no banco do projeto');
  assert.match(codigoDoScript, /env\.MYSQL_DATABASE/);
});

test('deploy-cc faz upgrade pela sequência commitada, sem derrubar a rede nem usar filtros globais', () => {
  const funcao = codigo.slice(codigo.indexOf('cmd_deploy_cc() {'), codigo.indexOf('# ------', codigo.indexOf('cmd_deploy_cc() {')));
  assert.match(funcao, /querycommitted/);
  assert.match(funcao, /alvo_sequencia=\$\(\(\$\{sequencia_commitada:-0\} \+ 1\)\)/);
  assert.match(funcao, /-ccv "\$alvo_versao" -ccs "\$alvo_sequencia"/);
  assert.match(funcao, /nada a fazer/);
  assert.doesNotMatch(funcao, /down|prune|docker\s+(rm|stop|kill|rmi|ps)/);
});

// ------------------------------------------------------------- Itens de revisão da Fatia 3

const corpoDaFuncao = (nome) => codigo.slice(codigo.indexOf(`${nome}() {`), codigo.indexOf('\n}\n', codigo.indexOf(`${nome}() {`)));

test('up chama a proteção do vestígio DEPOIS do MySQL saudável e das migrations; status só avisa, sem alterar', () => {
  const up = corpoDaFuncao('cmd_up');
  const posicoes = ['aguardar_mysql_saudavel', 'npm run --silent migrate', 'garantir_protecao_do_vestigio', 'iniciar_servico wallet'].map((trecho) => up.indexOf(trecho));
  assert.ok(posicoes.every((p) => p >= 0), `trechos ausentes em cmd_up: ${posicoes}`);
  assert.deepEqual(posicoes, [...posicoes].sort((a, b) => a - b), 'ordem: saudável, migrations, proteção, serviços');
  assert.match(corpoDaFuncao('garantir_protecao_do_vestigio'), /executar_adulteracao proteger/);

  const status = corpoDaFuncao('cmd_status');
  assert.match(status, /information_schema\.triggers/);
  assert.match(status, /trg_vestigio_bu/);
  assert.match(status, /AVISO: o trigger trg_vestigio_bu/);
  assert.doesNotMatch(status, /DROP|CREATE|INSERT|UPDATE |executar_adulteracao/, 'status não altera nada');
});

// Executa a função PURA de custody.sh (sem rede, sem Docker) com entradas fabricadas.
const classificar = (codigoDeSaida, saida) => spawnSync('bash', ['-c', `
  NOME_CHAINCODE=custodychain
  source <(sed -n '/^classificar_consulta_commitada() {/,/^}/p' "$1")
  classificar_consulta_commitada "$2" "$3"`, '_', path.join(RAIZ, 'custody.sh'), String(codigoDeSaida), saida], { encoding: 'utf8' }).stdout.trim();

test('deploy-cc: "não commitado" (primeira instalação) é distinto de erro de consulta', () => {
  assert.equal(classificar(0, 'Committed chaincode definitions on channel mychannel:\nName: custodychain, Version: 1.0, Sequence: 1'), 'commitado');
  assert.equal(classificar(1, 'Error: query failed with status: 500 - namespace custodychain is not defined'), 'nao_commitado');
  assert.equal(classificar(1, "Error: chaincode definition for 'custodychain' on channel 'mychannel' not found"), 'nao_commitado');
  for (const saida of [
    '',
    'Error: failed to retrieve endorser configuration: context deadline exceeded',
    'Error: x509: certificate signed by unknown authority',
    'Error: channel mychannel not found',
    'Error: query failed with status: 500 - namespace outrocc is not defined',
  ]) {
    assert.equal(classificar(1, saida), 'erro', saida);
  }
  const deploy = corpoDaFuncao('cmd_deploy_cc');
  assert.doesNotMatch(deploy, /querycommitted[^\n]*\|\| true/, 'a falha da consulta não pode mais ser engolida');
  assert.ok(deploy.indexOf('classificar_consulta_commitada') < deploy.indexOf('./network.sh deployCC'), 'o erro aborta antes de implantar');
});
