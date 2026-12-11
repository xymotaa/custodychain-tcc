// Autoria: Lucas Barros Mota (2026)
// As consultas paginadas pela API (revisão do Rodrigo, R-01, R-03, R-05): GET /api/vestigios, /api/arquivo, /api/painel, /api/movimentacoes,
// /api/processos, /api/usuarios e /api/meus-vinculos. Pilha real em processo, só rotas HTTP. Cobre o contrato (consultas.json): 400 por parâmetro
// inválido, filtros e ordenação, "eu" resolvido pela sessão, escopo de vínculo na página e na contagem (RN22) e UMA gravação CONSULTA_EXTERNA por chamada.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PROCESSO_IPE, PROCESSO_JATOBA, comElencoDeAcesso, cadastrarEm, armazenarEm, get, enviar, executar,
} = require('../suporte-teste/elencoDeAcesso');
const { cadastrarColetado } = require('../suporte-teste/elencoDeCustodia');
const { LACRE } = require('../suporte-teste/cenarioDeVestigios');

const LACRE_ERRADO = 'LAC-ERRADO-99';
const REQUISICAO_INVALIDA = [400, 'REQUISICAO_INVALIDA'];

/**
 * Cinco vestígios: um Coletado no Ipê (com a agente), um Armazenado no Ipê, um Coletado no Jatobá, um em trânsito para a Central (Ipê) e um em
 * CustodiaComprometida com o Perito (Ipê, lacre errado na segunda entrega). 7 remessas confirmadas no ledger.
 */
async function cenarioDeConsultas({ api, elenco }) {
  const { cookies } = elenco;
  const coletado = await cadastrarEm(api, elenco, PROCESSO_IPE);
  const armazenado = await armazenarEm({ api, elenco }, PROCESSO_IPE);
  const noJatoba = await cadastrarEm(api, elenco, PROCESSO_JATOBA);
  const emTransito = await cadastrarEm(api, elenco, PROCESSO_IPE);
  await executar(api, cookies.agente, emTransito, { tipo: 'transferir', destinoId: elenco.id('central') });
  const comprometido = await cadastrarColetado(api, cookies.agente, { processoId: PROCESSO_IPE, lacre: LACRE });
  await executar(api, cookies.agente, comprometido, { tipo: 'transferir', destinoId: elenco.id('central') });
  await executar(api, cookies.central, comprometido, { tipo: 'receber', lacreInformado: LACRE });
  await executar(api, cookies.central, comprometido, { tipo: 'transferir', destinoId: elenco.id('perito') });
  await executar(api, cookies.perito, comprometido, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
  return { coletado, armazenado, noJatoba, emTransito, comprometido };
}

const lista = async (api, cookie, caminho) => (await get(api, cookie, caminho)).corpo;
const idsDe = (corpo) => corpo.vestigios.map((v) => v.id);

test('GET /api/vestigios: forma da resposta, campos novos (procedimento, marca, nomes da remessa) e nenhum pseudônimo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const c = await cenarioDeConsultas({ api, elenco });
    const corpo = await lista(api, elenco.cookies.administrador, '/api/vestigios');
    assert.deepEqual([corpo.total, corpo.pagina, corpo.limite, corpo.vestigios.length], [5, 1, 20, 5]);
    assert.deepEqual(idsDe(corpo), [c.coletado, c.armazenado, c.noJatoba, c.emTransito, c.comprometido], 'padrão: cadastro crescente');
    const doJatoba = corpo.vestigios.find((v) => v.id === c.noJatoba);
    assert.deepEqual(
      [doJatoba.procedimentoNumero, doJatoba.procedimentoNome, doJatoba.procedimentoTipo, doJatoba.custodiaComprometida],
      ['SINTETICO-0002', 'Caso Jatobá', 'PROCESSO', false],
    );
    assert.equal(corpo.vestigios.find((v) => v.id === c.comprometido).custodiaComprometida, true);
    const transito = corpo.vestigios.find((v) => v.id === c.emTransito).transferencia;
    assert.deepEqual([transito.origemNome, transito.destinoNome], ['Aline Agente', 'Carlos Central']);
    assert.ok(!JSON.stringify(corpo).includes('pseudonimo'));

    const detalhe = (await get(api, elenco.cookies.administrador, `/api/vestigios/${c.emTransito}`)).corpo.vestigio;
    assert.deepEqual([detalhe.procedimentoNumero, detalhe.procedimentoNome, detalhe.custodiaComprometida, detalhe.transferencia.destinoNome], ['SINTETICO-0001', 'Caso Ipê', false, 'Carlos Central']);
    assert.ok(!('pseudonimo' in detalhe));
  });
});

