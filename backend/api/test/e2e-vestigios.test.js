// Autoria: Lucas Barros Mota (2026)
// E2E OPT-IN (npm run e2e:vestigios): exige `./custody.sh up`, o chaincode ATUALIZADO (./custody.sh deploy-cc), o
// admin do seed e um usuário COLETOR ou CENTRAL já ativo e com a senha trocada (npm run e2e:usuarios + troca).
// Escreve no ledger e no MySQL REAIS: cadastra UM vestígio sintético com anexo, espera o ledger confirmar,
// confere o Verificador (Íntegro), o replay idempotente no ledger e que nenhum texto de caso foi ao ledger.
// Senhas só pelo ambiente do operador:
//   CCTCC_E2E=1  CCTCC_E2E_LOGIN / CCTCC_E2E_SENHA                          (administrador: verifica)
//   CCTCC_E2E_COLETOR_LOGIN / CCTCC_E2E_COLETOR_SENHA                       (coletor ou central: cadastra)
'use strict';

const { before, after, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { lerConfig } = require('../src/infra/config');
const { criarPool } = require('../src/infra/mysql');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { comporAplicacao } = require('../src/composicao');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');

const { CCTCC_E2E, CCTCC_E2E_LOGIN: loginAdmin, CCTCC_E2E_SENHA: senhaAdmin,
  CCTCC_E2E_COLETOR_LOGIN: loginColetor, CCTCC_E2E_COLETOR_SENHA: senhaColetor } = process.env;
const habilitado = CCTCC_E2E === '1' && loginAdmin && senhaAdmin && loginColetor && senhaColetor;

const PRAZO_MS = 90_000;

describe('E2E vestígios (wallet + gateway + chaincode + MySQL reais)', {
  skip: !habilitado && 'defina CCTCC_E2E=1, CCTCC_E2E_LOGIN, CCTCC_E2E_SENHA, CCTCC_E2E_COLETOR_LOGIN e CCTCC_E2E_COLETOR_SENHA',
}, () => {
  let pool; let servidor; let worker; let base; let gateway;
  const sessoes = {};
  const sufixo = crypto.randomBytes(4).toString('hex');
  const conteudoDoAnexo = Buffer.from(`anexo sintético ${sufixo}`);
  const sha256DoAnexo = crypto.createHash('sha256').update(conteudoDoAnexo).digest('hex');
  const caso = {
    tipo: 'Documento', descricao: `Envelope sintético E2E ${sufixo}`, lacre: `E2E-${sufixo}`,
    localColeta: 'Local sintético E2E', dataHoraColeta: new Date(Date.now() - 60_000).toISOString(),
    atributos: { tipoDocumento: 'Ofício sintético E2E', numero: `E2E-DOC-${sufixo}` },
  };
  let vestigio; let operationId;

  before(async () => {
    const config = lerConfig();
    pool = criarPool('app');
    gateway = criarClienteDoGateway(config.gateway);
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

  const chamar = async (metodo, caminho, { corpo, bruto, cookie } = {}) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: {
        ...(corpo ? { 'content-type': 'application/json' } : {}), ...(bruto ? { 'content-type': 'application/octet-stream' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body: bruto ?? (corpo ? JSON.stringify(corpo) : undefined),
    });
    const texto = await resposta.text();
    return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null, cookie: (resposta.headers.get('set-cookie') ?? '').split(';')[0] };
  };

  async function aguardarOperacao(id, cookie) {
    const limite = Date.now() + PRAZO_MS;
    for (;;) {
      const { corpo } = await chamar('GET', `/api/operacoes/${encodeURIComponent(id)}`, { cookie });
      assert.notEqual(corpo.estado, 'FALHA', `operação falhou: ${JSON.stringify(corpo.erro)}`);
      if (corpo.estado === 'PUBLICADO') return;
      assert.ok(Date.now() < limite, `operação não concluiu em ${PRAZO_MS / 1000}s (estado ${corpo.estado})`);
      await new Promise((resolver) => setTimeout(resolver, 500));
    }
  }

  test('admin e coletor entram', async () => {
    for (const [papel, login, senha] of [['admin', loginAdmin, senhaAdmin], ['coletor', loginColetor, senhaColetor]]) {
      const entrada = await chamar('POST', '/api/sessao', { corpo: { login, senha } });
      assert.equal(entrada.status, 200, papel);
      assert.equal(entrada.corpo.usuario.deveTrocarSenha, false, `${papel}: troque a senha provisória antes`);
      sessoes[papel] = entrada.cookie;
    }
  });

  test('cadastra com anexo: 202, estado só muda depois do ledger, depois Coletado/ANCORADO', async () => {
    const { corpo: { processos } } = await chamar('GET', '/api/processos', { cookie: sessoes.coletor });
    assert.ok(processos.length > 0, 'nenhum processo: aplique as migrations (./custody.sh up)');
    const anexo = { nome: 'anexo-sintetico.txt', tamanho: conteudoDoAnexo.length, sha256: sha256DoAnexo };
    assert.equal((await chamar('PUT', `/api/anexos/${sha256DoAnexo}`, { bruto: conteudoDoAnexo, cookie: sessoes.coletor })).status < 300, true);
    const entrada = { processoId: processos[0].id, ...caso, anexo };
    const resposta = await chamar('POST', '/api/vestigios', {
      corpo: { ...entrada, hashVestigio: calcularHashDoVestigio({ ...entrada, anexoSha256: sha256DoAnexo }) }, cookie: sessoes.coletor,
    });
    assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
    assert.equal(resposta.corpo.vestigio.estado, 'Reconhecido');
    ({ operationId, vestigio } = resposta.corpo);

    await aguardarOperacao(operationId, sessoes.coletor);
    const atual = (await chamar('GET', `/api/vestigios/${vestigio.id}`, { cookie: sessoes.coletor })).corpo.vestigio;
    assert.deepEqual([atual.estado, atual.ancoragem], ['Coletado', 'ANCORADO']);
  });

  test('o Verificador (admin) compara o MySQL com o ledger: Íntegro', async () => {
    const { status, corpo } = await chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: sessoes.admin });
    assert.equal(status, 200);
    assert.equal(corpo.integro, true, JSON.stringify(corpo));
    assert.equal(corpo.hashRegistrado, corpo.hashRecalculado);
    assert.match(corpo.txId, /^[0-9a-f]{64}$/);
  });

  test('o ledger guarda só identificadores e hashes (RN15) e o replay da mesma operação é idempotente', async () => {
    const [linha] = (await pool.query('SELECT envelope_json, tipo_envelope, agregado_id FROM registro_ledger WHERE vestigio_id = ?', [vestigio.id]))[0];
    console.log(`  vestígio ${vestigio.rotuloRE}: assetRef ${linha.agregado_id} (inspecione com: npm run --silent gateway:get -- /v2/ativos/${linha.agregado_id})`);
    const ativo = await gateway.lerAtivo(linha.agregado_id);
    const historico = await gateway.historicoDoAtivo(linha.agregado_id);
    const registrada = await gateway.obterOperacao(operationId);
    const noLedger = JSON.stringify({ ativo, historico, registrada });
    for (const proibido of [caso.descricao, caso.lacre, caso.tipo, loginColetor, 'anexo-sintetico', caso.atributos.tipoDocumento, caso.atributos.numero]) {
      assert.ok(!noLedger.includes(proibido), `o ledger contém "${proibido}"`);
    }
    assert.equal(ativo.estado, 'Coletado');
    assert.equal(historico.length, 1);

    await gateway.publicar({ tipoEnvelope: linha.tipo_envelope, agregadoId: linha.agregado_id, envelopeJson: linha.envelope_json });
    assert.equal((await gateway.historicoDoAtivo(linha.agregado_id)).length, 1, 'o reenvio não duplicou o histórico');
  });

  test('sessões encerradas', async () => {
    for (const cookie of Object.values(sessoes)) assert.equal((await chamar('DELETE', '/api/sessao', { cookie })).status, 204);
  });
});
