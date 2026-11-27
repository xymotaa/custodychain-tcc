// Autoria: Lucas Barros Mota (2026)
// Fatia 4 de ponta a ponta sobre a PILHA REAL em processo: API + wallet + gateway + chaincode (stub em memória).
// Só o banco é o fake em memória (o mesmo contrato roda no MySQL real em banco.integration.test.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { entradaDe, cadastrar, ativoNoLedger, DESCRICAO, LACRE } = require('../suporte-teste/cenarioDeVestigios');
const {
  LAUDO_PDF, LAUDO_PDF_V2, sha256DoPdf, descricaoDoLaudo, emitirLaudo, JUSTIFICATIVA_DA_PERICIA, LACRE_NOVO, resselar, comElenco, enviar, ler, integridade, linhaDoTempo, executar, cadastrarColetado, receberNaCentral, periciar,
} = require('../suporte-teste/elencoDeCustodia');
const { ACOES_POR_PERFIL } = require('../src/domain/permissoes');
const { hashCanonico } = require('../../shared/c14n.cjs');

const LACRE_ERRADO = 'LAC-ERRADO-999';
const JUSTIFICATIVA = 'Embalagem violada na chegada, recusado.';
const SHA_DO_LAUDO = sha256DoPdf(LAUDO_PDF);
const SHA_DO_LAUDO_V2 = sha256DoPdf(LAUDO_PDF_V2);


test('ciclo completo: Coletado a Armazenado com o verificador Íntegro em cada passo e a linha do tempo inteira', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const verificarAgora = async (estadoEsperado) => {
      const resultado = await integridade(api, cookies.administrador, vestigioId);
      assert.equal(resultado.integro, true, `${estadoEsperado}: ${JSON.stringify(resultado.divergencias)}`);
      assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, estadoEsperado);
      return resultado;
    };
    await verificarAgora('Coletado');

    // 202: a intenção não muda o estado de domínio; só a confirmação do ledger (TX2) muda.
    const remessa = await enviar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal(remessa.status, 202);
    assert.match(remessa.corpo.operationId, /^urn:uuid:/);
    const antes = await ler(api, cookies.coletor, vestigioId);
    assert.deepEqual([antes.estado, antes.transferencia], ['Coletado', null]);
    assert.equal((await linhaDoTempo(api, cookies.coletor, vestigioId)).at(-1).confirmado, false);
    assert.equal((await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef)).estado, 'Coletado');
    await api.drenar();
    const emTransporte = await ler(api, cookies.coletor, vestigioId);
    assert.equal(emTransporte.estado, 'EmTransporte');
    assert.deepEqual(
      [emTransporte.transferencia.origemId, emTransporte.transferencia.destinoId, emTransporte.transferencia.estadoAnterior],
      [id('coletor'), id('central'), 'Coletado'],
    );
    assert.equal(emTransporte.responsavelId, id('coletor'), 'em trânsito a custódia continua com quem remeteu');
    await verificarAgora('EmTransporte');

    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: ` ${LACRE.toLowerCase()} ` });
    const recebido = await verificarAgora('Recebido');
    assert.equal(recebido.situacao, 'VERIFICADO');
    assert.equal((await ler(api, cookies.central, vestigioId)).responsavelId, id('central'));

    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    await verificarAgora('Recebido');
    await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });
    await verificarAgora('EmPericia');
    await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF);
    await verificarAgora('Periciado');

    // R1: o lacre rompido ao iniciar a perícia não deixa o vestígio seguir; o Perito reseala e então devolve (D2).
    const semResselar = await enviar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.deepEqual([semResselar.status, semResselar.corpo.codigo], [409, 'LACRE_ROMPIDO']);
    await resselar({ api, elenco }, vestigioId);
    const resselado = await verificarAgora('Periciado');
    assert.equal(resselado.divergencias.length, 0);
    await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await verificarAgora('EmTransporte');
    // A Central confere o lacre VIGENTE (o novo), não o do cadastro.
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE_NOVO });
    await verificarAgora('Recebido');
    await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
    const final = await verificarAgora('Armazenado');
    assert.equal(final.eventos.length, 11);
    assert.ok(final.eventos.every((evento) => evento.ok === true));

    // Projeções: perícia concluída, laudo confirmado, lacre rompido, armazenamento e remessas aceitas.
    const banco = api.banco.custodia;
    assert.deepEqual(banco.pericias.map((p) => p.situacao), ['CONCLUIDA']);
    assert.deepEqual(banco.laudos.map((l) => [l.versao, l.conteudo, l.hashLaudo, Boolean(l.assinadoEm)]), [[1, null, SHA_DO_LAUDO, true]]);
    const [lacreDoCadastro, lacreNovo] = api.banco.vestigios.linhas[0].lacres;
    assert.deepEqual([lacreDoCadastro.situacao, lacreDoCadastro.justificativaRompimento], ['ROMPIDO', JUSTIFICATIVA_DA_PERICIA]);
    assert.deepEqual([lacreNovo.numero, lacreNovo.situacao, lacreNovo.lacreAnteriorId], [LACRE_NOVO, 'INTACTO', lacreDoCadastro.id]);
    assert.deepEqual(banco.armazenamentos.map((a) => [a.situacao, a.recebidoPorId]), [['GUARDADO', id('central')]]);
    assert.deepEqual(banco.movimentacoes.map((m) => [m.situacao, m.lacreConfere]), [['ACEITA', true], ['ACEITA', true], ['ACEITA', true]]);
    const vestigio = api.banco.vestigios.linhas[0];
    assert.deepEqual([vestigio.etapa, vestigio.fase], [9, 'INTERNA']);

    const ledger = await ativoNoLedger(api, vestigio.assetRef);
    assert.deepEqual([ledger.estado, ledger.seq, ledger.laudoVersao, ledger.hashLaudo], ['Armazenado', 11, 1, SHA_DO_LAUDO]);

    const linha = await linhaDoTempo(api, cookies.administrador, vestigioId);
    assert.deepEqual(linha.map((e) => e.tipo), [
      'cadastro', 'transferir', 'receber', 'transferir', 'receber', 'iniciarPericia', 'emitirLaudo', 'resselar', 'transferir', 'receber',
      'armazenar',
    ]);
    assert.deepEqual(linha.map((e) => e.seq), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.ok(linha.every((e) => e.confirmado === true && /^[0-9a-f]{64}$/.test(e.hash)));
    assert.deepEqual(linha.at(-1).autorNome, 'Carlos Central');
    assert.deepEqual(linha.find((e) => e.tipo === 'receber').detalhes.lacreConferido, true);
    assert.deepEqual(linha.find((e) => e.tipo === 'emitirLaudo').detalhes, { laudoVersao: 1 });
    assert.deepEqual(linha.find((e) => e.tipo === 'iniciarPericia').detalhes, { lacreRompido: true, justificativa: JUSTIFICATIVA_DA_PERICIA });
    assert.deepEqual(linha.find((e) => e.tipo === 'resselar').detalhes, { lacreRompido: false });
    const ledgerFinal = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual([ledgerFinal.lacreRompido, ledgerFinal.hashLacre], [false, hashCanonico({
      lacreAnterior: LACRE, lacreNovo: LACRE_NOVO, justificativa: JUSTIFICATIVA_DA_PERICIA,
    })]);
  });
});