test('GET /api/vestigios: filtros, ordenação, página e "eu" resolvido pela sessão', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const c = await cenarioDeConsultas({ api, elenco });
    const admin = elenco.cookies.administrador;
    const re = (id) => api.banco.vestigios.linhas.find((v) => v.id === id).rotuloRE;

    assert.deepEqual(idsDe(await lista(api, admin, `/api/vestigios?rotulo=${re(c.armazenado)}`)), [c.armazenado], 'RE exato');
    assert.deepEqual(idsDe(await lista(api, admin, `/api/vestigios?rotulo=${re(c.armazenado).toLowerCase()}`)), [c.armazenado], 'sem diferenciar caixa');
    assert.equal((await lista(api, admin, '/api/vestigios?rotulo=RE-')).total, 5, 'trecho: o prefixo casa todos');
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?procedimento=jatoba')), [c.noJatoba], 'procedimento pelo nome');
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?procedimento=SINTETICO-0002')), [c.noJatoba], 'procedimento pelo número');
    assert.deepEqual(idsDe(await lista(api, admin, `/api/vestigios?processoId=${PROCESSO_JATOBA}`)), [c.noJatoba]);
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?estado=Armazenado,CustodiaComprometida')), [c.armazenado, c.comprometido]);
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?comprometida=1')), [c.comprometido]);
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?estado=EmTransporte&limite=1')), [c.emTransito]);
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?ordenarPor=cadastro&direcao=desc&limite=2')), [c.comprometido, c.emTransito]);
    const segunda = await lista(api, admin, '/api/vestigios?limite=2&pagina=2');
    assert.deepEqual([idsDe(segunda), segunda.total, segunda.pagina, segunda.limite], [[c.noJatoba, c.emTransito], 5, 2, 2]);
    const alem = await lista(api, admin, '/api/vestigios?limite=2&pagina=9');
    assert.deepEqual([alem.vestigios, alem.total], [[], 5], 'depois da última página: lista vazia com o total');
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?coletaDe=2999-01-01T00:00:00.000Z')), []);

    // "eu" é resolvido pela sessão de quem chama.
    assert.deepEqual(idsDe(await lista(api, elenco.cookies.central, '/api/vestigios?custodiante=eu')), [c.armazenado]);
    assert.deepEqual(idsDe(await lista(api, elenco.cookies.agente, '/api/vestigios?custodiante=eu&estado=Coletado')), [c.coletado, c.noJatoba]);
    assert.deepEqual(idsDe(await lista(api, elenco.cookies.central, '/api/vestigios?transitoPara=eu&estado=EmTransporte')), [c.emTransito]);
    assert.deepEqual(idsDe(await lista(api, elenco.cookies.perito, '/api/vestigios?transitoPara=eu')), []);

    // Destinação determinada (a pendência da Central): o Juiz vinculado determina e a Central passa a ver a pendência.
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    assert.deepEqual(idsDe(await lista(api, admin, '/api/vestigios?destinacao=DETERMINADA')), []);
    assert.deepEqual(idsDe(await lista(api, admin, `/api/vestigios?destinacao=NENHUMA&estado=Armazenado`)), [c.armazenado]);
  });
});

