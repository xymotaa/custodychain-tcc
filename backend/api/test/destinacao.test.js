// Autoria: Lucas Barros Mota (2026)
// Etapa 2: destinação em TRÊS ATOS sobre a PILHA REAL em processo (API + wallet + gateway + chaincode sobre stub em memória).
// A autoridade DETERMINA anexando a decisão; a Central custodiante EXECUTA com o vestígio Armazenado e o encerramento
// (documento, local, data e hora, matrícula, recibo); a autoridade pode REVOGAR a determinação pendente. RN16: quem determinou não
// executa; RN17: VC vigente; RN11: só o vestígio físico é "descartado", nada é excluído; RN15: só hashes vão ao ledger.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { ativoNoLedger, usuarioPronto } = require('../suporte-teste/cenarioDeVestigios');
const {
  comElenco, enviar, ler, integridade, linhaDoTempo, executar, cadastrarColetado, receberNaCentral,
} = require('../suporte-teste/elencoDeCustodia');
const { hashDoEncerramento } = require('../src/domain/destinacao');

const DECISAO = Buffer.from('Decisão judicial sintética: autoriza o descarte do material (processo SINTETICO-0001).');
const SHA_DA_DECISAO = crypto.createHash('sha256').update(DECISAO).digest('hex');
const RECIBO = Buffer.from('Recibo sintético de descarte, conteúdo livre.');
const SHA_DO_RECIBO = crypto.createHash('sha256').update(RECIBO).digest('hex');
const OBSERVACAO = 'Cumprimento do ofício 77/2026, texto livre que NUNCA deve ir ao ledger';
const MOTIVO_DA_REVOGACAO = 'A decisão anexada não identifica o material descrito.';
const NUMERO_DA_DECISAO = 'DEC-2026/15';
const NUMERO_DO_ENCERRAMENTO = 'TERMO-DESC-2026/15';
const LOCAL_DA_DESTINACAO = 'Pátio de descarte da Central, doca 2';

const anexoDaDecisao = { nome: 'decisao-judicial.pdf', tamanho: DECISAO.length, sha256: SHA_DA_DECISAO };
const anexoDoRecibo = { nome: 'recibo-descarte.pdf', tamanho: RECIBO.length, sha256: SHA_DO_RECIBO };

const enviarArquivo = (api, cookie, conteudo) => api.chamar('PUT', `/api/anexos/${crypto.createHash('sha256').update(conteudo).digest('hex')}`, {
  bruto: conteudo, tipo: 'application/octet-stream', cookie,
});
const pedirDeterminacao = (extras = {}) => ({
  tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: anexoDaDecisao, numeroDocumentoDecisao: NUMERO_DA_DECISAO, observacao: OBSERVACAO, ...extras,
});
const pedirEncerramento = (extras = {}) => ({
  tipo: 'executarDestinacao', numeroDocumentoEncerramento: NUMERO_DO_ENCERRAMENTO, localDestinacao: LOCAL_DA_DESTINACAO, ...extras,
});
const resumo = (resposta) => [resposta.status, resposta.corpo.codigo];

/** Coletado -> Recebido -> Armazenado (Central). */
async function armazenar({ api, elenco }) {
  const vestigioId = await cadastrarColetado(api, elenco.cookies.coletor);
  await receberNaCentral({ api, elenco }, vestigioId);
  await executar(api, elenco.cookies.central, vestigioId, { tipo: 'armazenar' });
  return vestigioId;
}

async function determinar({ api, elenco }, vestigioId, extras = {}, cookie = elenco.cookies.externo) {
  assert.equal((await enviarArquivo(api, cookie, DECISAO)).status < 300, true);
  return executar(api, cookie, vestigioId, pedirDeterminacao(extras));
}

async function encerrar({ api, elenco }, vestigioId, extras = {}) {
  assert.equal((await enviarArquivo(api, elenco.cookies.central, RECIBO)).status < 300, true);
  return executar(api, elenco.cookies.central, vestigioId, pedirEncerramento({ recibo: anexoDoRecibo, ...extras }));
}

