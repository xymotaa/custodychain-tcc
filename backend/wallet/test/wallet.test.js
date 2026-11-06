// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026), reescrito para o modelo de sessão custodial.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verificarAssinaturaCanonica } = require('../../shared/ed25519.cjs');
const { PARAMETROS_SCRYPT } = require('../src/cripto');
const { iniciarWallet, criarEAbrirSessao, envelopeBase, TOKEN, SENHA, DID_ADMIN, DID_PERITO } = require('../suporte-teste/suporte');

const comWallet = async (opcoes, corpo) => {
  const wallet = await iniciarWallet(opcoes);
  try { await corpo(wallet); } finally { await wallet.fechar(); }
};

test('parâmetros de produção do scrypt são N=32768, r=8, p=1', () => {
  assert.deepEqual({ ...PARAMETROS_SCRYPT }, { n: 32768, r: 8, p: 1 });
});

test('cria identidade e devolve só dados públicos (nenhum campo de chave privada)', async () => {
  await comWallet({}, async (wallet) => {
    const resposta = await wallet.chamar('POST', '/v1/identities', { did: DID_ADMIN, password: SENHA, tipoChave: 'admin' });
    assert.equal(resposta.status, 201);
    assert.deepEqual(Object.keys(resposta.corpo).sort(), ['algorithm', 'did', 'keyId', 'publicKeyMultibase']);
    assert.equal(resposta.corpo.keyId, `${DID_ADMIN}#auth-1`);
    assert.match(resposta.corpo.publicKeyMultibase, /^z6Mk/);

    const consulta = await wallet.chamar('GET', `/v1/identities/${DID_ADMIN}`);
    assert.deepEqual(consulta.corpo, resposta.corpo);
    const perito = await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    assert.equal(perito.corpo.keyId, `${DID_PERITO}#key-1`);
  });
});

test('criação recusa senha curta, DID inválido, admin com DID não admin e identidade duplicada', async () => {
  await comWallet({}, async (wallet) => {
    assert.equal((await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: 'curta', tipoChave: 'padrao' })).status, 400);
    assert.equal((await wallet.chamar('POST', '/v1/identities', { did: 'did:x:y', password: SENHA, tipoChave: 'padrao' })).status, 400);
    assert.equal((await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'admin' })).status, 400);
    assert.equal((await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' })).status, 201);
    const duplicada = await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    assert.equal(duplicada.status, 409);
    assert.equal(duplicada.corpo.codigo, 'WALLET_IDENTIDADE_JA_EXISTE');
  });
});

test('senha errada não destrava a chave; DID inexistente responde exatamente igual', async () => {
  await comWallet({}, async (wallet) => {
    await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    const errada = await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: 'senha-completamente-errada' });
    const inexistente = await wallet.chamar('POST', '/v1/sessions', { did: DID_ADMIN, password: SENHA });
    assert.equal(errada.status, 401);
    assert.deepEqual(errada.corpo, inexistente.corpo);
    assert.equal(wallet.sessoes.quantidade, 0);
    const certa = await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA });
    assert.equal(certa.status, 201);
    assert.match(certa.corpo.handle, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(wallet.sessoes.quantidade, 1);
  });
});

test('a senha é o que decifra: AAD vincula a chave ao did e ao keyId armazenados', async () => {
  await comWallet({}, async (wallet) => {
    await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    wallet.armazenamento.banco.prepare('UPDATE identity_keys SET did = ?').run(DID_ADMIN);
    const adulterada = await wallet.chamar('POST', '/v1/sessions', { did: DID_ADMIN, password: SENHA });
    assert.equal(adulterada.status, 401, 'chave movida para outro DID não decifra (AAD)');
  });
});

test('sessão assina operação válida e a assinatura confere com a chave pública do DID', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle } = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const envelope = envelopeBase(DID_PERITO, criada.keyId);
    const resposta = await wallet.chamar('POST', `/v1/sessions/${handle}/sign-operation`, { envelope });
    assert.equal(resposta.status, 200);
    const { signature, ...semAssinatura } = resposta.corpo;
    assert.deepEqual(semAssinatura, envelope);
    assert.equal(verificarAssinaturaCanonica(envelope, signature, criada.publicKeyMultibase), true);
  });
});