test('400 REQUISICAO_INVALIDA dizendo o parâmetro: limite, página, ordenação, estado, categoria, hash, instantes, "eu" e valores fora do contrato', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    const invalidos = [
      ['limite=101', 'limite'], ['limite=0', 'limite'], ['limite=-1', 'limite'], ['limite=1.5', 'limite'], ['pagina=0', 'pagina'], ['pagina=100001', 'pagina'],
      ['pagina=abc', 'pagina'], ['ordenarPor=hash', 'ordenarPor'], ['direcao=cima', 'direcao'], ['estado=Inventado', 'estado'], ['estado=Coletado,Inventado', 'estado'],
      ['categoria=NAO_EXISTE', 'categoria'], ['hash=abc', 'hash'], ['coletaDe=2027-01-01', 'coletaDe'], ['coletaAte=ontem', 'coletaAte'],
      ['coletaDe=2027-02-31T00:00:00.000Z', 'coletaDe'], ['custodiante=2', 'custodiante'], ['custodiante=1', 'custodiante'], ['transitoPara=3', 'transitoPara'],
      ['destinacao=TALVEZ', 'destinacao'], ['comprometida=0', 'comprometida'], ['comprometida=sim', 'comprometida'], ['processoId=abc', 'processoId'],
      ['processoId=0', 'processoId'], [`rotulo=${'x'.repeat(81)}`, 'rotulo'], [`procedimento=${'x'.repeat(81)}`, 'procedimento'], [`responsavel=${'x'.repeat(81)}`, 'responsavel'],
      [`lacre=${'x'.repeat(81)}`, 'lacre'], ['rotulo[]=a&rotulo[]=b', 'rotulo'],
    ];
    for (const [consulta, parametro] of invalidos) {
      const resposta = await get(api, admin, `/api/vestigios?${consulta}`);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], REQUISICAO_INVALIDA, consulta);
      if (parametro !== 'hash') assert.ok(resposta.corpo.mensagem.includes(parametro), `${consulta}: a mensagem cita o parâmetro (${resposta.corpo.mensagem})`);
    }
    // Parâmetros vazios valem "sem filtro".
    assert.equal((await get(api, admin, '/api/vestigios?rotulo=&estado=&hash=&limite=')).status, 200);
  });
});

test('GET /api/arquivo: rótulo, procedimento, lacre, período da coleta e ordenação; itens com o número do procedimento e sem pseudônimo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const primeiro = await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const segundo = await armazenarEm({ api, elenco }, PROCESSO_JATOBA);
    const admin = elenco.cookies.administrador;
    const linha = (id) => api.banco.vestigios.linhas.find((v) => v.id === id);
    const ids = async (consulta) => (await lista(api, admin, `/api/arquivo${consulta}`)).itens.map((v) => v.id);

    assert.deepEqual(await ids(''), [segundo, primeiro], 'mais recente primeiro, como antes');
    assert.deepEqual(await ids('?ordenarPor=cadastro&direcao=asc'), [primeiro, segundo]);
    assert.deepEqual(await ids('?ordenarPor=procedimento&direcao=desc'), [segundo, primeiro]);
    assert.deepEqual(await ids(`?rotulo=${linha(primeiro).rotuloRE}`), [primeiro]);
    assert.deepEqual(await ids(`?rotulo=${linha(primeiro).rotuloRE.slice(-4)}`), [primeiro], 'por trecho');
    assert.deepEqual(await ids('?procedimento=2026'), [], 'o número do procedimento é pesquisável (aqui nenhum contém "2026")');
    assert.deepEqual(await ids('?procedimento=SINTETICO-0002'), [segundo]);
    assert.deepEqual(await ids(`?lacre=${linha(segundo).lacres[0].numero}`), [segundo], 'lacre exato');
    assert.deepEqual(await ids(`?lacre=${linha(segundo).lacres[0].numero.slice(0, 6)}`), [], 'lacre é exato, não por trecho');
    assert.deepEqual(await ids('?coletaDe=2026-10-01T10:00:00.000Z&coletaAte=2026-10-01T10:00:00.000Z'), [primeiro, segundo].reverse(), 'período inclusivo (a coleta dos dois é a mesma)');
    assert.deepEqual(await ids('?coletaDe=2026-10-01T10:00:00.001Z'), []);
    const item = (await lista(api, admin, `/api/arquivo?rotulo=${linha(segundo).rotuloRE}`)).itens[0];
    assert.deepEqual([item.procedimentoNumero, item.procedimentoNome, item.procedimentoTipo], ['SINTETICO-0002', 'Caso Jatobá', 'PROCESSO']);
    assert.ok(!('pseudonimo' in item));
    for (const invalido of ['?ordenarPor=estado', '?coletaDe=hoje', '?limite=101']) {
      assert.deepEqual([(await get(api, admin, `/api/arquivo${invalido}`)).status, (await get(api, admin, `/api/arquivo${invalido}`)).corpo.codigo], REQUISICAO_INVALIDA, invalido);
    }
  });
});