const ativoDe = (api, vestigioId) => ativoNoLedger(api, api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef);
const verificar = async (api, cookies, vestigioId, rotulo) => {
  const resultado = await integridade(api, cookies.administrador, vestigioId);
  assert.equal(resultado.integro, true, `${rotulo}: ${JSON.stringify(resultado.divergencias)}`);
};

test('ciclo completo: o Juiz determina, a Central executa com o encerramento e o vestígio vai a Descartado, com o verificador Íntegro em cada passo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    api.repositorio.usuarios.get(id('central')).matricula = 'MAT-CENTRAL-7';
    const vestigioId = await armazenar({ api, elenco });
    await verificar(api, cookies, vestigioId, 'Armazenado');

    const semArquivo = await enviar(api, cookies.externo, vestigioId, pedirDeterminacao());
    assert.deepEqual(resumo(semArquivo), [422, 'ANEXO_NAO_ENVIADO'], 'a decisão precisa ter sido enviada antes');

    await determinar({ api, elenco }, vestigioId);
    let vestigio = await ler(api, cookies.central, vestigioId);
    assert.equal(vestigio.estado, 'Armazenado', 'determinar não muda o estado');
    assert.equal(vestigio.responsavelId, id('central'), 'nem o custodiante');
    assert.deepEqual(
      [vestigio.destinacao.fluxo, vestigio.destinacao.situacao, vestigio.destinacao.tipo, vestigio.destinacao.observacao, vestigio.destinacao.anexo, vestigio.destinacao.numeroDocumentoDecisao],
      ['DETERMINACAO', 'DETERMINADA', 'DESCARTE', OBSERVACAO, anexoDaDecisao, NUMERO_DA_DECISAO],
    );
    assert.deepEqual(vestigio.destinacao.determinante, {
      id: id('externo'), nome: 'Eva Externa', cargo: 'JUIZ', did: api.repositorio.usuarios.get(id('externo')).did,
    });
    assert.equal(vestigio.anexo, null, 'a decisão não vira o anexo do cadastro');
    const determinado = await ativoDe(api, vestigioId);
    assert.deepEqual(
      [determinado.estado, determinado.destinacaoDeterminada.tipo, determinado.destinacaoDeterminada.anexoSha256, determinado.destinacaoDeterminada.determinanteDid],
      ['Armazenado', 'DESCARTE', SHA_DA_DECISAO, vestigio.destinacao.determinante.did],
    );
    await verificar(api, cookies, vestigioId, 'determinado');

    await encerrar({ api, elenco }, vestigioId);
    vestigio = await ler(api, cookies.central, vestigioId);
    assert.equal(vestigio.estado, 'Descartado');
    assert.equal(vestigio.responsavelId, id('central'), 'o registro permanece com o último custodiante');
    assert.equal(vestigio.anexo, null, 'o recibo (RECIBO) também não vira o anexo do cadastro: o vestígio não fica Divergente');
    assert.deepEqual([vestigio.destinacao.situacao, vestigio.destinacao.recibo, vestigio.destinacao.numeroDocumentoEncerramento, vestigio.destinacao.localDestinacao],
      ['EXECUTADA', anexoDoRecibo, NUMERO_DO_ENCERRAMENTO, LOCAL_DA_DESTINACAO]);
    assert.deepEqual(vestigio.destinacao.executor, { nome: 'Carlos Central', perfil: 'central', matricula: 'MAT-CENTRAL-7' }, 'a matrícula é copiada do executor');
    assert.equal(vestigio.destinacao.executadaEm, vestigio.destinacao.dataHoraEncerramento);

    const descarte = api.banco.custodia.descartes[0];
    assert.deepEqual([descarte.situacao, descarte.executadoPorId, descarte.executorMatricula], ['EXECUTADA', id('central'), 'MAT-CENTRAL-7']);
    assert.notEqual(descarte.executadoPorId, descarte.determinadoPorId, 'RN16 também no MySQL');
    assert.equal(api.banco.vestigios.linhas[0].anexos.filter((a) => a.tipo === 'RECIBO').length, 1);
    const final = await ativoDe(api, vestigioId);
    assert.deepEqual([final.estado, 'destinacaoDeterminada' in final], ['Descartado', false]);
    assert.deepEqual(
      [final.destinacao.tipo, final.destinacao.anexoSha256, final.destinacao.determinanteDid, final.destinacao.executorDid, final.destinacao.determinacaoOperationId],
      ['DESCARTE', SHA_DA_DECISAO, vestigio.destinacao.determinante.did, api.repositorio.usuarios.get(id('central')).did, descarte.determinacaoOperationId],
    );
    assert.equal(final.destinacao.encerramentoHash, hashDoEncerramento({
      numeroDocumentoEncerramento: NUMERO_DO_ENCERRAMENTO, localDestinacao: LOCAL_DA_DESTINACAO, dataHoraEncerramento: vestigio.destinacao.dataHoraEncerramento,
      executorMatricula: 'MAT-CENTRAL-7', reciboSha256: SHA_DO_RECIBO,
    }), 'o hash do ledger é o recalculado dos campos do MySQL');
    assert.equal(final.destinacao.encerramentoHash, descarte.encerramentoHash);
    await verificar(api, cookies, vestigioId, 'Descartado');

    const linha = await linhaDoTempo(api, cookies.central, vestigioId);
    assert.deepEqual(linha.slice(-2).map((e) => [e.tipo, e.para, e.confirmado]), [['determinarDestinacao', 'Armazenado', true], ['executarDestinacao', 'Descartado', true]]);
    assert.deepEqual(linha.map((e) => e.seq), linha.map((_, i) => i + 1), 'histórico em ordem de seq');
    const historico = JSON.parse(await api.ledger.avaliar('HistoricoDoAtivo', api.banco.vestigios.linhas[0].assetRef));
    assert.deepEqual(historico.slice(-2).map((item) => item.operation), ['DESTINACAO_DETERMINAR', 'DESTINACAO_EXECUTAR']);
  });
});

