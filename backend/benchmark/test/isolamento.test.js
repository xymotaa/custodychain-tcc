// Autoria: Lucas Barros Mota (2026)
// Guardas de isolamento e de segredos: canal próprio, disco, material criptográfico e arquivos gerados sem PEM.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  validarCanalDeBenchmark, resolverChavePrivada, exigirEspacoLivre, montarNetworkConfig, escreverNetworkConfig,
} = require('../lib/rede');
const { gerarIdentidadesDoBenchmark, salvarIdentidades, carregarIdentidades } = require('../lib/identidades');

const pastaTemporaria = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bench-teste-'));

test('o canal de benchmark precisa casar bench[a-z0-9-]* e nunca ser mychannel', () => {
  assert.equal(validarCanalDeBenchmark('benchchannel'), 'benchchannel');
  assert.equal(validarCanalDeBenchmark('bench-2'), 'bench-2');
  for (const invalido of ['mychannel', 'canal', 'Bench', 'bench_x', 'benchCanal', '', undefined]) {
    assert.throws(() => validarCanalDeBenchmark(invalido), /Canal de benchmark inválido/, `aceitou ${invalido}`);
  }
});

test('o keystore precisa ter exatamente um arquivo _sk', () => {
  const pasta = pastaTemporaria();
  assert.throws(() => resolverChavePrivada(pasta), /exatamente um/);

  fs.writeFileSync(path.join(pasta, 'abc_sk'), 'x');
  assert.equal(resolverChavePrivada(pasta), path.join(pasta, 'abc_sk'));

  fs.writeFileSync(path.join(pasta, 'def_sk'), 'x');
  assert.throws(() => resolverChavePrivada(pasta), /exatamente um/);
});

test('o limite de espaço livre recusa disco abaixo do mínimo e aceita acima', () => {
  const GIB = 1024 ** 3;
  const comLivre = (gib) => () => ({ bavail: gib, bsize: GIB });

  assert.throws(() => exigirEspacoLivre({ caminho: '/x', minimoGiB: 5, statfs: comLivre(4) }), /Espaço livre insuficiente/);
  assert.equal(exigirEspacoLivre({ caminho: '/x', minimoGiB: 5, statfs: comLivre(6) }), 6);
});

test('sem permissão no diretório do Docker, mede o primeiro ancestral acessível', () => {
  const GIB = 1024 ** 3;
  const statfs = (caminho) => {
    if (caminho === '/var/lib/docker') throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    return { bavail: 10, bsize: GIB };
  };

  assert.equal(exigirEspacoLivre({ caminho: '/var/lib/docker', minimoGiB: 5, statfs }), 10);
});

test('o networkConfig.yaml gerado tem só caminhos e nenhum PEM', () => {
  const pasta = pastaTemporaria();
  const configuracao = {
    canal: 'benchchannel', chaincode: 'custodychain', mspId: 'Org1MSP', peerEndpoint: 'localhost:7051',
    peerHostAlias: 'peer0.org1.example.com', tlsCertPath: '/rede/tls/ca.crt', pastaGerada: pasta,
  };
  const credenciais = { certificado: '/rede/msp/signcerts/cert.pem', chavePrivada: '/rede/msp/keystore/abc_sk' };

  const arquivo = escreverNetworkConfig(configuracao, credenciais);
  const conteudo = fs.readFileSync(arquivo, 'utf8');

  assert.equal(conteudo.includes('BEGIN'), false);
  assert.match(conteudo, /channelName: benchchannel/);
  assert.match(conteudo, /path: "\/rede\/msp\/keystore\/abc_sk"/);
  assert.equal(montarNetworkConfig(configuracao, credenciais), conteudo);
});

test('identidades.json é gravado com modo 0600, sem PEM, e só abre para o canal dono', () => {
  const pasta = pastaTemporaria();
  const identidades = gerarIdentidadesDoBenchmark();

  const arquivo = salvarIdentidades(pasta, { canal: 'benchchannel', identidades, ativoDeLeitura: 'x', preparadoEm: 'agora' });

  assert.equal(fs.statSync(arquivo).mode & 0o777, 0o600);
  assert.equal(fs.readFileSync(arquivo, 'utf8').includes('BEGIN'), false);
  const lido = carregarIdentidades(pasta, 'benchchannel');
  assert.equal(lido.identidades.coletor.did, identidades.coletor.did);
  assert.equal(lido.identidades.coletor.privateKey.type, 'private');
  assert.throws(() => carregarIdentidades(pasta, 'bench-outro'), /pertence ao canal "benchchannel"/);
  assert.equal(carregarIdentidades(pastaTemporaria(), 'benchchannel'), null);
});