test('GET /api/painel: agregados por estado, marca de lacre e pendências de cada perfil, calculados no servidor (inclusive a perícia do vestígio comprometido)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await cenarioDeConsultas({ api, elenco });
    const painel = (papel) => lista(api, elenco.cookies[papel], '/api/painel');
    const pendencias = (corpo) => Object.fromEntries(corpo.pendencias.map((p) => [p.codigo, p.quantidade]));

    const admin = await painel('administrador');
    assert.deepEqual(admin.porEstado, {
      Reconhecido: 0, Coletado: 2, EmTransporte: 1, Recebido: 0, EmPericia: 0, Periciado: 0, Armazenado: 1, CustodiaComprometida: 1, Descartado: 0,
    });
    assert.deepEqual([admin.comprometidos, admin.procedimentosVisiveis, Object.keys(admin).sort()], [1, 4, ['comprometidos', 'pendencias', 'porEstado', 'procedimentosVisiveis']]);
    assert.deepEqual(admin.pendencias, [{ codigo: 'CUSTODIA_COMPROMETIDA', rotulo: 'Custódia comprometida', quantidade: 1, caminho: '/verificador' }]);

    assert.deepEqual(pendencias(await painel('agente')), { COLETADOS_PARA_TRANSFERIR: 2 });
    assert.deepEqual(pendencias(await painel('central')), { EM_TRANSITO_PARA_MIM: 1, PRONTOS_PARA_ARMAZENAR: 0, DESTINACOES_PARA_EXECUTAR: 0, COLETADOS_PARA_TRANSFERIR: 0 });
    // R-06: o vestígio com a custódia comprometida também aguarda a perícia.
    assert.deepEqual(pendencias(await painel('perito')), { EM_TRANSITO_PARA_MIM: 0, AGUARDANDO_PERICIA: 1, PERICIADOS_PARA_DEVOLVER: 0 });
    assert.deepEqual(pendencias(await painel('juiz')), { CUSTODIA_COMPROMETIDA: 0 }, 'sem vínculo, nada');
    assert.deepEqual(pendencias(await painel('mp')), { CUSTODIA_COMPROMETIDA: 0, COLETADOS_PARA_TRANSFERIR: 0 }, 'o MP soma os coletados para encaminhar');
    assert.deepEqual(pendencias(await painel('defesa')), { CUSTODIA_COMPROMETIDA: 0 });
    assert.deepEqual(pendencias(await painel('delegado')), { COLETADOS_PARA_TRANSFERIR: 0 });

    // Escopo de vínculo: o Juiz vinculado ao Ipê só conta o que enxerga.
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const doJuiz = await painel('juiz');
    assert.deepEqual([doJuiz.porEstado.Coletado, doJuiz.porEstado.Armazenado, doJuiz.porEstado.EmTransporte, doJuiz.comprometidos, doJuiz.procedimentosVisiveis], [1, 1, 1, 1, 1]);
    assert.deepEqual(pendencias(doJuiz), { CUSTODIA_COMPROMETIDA: 1 });
  });
});