test('o recibo é opcional e a matrícula vazia não bloqueia o encerramento; a data e hora informadas são as gravadas', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);
    const instante = new Date(api.relogio.agora).toISOString();
    await executar(api, cookies.central, vestigioId, pedirEncerramento({ dataHoraEncerramento: instante }));
    const vestigio = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao.recibo, vestigio.destinacao.executor.matricula, vestigio.destinacao.dataHoraEncerramento], ['Descartado', null, null, instante]);
    assert.equal(api.banco.vestigios.linhas[0].anexos.filter((a) => a.tipo === 'RECIBO').length, 0);
    await verificar(api, cookies, vestigioId, 'sem recibo');
  });
});

test('RN11: o descarte é do vestígio físico; o registro digital, a decisão e o recibo permanecem e nada é excluído', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);
    await encerrar({ api, elenco }, vestigioId);

    assert.equal((await ler(api, cookies.administrador, vestigioId)).estado, 'Descartado');
    assert.equal((await api.chamar('GET', '/api/vestigios', { cookie: cookies.administrador })).corpo.vestigios.length, 1, 'o vestígio continua listado');
    assert.equal(await api.armazem.tamanho(SHA_DA_DECISAO), DECISAO.length, 'o arquivo da decisão continua no armazém');
    assert.equal(await api.armazem.tamanho(SHA_DO_RECIBO), RECIBO.length, 'o recibo também');
    assert.equal(api.banco.vestigios.linhas[0].anexos.filter((a) => a.tipo === 'AUTORIZACAO').length, 1);
    assert.equal(api.banco.custodia.descartes.length, 1);
    // Descartado é terminal: nenhum evento de custódia é possível.
    for (const corpo of [{ tipo: 'armazenar' }, pedirDeterminacao(), pedirEncerramento(), { tipo: 'revogarDeterminacao', justificativa: MOTIVO_DA_REVOGACAO }]) {
      const cookie = ['armazenar', 'executarDestinacao'].includes(corpo.tipo) ? cookies.central : cookies.externo;
      const resposta = await enviar(api, cookie, vestigioId, corpo);
      assert.ok([403, 409].includes(resposta.status), `${corpo.tipo}: ${resposta.status}`);
    }
    await verificar(api, cookies, vestigioId, 'Descartado');
  });
});

