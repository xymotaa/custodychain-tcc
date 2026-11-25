// Autoria: Lucas Barros Mota (2026)
// E2E OPT-IN (npm run e2e:usuarios): exige `./custody.sh up`, o chaincode implantado e o admin criado por
// `./custody.sh seed`. Escreve no ledger e no MySQL REAIS (cria os usuários demo central, coletor, perito e
// externo, e troca a senha do perito). Senhas vêm do ambiente do operador, nunca do repositório:
//   CCTCC_E2E=1  CCTCC_E2E_LOGIN / CCTCC_E2E_SENHA            (admin do seed)
//   CCTCC_E2E_SENHA_INICIAL (>= 12)  CCTCC_E2E_SENHA_NOVA (>= 12, diferente)
// Sobe uma API em processo (com o worker da outbox), contra wallet, gateway e MySQL reais. Reexecutável:
// usuário já existente é reaproveitado, e a troca de senha só roda se a senha inicial ainda valer.
'use strict';

const { before, after, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { lerConfig } = require('../src/infra/config');
const { criarPool } = require('../src/infra/mysql');
const { criarRepositorioDeIntervenientes } = require('../src/infra/repositorioDeIntervenientes');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { comporAplicacao } = require('../src/composicao');

const { CCTCC_E2E, CCTCC_E2E_LOGIN: loginAdmin, CCTCC_E2E_SENHA: senhaAdmin,
  CCTCC_E2E_SENHA_INICIAL: senhaInicial, CCTCC_E2E_SENHA_NOVA: senhaNova } = process.env;
const habilitado = CCTCC_E2E === '1' && loginAdmin && senhaAdmin && senhaInicial && senhaNova;

const PRAZO_MS = 90_000;
const USUARIOS_DEMO = [
  { login: 'central', nome: 'Central de Custódia (demo)', perfil: 'central', metodo: 'did:legal:custodian' },
  { login: 'coletor', nome: 'Agente Coletor (demo)', perfil: 'coletor', metodo: 'did:legal:delegate' },
  { login: 'perito', nome: 'Perito (demo)', perfil: 'perito', metodo: 'did:legal:expert' },
  { login: 'externo', nome: 'Órgão Externo (demo)', perfil: 'externo', cargo: 'JUIZ', metodo: 'did:legal:judge' },
];

describe('E2E usuários (wallet + gateway + chaincode + MySQL reais)', {
  skip: !habilitado && 'defina CCTCC_E2E=1, CCTCC_E2E_LOGIN, CCTCC_E2E_SENHA, CCTCC_E2E_SENHA_INICIAL e CCTCC_E2E_SENHA_NOVA',
}, () => {
  let pool; let servidor; let worker; let base; let gateway; let repositorio; let cookieAdmin;

  before(async () => {
    const config = lerConfig();
    pool = criarPool('app');
    gateway = criarClienteDoGateway(config.gateway);
    repositorio = criarRepositorioDeIntervenientes(pool);
    const composicao = comporAplicacao({ config, pool, registrarErro: (linha) => console.error(linha) });
    worker = composicao.worker;
    servidor = composicao.app.listen(0, '127.0.0.1');
    await new Promise((resolver) => servidor.once('listening', resolver));
    base = `http://127.0.0.1:${servidor.address().port}`;
    worker.iniciar();
  });

  after(async () => {
    await worker?.parar();
    await new Promise((resolver) => servidor?.close(resolver));
    await pool?.end();
  });

  const chamar = async (metodo, caminho, corpo, cookie) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const texto = await resposta.text();
    return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null, cookie: (resposta.headers.get('set-cookie') ?? '').split(';')[0] };
  };

  async function aguardarOperacoes(operacoes, cookie) {
    const limite = Date.now() + PRAZO_MS;
    for (const { operationId } of operacoes) {
      for (;;) {
        const { corpo } = await chamar('GET', `/api/operacoes/${encodeURIComponent(operationId)}`, undefined, cookie);
        assert.notEqual(corpo.estado, 'FALHA', `operação ${operationId} falhou: ${JSON.stringify(corpo.erro)}`);
        if (corpo.estado === 'PUBLICADO') break;
        assert.ok(Date.now() < limite, `operação ${operationId} não concluiu em ${PRAZO_MS / 1000}s (estado ${corpo.estado})`);
        await new Promise((resolver) => setTimeout(resolver, 500));
      }
    }
  }

  test('admin entra', async () => {
    const entrada = await chamar('POST', '/api/sessao', { login: loginAdmin, senha: senhaAdmin });
    assert.equal(entrada.status, 200);
    cookieAdmin = entrada.cookie;
  });

  for (const demo of USUARIOS_DEMO) {
    test(`cria ${demo.login} via API e confirma DID ATIVO + VC válida no ledger`, async () => {
      const existente = await repositorio.buscarPorLogin(demo.login);
      if (!existente || existente.situacao !== 'ATIVO') {
        const resposta = await chamar('POST', '/api/usuarios', { login: demo.login, nome: demo.nome, perfil: demo.perfil, cargo: demo.cargo, senha: senhaInicial }, cookieAdmin);
        assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
        await aguardarOperacoes(resposta.corpo.operacoes, cookieAdmin);
      }

      const usuario = await repositorio.buscarPorLogin(demo.login);
      assert.equal(usuario.situacao, 'ATIVO');
      assert.equal(usuario.identidadeEstado, 'ATIVA');
      assert.ok(usuario.did.startsWith(`${demo.metodo}:`));
      assert.ok(!usuario.did.includes(demo.login), 'o DID não deriva do login');

      const documento = await gateway.resolverDid(usuario.did);
      assert.equal(documento.status, 'ATIVO');
      const chaveAtiva = documento.verificationMethod.find((metodo) => metodo.status === 'ACTIVE');
      assert.equal(chaveAtiva.id, usuario.keyId);
      assert.equal(chaveAtiva.publicKeyMultibase, usuario.publicKeyMultibase);

      const vigente = await repositorio.buscarCredencialDePermissaoVigente(usuario.id);
      assert.ok(vigente, 'VC de permissão registrada no MySQL');
      assert.equal((await gateway.verificarCredencial(vigente.identificador)).valido, true);
    });
  }

  test('o perito troca a senha provisória: 403 antes, rotação de chave confirmada no ledger, entra com a nova senha', async (t) => {
    const antes = await repositorio.buscarPorLogin('perito');
    const entrada = await chamar('POST', '/api/sessao', { login: 'perito', senha: senhaInicial });
    if (entrada.status !== 200) return t.skip('a senha inicial já não vale: a troca foi feita em uma execução anterior');
    assert.equal(entrada.corpo.usuario.deveTrocarSenha, true);

    const bloqueado = await chamar('GET', '/api/usuarios', undefined, entrada.cookie);
    assert.equal(bloqueado.status, 403);
    assert.equal(bloqueado.corpo.codigo, 'TROCA_SENHA_OBRIGATORIA');

    const troca = await chamar('POST', '/api/sessao/senha', { senhaAtual: senhaInicial, novaSenha: senhaNova }, entrada.cookie);
    assert.equal(troca.status, 202, JSON.stringify(troca.corpo));
    await aguardarOperacoes([troca.corpo], entrada.cookie);

    const depois = await repositorio.buscarPorLogin('perito');
    assert.equal(depois.deveTrocarSenha, false);
    assert.notEqual(depois.keyId, antes.keyId);
    assert.notEqual(depois.publicKeyMultibase, antes.publicKeyMultibase);
    const documento = await gateway.resolverDid(depois.did);
    assert.deepEqual(documento.verificationMethod.map((metodo) => metodo.status).sort(), ['ACTIVE', 'RETIRED']);
    assert.equal(documento.verificationMethod.find((metodo) => metodo.status === 'ACTIVE').id, depois.keyId);
    assert.equal(documento.verificationMethod.find((metodo) => metodo.status === 'RETIRED').id, antes.keyId, 'a chave antiga deixou de valer');

    assert.equal((await chamar('GET', '/api/sessao', undefined, entrada.cookie)).corpo.usuario.deveTrocarSenha, false);
    assert.equal((await chamar('POST', '/api/sessao', { login: 'perito', senha: senhaInicial })).status, 401, 'a senha provisória morreu');
    const nova = await chamar('POST', '/api/sessao', { login: 'perito', senha: senhaNova });
    assert.equal(nova.status, 200);
    await chamar('DELETE', '/api/sessao', undefined, nova.cookie);
    await chamar('DELETE', '/api/sessao', undefined, entrada.cookie);
  });

  test('admin encerra a sessão', async () => {
    assert.equal((await chamar('DELETE', '/api/sessao', undefined, cookieAdmin)).status, 204);
  });
});
