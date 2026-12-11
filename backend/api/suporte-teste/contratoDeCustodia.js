// Autoria: Lucas Barros Mota (2026)
// Contrato dos repositórios do ciclo de custódia (movimentacao, pericia, laudo, armazenamento) e das projeções de
// vestigio/lacre. A MESMA suíte roda contra o banco em memória (custodia-repositorio.test.js) e contra o MySQL real
// (banco.integration.test.js, opt-in), para o fake não divergir do SQL e para as restrições (RN03, RN16) valerem.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { anoUnico } = require('./anoUnico');
const { listarProcessosPorId } = require('./processosDeTeste');

const HASH = 'a'.repeat(64);
const AGORA = new Date('2027-01-15T08:00:00.000Z');
const DEPOIS = new Date('2027-01-15T09:00:00.000Z');

function definirContratoDeCustodia({ test, criarAmbiente }) {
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
  const novaOperacao = () => `urn:uuid:${crypto.randomUUID()}`;

  const criarUsuario = (unidade, perfilCodigo) => {
    const sufixo = unico();
    return unidade.intervenientes.criarGerado({ perfilCodigo, login: `u-${sufixo}`, nome: `Nome ${sufixo}`, did: `did:legal:custodian:${sufixo}`, senhaHash: 'hash' });
  };

  async function criarVestigio(unidade, criadorId) {
    const [processo] = await listarProcessosPorId(unidade);
    const tipo = await unidade.vestigios.buscarTipoPorDescricao('Aparelho celular');
    const id = await unidade.vestigios.inserir({
      processoId: processo.id, tipoId: tipo.id, rotuloRE: `RE-${anoUnico()}-0001`, rotuloRC: 'RC-2027-001', descricao: 'Smartphone preto.',
      hashVestigio: HASH, assetRef: crypto.randomUUID(), criadorId, estado: 'Reconhecido',
    });
    await unidade.vestigios.inserirLacre({ vestigioId: id, numero: `LAC-${unico()}`, aplicadoPorId: criadorId, aplicadoEm: AGORA });
    return { id, processoId: processo.id };
  }

  async function cenario(unidade) {
    const coletor = await criarUsuario(unidade, 'COLETOR');
    const central = await criarUsuario(unidade, 'CUSTODIA');
    const perito = await criarUsuario(unidade, 'PERITO');
    const vestigio = await criarVestigio(unidade, coletor);
    await unidade.vestigios.projetarCadastroConfirmado({ id: vestigio.id, estado: 'Coletado', custodianteId: coletor, em: AGORA });
    return { coletor, central, perito, ...vestigio };
  }

  const inserirRemessa = (unidade, c, extras = {}) => unidade.custodia.inserirRemessa({
    vestigioId: c.id, origemId: c.coletor, destinoId: c.central, criadoPorId: c.coletor, estadoAnterior: 'Coletado',
    remessaOperationId: novaOperacao(), saidaEm: AGORA, ...extras,
  });

  test('a remessa nasce PENDENTE e aparece no vestígio com o DID do destino; a TX2 projeta estado, etapa, fase e custodiante', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const operacao = novaOperacao();
    const movimentacaoId = await inserirRemessa(unidade, c, { remessaOperationId: operacao });
    let v = await unidade.vestigios.buscarPorId(c.id);
    assert.equal(v.estado, 'Coletado', 'a intenção da TX1 não muda o estado de domínio');
    assert.deepEqual([v.remessaPendente.movimentacaoId, v.remessaPendente.origemId, v.remessaPendente.destinoId, v.remessaPendente.estadoAnterior, v.remessaPendente.remessaOperationId],
      [movimentacaoId, c.coletor, c.central, 'Coletado', operacao]);
    assert.match(v.remessaPendente.destinoDid, /^did:legal:custodian:/);
    assert.ok(v.remessaPendente.em instanceof Date);
    assert.deepEqual([v.etapa, v.fase], [4, 'EXTERNA']);

    await unidade.vestigios.projetarEstado({ id: c.id, estado: 'EmTransporte', custodianteId: c.coletor, em: DEPOIS });
    v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.estado, v.etapa, v.fase, v.custodianteId], ['EmTransporte', 6, 'EXTERNA', c.coletor]);
    await unidade.vestigios.projetarEstado({ id: c.id, estado: 'Recebido', custodianteId: c.central, em: DEPOIS });
    v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.estado, v.etapa, v.fase, v.responsavelId], ['Recebido', 7, 'INTERNA', c.central]);
  }));

  test('recebimento: só o resultado da conferência é gravado, uma vez; RN16 impede que o criador aprove', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const id = await inserirRemessa(unidade, c);
    await assert.rejects(unidade.custodia.projetarRemessaAceita({ id, aprovadoPorId: c.coletor, lacreConfere: true, em: DEPOIS }), (erro) => /rn16/i.test(erro.message));
    assert.equal((await unidade.custodia.buscarRemessa(id)).situacao, 'PENDENTE');

    await unidade.custodia.projetarRemessaAceita({ id, aprovadoPorId: c.central, lacreConfere: false, em: DEPOIS });
    let remessa = await unidade.custodia.buscarRemessa(id);
    assert.deepEqual([remessa.situacao, remessa.lacreConfere, remessa.aprovadoPorId], ['ACEITA', false, c.central]);
    await unidade.custodia.projetarRemessaAceita({ id, aprovadoPorId: c.perito, lacreConfere: true, em: DEPOIS });
    remessa = await unidade.custodia.buscarRemessa(id);
    assert.deepEqual([remessa.lacreConfere, remessa.aprovadoPorId], [false, c.central], 'reaplicar a projeção não muda o que já foi confirmado');
    assert.equal((await unidade.vestigios.buscarPorId(c.id)).remessaPendente, null, 'remessa aceita deixa de ser pendente');
  }));

  test('recusa guarda o texto só no MySQL; falha do ledger vira FALHA; a remessa pendente é sempre a mais recente', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const falha = await inserirRemessa(unidade, c);
    const recusada = await inserirRemessa(unidade, c);
    const pendente = await inserirRemessa(unidade, c, { estadoAnterior: 'Recebido' });
    await unidade.custodia.marcarRemessaFalha(falha);
    await unidade.custodia.projetarRemessaRecusada({ id: recusada, recusadaPorId: c.central, motivo: 'Embalagem violada.', em: DEPOIS });
    await unidade.custodia.marcarRemessaFalha(recusada);

    assert.equal((await unidade.custodia.buscarRemessa(falha)).situacao, 'FALHA');
    const r = await unidade.custodia.buscarRemessa(recusada);
    assert.deepEqual([r.situacao, r.motivoRecusa, r.aprovadoPorId], ['RECUSADA', 'Embalagem violada.', c.central], 'só a PENDENTE vira FALHA');
    const v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.remessaPendente.movimentacaoId, v.remessaPendente.estadoAnterior], [pendente, 'Recebido']);
    await assert.rejects(inserirRemessa(unidade, c, { remessaOperationId: (await unidade.custodia.buscarRemessa(pendente)).remessaOperationId }), (erro) => erro.code === 'ER_DUP_ENTRY');
  }));

  test('perícia e laudo: versões nunca se sobrescrevem, só a confirmada vale e (numero, versao) é único', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const periciaId = await unidade.custodia.inserirPericiaEmExecucao({ vestigioId: c.id, processoId: c.processoId, peritoId: c.perito, em: AGORA });
    assert.deepEqual(await unidade.custodia.buscarUltimaPericia(c.id), { id: periciaId, situacao: 'EM_EXECUCAO' });
    assert.equal(await unidade.custodia.buscarLaudoVigente(c.id), null);
    assert.equal(await unidade.custodia.maiorVersaoDoLaudo(c.id), 0);

    const numero = `LD-${unico()}`.slice(0, 40);
    const texto = 'Conclusão com acentuação: não há indícios.\nSegunda linha.';
    const v1 = await unidade.custodia.inserirLaudo({
      periciaId, numero, versao: 1, laudoAnteriorId: null, conteudo: texto, hashLaudo: 'b'.repeat(64), hashVestigios: 'c'.repeat(64),
    });
    assert.equal(await unidade.custodia.maiorVersaoDoLaudo(c.id), 1);
    assert.equal(await unidade.custodia.buscarLaudoVigente(c.id), null, 'laudo ainda não confirmado pelo ledger não vale');
    await assert.rejects(unidade.custodia.inserirLaudo({
      periciaId, numero, versao: 1, laudoAnteriorId: null, conteudo: 'outro', hashLaudo: 'd'.repeat(64), hashVestigios: 'c'.repeat(64),
    }), (erro) => erro.code === 'ER_DUP_ENTRY');

    await unidade.custodia.confirmarLaudo({ id: v1, assinadoPorId: c.perito, em: DEPOIS });
    await unidade.custodia.confirmarLaudo({ id: v1, assinadoPorId: c.central, em: new Date('2027-02-01T00:00:00.000Z') });
    let vigente = await unidade.custodia.buscarLaudoVigente(c.id);
    assert.deepEqual([vigente.id, vigente.versao, vigente.conteudo, vigente.hashLaudo, vigente.hashVestigios], [v1, 1, texto, 'b'.repeat(64), 'c'.repeat(64)]);
    assert.equal(vigente.assinadoEm.getTime(), DEPOIS.getTime(), 'a confirmação é única');

    const v3 = await unidade.custodia.inserirLaudo({
      periciaId, numero, versao: 3, laudoAnteriorId: v1, conteudo: 'Retificação.', hashLaudo: 'e'.repeat(64), hashVestigios: 'c'.repeat(64),
    });
    assert.equal(await unidade.custodia.maiorVersaoDoLaudo(c.id), 3);
    assert.equal((await unidade.custodia.buscarLaudoVigente(c.id)).versao, 1, 'a versão 3 ainda não foi confirmada');
    await unidade.custodia.confirmarLaudo({ id: v3, assinadoPorId: c.perito, em: DEPOIS });
    vigente = await unidade.custodia.buscarLaudoVigente(c.id);
    assert.deepEqual([vigente.versao, vigente.conteudo], [3, 'Retificação.']);
    assert.deepEqual((await unidade.custodia.listarLaudosConfirmados(c.id)).map((l) => [l.versao, l.conteudo]), [[1, texto], [3, 'Retificação.']]);

    await unidade.custodia.concluirPericia({ id: periciaId, em: DEPOIS });
    await unidade.custodia.concluirPericia({ id: periciaId, em: DEPOIS });
    assert.deepEqual(await unidade.custodia.buscarUltimaPericia(c.id), { id: periciaId, situacao: 'CONCLUIDA' });
  }));

  test('o laudo sem perícia do vestígio não aparece para outro vestígio', () => comAmbiente(async (unidade) => {
    const a = await cenario(unidade);
    const b = await cenario(unidade);
    const periciaId = await unidade.custodia.inserirPericiaEmExecucao({ vestigioId: a.id, processoId: a.processoId, peritoId: a.perito, em: AGORA });
    const laudoId = await unidade.custodia.inserirLaudo({
      periciaId, numero: `LD-${unico()}`.slice(0, 40), versao: 1, laudoAnteriorId: null, conteudo: 'x', hashLaudo: 'b'.repeat(64), hashVestigios: 'c'.repeat(64),
    });
    await unidade.custodia.confirmarLaudo({ id: laudoId, assinadoPorId: a.perito, em: DEPOIS });
    assert.equal((await unidade.custodia.buscarLaudoVigente(a.id)).id, laudoId);
    assert.equal(await unidade.custodia.buscarLaudoVigente(b.id), null);
    assert.equal(await unidade.custodia.buscarUltimaPericia(b.id), null);
  }));

  test('laudo em PDF: o anexo LAUDO liga o arquivo ao laudo (conteúdo nulo) e nunca vira o anexo do cadastro do vestígio', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    assert.equal((await unidade.vestigios.buscarPorId(c.id)).anexo, null);
    const periciaId = await unidade.custodia.inserirPericiaEmExecucao({ vestigioId: c.id, processoId: c.processoId, peritoId: c.perito, em: AGORA });
    const sha256 = crypto.randomBytes(32).toString('hex');
    const anexoPdfId = await unidade.vestigios.inserirAnexo({
      vestigioId: c.id, tipo: 'LAUDO', nomeArquivo: 'laudo.pdf', caminhoRelativo: sha256, hashSha256: sha256, tamanhoBytes: 2048, enviadoPorId: c.perito,
    });
    const laudoId = await unidade.custodia.inserirLaudo({
      periciaId, numero: `LD-${unico()}`.slice(0, 40), versao: 1, laudoAnteriorId: null, anexoPdfId, hashLaudo: sha256, hashVestigios: 'c'.repeat(64),
    });
    await unidade.custodia.confirmarLaudo({ id: laudoId, assinadoPorId: c.perito, em: DEPOIS });

    const vigente = await unidade.custodia.buscarLaudoVigente(c.id);
    assert.deepEqual([vigente.conteudo, vigente.arquivo], [null, { id: anexoPdfId, nome: 'laudo.pdf', tamanho: 2048, sha256 }]);
    assert.deepEqual((await unidade.custodia.listarLaudosConfirmados(c.id)).map((l) => l.arquivo?.sha256), [sha256]);
    assert.equal((await unidade.vestigios.buscarPorId(c.id)).anexo, null, 'o PDF do laudo não é o anexo do cadastro (senão o hashVestigio mudaria)');
  }));

  test('armazenamento e rompimento do lacre: gravados na TX2; só o lacre intacto é rompido, uma vez', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    assert.equal(await unidade.custodia.buscarArmazenamentoAtual(c.id), null);
    const armazenamentoId = await unidade.custodia.inserirArmazenamento({ vestigioId: c.id, recebidoPorId: c.central, em: DEPOIS });
    assert.deepEqual(await unidade.custodia.buscarArmazenamentoAtual(c.id), { id: armazenamentoId, recebidoPorId: c.central });

    assert.equal((await unidade.vestigios.buscarPorId(c.id)).lacreSituacao, 'INTACTO');
    await unidade.vestigios.romperLacre({ vestigioId: c.id, rompidoPorId: c.perito, em: DEPOIS });
    await unidade.vestigios.romperLacre({ vestigioId: c.id, rompidoPorId: c.central, em: AGORA });
    assert.equal((await unidade.vestigios.buscarPorId(c.id)).lacreSituacao, 'ROMPIDO');
  }));

  test('travarPorId confirma que o vestígio existe; destinatários aptos exigem ativo, identidade ativa e VC vigente', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    assert.equal(await unidade.vestigios.travarPorId(c.id), true);
    assert.equal(await unidade.vestigios.travarPorId('999999999'), false);

    const semCredencial = await criarUsuario(unidade, 'CUSTODIA');
    await unidade.intervenientes.projetarRegistroDeDid({ id: c.central, keyId: `did:legal:custodian:k#${unico()}`, publicKeyMultibase: `z6Mk${unico()}` });
    await unidade.intervenientes.projetarAtivacaoDeDid({ id: c.central });
    await unidade.intervenientes.projetarUsuarioAtivo({ id: c.central });
    await unidade.intervenientes.inserirCredencialDePermissao({
      identificador: novaOperacao(), titularId: c.central, emissorId: c.central, emitidaEm: AGORA, validaAte: new Date('2099-01-01T00:00:00.000Z'),
    });
    const aptos = (await unidade.intervenientes.listarAptosPorPerfis({ perfisCodigos: ['CUSTODIA', 'PERITO'], agora: DEPOIS })).map((u) => u.id);
    assert.ok(aptos.includes(c.central));
    assert.ok(!aptos.includes(semCredencial) && !aptos.includes(c.perito) && !aptos.includes(c.coletor));
    const expirados = (await unidade.intervenientes.listarAptosPorPerfis({ perfisCodigos: ['CUSTODIA'], agora: new Date('2100-01-01T00:00:00.000Z') })).map((u) => u.id);
    assert.ok(!expirados.includes(c.central), 'VC expirada não habilita o destinatário');
  }));
  // ------------------------------------------------------------------ Fatia 5: destinação final, revogação e reset

  async function solicitarDestinacao(unidade, c, extras = {}) {
    const anexoId = await unidade.vestigios.inserirAnexo({
      vestigioId: c.id, tipo: 'AUTORIZACAO', nomeArquivo: 'decisao.pdf', caminhoRelativo: 'b'.repeat(64), hashSha256: 'b'.repeat(64),
      tamanhoBytes: 10, enviadoPorId: c.central,
    });
    const operacao = novaOperacao();
    const id = await unidade.custodia.inserirDestinacao({
      vestigioId: c.id, tipo: 'DESCARTE', autorizacaoAnexoId: anexoId, solicitadoPorId: c.central, observacao: 'ofício sintético',
      solicitacaoOperationId: operacao, ...extras,
    });
    return { id, operacao, anexoId };
  }

  test('destinação: nasce PENDENTE sem aparecer no vestígio, vira SOLICITADA e depois APROVADA; a decisão judicial não é o anexo do cadastro', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const { id, operacao } = await solicitarDestinacao(unidade, c);
    let v = await unidade.vestigios.buscarPorId(c.id);
    assert.equal(v.destinacao, null, 'a intenção da TX1 ainda não vale');
    assert.equal(v.anexo, null, 'AUTORIZACAO não é o anexo do cadastro (hashVestigio)');

    await unidade.custodia.projetarDestinacaoSolicitada(id);
    v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.destinacao.situacao, v.destinacao.tipo, v.destinacao.solicitanteId, v.destinacao.observacao, v.destinacao.solicitacaoOperationId],
      ['SOLICITADA', 'DESCARTE', c.central, 'ofício sintético', operacao]);
    assert.deepEqual([v.destinacao.anexo.sha256, v.destinacao.anexo.nome, v.destinacao.anexo.tamanho], ['b'.repeat(64), 'decisao.pdf', 10]);
    assert.match(v.destinacao.solicitanteDid, /^did:legal:/);

    await assert.rejects(unidade.custodia.projetarDestinacaoAprovada({ id, aprovadoPorId: c.central, didMagistrado: 'did:legal:judge:x', em: DEPOIS }), (erro) => /rn16/i.test(erro.message));
    await unidade.custodia.projetarDestinacaoAprovada({ id, aprovadoPorId: c.perito, didMagistrado: 'did:legal:judge:x', em: DEPOIS });
    await unidade.custodia.projetarDestinacaoAprovada({ id, aprovadoPorId: c.coletor, didMagistrado: 'did:legal:judge:y', em: DEPOIS });
    const d = await unidade.custodia.buscarDestinacao(id);
    assert.deepEqual([d.situacao, d.aprovadoPorId, d.didMagistrado], ['APROVADA', c.perito, 'did:legal:judge:x'], 'reaplicar não muda o já confirmado');
    v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.destinacao.situacao, v.destinacao.aprovadorDid !== null], ['APROVADA', true]);
  }));

  test('destinação: recusa guarda o texto só no MySQL e libera nova solicitação; falha do ledger vira FALHA; operação única', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const recusada = await solicitarDestinacao(unidade, c);
    await unidade.custodia.projetarDestinacaoSolicitada(recusada.id);
    await unidade.custodia.projetarDestinacaoRecusada({ id: recusada.id, recusadaPorId: c.perito, motivo: 'Decisão ilegível.' });
    const d = await unidade.custodia.buscarDestinacao(recusada.id);
    assert.deepEqual([d.situacao, d.motivoRecusa, d.aprovadoPorId], ['RECUSADA', 'Decisão ilegível.', c.perito]);
    assert.equal((await unidade.vestigios.buscarPorId(c.id)).destinacao, null);

    const falha = await solicitarDestinacao(unidade, c);
    await unidade.custodia.marcarDestinacaoFalha(falha.id);
    await unidade.custodia.projetarDestinacaoSolicitada(falha.id);
    assert.equal((await unidade.custodia.buscarDestinacao(falha.id)).situacao, 'FALHA', 'só a PENDENTE vira SOLICITADA ou FALHA');
    await assert.rejects(solicitarDestinacao(unidade, c, { solicitacaoOperationId: recusada.operacao }), (erro) => erro.code === 'ER_DUP_ENTRY');
  }));

  async function determinarDestinacao(unidade, c, extras = {}) {
    const decisaoId = await unidade.vestigios.inserirAnexo({
      vestigioId: c.id, tipo: 'AUTORIZACAO', nomeArquivo: 'decisao.pdf', caminhoRelativo: 'b'.repeat(64), hashSha256: 'b'.repeat(64),
      tamanhoBytes: 10, enviadoPorId: c.perito,
    });
    const operacao = novaOperacao();
    const id = await unidade.custodia.inserirDeterminacao({
      vestigioId: c.id, tipo: 'DESCARTE', decisaoAnexoId: decisaoId, determinadoPorId: c.perito, didDeterminante: 'did:legal:judge:abc',
      numeroDocumentoDecisao: 'DEC-1/2026', observacao: 'ofício sintético', determinacaoOperationId: operacao, ...extras,
    });
    return { id, operacao };
  }

  const encerramento = (c, id, extras = {}) => ({
    id, executadoPorId: c.central, execucaoOperationId: novaOperacao(), executorMatricula: 'MAT-1', dataHoraEncerramento: DEPOIS,
    numeroDocumentoEncerramento: 'TERMO-1', localDestinacao: 'Pátio', reciboAnexoId: null, encerramentoHash: 'c'.repeat(64), ...extras,
  });

  test('determinação: nasce PENDENTE sem aparecer no vestígio, vira DETERMINADA e depois EXECUTADA; a decisão e o recibo não são o anexo do cadastro', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const { id, operacao } = await determinarDestinacao(unidade, c);
    let v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.destinacao, v.anexo], [null, null], 'a intenção da TX1 ainda não vale');

    await unidade.custodia.projetarDeterminacaoConfirmada({ id, em: AGORA });
    await unidade.custodia.projetarDeterminacaoConfirmada({ id, em: DEPOIS });
    v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.destinacao.fluxo, v.destinacao.situacao, v.destinacao.tipo, v.destinacao.solicitanteId, v.destinacao.determinacaoOperationId, v.destinacao.numeroDocumentoDecisao],
      ['DETERMINACAO', 'DETERMINADA', 'DESCARTE', null, operacao, 'DEC-1/2026']);
    assert.deepEqual([v.destinacao.determinante.id, v.destinacao.executor, v.destinacao.recibo], [c.perito, null, null]);
    assert.match(v.destinacao.determinante.did, /^did:legal:/, 'o DID do determinante vem do cadastro do usuário');
    assert.equal(v.destinacao.determinadaEm.getTime(), AGORA.getTime(), 'só a PENDENTE vira DETERMINADA');
    assert.equal(v.destinacao.anexo.sha256, 'b'.repeat(64));

    const reciboId = await unidade.vestigios.inserirAnexo({
      vestigioId: c.id, tipo: 'RECIBO', nomeArquivo: 'recibo.pdf', caminhoRelativo: 'e'.repeat(64), hashSha256: 'e'.repeat(64), tamanhoBytes: 5, enviadoPorId: c.central,
    });
    await assert.rejects(unidade.custodia.projetarDestinacaoExecutada(encerramento(c, id, { executadoPorId: c.perito })), (erro) => /rn16|ck_descarte/i.test(erro.message), 'RN16');
    await unidade.custodia.projetarDestinacaoExecutada(encerramento(c, id, { reciboAnexoId: reciboId }));
    await unidade.custodia.projetarDestinacaoExecutada(encerramento(c, id, { executadoPorId: c.coletor, encerramentoHash: 'f'.repeat(64) }));
    v = await unidade.vestigios.buscarPorId(c.id);
    assert.deepEqual([v.destinacao.situacao, v.destinacao.numeroDocumentoEncerramento, v.destinacao.localDestinacao, v.destinacao.encerramentoHash],
      ['EXECUTADA', 'TERMO-1', 'Pátio', 'c'.repeat(64)], 'reaplicar não muda o já confirmado');
    assert.deepEqual([v.destinacao.executor.perfil, v.destinacao.executor.matricula], ['central', 'MAT-1']);
    assert.equal(v.destinacao.dataHoraEncerramento.getTime(), DEPOIS.getTime());
    assert.deepEqual([v.destinacao.recibo.sha256, v.destinacao.recibo.nome], ['e'.repeat(64), 'recibo.pdf']);
    assert.equal(v.anexo, null, 'RECIBO não é o anexo do cadastro (hashVestigio)');
    const d = await unidade.custodia.buscarDestinacao(id);
    assert.deepEqual([d.fluxo, d.executadoPorId, d.reciboAnexoId, d.encerramentoHash], ['DETERMINACAO', c.central, reciboId, 'c'.repeat(64)]);
  }));

  test('determinação: revogar guarda o motivo e libera nova determinação; falha do ledger vira FALHA; operação única', () => comAmbiente(async (unidade) => {
    const c = await cenario(unidade);
    const revogada = await determinarDestinacao(unidade, c);
    await unidade.custodia.projetarDeterminacaoConfirmada({ id: revogada.id, em: AGORA });
    await unidade.custodia.projetarDeterminacaoRevogada({ id: revogada.id, revogadoPorId: c.perito, motivo: 'Decisão ilegível.' });
    await unidade.custodia.projetarDeterminacaoRevogada({ id: revogada.id, revogadoPorId: c.coletor, motivo: 'Outro motivo.' });
    const d = await unidade.custodia.buscarDestinacao(revogada.id);
    assert.deepEqual([d.situacao, d.motivoRevogacao, d.revogadoPorId], ['REVOGADA', 'Decisão ilegível.', c.perito]);
    assert.equal((await unidade.vestigios.buscarPorId(c.id)).destinacao, null);
    await unidade.custodia.projetarDestinacaoExecutada(encerramento(c, revogada.id));
    assert.equal((await unidade.custodia.buscarDestinacao(revogada.id)).situacao, 'REVOGADA', 'só a DETERMINADA é executada');

    const falha = await determinarDestinacao(unidade, c);
    await unidade.custodia.marcarDestinacaoFalha(falha.id);
    await unidade.custodia.projetarDeterminacaoConfirmada({ id: falha.id, em: AGORA });
    assert.equal((await unidade.custodia.buscarDestinacao(falha.id)).situacao, 'FALHA', 'só a PENDENTE vira DETERMINADA ou FALHA');
    await assert.rejects(determinarDestinacao(unidade, c, { determinacaoOperationId: revogada.operacao }), (erro) => erro.code === 'ER_DUP_ENTRY');
  }));

  test('revogação de VC e reset de senha: a VC revogada deixa de habilitar; contagem de administradores aptos; senha e chave mudam juntas', () => comAmbiente(async (unidade) => {
    const admin = await criarUsuario(unidade, 'ADMIN');
    const ativar = async (id) => {
      await unidade.intervenientes.projetarRegistroDeDid({ id, keyId: `did:legal:x:k#${unico()}`, publicKeyMultibase: `z6Mk${unico()}` });
      await unidade.intervenientes.projetarAtivacaoDeDid({ id });
      await unidade.intervenientes.projetarUsuarioAtivo({ id });
    };
    await ativar(admin);
    const antes = await unidade.intervenientes.contarAdministradoresAptos(DEPOIS);
    const vc = novaOperacao();
    await unidade.intervenientes.inserirCredencialDePermissao({ identificador: vc, titularId: admin, emissorId: admin, emitidaEm: AGORA, validaAte: new Date('2099-01-01T00:00:00.000Z') });
    assert.equal(await unidade.intervenientes.contarAdministradoresAptos(DEPOIS), antes + 1);
    assert.equal((await unidade.intervenientes.buscarCredencialDePermissaoVigente(admin)).identificador, vc);

    await unidade.intervenientes.revogarCredencial({ identificador: vc });
    await unidade.intervenientes.revogarCredencial({ identificador: vc });
    assert.equal(await unidade.intervenientes.buscarCredencialDePermissaoVigente(admin), null);
    assert.equal(await unidade.intervenientes.contarAdministradoresAptos(DEPOIS), antes);
    const aptos = (await unidade.intervenientes.listarAptosPorPerfis({ perfisCodigos: ['ADMIN'], agora: DEPOIS })).map((u) => u.id);
    assert.ok(!aptos.includes(admin), 'VC revogada não habilita');

    const novaChave = { keyId: `did:legal:x:k#${unico()}`, publicKeyMultibase: `z6Mk${unico()}` };
    await unidade.intervenientes.aplicarRotacaoDeChave({ id: admin, senhaHash: 'definitiva', ...novaChave });
    assert.equal((await unidade.intervenientes.buscarPorId(admin)).deveTrocarSenha, false);
    const reset = { keyId: `did:legal:x:k#${unico()}`, publicKeyMultibase: `z6Mk${unico()}` };
    await unidade.intervenientes.aplicarResetDeSenha({ id: admin, senhaHash: 'provisoria', ...reset });
    const depois = await unidade.intervenientes.buscarPorId(admin);
    assert.deepEqual([depois.senhaHash, depois.keyId, depois.publicKeyMultibase, depois.deveTrocarSenha], ['provisoria', reset.keyId, reset.publicKeyMultibase, true]);
  }));
}

module.exports = { definirContratoDeCustodia };