test('RN15/RNF17: nenhum texto de caso, de lacre, de justificativa ou de laudo, nem login ou nome, chega ao ledger', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await executar(api, cookies.central, vestigioId, { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: JUSTIFICATIVA });
    await receberNaCentral({ api, elenco }, vestigioId);
    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
    await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Armazenado');

    const ledgerInteiro = [...api.ledger.ctx.estado.entries()]
      .filter(([chave]) => /^(SOP|ASSET|AOP):/.test(chave))
      .map(([, valor]) => valor.toString()).join('\n');
    assert.ok(ledgerInteiro.length > 1000);
    for (const proibido of [DESCRICAO, 'Pistola', LACRE, 'LAC-', LACRE_ERRADO, JUSTIFICATIVA, 'Embalagem', 'laudo sintetico', 'Clara', 'Carlos', 'Paulo',
      'u-coletor', 'u-central', 'u-perito', 'Caso Ipê', 'Aparelho celular', 'RE-2027']) {
      assert.ok(!ledgerInteiro.includes(proibido), `o ledger contém "${proibido}"`);
    }
  });
});

test('C3: a linha do tempo e o verificador mostram o txId e o bloco de cada evento; pendente ainda não tem recibo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const pendente = await enviar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal(pendente.status, 202);
    const antes = await linhaDoTempo(api, cookies.coletor, vestigioId);
    assert.deepEqual([antes.at(-1).confirmado, antes.at(-1).txId, antes.at(-1).bloco], [false, null, null]);
    await api.drenar();

    const eventos = await linhaDoTempo(api, cookies.coletor, vestigioId);
    assert.equal(eventos.length, 2);
    for (const evento of eventos) {
      assert.equal(evento.confirmado, true);
      assert.match(evento.txId, /^tx\d+$/);
      assert.ok(Number.isInteger(evento.bloco) && evento.bloco >= 1);
    }
    assert.notEqual(eventos[0].txId, eventos[1].txId);

    const resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.equal(resultado.integro, true, JSON.stringify(resultado.divergencias));
    assert.deepEqual(resultado.eventos.map((e) => e.txId), eventos.map((e) => e.txId), 'o txId do verificador é o do índice do ledger');
    assert.deepEqual(resultado.eventos.map((e) => e.bloco), eventos.map((e) => e.bloco));
    assert.equal(resultado.eventos[0].txId, resultado.txId, 'o primeiro evento é a coleta: mesmo txId do ASSET');
  });
});

