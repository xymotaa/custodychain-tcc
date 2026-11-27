// Autoria: Lucas Barros Mota (2026)
// E2E OPT-IN (npm run e2e:ciclo): exige `./custody.sh up` com as migrations até a 007 e o chaincode ATUALIZADO
// (./custody.sh deploy-cc, sequência 3) e o admin do seed já com a senha trocada. Escreve no ledger e no MySQL
// REAIS: cria usuários sintéticos (coletor, central e perito; ou usa os informados), cadastra três vestígios
// sintéticos e percorre o ciclo:
//   A) transferir, receber com lacre ERRADO -> CustodiaComprometida (RN21);
//   B) transferir, receber com lacre certo, perícia (rompe o lacre), laudo, reselagem, devolução à Central, Armazenado, verificador Íntegro;
//   C) transferir, recusa -> volta a Coletado (RN19).
// No fim confere que NENHUM texto de caso (descrição, lacre digitado, justificativa, laudo, login) está no ledger.
// Senhas só pelo ambiente do operador e nunca impressas; as dos usuários criados aqui são geradas em memória:
//   CCTCC_E2E=1  CCTCC_E2E_LOGIN / CCTCC_E2E_SENHA                  (administrador)
//   opcional, para usar usuários existentes e já com a senha trocada:
//   CCTCC_E2E_COLETOR_LOGIN/_SENHA, CCTCC_E2E_CENTRAL_LOGIN/_SENHA, CCTCC_E2E_PERITO_LOGIN/_SENHA
'use strict';

