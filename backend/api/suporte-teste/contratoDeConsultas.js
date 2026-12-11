// Autoria: Lucas Barros Mota (2026)
// Contrato das CONSULTAS paginadas dos repositórios (R-01, R-03, R-05, R-06 da revisão do Rodrigo): pesquisar/contar/contarPorEstado de vestígios,
// procedimentos, usuários e as remessas do ledger. A MESMA suíte roda contra o banco em memória (consultas-repositorio.test.js) e, na Fatia 3,
// contra o MySQL descartável. Como o banco real é compartilhado entre os testes, cada teste isola o que enxerga por um usuário (responsável) e
// por um ano de RE próprios; nada aqui conta linhas de outros testes.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { anoUnico } = require('./anoUnico');
const { listarProcessosPorId } = require('./processosDeTeste');

const AGORA = new Date('2027-01-15T08:00:00.000Z');
const DOCUMENTO = { tipo: 'PORTARIA', numero: '1/2026', nome: 'portaria.pdf', tamanho: 10, sha256: 'c'.repeat(64) };

const hashAleatorio = () => crypto.randomBytes(32).toString('hex');
const ids = (vestigios) => vestigios.map((v) => v.id);

function definirContratoDeConsultas({ test, criarAmbiente }) {
  async function comAmbiente(corpo) {
    const ambiente = await criarAmbiente();
    try {
      await corpo(ambiente.unidade);
    } finally {
      await ambiente.encerrar?.();
    }
  }

  let sequencia = 0;
  const unico = () => `${Date.now().toString(36)}${(sequencia += 1)}${crypto.randomBytes(3).toString('hex')}`;
  const criarUsuario = (unidade, extras = {}) => {
    const sufixo = unico();
    return unidade.intervenientes.criarGerado({
      perfilCodigo: 'COLETOR', login: `u-${sufixo}`, nome: `Nome ${sufixo}`, did: `did:legal:delegate:${sufixo}`, senhaHash: 'hash', ...extras,
    });
  };

  /**
   * Cinco vestígios do mesmo responsável, num ano de RE só deles:
   *   A: Celular, Ipê, Armazenado, coleta 10/01, hash e anexo próprios
   *   B: Arma, Jatobá, Coletado, coleta 12/01
   *   C: Celular, Ipê, Recebido, coleta 11/01, com anexo
   *   D: Arma, Jatobá, CustodiaComprometida (marca acesa), coleta 13/01
   *   E: Celular, Ipê, EmTransporte para o destinatário (remessa pendente), coleta 09/01
   */
  async function semear(unidade) {
    const responsavel = await criarUsuario(unidade);
    const destinatario = await criarUsuario(unidade, { perfilCodigo: 'CUSTODIA' });
    const nome = (await unidade.intervenientes.buscarPorId(responsavel)).nome;
    const [ipe, jatoba] = await listarProcessosPorId(unidade);
    const ano = anoUnico();
    const rotuloRE = (n) => `RE-${ano}-${String(n).padStart(4, '0')}`;

    async function criar({ n, tipo, processo, estado, coleta, anexo = false }) {
      const tipoDoVestigio = await unidade.vestigios.buscarTipoPorDescricao(tipo);
      const hash = hashAleatorio();
      const lacre = `LAC-${unico()}`;
      const id = await unidade.vestigios.inserir({
        processoId: processo.id, tipoId: tipoDoVestigio.id, rotuloRE: rotuloRE(n), rotuloRC: `RC-${ano}-00${n}`, descricao: `Item ${n}`,
        hashVestigio: hash, assetRef: crypto.randomUUID(), criadorId: responsavel, estado: 'Reconhecido',
        localColeta: 'Sala 3', dataHoraColeta: new Date(coleta),
      });
      await unidade.vestigios.inserirLacre({ vestigioId: id, numero: lacre, aplicadoPorId: responsavel, aplicadoEm: AGORA });
      const hashDoAnexo = anexo ? hashAleatorio() : null;
      if (anexo) {
        await unidade.vestigios.inserirAnexo({
          vestigioId: id, tipo: 'OUTRO', nomeArquivo: 'foto.jpg', caminhoRelativo: hashDoAnexo, hashSha256: hashDoAnexo, tamanhoBytes: 10, enviadoPorId: responsavel,
        });
      }
      await unidade.vestigios.projetarCadastroConfirmado({ id, estado: 'Coletado', custodianteId: responsavel, em: AGORA });
      if (estado !== 'Coletado') await unidade.vestigios.projetarEstado({ id, estado, custodianteId: responsavel, em: AGORA });
      return { id, hash, lacre, hashDoAnexo, rotuloRE: rotuloRE(n), processo };
    }

    const a = await criar({ n: 1, tipo: 'Aparelho celular', processo: ipe, estado: 'Armazenado', coleta: '2027-01-10T10:00:00.000Z', anexo: true });
    const b = await criar({ n: 2, tipo: 'Arma', processo: jatoba, estado: 'Coletado', coleta: '2027-01-12T10:00:00.000Z' });
    const c = await criar({ n: 3, tipo: 'Aparelho celular', processo: ipe, estado: 'Recebido', coleta: '2027-01-11T10:00:00.000Z', anexo: true });
    const d = await criar({ n: 4, tipo: 'Arma', processo: jatoba, estado: 'CustodiaComprometida', coleta: '2027-01-13T10:00:00.000Z' });
    const e = await criar({ n: 5, tipo: 'Aparelho celular', processo: ipe, estado: 'Coletado', coleta: '2027-01-09T10:00:00.000Z' });
    await unidade.custodia.inserirRemessa({
      vestigioId: e.id, origemId: responsavel, destinoId: destinatario, criadoPorId: responsavel, estadoAnterior: 'Coletado',
      remessaOperationId: `urn:uuid:${crypto.randomUUID()}`, saidaEm: AGORA,
    });
    await unidade.vestigios.projetarEstado({ id: e.id, estado: 'EmTransporte', custodianteId: responsavel, em: AGORA });

    const busca = async (filtros = {}, { ordenacao, limite = 100, deslocamento = 0, escopo } = {}) => {
      const parametros = { filtros: { responsavel: nome, ...filtros }, ordenacao, limite, deslocamento, escopo };
      return { vestigios: await unidade.vestigios.pesquisar(parametros), total: await unidade.vestigios.contar(parametros) };
    };
    return { a, b, c, d, e, ipe, jatoba, responsavel, destinatario, nome, ano, busca, unidade };
  }

  const idsDe = async (cenario, filtros, extras) => ids((await cenario.busca(filtros, extras)).vestigios).sort();
  const todos = (cenario) => [cenario.a, cenario.b, cenario.c, cenario.d, cenario.e];

  test('rótulo: formato RE-AAAA-NNNN é busca exata (sem diferenciar caixa); qualquer outro texto é trecho em RE e em RC', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    assert.deepEqual(await idsDe(x, { rotulo: x.a.rotuloRE }), [x.a.id]);
    assert.deepEqual(await idsDe(x, { rotulo: x.a.rotuloRE.toLowerCase() }), [x.a.id], 'sem diferenciar maiúsculas');
    assert.deepEqual(await idsDe(x, { rotulo: `RE-${x.ano}-0006` }), [], 'exata: o RE inexistente não casa por trecho');
    assert.deepEqual(await idsDe(x, { rotulo: '0003' }), [x.c.id], 'trecho do número');
    assert.deepEqual(await idsDe(x, { rotulo: `re-${x.ano}-000` }), ids(todos(x)).sort(), 'trecho com o prefixo: os cinco do ano');
    assert.deepEqual(await idsDe(x, { rotulo: `RC-${x.ano}-004` }), [x.d.id], 'trecho do RC');
    assert.equal((await x.busca({ rotulo: '%' })).total, 0, 'curinga digitado não casa tudo');
    assert.equal((await x.busca({ rotulo: '_' })).total, 0);
    assert.equal((await x.busca({ rotulo: "' OR 1=1 --" })).total, 0);
  }));

  test('procedimento por número OU nome (trecho, sem diferenciar caixa e acento), processoId exato, estados, categoria', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    const doIpe = [x.a.id, x.c.id, x.e.id].sort();
    const doJatoba = [x.b.id, x.d.id].sort();
    assert.deepEqual(await idsDe(x, { procedimento: x.ipe.numero.toLowerCase() }), doIpe, 'pelo número');
    assert.deepEqual(await idsDe(x, { procedimento: 'ipe' }), doIpe, 'pelo nome, sem acento e sem caixa');
    assert.deepEqual(await idsDe(x, { procedimento: 'JATOBÁ' }), doJatoba);
    assert.deepEqual(await idsDe(x, { procedimento: 'SINTETICO-9999' }), []);
    assert.deepEqual(await idsDe(x, { processoId: x.jatoba.id }), doJatoba);
    assert.deepEqual(await idsDe(x, { estados: ['Armazenado'] }), [x.a.id]);
    assert.deepEqual(await idsDe(x, { estados: ['Coletado', 'Recebido'] }), [x.b.id, x.c.id].sort());
    assert.deepEqual(await idsDe(x, { categoria: 'ARMA' }), doJatoba);
    assert.deepEqual(await idsDe(x, { categoria: 'ARMA', estados: ['Coletado'] }), [x.b.id], 'filtros se combinam (E)');
  }));

  test('hash (do vestígio ou de qualquer anexo), lacre exato (qualquer lacre do vestígio), responsável e período da coleta (inclusivo)', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    assert.deepEqual(await idsDe(x, { hash: x.a.hash }), [x.a.id], 'hash do vestígio');
    assert.deepEqual(await idsDe(x, { hash: x.c.hashDoAnexo }), [x.c.id], 'hash do anexo');
    assert.deepEqual(await idsDe(x, { hash: hashAleatorio() }), []);
    assert.deepEqual(await idsDe(x, { lacre: x.b.lacre }), [x.b.id]);
    assert.deepEqual(await idsDe(x, { lacre: x.b.lacre.toLowerCase() }), [x.b.id], 'lacre sem diferenciar caixa');
    assert.deepEqual(await idsDe(x, { lacre: x.b.lacre.slice(0, -1) }), [], 'exato: um trecho do lacre não casa');
    const lacreNovo = `LAC-NOVO-${unico()}`;
    await unidade.vestigios.inserirLacre({
      vestigioId: x.b.id, numero: lacreNovo, aplicadoPorId: x.responsavel, aplicadoEm: AGORA, lacreAnteriorId: null, situacao: 'INTACTO',
    });
    assert.deepEqual(await idsDe(x, { lacre: lacreNovo }), [x.b.id], 'qualquer lacre do vestígio (a reselagem acrescenta um)');
    assert.equal((await x.busca({}, { limite: 100 })).total, 5);
    // Trecho do nome que só este cenário tem: o banco real é compartilhado e todo usuário de teste se chama "Nome <sufixo>".
    assert.deepEqual(await idsDe(x, { responsavel: x.nome.slice(2) }), ids(todos(x)).sort());
    assert.deepEqual(await idsDe(x, { responsavel: 'ninguem com esse nome' }), []);
    assert.deepEqual(await idsDe(x, { responsavel: '%' }), [], 'curinga neutralizado');
    const dia = (texto) => new Date(texto);
    assert.deepEqual(await idsDe(x, { coletaDe: dia('2027-01-11T10:00:00.000Z') }), [x.b.id, x.c.id, x.d.id].sort(), 'a partir de (inclusivo)');
    assert.deepEqual(await idsDe(x, { coletaAte: dia('2027-01-10T10:00:00.000Z') }), [x.a.id, x.e.id].sort(), 'até (inclusivo)');
    assert.deepEqual(await idsDe(x, { coletaDe: dia('2027-01-10T10:00:00.000Z'), coletaAte: dia('2027-01-12T10:00:00.000Z') }), [x.a.id, x.b.id, x.c.id].sort());
  }));

  test('custodiante, em trânsito para, destinação (determinada ou nenhuma) e marca de não conformidade', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    assert.deepEqual(await idsDe(x, { custodianteId: x.responsavel }), ids(todos(x)).sort());
    assert.deepEqual(await idsDe(x, { custodianteId: x.destinatario }), []);
    assert.deepEqual(await idsDe(x, { transitoParaId: x.destinatario }), [x.e.id], 'remessa pendente para o destinatário');
    assert.deepEqual(await idsDe(x, { transitoParaId: x.responsavel }), []);
    assert.deepEqual(await idsDe(x, { comprometida: true }), [x.d.id], 'a marca acende ao entrar em CustodiaComprometida');
    await unidade.vestigios.projetarEstado({ id: x.d.id, estado: 'EmPericia', custodianteId: x.responsavel, em: AGORA });
    assert.deepEqual(await idsDe(x, { comprometida: true }), [x.d.id], 'a marca sobrevive à mudança de estado');
    assert.equal((await unidade.vestigios.buscarPorId(x.d.id)).custodiaComprometida, true);
    assert.equal((await unidade.vestigios.buscarPorId(x.a.id)).custodiaComprometida, false);

    assert.deepEqual(await idsDe(x, { destinacao: 'NENHUMA' }), ids(todos(x)).sort());
    assert.deepEqual(await idsDe(x, { destinacao: 'DETERMINADA' }), []);
    const decisaoId = await unidade.vestigios.inserirAnexo({
      vestigioId: x.a.id, tipo: 'AUTORIZACAO', nomeArquivo: 'decisao.pdf', caminhoRelativo: 'b'.repeat(64), hashSha256: 'b'.repeat(64), tamanhoBytes: 10, enviadoPorId: x.responsavel,
    });
    const determinacaoId = await unidade.custodia.inserirDeterminacao({
      vestigioId: x.a.id, tipo: 'DESCARTE', decisaoAnexoId: decisaoId, determinadoPorId: x.destinatario, didDeterminante: 'did:legal:judge:abc',
      numeroDocumentoDecisao: 'DEC-1/2026', observacao: null, determinacaoOperationId: `urn:uuid:${crypto.randomUUID()}`,
    });
    await unidade.custodia.projetarDeterminacaoConfirmada({ id: determinacaoId, em: AGORA });
    assert.deepEqual(await idsDe(x, { destinacao: 'DETERMINADA' }), [x.a.id]);
    assert.deepEqual(await idsDe(x, { destinacao: 'NENHUMA' }), [x.b.id, x.c.id, x.d.id, x.e.id].sort());
    assert.deepEqual(await idsDe(x, { destinacao: 'DETERMINADA', estados: ['Armazenado'], custodianteId: x.responsavel }), [x.a.id], 'a pendência da Central');
  }));

  test('a marca de não conformidade só acende: de CustodiaComprometida a Recebido, Armazenado ou EmTransporte ela permanece', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    for (const estado of ['EmTransporte', 'Recebido', 'EmPericia', 'Periciado', 'Armazenado']) {
      await unidade.vestigios.projetarEstado({ id: x.d.id, estado, custodianteId: x.responsavel, em: AGORA });
      const v = await unidade.vestigios.buscarPorId(x.d.id);
      assert.deepEqual([v.estado, v.custodiaComprometida], [estado, true], estado);
    }
    await unidade.vestigios.projetarEstado({ id: x.c.id, estado: 'Periciado', custodianteId: x.responsavel, em: AGORA });
    assert.equal((await unidade.vestigios.buscarPorId(x.c.id)).custodiaComprometida, false, 'sem não conformidade, sem marca');
  }));

  test('ordenação por todas as colunas, com desempate por id: crescente e decrescente são exatamente inversas', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    const ordemPorId = (...lista) => lista.map((v) => v.id);
    const esperadas = {
      cadastro: ordemPorId(x.a, x.b, x.c, x.d, x.e),
      rotulo: ordemPorId(x.a, x.b, x.c, x.d, x.e),
      estado: ordemPorId(x.a, x.b, x.d, x.e, x.c), // Armazenado, Coletado, CustodiaComprometida, EmTransporte, Recebido
      tipo: ordemPorId(x.a, x.c, x.e, x.b, x.d), // "Aparelho celular" (A, C, E) antes de "Arma" (B, D); empate por id
      procedimento: ordemPorId(x.a, x.c, x.e, x.b, x.d), // Ipê (A, C, E) antes de Jatobá (B, D); empate por id
      coleta: ordemPorId(x.e, x.a, x.c, x.b, x.d),
    };
    for (const [campo, esperada] of Object.entries(esperadas)) {
      const crescente = ids((await x.busca({}, { ordenacao: { campo, direcao: 'asc' } })).vestigios);
      const decrescente = ids((await x.busca({}, { ordenacao: { campo, direcao: 'desc' } })).vestigios);
      assert.deepEqual(crescente, esperada, `${campo} asc`);
      assert.deepEqual(decrescente, [...esperada].reverse(), `${campo} desc`);
    }
    // O padrão é por cadastro crescente.
    assert.deepEqual(ids((await x.busca({})).vestigios), esperadas.cadastro);
  }));

  test('página: total independe da página, a página além da última é vazia e o limite corta; páginas não repetem itens', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    const ordenacao = { campo: 'cadastro', direcao: 'asc' };
    const primeira = await x.busca({}, { ordenacao, limite: 2, deslocamento: 0 });
    const segunda = await x.busca({}, { ordenacao, limite: 2, deslocamento: 2 });
    const ultima = await x.busca({}, { ordenacao, limite: 2, deslocamento: 4 });
    const alem = await x.busca({}, { ordenacao, limite: 2, deslocamento: 6 });
    assert.deepEqual([primeira.total, segunda.total, ultima.total, alem.total], [5, 5, 5, 5]);
    assert.deepEqual([primeira.vestigios.length, segunda.vestigios.length, ultima.vestigios.length, alem.vestigios.length], [2, 2, 1, 0]);
    assert.deepEqual(ids([...primeira.vestigios, ...segunda.vestigios, ...ultima.vestigios]), ids(todos(x)));
  }));

  test('escopo de vínculo (RN22) vale na página, na contagem e nos agregados: o usuário vinculado só conta o que enxerga', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    const externo = await criarUsuario(unidade, { perfilCodigo: 'EXTERNO', cargo: 'JUIZ' });
    const escopo = { intervenienteId: externo, agora: AGORA };
    assert.deepEqual([(await x.busca({}, { escopo })).total, (await x.busca({}, { escopo })).vestigios], [0, []], 'sem vínculo: nada');
    assert.deepEqual(await unidade.vestigios.contarPorEstado({ escopo }), {});
    assert.deepEqual(await unidade.vestigios.contarPorProcesso({ processoIds: [] }), {});

    await unidade.vinculos.inserir({ intervenienteId: externo, processoId: x.ipe.id, documento: DOCUMENTO, concedidoPorId: x.responsavel, concedidoEm: AGORA });
    const noEscopo = await x.busca({}, { escopo });
    assert.deepEqual([noEscopo.total, ids(noEscopo.vestigios).sort()], [3, [x.a.id, x.c.id, x.e.id].sort()]);
    assert.equal((await x.busca({ processoId: x.jatoba.id }, { escopo })).total, 0, 'o filtro não alcança o que o escopo esconde');
    assert.equal((await x.busca({ hash: x.b.hash }, { escopo })).total, 0, 'nem a busca exata por hash');
    assert.equal((await x.busca({ lacre: x.b.lacre }, { escopo })).total, 0, 'nem a busca exata por lacre');
    assert.equal((await x.busca({ rotulo: x.b.rotuloRE }, { escopo })).total, 0, 'nem a busca exata por RE');
    assert.equal((await x.busca({}, { escopo, limite: 1, deslocamento: 5 })).total, 3, 'o total ignora a página');
    // Os agregados não têm o isolamento por responsável: num banco compartilhado há vestígios de outros testes, então contam "ao menos".
    const porEstado = await unidade.vestigios.contarPorEstado({ escopo });
    assert.ok(porEstado.Armazenado >= 1 && porEstado.Recebido >= 1 && porEstado.EmTransporte >= 1, 'o Ipê tem A, C e E');
    assert.equal(porEstado.CustodiaComprometida ?? 0, 0, 'o Jatobá (D) está fora do escopo');
    const porProcesso = await unidade.vestigios.contarPorProcesso({ processoIds: [x.ipe.id, x.jatoba.id] });
    assert.ok(porProcesso[x.ipe.id] >= 3 && porProcesso[x.jatoba.id] >= 2);
  }));

  test('procedimentos: só ativos, por número ou nome (contém), tipo e vínculo; ordem por número e depois id; total à parte', () => comAmbiente(async (unidade) => {
    const processos = await listarProcessosPorId(unidade);
    const [ipe] = processos;
    const busca = (extras) => unidade.vestigios.pesquisarProcessos({ limite: 100, deslocamento: 0, ...extras });
    assert.deepEqual((await busca({ texto: ipe.numero.toLowerCase() })).map((p) => p.id), [ipe.id]);
    assert.deepEqual((await busca({ texto: 'ipe' })).map((p) => p.id), [ipe.id], 'pelo nome, sem acento');
    assert.deepEqual((await busca({ texto: '%' })), [], 'curinga neutralizado');
    const inqueritos = await busca({ tipo: 'INQUERITO' });
    assert.ok(inqueritos.length >= 1 && inqueritos.every((p) => p.tipo === 'INQUERITO'));
    assert.equal(await unidade.vestigios.contarProcessos({ tipo: 'INQUERITO' }), inqueritos.length);
    const numeros = (await busca({})).map((p) => p.numero.toLowerCase());
    assert.deepEqual(numeros, [...numeros].sort(), 'ordenados por número');
    const pagina = await busca({ limite: 1, deslocamento: 1 });
    assert.equal(pagina.length, 1);
    assert.ok(await unidade.vestigios.contarProcessos({}) >= processos.length);
    assert.deepEqual(Object.keys(pagina[0]).sort(), ['id', 'nomeOperacao', 'numero', 'tipo']);
  }));

  test('usuários: texto em nome OU login (sem acento nem caixa), perfil, cargo, instituição e situação; ordem por nome e id', () => comAmbiente(async (unidade) => {
    const sufixo = unico();
    const criar = (login, nome, extras) => unidade.intervenientes.criarGerado({ perfilCodigo: 'EXTERNO', login: `${login}-${sufixo}`, nome, did: `did:legal:judge:${unico()}`, senhaHash: 'h', ...extras });
    const dpe = await criar('demo.defesa-dpe', `Zélia Defensora ${sufixo}`, { cargo: 'ADVOGADO', instituicao: 'DPE' });
    const oab = await criar('demo.defesa-oab', `Álvaro Advogado ${sufixo}`, { cargo: 'ADVOGADO', instituicao: 'OAB' });
    const juiz = await criar('demo.juiz', `Joana Juíza ${sufixo}`, { cargo: 'JUIZ' });
    const busca = async (filtros, extras = {}) => ({
      usuarios: await unidade.intervenientes.pesquisar({ filtros, limite: 100, deslocamento: 0, ...extras }),
      total: await unidade.intervenientes.contar({ filtros }),
    });
    const loginsDe = (resultado) => resultado.usuarios.map((u) => u.id);

    assert.deepEqual(loginsDe(await busca({ texto: `dpe-${sufixo}` })), [dpe], 'pelo login');
    assert.deepEqual(loginsDe(await busca({ texto: `zelia defensora ${sufixo}` })), [dpe], 'pelo nome, sem acento nem caixa');
    assert.deepEqual(loginsDe(await busca({ texto: sufixo, instituicao: 'DPE' })), [dpe], 'pela instituição');
    assert.deepEqual(loginsDe(await busca({ texto: sufixo, cargo: 'ADVOGADO' })), [oab, dpe], 'pelo cargo, em ordem de nome (Álvaro antes de Zélia)');
    assert.deepEqual(loginsDe(await busca({ texto: sufixo, perfilCodigo: 'EXTERNO' })), [oab, juiz, dpe]);
    assert.deepEqual(loginsDe(await busca({ texto: sufixo, perfilCodigo: 'ADMIN' })), []);
    assert.deepEqual(loginsDe(await busca({ texto: sufixo, situacao: 'GERADO' })), [oab, juiz, dpe]);
    assert.deepEqual(loginsDe(await busca({ texto: sufixo, situacao: 'ATIVO' })), []);
    assert.deepEqual(loginsDe(await busca({ texto: '%' })), [], 'curinga neutralizado');
    const pagina = await busca({ texto: sufixo }, { limite: 1, deslocamento: 1 });
    assert.deepEqual([pagina.usuarios.length, pagina.total], [1, 3]);
    assert.deepEqual(await unidade.intervenientes.nomesPorIds([dpe, juiz]), { [dpe]: `Zélia Defensora ${sufixo}`, [juiz]: `Joana Juíza ${sufixo}` });
    assert.deepEqual(await unidade.intervenientes.nomesPorIds([]), {});
  }));

  test('movimentações: só as operações de remessa, da mais recente à mais antiga, com o escopo e o filtro de rótulo', () => comAmbiente(async (unidade) => {
    const x = await semear(unidade);
    const inserir = (vestigio, evento, extras = {}) => unidade.ledger.inserirPendente({
      operationId: `urn:uuid:${crypto.randomUUID()}`, tipoEnvelope: 'OPERACAO_ASSINADA', envelopeJson: '{"operation":{}}', hashCanonico: 'c'.repeat(64),
      comandoJson: JSON.stringify({ autorId: x.responsavel, destinoId: x.destinatario, de: 'Coletado', para: 'EmTransporte' }),
      agregadoId: `agregado-${unico()}`, solicitanteId: x.responsavel, entidadeOrigem: 'vestigio', registroOrigemId: vestigio.id, evento, expiraEm: AGORA,
      vestigioId: vestigio.id, ...extras,
    });
    const nomes = ['VESTIGIO_REMESSA_CRIAR', 'VESTIGIO_REMESSA_RECEBER', 'VESTIGIO_REMESSA_RECUSAR'];
    const lista = (extras = {}) => unidade.ledger.listarMovimentacoes({ nomesDeEvento: nomes, rotulo: x.a.rotuloRE, limite: 100, deslocamento: 0, ...extras });
    const total = (extras = {}) => unidade.ledger.contarMovimentacoes({ nomesDeEvento: nomes, rotulo: x.a.rotuloRE, ...extras });

    const criar = await inserir(x.a, 'VESTIGIO_REMESSA_CRIAR#1');
    await inserir(x.a, 'VESTIGIO_GUARDA_REGISTRAR#1'); // não é remessa
    const receber = await inserir(x.a, 'VESTIGIO_REMESSA_RECEBER#1');
    const outro = await inserir(x.b, 'VESTIGIO_REMESSA_CRIAR#1'); // outro vestígio: o filtro de rótulo o esconde

    const movimentacoes = await lista();
    assert.deepEqual(movimentacoes.map((m) => m.id), [receber, criar], 'da mais recente à mais antiga');
    assert.deepEqual(movimentacoes.map((m) => m.evento), ['VESTIGIO_REMESSA_RECEBER#1', 'VESTIGIO_REMESSA_CRIAR#1']);
    assert.deepEqual([movimentacoes[0].rotuloRE, movimentacoes[0].tipoVestigio, movimentacoes[0].vestigioId, movimentacoes[0].estado], [x.a.rotuloRE, 'Aparelho celular', x.a.id, 'PENDENTE']);
    assert.equal(typeof movimentacoes[0].comandoJson, 'string');
    assert.equal(movimentacoes[0].solicitanteId, x.responsavel);
    assert.equal(await total(), 2);
    assert.deepEqual((await lista({ limite: 1, deslocamento: 1 })).map((m) => m.id), [criar]);
    assert.deepEqual((await lista({ rotulo: x.b.rotuloRE })).map((m) => m.id), [outro]);
    assert.equal((await lista({ rotulo: x.a.rotuloRE.toLowerCase() })).length, 2, 'rótulo sem diferenciar caixa');
    assert.equal(await total({ rotulo: '%' }), 0, 'curinga neutralizado');

    const externo = await criarUsuario(unidade, { perfilCodigo: 'EXTERNO', cargo: 'JUIZ' });
    const escopo = { intervenienteId: externo, agora: AGORA };
    assert.deepEqual([await total({ escopo }), await lista({ escopo })], [0, []], 'sem vínculo: nada');
    await unidade.vinculos.inserir({ intervenienteId: externo, processoId: x.ipe.id, documento: DOCUMENTO, concedidoPorId: x.responsavel, concedidoEm: AGORA });
    assert.equal(await total({ escopo }), 2, 'vínculo ao Ipê: as remessas do vestígio A');
    assert.equal(await total({ escopo, rotulo: x.b.rotuloRE }), 0, 'o vestígio B é do Jatobá');
  }));
}

module.exports = { definirContratoDeConsultas };