test('RN15/RNF17: nenhum texto de caso (observação, documento, local, motivo, nome do arquivo) chega ao ledger; só hashes', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    api.repositorio.usuarios.get(elenco.id('central')).matricula = 'MAT-SEGREDO-9';
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);
    await executar(api, cookies.externo, vestigioId, { tipo: 'revogarDeterminacao', justificativa: MOTIVO_DA_REVOGACAO });
    await determinar({ api, elenco }, vestigioId, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    await encerrar({ api, elenco }, vestigioId);

    const todo = [...api.ledger.ctx.estado.values()].map((valor) => valor.toString()).join('\n');
    for (const proibido of [
      OBSERVACAO, 'ofício', MOTIVO_DA_REVOGACAO, 'decisao-judicial', 'recibo-descarte', 'Decisão judicial', 'SINTETICO', 'Caso Ipê',
      NUMERO_DA_DECISAO, NUMERO_DO_ENCERRAMENTO, LOCAL_DA_DESTINACAO, 'MAT-SEGREDO-9', 'Pátio',
    ]) {
      assert.ok(!todo.includes(proibido), `o ledger guarda "${proibido}"`);
    }
    assert.ok(todo.includes(SHA_DA_DECISAO), 'só o hash da decisão vai ao ledger');
    assert.equal((await ativoDe(api, vestigioId)).destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
  });
});

test('revogar: limpa a determinação sem mudar o estado, guarda o motivo só no MySQL e permite determinar de novo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    const semDeterminacao = await enviar(api, cookies.externo, vestigioId, { tipo: 'revogarDeterminacao', justificativa: MOTIVO_DA_REVOGACAO });
    assert.deepEqual(resumo(semDeterminacao), [409, 'DESTINACAO_INEXISTENTE']);
    await determinar({ api, elenco }, vestigioId);

    const curta = await enviar(api, cookies.externo, vestigioId, { tipo: 'revogarDeterminacao', justificativa: 'curta' });
    assert.equal(curta.status, 400);
    await executar(api, cookies.externo, vestigioId, { tipo: 'revogarDeterminacao', justificativa: MOTIVO_DA_REVOGACAO });
    const vestigio = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao], ['Armazenado', null]);
    const descarte = api.banco.custodia.descartes[0];
    assert.deepEqual([descarte.situacao, descarte.motivoRevogacao, descarte.revogadoPorId], ['REVOGADA', MOTIVO_DA_REVOGACAO, elenco.id('externo')]);
    assert.ok(!('destinacaoDeterminada' in await ativoDe(api, vestigioId)));
    await verificar(api, cookies, vestigioId, 'revogada');

    const jaRevogada = await enviar(api, cookies.central, vestigioId, pedirEncerramento());
    assert.deepEqual(resumo(jaRevogada), [409, 'DESTINACAO_INEXISTENTE']);

    await determinar({ api, elenco }, vestigioId, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    await encerrar({ api, elenco }, vestigioId);
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
    assert.equal(api.banco.custodia.descartes.length, 2, 'a primeira determinação continua registrada (RN11)');
    await verificar(api, cookies, vestigioId, 'determinada de novo');
  });
});

