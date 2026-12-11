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
  // Única listagem permitida: somente leitura, sem filtro; a seleção é feita em bash por nome exato.
  const listagens = codigo.split('\n').filter((linha) => /docker\s+ps\b/.test(linha));
  assert.ok(listagens.length > 0 && listagens.every((linha) => linha.includes("docker ps -a --format '{{.Names}}'")));
  assert.doesNotMatch(codigo, /--filter|\bps\s+-\w*q|docker\s+(system|container|image|volume|network)\s+prune|docker\s+(image|rmi)\b/);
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

test('custody.sh só remove: PID files, o tarball do chaincode e, em fabric-reset, itens da lista fechada', () => {
  assert.doesNotMatch(codigo, /docker\s+compose\b.*\bdown\b/);
  const remocoes = codigo.split('\n').filter((linha) => /\brm\s/.test(linha)).map((linha) => linha.trim());
  assert.deepEqual(remocoes, [
    'rm -f "$(arquivo_pid "$nome")"',
    'rm -f "$(arquivo_pid "$nome")"',
    'rm -f "$FABRIC_NETWORK_DIR/$NOME_CHAINCODE.tar.gz"',
    'rm -rf -- "$caminho" 2>/dev/null || true',
    'docker run --rm -v "$REDE_FABRIC:/dados" "$IMAGEM_DE_LIMPEZA" rm -rf -- "/dados/${caminho#"$REDE_FABRIC"/}"',
    'for item in "${conteineres[@]}"; do if docker rm -f -- "$item" >/dev/null; then echo "contêiner removido: $item"; else echo "FALHA ao remover contêiner: $item" >&2; falhadas+=("$item"); fi; done',
    'for item in "${volumes[@]}"; do if docker volume rm -- "$item" >/dev/null; then echo "volume removido: $item"; else echo "FALHA ao remover volume: $item" >&2; falhadas+=("$item"); fi; done',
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
  // O único `docker exec` do script é o dump do `backup` (testado abaixo); nada mais entra no contêiner.
  const execs = codigo.split('\n').filter((linha) => /docker\s+exec|docker\s+compose.*\bexec\b/.test(linha));
  assert.equal(execs.length, 1);
  assert.match(execs[0], /^\s*docker exec "\$CONTEINER_MYSQL" sh -c 'MYSQL_PWD="\$MYSQL_DDL_PASSWORD" exec mysqldump /);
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
  const funcao = codigo.slice(codigo.indexOf('cmd_deploy_cc() {'), codigo.indexOf('SCRIPT_ADULTERACAO='));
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

// ------------------------------------------------------------- Fatia 5: TLS do gateway (CA local do projeto)

const os = require('node:os');
const crypto = require('node:crypto');

test('custody.sh: gateway só em HTTPS, validado com a CA local; nunca -k, --insecure nem validação desligada', () => {
  assert.doesNotMatch(codigo, /curl[^\n]*(\s-k\b|--insecure)/);
  assert.doesNotMatch(codigo, /NODE_TLS_REJECT_UNAUTHORIZED|rejectUnauthorized/);
  assert.doesNotMatch(codigo, /http:\/\/127\.0\.0\.1:\$\(porta_do_servico gateway\)/);
  assert.match(codigo, /https:\/\/127\.0\.0\.1:\$\(porta_do_servico gateway\)\/saude" 200 --cacert "\$PASTA_CERTIFICADOS\/ca\.pem"/);
  assert.match(corpoDaFuncao('cmd_status'), /curl -s --cacert "\$PASTA_CERTIFICADOS\/ca\.pem" "https:\/\/127\.0\.0\.1:/);
  assert.match(corpoDaFuncao('iniciar_servico'), /export GATEWAY_TLS_CERT="\$PASTA_CERTIFICADOS\/gateway\.pem" GATEWAY_TLS_KEY="\$PASTA_CERTIFICADOS\/gateway\.key"/);
  const up = corpoDaFuncao('cmd_up');
  assert.ok(up.indexOf('garantir_certificados') >= 0 && up.indexOf('garantir_certificados') < up.indexOf('iniciar_servico gateway'), 'certificados antes do gateway');
  assert.ok(up.indexOf('garantir_certificados') < up.indexOf('garantir_chaves_dos_servicos'), 'a CA existe quando o caminho vai ao .env');
});

test('custody.sh: a geração de certificados é só quando ausente, sem imprimir chave e sem arquivo temporário nem rm', () => {
  const funcao = corpoDaFuncao('garantir_certificados');
  assert.match(funcao, /if \[\[ ! -s "\$ca_chave" \|\| ! -s "\$ca_cert" \]\]/);
  assert.match(funcao, /if \[\[ ! -s "\$gw_chave" \|\| ! -s "\$gw_cert" \]\]/);
  assert.match(funcao, /umask 077/);
  assert.match(funcao, /chmod 600 "\$ca_chave" "\$gw_chave"/);
  assert.match(funcao, /subjectAltName=IP:127\.0\.0\.1,DNS:localhost/);
  assert.doesNotMatch(funcao, /\brm\b|\bcat\b|echo[^\n]*(chave|key)\b[^\n]*\$/i);
  assert.doesNotMatch(funcao, /-passout|-passin|pass:/);
});

const rodarGarantirCertificados = (pasta) => spawnSync('bash', ['-c', `
  set -euo pipefail
  PASTA_CERTIFICADOS="$2"
  source <(sed -n '/^garantir_certificados() {/,/^}/p' "$1")
  garantir_certificados`, '_', path.join(RAIZ, 'custody.sh'), pasta], { encoding: 'utf8', timeout: 60_000 });
const sha = (arquivo) => crypto.createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');

test('garantir_certificados (executado de verdade em diretório descartável): cria CA e certificado, permissões restritas, idempotente', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cctcc-certs-'));
  const pasta = path.join(base, 'certs');
  try {
    const primeira = rodarGarantirCertificados(pasta);
    assert.equal(primeira.status, 0, primeira.stderr);
    for (const arquivo of ['ca.key', 'ca.pem', 'gateway.key', 'gateway.pem']) assert.ok(fs.statSync(path.join(pasta, arquivo)).size > 0, arquivo);
    const modo = (arquivo) => (fs.statSync(path.join(pasta, arquivo)).mode & 0o777).toString(8);
    assert.deepEqual([modo('.'), modo('ca.key'), modo('gateway.key')], ['700', '600', '600']);
    assert.ok(!primeira.stdout.includes('PRIVATE KEY') && !primeira.stderr.includes('PRIVATE KEY'), 'chave nunca impressa');

    const texto = (...args) => spawnSync('openssl', args, { encoding: 'utf8' });
    assert.equal(texto('verify', '-CAfile', path.join(pasta, 'ca.pem'), path.join(pasta, 'gateway.pem')).status, 0, 'o certificado é da CA do projeto');
    const detalhes = texto('x509', '-in', path.join(pasta, 'gateway.pem'), '-noout', '-ext', 'subjectAltName,extendedKeyUsage').stdout;
    assert.match(detalhes, /IP Address:127\.0\.0\.1/);
    assert.match(detalhes, /DNS:localhost/);
    assert.match(detalhes, /TLS Web Server Authentication/);

    const antes = ['ca.key', 'ca.pem', 'gateway.key', 'gateway.pem'].map((arquivo) => sha(path.join(pasta, arquivo)));
    assert.equal(rodarGarantirCertificados(pasta).status, 0);
    assert.deepEqual(['ca.key', 'ca.pem', 'gateway.key', 'gateway.pem'].map((arquivo) => sha(path.join(pasta, arquivo))), antes, 'nada é regerado quando já existe');

    // Só o certificado do gateway ausente: reemitido pela MESMA CA (a CA e a chave do gateway não mudam).
    fs.writeFileSync(path.join(pasta, 'gateway.pem'), '');
    assert.equal(rodarGarantirCertificados(pasta).status, 0);
    assert.equal(sha(path.join(pasta, 'ca.pem')), antes[1]);
    assert.equal(texto('verify', '-CAfile', path.join(pasta, 'ca.pem'), path.join(pasta, 'gateway.pem')).status, 0);

    // CA ausente: CA nova e o certificado do gateway é reemitido por ela (o antigo não valeria).
    fs.writeFileSync(path.join(pasta, 'ca.pem'), '');
    assert.equal(rodarGarantirCertificados(pasta).status, 0);
    assert.notEqual(sha(path.join(pasta, 'ca.pem')), antes[1]);
    assert.equal(texto('verify', '-CAfile', path.join(pasta, 'ca.pem'), path.join(pasta, 'gateway.pem')).status, 0);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('servicos.modelo e .gitignore: só nomes e o caminho da CA; certs/ fora do git; nada de segredo fixo', () => {
  const modelo = fs.readFileSync(path.join(RAIZ, 'backend', 'servicos.modelo'), 'utf8');
  assert.match(modelo, /^GATEWAY_CA_CERT=__caminho_da_ca_local__$/m);
  assert.doesNotMatch(modelo, /PRIVATE KEY|NODE_TLS_REJECT_UNAUTHORIZED/);
  assert.match(fs.readFileSync(path.join(RAIZ, '.gitignore'), 'utf8'), /^backend\/certs\/$/m);
});

test('valor_do_modelo: segredo aleatório, caminho da CA local ou valor literal do modelo (nunca imprime em lugar nenhum além do .env)', () => {
  const valor = (linha) => spawnSync('bash', ['-c', `
    PASTA_CERTIFICADOS=/pasta/certs
    source <(sed -n '/^gerar_segredo() {/p;/^valor_do_modelo() {/,/^}/p' "$1")
    valor_do_modelo "$2"`, '_', path.join(RAIZ, 'custody.sh'), linha], { encoding: 'utf8' }).stdout.trim();
  assert.equal(valor('GATEWAY_CA_CERT=__caminho_da_ca_local__'), '/pasta/certs/ca.pem');
  assert.match(valor('WALLET_SERVICE_TOKEN=__gerado_por_custody_sh__'), /^[0-9a-f]{48}$/);
  assert.equal(valor('WALLET_PORT=3010'), '3010');
});

// ------------------------------------------------------------- teste de carga de leitura (R-05)

test('carga-leitura existe, consta no uso e não lê o .env nem aponta para o MySQL do projeto', () => {
  assert.match(script, /carga-leitura\) shift; cmd_carga_leitura/);
  assert.match(script, /\|carga-leitura\|/, 'consta no uso');
  const corpo = corpoDaFuncao('cmd_carga_leitura');
  assert.match(corpo, /scripts\/carga-leitura\.js/);
  assert.doesNotMatch(corpo, /ARQUIVO_ENV|--env-file/, 'o teste de carga não carrega backend/.env');
  const conteiner = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'carga-leitura', 'conteiner.js'), 'utf8')
    .split('\n').filter((linha) => !linha.trim().startsWith('//')).join('\n');
  assert.match(conteiner, /NOME_DO_CONTEINER = 'cctcc-carga-mysql'/);
  assert.match(conteiner, /PORTA = 3309/);
  assert.doesNotMatch(conteiner, /cctcc-mysql'|3308/, 'nunca cita o contêiner nem a porta do MySQL do projeto');
});

// ------------------------------------------------------------- F2: verificar-trilha

test('verificar-trilha existe, só lê (papel da aplicação, sem escrita) e sai sem .env com código 2', () => {
  assert.match(script, /verificar-trilha\) cmd_verificar_trilha/);
  assert.match(script, /\|verificar-trilha\|/, 'consta no uso');
  assert.match(corpoDaFuncao('cmd_verificar_trilha'), /scripts\/verificar-trilha\.js/);
  const verificador = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'verificar-trilha.js'), 'utf8')
    .split('\n').filter((linha) => !linha.trim().startsWith('//')).join('\n');
  assert.match(verificador, /conectar\('app'\)/, 'usa o papel da aplicação, não o de DDL');
  assert.doesNotMatch(verificador, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE)\b/i);
  if (!fs.existsSync(path.join(RAIZ, 'backend', '.env'))) {
    assert.equal(rodar('verificar-trilha').status, 2);
  }
});

// ------------------------------------------------------------------------------ F0b: rede Fabric deste repositório

const REDE = path.join(RAIZ, 'backend', 'network');
const NOMES_FABRIC = ['orderer.example.com', 'peer0.org1.example.com', 'peer0.org2.example.com', 'ca_org1', 'ca_org2', 'ca_orderer'];
const VOLUMES_FABRIC = ['compose_orderer.example.com', 'compose_peer0.org1.example.com', 'compose_peer0.org2.example.com'];
const DEV_PEER_NOSSO = 'dev-peer0.org1.example.com-custodychain_1.0-aa11bb22cc33-5395d27082f60c7e';
const ALHEIOS = ['supabase_db_Kyrbo', 'custodychain-lab-mysql', 'baf-coc-custodychain_x', 'cctcc-mysql', 'dev-peer0.org1.example.com-outrocc_1.0-ab12'];
const VOLUMES_ALHEIOS = ['custodychain_lab_orderer', 'supabase_db_Kyrbo', 'compose_outro'];

// docker falso: registra cada chamada e responde às duas listagens somente-leitura; nunca toca no Docker real.
function prepararDockerFalso(conteineres, volumes) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'docker-falso-'));
  const registro = path.join(pasta, 'chamadas.log');
  fs.writeFileSync(path.join(pasta, 'docker'), [
    '#!/usr/bin/env bash',
    'printf "%s\\n" "$*" >>"$REGISTRO_DOCKER"',
    'case "$1 $2" in',
    '  "ps -a") printf "%s\\n" $CONTEINERES_FALSOS ;;',
    '  "volume ls") printf "%s\\n" $VOLUMES_FALSOS ;;',
    'esac',
    'exit 0',
  ].join('\n'), { mode: 0o755 });
  const ambiente = { ...process.env, PATH: `${pasta}:${process.env.PATH}`, REGISTRO_DOCKER: registro,
    CONTEINERES_FALSOS: conteineres.join(' '), VOLUMES_FALSOS: volumes.join(' ') };
  const chamadas = () => (fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').split('\n').filter(Boolean) : []);
  return { ambiente, chamadas, limpar: () => fs.rmSync(pasta, { recursive: true, force: true }) };
}

const semArtefatosGerados = () => !['organizations/ordererOrganizations', 'organizations/peerOrganizations', 'channel-artifacts', 'log.txt']
  .some((rel) => fs.existsSync(path.join(REDE, rel)) && (fs.statSync(path.join(REDE, rel)).isFile() || fs.readdirSync(path.join(REDE, rel)).length > 0));

test('versoes.env fixa as versões e nenhum compose ou script de custody usa :latest', () => {
  const versoes = fs.readFileSync(path.join(REDE, 'versoes.env'), 'utf8');
  assert.match(versoes, /^FABRIC_VERSION=\d+\.\d+\.\d+$/m);
  assert.match(versoes, /^FABRIC_CA_VERSION=1\.5\.\d+$/m);
  for (const arquivo of ['compose/compose-test-net.yaml', 'compose/compose-ca.yaml', 'compose/docker/docker-compose-test-net.yaml']) {
    const compose = fs.readFileSync(path.join(REDE, arquivo), 'utf8');
    assert.doesNotMatch(compose, /fabric-(peer|orderer|ca):latest/, arquivo);
    assert.match(compose, /image: hyperledger\/fabric-(peer|orderer):\$\{FABRIC_VERSION:\?|image: hyperledger\/fabric-ca:\$\{FABRIC_CA_VERSION:\?/, arquivo);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(REDE, 'network.sh'), 'utf8'), /fabric-(peer|ca):latest/);
});

test('network.sh recusa down e restart e não deriva mais para networkDown no createChannel', () => {
  const rede = fs.readFileSync(path.join(REDE, 'network.sh'), 'utf8').split('\n').filter((linha) => !linha.trim().startsWith('#')).join('\n');
  assert.deepEqual([...rede.matchAll(/^\s*networkDown\s*$/gm)].length, 0);
  for (const modo of ['down', 'restart']) {
    const inicio = rede.indexOf(`"$MODE" == "${modo}"`);
    assert.ok(inicio > 0, modo);
    assert.match(rede.slice(inicio, rede.indexOf('elif', inicio)), /fatalln/, modo);
  }
});

test('fabric-up recusa com QUALQUER contêiner de Fabric presente e não chama pull, network.sh nem remoção', () => {
  for (const presente of [...NOMES_FABRIC, DEV_PEER_NOSSO, 'dev-peer0.org2.example.com-qualquer_9.9-ff']) {
    const falso = prepararDockerFalso([...ALHEIOS, presente], VOLUMES_ALHEIOS);
    try {
      const resultado = spawnSync('bash', [path.join(RAIZ, 'custody.sh'), 'fabric-up'], { input: '', encoding: 'utf8', timeout: 20_000, env: falso.ambiente });
      assert.equal(resultado.status, 1, presente);
      assert.match(resultado.stderr, /fabric-up recusado/);
      assert.match(resultado.stderr, /fabric-reset/);
      assert.ok(resultado.stderr.includes(presente), presente);
      assert.deepEqual(falso.chamadas().filter((c) => !/^(ps -a|volume ls)\b/.test(c)), [], 'só listagens somente-leitura');
    } finally { falso.limpar(); }
  }
});

test('fabric-up recusa com volume de Fabric residual', () => {
  const falso = prepararDockerFalso(ALHEIOS, [...VOLUMES_ALHEIOS, VOLUMES_FABRIC[0]]);
  try {
    const resultado = spawnSync('bash', [path.join(RAIZ, 'custody.sh'), 'fabric-up'], { input: '', encoding: 'utf8', timeout: 20_000, env: falso.ambiente });
    assert.equal(resultado.status, 1);
    assert.ok(resultado.stderr.includes(VOLUMES_FABRIC[0]));
    assert.equal(falso.chamadas().filter((c) => !/^(ps -a|volume ls)\b/.test(c)).length, 0);
  } finally { falso.limpar(); }
});

test('fabric-up só chama network.sh up e createChannel, nunca down, com tags de versoes.env', () => {
  const funcao = codigo.slice(codigo.indexOf('cmd_fabric_up() {'), codigo.indexOf('cmd_fabric_reset() {'));
  assert.match(funcao, /\.\/network\.sh up -ca -c "\$CANAL" && \.\/network\.sh createChannel -c "\$CANAL" -ca/);
  assert.doesNotMatch(funcao, /network\.sh\s+(down|restart)/);
  assert.match(funcao, /docker pull -q "hyperledger\/fabric-peer:\$FABRIC_VERSION"/);
  assert.ok(funcao.indexOf('fabric-up recusado') < funcao.indexOf('docker pull'), 'a recusa vem antes de qualquer download ou subida');
});

test('fabric-reset sem terminal lista o que removeria (só nomes exatos) e aborta sem remover nada', () => {
  const falso = prepararDockerFalso([...ALHEIOS, ...NOMES_FABRIC, DEV_PEER_NOSSO], [...VOLUMES_ALHEIOS, ...VOLUMES_FABRIC]);
  try {
    const resultado = spawnSync('bash', [path.join(RAIZ, 'custody.sh'), 'fabric-reset'], { input: 'CONFIRMO\n', encoding: 'utf8', timeout: 20_000, env: falso.ambiente });
    assert.equal(resultado.status, 1);
    assert.match(resultado.stderr, /Sem terminal interativo: nada foi removido/);
    for (const nome of [...NOMES_FABRIC, DEV_PEER_NOSSO, ...VOLUMES_FABRIC]) assert.ok(resultado.stdout.includes(nome), nome);
    for (const alheio of [...ALHEIOS, ...VOLUMES_ALHEIOS]) assert.ok(!resultado.stdout.includes(alheio), `não pode listar ${alheio}`);
    assert.deepEqual(falso.chamadas().filter((c) => !/^(ps -a|volume ls)\b/.test(c)), []);
  } finally { falso.limpar(); }
});

const comTerminal = (falso, entrada) => spawnSync('script', ['-qec', `bash ${path.join(RAIZ, 'custody.sh')} fabric-reset`, '/dev/null'],
  { input: entrada, encoding: 'utf8', timeout: 20_000, env: falso.ambiente });
const motivoDeSkip = (!fs.existsSync('/usr/bin/script') && 'sem o utilitário script') || (!semArtefatosGerados() && 'há artefatos gerados reais em backend/network (o teste não os toca)');

test('fabric-reset com terminal: sem a palavra CONFIRMO aborta sem remover', { skip: motivoDeSkip }, () => {
  const falso = prepararDockerFalso([...ALHEIOS, ...NOMES_FABRIC], VOLUMES_FABRIC);
  try {
    for (const entrada of ['\n', 'confirmo\n', 'sim\n']) {
      const resultado = comTerminal(falso, entrada);
      assert.notEqual(resultado.status, 0, JSON.stringify(entrada));
      assert.match(resultado.stdout + resultado.stderr, /Confirmação ausente ou diferente/);
    }
    assert.deepEqual(falso.chamadas().filter((c) => !/^(ps -a|volume ls)\b/.test(c)), []);
  } finally { falso.limpar(); }
});

test('fabric-reset com CONFIRMO: emite exatamente rm -f por nome e volume rm por nome, sem filtro global, prune nem network.sh down', { skip: motivoDeSkip }, () => {
  const falso = prepararDockerFalso([...ALHEIOS, ...NOMES_FABRIC, DEV_PEER_NOSSO], [...VOLUMES_ALHEIOS, ...VOLUMES_FABRIC]);
  try {
    const resultado = comTerminal(falso, 'CONFIRMO\n');
    assert.equal(resultado.status, 0, resultado.stdout + resultado.stderr);
    const alteracoes = falso.chamadas().filter((c) => !/^(ps -a|volume ls)\b/.test(c));
    assert.deepEqual(alteracoes.sort(), [
      ...[...NOMES_FABRIC, DEV_PEER_NOSSO].map((nome) => `rm -f -- ${nome}`),
      ...VOLUMES_FABRIC.map((nome) => `volume rm -- ${nome}`),
    ].sort());
    for (const chamada of falso.chamadas()) assert.doesNotMatch(chamada, /prune|--filter|network\.sh|\$\(|\*|ps -\w*q/);
  } finally { falso.limpar(); }
});

test('up exige a rede Fabric de pé e aponta a sequência, sem subir a rede', () => {
  const falso = prepararDockerFalso([], []);
  try {
    const resultado = spawnSync('bash', [path.join(RAIZ, 'custody.sh'), 'up'], { input: '', encoding: 'utf8', timeout: 20_000, env: { ...falso.ambiente, FABRIC_NETWORK_DIR: os.tmpdir() } });
    // docker falso responde "{{.State.Running}}" com vazio: nenhum contêiner "de pé".
    assert.equal(resultado.status, 1);
    assert.match(resultado.stderr, /A rede Fabric não está de pé/);
    assert.match(resultado.stderr, /fabric-reset \(confirmado\) -> fabric-up -> deploy-cc -> up -> seed/);
    assert.deepEqual(falso.chamadas().filter((c) => !/^container inspect\b/.test(c)), []);
  } finally { falso.limpar(); }
});

test('fabric-reset remove as pastas marcadoras vazias (network.sh só gera o material se peerOrganizations não existir) e fabric-up recusa se elas sobrarem', () => {
  const script = fs.readFileSync(path.join(RAIZ, 'custody.sh'), 'utf8');
  const redeSh = fs.readFileSync(path.join(RAIZ, 'backend/network/network.sh'), 'utf8');
  assert.match(redeSh, /if \[ ! -d "organizations\/peerOrganizations" \]; then\n\s+createOrgs/);
  // Só rmdir (remove pasta VAZIA): nunca apaga conteúdo, nunca rm -rf nas pastas-mãe.
  assert.match(script, /rmdir -- "\$REDE_FABRIC\/organizations\/\$pasta"/);
  assert.doesNotMatch(script, /rm -rf[^\n]*organizations\/(peer|orderer)Organizations["' ]/);
  assert.equal((script.match(/^\s+remover_pastas_marcadoras_vazias$/gm) ?? []).length, 2);
  assert.match(script, /fabric-up recusado: organizations\/peerOrganizations existe/);
});

// ------------------------------------------------------------------------------ backup (revisão do Rodrigo, Fatia 6)

test('backup existe, consta no uso e o dump não expõe senha: lida no contêiner, nunca em argumento, arquivo do host ou tela', () => {
  assert.match(script, /^ {2}backup\) cmd_backup ;;$/m);
  assert.match(script, /\|backup\}/, 'consta no uso');
  const dump = corpoDaFuncao('exportar_mysql');
  for (const opcao of ['--single-transaction', '--routines', '--triggers', '--no-tablespaces', '--set-gtid-purged=OFF', '--databases "$MYSQL_DATABASE"']) {
    assert.ok(dump.includes(opcao), opcao);
  }
  assert.match(dump, /sh -c 'MYSQL_PWD="\$MYSQL_DDL_PASSWORD" exec mysqldump -u"\$MYSQL_DDL_USER" /, 'a senha vem do ambiente do contêiner');
  assert.doesNotMatch(dump, /\s-p\S|--password|valor_do_env|MYSQL_ROOT/);
  const backup = ['cmd_backup', 'caminho_dos_anexos', 'caminho_da_base_da_wallet', 'gravar_manifesto', 'copiar_anexos'].map(corpoDaFuncao).join('\n');
  assert.doesNotMatch(backup, /valor_do_env [A-Z_]*(PASSWORD|TOKEN)|\brm\s/, 'não lê segredo do .env nem apaga nada');
  assert.match(corpoDaFuncao('cmd_backup'), /umask 077/);
});

const FUNCOES_DO_BACKUP = ['falhar_backup', 'caminho_do_servico', 'caminho_da_base_da_wallet', 'caminho_dos_anexos',
  'exigir_mysql_em_execucao', 'avisar_servicos_em_execucao', 'exportar_mysql', 'dump_completo', 'copiar_base_da_wallet', 'copiar_anexos',
  'restringir_permissoes', 'gravar_manifesto', 'cmd_backup'];
const SEGREDO_FALSO = 'segredo-falso-que-nao-pode-vazar-0123456789';
const DUMP_FALSO = '-- MySQL dump 10.13\nCREATE DATABASE custodychain;\n-- Dump completed on 2026-12-09 12:00:00\n';

/**
 * Instalação falsa num diretório descartável (wallet SQLite de verdade, anexos com subpasta, .env só com chaves sem segredo útil) e
 * um `docker` falso que registra as chamadas, diz que o MySQL está de pé e devolve `DUMP_FALSO` (ou `$DUMP_DO_TESTE`) no `exec`.
 * Executa SÓ as funções do backup, extraídas do custody.sh; o MySQL e o Docker reais nunca são tocados.
 */
function prepararInstalacaoFalsa({ comWallet = true, comAnexos = true, dump = DUMP_FALSO, statusDoExec = 0 } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cctcc-backup-'));
  const backend = path.join(base, 'backend');
  fs.mkdirSync(path.join(backend, 'wallet', 'data'), { recursive: true });
  fs.mkdirSync(path.join(backend, 'api'), { recursive: true });
  if (comWallet) {
    const { DatabaseSync } = require('node:sqlite');
    const banco = new DatabaseSync(path.join(backend, 'wallet', 'data', 'wallet.db'));
    banco.exec("CREATE TABLE identity_keys (did TEXT PRIMARY KEY); INSERT INTO identity_keys VALUES ('did:legal:teste');");
    banco.close();
  }
  if (comAnexos) {
    fs.mkdirSync(path.join(backend, 'api', 'data', 'anexos', 'ab'), { recursive: true });
    fs.writeFileSync(path.join(backend, 'api', 'data', 'anexos', 'ab', 'abc123'), 'conteúdo do anexo');
    fs.writeFileSync(path.join(backend, 'api', 'data', 'anexos', 'raiz.bin'), Buffer.from([0, 1, 2]));
  }
  const arquivoEnv = path.join(backend, '.env');
  fs.writeFileSync(arquivoEnv, `MYSQL_DATABASE=custodychain\nMYSQL_DDL_PASSWORD=${SEGREDO_FALSO}\n`, { mode: 0o600 });
  const bin = path.join(base, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'docker'), [
    '#!/usr/bin/env bash',
    'printf "%s\\n" "$*" >>"$REGISTRO_DOCKER"',
    'case "$1" in',
    '  container) echo true ;;',
    '  exec) printf "%s" "$DUMP_DO_TESTE"; exit "$STATUS_DO_EXEC" ;;',
    'esac',
    'exit 0',
  ].join('\n'), { mode: 0o755 });
  const registro = path.join(base, 'docker.log');
  const pastaDosBackups = path.join(base, 'backups-custodychain');
  const rodarBackup = () => spawnSync('bash', ['-c', `
    set -euo pipefail
    BACKEND="$2"; ARQUIVO_ENV="$3"; PASTA_BACKUPS="$4"; CONTEINER_MYSQL=cctcc-mysql
    exigir_docker() { :; }
    pid_do_servico() { return 1; }
    source <(sed -n '/^valor_do_env() {/p' "$1"; for f in ${FUNCOES_DO_BACKUP.join(' ')}; do sed -n "/^$f() {/,/^}/p" "$1"; done)
    cmd_backup`, '_', path.join(RAIZ, 'custody.sh'), backend, arquivoEnv, pastaDosBackups],
  { encoding: 'utf8', timeout: 60_000, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, REGISTRO_DOCKER: registro,
    DUMP_DO_TESTE: dump, STATUS_DO_EXEC: String(statusDoExec), WALLET_DB_PATH: '', ANEXOS_DIR: '' } });
  const chamadasDoDocker = () => (fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').split('\n').filter(Boolean) : []);
  const backups = () => (fs.existsSync(pastaDosBackups) ? fs.readdirSync(pastaDosBackups) : []);
  return { backend, pastaDosBackups, rodarBackup, chamadasDoDocker, backups, limpar: () => fs.rmSync(base, { recursive: true, force: true }) };
}

const listarArquivos = (pasta, relativo = '') => fs.readdirSync(path.join(pasta, relativo), { withFileTypes: true }).flatMap((item) => {
  const caminho = path.join(relativo, item.name);
  return item.isDirectory() ? [{ caminho, pasta: true }, ...listarArquivos(pasta, caminho)] : [{ caminho, pasta: false }];
});

test('backup (executado de verdade com docker falso): dump, wallet e anexos em pasta 0700, arquivos 0600 e manifesto que confere', () => {
  const instalacao = prepararInstalacaoFalsa();
  try {
    const resultado = instalacao.rodarBackup();
    assert.equal(resultado.status, 0, resultado.stderr);
    const [pasta, ...outras] = instalacao.backups();
    assert.deepEqual(outras, []);
    assert.match(pasta, /^\d{8}-\d{6}$/);
    const destino = path.join(instalacao.pastaDosBackups, pasta);
    const modo = (caminho) => (fs.statSync(caminho).mode & 0o777).toString(8);
    assert.equal(modo(instalacao.pastaDosBackups), '700');
    assert.equal(modo(destino), '700');
    for (const item of listarArquivos(destino)) assert.equal(modo(path.join(destino, item.caminho)), item.pasta ? '700' : '600', item.caminho);

    assert.equal(fs.readFileSync(path.join(destino, 'mysql.sql'), 'utf8'), DUMP_FALSO);
    const { DatabaseSync } = require('node:sqlite');
    const copia = new DatabaseSync(path.join(destino, 'wallet.db'), { readOnly: true });
    assert.deepEqual(copia.prepare('SELECT did FROM identity_keys').all().map((l) => l.did), ['did:legal:teste']);
    copia.close();
    assert.equal(fs.readFileSync(path.join(destino, 'anexos', 'ab', 'abc123'), 'utf8'), 'conteúdo do anexo');

    const manifesto = fs.readFileSync(path.join(destino, 'MANIFESTO.sha256'), 'utf8').trim().split('\n');
    const esperado = listarArquivos(destino).filter((item) => !item.pasta && item.caminho !== 'MANIFESTO.sha256')
      .map((item) => `${sha(path.join(destino, item.caminho))}  ./${item.caminho}`).sort();
    assert.deepEqual([...manifesto].sort(), esperado);
    assert.equal(manifesto.length, 4, 'mysql.sql, wallet.db e os dois anexos');
    assert.equal(spawnSync('sha256sum', ['-c', '--quiet', 'MANIFESTO.sha256'], { cwd: destino }).status, 0);

    assert.match(resultado.stdout, /Dump completed/);
    const saidas = resultado.stdout + resultado.stderr + instalacao.chamadasDoDocker().join('\n');
    assert.ok(!saidas.includes(SEGREDO_FALSO), 'a senha do .env nunca aparece na tela nem nos argumentos do docker');
    const exec = instalacao.chamadasDoDocker().filter((c) => c.startsWith('exec '));
    assert.equal(exec.length, 1);
    assert.match(exec[0], /^exec cctcc-mysql sh -c MYSQL_PWD="\$MYSQL_DDL_PASSWORD" exec mysqldump /, 'a senha só é expandida dentro do contêiner');
  } finally { instalacao.limpar(); }
});

test('backup falha alto e não promove a pasta quando o dump não termina com "Dump completed" ou o mysqldump falha', () => {
  for (const opcoes of [{ dump: '-- MySQL dump 10.13\nCREATE TABLE x (\n' }, { statusDoExec: 2 }]) {
    const instalacao = prepararInstalacaoFalsa(opcoes);
    try {
      const resultado = instalacao.rodarBackup();
      assert.equal(resultado.status, 1, JSON.stringify(opcoes));
      assert.match(resultado.stderr, /BACKUP INCOMPLETO/);
      const [pasta, ...outras] = instalacao.backups();
      assert.deepEqual(outras, []);
      assert.match(pasta, /^\d{8}-\d{6}\.incompleto$/, 'só a pasta parcial, marcada; nada com o nome de backup completo');
      assert.ok(!fs.existsSync(path.join(instalacao.pastaDosBackups, pasta, 'MANIFESTO.sha256')));
    } finally { instalacao.limpar(); }
  }
});

test('backup recusa antes de copiar qualquer coisa quando falta a base da wallet ou a pasta de anexos', () => {
  for (const [opcoes, mensagem] of [[{ comWallet: false }, /Base da wallet não encontrada/], [{ comAnexos: false }, /Pasta de anexos não encontrada/]]) {
    const instalacao = prepararInstalacaoFalsa(opcoes);
    try {
      const resultado = instalacao.rodarBackup();
      assert.equal(resultado.status, 1);
      assert.match(resultado.stderr, mensagem);
      assert.deepEqual(instalacao.backups(), []);
      assert.deepEqual(instalacao.chamadasDoDocker(), [], 'nem o docker é chamado');
    } finally { instalacao.limpar(); }
  }
});
