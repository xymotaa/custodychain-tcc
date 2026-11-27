// Autoria: Lucas Barros Mota (2026)
// Laudo por UPLOAD DE ARQUIVO (PDF) sobre a PILHA REAL em processo. O hashLaudo é o SHA-256 dos bytes do PDF; o arquivo fica no
// armazém do servidor e só o hash vai ao ledger. Laudos antigos (texto) continuam legíveis e verificáveis. Todo download concedido
// entra na trilha (LAUDO_BAIXADO); fora do vínculo é 404 e a tentativa também.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { ativoNoLedger, LACRE } = require('../suporte-teste/cenarioDeVestigios');
const {
  LAUDO_PDF, LAUDO_PDF_V2, sha256DoPdf, descricaoDoLaudo, enviarArquivoDoLaudo, emitirLaudo, enviar, ler, integridade, linhaDoTempo, executar,
  cadastrarColetado, JUSTIFICATIVA_DA_PERICIA,
} = require('../suporte-teste/elencoDeCustodia');
const { comElencoDeAcesso, PROCESSO_IPE } = require('../suporte-teste/elencoDeAcesso');
const { hashDoLaudo } = require('../src/domain/laudo');

const SHA_DO_LAUDO = sha256DoPdf(LAUDO_PDF);
const SHA_DO_LAUDO_V2 = sha256DoPdf(LAUDO_PDF_V2);
const acoesDaTrilha = (api, acao) => api.banco.auditoria.eventos.filter((evento) => evento.acao === acao);
const baixar = (api, cookie, vestigioId, versao = 1) => api.chamar('GET', `/api/vestigios/${vestigioId}/laudos/${versao}/arquivo`, { cookie });
const caminhoNoArmazem = (api, sha256) => path.join(api.diretorioDeAnexos, 'anexos', sha256);

/** Coletado -> Recebido (Central) -> Recebido (Perito) -> EmPericia: pronto para emitir o laudo. */
async function emPericia({ api, elenco }) {
  const { cookies, id } = elenco;
  const vestigioId = await cadastrarColetado(api, cookies.agente, { processoId: PROCESSO_IPE });
  await executar(api, cookies.agente, vestigioId, { tipo: 'transferir', destinoId: id('central') });
  await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
  await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
  await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
  await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });
  return vestigioId;
}

const comLaudoEmitido = (corpo) => comElencoDeAcesso({}, async ({ api, elenco }) => {
  const vestigioId = await emPericia({ api, elenco });
  await emitirLaudo(api, elenco.cookies.perito, vestigioId);
  return corpo({ api, elenco, vestigioId });
});

test('emissão em PDF: o hash do laudo é o do arquivo, o conteúdo fica nulo, o anexo LAUDO é vinculado e o verificador fecha Íntegro', async () => {
  await comLaudoEmitido(async ({ api, elenco, vestigioId }) => {
    const [laudo] = api.banco.custodia.laudos;
    assert.deepEqual([laudo.versao, laudo.conteudo, laudo.hashLaudo, Boolean(laudo.assinadoEm)], [1, null, SHA_DO_LAUDO, true]);
    const anexo = api.banco.vestigios.linhas[0].anexos.find((a) => a.id === laudo.anexoPdfId);
    assert.deepEqual([anexo.tipo, anexo.hashSha256, anexo.tamanhoBytes, anexo.nomeArquivo], ['LAUDO', SHA_DO_LAUDO, LAUDO_PDF.length, 'laudo.pdf']);
    const ledger = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual([ledger.estado, ledger.laudoVersao, ledger.hashLaudo], ['Periciado', 1, SHA_DO_LAUDO]);
    assert.equal((await integridade(api, elenco.cookies.administrador, vestigioId)).integro, true);
    assert.deepEqual((await linhaDoTempo(api, elenco.cookies.administrador, vestigioId)).find((e) => e.tipo === 'emitirLaudo').detalhes, { laudoVersao: 1 });
  });
});