test('DP-7: laudos versionados (texto e hash) para quem verifica; o vestígio traz só o laudo vigente; o Coletor não lê', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const laudos = async (cookie) => api.chamar('GET', `/api/vestigios/${vestigioId}/laudos`, { cookie });

    assert.deepEqual((await laudos(cookies.perito)).corpo, { laudos: [] });
    assert.equal((await ler(api, cookies.perito, vestigioId)).laudoVigente, null);

    await periciar({ api, elenco }, vestigioId);
    await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF_V2);

    const resposta = await laudos(cookies.externo);
    assert.equal(resposta.status, 200);
    const arquivo = (pdf) => ({ nome: 'laudo.pdf', tamanho: pdf.length });
    assert.deepEqual(resposta.corpo.laudos.map((l) => [l.versao, l.conteudo, l.hashLaudo, l.arquivo, l.vigente]), [
      [1, null, SHA_DO_LAUDO, arquivo(LAUDO_PDF), false],
      [2, null, SHA_DO_LAUDO_V2, arquivo(LAUDO_PDF_V2), true],
    ]);
    assert.ok(resposta.corpo.laudos.every((l) => /^\d{4}-\d{2}-\d{2}T.*Z$/.test(l.emitidoEm)));

    const vigente = (await ler(api, cookies.administrador, vestigioId)).laudoVigente;
    assert.deepEqual([vigente.versao, vigente.hashLaudo], [2, SHA_DO_LAUDO_V2]);
    assert.deepEqual(vigente.arquivo, { nome: 'laudo.pdf', tamanho: LAUDO_PDF_V2.length });
    assert.equal('conteudo' in vigente, false, 'o texto do laudo só sai em /laudos');

    assert.equal((await laudos(cookies.coletor)).status, 403);
    assert.equal((await api.chamar('GET', '/api/vestigios/9999/laudos', { cookie: cookies.perito })).status, 404);
  });
});

test('R1: justificativa do rompimento (mín. 10) só no MySQL; reselagem exige Periciado com lacre rompido; LACRE_EM_USO; verificador LACRE_DIVERGENTE', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE });

    for (const justificativa of [undefined, '', '   curto  ']) {
      const curta = await enviar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa });
      assert.equal(curta.status, 400, String(justificativa));
    }
    const antesDaPericia = await enviar(api, cookies.perito, vestigioId, { tipo: 'resselar', novoLacre: LACRE_NOVO });
    assert.deepEqual([antesDaPericia.status, antesDaPericia.corpo.codigo], [409, 'TRANSICAO_INVALIDA']);

    await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });
    assert.equal((await ler(api, cookies.perito, vestigioId)).lacreRompido, true);
    const ledgerNoTexto = JSON.stringify(await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef));
    assert.ok(!ledgerNoTexto.includes(JUSTIFICATIVA_DA_PERICIA) && !ledgerNoTexto.includes(LACRE), 'RN15: nem a justificativa nem o lacre no ledger');
    const semLaudo = await enviar(api, cookies.perito, vestigioId, { tipo: 'resselar', novoLacre: LACRE_NOVO });
    assert.equal(semLaudo.status, 409, 'EmPericia: ainda sem laudo');
    await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF);

    const guardaBloqueada = await enviar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.deepEqual([guardaBloqueada.status, guardaBloqueada.corpo.codigo], [409, 'LACRE_ROMPIDO']);
    const emUso = await enviar(api, cookies.perito, vestigioId, { tipo: 'resselar', novoLacre: ` ${LACRE.toLowerCase()} ` });
    assert.deepEqual([emUso.status, emUso.corpo.codigo], [409, 'LACRE_EM_USO']);
    assert.equal(api.banco.vestigios.linhas[0].lacres.length, 1, 'o lacre em uso não deixou reserva');
    const semNumero = await enviar(api, cookies.perito, vestigioId, { tipo: 'resselar', novoLacre: '  ' });
    assert.equal(semNumero.status, 400);

    // Reservado na TX1, vigente só depois do ledger: com a operação aberta o lacre vigente ainda é o rompido.
    const pendente = await enviar(api, cookies.perito, vestigioId, { tipo: 'resselar', novoLacre: LACRE_NOVO });
    assert.equal(pendente.status, 202);
    assert.deepEqual(api.banco.vestigios.linhas[0].lacres.map((l) => l.situacao), ['ROMPIDO', 'SUBSTITUIDO']);
    assert.equal((await ler(api, cookies.perito, vestigioId)).lacreRompido, true);
    await api.drenar();
    const depois = await ler(api, cookies.perito, vestigioId);
    assert.deepEqual([depois.lacreRompido, depois.estado, depois.lacre], [false, 'Periciado', LACRE], 'o lacre do cadastro segue no hashVestigio');
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
    const jaIntacto = await enviar(api, cookies.perito, vestigioId, { tipo: 'resselar', novoLacre: 'LAC-OUTRO-1' });
    assert.equal(jaIntacto.status, 409);

    // Verificador: o MySQL não reproduz o ledger se o lacre vigente ou o motivo do rompimento forem trocados.
    const lacres = api.banco.vestigios.linhas[0].lacres;
    const verificar = async () => (await integridade(api, cookies.administrador, vestigioId)).divergencias;
    lacres[1].numero = 'LAC-FORJADO-1';
    assert.deepEqual(await verificar(), ['LACRE_DIVERGENTE']);
    lacres[1].numero = LACRE_NOVO;
    lacres[0].justificativaRompimento = 'Outro motivo qualquer inventado.';
    assert.deepEqual(await verificar(), ['LACRE_DIVERGENTE']);
    lacres[0].justificativaRompimento = JUSTIFICATIVA_DA_PERICIA;
    lacres[1].situacao = 'ROMPIDO';
    assert.deepEqual(await verificar(), ['LACRE_DIVERGENTE']);
    lacres[1].situacao = 'INTACTO';
    assert.deepEqual(await verificar(), []);
  });
});

