// Autoria: Lucas Barros Mota (2026)
// Fatia 3 de ponta a ponta sobre a PILHA REAL em processo: API + wallet + gateway + chaincode (stub em memória).
// Só o banco é o fake em memória (o mesmo contrato roda no MySQL real em banco.integration.test.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { sha256Hex } = require('../src/infra/armazemDeAnexos');

const { DESCRICAO, LACRE, comPilha, cenario, entradaDe, cadastrar, ativoNoLedger } = require('../suporte-teste/cenarioDeVestigios');

const enviarAnexo = (api, cookie, conteudo, sha256 = sha256Hex(conteudo), tipo = 'application/octet-stream') =>
  api.chamar('PUT', `/api/anexos/${sha256}`, { bruto: conteudo, tipo, cookie });

test('cadastro: 202 grava só a intenção; o estado muda na TX2, depois da confirmação do ledger', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const resposta = await cadastrar(api, coletor);
    assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
    const { operationId, vestigio } = resposta.corpo;
    assert.match(operationId, /^urn:uuid:/);
    assert.deepEqual([vestigio.estado, vestigio.ancoragem, vestigio.simulado], ['Reconhecido', 'PENDENTE', false]);
    assert.equal(vestigio.rotuloRE, 'RE-2027-0001');
    assert.equal(vestigio.rotuloRC, 'RC-2027-001');

    const antes = await api.chamar('GET', `/api/vestigios/${vestigio.id}`, { cookie: coletor });
    assert.equal(antes.corpo.vestigio.estado, 'Reconhecido', 'nada de estado de domínio antes de o ledger confirmar');
    const linhaAntes = (await api.chamar('GET', `/api/vestigios/${vestigio.id}/linha-do-tempo`, { cookie: coletor })).corpo.eventos;
    assert.deepEqual(linhaAntes.map((e) => [e.seq, e.tipo, e.confirmado]), [[1, 'cadastro', false]]);
    const [linha] = api.banco.ledger.linhas.filter((l) => l.vestigioId === vestigio.id);
    assert.equal(linha.estado, 'PENDENTE');
    assert.equal(JSON.parse(linha.envelopeJson).operation.operation, 'COLETA_REGISTRAR');

    await api.drenar();
    const depois = (await api.chamar('GET', `/api/vestigios/${vestigio.id}`, { cookie: coletor })).corpo.vestigio;
    assert.deepEqual([depois.estado, depois.ancoragem], ['Coletado', 'ANCORADO']);
    assert.equal(depois.responsavelNome, 'Fulano de Tal');
    const operacao = (await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: coletor })).corpo;
    assert.equal(operacao.estado, 'PUBLICADO');

    const ativo = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.equal(ativo.hashVestigio, entradaDe().hashVestigio);
    assert.equal(ativo.estado, 'Coletado');
    assert.equal(ativo.custodianDid, api.repositorio.usuarios.get(depois.responsavelId).did);
    const linhaDepois = (await api.chamar('GET', `/api/vestigios/${vestigio.id}/linha-do-tempo`, { cookie: coletor })).corpo.eventos;
    assert.deepEqual(linhaDepois.map((e) => [e.confirmado, e.para, e.autorNome, e.autorPerfil]), [[true, 'Coletado', 'Fulano de Tal', 'coletor']]);
    assert.match(linhaDepois[0].hash, /^[0-9a-f]{64}$/);
    assert.ok(api.eventosDeAuditoria.some((e) => e.acao === 'VESTIGIO_CADASTRADO'));
    assert.ok(api.eventosDeAuditoria.some((e) => e.acao === 'VESTIGIO_ANCORADO'));
  });
});

