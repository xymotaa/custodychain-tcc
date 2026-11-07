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
const { ServicoWallet } = require('../src/servico');
const { RepositorioSessoes } = require('../src/sessoes');
const { iniciarWallet, criarEAbrirSessao, envelopeBase, SCRYPT_RAPIDO, TOKEN, SENHA, DID_ADMIN, DID_PERITO } = require('../suporte-teste/suporte');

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

// ------------------------------------------------------------------ correções da revisão da Fatia 1

test('identificador malformado na URL (percent-encoding inválido) devolve 400, não 500', async () => {
  await comWallet({}, async (wallet) => {
    const consulta = await wallet.chamar('GET', '/v1/identities/%E0%A4%A');
    assert.equal(consulta.status, 400);
    assert.equal(consulta.corpo.codigo, 'WALLET_REQUISICAO_INVALIDA');
    const prova = await wallet.chamar('POST', '/v1/identities/%E0%A4%A/registration-proof', { password: SENHA, command: {} });
    assert.equal(prova.status, 400);
    const confirmacao = await wallet.chamar('POST', '/v1/identities/%E0%A4%A/rotation-commit', { keyId: 'x', publicKeyMultibase: 'z' });
    assert.equal(confirmacao.status, 400);
  });
});

test('criações concorrentes do mesmo DID: uma vence (201) e a outra recebe 409 limpo', async () => {
  await comWallet({}, async (wallet) => {
    const criar = () => wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    const resultados = await Promise.all([criar(), criar(), criar()]);
    assert.deepEqual(resultados.map((r) => r.status).sort(), [201, 409, 409]);
    for (const perdedora of resultados.filter((r) => r.status === 409)) {
      assert.equal(perdedora.corpo.codigo, 'WALLET_IDENTIDADE_JA_EXISTE');
    }
    assert.equal(wallet.armazenamento.banco.prepare('SELECT COUNT(*) AS n FROM identity_keys').get().n, 1);
  });
});

// ------------------------------------------------------------------ rotação de chave (troca de senha)

const NOVA_SENHA = 'outra-senha-bem-forte';

function comandoDeRotacao(did, chaveAtual, novaChave, relogioMs, extras = {}) {
  return {
    type: 'CustodyChainDidKeyRotation', version: 1,
    commandId: 'urn:uuid:99999999-9999-9999-9999-999999999999',
    subjectDid: did, expectedDocumentVersion: 2, currentKeyId: chaveAtual,
    newVerificationMethod: { id: novaChave.keyId, type: 'Multikey', controller: did, publicKeyMultibase: novaChave.publicKeyMultibase },
    algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1', nonce: 'BBBBBBBBBBBBBBBBBBBBBBBB',
    audience: 'custodychain-ledger',
    issuedAt: new Date(relogioMs).toISOString(), expiresAt: new Date(relogioMs + 5 * 60 * 1000).toISOString(),
    ...extras,
  };
}

async function prepararRotacao(wallet, { did = DID_PERITO } = {}) {
  const { criada, handle } = await criarEAbrirSessao(wallet, { did, tipoChave: 'padrao' });
  const candidata = await wallet.chamar('POST', `/v1/sessions/${handle}/rotation-candidate`, { password: NOVA_SENHA });
  return { criada, handle, candidata };
}

test('rotação: a candidata nasce sob a nova senha, a dupla prova confere e nada muda até a confirmação', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle, candidata } = await prepararRotacao(wallet);
    assert.equal(candidata.status, 201);
    assert.deepEqual(Object.keys(candidata.corpo).sort(), ['algorithm', 'did', 'keyId', 'publicKeyMultibase']);
    assert.equal(candidata.corpo.keyId, `${DID_PERITO}#key-2`);
    assert.notEqual(candidata.corpo.publicKeyMultibase, criada.publicKeyMultibase);

    const comando = comandoDeRotacao(DID_PERITO, criada.keyId, candidata.corpo, wallet.relogio.agora);
    const provas = await wallet.chamar('POST', `/v1/sessions/${handle}/sign-rotation`, { command: comando });
    assert.equal(provas.status, 200);
    assert.equal(provas.corpo.currentKeyProof.keyId, criada.keyId);
    assert.equal(provas.corpo.newKeyProof.keyId, candidata.corpo.keyId);
    assert.ok(verificarAssinaturaCanonica(comando, provas.corpo.currentKeyProof.signature, criada.publicKeyMultibase));
    assert.ok(verificarAssinaturaCanonica(comando, provas.corpo.newKeyProof.signature, candidata.corpo.publicKeyMultibase));
    assert.ok(!verificarAssinaturaCanonica(comando, provas.corpo.newKeyProof.signature, criada.publicKeyMultibase));

    // Estado anterior preservado: a senha antiga ainda abre a chave antiga; a nova ainda não abre nada.
    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA })).corpo.keyId, criada.keyId);
    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: NOVA_SENHA })).status, 401);
    assert.equal(wallet.armazenamento.buscarChaveAtivaPublica(DID_PERITO).keyId, criada.keyId);
  });
});

