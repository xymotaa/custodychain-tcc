// Autoria: Lucas Barros Mota (2026)
// Contrato do repositório de vínculos (vinculo_processo) e do escopo de leitura que ele impõe aos vestígios. A MESMA suíte
// roda contra o banco em memória (vinculos-repositorio.test.js) e contra o MySQL real (banco.integration.test.js, opt-in),
// para o fake não divergir do SQL e para as restrições de RN03 (triggers e CHECKs) valerem de verdade.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { anoUnico } = require('./anoUnico');
const { listarProcessosPorId, TODOS } = require('./processosDeTeste');

const HASH_DO_VESTIGIO = 'a'.repeat(64);
const HASH_DO_DOCUMENTO = 'd'.repeat(64);
const AGORA = new Date('2027-01-15T08:00:00.000Z');
const DEPOIS = new Date('2027-01-15T10:00:00.000Z');
const AMANHA = new Date('2027-01-16T08:00:00.000Z');
const DOCUMENTO = Object.freeze({ tipo: 'PORTARIA', numero: '1/2027', nome: 'portaria.pdf', sha256: HASH_DO_DOCUMENTO, tamanho: 2048 });

function definirContratoDeVinculos({ test, criarAmbiente }) {
  async function comAmbiente(corpo) {
    const ambiente = await criarAmbiente();
    try {
      await corpo(ambiente.unidade);
    } finally {
      await ambiente.encerrar?.();
    }
  }

  const unico = () => `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  const criarUsuario = (unidade, perfilCodigo, cargo = null) => {
    const sufixo = unico();
    return unidade.intervenientes.criarGerado({
      perfilCodigo, login: `u-${sufixo}`, nome: `Nome ${sufixo}`, did: `did:legal:judge:${sufixo}`, senhaHash: 'hash', cargo,
    });
  };

  async function cenario(unidade) {
    const admin = await criarUsuario(unidade, 'ADMIN');
    const juiz = await criarUsuario(unidade, 'EXTERNO', 'JUIZ');
    const coletor = await criarUsuario(unidade, 'COLETOR');
    const processos = await listarProcessosPorId(unidade);
    return { admin, juiz, coletor, ipe: processos[0], processos };
  }

  const pesquisarVestigios = (unidade, extras = {}) => unidade.vestigios.pesquisar({ ...TODOS, ...extras });

  const vincular = (unidade, c, extras = {}) => unidade.vinculos.inserir({
    intervenienteId: c.juiz, processoId: c.ipe.id, documento: DOCUMENTO, concedidoPorId: c.admin, concedidoEm: AGORA, ...extras,
  });

  async function vestigioArmazenadoEm(unidade, c, processoId, responsavel) {
    const tipo = await unidade.vestigios.buscarTipoPorDescricao('Aparelho celular');
    const id = await unidade.vestigios.inserir({
      processoId, tipoId: tipo.id, rotuloRE: `RE-${anoUnico()}-0001`, rotuloRC: 'RC-2027-001', descricao: 'Smartphone preto.',
      hashVestigio: HASH_DO_VESTIGIO, assetRef: crypto.randomUUID(), criadorId: responsavel, estado: 'Reconhecido',
    });
    await unidade.vestigios.inserirLacre({ vestigioId: id, numero: `LAC-${unico()}`, aplicadoPorId: responsavel, aplicadoEm: AGORA });
    await unidade.vestigios.projetarCadastroConfirmado({ id, estado: 'Coletado', custodianteId: responsavel, em: AGORA });
    await unidade.vestigios.projetarEstado({ id, estado: 'Armazenado', custodianteId: responsavel, em: AGORA });
    return id;
  }

  test('procedimentos: trazem o tipo (processo judicial ou inquérito) e o inquérito sintético existe', () => comAmbiente(async (unidade) => {
    const processos = await listarProcessosPorId(unidade);
    assert.ok(processos.every((p) => ['PROCESSO', 'INQUERITO', 'PIC', 'NOTICIA_DE_FATO'].includes(p.tipo)));
    assert.equal(processos[0].tipo, 'PROCESSO');
    assert.deepEqual(processos.filter((p) => p.tipo === 'INQUERITO').map((p) => p.nomeOperacao), ['Caso Aroeira']);
    const vestigio = await vestigioArmazenadoEm(unidade, await cenario(unidade), processos.find((p) => p.tipo === 'INQUERITO').id, await criarUsuario(unidade, 'COLETOR'));
    assert.equal((await unidade.vestigios.buscarPorId(vestigio)).procedimentoTipo, 'INQUERITO');
  }));

  test('vínculo: grava o documento e a validade, aparece com o nome de quem concedeu e a revogação o tira da lista sem apagá-lo', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const id = await vincular(unidade, c, { validaAte: AMANHA });
    const lista = await unidade.vinculos.listarNaoRevogadosDoUsuario(c.juiz);
    assert.equal(lista.length, 1);
    const [vinculo] = lista;
    assert.deepEqual([vinculo.id, vinculo.processoId, vinculo.procedimentoNumero, vinculo.procedimentoNome, vinculo.procedimentoTipo], [id, c.ipe.id, c.ipe.numero, c.ipe.nomeOperacao, 'PROCESSO']);
    assert.deepEqual(vinculo.documento, DOCUMENTO);
    assert.deepEqual([vinculo.validaAte.toISOString(), vinculo.revogado], [AMANHA.toISOString(), false]);
    assert.match(vinculo.concedidoPorNome, /^Nome /);
    assert.deepEqual((await unidade.vinculos.buscarNaoRevogado({ intervenienteId: c.juiz, processoId: c.ipe.id })).id, id);

    assert.equal(await unidade.vinculos.revogar({ id, revogadoPorId: c.admin, em: DEPOIS }), true);
    assert.equal(await unidade.vinculos.revogar({ id, revogadoPorId: c.admin, em: DEPOIS }), false, 'só se revoga uma vez');
    assert.deepEqual(await unidade.vinculos.listarNaoRevogadosDoUsuario(c.juiz), []);
    assert.equal(await unidade.vinculos.buscarNaoRevogado({ intervenienteId: c.juiz, processoId: c.ipe.id }), null);
    assert.equal((await unidade.vinculos.buscarPorId(id)).revogado, true, 'o registro continua gravado');
  }));

  test('vínculo: um vigente por usuário e procedimento; depois de revogado cabe outro; vários revogados convivem', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const primeiro = await vincular(unidade, c);
    await assert.rejects(vincular(unidade, c), (erro) => erro.code === 'ER_DUP_ENTRY' && /uq_vinculo_vigente/.test(erro.message));
    await unidade.vinculos.revogar({ id: primeiro, revogadoPorId: c.admin, em: AGORA });
    const segundo = await vincular(unidade, c);
    await unidade.vinculos.revogar({ id: segundo, revogadoPorId: c.admin, em: AGORA });
    const terceiro = await vincular(unidade, c);
    assert.deepEqual((await unidade.vinculos.listarNaoRevogadosDoUsuario(c.juiz)).map((v) => v.id), [terceiro]);
    // Outro procedimento ou outro usuário não conflita.
    await vincular(unidade, c, { processoId: c.processos[1].id });
    await vincular(unidade, c, { intervenienteId: c.coletor });
  }));

  test('vigência: não revogado E (validade nula ou futura); vencido não dá acesso mas continua listado', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const consulta = (agora, processoId = c.ipe.id) => unidade.vinculos.possuiVinculoVigente({ intervenienteId: c.juiz, processoId, agora });
    assert.equal(await consulta(AGORA), false, 'sem vínculo');
    const id = await vincular(unidade, c, { validaAte: DEPOIS });
    assert.equal(await consulta(AGORA), true);
    assert.equal(await consulta(DEPOIS), false, 'a validade é exclusiva: no instante do vencimento já venceu');
    assert.equal(await consulta(AMANHA), false);
    assert.equal(await unidade.vinculos.contarVigentesDoUsuario({ intervenienteId: c.juiz, agora: AGORA }), 1);
    assert.equal(await unidade.vinculos.contarVigentesDoUsuario({ intervenienteId: c.juiz, agora: AMANHA }), 0);
    assert.equal((await unidade.vinculos.listarNaoRevogadosDoUsuario(c.juiz)).length, 1, 'o vencido segue listado até ser revogado');
    assert.equal(await consulta(AGORA, c.processos[1].id), false, 'outro procedimento');

    const semValidade = await vincular(unidade, c, { processoId: c.processos[1].id });
    assert.equal(await consulta(AMANHA, c.processos[1].id), true, 'sem validade não vence');
    await unidade.vinculos.revogar({ id: semValidade, revogadoPorId: c.admin, em: AGORA });
    assert.equal(await consulta(AGORA, c.processos[1].id), false, 'revogado');
    await unidade.vinculos.revogar({ id, revogadoPorId: c.admin, em: AGORA });
    assert.equal(await consulta(AGORA), false);
  }));

  test('escopo de leitura: procedimentos, listagem e arquivo (inclusive a busca por hash) só devolvem o que tem vínculo vigente', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const noIpe = await vestigioArmazenadoEm(unidade, c, c.ipe.id, c.coletor);
    const noJatoba = await vestigioArmazenadoEm(unidade, c, c.processos[1].id, c.coletor);
    const escopo = (agora = AGORA) => ({ intervenienteId: c.juiz, agora });
    const ids = (itens) => itens.map((v) => v.id);

    assert.deepEqual(await listarProcessosPorId(unidade, { escopo: escopo() }), [], 'sem vínculo: nada');
    assert.deepEqual(await pesquisarVestigios(unidade, { escopo: escopo() }), []);
    const vazio = await pesquisarVestigios(unidade, { filtros: { hash: HASH_DO_VESTIGIO }, escopo: escopo() });
    assert.deepEqual([await unidade.vestigios.contar({ filtros: { hash: HASH_DO_VESTIGIO }, escopo: escopo() }), vazio], [0, []], 'a busca por hash também respeita o escopo');

    const vinculo = await vincular(unidade, c, { validaAte: DEPOIS });
    assert.deepEqual((await listarProcessosPorId(unidade, { escopo: escopo() })).map((p) => p.id), [c.ipe.id]);
    assert.ok(ids(await pesquisarVestigios(unidade, { escopo: escopo() })).includes(noIpe));
    assert.ok(!ids(await pesquisarVestigios(unidade, { escopo: escopo() })).includes(noJatoba));
    const filtros = { estados: ['Armazenado'], hash: HASH_DO_VESTIGIO };
    const arquivo = await pesquisarVestigios(unidade, { filtros, escopo: escopo() });
    assert.ok(ids(arquivo).includes(noIpe) && !ids(arquivo).includes(noJatoba));
    assert.equal(await unidade.vestigios.contar({ filtros, escopo: escopo() }), arquivo.length, 'a contagem usa o mesmo escopo da página');

    const global = await pesquisarVestigios(unidade, { filtros });
    assert.ok(ids(global).includes(noJatoba), 'sem escopo (Admin, Central, Perito) a visão é global');
    assert.ok((await listarProcessosPorId(unidade)).length > 1);

    assert.deepEqual(await listarProcessosPorId(unidade, { escopo: escopo(DEPOIS) }), [], 'vencido');
    await unidade.vinculos.revogar({ id: vinculo, revogadoPorId: c.admin, em: AGORA });
    assert.deepEqual(await listarProcessosPorId(unidade, { escopo: escopo() }), [], 'revogado');
    assert.deepEqual(ids(await pesquisarVestigios(unidade, { escopo: { intervenienteId: c.coletor, agora: AGORA } })), [], 'outro usuário não herda o vínculo');
  }));

  test('R-08 procedimento pelo número: grava ATIVO, acha por qualquer das chaves (sem diferenciar maiúsculas) e o número repetido é ER_DUP_ENTRY', () => comAmbiente(async (unidade) => {
    const numero = `IPL ${unico().toUpperCase()}/2027`;
    assert.equal(await unidade.vestigios.buscarProcessoPorNumeros([numero]), null);
    assert.equal(await unidade.vestigios.buscarProcessoPorNumeros([]), null, 'sem chave não há busca');
    const id = await unidade.vestigios.inserirProcesso({ numero, tipo: 'PIC', nomeOperacao: 'Caso Cedro' });
    const esperado = { id, numero, tipo: 'PIC', nomeOperacao: 'Caso Cedro', situacao: 'ATIVO' };
    assert.deepEqual(await unidade.vestigios.buscarProcessoPorNumeros(['outra-chave', numero.toLowerCase()]), esperado);
    assert.deepEqual(await unidade.vestigios.buscarProcessoPorId(id), { id });
    assert.deepEqual((await listarProcessosPorId(unidade, { texto: numero })).map((p) => [p.id, p.tipo, p.nomeOperacao]), [[id, 'PIC', 'Caso Cedro']]);
    await assert.rejects(unidade.vestigios.inserirProcesso({ numero: numero.toLowerCase(), tipo: 'PIC' }),
      (erro) => erro.code === 'ER_DUP_ENTRY' && /uq_processo_numero/.test(erro.message));
    const semNome = await unidade.vestigios.inserirProcesso({ numero: `${numero}-B`, tipo: 'INQUERITO' });
    assert.equal((await unidade.vestigios.buscarProcessoPorNumeros([`${numero}-B`])).nomeOperacao, null);
    assert.ok(semNome);
  }));

  test('R-08 vínculo de criação: quem concedeu é o próprio titular e a leitura devolve concedidoPorId', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const delegado = await criarUsuario(unidade, 'COLETOR', 'DELEGADO');
    const processoId = await unidade.vestigios.inserirProcesso({ numero: `IPL ${unico().toUpperCase()}/2027`, tipo: 'INQUERITO' });
    const id = await unidade.vinculos.inserir({
      intervenienteId: delegado, processoId, documento: { ...DOCUMENTO, tipo: 'OUTRO', numero: null, nome: `termo-registro-procedimento-${processoId}.json` },
      concedidoPorId: delegado, concedidoEm: AGORA,
    });
    const [vinculo] = await unidade.vinculos.listarNaoRevogadosDoUsuario(delegado);
    assert.deepEqual([vinculo.id, vinculo.intervenienteId, vinculo.concedidoPorId, vinculo.documento.tipo], [id, delegado, delegado, 'OUTRO']);
    assert.equal(await unidade.vinculos.possuiVinculoVigente({ intervenienteId: delegado, processoId, agora: AGORA }), true);
    assert.equal((await unidade.vinculos.buscarPorId(await vincular(unidade, c))).concedidoPorId, c.admin, 'o vínculo concedido pelo admin');
  }));

  test('usuário: cargo, instituição e matrícula ficam gravados e voltam na leitura', () => comAmbiente(async (unidade) => {
    const sufixo = unico();
    const id = await unidade.intervenientes.criarGerado({
      perfilCodigo: 'EXTERNO', login: `d-${sufixo}`, nome: 'Defensora', did: `did:legal:judge:${sufixo}`, senhaHash: 'h', cargo: 'ADVOGADO', instituicao: 'DPE', matricula: 'M-123',
    });
    const usuario = await unidade.intervenientes.buscarPorId(id);
    assert.deepEqual([usuario.cargo, usuario.instituicao, usuario.matricula], ['ADVOGADO', 'DPE', 'M-123']);
    const delegado = await unidade.intervenientes.buscarPorId(await criarUsuario(unidade, 'COLETOR', 'DELEGADO'));
    assert.deepEqual([delegado.cargo, delegado.instituicao ?? null, delegado.matricula ?? null], ['DELEGADO', null, null]);
  }));
}

module.exports = { definirContratoDeVinculos };