test('rótulos: RE sequencial, RC por processo; lacre repetido é 409; corrida pelo RE tenta de novo', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const primeiro = (await cadastrar(api, coletor)).corpo.vestigio;
    const mesmoProcesso = (await cadastrar(api, coletor, entradaDe({ lacre: 'LAC-2' }))).corpo.vestigio;
    const outroProcesso = (await cadastrar(api, coletor, entradaDe({ lacre: 'LAC-3', processoId: '2' }))).corpo.vestigio;
    assert.deepEqual([primeiro, mesmoProcesso, outroProcesso].map((v) => v.rotuloRE), ['RE-2027-0001', 'RE-2027-0002', 'RE-2027-0003']);
    assert.deepEqual([primeiro, mesmoProcesso, outroProcesso].map((v) => v.rotuloRC), ['RC-2027-001', 'RC-2027-001', 'RC-2027-002']);

    const repetido = await cadastrar(api, coletor, entradaDe({ lacre: 'lac-2' }));
    assert.equal(repetido.status, 409);
    assert.equal(repetido.corpo.codigo, 'LACRE_EM_USO');
    assert.equal(api.banco.vestigios.linhas.length, 3, 'a transação desfez o vestígio do lacre repetido');

    api.banco.falhas.rotuloDuplicado = 2;
    const naCorrida = await cadastrar(api, coletor, entradaDe({ lacre: 'LAC-4' }));
    assert.equal(naCorrida.status, 202);
    assert.equal(naCorrida.corpo.vestigio.rotuloRE, 'RE-2027-0004');
    await api.drenar();
    assert.equal(api.banco.vestigios.linhas.every((v) => v.estado === 'Coletado'), true);
  });
});

test('permissões: só Central, Coletor e Ministério Público cadastram; os demais perfis e quem não entrou são recusados', async () => {
  await comPilha({}, async (api) => {
    const cookies = await cenario(api, ['coletor', 'central', 'perito', 'externo']);
    // O EXTERNO (juiz) está no teto do perfil por causa do Ministério Público: é barrado pelo cargo, não pelo perfil.
    const recusa = { perito: 'ACESSO_NEGADO', externo: 'CARGO_SEM_PERMISSAO', administrador: 'ACESSO_NEGADO' };
    for (const perfil of ['perito', 'externo', 'administrador']) {
      const resposta = await cadastrar(api, cookies[perfil]);
      assert.equal(resposta.status, 403, perfil);
      assert.equal(resposta.corpo.codigo, recusa[perfil], perfil);
      // O administrador envia documentos de vínculo e o juiz envia a decisão da destinação ao mesmo armazém; o perito não envia anexos.
      const envio = await enviarAnexo(api, cookies[perfil], Buffer.from('x'));
      assert.ok(perfil === 'perito' ? envio.status === 403 : [200, 201].includes(envio.status), `${perfil}: ${envio.status}`); // 200 = o arquivo já existia
    }
    assert.equal((await cadastrar(api, undefined)).status, 401);
    assert.equal((await cadastrar(api, cookies.coletor)).status, 202);
    assert.equal((await cadastrar(api, cookies.central, entradaDe({ lacre: 'LAC-CENTRAL' }))).status, 202);
    await api.drenar();
    assert.equal(api.banco.vestigios.linhas.length, 2);

    // Leituras: qualquer autenticado; integridade só para quem pode verificar.
    for (const perfil of ['coletor', 'perito', 'externo']) {
      assert.equal((await api.chamar('GET', '/api/vestigios', { cookie: cookies[perfil] })).status, 200, perfil);
      assert.equal((await api.chamar('GET', '/api/processos', { cookie: cookies[perfil] })).corpo.processos.length, 4);
    }
    assert.equal((await api.chamar('GET', '/api/vestigios/1/integridade', { cookie: cookies.coletor })).status, 403);
    assert.equal((await api.chamar('GET', '/api/vestigios/1/integridade', { cookie: cookies.externo })).status, 200);
  });
});

test('o servidor recalcula o hashVestigio: divergência é 422 e nada é gravado nem enviado', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const adulterada = { ...entradaDe(), descricao: `${DESCRICAO} (alterada depois de calcular o hash)` };
    const resposta = await cadastrar(api, coletor, adulterada);
    assert.equal(resposta.status, 422);
    assert.equal(resposta.corpo.codigo, 'HASH_DIVERGENTE');
    assert.equal(api.banco.vestigios.linhas.length, 0);
    assert.equal(api.banco.ledger.linhas.filter((l) => l.vestigioId).length, 0);

    for (const invalida of [{ processoId: '99' }, { processoId: 'x' }, { tipo: 'Inventado' }, { lacre: '   ' }, { localColeta: '   ' }]) {
      assert.equal((await cadastrar(api, coletor, entradaDe(invalida))).status, 400, JSON.stringify(invalida));
    }
    assert.equal((await cadastrar(api, coletor, entradaDe({ localColeta: 'x'.repeat(201) }))).status, 400, 'local acima de 200 caracteres');
  });
});

