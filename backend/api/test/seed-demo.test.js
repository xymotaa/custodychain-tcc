// Autoria: Lucas Barros Mota (2026)
// Seeder de demonstração (scripts/seed-demo.js), testado OFFLINE sobre a PILHA REAL em processo (wallet, gateway e chaincode de
// verdade, banco em memória): nada aqui toca Fabric, MySQL ou ledger reais. O cliente HTTP é o mesmo do script, apontado para a
// API em processo; só o cadastro de procedimentos (SQL no script) tem uma porta em memória.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { comPilha } = require('../suporte-teste/cenarioDeVestigios');
const { SENHA_ADMIN } = require('../suporte-teste/falsos');
const { montarPlano, numeroCnjDoTjpa, imeiSintetico, LOGIN_DO_ADMIN } = require('../src/demo/planoDeDemonstracao');
const { descreverPlano, descreverContasReais, descreverRelatorio } = require('../src/demo/descricaoDoPlano');
const { criarClienteHttp, exigirCanalSeguro } = require('../src/demo/clienteHttp');
const { criarArquivoDeCredenciais, gerarSenhaAleatoria } = require('../src/demo/credenciais');
const { criarSemeador, coletarPaginas } = require('../src/demo/semeador');
const { validarContasReais, lerContasReais, ErroNoArquivoDeContasReais } = require('../src/demo/contasReais');
const { gerarPdfMinimo } = require('../src/demo/pdfMinimo');
const { catalogo } = require('../src/domain/atributos');
const { ESTADOS_DO_VESTIGIO } = require('../src/domain/estadosDoVestigio');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'seed-demo.js');
const SENHA_MINIMA_DA_DEMONSTRAÇÃO = 14;
const NOMES_DE_ARVORE_PROIBIDOS = ['Ipê', 'Aroeira', 'Jatobá', 'Buriti'];

const pastaTemporaria = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cctcc-seed-demo-'));

/** O administrador do harness vira "demo.admin" (a senha dele já é conhecida do teste): é o que o seed-admin faria na VPS. */
const prepararAdministrador = (api, credenciais) => {
  api.admin.login = LOGIN_DO_ADMIN;
  credenciais.definir(LOGIN_DO_ADMIN, { papel: 'Administrador', senha: SENHA_ADMIN });
};

const procedimentosEmMemoria = (api) => ({
  async garantir({ numero, nomeOperacao, tipo }) {
    const lista = api.banco.vestigios.processos;
    const existente = lista.find((p) => p.numero === numero);
    if (existente) return { id: existente.id, criado: false };
    const id = String(lista.length + 1);
    lista.push({ id, nomeOperacao, numero, tipo, situacao: 'ATIVO' }); // o INSERT do script grava ATIVO
    return { id, criado: true };
  },
});

function criarSemeadorDeTeste(api, credenciais, linhasDeLog, extras = {}) {
  const cliente = criarClienteHttp({
    urlBase: api.base, aoEsperar: () => api.drenar(), aoBater429: async () => api.avancar(61_000), prazoDaOperacaoMs: 30_000,
  });
  return criarSemeador({
    cliente, credenciais, procedimentos: procedimentosEmMemoria(api), registrar: (linha) => linhasDeLog.push(linha), ...extras,
  });
}

