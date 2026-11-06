// Autoria: Lucas Barros Mota (2026)
// E2E OPT-IN (npm run e2e:identidade): exige `./custody.sh up`, o chaincode implantado e o admin criado por
// `./custody.sh seed`. Credenciais vêm do ambiente do operador (CCTCC_E2E_LOGIN / CCTCC_E2E_SENHA), nunca
// do repositório. Sobe uma API em processo, com wallet, gateway e MySQL REAIS.
'use strict';

const { before, after, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { lerConfig } = require('../src/infra/config');
const { criarPool } = require('../src/infra/mysql');
const { criarClienteDaWallet } = require('../src/infra/clienteDaWallet');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { criarRepositorioDeIntervenientes } = require('../src/infra/repositorioDeIntervenientes');
const { criarAuditoria } = require('../src/infra/auditoria');
const { conferirSenha, criarConferidorFalso } = require('../src/infra/hashSenha');
const { LimitadorDeFalhas } = require('../src/domain/limitadorDeFalhas');
const { SessoesEmMemoria } = require('../src/infra/sessoesEmMemoria');
const { criarCasosDeUsoDeSessao } = require('../src/application/sessao');
const { criarApp } = require('../src/http/app');
const { montarEnvelopeDeOperacao } = require('../src/domain/envelopeAssinado');

const login = process.env.CCTCC_E2E_LOGIN;
const senha = process.env.CCTCC_E2E_SENHA;
const habilitado = process.env.CCTCC_E2E === '1' && login && senha;

describe('E2E identidade (wallet + gateway + chaincode + MySQL reais)', { skip: !habilitado && 'defina CCTCC_E2E=1, CCTCC_E2E_LOGIN e CCTCC_E2E_SENHA' }, () => {
  let pool; let servidor; let base; let carteira; let gateway; let repositorio; const handlesAbertos = [];

  before(async () => {
    const config = lerConfig();
    pool = criarPool('app');
    const carteiraReal = criarClienteDaWallet(config.wallet);
    carteira = { ...carteiraReal, abrirSessao: async (...a) => { const r = await carteiraReal.abrirSessao(...a); handlesAbertos.push(r.handle); return r; } };
    gateway = criarClienteDoGateway(config.gateway);
    repositorio = criarRepositorioDeIntervenientes(pool);
    const casos = criarCasosDeUsoDeSessao({
      repositorio, conferirSenha, conferirSenhaFalsa: criarConferidorFalso(), carteira,
      limitador: new LimitadorDeFalhas(), sessoes: new SessoesEmMemoria(), auditoria: criarAuditoria({ pool }),
    });
    servidor = criarApp({ casosDeUsoDeSessao: casos }).listen(0, '127.0.0.1');
    await new Promise((resolver) => servidor.once('listening', resolver));
    base = `http://127.0.0.1:${servidor.address().port}`;
  });

  after(async () => {
    await new Promise((resolver) => servidor?.close(resolver));
    await pool?.end();
  });

  const chamar = (metodo, caminho, corpo, cookie) => fetch(base + caminho, {
    method: metodo,
    headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });

  test('DID do admin ATIVO e VC de permissão válida no ledger', async () => {
    const usuario = await repositorio.buscarPorLogin(login);
    assert.ok(usuario?.did, 'rode ./custody.sh seed antes');
    const documento = await gateway.resolverDid(usuario.did);
    assert.equal(documento.status, 'ATIVO');
    assert.equal(documento.verificationMethod.find((m) => m.status === 'ACTIVE').publicKeyMultibase, usuario.publicKeyMultibase);
    const vigente = await repositorio.buscarCredencialDePermissaoVigente(usuario.id);
    assert.equal((await gateway.verificarCredencial(vigente.identificador)).valido, true);
  });

  test('senha errada falha; login certo abre sessão; logout invalida o handle da wallet (401)', async () => {
    const errada = await chamar('POST', '/api/sessao', { login, senha: `${senha}-errada` });
    assert.equal(errada.status, 401);

    const entrada = await chamar('POST', '/api/sessao', { login, senha });
    assert.equal(entrada.status, 200);
    const cookie = entrada.headers.get('set-cookie').split(';')[0];
    assert.equal((await chamar('GET', '/api/sessao', undefined, cookie)).status, 200);

    const usuario = await repositorio.buscarPorLogin(login);
    const handle = handlesAbertos.at(-1);
    const envelope = montarEnvelopeDeOperacao({ operation: 'LAUDO_EMITIR', payload: { assetId: '1' }, signerDid: usuario.did, keyId: usuario.keyId });
    const assinada = await carteira.assinarOperacao(handle, envelope);
    assert.match(assinada.signature, /^[A-Za-z0-9_-]{86}$/);

    assert.equal((await chamar('DELETE', '/api/sessao', undefined, cookie)).status, 204);
    assert.equal((await chamar('GET', '/api/sessao', undefined, cookie)).status, 401);
    await assert.rejects(carteira.assinarOperacao(handle, montarEnvelopeDeOperacao({ operation: 'LAUDO_EMITIR', payload: { assetId: '1' }, signerDid: usuario.did, keyId: usuario.keyId })),
      (erro) => erro.status === 401);
  });
});