test('REGRESSÃO: o PDF do laudo não vira o "anexo do cadastro" nem muda o hashVestigio de um vestígio sem anexo', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const vestigioId = await emPericia({ api, elenco });
    const antes = await ler(api, elenco.cookies.perito, vestigioId);
    assert.equal(antes.anexo, null);
    await emitirLaudo(api, elenco.cookies.perito, vestigioId);
    const depois = await ler(api, elenco.cookies.perito, vestigioId);
    assert.equal(depois.anexo, null, 'o anexo do laudo não pode aparecer como anexo do cadastro');
    const resultado = await integridade(api, elenco.cookies.administrador, vestigioId);
    assert.deepEqual([resultado.integro, resultado.divergencias], [true, []]);
  });
});

test('recusas: não-PDF com extensão .pdf, arquivo não enviado, tamanho divergente, conclusão em texto e PDF repetido; nada é gravado', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await emPericia({ api, elenco });
    const resumo = (resposta) => [resposta.status, resposta.corpo.codigo];
    const pedir = (laudo) => enviar(api, cookies.perito, vestigioId, { tipo: 'emitirLaudo', laudo });

    const texto = Buffer.from('Isto é texto, não PDF.');
    assert.ok([200, 201].includes((await enviarArquivoDoLaudo(api, cookies.perito, texto)).status));
    assert.deepEqual(resumo(await pedir(descricaoDoLaudo(texto, 'laudo.pdf'))), [422, 'LAUDO_NAO_E_PDF']);
    const comPrefixoNoMeio = Buffer.from(' %PDF-1.4\nfora da posição 0');
    await enviarArquivoDoLaudo(api, cookies.perito, comPrefixoNoMeio);
    assert.deepEqual(resumo(await pedir(descricaoDoLaudo(comPrefixoNoMeio))), [422, 'LAUDO_NAO_E_PDF'], 'os magic bytes têm de estar na posição 0');

    assert.deepEqual(resumo(await pedir(descricaoDoLaudo(LAUDO_PDF))), [422, 'ANEXO_NAO_ENVIADO']);
    await enviarArquivoDoLaudo(api, cookies.perito, LAUDO_PDF);
    assert.deepEqual(resumo(await pedir({ ...descricaoDoLaudo(LAUDO_PDF), tamanho: LAUDO_PDF.length + 1 })), [422, 'ANEXO_DIVERGENTE']);
    assert.equal((await pedir({ nome: 'x.pdf', sha256: 'z' })).status, 400);

    const emTexto = await enviar(api, cookies.perito, vestigioId, { tipo: 'emitirLaudo', conclusao: 'Texto livre.' });
    assert.equal(emTexto.status, 400);
    assert.match(emTexto.corpo.mensagem ?? emTexto.texto, /Parâmetro não aceito/);
    assert.deepEqual(api.banco.custodia.laudos, [], 'nenhuma recusa deixa laudo gravado');

    await emitirLaudo(api, cookies.perito, vestigioId);
    assert.deepEqual(resumo(await pedir(descricaoDoLaudo(LAUDO_PDF, 'outro-nome.pdf'))), [409, 'LAUDO_REPETIDO']);
    assert.equal(api.banco.custodia.laudos.length, 1);
  });
});

test('nova versão em PDF depois de laudo antigo em texto: o texto segue legível, verificável e sem download; a versão 2 encadeia', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await emPericia({ api, elenco });
    // Um PDF sem espaço nas pontas e ASCII tem o mesmo SHA-256 como arquivo e como texto aparado: serve para reproduzir um laudo
    // antigo (só texto) cujo hash o ledger já guarda, sem novo emissor de texto.
    const textoAntigo = '%PDF-1.4\nLaudo antigo emitido como texto\n%%EOF';
    await emitirLaudo(api, cookies.perito, vestigioId, Buffer.from(textoAntigo));
    const [v1] = api.banco.custodia.laudos;
    Object.assign(v1, { conteudo: textoAntigo, anexoPdfId: null });
    assert.equal(v1.hashLaudo, hashDoLaudo(textoAntigo));
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true, 'laudo antigo em texto continua verificável');

    const antigos = (await api.chamar('GET', `/api/vestigios/${vestigioId}/laudos`, { cookie: cookies.juiz }));
    assert.equal(antigos.status, 404, 'o Juiz ainda não tem vínculo');
    const lista = (await api.chamar('GET', `/api/vestigios/${vestigioId}/laudos`, { cookie: cookies.central })).corpo.laudos;
    assert.deepEqual(lista.map((l) => [l.versao, l.conteudo, l.arquivo]), [[1, textoAntigo, null]]);
    assert.deepEqual([(await baixar(api, cookies.central, vestigioId, 1)).status, (await baixar(api, cookies.central, vestigioId, 1)).corpo.codigo], [404, 'ARQUIVO_DO_LAUDO_INEXISTENTE']);

    await emitirLaudo(api, cookies.perito, vestigioId, LAUDO_PDF_V2);
    const ledger = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual([ledger.laudoVersao, ledger.hashLaudo], [2, SHA_DO_LAUDO_V2]);
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);
    const completa = (await api.chamar('GET', `/api/vestigios/${vestigioId}/laudos`, { cookie: cookies.central })).corpo.laudos;
    assert.deepEqual(completa.map((l) => [l.versao, l.vigente, l.arquivo?.nome ?? null]), [[1, false, null], [2, true, 'laudo.pdf']]);
  });
});