test('L1: local e instante da coleta são obrigatórios; o instante é ISO UTC e não pode ser futuro', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const valida = entradaDe();
    const semCampo = (nome) => { const { [nome]: _removido, ...resto } = valida; return resto; };
    for (const nome of ['localColeta', 'dataHoraColeta']) {
      assert.equal((await cadastrar(api, coletor, semCampo(nome))).status, 400, `sem ${nome}`);
    }
    const futura = '2027-01-15T09:30:00.000Z'; // o relógio da pilha de teste é 2027-01-15T08:00Z
    const invalidas = ['2026-10-01', '2026-10-01T10:00:00', '2026-10-01T10:00:00-03:00', '2026-13-45T10:00:00.000Z', '2026-02-30T10:00:00.000Z', futura, 12345];
    for (const dataHoraColeta of invalidas) {
      const resposta = await cadastrar(api, coletor, { ...valida, dataHoraColeta });
      assert.equal(resposta.status, 400, `dataHoraColeta=${dataHoraColeta}`);
    }
    assert.equal(api.banco.vestigios.linhas.length, 0, 'nenhuma entrada inválida grava algo');
  });
});

test('L1: local e instante da coleta ficam no MySQL, entram no hash e não vão ao ledger', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const resposta = await cadastrar(api, coletor, entradaDe({ localColeta: '  Galpão 7, Doca B  ', dataHoraColeta: '2026-10-01T10:00:00Z' }));
    assert.equal(resposta.status, 202, resposta.texto);
    await api.drenar();
    const linha = api.banco.vestigios.linhas[0];
    assert.equal(linha.localColeta, 'Galpão 7, Doca B');
    assert.equal(linha.dataHoraColeta.toISOString(), '2026-10-01T10:00:00.000Z');
    assert.equal(resposta.corpo.vestigio.localColeta, 'Galpão 7, Doca B');
    assert.equal(resposta.corpo.vestigio.dataHoraColeta, '2026-10-01T10:00:00.000Z');
    const ledger = JSON.stringify(await ativoNoLedger(api, linha.assetRef));
    assert.ok(!ledger.includes('Galpão') && !ledger.includes('2026-10-01T10:00'), 'RN15: texto de caso e instante da coleta fora do ledger');
  });
});

test('anexo: o servidor recalcula o SHA-256, recusa divergência, não sobrescreve e respeita o limite', async () => {
  await comPilha({ limiteDeAnexoBytes: 2048 }, async (api) => {
    const { coletor } = await cenario(api);
    const conteudo = Buffer.from('conteúdo do anexo de teste');
    const sha256 = sha256Hex(conteudo);

    const divergente = await enviarAnexo(api, coletor, conteudo, 'f'.repeat(64));
    assert.equal(divergente.status, 422);
    assert.equal(divergente.corpo.codigo, 'HASH_DIVERGENTE');
    assert.equal(await api.armazem.existe('f'.repeat(64)), false);
    assert.equal(await api.armazem.existe(sha256), false);

    const criado = await enviarAnexo(api, coletor, conteudo);
    assert.equal(criado.status, 201);
    assert.deepEqual(criado.corpo, { sha256, tamanho: conteudo.length, jaExistia: false });
    const arquivo = path.join(api.diretorioDeAnexos, 'anexos', sha256);
    const antes = await fs.stat(arquivo);
    assert.equal((antes.mode & 0o777).toString(8), '400');
    assert.equal(((await fs.stat(path.dirname(arquivo))).mode & 0o777).toString(8), '700');
    assert.equal((await fs.readdir(path.dirname(arquivo))).length, 1, 'nenhum temporário sobra');

    const repetido = await enviarAnexo(api, coletor, conteudo);
    assert.equal(repetido.status, 200);
    assert.equal(repetido.corpo.jaExistia, true);
    const depois = await fs.stat(arquivo);
    assert.equal(depois.ino, antes.ino, 'o arquivo existente não foi substituído');

    // Arquivo já existente com conteúdo que não confere com o nome: nunca é sobrescrito.
    await fs.chmod(arquivo, 0o600);
    await fs.writeFile(arquivo, 'adulterado');
    const inconsistente = await enviarAnexo(api, coletor, conteudo);
    assert.equal(inconsistente.status, 409);
    assert.equal(inconsistente.corpo.codigo, 'ANEXO_INCONSISTENTE');
    assert.equal(await fs.readFile(arquivo, 'utf8'), 'adulterado');

    const grande = await enviarAnexo(api, coletor, Buffer.alloc(4096, 1));
    assert.equal(grande.status, 413);
    assert.equal(grande.corpo.codigo, 'ANEXO_GRANDE_DEMAIS');
    assert.equal((await enviarAnexo(api, coletor, conteudo, sha256, 'text/plain')).status, 415);
    assert.equal((await enviarAnexo(api, coletor, Buffer.alloc(0), sha256Hex(Buffer.alloc(0)))).status, 400);
    assert.equal((await enviarAnexo(api, coletor, conteudo, 'XYZ')).status, 400);
  });
});

