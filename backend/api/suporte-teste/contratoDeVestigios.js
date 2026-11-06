// Autoria: Lucas Barros Mota (2026)
// Contrato do repositório de vestígios. A MESMA suíte roda contra o banco em memória (vestigios-repositorio.test.js)
// e contra o MySQL real (banco.integration.test.js, opt-in), para o fake não divergir do SQL.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const HASH = 'a'.repeat(64);
const HASH_DO_ANEXO = 'b'.repeat(64);
const AGORA = new Date('2027-01-15T08:00:00.000Z');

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
  // Ano próprio por teste: o banco real é compartilhado entre os testes da suíte.
  const anoUnico = () => 5000 + (sequencia += 1) + Math.floor(Math.random() * 3000);

  const criarUsuario = (unidade, perfilCodigo = 'COLETOR') => {
    const sufixo = unico();
    return unidade.intervenientes.criarGerado({ perfilCodigo, login: `u-${sufixo}`, nome: `Nome ${sufixo}`, did: `did:legal:delegate:${sufixo}`, senhaHash: 'hash' });
  };

  async function criarVestigio(unidade, criadorId, { rotuloRE, rotuloRC = 'RC-2027-001', lacre = `LAC-${unico()}`, anexo = null, assetRef = crypto.randomUUID() } = {}) {
    const [processo] = await unidade.vestigios.listarProcessos();
    const tipo = await unidade.vestigios.buscarTipoPorDescricao('Aparelho celular');
    const id = await unidade.vestigios.inserir({
      processoId: processo.id, tipoId: tipo.id, rotuloRE: rotuloRE ?? `RE-${anoUnico()}-0001`, rotuloRC, descricao: 'Smartphone preto, tela trincada.',
      hashVestigio: HASH, assetRef, criadorId, estado: 'Reconhecido',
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
    const processos = await unidade.vestigios.listarProcessos();
    assert.ok(processos.length >= 1);
    assert.match(processos[0].id, /^[1-9]\d*$/);
    assert.ok(processos[0].pseudonimo.length > 0);
    assert.deepEqual(await unidade.vestigios.buscarProcessoPorId(processos[0].id), { id: processos[0].id });
    assert.equal(await unidade.vestigios.buscarProcessoPorId('999999999'), null);
    for (const descricao of ['Aparelho celular', 'Computador', 'Mídia de armazenamento', 'Documento', 'Material biológico', 'Arma', 'Outro']) {
      assert.equal((await unidade.vestigios.buscarTipoPorDescricao(descricao)).descricao, descricao);
    }
    assert.equal(await unidade.vestigios.buscarTipoPorDescricao('Inventado'), null);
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
    assert.equal(v.hashGravado, HASH);
    assert.deepEqual(v.anexo, { nome: 'foto.jpg', tamanho: 1234, sha256: HASH_DO_ANEXO });
    assert.match(v.responsavelDid, /^did:legal:delegate:/);
    assert.ok(v.criadoEm instanceof Date);
    assert.equal((await unidade.vestigios.buscarPorRotuloDeEvidencia(v.rotuloRE)).id, id);
    assert.equal((await unidade.vestigios.buscarPorId('999999999')), null);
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

  test('listar devolve os vestígios em ordem de id', () => comAmbiente(async (unidade) => {
    const criador = await criarUsuario(unidade);
    const a = await criarVestigio(unidade, criador);
    const b = await criarVestigio(unidade, criador);
    const ids = (await unidade.vestigios.listar()).map((v) => v.id);
    assert.ok(ids.indexOf(a.id) >= 0 && ids.indexOf(a.id) < ids.indexOf(b.id));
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
}

module.exports = { definirContratoDeVestigios };