test('vínculo sessão-DID: não assina por outro DID, outro keyId, com signature, nem fora da janela', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle } = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const assinar = (envelope, h = handle) => wallet.chamar('POST', `/v1/sessions/${h}/sign-operation`, { envelope });

    const outroDid = await assinar(envelopeBase(DID_ADMIN, `${DID_ADMIN}#key-1`));
    assert.equal(outroDid.status, 400);
    assert.match(outroDid.corpo.mensagem, /signerDid/);
    const outraChave = await assinar(envelopeBase(DID_PERITO, `${DID_PERITO}#key-9`));
    assert.match(outraChave.corpo.mensagem, /keyId/);
    const comAssinatura = await assinar({ ...envelopeBase(DID_PERITO, criada.keyId), signature: 'x' });
    assert.equal(comAssinatura.status, 400);

    const longa = await assinar(envelopeBase(DID_PERITO, criada.keyId, { operationId: 'urn:uuid:00000000-0000-0000-0000-000000000001', expiresAt: '2027-01-15T08:11:00.000Z' }));
    assert.equal(longa.status, 400, 'validade maior que 10 min');
    const vencida = await assinar(envelopeBase(DID_PERITO, criada.keyId, { operationId: 'urn:uuid:00000000-0000-0000-0000-000000000002', timestamp: '2027-01-15T07:00:00.000Z', expiresAt: '2027-01-15T07:05:00.000Z' }));
    assert.equal(vencida.status, 400, 'já expirada');
    const futura = await assinar(envelopeBase(DID_PERITO, criada.keyId, { operationId: 'urn:uuid:00000000-0000-0000-0000-000000000003', timestamp: '2027-01-15T08:03:00.000Z', expiresAt: '2027-01-15T08:08:00.000Z' }));
    assert.equal(futura.status, 400, 'relógio adiantado além de 2 min');
    const naoInteiro = await assinar(envelopeBase(DID_PERITO, criada.keyId, { operationId: 'urn:uuid:00000000-0000-0000-0000-000000000004', payload: { valor: 1.5 } }));
    assert.equal(naoInteiro.status, 400);

    // Uma sessão de outro usuário não assina em nome do perito.
    const admin = await criarEAbrirSessao(wallet, { did: DID_ADMIN, tipoChave: 'admin' });
    const cruzada = await assinar(envelopeBase(DID_PERITO, criada.keyId), admin.handle);
    assert.equal(cruzada.status, 400);
  });
});

test('signing_log: mesmo operationId e mesmo conteúdo repete; conteúdo diferente devolve 409', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle } = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const assinar = (envelope) => wallet.chamar('POST', `/v1/sessions/${handle}/sign-operation`, { envelope });
    const envelope = envelopeBase(DID_PERITO, criada.keyId);

    const primeira = await assinar(envelope);
    const repetida = await assinar(envelope);
    assert.equal(primeira.status, 200);
    assert.equal(repetida.status, 200);
    assert.equal(repetida.corpo.signature, primeira.corpo.signature);

    const conflito = await assinar({ ...envelope, payload: { assetId: '43' } });
    assert.equal(conflito.status, 409);
    assert.equal(conflito.corpo.codigo, 'WALLET_OPERATION_ID_CONFLITO');
    const linhas = wallet.armazenamento.banco.prepare('SELECT * FROM signing_log').all();
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].did, DID_PERITO);
    assert.match(linhas[0].operation_hash, /^[0-9a-f]{64}$/);
  });
});

test('TTL ocioso de 30 min e absoluto de 8 h encerram a sessão', async () => {
  await comWallet({}, async (wallet) => {
    const ociosa = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const usar = (handle, id) => wallet.chamar('POST', `/v1/sessions/${handle}/sign-operation`, {
      envelope: envelopeBase(DID_PERITO, ociosa.criada.keyId, { operationId: `urn:uuid:00000000-0000-0000-0000-${String(id).padStart(12, '0')}` }, wallet.relogio.agora),
    });

    wallet.avancar(29 * 60 * 1000);
    assert.equal((await usar(ociosa.handle, 1)).status, 200, 'dentro da ociosidade; o uso renova');
    wallet.avancar(29 * 60 * 1000);
    assert.equal((await usar(ociosa.handle, 2)).status, 200, 'renovada pelo uso anterior');
    wallet.avancar(30 * 60 * 1000);
    const expirada = await usar(ociosa.handle, 3);
    assert.equal(expirada.status, 401);
    assert.equal(expirada.corpo.codigo, 'WALLET_SESSAO_INVALIDA');
    assert.equal(wallet.sessoes.quantidade, 0);
  });
  await comWallet({}, async (wallet) => {
    const longa = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const passo = 25 * 60 * 1000;
    for (let uso = 1; uso <= 19; uso += 1) {
      wallet.avancar(passo);
      const ok = await wallet.chamar('POST', `/v1/sessions/${longa.handle}/sign-command`, { command: {} });
      assert.notEqual(ok.status, 401, `ainda viva no uso ${uso} (${(uso * 25) / 60} h)`);
    }
    wallet.avancar(passo);
    const teto = await wallet.chamar('POST', `/v1/sessions/${longa.handle}/sign-command`, { command: {} });
    assert.equal(teto.status, 401, 'o teto absoluto vence mesmo com uso contínuo');
  });
});