test('cadastro com anexo: o arquivo precisa ter sido enviado, o tamanho confere, o nome é sanitizado e o hash cobre o anexo', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const conteudo = Buffer.from('foto do vestígio');
    const sha256 = sha256Hex(conteudo);
    const anexo = { nome: 'Foto da Cena — nº 1 (ção).jpg', tamanho: conteudo.length, sha256 };

    const semEnvio = await cadastrar(api, coletor, entradaDe({ anexo }));
    assert.equal(semEnvio.status, 422);
    assert.equal(semEnvio.corpo.codigo, 'ANEXO_NAO_ENVIADO');
    await enviarAnexo(api, coletor, conteudo);
    const tamanhoErrado = await cadastrar(api, coletor, entradaDe({ anexo: { ...anexo, tamanho: 3 } }));
    assert.equal(tamanhoErrado.corpo.codigo, 'ANEXO_DIVERGENTE');

    const ok = await cadastrar(api, coletor, entradaDe({ anexo }));
    assert.equal(ok.status, 202, JSON.stringify(ok.corpo));
    assert.deepEqual(ok.corpo.vestigio.anexo, { nome: 'Foto_da_Cena_n_1_cao_.jpg', tamanho: conteudo.length, sha256 });
    assert.equal(api.banco.vestigios.linhas[0].anexos[0].caminhoRelativo, sha256);
    await api.drenar();
    const ativo = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.equal(ativo.anexoSha256, sha256);

    const mudouAnexo = entradaDe({ anexo, lacre: 'LAC-9' });
    mudouAnexo.hashVestigio = entradaDe({ lacre: 'LAC-9' }).hashVestigio; // hash calculado SEM o anexo
    assert.equal((await cadastrar(api, coletor, mudouAnexo)).status, 422);
  });
});

test('RN15: nenhum texto de caso, lacre, nome ou login chega ao ledger (payload, SOP, ASSET, AOP, DIDs, VCs)', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const conteudo = Buffer.from('anexo');
    await enviarAnexo(api, coletor, conteudo);
    const anexo = { nome: 'registro-fotografico-secreto.jpg', tamanho: conteudo.length, sha256: sha256Hex(conteudo) };
    assert.equal((await cadastrar(api, coletor, entradaDe({ anexo }))).status, 202);
    await api.drenar();

    const noLedger = [...api.ledger.ctx.estado.values()].map((valor) => valor.toString()).join('\n');
    assert.match(noLedger, /"estado":"Coletado"/, 'o ativo está no ledger');
    for (const proibido of [DESCRICAO, 'Pistola', LACRE, 'LAC-', 'Aparelho celular', 'Caso Ipê', 'Fulano', 'u-coletor',
      'registro-fotografico', 'RE-2027', 'RC-2027', 'mangueiras', 'Mangueiras']) {
      assert.ok(!noLedger.includes(proibido), `o ledger contém "${proibido}"`);
    }
    const envelope = JSON.parse(api.banco.ledger.linhas.find((l) => l.vestigioId).envelopeJson).operation;
    assert.deepEqual(Object.keys(envelope.payload).sort(), ['anexoSha256', 'assetRef', 'atributosHash', 'credencialId', 'hashVestigio']);
  });
});