test('S1: uma remessa seguinte com lacre conferido não restaura a custódia comprometida', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
    await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });

    const atual = await ler(api, cookies.central, vestigioId);
    assert.equal(atual.estado, 'CustodiaComprometida');
    const ledger = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.equal(ledger.estado, 'CustodiaComprometida');
    const resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.equal(resultado.integro, true, JSON.stringify(resultado.divergencias));
  });
});

test('D8/RN21: o lacre digitado nunca é persistido; lacre errado após a entrada inicial leva a CustodiaComprometida e só o booleano é guardado', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });

    const atual = await ler(api, cookies.perito, vestigioId);
    assert.deepEqual([atual.estado, atual.responsavelId], ['CustodiaComprometida', id('perito')]);
    assert.equal(api.banco.custodia.movimentacoes[1].lacreConfere, false);
    const linha = await linhaDoTempo(api, cookies.perito, vestigioId);
    assert.deepEqual(linha.at(-1).detalhes, { origemId: id('central'), lacreConferido: false });
    assert.deepEqual([linha.at(-1).de, linha.at(-1).para], ['EmTransporte', 'CustodiaComprometida']);
    const ledger = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual([ledger.estado, ledger.custodianDid], ['CustodiaComprometida', api.repositorio.usuarios.get(id('perito')).did]);
    const resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.equal(resultado.integro, true, JSON.stringify(resultado.divergencias));

    const tudoNoBanco = JSON.stringify([
      api.banco.ledger.linhas, api.banco.custodia, api.banco.vestigios.linhas, api.eventosDeAuditoria, api.logsDeErro,
    ]);
    assert.ok(!tudoNoBanco.includes(LACRE_ERRADO), 'o número digitado não está em nenhuma tabela, comando, auditoria ou log');

    // D2: da custódia comprometida o vestígio segue para guarda (ou volta à estrada).
    await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Armazenado');
  });
});

test('lacre divergente na ENTRADA INICIAL na Central: 409 LACRE_DIVERGENTE_NA_ENTRADA, nada muda e só a recusa resta; a nova tentativa com o lacre certo recebe', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    const linhasAntes = api.banco.ledger.linhas.length;

    const resposta = await enviar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
    assert.deepEqual([resposta.status, resposta.corpo.codigo], [409, 'LACRE_DIVERGENTE_NA_ENTRADA']);
    assert.match(resposta.corpo.mensagem, /recuse a remessa/);
    assert.ok(!JSON.stringify(resposta.corpo).includes(LACRE), 'o número registrado não vaza na mensagem');
    assert.equal(api.banco.ledger.linhas.length, linhasAntes, 'nenhuma operação foi enfileirada');
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'EmTransporte');

    await executar(api, cookies.central, vestigioId, { tipo: 'recusar', motivos: ['VESTIGIO_INCOMPATIVEL'], detalhamento: 'O lacre informado não confere com o registrado.' });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Coletado');
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    const erradoDeNovo = await enviar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
    assert.equal(erradoDeNovo.corpo.codigo, 'LACRE_DIVERGENTE_NA_ENTRADA', 'a recusa devolve a Coletado: continua sendo entrada inicial');
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Recebido');
  });
});

test('lacre divergente DEPOIS da entrada inicial (Central recebendo de volta da perícia): prossegue como não conformidade e vai a CustodiaComprometida', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await periciar({ api, elenco }, vestigioId);
    await resselar({ api, elenco }, vestigioId);
    await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    const conferencia = await api.chamar('POST', `/api/vestigios/${vestigioId}/conferir-lacre`, { corpo: { lacreInformado: LACRE_ERRADO }, cookie: cookies.central });
    assert.deepEqual(conferencia.corpo, { confere: false, podeProsseguir: true });
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'CustodiaComprometida');
  });
});

test('RN19: a recusa devolve o estado anterior e a custódia a quem remeteu, no MySQL e no ledger (inclusive de Recebido, D2)', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const assetRef = api.banco.vestigios.linhas[0].assetRef;
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });

    const curta = await enviar(api, cookies.central, vestigioId, { tipo: 'recusar', motivos: [] });
    assert.equal(curta.status, 400);
    await executar(api, cookies.central, vestigioId, { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: JUSTIFICATIVA });
    let atual = await ler(api, cookies.coletor, vestigioId);
    assert.deepEqual([atual.estado, atual.responsavelId, atual.transferencia], ['Coletado', id('coletor'), null]);
    assert.deepEqual(api.banco.custodia.movimentacoes.map((m) => [m.situacao, m.motivoRecusa, m.aprovadoPorId]), [['RECUSADA', JUSTIFICATIVA, id('central')]]);
    assert.deepEqual([(await ativoNoLedger(api, assetRef)).estado, (await ativoNoLedger(api, assetRef)).custodianDid], ['Coletado', api.repositorio.usuarios.get(id('coletor')).did]);
    assert.ok(!('transferenciaPendente' in await ativoNoLedger(api, assetRef)));
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
    const linha = await linhaDoTempo(api, cookies.coletor, vestigioId);
    assert.deepEqual([linha.at(-1).tipo, linha.at(-1).para, linha.at(-1).detalhes.justificativa], ['recusar', 'Coletado', JUSTIFICATIVA]);

    // De Recebido: o Perito recusa e o vestígio volta a Recebido, com a Central.
    await receberNaCentral({ api, elenco }, vestigioId);
    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'recusar', motivos: ['REQUISICAO_SEM_AUTORIDADE'], detalhamento: 'Não há requisição de perícia.' });
    atual = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([atual.estado, atual.responsavelId], ['Recebido', id('central')]);
    assert.equal((await ativoNoLedger(api, assetRef)).estado, 'Recebido');
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
  });
});