test('rotação confirmada: chave nova ativa sob a nova senha, antiga aposentada e sessão viva passa a assinar com a nova', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle, candidata } = await prepararRotacao(wallet);
    const comando = comandoDeRotacao(DID_PERITO, criada.keyId, candidata.corpo, wallet.relogio.agora);
    await wallet.chamar('POST', `/v1/sessions/${handle}/sign-rotation`, { command: comando });

    const confirmacao = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/rotation-commit`, { keyId: candidata.corpo.keyId, publicKeyMultibase: candidata.corpo.publicKeyMultibase });
    assert.equal(confirmacao.status, 200);
    const repetida = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/rotation-commit`, { keyId: candidata.corpo.keyId, publicKeyMultibase: candidata.corpo.publicKeyMultibase });
    assert.equal(repetida.status, 200, 'a confirmação é idempotente');

    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA })).status, 401);
    const nova = await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: NOVA_SENHA });
    assert.equal(nova.corpo.keyId, candidata.corpo.keyId);
    assert.equal(nova.corpo.publicKeyMultibase, candidata.corpo.publicKeyMultibase);

    const linhas = wallet.armazenamento.banco.prepare('SELECT key_id, status, key_sequence FROM identity_keys ORDER BY key_sequence').all();
    assert.deepEqual(linhas.map((l) => ({ ...l })), [
      { key_id: criada.keyId, status: 'RETIRED', key_sequence: 1 },
      { key_id: candidata.corpo.keyId, status: 'ACTIVE', key_sequence: 2 },
    ]);
    assert.equal(wallet.armazenamento.banco.prepare('SELECT COUNT(*) AS n FROM pending_key_rotations').get().n, 0);

    // A sessão aberta ANTES da rotação agora assina com a chave nova (e só com ela).
    const antigo = await wallet.chamar('POST', `/v1/sessions/${handle}/sign-operation`, { envelope: envelopeBase(DID_PERITO, criada.keyId) });
    assert.equal(antigo.status, 400);
    const atual = await wallet.chamar('POST', `/v1/sessions/${handle}/sign-operation`, {
      envelope: envelopeBase(DID_PERITO, candidata.corpo.keyId, { operationId: 'urn:uuid:88888888-8888-8888-8888-888888888888' }),
    });
    assert.equal(atual.status, 200);
    const { signature, ...semAssinatura } = atual.corpo;
    assert.ok(verificarAssinaturaCanonica(semAssinatura, signature, candidata.corpo.publicKeyMultibase));
  });
});

test('rotação: recusa comando que não descreve a sessão e a candidata, e exige preparo prévio', async () => {
  await comWallet({}, async (wallet) => {
    const { criada, handle, candidata } = await prepararRotacao(wallet);
    const assinar = (comando) => wallet.chamar('POST', `/v1/sessions/${handle}/sign-rotation`, { command: comando });
    const base = () => comandoDeRotacao(DID_PERITO, criada.keyId, candidata.corpo, wallet.relogio.agora);

    assert.equal((await assinar(base())).status, 200);
    const outraChave = { keyId: `${DID_PERITO}#key-2`, publicKeyMultibase: criada.publicKeyMultibase };
    assert.equal((await assinar(comandoDeRotacao(DID_PERITO, criada.keyId, outraChave, wallet.relogio.agora, { commandId: 'urn:uuid:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' }))).status, 400);
    assert.equal((await assinar({ ...base(), subjectDid: DID_ADMIN, commandId: 'urn:uuid:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' })).status, 400);
    assert.equal((await assinar({ ...base(), currentKeyId: `${DID_PERITO}#key-9`, commandId: 'urn:uuid:cccccccc-cccc-cccc-cccc-cccccccccccc' })).status, 400);
    assert.equal((await assinar({ ...base(), nonce: 'curto', commandId: 'urn:uuid:dddddddd-dddd-dddd-dddd-dddddddddddd' })).status, 400);
    assert.equal((await assinar({ ...base(), expiresAt: new Date(wallet.relogio.agora - 1000).toISOString(), commandId: 'urn:uuid:eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee' })).status, 400);
    const conflito = await assinar({ ...base(), expectedDocumentVersion: 7 });
    assert.equal(conflito.status, 409, 'mesmo commandId com conteúdo diferente nunca é assinado de novo');
    assert.equal(conflito.corpo.codigo, 'WALLET_OPERATION_ID_CONFLITO');

    const { handle: outroHandle } = await criarEAbrirSessao(wallet, { did: DID_ADMIN, tipoChave: 'admin' });
    const semPreparo = await wallet.chamar('POST', `/v1/sessions/${outroHandle}/sign-rotation`, { command: base() });
    assert.equal(semPreparo.status, 409);
    assert.equal(semPreparo.corpo.codigo, 'WALLET_ROTACAO_NAO_PREPARADA');

    const curta = await wallet.chamar('POST', `/v1/sessions/${outroHandle}/rotation-candidate`, { password: 'curta' });
    assert.equal(curta.status, 400);
    const semSessao = await wallet.chamar('POST', `/v1/sessions/${'A'.repeat(43)}/rotation-candidate`, { password: NOVA_SENHA });
    assert.equal(semSessao.status, 401);
  });
});

