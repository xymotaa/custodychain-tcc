// Autoria: Lucas Barros Mota (2026)
// Contrato do repositório de vestígios. A MESMA suíte roda contra o banco em memória (vestigios-repositorio.test.js)
// e contra o MySQL real (banco.integration.test.js, opt-in), para o fake não divergir do SQL.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { anoUnico } = require('./anoUnico');
const { listarProcessosPorId } = require('./processosDeTeste');

const HASH = 'a'.repeat(64);
const HASH_DO_ANEXO = 'b'.repeat(64);
const AGORA = new Date('2027-01-15T08:00:00.000Z');
const DATA_HORA_DA_COLETA = new Date('2027-01-15T07:30:15.123Z');

/**
 * @param {object} cfg
 * @param {Function} cfg.test
 * @param {() => Promise<{ unidade: object, encerrar?: Function }>} cfg.criarAmbiente  ambiente ISOLADO por teste
 */
function definirContratoDeVestigios({ test, criarAmbiente }) {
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

  const criarUsuario = (unidade, perfilCodigo = 'COLETOR') => {
    const sufixo = unico();
    return unidade.intervenientes.criarGerado({ perfilCodigo, login: `u-${sufixo}`, nome: `Nome ${sufixo}`, did: `did:legal:delegate:${sufixo}`, senhaHash: 'hash' });
  };

  async function criarVestigio(unidade, criadorId, { rotuloRE, rotuloRC = 'RC-2027-001', lacre = `LAC-${unico()}`, anexo = null, assetRef = crypto.randomUUID(), atributos = null } = {}) {
    const [processo] = await listarProcessosPorId(unidade);
    const tipo = await unidade.vestigios.buscarTipoPorDescricao('Aparelho celular');
    const id = await unidade.vestigios.inserir({
      processoId: processo.id, tipoId: tipo.id, rotuloRE: rotuloRE ?? `RE-${anoUnico()}-0001`, rotuloRC, descricao: 'Smartphone preto, tela trincada.',
      hashVestigio: HASH, assetRef, criadorId, estado: 'Reconhecido',
      localColeta: 'Sala 3, Delegacia Central', dataHoraColeta: DATA_HORA_DA_COLETA, atributos,
    });
    await unidade.vestigios.inserirLacre({ vestigioId: id, numero: lacre, aplicadoPorId: criadorId, aplicadoEm: AGORA });
    if (anexo) {
      await unidade.vestigios.inserirAnexo({
        vestigioId: id, tipo: 'OUTRO', nomeArquivo: 'foto.jpg', caminhoRelativo: HASH_DO_ANEXO, hashSha256: HASH_DO_ANEXO, tamanhoBytes: 1234, enviadoPorId: criadorId,
      });
    }
    return { id, processo, lacre };
  }

  test('processos e tipos de vestígio do formulário existem', () => comAmbiente(async (unidade) => {
    const processos = await listarProcessosPorId(unidade);
    assert.ok(processos.length >= 1);
    assert.match(processos[0].id, /^[1-9]\d*$/);
    assert.ok(processos[0].numero.length > 0 && processos[0].nomeOperacao.length > 0);
    assert.deepEqual(await unidade.vestigios.buscarProcessoPorId(processos[0].id), { id: processos[0].id });
    assert.equal(await unidade.vestigios.buscarProcessoPorId('999999999'), null);
    for (const descricao of ['Aparelho celular', 'Computador', 'Mídia de armazenamento', 'Documento', 'Material biológico', 'Arma', 'Outro']) {
      assert.equal((await unidade.vestigios.buscarTipoPorDescricao(descricao)).descricao, descricao);
    }
    assert.equal(await unidade.vestigios.buscarTipoPorDescricao('Inventado'), null);
  }));

  test('tipos do catálogo de atributos existem e `buscarTipoPorDescricao` devolve a categoria que chaveia o catálogo', () => comAmbiente(async (unidade) => {
    const { catalogo } = require('../src/domain/atributos');
    for (const { descricao, categoria } of catalogo.tipos) {
      const tipo = await unidade.vestigios.buscarTipoPorDescricao(descricao);
      assert.deepEqual(tipo, { id: tipo?.id, descricao, categoria });
    }
  }));

  test('os atributos do tipo voltam idênticos (objeto) na leitura; sem atributos é null', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const atributos = { calibre: '.40', municiada: true, quantidadeMunicoes: 12, numeroSerie: 'SINT-0001' };
    const { id } = await criarVestigio(unidade, criador, { atributos });
    assert.deepEqual((await unidade.vestigios.buscarPorId(id)).atributos, atributos);
    const { id: outro } = await criarVestigio(unidade, criador);
    assert.equal((await unidade.vestigios.buscarPorId(outro)).atributos, null);
  }));

  test('o vestígio nasce "de intenção": Reconhecido, PENDENTE, sem custodiante, responsável = criador, com lacre e anexo', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const { id, processo, lacre } = await criarVestigio(unidade, criador, { anexo: true });
    const v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual(
      [v.id, v.processoId, v.tipo, v.lacre, v.estado, v.ancoragem, v.custodianteId, v.criadorId, v.responsavelId],
      [id, processo.id, 'Aparelho celular', lacre, 'Reconhecido', 'PENDENTE', null, criador, criador],
    );
    assert.equal(v.descricao, 'Smartphone preto, tela trincada.');
    assert.equal(v.localColeta, 'Sala 3, Delegacia Central');
    assert.equal(v.dataHoraColeta.toISOString(), DATA_HORA_DA_COLETA.toISOString(), 'L1: o instante da coleta volta idêntico (UTC, ms)');
    assert.equal(v.hashGravado, HASH);
    assert.deepEqual(v.anexo, { nome: 'foto.jpg', tamanho: 1234, sha256: HASH_DO_ANEXO });
    assert.match(v.responsavelDid, /^did:legal:delegate:/);
    assert.ok(v.criadoEm instanceof Date);
    assert.equal((await unidade.vestigios.buscarPorRotuloDeEvidencia(v.rotuloRE)).id, id);
    assert.equal((await unidade.vestigios.buscarPorId('999999999')), null);
  }));

  test('R1: lacre vigente = maior id que não é reserva; rompimento guarda a justificativa; o substituto reservado só vigora ao ativar', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const { id, lacre } = await criarVestigio(unidade, criador);
    let v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual([v.lacreVigente, v.lacreRompido, v.lacreAnteriorNumero], [lacre, false, null]);

    await unidade.vestigios.romperLacre({ vestigioId: id, rompidoPorId: criador, em: AGORA, justificativa: 'Exame do aparelho.' });
    v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual([v.lacreVigente, v.lacreRompido, v.lacreVigenteJustificativa], [lacre, true, 'Exame do aparelho.']);

    const novo = `LAC-NOVO-${unico()}`;
    const reservadoId = await unidade.vestigios.inserirLacre({
      vestigioId: id, numero: novo, aplicadoPorId: criador, aplicadoEm: AGORA, lacreAnteriorId: v.lacreVigenteId, situacao: 'SUBSTITUIDO',
    });
    assert.match(reservadoId, /^[1-9]\d*$/);
    v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual([v.lacreVigente, v.lacreRompido], [lacre, true], 'a reserva não é o lacre vigente');
    await assert.rejects(
      unidade.vestigios.inserirLacre({ vestigioId: id, numero: novo, aplicadoPorId: criador, aplicadoEm: AGORA }),
      (erro) => erro.code === 'ER_DUP_ENTRY' && /uq_lacre_numero/.test(erro.message),
    );

    await unidade.vestigios.ativarLacreSubstituto({ id: reservadoId });
    await unidade.vestigios.ativarLacreSubstituto({ id: reservadoId });
    v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual(
      [v.lacre, v.lacreVigente, v.lacreRompido, v.lacreAnteriorNumero, v.lacreAnteriorJustificativa],
      [lacre, novo, false, lacre, 'Exame do aparelho.'],
      'o lacre do cadastro segue o mesmo (hashVestigio); o vigente é o novo',
    );
  }));

  test('confirmação do ledger (TX2) muda estado, ancoragem e custodiante uma única vez; a falha só toca a ancoragem', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const outro = await criarUsuario(unidade, 'CUSTODIA');
    const { id } = await criarVestigio(unidade, criador);
    await unidade.vestigios.projetarCadastroConfirmado({ id, estado: 'Coletado', custodianteId: criador, em: AGORA });
    let v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual([v.estado, v.ancoragem, v.custodianteId, v.responsavelId], ['Coletado', 'ANCORADO', criador, criador]);

    await unidade.vestigios.projetarCadastroConfirmado({ id, estado: 'Recebido', custodianteId: outro, em: AGORA });
    await unidade.vestigios.marcarAncoragemFalha(id);
    v = await unidade.vestigios.buscarPorId(id);
    assert.deepEqual([v.estado, v.ancoragem, v.custodianteId], ['Coletado', 'ANCORADO', criador], 'reaplicar não altera o que já foi confirmado');

    const { id: idFalho } = await criarVestigio(unidade, criador);
    await unidade.vestigios.marcarAncoragemFalha(idFalho);
    v = await unidade.vestigios.buscarPorId(idFalho);
    assert.deepEqual([v.estado, v.ancoragem, v.custodianteId], ['Reconhecido', 'FALHA', null]);
  }));

  test('RE: próximo número do ano e RC reaproveitado por processo; chaves duplicadas lançam ER_DUP_ENTRY nomeando a restrição', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const ano = anoUnico();
    assert.equal(await unidade.vestigios.proximoNumeroDoRE(ano), 1);
    const primeiro = await criarVestigio(unidade, criador, { rotuloRE: `RE-${ano}-0001`, rotuloRC: `RC-${ano}-009` });
    assert.equal(await unidade.vestigios.proximoNumeroDoRE(ano), 2);
    await criarVestigio(unidade, criador, { rotuloRE: `RE-${ano}-0007` });
    assert.equal(await unidade.vestigios.proximoNumeroDoRE(ano), 8);
    assert.equal(await unidade.vestigios.proximoNumeroDoRE(ano + 1), 1, 'outro ano reinicia');
    assert.equal(await unidade.vestigios.buscarRotuloDeConjunto(primeiro.processo.id) !== null, true);

    await assert.rejects(criarVestigio(unidade, criador, { rotuloRE: `RE-${ano}-0001` }), (erro) => {
      assert.equal(erro.code, 'ER_DUP_ENTRY');
      assert.match(erro.message, /uq_vestigio_rotulo_evidencia/);
      return true;
    });
    const assetRef = crypto.randomUUID();
    await criarVestigio(unidade, criador, { assetRef });
    await assert.rejects(criarVestigio(unidade, criador, { assetRef }), (erro) => erro.code === 'ER_DUP_ENTRY' && /uq_vestigio_asset_ref/.test(erro.message));
    await assert.rejects(criarVestigio(unidade, criador, { lacre: primeiro.lacre.toLowerCase() }), (erro) => erro.code === 'ER_DUP_ENTRY' && /uq_lacre_numero/.test(erro.message));
  }));

  test('pesquisar devolve os vestígios em ordem de cadastro (id), do mais recente ao mais antigo quando decrescente', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const a = await criarVestigio(unidade, criador);
    const b = await criarVestigio(unidade, criador);
    // O banco real é compartilhado e cresce: lê-se do fim (decrescente) para que a e b caiam sempre na primeira página.
    const maisRecentesPrimeiro = (await unidade.vestigios.pesquisar({ ordenacao: { campo: 'cadastro', direcao: 'desc' }, limite: 100, deslocamento: 0 })).map((v) => v.id);
    assert.ok(maisRecentesPrimeiro.indexOf(b.id) >= 0 && maisRecentesPrimeiro.indexOf(b.id) < maisRecentesPrimeiro.indexOf(a.id));
  }));

  test('operações do vestígio no outbox: vestigioId gravado e listarDoVestigio em ordem', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const { id } = await criarVestigio(unidade, criador);
    const outro = await criarVestigio(unidade, criador);
    const inserir = (vestigioId, ordinal) => unidade.ledger.inserirPendente({
      operationId: `urn:uuid:${crypto.randomUUID()}`, tipoEnvelope: 'OPERACAO_ASSINADA', envelopeJson: '{"operation":{}}',
      hashCanonico: 'c'.repeat(64), comandoJson: '{}', agregadoId: `agregado-${unico()}`, solicitanteId: criador,
      entidadeOrigem: 'vestigio', registroOrigemId: vestigioId, evento: `VESTIGIO_COLETA_REGISTRAR#${ordinal}`, expiraEm: AGORA, vestigioId,
    });
    const primeira = await inserir(id, 1);
    const segunda = await inserir(id, 2);
    await inserir(outro.id, 1);
    const operacoes = await unidade.ledger.listarDoVestigio(id);
    assert.deepEqual(operacoes.map((o) => o.id), [primeira, segunda]);
    assert.ok(operacoes.every((o) => o.vestigioId === id && o.envelopeJson === '{"operation":{}}'));
    assert.deepEqual(await unidade.ledger.listarDoVestigio('999999999'), []);
  }));
  test('arquivo (T-06): só Armazenado; filtros por hash do vestígio ou do anexo, procedimento, responsável e categoria; página e total', () => comAmbiente(async (unidade) => {
    const responsavel = await criarUsuario(unidade);
    const nome = (await unidade.intervenientes.buscarPorId(responsavel)).nome;
    const armazenar = async (opcoes) => {
      const vestigio = await criarVestigio(unidade, responsavel, opcoes);
      await unidade.vestigios.projetarCadastroConfirmado({ id: vestigio.id, estado: 'Coletado', custodianteId: responsavel, em: AGORA });
      await unidade.vestigios.projetarEstado({ id: vestigio.id, estado: 'Armazenado', custodianteId: responsavel, em: AGORA });
      return vestigio;
    };
    const comAnexo = await armazenar({ anexo: true });
    const semAnexo = await armazenar({});
    const coletado = await criarVestigio(unidade, responsavel); // não armazenado: fora do inventário
    const ordemDoArquivo = { campo: 'cadastro', direcao: 'desc' };
    const consulta = (filtros, extras = {}) => ({ filtros: { estados: ['Armazenado'], responsavel: nome, ...filtros }, ordenacao: ordemDoArquivo, limite: 20, deslocamento: 0, ...extras });
    const busca = async (filtros, extras) => {
      const parametros = consulta(filtros, extras);
      return { itens: await unidade.vestigios.pesquisar(parametros), total: await unidade.vestigios.contar(parametros) };
    };

    const todos = await busca({});
    assert.deepEqual(todos.itens.map((v) => v.id), [semAnexo.id, comAnexo.id], 'mais recente primeiro; Coletado fora');
    assert.equal(todos.total, 2);
    assert.ok(!todos.itens.some((v) => v.id === coletado.id));
    assert.deepEqual([todos.itens[1].categoria, todos.itens[1].procedimentoNumero.length > 0, todos.itens[1].anexo.sha256], ['APARELHO_CELULAR', true, HASH_DO_ANEXO]);

    assert.equal((await busca({ hash: HASH })).total, 2, 'hash do vestígio');
    assert.deepEqual((await busca({ hash: HASH_DO_ANEXO })).itens.map((v) => v.id), [comAnexo.id], 'hash do anexo');
    assert.equal((await busca({ hash: 'e'.repeat(64) })).total, 0);
    assert.equal((await busca({ categoria: 'ARMA' })).total, 0);
    assert.equal((await busca({ categoria: 'APARELHO_CELULAR' })).total, 2);
    assert.equal((await busca({ procedimento: comAnexo.processo.nomeOperacao.slice(0, 4) })).total, 2, 'nome da operação, sem diferenciar caixa');
    assert.equal((await busca({ procedimento: comAnexo.processo.numero.toLowerCase() })).total, 2, 'número do procedimento');
    assert.equal((await busca({ procedimento: 'SINTETICO-9999' })).total, 0);
    assert.equal((await busca({ responsavel: 'ninguem com esse nome' })).total, 0);

    const pagina = await busca({}, { limite: 1, deslocamento: 1 });
    assert.deepEqual([pagina.total, pagina.itens.map((v) => v.id)], [2, [comAnexo.id]]);
    // Curingas do LIKE digitados pelo usuário não casam tudo; o texto é parâmetro, nunca SQL.
    assert.equal((await busca({ responsavel: '%' })).total, 0);
    assert.equal((await busca({ procedimento: "' OR 1=1 --" })).total, 0);
    const categorias = await unidade.vestigios.listarCategorias();
    assert.ok(categorias.some((c) => c.codigo === 'ARMA' && c.rotulo === 'Arma'));
  }));
}

module.exports = { definirContratoDeVestigios };