test('permissões por perfil: só EXTERNO e COLETOR (com cargo) determinam e revogam; só a Central executa', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await enviarArquivo(api, cookies.central, DECISAO);
    for (const papel of ['administrador', 'central', 'outraCentral', 'perito']) {
      assert.deepEqual(resumo(await enviar(api, cookies[papel], vestigioId, pedirDeterminacao())), [403, 'ACESSO_NEGADO'], `${papel} determinando`);
    }
    // O Agente coletor (COLETOR sem cargo) passa pelo teto do perfil e é barrado pelo cargo.
    assert.deepEqual(resumo(await enviar(api, cookies.coletor, vestigioId, pedirDeterminacao())), [403, 'CARGO_SEM_PERMISSAO']);
    assert.deepEqual(api.banco.custodia.descartes, [], 'nada foi gravado pelos perfis sem permissão');

    await determinar({ api, elenco }, vestigioId);
    for (const papel of ['administrador', 'coletor', 'perito', 'externo']) {
      assert.deepEqual(resumo(await enviar(api, cookies[papel], vestigioId, pedirEncerramento())), [403, 'ACESSO_NEGADO'], `${papel} executando`);
    }
    for (const papel of ['administrador', 'central', 'perito']) {
      assert.deepEqual(resumo(await enviar(api, cookies[papel], vestigioId, { tipo: 'revogarDeterminacao', justificativa: MOTIVO_DA_REVOGACAO })), [403, 'ACESSO_NEGADO'], `${papel} revogando`);
    }
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.situacao, 'DETERMINADA');
  });
});

test('RN16: quem determinou não executa (API) e o MySQL tem a última barreira', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);
    // A matriz já impede o Externo de executar; força o caso "o determinante é a Central" no banco para provar a regra.
    const descarte = api.banco.custodia.descartes[0];
    descarte.determinadoPorId = id('central');
    assert.deepEqual(resumo(await enviar(api, cookies.central, vestigioId, pedirEncerramento())), [403, 'RN16_MESMO_ATOR']);
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Armazenado');
    await assert.rejects(api.banco.custodia.projetarDestinacaoExecutada({
      id: descarte.id, executadoPorId: id('central'), execucaoOperationId: 'urn:uuid:aaaaaaaa-0000-4000-8000-000000000001', executorMatricula: null,
      dataHoraEncerramento: new Date(api.relogio.agora), numeroDocumentoEncerramento: 'T', localDestinacao: 'L', reciboAnexoId: null, encerramentoHash: 'a'.repeat(64),
    }), /ck_descarte_rn16_execucao/);
  });
});

test('validações da determinação: tipo, decisão, observação em "outros", parâmetro desconhecido, estado e duplicidade', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await enviarArquivo(api, cookies.externo, DECISAO);
    const codigo = async (corpo) => resumo(await enviar(api, cookies.externo, vestigioId, corpo));
    assert.deepEqual(await codigo(pedirDeterminacao({ tipoDestinacao: 'INCINERAR' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ tipoDestinacao: 'RESTITUICAO' })), [400, 'REQUISICAO_INVALIDA']);
    const guarda = await enviar(api, cookies.externo, vestigioId, pedirDeterminacao({ tipoDestinacao: 'GUARDA_CONTRAPROVA' }));
    assert.deepEqual([guarda.status, guarda.corpo.mensagem], [400, 'A guarda da contraprova está disponível na etapa 2.']);
    assert.deepEqual(await codigo(pedirDeterminacao({ anexo: { ...anexoDaDecisao, sha256: 'x' } })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ anexo: { ...anexoDaDecisao, tamanho: 3 } })), [422, 'ANEXO_DIVERGENTE']);
    assert.deepEqual(await codigo(pedirDeterminacao({ tipoDestinacao: 'OUTROS', observacao: undefined })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ tipoDestinacao: 'OUTROS', observacao: '   ' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ observacao: 'x'.repeat(2001) })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ numeroDocumentoDecisao: 'N'.repeat(61) })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ numeroAutorizacao: '1' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirDeterminacao({ numeroDocumentoEncerramento: 'T-1' })), [400, 'REQUISICAO_INVALIDA'], 'o encerramento é da execução');
    assert.equal(api.banco.custodia.descartes.length, 0, 'nenhuma tentativa inválida gravou');

    assert.equal((await enviar(api, cookies.externo, vestigioId, pedirDeterminacao({ tipoDestinacao: 'OUTROS', observacao: 'Entrega à instituição de ensino.' }))).status, 202);
    await api.drenar();
    assert.deepEqual(await codigo(pedirDeterminacao()), [409, 'DESTINACAO_PENDENTE']);
  });
});