test('rotação: confirmar candidata inexistente é 404; nova preparação substitui a anterior; reinício não impede a confirmação', async () => {
  await comWallet({}, async (wallet) => {
    const { handle, candidata } = await prepararRotacao(wallet);
    const inexistente = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/rotation-commit`, { keyId: `${DID_PERITO}#key-7`, publicKeyMultibase: 'z' });
    assert.equal(inexistente.status, 404);

    const segunda = await wallet.chamar('POST', `/v1/sessions/${handle}/rotation-candidate`, { password: NOVA_SENHA });
    assert.notEqual(segunda.corpo.publicKeyMultibase, candidata.corpo.publicKeyMultibase);
    const obsoleta = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/rotation-commit`,
      { keyId: candidata.corpo.keyId, publicKeyMultibase: candidata.corpo.publicKeyMultibase });
    assert.equal(obsoleta.status, 409, 'confirmar a chave que o ledger viu, mas que a wallet já substituiu, é recusado');
    assert.equal(obsoleta.corpo.codigo, 'WALLET_ROTACAO_DIVERGENTE');
    assert.equal(wallet.armazenamento.banco.prepare('SELECT COUNT(*) AS n FROM pending_key_rotations').get().n, 1);

    // "Reinício": novo serviço sobre o mesmo SQLite, sem a candidata em memória. A confirmação ainda funciona.
    const reiniciada = new ServicoWallet({
      armazenamento: wallet.armazenamento, sessoes: new RepositorioSessoes({ agora: () => wallet.relogio.agora }),
      agora: () => wallet.relogio.agora, parametrosScrypt: SCRYPT_RAPIDO,
    });
    assert.equal(reiniciada.confirmarRotacao({ did: DID_PERITO, keyId: segunda.corpo.keyId, publicKeyMultibase: segunda.corpo.publicKeyMultibase }).status, 'ACTIVE');
    const sessao = await reiniciada.abrirSessao({ did: DID_PERITO, senha: NOVA_SENHA });
    assert.equal(sessao.publicKeyMultibase, segunda.corpo.publicKeyMultibase);
  });
});

// ---------------------------------------------------------------- recuperação administrativa (reset de senha)

const SENHA_PROVISORIA = 'senha-provisoria-do-admin';

function comandoDeRecuperacao(admin, subject, candidata, agora, extras = {}) {
  const emitidoEm = new Date(agora).toISOString();
  const expiraEm = new Date(agora + 5 * 60 * 1000).toISOString();
  const pedido = {
    type: 'CustodyChainDidKeyRecoveryRequest', version: 1, requestId: 'urn:uuid:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    subjectDid: subject, expectedDocumentVersion: 2, algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1',
    audience: 'custodychain-ledger', nonce: 'abcdefghijklmnopqrstuv', issuedAt: emitidoEm, expiresAt: expiraEm,
    commandId: 'urn:uuid:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    newVerificationMethod: { id: candidata.keyId, type: 'Multikey', controller: subject, publicKeyMultibase: candidata.publicKeyMultibase },
  };
  return {
    type: 'CustodyChainDidKeyRecovery', version: 1, commandId: 'urn:uuid:cccccccc-cccc-cccc-cccc-cccccccccccc',
    actorDid: admin, subjectDid: subject, reason: 'LOST_KEY', recoveryRequest: pedido,
    audience: 'custodychain-ledger', issuedAt: emitidoEm, expiresAt: expiraEm, ...extras,
  };
}

async function prepararRecuperacao(wallet) {
  const admin = await criarEAbrirSessao(wallet, { did: DID_ADMIN, tipoChave: 'admin' });
  const criada = (await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' })).corpo;
  const candidata = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/recovery-candidate`, { password: SENHA_PROVISORIA });
  return { admin, criada, candidata };
}

test('recuperação: a candidata nasce sob a senha provisória SEM a senha atual e nada muda até a confirmação', async () => {
  await comWallet({}, async (wallet) => {
    const { admin, criada, candidata } = await prepararRecuperacao(wallet);
    assert.equal(candidata.status, 201);
    assert.deepEqual(Object.keys(candidata.corpo).sort(), ['algorithm', 'did', 'keyId', 'publicKeyMultibase']);
    assert.equal(candidata.corpo.keyId, `${DID_PERITO}#key-2`);

    const comando = comandoDeRecuperacao(DID_ADMIN, DID_PERITO, candidata.corpo, wallet.relogio.agora);
    const provas = await wallet.chamar('POST', `/v1/sessions/${admin.handle}/sign-recovery`, { command: comando });
    assert.equal(provas.status, 200);
    assert.equal(provas.corpo.adminKeyId, admin.sessao.keyId);
    assert.ok(verificarAssinaturaCanonica(comando, provas.corpo.adminSignature, admin.sessao.publicKeyMultibase));
    assert.ok(verificarAssinaturaCanonica(comando.recoveryRequest, provas.corpo.candidateSignature, candidata.corpo.publicKeyMultibase));

    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA })).corpo.keyId, criada.keyId);
    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA_PROVISORIA })).status, 401);

    const confirmacao = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/rotation-commit`, { keyId: candidata.corpo.keyId, publicKeyMultibase: candidata.corpo.publicKeyMultibase });
    assert.equal(confirmacao.status, 200);
    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA })).status, 401, 'a senha antiga deixa de valer');
    assert.equal((await wallet.chamar('POST', '/v1/sessions', { did: DID_PERITO, password: SENHA_PROVISORIA })).corpo.keyId, candidata.corpo.keyId);
  });
});

test('recuperação: só a sessão de um ADMINISTRADOR assina e o comando precisa descrever a candidata preparada', async () => {
  await comWallet({}, async (wallet) => {
    const { admin, candidata } = await prepararRecuperacao(wallet);
    const assinar = (handle, comando) => wallet.chamar('POST', `/v1/sessions/${handle}/sign-recovery`, { command: comando });
    const base = () => comandoDeRecuperacao(DID_ADMIN, DID_PERITO, candidata.corpo, wallet.relogio.agora);

    const naoAdmin = await criarEAbrirSessao(wallet, { did: 'did:legal:custodian:0123456789abcdef0123456789abcdef', tipoChave: 'padrao' });
    assert.equal((await assinar(naoAdmin.handle, comandoDeRecuperacao(naoAdmin.criada.did, DID_PERITO, candidata.corpo, wallet.relogio.agora))).status, 400);
    assert.equal((await assinar(admin.handle, { ...base(), actorDid: DID_PERITO })).status, 400);
    const outraChave = { keyId: `${DID_PERITO}#key-2`, publicKeyMultibase: admin.sessao.publicKeyMultibase };
    assert.equal((await assinar(admin.handle, comandoDeRecuperacao(DID_ADMIN, DID_PERITO, outraChave, wallet.relogio.agora, { commandId: 'urn:uuid:dddddddd-dddd-dddd-dddd-dddddddddddd' }))).status, 400);
    const vencido = comandoDeRecuperacao(DID_ADMIN, DID_PERITO, candidata.corpo, wallet.relogio.agora - 10 * 60 * 1000, { commandId: 'urn:uuid:eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee' });
    assert.equal((await assinar(admin.handle, vencido)).status, 400);
    const semPreparo = comandoDeRecuperacao(DID_ADMIN, DID_ADMIN, candidata.corpo, wallet.relogio.agora, { commandId: 'urn:uuid:ffffffff-ffff-ffff-ffff-ffffffffffff' });
    assert.equal((await assinar(admin.handle, semPreparo)).status, 409);
    assert.equal((await assinar(admin.handle, base())).status, 200);
  });
});

test('recuperação: recusa DID inexistente, senha curta e é invisível sem o token de serviço; a candidata não exporta chave', async () => {
  await comWallet({}, async (wallet) => {
    const inexistente = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/recovery-candidate`, { password: SENHA_PROVISORIA });
    assert.equal(inexistente.status, 404);
    await wallet.chamar('POST', '/v1/identities', { did: DID_PERITO, password: SENHA, tipoChave: 'padrao' });
    assert.equal((await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/recovery-candidate`, { password: 'curta' })).status, 400);
    const semToken = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/recovery-candidate`, { password: SENHA_PROVISORIA }, { authorization: '' });
    assert.equal(semToken.status, 401);
    const ok = await wallet.chamar('POST', `/v1/identities/${DID_PERITO}/recovery-candidate`, { password: SENHA_PROVISORIA });
    assert.ok(!ok.texto.includes('privateKey') && !ok.texto.includes('chavePrivada'));
    assert.ok(!wallet.linhasDeLog.some((linha) => linha.includes(SENHA_PROVISORIA)));
  });
});
