// Autoria: Lucas Barros Mota (2026)
// Fatia 5: destinação final em DUAS ETAPAS (D3) sobre a PILHA REAL em processo (API + wallet + gateway + chaincode sobre
// stub em memória). A Central SOLICITA anexando a decisão judicial; Admin ou Externo APROVA ou RECUSA, sempre um ator
// distinto do solicitante (RN16) e com VC vigente (RN17). RN11: só o vestígio físico é "descartado"; nada é excluído.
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
const { ACOES_POR_PERFIL } = require('../src/domain/permissoes');

const DECISAO = Buffer.from('Decisão judicial sintética: autoriza o descarte do material (processo SINTETICO-0001).');
const SHA_DA_DECISAO = crypto.createHash('sha256').update(DECISAO).digest('hex');
const OBSERVACAO = 'Cumprimento do ofício 77/2026, texto livre que NUNCA deve ir ao ledger';
const MOTIVO_DA_RECUSA = 'A decisão anexada não identifica o material descrito.';

const anexoDaDecisao = { nome: 'decisao-judicial.pdf', tamanho: DECISAO.length, sha256: SHA_DA_DECISAO };

const enviarArquivo = (api, cookie, conteudo = DECISAO) => api.chamar('PUT', `/api/anexos/${crypto.createHash('sha256').update(conteudo).digest('hex')}`, {
  bruto: conteudo, tipo: 'application/octet-stream', cookie,
});
const NUMERO_DO_DOCUMENTO = 'TERMO-DESC-2026/15';
const LOCAL_DA_DESTINACAO = 'Pátio de descarte da Central, doca 2';
const pedirSolicitacao = (extras = {}) => ({
  tipo: 'solicitarDestinacao', tipoDestinacao: 'DESCARTE', anexo: anexoDaDecisao, observacao: OBSERVACAO,
  numeroDocumentoEncerramento: NUMERO_DO_DOCUMENTO, localDestinacao: LOCAL_DA_DESTINACAO, ...extras,
});

/** Coletado -> Recebido -> Armazenado (Central). */
async function armazenar({ api, elenco }) {
  const vestigioId = await cadastrarColetado(api, elenco.cookies.coletor);
  await receberNaCentral({ api, elenco }, vestigioId);
  await executar(api, elenco.cookies.central, vestigioId, { tipo: 'armazenar' });
  return vestigioId;
}

async function solicitar({ api, elenco }, vestigioId, extras = {}) {
  assert.equal((await enviarArquivo(api, elenco.cookies.central)).status < 300, true);
  return executar(api, elenco.cookies.central, vestigioId, pedirSolicitacao(extras));
}

const ativoDe = (api, vestigioId) => ativoNoLedger(api, api.banco.vestigios.linhas.find((v) => v.id === vestigioId).assetRef);
const verificar = async (api, cookies, vestigioId, rotulo) => {
  const resultado = await integridade(api, cookies.administrador, vestigioId);
  assert.equal(resultado.integro, true, `${rotulo}: ${JSON.stringify(resultado.divergencias)}`);
};