test('a determinação vale em qualquer estado ≠ Descartado, mas a execução exige o vestígio Armazenado e o custodiante', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    await determinar({ api, elenco }, vestigioId);
    assert.deepEqual(resumo(await enviar(api, cookies.central, vestigioId, pedirEncerramento())), [409, 'TRANSICAO_INVALIDA'], 'Recebido: ainda não foi guardado');
    await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
    assert.deepEqual(resumo(await enviar(api, cookies.outraCentral, vestigioId, pedirEncerramento())), [403, 'NAO_E_CUSTODIANTE']);
    await encerrar({ api, elenco }, vestigioId);
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Descartado');
  });
});

test('validações da execução: sem determinação, documento, local, data e recibo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    const codigo = async (corpo) => resumo(await enviar(api, cookies.central, vestigioId, corpo));
    assert.deepEqual(await codigo(pedirEncerramento()), [409, 'DESTINACAO_INEXISTENTE']);
    await determinar({ api, elenco }, vestigioId);

    assert.deepEqual(await codigo(pedirEncerramento({ numeroDocumentoEncerramento: undefined })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirEncerramento({ numeroDocumentoEncerramento: 'N'.repeat(61) })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirEncerramento({ localDestinacao: '  ' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirEncerramento({ localDestinacao: 'L'.repeat(201) })), [400, 'REQUISICAO_INVALIDA']);
    const futura = new Date(new Date(api.relogio.agora).getTime() + 2 * 3600 * 1000).toISOString();
    const anterior = new Date(new Date(api.relogio.agora).getTime() - 2 * 3600 * 1000).toISOString();
    assert.deepEqual(await codigo(pedirEncerramento({ dataHoraEncerramento: futura })), [400, 'REQUISICAO_INVALIDA'], 'não pode ser futura');
    assert.deepEqual(await codigo(pedirEncerramento({ dataHoraEncerramento: anterior })), [400, 'REQUISICAO_INVALIDA'], 'não pode ser anterior à determinação');
    assert.deepEqual(await codigo(pedirEncerramento({ dataHoraEncerramento: '25/11/2026' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(pedirEncerramento({ recibo: anexoDoRecibo })), [422, 'ANEXO_NAO_ENVIADO']);
    assert.deepEqual(await codigo(pedirEncerramento({ matricula: 'MAT-FALSA' })), [400, 'REQUISICAO_INVALIDA'], 'a matrícula nunca é digitada: vem da sessão');
    assert.deepEqual(await codigo(pedirEncerramento({ recibo: { ...anexoDoRecibo, sha256: 'x' } })), [400, 'REQUISICAO_INVALIDA']);
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Armazenado');
    assert.equal(api.banco.vestigios.linhas[0].anexos.filter((a) => a.tipo === 'RECIBO').length, 0);
  });
});

test('um 409 por agregado ocupado: com a determinação aberta na outbox, a execução e a revogação são recusadas até a confirmação', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await enviarArquivo(api, cookies.externo, DECISAO);
    const aberta = await enviar(api, cookies.externo, vestigioId, pedirDeterminacao());
    assert.equal(aberta.status, 202);
    const ocupado = await enviar(api, cookies.central, vestigioId, pedirEncerramento());
    assert.equal(ocupado.status, 409);
    assert.ok(['OPERACAO_EM_ANDAMENTO', 'DESTINACAO_INEXISTENTE'].includes(ocupado.corpo.codigo));
    assert.deepEqual(resumo(await enviar(api, cookies.externo, vestigioId, pedirDeterminacao())), [409, 'OPERACAO_EM_ANDAMENTO']);
    await api.drenar();
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.situacao, 'DETERMINADA');
  });
});