test('verificador: Íntegro com ledger e MySQL concordando; o resultado tem o formato que o T-11 consome', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor)).corpo;
    const pendente = (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    assert.equal(pendente.situacao, 'PENDENTE');
    assert.equal(pendente.integro, false);

    await api.drenar();
    const { status, corpo } = await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador });
    assert.equal(status, 200);
    assert.equal(corpo.integro, true, JSON.stringify(corpo));
    assert.equal(corpo.situacao, 'VERIFICADO');
    assert.equal(corpo.simulado, false);
    assert.equal(corpo.hashRegistrado, corpo.hashRecalculado);
    assert.deepEqual(corpo.eventos.map(({ seq, ok }) => [seq, ok]), [[1, true]]);
    assert.equal(corpo.eventos[0].txId, corpo.txId, 'C3: o evento traz o txId do índice do ledger');
    assert.ok(Number.isInteger(corpo.eventos[0].bloco));
    assert.deepEqual(corpo.divergencias, []);
    assert.match(corpo.txId, /^tx\d+$/);
    assert.match(corpo.ancoradoEm, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal((await api.chamar('GET', '/api/vestigios/999/integridade', { cookie: administrador })).status, 404);
  });
});

test('verificador: o MySQL adulterado (mesmo sem trigger) vira Divergente, comparando com o LEDGER', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor)).corpo;
    await api.drenar();
    const verificar = async () => (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    const linha = api.banco.vestigios.linhas[0];
    const original = { ...linha, lacres: [...linha.lacres] };
    const hashDoLedger = (await ativoNoLedger(api, linha.assetRef)).hashVestigio;

    linha.descricao += ' (alterada diretamente no banco)';
    const aposDescricao = await verificar();
    assert.equal(aposDescricao.integro, false);
    assert.deepEqual(aposDescricao.divergencias, ['HASH_DO_VESTIGIO']);
    assert.equal(aposDescricao.hashRegistrado, hashDoLedger, 'o hash registrado é o do ledger, não o da coluna do MySQL');
    assert.notEqual(aposDescricao.hashRecalculado, hashDoLedger);
    // Nem mesmo ajustar a coluna hash_sha256 do MySQL esconde a adulteração.
    linha.hashGravado = aposDescricao.hashRecalculado;
    assert.equal((await verificar()).integro, false);
    linha.descricao = original.descricao;
    linha.hashGravado = original.hashGravado;
    assert.equal((await verificar()).integro, true);

    linha.lacres[0] = { ...linha.lacres[0], numero: 'LAC-TROCADO' };
    assert.deepEqual((await verificar()).divergencias, ['HASH_DO_VESTIGIO']);
    linha.lacres[0] = original.lacres[0];

    // L1: local e instante da coleta também são cobertos pelo hash ancorado.
    linha.localColeta = 'Outro local';
    assert.deepEqual((await verificar()).divergencias, ['HASH_DO_VESTIGIO']);
    linha.localColeta = original.localColeta;
    linha.dataHoraColeta = new Date(original.dataHoraColeta.getTime() + 1000);
    assert.deepEqual((await verificar()).divergencias, ['HASH_DO_VESTIGIO']);
    linha.dataHoraColeta = original.dataHoraColeta;
    assert.equal((await verificar()).integro, true);

    linha.estado = 'Armazenado';
    assert.deepEqual((await verificar()).divergencias, ['ESTADO']);
    linha.estado = 'Coletado';

    linha.custodianteId = api.admin.id; // o custodiante no MySQL passa a ser outra pessoa
    assert.deepEqual((await verificar()).divergencias, ['CUSTODIANTE']);
    linha.custodianteId = original.custodianteId;

    linha.ancoragem = 'PENDENTE';
    assert.deepEqual((await verificar()).divergencias, ['ANCORAGEM_INCONSISTENTE']);
    linha.ancoragem = 'ANCORADO';
    assert.equal((await verificar()).integro, true);
  });
});

test('verificador: envelope gravado no MySQL adulterado (payload ou assinatura) é Divergente', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor)).corpo;
    await api.drenar();
    const verificar = async () => (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    const linha = api.banco.ledger.linhas.find((l) => l.vestigioId === vestigio.id);
    const original = linha.envelopeJson;

    const comPayloadAlterado = JSON.parse(original);
    comPayloadAlterado.operation.payload.hashVestigio = 'e'.repeat(64);
    linha.envelopeJson = JSON.stringify(comPayloadAlterado);
    const aposPayload = await verificar();
    assert.equal(aposPayload.integro, false);
    assert.ok(aposPayload.divergencias.includes('ENVELOPE_ALTERADO'));
    assert.deepEqual(aposPayload.eventos.map(({ seq, ok }) => [seq, ok]), [[1, false]]);

    const comAssinaturaAlterada = JSON.parse(original);
    comAssinaturaAlterada.operation.signature = 'A'.repeat(86);
    linha.envelopeJson = JSON.stringify(comAssinaturaAlterada);
    assert.deepEqual((await verificar()).divergencias, ['ASSINATURA_DIVERGENTE']);

    linha.envelopeJson = 'não é json';
    assert.deepEqual((await verificar()).divergencias, ['ENVELOPE_ILEGIVEL']);
    linha.envelopeJson = original;
    assert.equal((await verificar()).integro, true);
  });
});