test('D3: ciclo completo até Armazenado e destinação em duas etapas até Descartado, com o verificador Íntegro em cada passo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await verificar(api, cookies, vestigioId, 'Armazenado');

    const pedido = await enviar(api, cookies.central, vestigioId, pedirSolicitacao());
    assert.equal(pedido.status, 422, 'a decisão judicial precisa ter sido enviada antes');
    assert.equal(pedido.corpo.codigo, 'ANEXO_NAO_ENVIADO');

    await solicitar({ api, elenco }, vestigioId);
    let vestigio = await ler(api, cookies.central, vestigioId);
    assert.equal(vestigio.estado, 'Armazenado', 'solicitar não muda o estado');
    assert.deepEqual(
      [vestigio.destinacao.situacao, vestigio.destinacao.tipo, vestigio.destinacao.solicitanteId, vestigio.destinacao.observacao, vestigio.destinacao.anexo],
      ['SOLICITADA', 'DESCARTE', id('central'), OBSERVACAO, anexoDaDecisao],
    );
    assert.equal(vestigio.anexo, null, 'a decisão judicial não vira o anexo do cadastro');
    const noLedger = await ativoDe(api, vestigioId);
    assert.deepEqual([noLedger.estado, noLedger.destinacaoPendente.tipo, noLedger.destinacaoPendente.anexoSha256], ['Armazenado', 'DESCARTE', SHA_DA_DECISAO]);
    await verificar(api, cookies, vestigioId, 'solicitado');

    await executar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    vestigio = await ler(api, cookies.central, vestigioId);
    assert.equal(vestigio.estado, 'Descartado');
    assert.equal(vestigio.responsavelId, id('central'), 'o registro permanece com o último custodiante');
    assert.deepEqual([vestigio.destinacao.situacao, vestigio.destinacao.anexo.sha256], ['APROVADA', SHA_DA_DECISAO]);
    const descarte = api.banco.custodia.descartes[0];
    assert.deepEqual([descarte.situacao, descarte.aprovadoPorId, descarte.didMagistrado], ['APROVADA', id('externo'), api.repositorio.usuarios.get(id('externo')).did]);
    assert.notEqual(descarte.aprovadoPorId, descarte.solicitadoPorId, 'RN16 também no MySQL');
    const finalNoLedger = await ativoDe(api, vestigioId);
    assert.deepEqual([finalNoLedger.estado, finalNoLedger.destinacao.aprovadorDid, 'destinacaoPendente' in finalNoLedger], ['Descartado', descarte.didMagistrado, false]);
    await verificar(api, cookies, vestigioId, 'Descartado');

    const linha = await linhaDoTempo(api, cookies.central, vestigioId);
    assert.deepEqual(linha.slice(-2).map((e) => [e.tipo, e.para, e.confirmado]), [['solicitarDestinacao', 'Armazenado', true], ['aprovarDestinacao', 'Descartado', true]]);
    assert.deepEqual(linha.map((e) => e.seq), linha.map((_, i) => i + 1), 'histórico em ordem de seq');
    const historico = JSON.parse(await api.ledger.avaliar('HistoricoDoAtivo', api.banco.vestigios.linhas[0].assetRef));
    assert.deepEqual(historico.map((item) => item.seq), historico.map((_, i) => i + 1));
    assert.equal(historico.at(-1).operation, 'DESTINACAO_APROVAR');
  });
});

test('RN11: o descarte é do vestígio físico; o registro digital e o arquivo da decisão permanecem e nada é excluído', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);
    await executar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });

    assert.equal((await ler(api, cookies.administrador, vestigioId)).estado, 'Descartado');
    assert.equal((await api.chamar('GET', '/api/vestigios', { cookie: cookies.administrador })).corpo.vestigios.length, 1, 'o vestígio continua listado');
    assert.equal(await api.armazem.tamanho(SHA_DA_DECISAO), DECISAO.length, 'o arquivo da decisão judicial continua no armazém');
    assert.equal(api.banco.vestigios.linhas[0].anexos.filter((a) => a.tipo === 'AUTORIZACAO').length, 1);
    assert.equal(api.banco.custodia.descartes.length, 1);
    // Como depois de Descartado: nenhum evento é possível e o terminal é recusado com a razão.
    for (const corpo of [{ tipo: 'armazenar' }, pedirSolicitacao(), { tipo: 'aprovarDestinacao' }]) {
      const resposta = await enviar(api, corpo.tipo === 'armazenar' ? cookies.central : corpo.tipo === 'solicitarDestinacao' ? cookies.central : cookies.externo, vestigioId, corpo);
      assert.ok([403, 409].includes(resposta.status), `${corpo.tipo}: ${resposta.status}`);
    }
    await verificar(api, cookies, vestigioId, 'Descartado');
  });
});