test('verificador: arquivo do laudo ausente ou alterado no disco e hash_laudo adulterado são Divergentes; restaurado volta a Íntegro', async () => {
  await comLaudoEmitido(async ({ api, elenco, vestigioId }) => {
    const admin = elenco.cookies.administrador;
    const caminho = caminhoNoArmazem(api, SHA_DO_LAUDO);

    await fs.chmod(caminho, 0o600);
    await fs.writeFile(caminho, 'conteúdo trocado');
    assert.deepEqual((await integridade(api, admin, vestigioId)).divergencias, ['ANEXO_ALTERADO']);
    await fs.writeFile(caminho, LAUDO_PDF);
    assert.equal((await integridade(api, admin, vestigioId)).integro, true);

    await fs.unlink(caminho);
    assert.deepEqual((await integridade(api, admin, vestigioId)).divergencias, ['ANEXO_AUSENTE']);
    await fs.writeFile(caminho, LAUDO_PDF);

    const [laudo] = api.banco.custodia.laudos;
    laudo.hashLaudo = 'f'.repeat(64);
    assert.deepEqual((await integridade(api, admin, vestigioId)).divergencias, ['LAUDO_DIVERGENTE']);
    laudo.hashLaudo = SHA_DO_LAUDO;
    assert.equal((await integridade(api, admin, vestigioId)).integro, true);
  });
});

test('download: Perito e Central recebem o PDF com cabeçalhos seguros e LAUDO_BAIXADO na trilha; o Coletor é barrado (DP-7)', async () => {
  await comLaudoEmitido(async ({ api, elenco, vestigioId }) => {
    const { cookies } = elenco;
    const laudoId = api.banco.custodia.laudos[0].id;
    for (const papel of ['perito', 'central', 'administrador']) {
      const resposta = await baixar(api, cookies[papel], vestigioId);
      assert.equal(resposta.status, 200, papel);
      assert.equal(sha256DoPdf(resposta.bytes), SHA_DO_LAUDO, `${papel}: os bytes são os do arquivo enviado`);
      assert.equal(resposta.cabecalhos.get('content-type'), 'application/pdf');
      assert.equal(resposta.cabecalhos.get('content-disposition'), 'attachment; filename="laudo.pdf"');
      assert.equal(resposta.cabecalhos.get('content-length'), String(LAUDO_PDF.length));
      assert.equal(resposta.cabecalhos.get('content-security-policy'), 'sandbox');
      assert.equal(resposta.cabecalhos.get('x-content-type-options'), 'nosniff');
      assert.match(resposta.cabecalhos.get('cache-control'), /no-store/);
    }
    const baixados = acoesDaTrilha(api, 'LAUDO_BAIXADO');
    assert.equal(baixados.length, 3, 'todo download concedido, de qualquer perfil');
    assert.ok(baixados.every((e) => e.entidade === 'laudo' && e.registroId === laudoId));
    assert.equal((await baixar(api, cookies.agente, vestigioId)).status, 403);
    assert.equal(acoesDaTrilha(api, 'LAUDO_BAIXADO').length, 3);
  });
});