test('RN16: a política e o chaincode recusam que quem criou a remessa a aprove', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);

    // Destino igual à origem é recusado antes de qualquer assinatura.
    const paraSiMesmo = await enviar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal(paraSiMesmo.status, 400);

    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    const naoDestinatario = await enviar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    assert.deepEqual([naoDestinatario.status, naoDestinatario.corpo.codigo], [403, 'NAO_E_DESTINATARIO']);

    // Estado adulterado de modo a que o destino seja o próprio criador: RN16 barra o recebimento.
    api.banco.custodia.movimentacoes.at(-1).destinoId = id('central');
    const proprio = await enviar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    assert.deepEqual([proprio.status, proprio.corpo.codigo], [403, 'RN16_MESMO_ATOR']);
    assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'EmTransporte');
  });
});

test('permissões por perfil: cada tipo de evento só passa para os perfis da matriz de policy.js', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const acaoDoTipo = {
      transferir: 'movimentar', receber: 'receber', recusar: 'receber', iniciarPericia: 'iniciarPericia', emitirLaudo: 'emitirLaudo', resselar: 'resselar', armazenar: 'armazenar',
    };
    const corpos = {
      transferir: { tipo: 'transferir', destinoId: id('central') }, receber: { tipo: 'receber', lacreInformado: LACRE },
      recusar: { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: JUSTIFICATIVA }, iniciarPericia: { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA },
      emitirLaudo: { tipo: 'emitirLaudo', laudo: descricaoDoLaudo(LAUDO_PDF) }, resselar: { tipo: 'resselar', novoLacre: LACRE_NOVO }, armazenar: { tipo: 'armazenar' },
    };
    const perfilDoBanco = { administrador: 'ADMIN', central: 'CUSTODIA', outraCentral: 'CUSTODIA', coletor: 'COLETOR', perito: 'PERITO', externo: 'EXTERNO' };
    for (const [tipo, acao] of Object.entries(acaoDoTipo)) {
      for (const papel of Object.keys(perfilDoBanco)) {
        if (papel === 'coletor' && tipo === 'transferir') continue; // o único que de fato transfere (testado no ciclo)
        const resposta = await enviar(api, cookies[papel], vestigioId, corpos[tipo]);
        const permitido = ACOES_POR_PERFIL[acao].includes(perfilDoBanco[papel]);
        assert.equal(resposta.corpo.codigo === 'ACESSO_NEGADO', !permitido, `${papel} / ${tipo}: ${resposta.texto}`);
        assert.notEqual(resposta.status, 202, `${papel} / ${tipo} não deveria ser aceito neste estado`);
      }
    }
    assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, 'Coletado');
    assert.equal(api.banco.ledger.linhas.filter((l) => l.estado !== 'PUBLICADO' && l.vestigioId === vestigioId).length, 0);
  });
});

test('RN08 e custódia: o coletor e a Central não emitem laudo; quem não tem a custódia não age', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    for (const papel of ['coletor', 'central', 'outraCentral', 'administrador', 'externo']) {
      const resposta = await enviar(api, cookies[papel], vestigioId, { tipo: 'emitirLaudo', laudo: descricaoDoLaudo(LAUDO_PDF) });
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [403, 'ACESSO_NEGADO'], papel);
    }
    const arquivarOutra = await enviar(api, cookies.outraCentral, vestigioId, { tipo: 'armazenar' });
    assert.deepEqual([arquivarOutra.status, arquivarOutra.corpo.codigo], [403, 'NAO_E_CUSTODIANTE']);
    const periciaSemCustodia = await enviar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia' });
    assert.deepEqual([periciaSemCustodia.status, periciaSemCustodia.corpo.codigo], [403, 'NAO_E_CUSTODIANTE']);
    const laudoCedo = await enviar(api, cookies.perito, vestigioId, { tipo: 'emitirLaudo', laudo: descricaoDoLaudo(LAUDO_PDF) });
    assert.equal(laudoCedo.status, 403);
  });
});

test('transições inválidas: 409 com a razão, sem assinar nem gravar nada', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const assinaturasAntes = api.banco.ledger.linhas.length;
    const casos = [
      [cookies.central, { tipo: 'receber', lacreInformado: LACRE }, 409], // não está em trânsito
      [cookies.coletor, { tipo: 'armazenar' }, 403], // coletor não arquiva (perfil)
    ];
    for (const [cookie, corpo, status] of casos) assert.equal((await enviar(api, cookie, vestigioId, corpo)).status, status, corpo.tipo);
    await receberNaCentral({ api, elenco }, vestigioId);
    const iniciarSemPerito = await enviar(api, cookies.central, vestigioId, { tipo: 'iniciarPericia' });
    assert.equal(iniciarSemPerito.status, 403);
    await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
    const depoisDeArmazenado = await enviar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    assert.deepEqual([depoisDeArmazenado.status, depoisDeArmazenado.corpo.codigo], [409, 'TRANSICAO_INVALIDA']);
    const guardaDeNovo = await enviar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
    assert.deepEqual([guardaDeNovo.status, guardaDeNovo.corpo.codigo], [409, 'TRANSICAO_INVALIDA']);
    assert.ok(api.banco.ledger.linhas.length > assinaturasAntes);
    assert.equal(api.banco.ledger.linhas.filter((l) => ['PENDENTE', 'PROCESSANDO'].includes(l.estado)).length, 0);
  });
});