test('RN15/RNF17: nenhum texto de caso (observação, motivo, nome do arquivo) nem a decisão chega ao ledger inteiro', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);
    await executar(api, cookies.externo, vestigioId, { tipo: 'recusarDestinacao', justificativa: MOTIVO_DA_RECUSA });
    await solicitar({ api, elenco }, vestigioId, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    await executar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });

    const todo = [...api.ledger.ctx.estado.values()].map((valor) => valor.toString()).join('\n');
    for (const proibido of [OBSERVACAO, 'ofício', MOTIVO_DA_RECUSA, 'decisao-judicial', 'Decisão judicial', 'SINTETICO', 'Caso Ipê']) {
      assert.ok(!todo.includes(proibido), `o ledger guarda "${proibido}"`);
    }
    assert.ok(todo.includes(SHA_DA_DECISAO), 'só o hash da decisão vai ao ledger');
    const tipos = JSON.parse(await api.ledger.avaliar('LerAtivo', api.banco.vestigios.linhas[0].assetRef));
    assert.equal(tipos.destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
  });
});

test('D3: a recusa limpa a pendência sem mudar o estado, guarda o texto só no MySQL e permite nova solicitação', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);

    const curta = await enviar(api, cookies.externo, vestigioId, { tipo: 'recusarDestinacao', justificativa: 'curta' });
    assert.equal(curta.status, 400);
    await executar(api, cookies.externo, vestigioId, { tipo: 'recusarDestinacao', justificativa: MOTIVO_DA_RECUSA });
    const vestigio = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao], ['Armazenado', null]);
    assert.deepEqual([api.banco.custodia.descartes[0].situacao, api.banco.custodia.descartes[0].motivoRecusa], ['RECUSADA', MOTIVO_DA_RECUSA]);
    assert.ok(!('destinacaoPendente' in await ativoDe(api, vestigioId)));
    await verificar(api, cookies, vestigioId, 'recusada');

    const jaRespondida = await enviar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.deepEqual([jaRespondida.status, jaRespondida.corpo.codigo], [409, 'DESTINACAO_INEXISTENTE']);

    await solicitar({ api, elenco }, vestigioId, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' });
    await executar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
    assert.equal(api.banco.custodia.descartes.length, 2, 'a primeira solicitação continua registrada (RN11)');
    await verificar(api, cookies, vestigioId, 'restituído');
  });
});

test('permissões: só a Central solicita e só o Externo responde, exatamente como policy.js', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    const papeis = { administrador: 'ADMIN', central: 'CUSTODIA', outraCentral: 'CUSTODIA', coletor: 'COLETOR', perito: 'PERITO', externo: 'EXTERNO' };
    await enviarArquivo(api, cookies.central);
    for (const [papel, perfil] of Object.entries(papeis)) {
      if (papel === 'central') continue; // o custodiante com permissão: coberto pelo caminho feliz
      const resposta = await enviar(api, cookies[papel], vestigioId, pedirSolicitacao());
      assert.equal(resposta.status, 403, `${papel} (${perfil}) solicitando`); // sem permissão ou, sendo Central, sem a custódia
    }
    assert.deepEqual(api.banco.custodia.descartes, [], 'nada foi gravado pelos perfis sem permissão');
    await solicitar({ api, elenco }, vestigioId);
    for (const [papel, perfil] of Object.entries(papeis)) {
      for (const tipo of ['aprovarDestinacao', 'recusarDestinacao']) {
        if (ACOES_POR_PERFIL.autorizarDestinacao.includes(perfil)) continue;
        const resposta = await enviar(api, cookies[papel], vestigioId, { tipo, justificativa: MOTIVO_DA_RECUSA });
        assert.equal(resposta.status, 403, `${papel} ${tipo}`);
      }
    }
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.situacao, 'SOLICITADA');
  });
});

test('RN16: quem solicitou não aprova nem recusa (API) e o MySQL tem a última barreira', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);
    // A matriz já impede a Central de responder; força o caso "o solicitante é o Externo" no banco para provar a regra.
    api.banco.custodia.descartes[0].solicitadoPorId = id('externo');
    for (const corpo of [{ tipo: 'aprovarDestinacao' }, { tipo: 'recusarDestinacao', justificativa: MOTIVO_DA_RECUSA }]) {
      const resposta = await enviar(api, cookies.externo, vestigioId, corpo);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [403, 'RN16_MESMO_ATOR']);
    }
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Armazenado');
  });
});