async function comSemeadura(corpo, { agoraDoPlano = (api) => new Date(api.relogio.agora) } = {}) {
  await comPilha({}, async (api) => {
    const pasta = pastaTemporaria();
    try {
      const credenciais = criarArquivoDeCredenciais(path.join(pasta, 'credenciais.txt'));
      prepararAdministrador(api, credenciais);
      const linhasDeLog = [];
      const semeador = criarSemeadorDeTeste(api, credenciais, linhasDeLog);
      await corpo({ api, credenciais, linhasDeLog, semeador, plano: montarPlano({ agora: agoraDoPlano(api) }), pasta });
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  });
}

const comoUsuario = async (api, credenciais, login) => {
  const resposta = await api.entrar(login, credenciais.obter(login).senha);
  assert.equal(resposta.status, 200, `login de ${login}`);
  return { cookie: api.cookieDe(resposta), usuario: resposta.corpo.usuario };
};

// ------------------------------------------------------------------------------------------------------------------ plano

test('plano: 9 procedimentos dos 4 tipos (2 de cada ou mais), sem nomes genéricos de árvore e com a marca de demonstração', () => {
  const { procedimentos } = montarPlano();
  assert.equal(procedimentos.length, 9);
  for (const tipo of ['INQUERITO', 'PROCESSO', 'PIC', 'NOTICIA_DE_FATO']) {
    assert.ok(procedimentos.filter((p) => p.tipo === tipo).length >= 2, `pelo menos 2 do tipo ${tipo}`);
  }
  for (const procedimento of procedimentos) {
    assert.match(procedimento.nomeOperacao, /^Operação .+ \(demonstração\)$/);
    assert.ok(!NOMES_DE_ARVORE_PROIBIDOS.some((nome) => procedimento.nomeOperacao.includes(nome)), procedimento.nomeOperacao);
    assert.ok(procedimento.numero.length <= 40 && procedimento.nomeOperacao.length <= 120 && procedimento.orgaoOrigem.length <= 80);
  }
  assert.equal(new Set(procedimentos.map((p) => p.numero)).size, procedimentos.length, 'números distintos');
});

test('plano: os processos judiciais usam número CNJ com dígito verificador válido, TJPA (8.14), ano 2026 e sequência improvável', () => {
  const judiciais = montarPlano().procedimentos.filter((p) => p.tipo === 'PROCESSO');
  assert.ok(judiciais.length >= 2);
  for (const { numero } of judiciais) {
    const partes = /^(\d{7})-(\d{2})\.(2026)\.8\.14\.(\d{4})$/.exec(numero);
    assert.ok(partes, `formato CNJ: ${numero}`);
    const [, sequencial, dv, ano, origem] = partes;
    assert.equal(BigInt(`${sequencial}${ano}814${origem}${dv}`) % 97n, 1n, `dígito verificador de ${numero}`);
    assert.ok(sequencial.startsWith('9'), 'sequência improvável, que não corresponde a processo real');
  }
  assert.equal(numeroCnjDoTjpa({ sequencial: 9000101, origem: '0028' }), judiciais[0].numero);
});

test('plano: os 12 tipos do catálogo, com atributos válidos, lacres distintos, coletas no passado e todos os estados cobertos', () => {
  const agora = new Date('2027-01-15T08:00:00.000Z');
  const { vestigios } = montarPlano({ agora });
  assert.deepEqual([...new Set(vestigios.map((v) => v.categoria))].sort(), catalogo.tipos.map((t) => t.categoria).sort());
  assert.equal(new Set(vestigios.map((v) => v.lacre)).size, vestigios.length, 'lacres distintos');
  assert.ok(vestigios.every((v) => v.lacre.startsWith('DEMO-') && v.lacre.length <= 40));
  assert.ok(vestigios.every((v) => new Date(v.dataHoraColeta) < agora), 'coletas passadas');
  assert.ok(vestigios.every((v) => v.descricao.includes('demonstração')));
  const estados = new Set(vestigios.map((v) => v.estadoFinal));
  for (const estado of Object.values(ESTADOS_DO_VESTIGIO).filter((e) => e !== ESTADOS_DO_VESTIGIO.RECONHECIDO)) {
    assert.ok(estados.has(estado), `estado coberto: ${estado}`);
  }
});

test('plano: só quem pode cadastra (Agente, Delegado, MP), Delegado e MP só enviam à Central, e há usuário sem vínculo de propósito', () => {
  const plano = montarPlano();
  assert.deepEqual([...new Set(plano.vestigios.map((v) => v.cadastrante))].sort(), ['demo.agente', 'demo.delegado', 'demo.mp']);
  for (const passo of plano.vestigios.flatMap((v) => v.passos).filter((p) => p.tipo === 'transferir' && ['demo.delegado', 'demo.mp'].includes(p.ator))) {
    assert.equal(passo.destino, 'demo.central');
  }
  assert.ok(plano.usuarios.every((u) => u.login.startsWith('demo.')));
  const semVinculo = plano.usuarios.filter((u) => u.semVinculo);
  assert.deepEqual(semVinculo.map((u) => u.login), ['demo.defesa-dpe']);
  assert.ok(!plano.vinculos.some((v) => v.login === 'demo.defesa-dpe'));
  const papeis = plano.usuarios.map((u) => `${u.perfil}/${u.cargo ?? '-'}/${u.instituicao ?? '-'}`).sort();
  assert.deepEqual(papeis, [
    'administrador/-/-', 'central/-/-', 'coletor/-/-', 'coletor/DELEGADO/-', 'externo/ADVOGADO/DPE', 'externo/ADVOGADO/OAB',
    'externo/JUIZ/-', 'externo/MINISTERIO_PUBLICO/-', 'perito/-/-',
  ]);
});

test('plano: remessas com motorista, placa Mercosul e rastreamento fictícios; IMEIs com dígito de Luhn', () => {
  const transferencias = montarPlano().vestigios.flatMap((v) => v.passos).filter((p) => p.tipo === 'transferir');
  assert.ok(transferencias.length > 0);
  const placas = transferencias.map((p) => p.transporte.placa);
  assert.equal(new Set(placas).size, placas.length, 'placas distintas');
  for (const { transporte } of transferencias) {
    assert.match(transporte.placa, /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/);
    assert.match(transporte.motorista, /Demonstração/);
    assert.match(transporte.codigoRastreamento, /^DEMO-TR-/);
  }
  const imei = imeiSintetico(310001);
  assert.match(imei, /^\d{15}$/);
  const luhn = [...imei].reverse().reduce((total, c, i) => total + (i % 2 === 1 ? (Number(c) * 2 > 9 ? Number(c) * 2 - 9 : Number(c) * 2) : Number(c)), 0);
  assert.equal(luhn % 10, 0);
});

test('PDF sintético: cabeçalho %PDF-1.4, xref apontando para o lugar certo e conteúdo diferente gera hash diferente', () => {
  const pdf = gerarPdfMinimo(['Laudo (teste)', 'linha 2']);
  const texto = pdf.toString('latin1');
  assert.ok(texto.startsWith('%PDF-1.4\n') && texto.endsWith('%%EOF\n'));
  const inicioDoXref = Number(/startxref\n(\d+)\n/.exec(texto)[1]);
  assert.equal(texto.slice(inicioDoXref, inicioDoXref + 4), 'xref');
  for (const [, posicao, numero] of texto.matchAll(/(\d{10}) 00000 n \n/g).map((m, i) => [m[0], Number(m[1]), i + 1])) {
    assert.ok(texto.slice(posicao).startsWith(`${numero} 0 obj`));
  }
  assert.notDeepEqual(gerarPdfMinimo(['a']), gerarPdfMinimo(['b']));
});

// ------------------------------------------------------------------------------------------------------- credenciais

test('credenciais: gravadas em 0600 (inclusive corrigindo arquivo antigo mais aberto), com troca atômica e leitura de volta', () => {
  const pasta = pastaTemporaria();
  try {
    const caminho = path.join(pasta, 'cred.txt');
    fs.writeFileSync(caminho, 'demo.x\tPapel\tsenha-antiga-0001\n', { mode: 0o644 });
    const arquivo = criarArquivoDeCredenciais(caminho);
    assert.equal(fs.statSync(caminho).mode & 0o777, 0o600, 'o modo do arquivo antigo é corrigido');
    arquivo.definir('demo.y', { papel: 'Outro', senha: 'senha-nova-00000001', anterior: 'senha-provisoria-001' });
    assert.equal(fs.statSync(caminho).mode & 0o777, 0o600);
    const relido = criarArquivoDeCredenciais(caminho);
    assert.deepEqual(relido.obter('demo.y'), { papel: 'Outro', senha: 'senha-nova-00000001', anterior: 'senha-provisoria-001' });
    relido.remover('demo.y');
    assert.equal(criarArquivoDeCredenciais(caminho).obter('demo.y'), null);
    assert.deepEqual(fs.readdirSync(pasta), ['cred.txt'], 'nenhum temporário sobra');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
  const geradas = new Set(Array.from({ length: 50 }, gerarSenhaAleatoria));
  assert.equal(geradas.size, 50);
  assert.ok([...geradas].every((senha) => senha.length >= SENHA_MINIMA_DA_DEMONSTRAÇÃO));
});

// ------------------------------------------------------------------------------------------------------------ simulação

test('--simular imprime o plano sem criar arquivo de credenciais nem exigir banco, API ou .env', () => {
  const pasta = pastaTemporaria();
  try {
    const caminho = path.join(pasta, 'nao-deve-existir.txt');
    const saida = execFileSync(process.execPath, [SCRIPT, '--simular', '--credenciais', caminho], {
      encoding: 'utf8', env: { PATH: process.env.PATH }, cwd: pasta,
    });
    assert.match(saida, /SIMULAÇÃO: nada é criado/);
    for (const trecho of ['Usuários (9)', 'Procedimentos (9)', 'Vestígios (16)', 'Por estado final:', 'demo.defesa-dpe']) assert.ok(saida.includes(trecho), trecho);
    assert.ok(!fs.existsSync(caminho));
    assert.deepEqual(fs.readdirSync(pasta), [], 'o --simular não grava nada');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('descreverPlano lista usuários, procedimentos, vínculos e cada roteiro até o estado final', () => {
  const linhas = descreverPlano(montarPlano());
  assert.ok(linhas.some((l) => l.startsWith('  V08 Material biológico') && l.endsWith('=> CustodiaComprometida')));
  assert.ok(linhas.some((l) => l.startsWith('Vínculos (24)')));
});

// ------------------------------------------------------------------------------------------------------ execução completa

test('execução completa: usuários prontos, vínculos, 12 tipos, todos os estados, laudo v2, destinação com recibo, recusas e revogações', async () => {
  await comSemeadura(async ({ api, credenciais, linhasDeLog, semeador, plano }) => {
    const relatorio = await semeador.semear(plano);
    assert.deepEqual(relatorio.estaExecucao.falhas, []);

    // usuários: todos ativos e prontos para login, com a senha provisória já trocada (aptos ao `medir:latencia`)
    assert.equal(relatorio.usuariosAtivos, 9);
    for (const { login } of plano.usuarios) {
      const { usuario } = await comoUsuario(api, credenciais, login);
      assert.equal(usuario.deveTrocarSenha, false, `${login} deve estar com a troca de senha concluída`);
    }
    assert.equal(relatorio.estaExecucao.usuarios.criados, 8);

    // 12 tipos e todos os estados
    assert.equal(Object.keys(relatorio.vestigiosPorTipo).length, 12);
    assert.equal(Object.values(relatorio.vestigiosPorTipo).reduce((a, b) => a + b, 0), 16);
    assert.deepEqual(relatorio.vestigiosPorEstado, {
      Periciado: 1, Armazenado: 5, EmPericia: 1, Descartado: 1, CustodiaComprometida: 1, Coletado: 4, Recebido: 2, EmTransporte: 1,
    });

    // procedimentos dos 4 tipos entraram pela porta de SQL; vínculos concedidos pela API
    assert.equal(relatorio.estaExecucao.procedimentos.criados, 9);
    assert.equal(relatorio.estaExecucao.vinculos.criados, 24);
    const admin = await comoUsuario(api, credenciais, LOGIN_DO_ADMIN);
    const usuarios = (await api.chamar('GET', '/api/usuarios', { cookie: admin.cookie })).corpo.usuarios;
    for (const [login, esperado] of [['demo.juiz', 9], ['demo.mp', 9], ['demo.delegado', 4], ['demo.defesa-oab', 2]]) {
      const { id } = usuarios.find((u) => u.login === login);
      const vinculos = (await api.chamar('GET', `/api/usuarios/${id}/vinculos`, { cookie: admin.cookie })).corpo.vinculos;
      assert.equal(vinculos.length, esperado, `vínculos de ${login}`);
      assert.ok(vinculos.every((v) => v.documento.sha256.length === 64 && v.validaAte && v.situacao === 'VIGENTE'), `${login}: documento com hash e validade`);
    }

    // sem nenhuma senha no que o seeder escreve
    const textoDoRelatorio = [...linhasDeLog, ...descreverRelatorio(relatorio), ...descreverPlano(plano), JSON.stringify(relatorio), ...api.logsDeErro].join('\n');
    for (const senha of credenciais.senhas()) assert.ok(!textoDoRelatorio.includes(senha), 'senha vazou para o relatório ou o log');
  });
});

test('execução completa: o que cada roteiro prova no ledger (laudo v2 em PDF, destinação executada com recibo, recusa, revogações, lacre)', async () => {
  await comSemeadura(async ({ api, credenciais, semeador, plano }) => {
    await semeador.semear(plano);
    const admin = await comoUsuario(api, credenciais, LOGIN_DO_ADMIN);
    const lista = (await api.chamar('GET', '/api/vestigios', { cookie: admin.cookie })).corpo.vestigios;
    const por = (chave) => lista.find((v) => v.lacre === plano.vestigios.find((p) => p.chave === chave).lacre || v.lacre === plano.vestigios.find((p) => p.chave === chave).lacreNovo);
    const eventos = async (chave) => (await api.chamar('GET', `/api/vestigios/${por(chave).id}/linha-do-tempo`, { cookie: admin.cookie })).corpo.eventos.map((e) => e.tipo);

    // Periciado com laudo em PDF e versão 2
    const laudos = (await api.chamar('GET', `/api/vestigios/${por('v01').id}/laudos`, { cookie: admin.cookie })).corpo.laudos;
    assert.deepEqual(laudos.map((l) => l.versao), [1, 2]);
    const baixado = await api.chamar('GET', `/api/vestigios/${por('v01').id}/laudos/2/arquivo`, { cookie: admin.cookie });
    assert.ok(baixado.bytes.toString('latin1').startsWith('%PDF-1.4'));

    // Descartado: determinado pelo Juiz, executado pela Central, com recibo
    const descartado = (await api.chamar('GET', `/api/vestigios/${por('v04').id}`, { cookie: admin.cookie })).corpo.vestigio;
    assert.equal(descartado.estado, 'Descartado');
    assert.equal(descartado.destinacao.situacao, 'EXECUTADA');
    assert.equal(descartado.destinacao.determinante.cargo, 'JUIZ');
    assert.ok(descartado.destinacao.recibo, 'recibo do encerramento');
    assert.equal(descartado.destinacao.executor.perfil, 'central');

    // determinações revogadas: pelo Juiz (a do Delegado e a própria) e pelo Delegado (a própria); o vestígio segue Armazenado
    for (const chave of ['v05', 'v06', 'v07']) {
      const lido = (await api.chamar('GET', `/api/vestigios/${por(chave).id}`, { cookie: admin.cookie })).corpo.vestigio;
      assert.equal(lido.estado, 'Armazenado');
      assert.equal(lido.destinacao, null, `${chave}: nenhuma determinação vigente`);
      assert.equal((await eventos(chave)).length, 6, `${chave}: cadastro + 5 atos`);
    }

    // remessa recusada (V10) e recusa por lacre divergente na entrada inicial (V11); ambas voltam ao custodiante e seguem a vida
    assert.equal(por('v10').estado, 'Recebido');
    assert.equal(por('v11').estado, 'Coletado');
    assert.equal((await eventos('v11')).length, 3);
    // custódia comprometida por lacre divergente DEPOIS da entrada inicial (V08), com a reselagem da perícia
    assert.equal(por('v08').estado, 'CustodiaComprometida');
    assert.equal(por('v08').lacreRompido, false);

    // integridade contra o ledger
    for (const { chave } of plano.vestigios) {
      const integridade = (await api.chamar('GET', `/api/vestigios/${por(chave).id}/integridade`, { cookie: admin.cookie })).corpo;
      assert.equal(integridade.integro, true, `${chave}: ${JSON.stringify(integridade.divergencias)}`);
    }
  });
});

test('escopo por vínculo: o usuário sem vínculo de propósito (demo.defesa-dpe) recebe 404 e lista vazia; a defesa vinculada vê só os seus procedimentos', async () => {
  await comSemeadura(async ({ api, credenciais, semeador, plano }) => {
    await semeador.semear(plano);
    const admin = await comoUsuario(api, credenciais, LOGIN_DO_ADMIN);
    const lista = (await api.chamar('GET', '/api/vestigios', { cookie: admin.cookie })).corpo.vestigios;
    const dpe = await comoUsuario(api, credenciais, 'demo.defesa-dpe');
    assert.deepEqual((await api.chamar('GET', '/api/processos', { cookie: dpe.cookie })).corpo.processos, []);
    assert.deepEqual((await api.chamar('GET', '/api/vestigios', { cookie: dpe.cookie })).corpo.vestigios, []);
    assert.equal((await api.chamar('GET', `/api/vestigios/${lista[0].id}`, { cookie: dpe.cookie })).status, 404);

    const oab = await comoUsuario(api, credenciais, 'demo.defesa-oab');
    const nomes = (await api.chamar('GET', '/api/processos', { cookie: oab.cookie })).corpo.processos.map((p) => p.nomeOperacao).sort();
    assert.deepEqual(nomes, ['Operação Cofre Aberto (demonstração)', 'Operação Maré Alta (demonstração)']);
  });
});

test('senhas: todas com 14 ou mais caracteres, distintas entre si, em arquivo 0600, e nenhuma "senha anterior" pendente sobra no arquivo', async () => {
  await comSemeadura(async ({ credenciais, semeador, plano }) => {
    await semeador.semear(plano);
    const senhas = credenciais.senhas();
    assert.equal(senhas.length, 9, 'uma senha por usuário e nenhuma "anterior" pendente');
    assert.equal(new Set(senhas).size, senhas.length, 'senhas diferentes entre si');
    for (const login of credenciais.logins().filter((l) => l !== LOGIN_DO_ADMIN)) {
      assert.ok(credenciais.obter(login).senha.length >= SENHA_MINIMA_DA_DEMONSTRAÇÃO, login);
      assert.equal(credenciais.obter(login).anterior, undefined);
    }
    assert.equal(fs.statSync(credenciais.caminho).mode & 0o777, 0o600);
    const conteudo = fs.readFileSync(credenciais.caminho, 'utf8');
    assert.equal(conteudo.split('\n').filter((l) => l.startsWith('demo.')).length, 9);
  });
});

// ------------------------------------------------------------------------------------------------------- idempotência

test('segunda execução: nada é duplicado, nada é regravado e o relatório diz o que já existia', async () => {
  await comSemeadura(async ({ api, credenciais, semeador, plano, linhasDeLog }) => {
    await semeador.semear(plano);
    const operacoesAntes = api.banco.ledger.linhas.length;
    const credenciaisAntes = fs.readFileSync(credenciais.caminho, 'utf8');
    const vestigiosAntes = api.banco.vestigios.linhas.length;

    const linhasDaSegunda = [];
    const segunda = await criarSemeadorDeTeste(api, criarArquivoDeCredenciais(credenciais.caminho), linhasDaSegunda).semear(plano);
    assert.deepEqual(segunda.estaExecucao.falhas, []);
    assert.deepEqual(segunda.estaExecucao.usuarios, { criados: 0, existentes: 8, retomados: 0 });
    assert.deepEqual(segunda.estaExecucao.procedimentos, { criados: 0, existentes: 9, retomados: 0 });
    assert.deepEqual(segunda.estaExecucao.vinculos, { criados: 0, existentes: 24, retomados: 0 });
    assert.deepEqual(segunda.estaExecucao.vestigios, { criados: 0, existentes: 16, retomados: 0 });
    assert.equal(segunda.estaExecucao.operacoes.confirmadas, 0, 'nenhuma operação nova');
    assert.equal(api.banco.ledger.linhas.length, operacoesAntes);
    assert.equal(api.banco.vestigios.linhas.length, vestigiosAntes);
    assert.equal(fs.readFileSync(credenciais.caminho, 'utf8'), credenciaisAntes, 'as senhas não mudam');
    assert.ok(linhasDaSegunda.some((l) => l.includes('já existia')));
    assert.ok(linhasDeLog.length > 0);
  });
});

test('retomada: um roteiro interrompido continua do último evento confirmado, sem repetir passo nem duplicar vestígio', async () => {
  await comSemeadura(async ({ api, credenciais, semeador, plano }) => {
    const v01 = plano.vestigios.find((v) => v.chave === 'v01');
    const parcial = { ...plano, vestigios: [{ ...v01, passos: v01.passos.slice(0, 2), estadoFinal: ESTADOS_DO_VESTIGIO.RECEBIDO }] };
    const primeira = await semeador.semear(parcial);
    assert.equal(primeira.estaExecucao.vestigios.criados, 1);

    const segunda = await criarSemeadorDeTeste(api, criarArquivoDeCredenciais(credenciais.caminho), []).semear({ ...plano, vestigios: [v01] });
    assert.deepEqual(segunda.estaExecucao.falhas, []);
    assert.deepEqual(segunda.estaExecucao.vestigios, { criados: 0, existentes: 0, retomados: 1 });
    assert.equal(api.banco.vestigios.linhas.filter((v) => v.lacres.some((l) => l.numero === v01.lacre)).length, 1);
    assert.equal(segunda.vestigiosPorEstado.Periciado, 1);
  });
});

test('falha isolada: um roteiro que falha entra no relatório e não impede os demais', async () => {
  await comSemeadura(async ({ semeador, plano }) => {
    const v09 = plano.vestigios.find((v) => v.chave === 'v09');
    const quebrado = { ...v09, chave: 'v99', lacre: 'DEMO-V99', lacreNovo: 'DEMO-V99-R', procedimento: 'procedimento-que-nao-existe' };
    const relatorio = await semeador.semear({ ...plano, vestigios: [quebrado, v09] });
    assert.equal(relatorio.estaExecucao.falhas.length, 1);
    assert.match(relatorio.estaExecucao.falhas[0].rotulo, /v99/);
    assert.equal(relatorio.estaExecucao.vestigios.criados, 1, 'o roteiro seguinte rodou');
  });
});

test('administrador: sem estar no arquivo e sem --criar-admin a semeadura para com mensagem clara; com --criar-admin grava a senha ANTES e chama o seed-admin só com login, nome e senha', async () => {
  await comPilha({}, async (api) => {
    const pasta = pastaTemporaria();
    try {
      const credenciais = criarArquivoDeCredenciais(path.join(pasta, 'cred.txt'));
      const plano = { ...montarPlano({ agora: new Date(api.relogio.agora) }), vestigios: [] };
      await assert.rejects(criarSemeadorDeTeste(api, credenciais, []).semear(plano), /não está no arquivo de credenciais/);
      assert.equal(credenciais.obter(LOGIN_DO_ADMIN), null, 'nada foi gravado');

      const chamadas = [];
      let primeira = true;
      // O admin do harness já existe com SENHA_ADMIN: o gerador a devolve uma única vez, como o seed-admin usaria a senha gerada.
      const gerarSenha = () => { if (primeira) { primeira = false; return SENHA_ADMIN; } return gerarSenhaAleatoria(); };
      const criarAdministrador = async (dados) => {
        chamadas.push(Object.keys(dados).sort());
        assert.equal(credenciais.obter(LOGIN_DO_ADMIN).senha, dados.senha, 'a senha já estava no arquivo quando o seed-admin foi chamado');
        api.admin.login = dados.login; // o que o seed-admin faria: o administrador passa a existir com este login
      };
      const relatorio = await criarSemeadorDeTeste(api, credenciais, [], { gerarSenha, criarAdministrador }).semear(plano);
      assert.deepEqual(chamadas, [['login', 'nome', 'senha']]);
      assert.equal(relatorio.usuariosAtivos, 9);
      assert.deepEqual(relatorio.estaExecucao.falhas, []);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  });
});

test('canal: http só é aceito em endereço local; fora dele (ou sem https) o cliente recusa antes de enviar qualquer senha', () => {
  for (const url of ['http://127.0.0.1:3020', 'http://localhost:3020', 'https://demo.exemplo.org']) assert.doesNotThrow(() => exigirCanalSeguro(url), url);
  assert.throws(() => criarClienteHttp({ urlBase: 'http://203.0.113.10:3020' }), /texto puro/);
});

test('credenciais: um temporário velho (com modo aberto) deixado por uma queda não é reaproveitado', () => {
  const pasta = pastaTemporaria();
  try {
    const caminho = path.join(pasta, 'cred.txt');
    fs.writeFileSync(`${caminho}.${process.pid}.tmp`, 'lixo', { mode: 0o666 });
    criarArquivoDeCredenciais(caminho).definir('demo.z', { papel: 'P', senha: 'senha-qualquer-0001' });
    assert.equal(fs.statSync(caminho).mode & 0o777, 0o600);
    assert.deepEqual(fs.readdirSync(pasta), ['cred.txt']);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------------------------------------------- contas reais (--reais)

const NOME_DO_AUTOR = 'Ana Exemplo Souza';
const NOME_DO_COAUTOR = 'Bruno Exemplo Lima';
const NOME_DO_ORIENTADOR = 'Carla Exemplo Rocha';
const NOME_DO_COORIENTADOR = 'Davi Exemplo Alves';
const NOMES_FICTICIOS_DAS_PESSOAS = [NOME_DO_AUTOR, NOME_DO_COAUTOR, NOME_DO_ORIENTADOR, NOME_DO_COORIENTADOR];
const SENHA_DEFINITIVA_DA_PESSOA = 'Senha-Definitiva-Da-Pessoa-9';
const ARQUIVO_DE_CONTAS_REAIS = [
  { login: 'ana.exemplo', nome: NOME_DO_AUTOR },
  { login: 'bruno.exemplo', nome: NOME_DO_COAUTOR, perfil: 'EXTERNO', cargo: 'JUIZ' },
  { login: 'carla.exemplo', nome: NOME_DO_ORIENTADOR, perfil: 'COLETOR', cargo: 'DELEGADO' },
  { login: 'davi.exemplo', nome: NOME_DO_COORIENTADOR, perfil: 'PERITO' },
];

const planoSemVestigios = (api) => ({ ...montarPlano({ agora: new Date(api.relogio.agora) }), procedimentos: [], vinculos: [], vestigios: [] });
const contasReaisDeTeste = (lista = ARQUIVO_DE_CONTAS_REAIS) => validarContasReais(lista);
const problemasDe = (lista) => { try { validarContasReais(lista); } catch (erro) { return erro.problemas; } return []; };
const semNenhumDestes = (texto, trechos, rotulo) => { for (const trecho of trechos) assert.ok(!texto.includes(trecho), `${rotulo}: vazou "${trecho}"`); };

/** O que a pessoa faz no primeiro acesso: entra com a provisória e define a própria senha (fluxo TrocaSenhaObrigatoria). */
async function definirASenhaComoAPessoa(api, login, senhaProvisoria) {
  const entrada = await api.entrar(login, senhaProvisoria);
  assert.equal(entrada.status, 200);
  const troca = await api.chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: senhaProvisoria, novaSenha: SENHA_DEFINITIVA_DA_PESSOA }, cookie: api.cookieDe(entrada) });
  assert.equal(troca.status, 202, JSON.stringify(troca.corpo));
  await api.drenar();
  const nova = await api.entrar(login, SENHA_DEFINITIVA_DA_PESSOA);
  assert.equal(nova.status, 200);
  return api.cookieDe(nova);
}

test('contas reais, arquivo: perfil padrão ADMIN, CENTRAL aceito, vínculo exigido só de EXTERNO e Delegado', () => {
  const contas = contasReaisDeTeste([...ARQUIVO_DE_CONTAS_REAIS, { login: 'edu.exemplo', nome: 'Edu Exemplo', perfil: 'central' }]);
  assert.deepEqual(contas.map((c) => [c.login, c.perfil, c.cargo, c.precisaDeVinculo]), [
    ['ana.exemplo', 'administrador', null, false], ['bruno.exemplo', 'externo', 'JUIZ', true], ['carla.exemplo', 'coletor', 'DELEGADO', true],
    ['davi.exemplo', 'perito', null, false], ['edu.exemplo', 'central', null, false],
  ]);
});

test('contas reais, arquivo: rejeita demo.*, login fora do padrão, duplicado, perfil e cargo inválidos, campo desconhecido, nome vazio ou com tabulação', () => {
  const casos = [
    [{ login: 'demo.ana', nome: 'Ana' }, /reservado às contas fictícias/],
    [{ login: 'Ana.Maiuscula', nome: 'Ana' }, /login deve ter 3 a 60/],
    [{ login: 'ana.x', nome: 'Ana', perfil: 'SUPERUSUARIO' }, /perfil inválido/],
    [{ login: 'ana.x', nome: 'Ana', perfil: 'PERITO', cargo: 'JUIZ' }, /não tem cargo/],
    [{ login: 'ana.x', nome: 'Ana', perfil: 'EXTERNO' }, /Informe o cargo/],
    [{ login: 'ana.x', nome: 'Ana', perfil: 'COLETOR', cargo: 'JUIZ' }, /único cargo do agente coletor/],
    [{ login: 'ana.x', nome: 'Ana', senha: 'nao-no-arquivo' }, /campos além de/],
    [{ login: 'ana.x', nome: '   ' }, /nome deve ter/],
    [{ login: 'ana.x', nome: 'Ana\tSouza' }, /tabulação/],
    ['texto solto', /não é um objeto/],
  ];
  for (const [entrada, esperado] of casos) assert.match(problemasDe([entrada]).join('\n'), esperado, JSON.stringify(entrada));
  assert.match(problemasDe([{ login: 'ana.x', nome: 'A' }, { login: 'ana.x', nome: 'B' }]).join('\n'), /entrada 2: login repetido \(já usado na entrada 1\)/);
  assert.match(problemasDe([]).join('\n'), /lista não vazia/);
  assert.match(problemasDe({ login: 'ana.x' }).join('\n'), /lista não vazia/);
});

test('contas reais, arquivo: as mensagens de erro nunca repetem nomes, e JSON malformado ou ilegível não ecoa o conteúdo', () => {
  const pasta = pastaTemporaria();
  try {
    const mensagens = problemasDe([{ login: 'demo.ana', nome: NOME_DO_AUTOR }, { login: 'x', nome: NOME_DO_COAUTOR, perfil: NOME_DO_ORIENTADOR }]).join('\n');
    semNenhumDestes(mensagens, NOMES_FICTICIOS_DAS_PESSOAS, 'mensagens de validação');
    const malformado = path.join(pasta, 'malformado.json');
    fs.writeFileSync(malformado, `[{"login": "ana.x", "nome": "${NOME_DO_AUTOR}" "perfil"`);
    assert.throws(() => lerContasReais(malformado), (erro) => erro instanceof ErroNoArquivoDeContasReais && !erro.message.includes(NOME_DO_AUTOR) && /JSON válido/.test(erro.message));
    assert.throws(() => lerContasReais(path.join(pasta, 'nao-existe.json')), /não foi possível ler o arquivo \(ENOENT\)/);
    const valido = path.join(pasta, 'valido.json');
    fs.writeFileSync(valido, JSON.stringify(ARQUIVO_DE_CONTAS_REAIS));
    assert.equal(lerContasReais(valido).length, 4);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('--simular --reais valida antes de tudo: arquivo inválido sai com erro sem nome real; válido lista só logins e perfis', () => {
  const pasta = pastaTemporaria();
  try {
    const invalido = path.join(pasta, 'invalido.json');
    fs.writeFileSync(invalido, JSON.stringify([{ login: 'demo.ana', nome: NOME_DO_AUTOR }]));
    const executar = (arquivo, ...extras) => execFileSync(process.execPath, [SCRIPT, '--simular', '--reais', arquivo, ...extras], { encoding: 'utf8', env: { PATH: process.env.PATH }, cwd: pasta, stdio: ['ignore', 'pipe', 'pipe'] });
    assert.throws(() => executar(invalido), (erro) => /reservado às contas fictícias/.test(erro.stderr) && !erro.stderr.includes(NOME_DO_AUTOR) && !erro.stdout.includes(NOME_DO_AUTOR));

    const valido = path.join(pasta, 'valido.json');
    fs.writeFileSync(valido, JSON.stringify(ARQUIVO_DE_CONTAS_REAIS));
    const saida = executar(valido);
    assert.match(saida, /Contas reais \(4\).*ana\.exemplo \(ADMIN\).*bruno\.exemplo \(EXTERNO\/JUIZ\)/);
    assert.match(saida, /precisam de vínculo concedido pelo admin \(T-10\): bruno\.exemplo, carla\.exemplo/);
    semNenhumDestes(saida, NOMES_FICTICIOS_DAS_PESSOAS, 'saída do --simular');
    assert.deepEqual(fs.readdirSync(pasta).sort(), ['invalido.json', 'valido.json'], 'o --simular não grava nada');
    assert.ok(descreverContasReais(lerContasReais(valido)).length === 2);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('contas reais: criadas pelo admin com senha PROVISÓRIA só no arquivo 0600 (seção própria), e a troca NÃO é concluída pelo seeder', async () => {
  await comSemeadura(async ({ api, credenciais, linhasDeLog, semeador }) => {
    const relatorio = await semeador.semear(planoSemVestigios(api), contasReaisDeTeste());
    assert.deepEqual(relatorio.estaExecucao.falhas, []);
    assert.deepEqual(relatorio.estaExecucao.contasReais, { criados: 4, existentes: 0, retomados: 0 });

    const usuarios = (await api.chamar('GET', '/api/usuarios', { cookie: (await comoUsuario(api, credenciais, LOGIN_DO_ADMIN)).cookie })).corpo.usuarios;
    assert.deepEqual(usuarios.filter((u) => !u.login.startsWith('demo.')).map((u) => [u.login, u.perfil, u.cargo ?? null, u.situacao]), [
      ['ana.exemplo', 'administrador', null, 'ATIVO'], ['bruno.exemplo', 'externo', 'JUIZ', 'ATIVO'],
      ['carla.exemplo', 'coletor', 'DELEGADO', 'ATIVO'], ['davi.exemplo', 'perito', null, 'ATIVO'],
    ]);

    // senha provisória: aleatória, >= 14 caracteres, distinta, só no arquivo 0600, em seção rotulada, com a nota de que ninguém a trocou
    const conteudo = fs.readFileSync(credenciais.caminho, 'utf8');
    assert.equal(fs.statSync(credenciais.caminho).mode & 0o777, 0o600);
    assert.match(conteudo, /# == CONTAS REAIS: senha PROVISÓRIA/);
    const secaoReal = conteudo.slice(conteudo.indexOf('# == CONTAS REAIS'));
    const provisorias = ARQUIVO_DE_CONTAS_REAIS.map(({ login }) => credenciais.obterProvisoria(login));
    assert.equal(new Set(provisorias.map((p) => p.senha)).size, 4);
    for (const { login, nome, perfil } of ARQUIVO_DE_CONTAS_REAIS.map((c) => ({ ...c, perfil: c.perfil ?? 'ADMIN' }))) {
      const entrada = credenciais.obterProvisoria(login);
      assert.ok(entrada.senha.length >= SENHA_MINIMA_DA_DEMONSTRAÇÃO, login);
      assert.deepEqual(secaoReal.split('\n').find((l) => l.startsWith(`${login}\t`)).split('\t'), [login, perfil, nome, entrada.senha]);
      assert.equal(credenciais.obter(login), null, 'não entra na seção das contas de demonstração');
    }

    // o seeder não trocou nada: a provisória ainda abre a conta, que cai no fluxo de troca obrigatória
    for (const { login } of ARQUIVO_DE_CONTAS_REAIS) {
      const entrada = await api.entrar(login, credenciais.obterProvisoria(login).senha);
      assert.equal(entrada.status, 200, login);
      assert.equal(entrada.corpo.usuario.deveTrocarSenha, true, `${login} deve trocar a senha no primeiro acesso`);
      const bloqueada = await api.chamar('GET', '/api/vestigios', { cookie: api.cookieDe(entrada) });
      assert.equal(bloqueada.status, 403);
      assert.equal(bloqueada.corpo.codigo, 'TROCA_SENHA_OBRIGATORIA');
    }
    assert.ok(linhasDeLog.some((l) => l.includes('ana.exemplo') && l.includes('criada')));
  });
});

test('contas reais: ADMIN tem visão global sem vínculo; os demais sujeitos a vínculo ficam sem ver nada até o admin conceder, e o relatório os lista', async () => {
  await comSemeadura(async ({ api, credenciais, semeador }) => {
    const v09 = montarPlano({ agora: new Date(api.relogio.agora) }).vestigios.find((v) => v.chave === 'v09');
    const plano = { ...montarPlano({ agora: new Date(api.relogio.agora) }), vinculos: [], vestigios: [v09] };
    const relatorio = await semeador.semear(plano, contasReaisDeTeste());
    assert.deepEqual(relatorio.estaExecucao.falhas, []);
    assert.deepEqual(relatorio.contasReais.filter((c) => c.precisaDeVinculo).map((c) => c.login), ['bruno.exemplo', 'carla.exemplo']);

    const ver = async (login) => {
      const cookie = await definirASenhaComoAPessoa(api, login, credenciais.obterProvisoria(login).senha);
      return {
        vestigios: (await api.chamar('GET', '/api/vestigios', { cookie })).corpo.vestigios.length,
        processos: (await api.chamar('GET', '/api/processos', { cookie })).corpo.processos.length,
      };
    };
    const global = await ver('ana.exemplo');
    assert.equal(global.vestigios, 1, 'ADMIN: visão global');
    assert.ok(global.processos >= 9, 'ADMIN vê todos os procedimentos');
    assert.deepEqual(await ver('davi.exemplo'), global, 'Perito: visão global');
    assert.deepEqual(await ver('bruno.exemplo'), { vestigios: 0, processos: 0 }, 'Magistrado sem vínculo');
    assert.deepEqual(await ver('carla.exemplo'), { vestigios: 0, processos: 0 }, 'Delegado sem vínculo');
  });
});

test('contas reais, idempotência: segunda execução não recria, não regera nem toca a senha provisória, nem a de quem já definiu a sua', async () => {
  await comSemeadura(async ({ api, credenciais, semeador, linhasDeLog }) => {
    const plano = planoSemVestigios(api);
    await semeador.semear(plano, contasReaisDeTeste());
    await definirASenhaComoAPessoa(api, 'ana.exemplo', credenciais.obterProvisoria('ana.exemplo').senha); // a Ana já fez o primeiro acesso
    const operacoesAntes = api.banco.ledger.linhas.length;
    const arquivoAntes = fs.readFileSync(credenciais.caminho, 'utf8');
    const linhasDaSegunda = [];

    const segunda = await criarSemeadorDeTeste(api, criarArquivoDeCredenciais(credenciais.caminho), linhasDaSegunda).semear(plano, contasReaisDeTeste());
    assert.deepEqual(segunda.estaExecucao.falhas, []);
    assert.deepEqual(segunda.estaExecucao.contasReais, { criados: 0, existentes: 4, retomados: 0 });
    assert.deepEqual(segunda.contasReais.map((c) => c.situacao), ['existente', 'existente', 'existente', 'existente']);
    assert.equal(api.banco.ledger.linhas.length, operacoesAntes, 'nenhuma operação nova');
    assert.equal(fs.readFileSync(credenciais.caminho, 'utf8'), arquivoAntes, 'as senhas provisórias não foram regeradas nem alteradas');
    assert.equal(linhasDaSegunda.filter((l) => l.includes('conta real') && l.endsWith('já existia')).length, 4);
    // quem não trocou segue entrando com a provisória original
    const bruno = await api.entrar('bruno.exemplo', credenciais.obterProvisoria('bruno.exemplo').senha);
    assert.equal(bruno.corpo.usuario.deveTrocarSenha, true);
    assert.ok(linhasDeLog.length > 0);
  });
});

test('contas reais: login já existente com outro perfil é falha do relatório e nada é alterado', async () => {
  await comSemeadura(async ({ api, credenciais, semeador }) => {
    const plano = planoSemVestigios(api);
    await semeador.semear(plano, contasReaisDeTeste([{ login: 'davi.exemplo', nome: NOME_DO_COORIENTADOR, perfil: 'PERITO' }]));
    const arquivoAntes = fs.readFileSync(credenciais.caminho, 'utf8');
    const relatorio = await criarSemeadorDeTeste(api, criarArquivoDeCredenciais(credenciais.caminho), []).semear(plano, contasReaisDeTeste([{ login: 'davi.exemplo', nome: NOME_DO_COORIENTADOR }]));
    assert.equal(relatorio.estaExecucao.falhas.length, 1);
    assert.match(relatorio.estaExecucao.falhas[0].motivo, /já existe com outro perfil ou cargo/);
    assert.deepEqual(relatorio.estaExecucao.contasReais, { criados: 0, existentes: 0, retomados: 0 });
    assert.deepEqual(relatorio.contasReais, []);
    assert.equal(fs.readFileSync(credenciais.caminho, 'utf8'), arquivoAntes);
  });
});

test('contas reais: nenhum nome nem senha em log, relatório (texto e JSON), plano ou log de erro da API; o relatório traz só logins', async () => {
  await comSemeadura(async ({ api, credenciais, linhasDeLog, semeador }) => {
    const plano = planoSemVestigios(api);
    const contas = contasReaisDeTeste();
    const relatorio = await semeador.semear(plano, contas);
    await criarSemeadorDeTeste(api, criarArquivoDeCredenciais(credenciais.caminho), linhasDeLog).semear(plano, contas);

    const textoDoRelatorio = [...linhasDeLog, ...descreverRelatorio(relatorio), ...descreverContasReais(contas), JSON.stringify(relatorio), ...api.logsDeErro].join('\n');
    semNenhumDestes(textoDoRelatorio, credenciais.senhas(), 'senha');
    semNenhumDestes(textoDoRelatorio, NOMES_FICTICIOS_DAS_PESSOAS, 'nome');
    for (const { login } of ARQUIVO_DE_CONTAS_REAIS) assert.ok(textoDoRelatorio.includes(login), `o relatório cita o login ${login}`);
    assert.match(descreverRelatorio(relatorio).join('\n'), /contas reais: 4 criado\(s\), 0 retomado\(s\), 0 já existia\(m\) \(planejadas 4\)/);
    assert.deepEqual(Object.keys(relatorio.contasReais[0]).sort(), ['login', 'perfil', 'precisaDeVinculo', 'situacao']);
  });
});

test('contas reais, credenciais: a seção rotulada sobrevive a releitura e a regravações, e as contas de demonstração ficam intactas', () => {
  const pasta = pastaTemporaria();
  try {
    const caminho = path.join(pasta, 'cred.txt');
    const arquivo = criarArquivoDeCredenciais(caminho);
    arquivo.definir('demo.x', { papel: 'Papel', senha: 'senha-demo-0000001' });
    arquivo.definirProvisoria('ana.exemplo', { perfil: 'ADMIN', nome: NOME_DO_AUTOR, senha: 'provisoria-aleatoria-01' });
    arquivo.definir('demo.y', { papel: 'Papel', senha: 'senha-demo-0000002' });
    assert.equal(fs.statSync(caminho).mode & 0o777, 0o600);
    const relido = criarArquivoDeCredenciais(caminho);
    assert.deepEqual(relido.obterProvisoria('ana.exemplo'), { perfil: 'ADMIN', nome: NOME_DO_AUTOR, senha: 'provisoria-aleatoria-01' });
    assert.deepEqual(relido.logins(), ['demo.x', 'demo.y']);
    assert.equal(relido.obter('ana.exemplo'), null);
    relido.removerProvisoria('ana.exemplo');
    assert.ok(!fs.readFileSync(caminho, 'utf8').includes('CONTAS REAIS'), 'sem contas reais não há seção');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('as listas paginadas da API são lidas por inteiro, página a página, até o total (e param numa página vazia)', async () => {
  const todos = Array.from({ length: 250 }, (_, i) => ({ id: String(i + 1) }));
  const paginasPedidas = [];
  const pagina = async (n) => { paginasPedidas.push(n); return { corpo: { vestigios: todos.slice((n - 1) * 100, n * 100), total: todos.length } }; };
  assert.deepEqual((await coletarPaginas(pagina, 'vestigios')).map((v) => v.id), todos.map((v) => v.id));
  assert.deepEqual(paginasPedidas, [1, 2, 3]);
  const vazia = async () => ({ corpo: { usuarios: [], total: 5 } });
  assert.deepEqual(await coletarPaginas(vazia, 'usuarios'), [], 'uma página vazia encerra a leitura mesmo que o total prometa mais');
});