test('um 409 por agregado ocupado: com operação aberta no vestígio, a segunda é recusada; outro vestígio segue livre', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const primeiro = await cadastrarColetado(api, cookies.coletor);
    const segundo = await cadastrarColetado(api, cookies.coletor, { lacre: 'LAC-OUTRO-1' });
    const pedido = { tipo: 'transferir', destinoId: id('central') };

    assert.equal((await enviar(api, cookies.coletor, primeiro, pedido)).status, 202);
    const ocupado = await enviar(api, cookies.coletor, primeiro, pedido);
    assert.deepEqual([ocupado.status, ocupado.corpo.codigo], [409, 'OPERACAO_EM_ANDAMENTO']);
    assert.equal((await enviar(api, cookies.coletor, segundo, pedido)).status, 202, 'o outro agregado não é afetado');
    assert.equal(api.banco.custodia.movimentacoes.filter((m) => m.vestigioId === primeiro).length, 1, 'a segunda tentativa não deixou rastro');
    await api.drenar();
    assert.equal((await enviar(api, cookies.coletor, primeiro, pedido)).status, 409, 'agora por estado: já está em trânsito');
    assert.equal((await ler(api, cookies.coletor, primeiro)).estado, 'EmTransporte');
  });
});

test('RN05/RN13: o laudo é versionado, nunca sobrescreve, e o verificador reproduz o hash do laudo vigente', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await periciar({ api, elenco }, vestigioId);
    const assetRef = api.banco.vestigios.linhas[0].assetRef;

    await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF_V2);
    const [v1, v2] = api.banco.custodia.laudos;
    assert.deepEqual([v1.versao, v1.conteudo, v1.hashLaudo, v1.laudoAnteriorId], [1, null, SHA_DO_LAUDO, null], 'a versão 1 permanece intacta');
    assert.deepEqual([v2.versao, v2.conteudo, v2.hashLaudo, v2.laudoAnteriorId], [2, null, SHA_DO_LAUDO_V2, v1.id]);
    assert.equal(v2.hashVestigios, v1.hashVestigios, 'as duas versões estão amarradas ao mesmo vestígio (RN13)');
    const ledger = await ativoNoLedger(api, assetRef);
    assert.deepEqual([ledger.estado, ledger.laudoVersao, ledger.hashLaudo], ['Periciado', 2, SHA_DO_LAUDO_V2]);
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);

    // Adulterar o hash do laudo vigente no MySQL é detectado pelo hash que o ledger guarda.
    v2.hashLaudo = 'f'.repeat(64);
    assert.deepEqual((await integridade(api, cookies.administrador, vestigioId)).divergencias, ['LAUDO_DIVERGENTE']);
    v2.hashLaudo = SHA_DO_LAUDO_V2;
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
  });
});

test('laudo recusado pelo ledger não confirma nada; a emissão seguinte usa versão maior e o ledger aceita a lacuna', async () => {
  let recusarOperacoes = false;
  await comElenco({
    ledger: (ledger) => {
      const submeter = ledger.submeter;
      ledger.submeter = async (funcao, ...argumentos) => {
        if (recusarOperacoes && funcao === 'RegistrarOperacaoAssinadaV1') throw new Error('CC_CREDENCIAL_INVALIDA: A credencial de permissão está revogada ou expirada.');
        return submeter(funcao, ...argumentos);
      };
    },
  }, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await receberNaCentral({ api, elenco }, vestigioId);
    await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
    await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
    await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });

    recusarOperacoes = true;
    const { operationId } = await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF);
    recusarOperacoes = false;
    assert.equal((await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: cookies.perito })).corpo.estado, 'FALHA');
    assert.equal((await ler(api, cookies.perito, vestigioId)).estado, 'EmPericia');
    assert.deepEqual(api.banco.custodia.laudos.map((l) => [l.versao, l.assinadoEm]), [[1, null]], 'o laudo recusado ficou sem confirmação');
    assert.equal(api.banco.vestigios.linhas[0].lacres[0].situacao, 'ROMPIDO', 'R1: iniciar a perícia rompe o lacre; o laudo recusado não muda isso');

    await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF_V2);
    assert.deepEqual(api.banco.custodia.laudos.map((l) => [l.versao, Boolean(l.assinadoEm)]), [[1, false], [2, true]]);
    const ledger = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual([ledger.estado, ledger.laudoVersao], ['Periciado', 2]);
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
  });
});