test('GET /api/movimentacoes: remessas da mais recente à mais antiga, com nomes, confirmação do ledger, filtro de rótulo, página e escopo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const c = await cenarioDeConsultas({ api, elenco });
    const admin = elenco.cookies.administrador;
    const todas = await lista(api, admin, '/api/movimentacoes?limite=100');
    assert.deepEqual([todas.total, todas.movimentacoes.length, todas.pagina, todas.limite], [7, 7, 1, 100]);
    const [ultima, ...resto] = todas.movimentacoes;
    assert.deepEqual(
      { ...ultima, id: undefined, em: undefined },
      {
        id: undefined, vestigioId: c.comprometido, rotuloRE: api.banco.vestigios.linhas.find((v) => v.id === c.comprometido).rotuloRE, tipoVestigio: 'Aparelho celular',
        tipo: 'receber', em: undefined, de: 'EmTransporte', para: 'CustodiaComprometida', origemNome: 'Carlos Central', destinoNome: 'Paulo Perito',
        autorNome: 'Paulo Perito', confirmado: true, lacreConferido: false,
      },
    );
    assert.ok(resto.every((m, i) => i === 0 || Number(m.id) < Number(resto[i - 1].id)) && Number(ultima.id) > Number(resto[0].id), 'da mais recente à mais antiga');
    assert.deepEqual(todas.movimentacoes.map((m) => m.tipo).filter((tipo) => tipo === 'transferir').length, 4);
    const transferencia = todas.movimentacoes.find((m) => m.vestigioId === c.emTransito);
    assert.deepEqual([transferencia.tipo, transferencia.origemNome, transferencia.destinoNome, transferencia.autorNome, 'lacreConferido' in transferencia], ['transferir', 'Aline Agente', 'Carlos Central', 'Aline Agente', false]);

    const rotulo = ultima.rotuloRE;
    assert.equal((await lista(api, admin, `/api/movimentacoes?rotulo=${rotulo}`)).total, 4);
    assert.equal((await lista(api, admin, `/api/movimentacoes?rotulo=${rotulo.toLowerCase()}`)).total, 4);
    const pagina = await lista(api, admin, '/api/movimentacoes?limite=3&pagina=3');
    assert.deepEqual([pagina.movimentacoes.length, pagina.total], [1, 7]);

    // Uma remessa ainda não publicada aparece como não confirmada; depois da outbox, confirmada.
    assert.equal((await enviar(api, elenco.cookies.agente, c.coletado, { tipo: 'transferir', destinoId: elenco.id('central') })).status, 202);
    assert.deepEqual([(await lista(api, admin, '/api/movimentacoes')).movimentacoes[0].confirmado, (await lista(api, admin, '/api/movimentacoes')).total], [false, 8]);
    await api.drenar();
    assert.equal((await lista(api, admin, '/api/movimentacoes')).movimentacoes[0].confirmado, true);

    // Escopo: sem vínculo nada; vinculado ao Jatobá (sem remessa) nada; ao Ipê, as 8 do Ipê.
    assert.deepEqual(await lista(api, elenco.cookies.juiz, '/api/movimentacoes'), { movimentacoes: [], total: 0, pagina: 1, limite: 20 });
    await elenco.vincular('juiz', [PROCESSO_JATOBA]);
    assert.equal((await lista(api, elenco.cookies.juiz, '/api/movimentacoes')).total, 0);
    await elenco.vincular('mp', [PROCESSO_IPE]);
    assert.equal((await lista(api, elenco.cookies.mp, '/api/movimentacoes')).total, 8);
    assert.deepEqual((await get(api, admin, '/api/movimentacoes?limite=101')).corpo.codigo, 'REQUISICAO_INVALIDA');
    assert.deepEqual((await get(api, admin, `/api/movimentacoes?rotulo=${'x'.repeat(81)}`)).corpo.codigo, 'REQUISICAO_INVALIDA');
  });
});

test('GET /api/processos: busca por número ou nome e por tipo, paginada, com o escopo de vínculo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    const todos = await lista(api, admin, '/api/processos');
    assert.deepEqual([todos.total, todos.pagina, todos.limite], [4, 1, 20]);
    assert.deepEqual(todos.processos.map((p) => p.numero), ['SINTETICO-0001', 'SINTETICO-0002', 'SINTETICO-0003', 'SINTETICO-IPL-0001'], 'ordenados por número');
    assert.deepEqual(todos.processos[3], { id: '4', numero: 'SINTETICO-IPL-0001', tipo: 'INQUERITO', nomeOperacao: 'Caso Aroeira' });
    assert.deepEqual((await lista(api, admin, '/api/processos?texto=aroeira')).processos.map((p) => p.id), ['4'], 'pelo nome');
    assert.deepEqual((await lista(api, admin, '/api/processos?texto=ipl')).processos.map((p) => p.id), ['4'], 'pelo número');
    assert.deepEqual((await lista(api, admin, '/api/processos?tipo=PROCESSO')).total, 3);
    assert.deepEqual((await lista(api, admin, '/api/processos?tipo=INQUERITO&texto=caso')).processos.map((p) => p.id), ['4']);
    assert.deepEqual((await lista(api, admin, '/api/processos?limite=2&pagina=2')).processos.map((p) => p.id), ['3', '4']);
    assert.equal((await lista(api, admin, '/api/processos?texto=%25')).total, 0, 'curinga neutralizado');
    for (const invalido of ['tipo=OUTRO', 'limite=101', 'pagina=0', `texto=${'x'.repeat(81)}`]) {
      assert.deepEqual([(await get(api, admin, `/api/processos?${invalido}`)).status, (await get(api, admin, `/api/processos?${invalido}`)).corpo.codigo], REQUISICAO_INVALIDA, invalido);
    }

    assert.deepEqual((await lista(api, elenco.cookies.defesa, '/api/processos')).processos, []);
    await elenco.vincular('defesa', [PROCESSO_JATOBA]);
    const daDefesa = await lista(api, elenco.cookies.defesa, '/api/processos');
    assert.deepEqual([daDefesa.processos.map((p) => p.id), daDefesa.total], [[PROCESSO_JATOBA], 1]);
  });
});