test('verificador: compara operações por conjunto de operationId (extra no ledger, ausente, pendente)', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor)).corpo;
    await api.drenar();
    const verificar = async () => (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    const registros = api.banco.ledger.linhas;
    const indice = registros.findIndex((l) => l.vestigioId === vestigio.id);
    const original = registros[indice];
    assert.equal((await verificar()).integro, true);

    // Linha de registro_ledger apagada pelo DBA com o ledger intacto: o ledger tem uma operação que o banco desconhece.
    registros.splice(indice, 1);
    const apagada = await verificar();
    assert.equal(apagada.integro, false);
    assert.ok(apagada.divergencias.includes('OPERACAO_AUSENTE_NO_BANCO'), JSON.stringify(apagada.divergencias));
    registros.splice(indice, 0, original);
    assert.equal((await verificar()).integro, true);

    // Operação publicada no MySQL que o ledger não conhece (operationId trocado).
    registros[indice] = { ...original, operationId: 'urn:uuid:00000000-0000-4000-8000-000000000000' };
    const ausenteNoLedger = await verificar();
    assert.equal(ausenteNoLedger.integro, false);
    assert.ok(ausenteNoLedger.divergencias.includes('OPERACAO_AUSENTE_NO_LEDGER'));
    assert.ok(ausenteNoLedger.divergencias.includes('OPERACAO_AUSENTE_NO_BANCO'));
    registros[indice] = original;

    // Linha PENDENTE que o ledger não tem (ainda): não é divergência.
    registros.push({ ...original, id: '9999', operationId: 'urn:uuid:11111111-1111-4111-8111-111111111111', estado: 'PENDENTE' });
    assert.deepEqual((await verificar()).divergencias, []);
    registros.pop();

    // Ledger já confirmou, mas a TX2 não terminou (linha PROCESSANDO, ancoragem PENDENTE): pendente, não divergente.
    registros[indice] = { ...original, estado: 'PROCESSANDO' };
    api.banco.vestigios.linhas[0].ancoragem = 'PENDENTE';
    const emAndamento = await verificar();
    assert.deepEqual([emAndamento.situacao, emAndamento.divergencias], ['PENDENTE', []]);
    registros[indice] = original;
    api.banco.vestigios.linhas[0].ancoragem = 'ANCORADO';
    assert.equal((await verificar()).integro, true);
  });
});

test('verificador: arquivo do anexo alterado ou removido do disco é Divergente', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const conteudo = Buffer.from('imagem forense');
    await enviarAnexo(api, coletor, conteudo);
    const anexo = { nome: 'imagem.dd', tamanho: conteudo.length, sha256: sha256Hex(conteudo) };
    const { vestigio } = (await cadastrar(api, coletor, entradaDe({ anexo }))).corpo;
    await api.drenar();
    const verificar = async () => (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    assert.equal((await verificar()).integro, true);

    const arquivo = path.join(api.diretorioDeAnexos, 'anexos', anexo.sha256);
    await fs.chmod(arquivo, 0o600);
    await fs.writeFile(arquivo, 'imagem forense alterada');
    assert.deepEqual((await verificar()).divergencias, ['ANEXO_ALTERADO']);
    await fs.rm(arquivo);
    assert.deepEqual((await verificar()).divergencias, ['ANEXO_AUSENTE']);
  });
});