test('falha definitiva do ledger não muda o domínio: o estado fica, a remessa vira FALHA e dá para tentar de novo', async () => {
  let recusar = false;
  await comElenco({
    ledger: (ledger) => {
      const submeter = ledger.submeter;
      ledger.submeter = async (funcao, ...argumentos) => {
        if (recusar && funcao === 'RegistrarOperacaoAssinadaV1') throw new Error('CC_CREDENCIAL_INVALIDA: A credencial de permissão está revogada ou expirada.');
        return submeter(funcao, ...argumentos);
      };
    },
  }, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    recusar = true;
    const { operationId } = await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    recusar = false;

    const operacao = (await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: cookies.coletor })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'CC_CREDENCIAL_INVALIDA']);
    const atual = await ler(api, cookies.coletor, vestigioId);
    assert.deepEqual([atual.estado, atual.transferencia, atual.responsavelId], ['Coletado', null, id('coletor')]);
    assert.deepEqual(api.banco.custodia.movimentacoes.map((m) => m.situacao), ['FALHA']);
    assert.deepEqual((await linhaDoTempo(api, cookies.coletor, vestigioId)).map((e) => e.tipo), ['cadastro']);
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);

    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, 'EmTransporte');
    assert.deepEqual(api.banco.custodia.movimentacoes.map((m) => m.situacao), ['FALHA', 'PENDENTE']);
    assert.equal((await ler(api, cookies.coletor, vestigioId)).transferencia.destinoId, id('central'));
  });
});

test('ledger indisponível: a operação espera na outbox sem mudar o domínio; o verificador responde 503, nunca Íntegro', async () => {
  let ledgerFora = false;
  await comElenco({
    ledger: (ledger) => {
      for (const metodo of ['submeter', 'avaliar']) {
        const original = ledger[metodo];
        ledger[metodo] = async (...argumentos) => {
          if (ledgerFora) throw new Error('connect ECONNREFUSED peer0');
          return original(...argumentos);
        };
      }
    },
  }, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    ledgerFora = true;
    const { operationId } = await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal((await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: cookies.coletor })).corpo.estado, 'PENDENTE');
    assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, 'Coletado');
    const indisponivel = await api.chamar('GET', `/api/vestigios/${vestigioId}/integridade`, { cookie: cookies.administrador });
    assert.deepEqual([indisponivel.status, indisponivel.corpo.codigo], [503, 'LEDGER_INDISPONIVEL']);
    assert.doesNotMatch(indisponivel.texto, /ECONNREFUSED|peer0|stack/);
    const emAndamento = await enviar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal(emAndamento.status, 409);

    ledgerFora = false;
    api.avancar(2 * 60 * 1000);
    await api.drenar();
    assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, 'EmTransporte');
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
  });
});

test('verificador: ledger já confirmou e a TX2 ainda não terminou é "banco atrasado", não Divergente', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    api.falhas.projecao = (evento) => evento === 'VESTIGIO_REMESSA_CRIAR';
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, 'Coletado');
    assert.equal((await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef)).estado, 'EmTransporte');
    const meio = await integridade(api, cookies.administrador, vestigioId);
    assert.deepEqual([meio.integro, meio.divergencias], [true, []]);

    // O atraso tolerado tem limite: com a operação pendente, um estado adulterado no MySQL segue Divergente.
    api.banco.vestigios.linhas[0].estado = 'Armazenado';
    assert.ok((await integridade(api, cookies.administrador, vestigioId)).divergencias.includes('ESTADO'));
    api.banco.vestigios.linhas[0].estado = 'Coletado';

    api.falhas.projecao = null;
    api.avancar(60_000);
    await api.drenar();
    assert.equal((await ler(api, cookies.coletor, vestigioId)).estado, 'EmTransporte');
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
  });
});

test('verificador: estado, custodiante e remessa adulterados no MySQL são Divergentes (comparados com o ASSET do ledger)', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    const linha = api.banco.vestigios.linhas[0];
    const verificar = () => integridade(api, cookies.administrador, vestigioId);
    assert.equal((await verificar()).integro, true);

    linha.estado = 'Recebido';
    assert.ok((await verificar()).divergencias.includes('ESTADO'));
    linha.estado = 'Coletado'; // estado revertido ("banco atrás") com todas as operações PUBLICADAS
    assert.ok((await verificar()).divergencias.includes('ESTADO'));
    linha.estado = 'EmTransporte';

    linha.custodianteId = id('perito');
    assert.ok((await verificar()).divergencias.includes('CUSTODIANTE'));
    linha.custodianteId = id('coletor');

    const remessa = api.banco.custodia.movimentacoes[0];
    remessa.destinoId = id('perito');
    assert.ok((await verificar()).divergencias.includes('REMESSA_DIVERGENTE'));
    remessa.destinoId = id('central');
    assert.equal((await verificar()).integro, true);
  });
});