test('validações: custodiante, estado, anexo, tipo, observação, parâmetro desconhecido e solicitação duplicada', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    await enviarArquivo(api, cookies.central);
    const emRecebido = await enviar(api, cookies.central, vestigioId, pedirSolicitacao());
    assert.deepEqual([emRecebido.status, emRecebido.corpo.codigo], [409, 'TRANSICAO_INVALIDA']);
    await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });

    const codigo = async (cookie, corpo) => { const r = await enviar(api, cookie, vestigioId, corpo); return [r.status, r.corpo.codigo]; };
    assert.deepEqual(await codigo(cookies.outraCentral, pedirSolicitacao()), [403, 'NAO_E_CUSTODIANTE']);
    assert.deepEqual(await codigo(cookies.central, pedirSolicitacao({ tipoDestinacao: 'INCINERAR' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(cookies.central, pedirSolicitacao({ anexo: { ...anexoDaDecisao, sha256: 'x' } })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(cookies.central, pedirSolicitacao({ anexo: { ...anexoDaDecisao, tamanho: 3 } })), [422, 'ANEXO_DIVERGENTE']);
    assert.deepEqual(await codigo(cookies.central, pedirSolicitacao({ observacao: 'x'.repeat(2001) })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(cookies.central, pedirSolicitacao({ numeroAutorizacao: '1' })), [400, 'REQUISICAO_INVALIDA']);
    assert.deepEqual(await codigo(cookies.externo, { tipo: 'aprovarDestinacao' }), [409, 'DESTINACAO_INEXISTENTE']);
    assert.equal(api.banco.custodia.descartes.length, 0);

    await solicitar({ api, elenco }, vestigioId);
    assert.deepEqual(await codigo(cookies.central, pedirSolicitacao()), [409, 'DESTINACAO_PENDENTE']);
  });
});

test('um 409 por agregado ocupado: com a solicitação aberta na outbox, a aprovação é recusada até a confirmação', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await enviarArquivo(api, cookies.central);
    const aberta = await enviar(api, cookies.central, vestigioId, pedirSolicitacao());
    assert.equal(aberta.status, 202);
    const ocupado = await enviar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.equal(ocupado.status, 409);
    assert.ok(['OPERACAO_EM_ANDAMENTO', 'DESTINACAO_INEXISTENTE'].includes(ocupado.corpo.codigo));
    const outraSolicitacao = await enviar(api, cookies.central, vestigioId, pedirSolicitacao());
    assert.deepEqual([outraSolicitacao.status, outraSolicitacao.corpo.codigo], [409, 'OPERACAO_EM_ANDAMENTO']);
    await api.drenar();
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.situacao, 'SOLICITADA');
  });
});

test('RN17: com a VC do aprovador revogada no ledger, a aprovação vira FALHA (CC_CREDENCIAL_INVALIDA) e o domínio não muda', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);

    // A revogação entra na fila antes; o MySQL ainda enxerga a VC como vigente quando o Externo pede a aprovação.
    const revogacao = await api.chamar('POST', `/api/usuarios/${id('externo')}/revogar-permissao`, { corpo: {}, cookie: cookies.administrador });
    assert.equal(revogacao.status, 202, revogacao.texto);
    const aprovacao = await enviar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.equal(aprovacao.status, 202);
    await api.drenar();

    const operacao = (await api.chamar('GET', `/api/operacoes/${aprovacao.corpo.operationId}`, { cookie: cookies.externo })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'CC_CREDENCIAL_INVALIDA']);
    const vestigio = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao.situacao], ['Armazenado', 'SOLICITADA']);
    assert.equal((await ativoDe(api, vestigioId)).estado, 'Armazenado');
    await verificar(api, cookies, vestigioId, 'aprovação falhou');

    // Agora o MySQL também sabe: o Externo é barrado antes de assinar. Outro juiz (VC vigente) conclui.
    const barrado = await enviar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.deepEqual([barrado.status, barrado.corpo.codigo], [403, 'SEM_CREDENCIAL_VIGENTE']);
    const cookieDoOutroJuiz = await usuarioPronto(api, cookies.administrador, 'u-outrojuiz', 'externo', 'Outro Juiz');
    await executar(api, cookieDoOutroJuiz, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Descartado');
    await verificar(api, cookies, vestigioId, 'concluído por outro juiz');
  });
});