test('GET /api/usuarios: só o administrador; busca por nome ou login, perfil, cargo, instituição e situação, paginada', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const admin = elenco.cookies.administrador;
    for (const papel of ['agente', 'central', 'perito', 'juiz', 'mp', 'defesa', 'delegado']) {
      assert.deepEqual([(await get(api, elenco.cookies[papel], '/api/usuarios')).status, (await get(api, elenco.cookies[papel], '/api/usuarios')).corpo.codigo], [403, 'ACESSO_NEGADO'], papel);
    }
    const todos = await lista(api, admin, '/api/usuarios?limite=100');
    assert.deepEqual([todos.total, todos.usuarios.length, todos.pagina, todos.limite], [8, 8, 1, 100]);
    const nomes = todos.usuarios.map((u) => u.nome);
    assert.deepEqual(nomes, [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')), 'ordenados por nome');
    const logins = async (consulta) => (await lista(api, admin, `/api/usuarios?${consulta}`)).usuarios.map((u) => u.login);
    assert.deepEqual(await logins('texto=defesa'), ['u-defesa'], 'pelo login');
    assert.deepEqual(await logins('texto=davi'), ['u-defesa'], 'pelo nome');
    assert.deepEqual(await logins('texto=DAVI'), ['u-defesa'], 'sem diferenciar caixa');
    assert.deepEqual(await logins('perfil=externo&cargo=ADVOGADO&instituicao=DPE'), ['u-defesa'], 'pela instituição e pelo cargo');
    assert.deepEqual(await logins('instituicao=OAB'), []);
    assert.deepEqual((await logins('perfil=externo')).sort(), ['u-defesa', 'u-juiz', 'u-mp']);
    assert.deepEqual(await logins('cargo=DELEGADO'), ['u-delegado']);
    assert.equal((await lista(api, admin, '/api/usuarios?situacao=ATIVO')).total, 8);
    assert.equal((await lista(api, admin, '/api/usuarios?situacao=GERADO')).total, 0);
    const pagina = await lista(api, admin, '/api/usuarios?limite=3&pagina=3');
    assert.deepEqual([pagina.usuarios.length, pagina.total], [2, 8]);
    assert.equal((await lista(api, admin, '/api/usuarios?texto=%25')).total, 0, 'curinga neutralizado');
    for (const invalido of ['perfil=gerente', 'cargo=REI', 'instituicao=XPTO', 'situacao=LIGADO', 'limite=101', 'pagina=0']) {
      assert.deepEqual([(await get(api, admin, `/api/usuarios?${invalido}`)).status, (await get(api, admin, `/api/usuarios?${invalido}`)).corpo.codigo], REQUISICAO_INVALIDA, invalido);
    }
    const usuario = (await lista(api, admin, '/api/usuarios?texto=defesa')).usuarios[0];
    assert.deepEqual([usuario.perfil, usuario.cargo, usuario.instituicao, usuario.situacao], ['externo', 'ADVOGADO', 'DPE', 'ATIVO']);
  });
});