test('RN17: com a VC da Central revogada no ledger, a execução vira FALHA (CC_CREDENCIAL_INVALIDA); a determinação segue e nada é anexado', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);

    // A revogação entra na fila antes; o MySQL ainda enxerga a VC como vigente quando a Central pede a execução.
    const revogacao = await api.chamar('POST', `/api/usuarios/${id('central')}/revogar-permissao`, { corpo: {}, cookie: cookies.administrador });
    assert.equal(revogacao.status, 202, revogacao.texto);
    await enviarArquivo(api, cookies.central, RECIBO);
    const execucao = await enviar(api, cookies.central, vestigioId, pedirEncerramento({ recibo: anexoDoRecibo }));
    assert.equal(execucao.status, 202);
    await api.drenar();

    const operacao = (await api.chamar('GET', `/api/operacoes/${execucao.corpo.operationId}`, { cookie: cookies.central })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'CC_CREDENCIAL_INVALIDA']);
    const vestigio = await ler(api, cookies.administrador, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao.situacao, vestigio.destinacao.executor], ['Armazenado', 'DETERMINADA', null]);
    assert.equal(api.banco.vestigios.linhas[0].anexos.filter((a) => a.tipo === 'RECIBO').length, 0, 'a execução recusada não deixa recibo');
    assert.equal((await ativoDe(api, vestigioId)).estado, 'Armazenado');
    await verificar(api, cookies, vestigioId, 'execução falhou');

    // Agora o MySQL também sabe: a Central é barrada antes de assinar.
    assert.deepEqual(resumo(await enviar(api, cookies.central, vestigioId, pedirEncerramento())), [403, 'SEM_CREDENCIAL_VIGENTE']);
  });
});

test('falha definitiva da determinação (VC do Juiz revogada): descarte FALHA, estado intacto e nova determinação possível por outro juiz', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await enviarArquivo(api, cookies.externo, DECISAO);
    await api.chamar('POST', `/api/usuarios/${id('externo')}/revogar-permissao`, { corpo: {}, cookie: cookies.administrador });
    const pedido = await enviar(api, cookies.externo, vestigioId, pedirDeterminacao());
    assert.equal(pedido.status, 202);
    await api.drenar();

    assert.equal(api.banco.custodia.descartes[0].situacao, 'FALHA');
    const vestigio = await ler(api, cookies.administrador, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao], ['Armazenado', null]);
    await verificar(api, cookies, vestigioId, 'determinação falhou');

    const outroJuiz = await usuarioPronto(api, cookies.administrador, 'u-outrojuiz', 'externo', 'Outro Juiz');
    await determinar({ api, elenco }, vestigioId, {}, outroJuiz);
    await encerrar({ api, elenco }, vestigioId);
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Descartado');
    await verificar(api, cookies, vestigioId, 'concluído por outro juiz');
  });
});

test('os eventos do fluxo anterior (solicitar, aprovar, recusar) não existem mais na API: 400 evento desconhecido', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    for (const tipo of ['solicitarDestinacao', 'aprovarDestinacao', 'recusarDestinacao']) {
      for (const papel of ['central', 'externo']) {
        const resposta = await enviar(api, cookies[papel], vestigioId, { tipo, justificativa: MOTIVO_DA_REVOGACAO });
        assert.deepEqual([resposta.status, resposta.corpo.codigo, resposta.corpo.mensagem], [400, 'REQUISICAO_INVALIDA', 'Evento desconhecido.'], `${papel} ${tipo}`);
      }
    }
    assert.equal(api.banco.custodia.descartes.length, 0);
  });
});