test('falha definitiva da solicitação (VC da Central revogada): descarte FALHA, estado intacto e nova solicitação possível depois', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await enviarArquivo(api, cookies.central);
    await api.chamar('POST', `/api/usuarios/${id('central')}/revogar-permissao`, { corpo: {}, cookie: cookies.administrador });
    const pedido = await enviar(api, cookies.central, vestigioId, pedirSolicitacao());
    assert.equal(pedido.status, 202);
    await api.drenar();

    assert.equal(api.banco.custodia.descartes[0].situacao, 'FALHA');
    const vestigio = await ler(api, cookies.administrador, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.destinacao], ['Armazenado', null]);
    await verificar(api, cookies, vestigioId, 'solicitação falhou');
  });
});

test('verificador: tipo da destinação adulterado no MySQL ou arquivo da decisão alterado no disco é Divergente', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);
    await verificar(api, cookies, vestigioId, 'antes de adulterar');

    api.banco.custodia.descartes[0].tipo = 'RESTITUICAO';
    let resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.deepEqual([resultado.integro, resultado.divergencias], [false, ['DESTINACAO_DIVERGENTE']]);
    api.banco.custodia.descartes[0].tipo = 'DESCARTE';
    await verificar(api, cookies, vestigioId, 'restaurado');

    const arquivo = path.join(api.diretorioDeAnexos, 'anexos', SHA_DA_DECISAO);
    const candidatos = await fs.readdir(path.join(api.diretorioDeAnexos, 'anexos'), { recursive: true });
    const gravado = candidatos.find((nome) => nome.includes(SHA_DA_DECISAO));
    assert.ok(gravado, `arquivo da decisão não encontrado (${arquivo})`);
    const caminho = path.join(api.diretorioDeAnexos, 'anexos', gravado);
    await fs.chmod(caminho, 0o600);
    await fs.writeFile(caminho, 'conteúdo trocado');
    resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.deepEqual([resultado.integro, resultado.divergencias], [false, ['ANEXO_ALTERADO']]);
  });
});

test('Descartado adulterado de volta para Armazenado no MySQL é Divergente (o ledger manda)', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);
    await executar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    api.banco.vestigios.linhas[0].estado = 'Armazenado';
    const resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.equal(resultado.integro, false);
    assert.ok(resultado.divergencias.includes('ESTADO'));
  });
});

test('B2: só o cargo de juiz aprova ou recusa; ministério público e advogado recebem 403 CARGO_SEM_PERMISSAO e nada muda', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await armazenar({ api, elenco });
    await solicitar({ api, elenco }, vestigioId);
    for (const [login, cargo] of [['u-promotor', 'MINISTERIO_PUBLICO'], ['u-advogada', 'ADVOGADO']]) {
      const cookie = await usuarioPronto(api, cookies.administrador, login, 'externo', login, cargo);
      for (const tipo of ['aprovarDestinacao', 'recusarDestinacao']) {
        const resposta = await enviar(api, cookie, vestigioId, tipo === 'recusarDestinacao' ? { tipo, justificativa: MOTIVO_DA_RECUSA } : { tipo });
        assert.deepEqual([resposta.status, resposta.corpo.codigo], [403, 'CARGO_SEM_PERMISSAO'], `${cargo} ${tipo}`);
      }
      // Os demais cargos continuam consultando e verificando.
      assert.equal((await integridade(api, cookie, vestigioId)).integro, true, cargo);
    }
    assert.equal((await ler(api, cookies.central, vestigioId)).destinacao.situacao, 'SOLICITADA');
    await executar(api, cookies.externo, vestigioId, { tipo: 'aprovarDestinacao' });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Descartado');
  });
});