test('download: sujeito a vínculo sem vínculo é 404 + CONSULTA_EXTERNA_NEGADA; com vínculo é 200 + LAUDO_BAIXADO', async () => {
  await comLaudoEmitido(async ({ api, elenco, vestigioId }) => {
    const { cookies } = elenco;
    const semVinculo = await baixar(api, cookies.juiz, vestigioId);
    assert.deepEqual([semVinculo.status, semVinculo.corpo.codigo], [404, 'VESTIGIO_NAO_ENCONTRADO']);
    assert.equal(acoesDaTrilha(api, 'CONSULTA_EXTERNA_NEGADA').length, 1);
    assert.equal(acoesDaTrilha(api, 'LAUDO_BAIXADO').length, 0);

    await elenco.vincular('juiz', [PROCESSO_IPE]);
    const comVinculo = await baixar(api, cookies.juiz, vestigioId);
    assert.equal(comVinculo.status, 200);
    const baixados = acoesDaTrilha(api, 'LAUDO_BAIXADO');
    assert.deepEqual(baixados.map((e) => e.intervenienteId), [elenco.id('juiz')]);
    assert.equal(acoesDaTrilha(api, 'CONSULTA_EXTERNA').length, 0, 'o download concedido grava só LAUDO_BAIXADO');
    assert.equal((await baixar(api, cookies.defesa, vestigioId)).status, 404, 'a Defesa não tem vínculo');
  });
});

test('download: versão inexistente ou mal formada é 404; arquivo alterado no disco não é servido (409) nem entra como baixado', async () => {
  await comLaudoEmitido(async ({ api, elenco, vestigioId }) => {
    const { cookies } = elenco;
    for (const versao of [2, 0, 99999, 'abc', '1.5', '-1']) {
      const resposta = await baixar(api, cookies.perito, vestigioId, versao);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [404, 'ARQUIVO_DO_LAUDO_INEXISTENTE'], String(versao));
    }
    assert.equal((await api.chamar('GET', '/api/vestigios/9999/laudos/1/arquivo', { cookie: cookies.perito })).status, 404);

    const caminho = caminhoNoArmazem(api, SHA_DO_LAUDO);
    await fs.chmod(caminho, 0o600);
    await fs.writeFile(caminho, 'conteúdo trocado');
    const alterado = await baixar(api, cookies.perito, vestigioId);
    assert.deepEqual([alterado.status, alterado.corpo.codigo], [409, 'ARQUIVO_DO_LAUDO_ALTERADO']);
    assert.equal(acoesDaTrilha(api, 'LAUDO_BAIXADO').length, 0);
  });
});

test('download: sujeito a vínculo que pede versão sem arquivo ou arquivo alterado deixa CONSULTA_EXTERNA na trilha; nome sem .pdf ganha a extensão', async () => {
  await comLaudoEmitido(async ({ api, elenco, vestigioId }) => {
    const { cookies } = elenco;
    await elenco.vincular('juiz', [PROCESSO_IPE]);
    assert.equal((await baixar(api, cookies.juiz, vestigioId, 2)).status, 404);
    assert.equal(acoesDaTrilha(api, 'CONSULTA_EXTERNA').length, 1, 'a leitura que não virou download também é rastreada');
    const caminho = caminhoNoArmazem(api, SHA_DO_LAUDO);
    await fs.chmod(caminho, 0o600);
    await fs.writeFile(caminho, 'conteúdo trocado');
    assert.equal((await baixar(api, cookies.juiz, vestigioId)).status, 409);
    assert.equal(acoesDaTrilha(api, 'CONSULTA_EXTERNA').length, 2);
    assert.equal(acoesDaTrilha(api, 'LAUDO_BAIXADO').length, 0);
  });
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const vestigioId = await emPericia({ api, elenco });
    const pdf = Buffer.from('%PDF-1.4\n% sem extensao\n');
    await enviarArquivoDoLaudo(api, elenco.cookies.perito, pdf);
    await executar(api, elenco.cookies.perito, vestigioId, { tipo: 'emitirLaudo', laudo: descricaoDoLaudo(pdf, 'laudo final') });
    assert.equal((await baixar(api, elenco.cookies.perito, vestigioId)).cabecalhos.get('content-disposition'), 'attachment; filename="laudo_final.pdf"');
  });
});

test('PUT /api/anexos: o Perito envia o PDF do laudo (201); a Defesa continua sem enviar (403)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    assert.equal((await enviarArquivoDoLaudo(api, elenco.cookies.perito, LAUDO_PDF)).status, 201);
    assert.equal((await enviarArquivoDoLaudo(api, elenco.cookies.defesa, LAUDO_PDF_V2)).status, 403);
  });
});