const { before, after, describe, test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { lerConfig } = require('../src/infra/config');
const { criarPool } = require('../src/infra/mysql');
const { criarClienteDoGateway } = require('../src/infra/clienteDoGateway');
const { comporAplicacao } = require('../src/composicao');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');

const { CCTCC_E2E, CCTCC_E2E_LOGIN: loginAdmin, CCTCC_E2E_SENHA: senhaAdmin } = process.env;
const habilitado = CCTCC_E2E === '1' && loginAdmin && senhaAdmin;

const PRAZO_MS = 90_000;
const PAPEIS = { coletor: 'coletor', central: 'central', perito: 'perito' };

describe('E2E ciclo de custódia (wallet + gateway + chaincode + MySQL reais)', {
  skip: !habilitado && 'defina CCTCC_E2E=1, CCTCC_E2E_LOGIN e CCTCC_E2E_SENHA',
}, () => {
  let pool; let servidor; let worker; let base; let gateway;
  const sufixo = crypto.randomBytes(4).toString('hex');
  const senhaGerada = () => `Ee2e-${crypto.randomBytes(12).toString('base64url')}`;
  const sessoes = {};
  const usuarios = {};
  const vestigios = {};
  const textosDeCaso = [];
  const caso = (rotulo) => {
    const dados = { tipo: 'Documento', descricao: `Envelope sintético E2E ${rotulo} ${sufixo}`, lacre: `E2E-${rotulo}-${sufixo}`,
      localColeta: `Local sintético E2E ${rotulo} ${sufixo}`, dataHoraColeta: new Date(Date.now() - 60_000).toISOString(),
      atributos: { tipoDocumento: 'Ofício sintético E2E' },
    };
    textosDeCaso.push(dados.descricao, dados.lacre, dados.localColeta);
    return dados;
  };
  const LACRE_ERRADO = `E2E-ERRADO-${sufixo}`;
  const JUSTIFICATIVA = `Recusa sintética do ensaio ${sufixo}`;
  const PDF_DO_LAUDO = Buffer.from(`%PDF-1.4\n% Laudo sintetico do ensaio ${sufixo}\n%%EOF\n`, 'latin1');
  const SHA_DO_LAUDO = crypto.createHash('sha256').update(PDF_DO_LAUDO).digest('hex');
  const MOTIVO_DO_ROMPIMENTO = `Rompimento sintético do ensaio ${sufixo}`;
  const LACRE_NOVO = `E2E-NOVO-${sufixo}`;
  textosDeCaso.push(LACRE_ERRADO, JUSTIFICATIVA, MOTIVO_DO_ROMPIMENTO, LACRE_NOVO);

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

  const chamar = async (metodo, caminho, { corpo, cookie } = {}) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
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

  const entrar = async (login, senha) => {
    const resposta = await chamar('POST', '/api/sessao', { corpo: { login, senha } });
    assert.equal(resposta.status, 200, `login de ${login} recusado`);
    return { cookie: resposta.cookie, usuario: resposta.corpo.usuario };
  };

  /** Usa o usuário informado pelo ambiente ou cria um sintético (senha provisória -> troca obrigatória). */
  async function prepararUsuario(papel) {
    const MAIUSCULO = papel.toUpperCase();
    const { [`CCTCC_E2E_${MAIUSCULO}_LOGIN`]: login, [`CCTCC_E2E_${MAIUSCULO}_SENHA`]: senha } = process.env;
    if (login && senha) return entrar(login, senha);

    const novoLogin = `e2e-${papel}-${sufixo}`;
    const provisoria = senhaGerada();
    const criado = await chamar('POST', '/api/usuarios', {
      corpo: { nome: `E2E ${papel} ${sufixo}`, login: novoLogin, senha: provisoria, perfil: PAPEIS[papel], ...(papel === 'externo' ? { cargo: 'JUIZ' } : {}) }, cookie: sessoes.admin,
    });
    assert.equal(criado.status, 202, JSON.stringify(criado.corpo));
    for (const { operationId } of criado.corpo.operacoes) await aguardarOperacao(operationId, sessoes.admin);
    textosDeCaso.push(novoLogin);
    const primeiro = await entrar(novoLogin, provisoria);
    const definitiva = senhaGerada();
    const troca = await chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: provisoria, novaSenha: definitiva }, cookie: primeiro.cookie });
    assert.equal(troca.status, 202, JSON.stringify(troca.corpo));
    await aguardarOperacao(troca.corpo.operationId, primeiro.cookie);
    // O primeiro login ainda diz deveTrocarSenha=true e a sessão é anterior à rotação da chave: entra de novo com a senha nova.
    return entrar(novoLogin, definitiva);
  }

  const ler = async (papel, id) => (await chamar('GET', `/api/vestigios/${id}`, { cookie: sessoes[papel] })).corpo.vestigio;
  const verificarIntegro = async (id, esperado) => {
    const { status, corpo } = await chamar('GET', `/api/vestigios/${id}/integridade`, { cookie: sessoes.admin });
    assert.equal(status, 200);
    assert.equal(corpo.integro, true, `${esperado}: ${JSON.stringify(corpo.divergencias)}`);
  };
  async function evento(papel, id, corpo, estadoEsperado) {
    const resposta = await chamar('POST', `/api/vestigios/${id}/eventos`, { corpo, cookie: sessoes[papel] });
    assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
    await aguardarOperacao(resposta.corpo.operationId, sessoes[papel]);
    assert.equal((await ler(papel, id)).estado, estadoEsperado);
    await verificarIntegro(id, estadoEsperado);
  }
  async function cadastrar(rotulo) {
    const { corpo: { processos } } = await chamar('GET', '/api/processos', { cookie: sessoes.coletor });
    assert.ok(processos.length > 0, 'nenhum processo: aplique as migrations (./custody.sh up)');
    const entrada = { processoId: processos[0].id, ...caso(rotulo), anexo: null };
    const resposta = await chamar('POST', '/api/vestigios', {
      corpo: { ...entrada, hashVestigio: calcularHashDoVestigio(entrada) }, cookie: sessoes.coletor,
    });
    assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
    await aguardarOperacao(resposta.corpo.operationId, sessoes.coletor);
    vestigios[rotulo] = { ...resposta.corpo.vestigio, lacre: entrada.lacre };
    await verificarIntegro(vestigios[rotulo].id, 'Coletado');
    return vestigios[rotulo];
  }

  test('admin e os três usuários entram (os ausentes são criados)', async () => {
    const admin = await entrar(loginAdmin, senhaAdmin);
    assert.equal(admin.usuario.deveTrocarSenha, false, 'troque a senha provisória do admin antes');
    sessoes.admin = admin.cookie;
    for (const papel of Object.keys(PAPEIS)) {
      const preparado = await prepararUsuario(papel);
      sessoes[papel] = preparado.cookie;
      usuarios[papel] = preparado.usuario;
      assert.equal(preparado.usuario.deveTrocarSenha, false, `${papel}: troque a senha provisória antes`);
      textosDeCaso.push(preparado.usuario.login);
    }
  });

  test('A) lacre errado no recebimento leva a CustodiaComprometida e o número digitado não é guardado', async () => {
    const a = await cadastrar('A');
    await evento('coletor', a.id, { tipo: 'transferir', destinoId: usuarios.central.id }, 'EmTransporte');
    await evento('central', a.id, { tipo: 'receber', lacreInformado: LACRE_ERRADO }, 'CustodiaComprometida');
    const [[linha]] = await pool.query('SELECT lacre_confere FROM movimentacao WHERE vestigio_id = ?', [a.id]);
    assert.equal(Boolean(linha.lacre_confere), false);
  });

  test('B) lacre certo, perícia, laudo, devolução à Central e Armazenado', async () => {
    const b = await cadastrar('B');
    await evento('coletor', b.id, { tipo: 'transferir', destinoId: usuarios.central.id }, 'EmTransporte');
    await evento('central', b.id, { tipo: 'receber', lacreInformado: b.lacre }, 'Recebido');
    await evento('central', b.id, { tipo: 'transferir', destinoId: usuarios.perito.id }, 'EmTransporte');
    await evento('perito', b.id, { tipo: 'receber', lacreInformado: b.lacre }, 'Recebido');
    await evento('perito', b.id, { tipo: 'iniciarPericia', justificativa: MOTIVO_DO_ROMPIMENTO }, 'EmPericia');
    const envio = await fetch(`${base}/api/anexos/${SHA_DO_LAUDO}`, {
      method: 'PUT', headers: { 'content-type': 'application/octet-stream', cookie: sessoes.perito }, body: PDF_DO_LAUDO,
    });
    assert.ok([200, 201].includes(envio.status), `envio do laudo: ${envio.status}`);
    const laudo = { nome: 'laudo-ensaio.pdf', tamanho: PDF_DO_LAUDO.length, sha256: SHA_DO_LAUDO };
    await evento('perito', b.id, { tipo: 'emitirLaudo', laudo }, 'Periciado');
    await evento('perito', b.id, { tipo: 'resselar', novoLacre: LACRE_NOVO }, 'Periciado');
    await evento('perito', b.id, { tipo: 'transferir', destinoId: usuarios.central.id }, 'EmTransporte');
    await evento('central', b.id, { tipo: 'receber', lacreInformado: LACRE_NOVO }, 'Recebido');
    await evento('central', b.id, { tipo: 'armazenar' }, 'Armazenado');
    const linha = (await chamar('GET', `/api/vestigios/${b.id}/linha-do-tempo`, { cookie: sessoes.admin })).corpo.eventos;
    assert.equal(linha.length, 11);
    assert.ok(linha.every((e) => e.confirmado));
  });

  test('C) a recusa volta ao estado anterior (RN19)', async () => {
    const c = await cadastrar('C');
    await evento('coletor', c.id, { tipo: 'transferir', destinoId: usuarios.central.id }, 'EmTransporte');
    await evento('central', c.id, { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: JUSTIFICATIVA }, 'Coletado');
    assert.equal((await ler('coletor', c.id)).responsavelId, usuarios.coletor.id);
  });

  test('o ledger guarda só identificadores e hashes (RN15): nenhum texto de caso, lacre digitado, justificativa, laudo ou login', async () => {
    for (const [rotulo, vestigio] of Object.entries(vestigios)) {
      const [[linha]] = await pool.query('SELECT agregado_id FROM registro_ledger WHERE vestigio_id = ? ORDER BY id LIMIT 1', [vestigio.id]);
      const ativo = await gateway.lerAtivo(linha.agregado_id);
      const historico = await gateway.historicoDoAtivo(linha.agregado_id);
      const operacoes = await Promise.all(historico.map((item) => gateway.obterOperacao(item.operationId)));
      const noLedger = JSON.stringify({ ativo, historico, operacoes });
      for (const proibido of textosDeCaso) assert.ok(!noLedger.includes(proibido), `${rotulo}: o ledger contém "${proibido}"`);
      console.log(`  vestígio ${vestigio.rotuloRE} (${rotulo}): assetRef ${linha.agregado_id}, estado ${ativo.estado}, seq ${ativo.seq}`);
    }
  });

  test('sessões encerradas', async () => {
    for (const cookie of Object.values(sessoes)) assert.equal((await chamar('DELETE', '/api/sessao', { cookie })).status, 204);
  });
});