test('logout invalida o handle; handle inventado ou malformado devolve 401', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle } = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const assinar = (h) => wallet.chamar('POST', `/v1/sessions/${h}/sign-operation`, { envelope: envelopeBase(DID_PERITO, criada.keyId) });
    assert.equal((await assinar(handle)).status, 200);
    assert.equal((await wallet.chamar('DELETE', `/v1/sessions/${handle}`)).status, 204);
    assert.equal((await assinar(handle)).status, 401);
    assert.equal((await wallet.chamar('DELETE', `/v1/sessions/${handle}`)).status, 204, 'logout repetido é inofensivo');
    assert.equal((await assinar('A'.repeat(43))).status, 401);
    assert.equal((await assinar('curto')).status, 401);
  });
});

test('assina comando do próprio DID e recusa comando de outro ator, tipo não suportado e janela inválida', async () => {
  await comWallet({}, async (wallet) => {
    const admin = await criarEAbrirSessao(wallet, { did: DID_ADMIN, tipoChave: 'admin' });
    const comando = {
      type: 'CustodyChainDidActivation', version: 1, commandId: 'urn:uuid:33333333-3333-3333-3333-333333333333',
      actorDid: DID_ADMIN, subjectDid: DID_PERITO, expectedDocumentVersion: 1, audience: 'custodychain-ledger',
      issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    };
    const assinar = (command) => wallet.chamar('POST', `/v1/sessions/${admin.handle}/sign-command`, { command });

    const ok = await assinar(comando);
    assert.equal(ok.status, 200);
    assert.equal(ok.corpo.keyId, admin.criada.keyId);
    assert.equal(verificarAssinaturaCanonica(comando, ok.corpo.signature, admin.criada.publicKeyMultibase), true);

    assert.equal((await assinar({ ...comando, actorDid: DID_PERITO })).status, 400);
    assert.equal((await assinar({ ...comando, type: 'CustodyChainDidRegistration' })).status, 400);
    assert.equal((await assinar({ ...comando, expiresAt: '2027-01-15T08:20:00.000Z' })).status, 400);
    assert.equal((await assinar({ ...comando, audience: 'outro' })).status, 400);
  });
});

test('assina VC de permissão somente se o emissor for o admin da sessão; perito não emite', async () => {
  await comWallet({}, async (wallet) => {
    const admin = await criarEAbrirSessao(wallet, { did: DID_ADMIN, tipoChave: 'admin' });
    const perito = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    const credencial = {
      '@context': ['https://www.w3.org/2018/credentials/v1'], id: 'urn:uuid:55555555-5555-5555-5555-555555555555',
      type: ['VerifiableCredential', 'CustodyChainPermissionCredential'], issuer: DID_ADMIN,
      issuanceDate: '2027-01-15T08:00:00.000Z',
      credentialSubject: { id: DID_PERITO, perfil: 'PERITO' },
      credentialStatus: { id: 'urn:uuid:55555555-5555-5555-5555-555555555555#status', type: 'CustodyChainLedgerStatusV1' },
    };
    const emitida = await wallet.chamar('POST', `/v1/sessions/${admin.handle}/sign-credential`, { credential: credencial });
    assert.equal(emitida.status, 200);
    const { proof, ...semProva } = emitida.corpo;
    assert.deepEqual(semProva, credencial);
    assert.equal(proof.verificationMethod, admin.criada.keyId);
    assert.equal(verificarAssinaturaCanonica(credencial, proof.proofValue, admin.criada.publicKeyMultibase), true);

    const porPerito = await wallet.chamar('POST', `/v1/sessions/${perito.handle}/sign-credential`, { credential: credencial });
    assert.equal(porPerito.status, 400);
    const comProva = await wallet.chamar('POST', `/v1/sessions/${admin.handle}/sign-credential`, { credential: emitida.corpo });
    assert.equal(comProva.status, 400);
  });
});