test('verificador: ledger indisponível é erro claro (503), nunca Íntegro; ativo ausente no ledger é Divergente', async () => {
  let ledgerFora = false;
  let ativoSumiu = false;
  await comPilha({
    ledger: (ledger) => {
      const avaliar = ledger.avaliar;
      ledger.avaliar = async (funcao, ...argumentos) => {
        if (ledgerFora) throw new Error('connect ECONNREFUSED peer0');
        if (ativoSumiu && funcao === 'LerAtivo') throw new Error('CC_ATIVO_NAO_ENCONTRADO: Ativo não encontrado.');
        return avaliar(funcao, ...argumentos);
      };
    },
  }, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor)).corpo;
    await api.drenar();
    const verificar = () => api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador });

    ledgerFora = true;
    const indisponivel = await verificar();
    assert.equal(indisponivel.status, 503);
    assert.equal(indisponivel.corpo.codigo, 'LEDGER_INDISPONIVEL');
    assert.ok(!('integro' in indisponivel.corpo));
    assert.doesNotMatch(indisponivel.texto, /ECONNREFUSED|peer0|stack/);
    ledgerFora = false;

    ativoSumiu = true;
    const ausente = (await verificar()).corpo;
    assert.equal(ausente.integro, false);
    assert.ok(ausente.divergencias.includes('ATIVO_AUSENTE_NO_LEDGER'));
    ativoSumiu = false;
    assert.equal((await verificar()).corpo.integro, true);
  });
});

test('falha definitiva do ledger não muda o estado de domínio: Reconhecido, ancoragem FALHA e operação FALHA', async () => {
  await comPilha({
    ledger: (ledger) => {
      const submeter = ledger.submeter;
      ledger.submeter = async (funcao, ...argumentos) => {
        if (funcao === 'RegistrarOperacaoAssinadaV1') throw new Error('CC_CREDENCIAL_INVALIDA: A credencial de permissão está revogada ou expirada.');
        return submeter(funcao, ...argumentos);
      };
    },
  }, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { operationId, vestigio } = (await cadastrar(api, coletor)).corpo;
    await api.drenar();

    const atual = (await api.chamar('GET', `/api/vestigios/${vestigio.id}`, { cookie: coletor })).corpo.vestigio;
    assert.deepEqual([atual.estado, atual.ancoragem, atual.responsavelNome], ['Reconhecido', 'FALHA', 'Fulano de Tal']);
    assert.equal(api.banco.vestigios.linhas[0].custodianteId, null);
    const operacao = (await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: coletor })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'CC_CREDENCIAL_INVALIDA']);
    const integridade = (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    assert.deepEqual([integridade.situacao, integridade.integro], ['FALHA', false]);
    const linha = (await api.chamar('GET', `/api/vestigios/${vestigio.id}/linha-do-tempo`, { cookie: coletor })).corpo.eventos;
    assert.deepEqual(linha, [], 'a operação que falhou não aparece como evento da cadeia');
  });
});

test('falha transitória e falha da projeção (TX2): a outbox repete os mesmos bytes e conclui', async () => {
  let falhasDoLedger = 2;
  let projecaoFalha = true;
  await comPilha({
    ledger: (ledger) => {
      const submeter = ledger.submeter;
      ledger.submeter = async (funcao, ...argumentos) => {
        if (funcao === 'RegistrarOperacaoAssinadaV1' && falhasDoLedger > 0) {
          falhasDoLedger -= 1;
          throw new Error('MVCC_READ_CONFLICT');
        }
        return submeter(funcao, ...argumentos);
      };
    },
    projecaoFalha: (evento) => projecaoFalha && evento === 'VESTIGIO_COLETA_REGISTRAR',
  }, async (api) => {
    const { coletor } = await cenario(api);
    const { operationId, vestigio } = (await cadastrar(api, coletor)).corpo;
    const bytesEnviados = () => api.banco.ledger.linhas.find((l) => l.operationId === operationId).envelopeJson;
    const original = bytesEnviados();

    for (let i = 0; i < 8; i += 1) {
      api.avancar(30_000);
      await api.drenar();
    }
    assert.equal(falhasDoLedger, 0);
    // O Fabric confirmou (Reconhecido ainda no MySQL, mas o ledger já tem o ativo): a projeção falhou e volta a PENDENTE.
    assert.equal((await api.chamar('GET', `/api/vestigios/${vestigio.id}`, { cookie: coletor })).corpo.vestigio.estado, 'Reconhecido');
    assert.equal(api.banco.ledger.linhas.find((l) => l.operationId === operationId).estado, 'PENDENTE');
    assert.equal((await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef)).estado, 'Coletado');

    projecaoFalha = false;
    api.avancar(60_000);
    await api.drenar();
    assert.equal((await api.chamar('GET', `/api/vestigios/${vestigio.id}`, { cookie: coletor })).corpo.vestigio.estado, 'Coletado');
    assert.equal(bytesEnviados(), original, 'os bytes assinados nunca mudam entre as tentativas');
    assert.equal([...api.ledger.ctx.estado.keys()].filter((c) => c.startsWith('AOP:')).length, 1, 'o reenvio idempotente não duplicou o índice');
  });
});