test('GET /api/meus-vinculos: vigentes e vencidos do próprio usuário, com a quantidade de vestígios só dos vigentes; quem não é sujeito a vínculo recebe vazio', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await cadastrarEm(api, elenco, PROCESSO_IPE);
    await armazenarEm({ api, elenco }, PROCESSO_IPE);
    const defesa = elenco.cookies.defesa;
    assert.deepEqual(await lista(api, defesa, '/api/meus-vinculos'), { sujeitoAVinculo: true, vinculos: [] }, 'sem vínculo: a tela explica por que está vazia');
    for (const papel of ['administrador', 'agente', 'central', 'perito']) {
      assert.deepEqual(await lista(api, elenco.cookies[papel], '/api/meus-vinculos'), { sujeitoAVinculo: false, vinculos: [] }, papel);
    }

    const instanteDoVencimento = new Date(api.relogio.agora + 10 * 60 * 1000);
    const vinculos = api.banco.unidade.vinculos;
    const conceder = (processoId, validaAte = null) => vinculos.inserir({
      intervenienteId: elenco.id('defesa'), processoId, documento: { tipo: 'OFICIO', nome: 'oficio.pdf', tamanho: 3, sha256: 'd'.repeat(64) },
      validaAte, concedidoPorId: api.admin.id, concedidoEm: new Date(api.relogio.agora),
    });
    await conceder(PROCESSO_IPE);
    await conceder(PROCESSO_JATOBA, instanteDoVencimento);
    const revogado = await conceder('3');
    await vinculos.revogar({ id: revogado, revogadoPorId: api.admin.id, em: new Date(api.relogio.agora) });

    const antes = await lista(api, defesa, '/api/meus-vinculos');
    assert.deepEqual(antes.vinculos, [
      { processo: { id: PROCESSO_IPE, numero: 'SINTETICO-0001', tipo: 'PROCESSO', nomeOperacao: 'Caso Ipê' }, validaAte: null, situacao: 'VIGENTE', vestigios: 2 },
      { processo: { id: PROCESSO_JATOBA, numero: 'SINTETICO-0002', tipo: 'PROCESSO', nomeOperacao: 'Caso Jatobá' }, validaAte: instanteDoVencimento.toISOString(), situacao: 'VIGENTE', vestigios: 0 },
    ], 'o revogado não aparece; o procedimento sem vestígio mostra 0');

    api.avancar(15 * 60 * 1000);
    const cookieNovo = await api.cookieDeEntrada('u-defesa', 'nova-senha-bem-forte');
    const depois = await lista(api, cookieNovo, '/api/meus-vinculos');
    assert.deepEqual(depois.vinculos.map((v) => [v.processo.id, v.situacao, v.vestigios]), [[PROCESSO_IPE, 'VIGENTE', 2], [PROCESSO_JATOBA, 'VENCIDO', null]], 'o vencido continua com a data e sem contagem');
  });
});

test('RN-T10: cada lista de quem é sujeito a vínculo grava UMA leitura (CONSULTA_EXTERNA) com a entidade do contrato; os demais perfis não gravam', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    await cadastrarEm(api, elenco, PROCESSO_IPE);
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const juiz = elenco.cookies.juiz;
    const entidadesGravadas = async (caminho, cookie = juiz) => {
      const antes = api.banco.auditoria.eventos.length;
      const resposta = await get(api, cookie, caminho);
      assert.equal(resposta.status, 200, caminho);
      return api.banco.auditoria.eventos.slice(antes).map((e) => `${e.acao}:${e.entidade}`);
    };
    assert.deepEqual(await entidadesGravadas('/api/vestigios?limite=5&estado=Coletado'), ['CONSULTA_EXTERNA:vestigios']);
    assert.deepEqual(await entidadesGravadas('/api/arquivo'), ['CONSULTA_EXTERNA:arquivo']);
    assert.deepEqual(await entidadesGravadas('/api/painel'), ['CONSULTA_EXTERNA:painel'], 'o painel faz várias contagens e grava uma só leitura');
    assert.deepEqual(await entidadesGravadas('/api/movimentacoes'), ['CONSULTA_EXTERNA:movimentacoes']);
    assert.deepEqual(await entidadesGravadas('/api/processos?texto=caso'), ['CONSULTA_EXTERNA:processos']);
    assert.deepEqual(await entidadesGravadas('/api/meus-vinculos'), ['CONSULTA_EXTERNA:vinculos']);
    const antes = api.banco.auditoria.eventos.length;
    assert.equal((await get(api, juiz, '/api/vestigios?limite=0')).status, 400);
    assert.equal(api.banco.auditoria.eventos.length, antes, 'a consulta inválida nem chega a ler');

    for (const caminho of ['/api/vestigios', '/api/arquivo', '/api/painel', '/api/movimentacoes', '/api/processos', '/api/meus-vinculos']) {
      assert.deepEqual(await entidadesGravadas(caminho, elenco.cookies.central), [], `${caminho}: a Central não gera CONSULTA_EXTERNA`);
    }
    // Sem rastro não há acesso: se a gravação falha, a lista falha (500).
    api.banco.falhas.auditoria = (evento) => evento.acao.startsWith('CONSULTA_EXTERNA');
    for (const caminho of ['/api/vestigios', '/api/arquivo', '/api/painel', '/api/movimentacoes', '/api/processos', '/api/meus-vinculos']) {
      assert.equal((await get(api, juiz, caminho)).status, 500, caminho);
    }
  });
});