test('verificador: documento, local ou data do encerramento alterados no MySQL, tipo adulterado e arquivos alterados no disco são Divergentes', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);
    await verificar(api, cookies, vestigioId, 'determinado');

    const descarte = api.banco.custodia.descartes[0];
    descarte.tipo = 'DEVOLUCAO_INTERESSADO';
    let resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.deepEqual([resultado.integro, resultado.divergencias], [false, ['DESTINACAO_DIVERGENTE']]);
    descarte.tipo = 'DESCARTE';
    await verificar(api, cookies, vestigioId, 'restaurado');

    await encerrar({ api, elenco }, vestigioId);
    await verificar(api, cookies, vestigioId, 'executado');
    const alteracoes = [
      ['localDestinacao', 'Outro local'], ['numeroDocumentoEncerramento', 'TERMO-FALSO'], ['executorMatricula', 'MAT-FALSA'],
      ['dataHoraEncerramento', new Date(descarte.dataHoraEncerramento.getTime() + 1000)],
    ];
    for (const [campo, falso] of alteracoes) {
      const original = descarte[campo];
      descarte[campo] = falso;
      resultado = await integridade(api, cookies.administrador, vestigioId);
      assert.deepEqual([campo, resultado.integro, resultado.divergencias], [campo, false, ['DESTINACAO_DIVERGENTE']]);
      descarte[campo] = original;
    }
    await verificar(api, cookies, vestigioId, 'tudo restaurado');

    for (const sha256 of [SHA_DA_DECISAO, SHA_DO_RECIBO]) {
      const candidatos = await fs.readdir(path.join(api.diretorioDeAnexos, 'anexos'), { recursive: true });
      const gravado = candidatos.find((nome) => nome.includes(sha256));
      assert.ok(gravado, `arquivo ${sha256} não encontrado`);
      const caminho = path.join(api.diretorioDeAnexos, 'anexos', gravado);
      await fs.chmod(caminho, 0o600);
      await fs.writeFile(caminho, 'conteúdo trocado');
      resultado = await integridade(api, cookies.administrador, vestigioId);
      assert.deepEqual([resultado.integro, resultado.divergencias], [false, ['ANEXO_ALTERADO']], sha256);
      await fs.writeFile(caminho, sha256 === SHA_DA_DECISAO ? DECISAO : RECIBO);
    }
  });
});

test('Descartado adulterado de volta para Armazenado no MySQL é Divergente (o ledger manda)', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await determinar({ api, elenco }, vestigioId);
    await encerrar({ api, elenco }, vestigioId);
    api.banco.vestigios.linhas[0].estado = 'Armazenado';
    const resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.equal(resultado.integro, false);
    assert.ok(resultado.divergencias.includes('ESTADO'));
  });
});

test('registros anteriores: a solicitação do fluxo antigo (SOLICITADA) continua conferindo contra o ledger no formato antigo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    const vestigio = api.banco.vestigios.linhas.find((v) => v.id === vestigioId);
    // Reproduz o que a versão anterior deixava: a linha SOLICITADA no MySQL e `destinacaoPendente` no ASSET do ledger.
    const anexoId = await api.banco.vestigios.inserirAnexo({
      vestigioId, tipo: 'AUTORIZACAO', nomeArquivo: 'decisao.pdf', caminhoRelativo: SHA_DA_DECISAO, hashSha256: SHA_DA_DECISAO, tamanhoBytes: DECISAO.length, enviadoPorId: id('central'),
    });
    await enviarArquivo(api, cookies.central, DECISAO);
    const operacaoAntiga = 'urn:uuid:cccccccc-0000-4000-8000-000000000001';
    const descarteId = await api.banco.custodia.inserirDestinacao({
      vestigioId, tipo: 'DESCARTE', autorizacaoAnexoId: anexoId, solicitadoPorId: id('central'), observacao: null, solicitacaoOperationId: operacaoAntiga,
      numeroDocumentoEncerramento: 'TERMO-ANTIGO', localDestinacao: 'Pátio antigo',
    });
    await api.banco.custodia.projetarDestinacaoSolicitada(descarteId);
    const chave = `ASSET:${vestigio.assetRef}`;
    const ativo = JSON.parse(api.ledger.ctx.estado.get(chave).toString());
    ativo.destinacaoPendente = {
      solicitanteDid: api.repositorio.usuarios.get(id('central')).did, operationId: operacaoAntiga, tipo: 'DESCARTE', anexoSha256: SHA_DA_DECISAO,
    };
    api.ledger.ctx.estado.set(chave, Buffer.from(JSON.stringify(ativo)));
    await verificar(api, cookies, vestigioId, 'solicitação antiga');
    const lido = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([lido.destinacao.fluxo, lido.destinacao.situacao, lido.destinacao.determinante], ['SOLICITACAO', 'SOLICITADA', null]);

    api.banco.custodia.descartes[0].tipo = 'RESTITUICAO';
    assert.deepEqual((await integridade(api, cookies.administrador, vestigioId)).divergencias, ['DESTINACAO_DIVERGENTE']);
  });
});