test('prova de posse do registro exige a senha e a chave exata da identidade', async () => {
  await comWallet({}, async (wallet) => {
    const criada = (await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' })).corpo;
    const comando = {
      type: 'CustodyChainDidRegistration', version: 1, commandId: 'urn:uuid:11111111-1111-1111-1111-111111111111',
      enrollmentId: 'urn:uuid:22222222-2222-2222-2222-222222222222', did: DID_PERITO, metodoDid: 'did:legal:expert',
      verificationMethodId: criada.keyId, publicKeyMultibase: criada.publicKeyMultibase, audience: 'custodychain-ledger',
      issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    };
    const rota = `/v1/identities/${DID_PERITO}/registration-proof`;
    const ok = await wallet.chamar('POST', rota, { password: SENHA, command: comando });
    assert.equal(ok.status, 200);
    assert.equal(verificarAssinaturaCanonica(comando, ok.corpo.signature, criada.publicKeyMultibase), true);
    assert.equal((await wallet.chamar('POST', rota, { password: 'senha-errada-qualquer', command: comando })).status, 401);
    const outraChave = { ...comando, publicKeyMultibase: 'z6MktwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw' };
    assert.equal((await wallet.chamar('POST', rota, { password: SENHA, command: outraChave })).status, 400);
  });
});

test('exige token de serviço (exceto /health); não há CORS nem rota de exportação de chave', async () => {
  await comWallet({}, async (wallet) => {
    const { handle } = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    assert.equal((await wallet.chamar('GET', '/health', undefined, { authorization: '' })).status, 200);
    for (const authorization of ['', 'Bearer ', 'Bearer errado', TOKEN]) {
      assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA }, { authorization })).status, 401, authorization);
    }
    const cors = await fetch(`${wallet.base}/health`, { headers: { origin: 'http://localhost:5173' } });
    assert.equal(cors.headers.get('access-control-allow-origin'), null);

    const candidatas = [
      '/v1/identities/export', `/v1/identities/${DID_PERITO}/export`, `/v1/identities/${DID_PERITO}/private-key`,
      `/v1/identities/${DID_PERITO}/key`, `/v1/sessions/${handle}/export`, `/v1/sessions/${handle}/key`,
      `/v1/sessions/${handle}/private-key`, `/v1/sessions/${handle}`, '/v1/keys', '/v1/export', '/v1/backup',
    ];
    for (const metodo of ['GET', 'POST', 'PUT']) {
      for (const caminho of candidatas) {
        const resposta = await wallet.chamar(metodo, caminho, metodo === 'GET' ? undefined : {});
        assert.ok([404].includes(resposta.status) || (metodo === 'GET' && caminho === `/v1/identities/${DID_PERITO}/key`), `${metodo} ${caminho} -> ${resposta.status}`);
        assert.ok(!/PRIVATE|pkcs8|privateKey/i.test(resposta.texto));
      }
    }
  });
});

test('o código-fonte não exporta nem serializa a chave privada fora do módulo de criptografia', () => {
  const pasta = path.join(__dirname, '..', 'src');
  for (const arquivo of fs.readdirSync(pasta)) {
    const fonte = fs.readFileSync(path.join(pasta, arquivo), 'utf8').split('\n')
      .filter((linha) => !linha.trim().startsWith('//')).join('\n');
    if (arquivo !== 'cripto.js') {
      assert.doesNotMatch(fonte, /\.export\(\s*\{/, `${arquivo} não deve exportar chaves`);
      assert.doesNotMatch(fonte, /scryptSync/, arquivo);
    }
    assert.doesNotMatch(fonte, /scryptSync/, arquivo);
    assert.doesNotMatch(fonte, /console\.\w+\([^)]*(senha|password|handle|chavePrivada)/i, `${arquivo} não deve logar segredos`);
  }
});

test('o log de acesso não contém senha, handle nem chave', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle } = await criarEAbrirSessao(wallet, { did: DID_PERITO, tipoChave: 'padrao' });
    await wallet.chamar('POST', `/v1/sessions/${handle}/sign-operation`, { envelope: envelopeBase(DID_PERITO, criada.keyId) });
    await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: 'senha-errada-secreta' });
    await fetch(`${wallet.base}/v1/sessions`, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: '{"password":"vazou-no-parser' });
    const log = wallet.linhasDeLog.join('\n');
    assert.ok(log.includes('POST /v1/sessions/:id/sign-operation 200'));
    for (const segredo of [SENHA, handle, 'senha-errada-secreta', 'vazou-no-parser', criada.publicKeyMultibase, TOKEN]) {
      assert.ok(!log.includes(segredo), `log contém "${segredo.slice(0, 6)}..."`);
    }
  });
});

test('wallet.db é criado com permissão 0600 em diretório 0700', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-wallet-'));
  const caminho = path.join(pasta, 'dados', 'wallet.db');
  try {
    await comWallet({ banco: caminho }, async (wallet) => {
      await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    });
    assert.equal(fs.statSync(caminho).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(caminho)).mode & 0o777, 0o700);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('o scrypt é assíncrono: um login em andamento não bloqueia o laço de eventos', async () => {
  const { criarChaveCifrada, decifrarChavePrivada } = require('../src/cripto');
  const parametros = { n: 16384, r: 8, p: 1 };
  const { cifrada } = await criarChaveCifrada({ did: DID_PERITO, keyId: `${DID_PERITO}#key-1`, senha: SENHA, parametros });
  let ticks = 0;
  const intervalo = setInterval(() => { ticks += 1; }, 1);
  await decifrarChavePrivada({ did: DID_PERITO, keyId: `${DID_PERITO}#key-1`, ...cifrada }, SENHA);
  clearInterval(intervalo);
  assert.ok(ticks >= 1, 'o laço de eventos continuou executando durante o scrypt');
});