test('replay no ledger: o mesmo envelope é idempotente; o mesmo operationId com payload alterado é conflito', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    await cadastrar(api, coletor);
    await api.drenar();
    const operacao = api.banco.ledger.linhas.find((l) => l.vestigioId);
    const antes = new Map(api.ledger.ctx.estado);

    await api.gateway.publicar(operacao);
    assert.deepEqual([...api.ledger.ctx.estado.entries()], [...antes.entries()]);

    const alterado = JSON.parse(operacao.envelopeJson);
    alterado.operation.payload.hashVestigio = 'd'.repeat(64);
    // Alterar o payload invalida a assinatura: o gateway recusa antes de gastar uma transação.
    await assert.rejects(api.gateway.publicar({ ...operacao, envelopeJson: JSON.stringify(alterado) }), { status: 400 });
    assert.deepEqual([...api.ledger.ctx.estado.entries()], [...antes.entries()]);
  });
});

test('a assinatura que expira antes do ledger confirmar vira FALHA/EXPIRADA e o vestígio fica Reconhecido', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const { operationId, vestigio } = (await cadastrar(api, coletor)).corpo;
    api.avancar(11 * 60 * 1000);
    await api.drenar();
    const operacao = (await api.chamar('GET', `/api/operacoes/${operationId}`, { cookie: coletor })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'EXPIRADA']);
    const atual = api.banco.vestigios.linhas.find((v) => v.id === vestigio.id);
    assert.deepEqual([atual.estado, atual.ancoragem], ['Reconhecido', 'FALHA']);
  });
});

test('V1: o pacote de verificação (auditado, só para quem verifica) é conferido pelo verificador externo contra o ledger', async () => {
  const { verificarPacote } = require('../../verificador-externo/src/verificacao');
  const { leitorSobre } = require('../../verificador-externo/src/leitorDoPeer');
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor)).corpo;
    await api.drenar();
    const rota = `/api/vestigios/${vestigio.id}/pacote-verificacao`;

    assert.equal((await api.chamar('GET', rota, { cookie: coletor })).status, 403, 'o Coletor não obtém o pacote');
    assert.equal((await api.chamar('GET', '/api/vestigios/999/pacote-verificacao', { cookie: administrador })).status, 404);
    const auditoriasAntes = api.eventosDeAuditoria.filter((e) => e.acao === 'PACOTE_VERIFICACAO_EMITIDO').length;

    const resposta = await api.chamar('GET', rota, { cookie: administrador });
    assert.equal(resposta.status, 200);
    const pacote = resposta.corpo;
    assert.deepEqual(Object.keys(pacote).sort(), ['assetRef', 'atributos', 'dadosAncoraveis', 'formato']);
    assert.equal(pacote.formato, 'custodychain-pacote-v1');
    assert.equal(pacote.assetRef, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual(Object.keys(pacote.dadosAncoraveis).sort(), ['anexoSha256', 'dataHoraColeta', 'descricao', 'lacre', 'localColeta', 'processoId', 'tipo']);
    const auditorias = api.eventosDeAuditoria.filter((e) => e.acao === 'PACOTE_VERIFICACAO_EMITIDO');
    assert.equal(auditorias.length, auditoriasAntes + 1, 'a emissão do pacote é auditada');

    // O verificador externo só lê o ledger (as quatro leituras do contrato) e chega ao mesmo veredito do verificador da API.
    const leitor = leitorSobre(async (funcao, argumento) => api.ledger.avaliar(funcao, argumento));
    const externo = await verificarPacote({ pacote, leitor });
    assert.deepEqual([externo.integro, externo.divergencias], [true, []]);
    const adulterado = await verificarPacote({ pacote: { ...pacote, dadosAncoraveis: { ...pacote.dadosAncoraveis, descricao: 'outra' } }, leitor });
    assert.deepEqual(adulterado.divergencias, ['HASH_DO_VESTIGIO']);
  });
});