test('a rota de eventos valida a entrada: Content-Type JSON, tipo, parâmetros, destino, vestígio e autenticação', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    const chamar = (cookie, corpo, opcoes = {}) => api.chamar('POST', `/api/vestigios/${opcoes.vestigioId ?? vestigioId}/eventos`, { corpo, cookie, ...opcoes });

    assert.equal((await chamar(cookies.coletor, { tipo: 'transferir', destinoId: id('central') }, { tipo: 'text/plain', bruto: 'x' })).status, 415);
    assert.equal((await chamar(undefined, { tipo: 'armazenar' })).status, 401);
    const desconhecido = await chamar(cookies.coletor, { tipo: 'apagar' });
    assert.deepEqual([desconhecido.status, desconhecido.corpo.codigo], [400, 'REQUISICAO_INVALIDA']);
    assert.equal((await chamar(cookies.coletor, {})).status, 400);
    const extra = await chamar(cookies.coletor, { tipo: 'transferir', destinoId: id('central'), observacao: 'urgente' });
    assert.equal(extra.status, 400);
    assert.match(extra.corpo.mensagem, /observacao/);
    const destinacao = await chamar(cookies.administrador, { tipo: 'autorizarDestinacao', numeroAutorizacao: 'X' });
    assert.deepEqual([destinacao.status, destinacao.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], 'o tipo antigo do mock não existe na API');
    assert.equal((await chamar(cookies.coletor, { tipo: 'transferir', destinoId: id('coletor') })).status, 400);
    assert.equal((await chamar(cookies.coletor, { tipo: 'transferir' })).status, 400);
    const destinoSemPerfil = await chamar(cookies.coletor, { tipo: 'transferir', destinoId: id('externo') });
    assert.deepEqual([destinoSemPerfil.status, destinoSemPerfil.corpo.codigo], [422, 'DESTINO_INVALIDO']);
    assert.equal((await chamar(cookies.coletor, { tipo: 'transferir', destinoId: '999' })).status, 422);
    assert.equal((await chamar(cookies.coletor, { tipo: 'transferir', destinoId: id('central') }, { vestigioId: '999' })).status, 404);
    assert.equal((await chamar(cookies.coletor, { tipo: 'transferir', destinoId: id('central') }, { vestigioId: 'abc' })).status, 404);

    for (const resposta of [desconhecido, extra, destinacao, destinoSemPerfil]) assert.doesNotMatch(resposta.texto, /stack|\bat \w+.*\.js/);
    assert.equal(api.banco.ledger.linhas.filter((l) => l.estado !== 'PUBLICADO').length, 0, 'nenhum pedido inválido virou operação');
  });
});

test('vestígio ainda não ancorado e usuário com troca de senha pendente não movimentam', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const { vestigio } = (await cadastrar(api, cookies.coletor)).corpo; // sem drenar: ainda é "intenção"
    const cedo = await enviar(api, cookies.coletor, vestigio.id, { tipo: 'transferir', destinoId: id('central') });
    assert.deepEqual([cedo.status, cedo.corpo.codigo], [409, 'VESTIGIO_NAO_ANCORADO']);

    const criado = await api.chamar('POST', '/api/usuarios', { corpo: { nome: 'Novo Perito', senha: 'senha-inicial-12', login: 'u-novo', perfil: 'perito' }, cookie: cookies.administrador });
    assert.equal(criado.status, 202);
    await api.drenar();
    const cookieNovo = await api.cookieDeEntrada('u-novo', 'senha-inicial-12');
    const bloqueado = await enviar(api, cookieNovo, vestigio.id, { tipo: 'iniciarPericia' });
    assert.deepEqual([bloqueado.status, bloqueado.corpo.codigo], [403, 'TROCA_SENHA_OBRIGATORIA']);
    const lista = await api.chamar('GET', '/api/destinatarios', { cookie: cookieNovo });
    assert.deepEqual([lista.status, lista.corpo.codigo], [403, 'TROCA_SENHA_OBRIGATORIA']);
  });
});

test('destinatários: só quem pode transferir os vê, e só usuários ativos de perfil que recebe, sem o próprio', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const nomes = async (papel) => (await api.chamar('GET', '/api/destinatarios', { cookie: cookies[papel] })).corpo.destinatarios.map((d) => d.id).sort();
    assert.deepEqual(await nomes('coletor'), [id('central'), id('outraCentral'), id('perito')].sort());
    assert.deepEqual(await nomes('central'), [id('outraCentral'), id('perito')].sort());
    assert.deepEqual(await nomes('perito'), [id('central'), id('outraCentral')].sort());
    const perfis = (await api.chamar('GET', '/api/destinatarios', { cookie: cookies.coletor })).corpo.destinatarios.map((d) => d.perfil);
    assert.deepEqual([...new Set(perfis)].sort(), ['central', 'perito']);
    // O administrador não tem a ação; o EXTERNO (juiz) está no teto do perfil por causa do MP e é barrado pelo cargo.
    const recusas = { externo: 'CARGO_SEM_PERMISSAO', administrador: 'ACESSO_NEGADO' };
    for (const papel of ['externo', 'administrador']) {
      const resposta = await api.chamar('GET', '/api/destinatarios', { cookie: cookies[papel] });
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [403, recusas[papel]], papel);
    }
    assert.equal((await api.chamar('GET', '/api/destinatarios', {})).status, 401);
  });
});

test('o corpo da requisição de eventos nunca é logado (lacre digitado, justificativa e laudo)', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor);
    await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await enviar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO, extra: true });
    await enviar(api, cookies.central, vestigioId, { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: JUSTIFICATIVA, outro: 1 });
    assert.ok(!JSON.stringify(api.logsDeErro).includes(LACRE_ERRADO));
    assert.ok(!JSON.stringify(api.logsDeErro).includes(JUSTIFICATIVA));
  });
});
