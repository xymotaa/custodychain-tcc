// Autoria: Lucas Barros Mota (2026)
// Atributos específicos por tipo de vestígio: catálogo, normalização e validação (domínio), cadastro e verificação
// de integridade sobre a pilha real (o ledger só recebe `atributosHash`, nunca os valores).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { catalogo, camposDoTipo, normalizarAtributos, hashDosAtributos } = require('../src/domain/atributos');
const { hashCanonico } = require('../../shared/c14n.cjs');
const { comPilha, cenario, entradaDe, cadastrar, ativoNoLedger } = require('../suporte-teste/cenarioDeVestigios');

const SERIE_SINTETICA = 'SINT-ARMA-0042';
const ARMA = Object.freeze({ tipoArma: 'Pistola', calibre: '.40', numeroSerie: SERIE_SINTETICA, municiada: true, quantidadeMunicoes: 12 });
const mensagemDe = (categoria, entrada) => {
  try {
    normalizarAtributos(categoria, entrada);
  } catch (erro) {
    assert.equal(erro.status, 400);
    assert.equal(erro.codigo, 'REQUISICAO_INVALIDA');
    return erro.message;
  }
  return assert.fail('esperava 400');
};

test('catálogo: chaves únicas, escolhas com opções e todo tipo existe nas migrations (descrição e categoria)', () => {
  const sql = fs.readdirSync(path.join(__dirname, '..', 'migrations')).map((nome) => fs.readFileSync(path.join(__dirname, '..', 'migrations', nome), 'utf8')).join('\n');
  const categorias = new Set();
  for (const tipo of catalogo.tipos) {
    assert.ok(!categorias.has(tipo.categoria), `categoria repetida: ${tipo.categoria}`);
    categorias.add(tipo.categoria);
    assert.ok(sql.includes(`'${tipo.categoria}'`) && sql.includes(`'${tipo.descricao}'`), `${tipo.categoria} / ${tipo.descricao} não existem nas migrations`);
    const chaves = tipo.campos.map((campo) => campo.chave);
    assert.equal(new Set(chaves).size, chaves.length, `chaves repetidas em ${tipo.categoria}`);
    for (const campo of tipo.campos) {
      assert.match(campo.chave, /^[a-z][A-Za-z0-9]*$/);
      assert.ok(['texto', 'numero', 'decimal', 'escolha', 'booleano'].includes(campo.tipo), `${tipo.categoria}.${campo.chave}`);
      if (campo.tipo === 'escolha') assert.ok(campo.opcoes?.length > 1, `${tipo.categoria}.${campo.chave} sem opções`);
    }
  }
  const obrigatorios = (categoria) => camposDoTipo(categoria).filter((campo) => campo.obrigatorio).map((campo) => campo.chave);
  assert.deepEqual(obrigatorios('BALISTICO'), ['tipoArma', 'calibre', 'numeroSerie']);
  assert.ok(obrigatorios('APARELHO_CELULAR').includes('imei1'));
  assert.deepEqual(obrigatorios('OUTRO'), []);
});

test('normalização: aparar textos, omitir vazios, manter tipos e devolver null quando nada sobra', () => {
  assert.deepEqual(normalizarAtributos('BALISTICO', { ...ARMA, calibre: '  .40 ', marca: '   ', modelo: null, estadoConservacao: '' }), ARMA);
  assert.equal(normalizarAtributos('OUTRO', undefined), null);
  assert.equal(normalizarAtributos('OUTRO', {}), null);
  assert.equal(normalizarAtributos('ARMA', { marca: '' }), null, 'tipo legado sem campos aceita vazio');
  assert.deepEqual(normalizarAtributos('VALORES', { moeda: 'Real (BRL)', valorTotalDeclarado: '1250,5' }), { moeda: 'Real (BRL)', valorTotalDeclarado: '1250.50' });
  assert.deepEqual(normalizarAtributos('VALORES', { moeda: 'Real (BRL)', valorTotalDeclarado: '0007' }), { moeda: 'Real (BRL)', valorTotalDeclarado: '7.00' });
  assert.deepEqual(normalizarAtributos('DROGA', { naturezaPresumida: 'Maconha', massaBrutaG: '0,5' }), { naturezaPresumida: 'Maconha', massaBrutaG: '0.500' });
});

test('validação: campo desconhecido, tipo errado, obrigatório ausente, excesso e opção inválida dão 400 em português', () => {
  assert.match(mensagemDe('BALISTICO', { tipoArma: 'Pistola' }), /Calibre: campo obrigatório; Número de série: campo obrigatório/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, cor: 'preta' }), /campo não aceito para este tipo: cor/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, quantidadeMunicoes: '12' }), /Quantidade de munições: informe um número inteiro/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, quantidadeMunicoes: 1.5 }), /Quantidade de munições: informe um número inteiro/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, quantidadeMunicoes: -1 }), /Quantidade de munições: informe um valor entre 0 e 10000/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, municiada: 'sim' }), /Municiada: informe sim ou não/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, tipoArma: 'Bazuca' }), /Tipo de arma: escolha uma das opções/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, calibre: 'x'.repeat(31) }), /Calibre: use até 30 caracteres/);
  assert.match(mensagemDe('BALISTICO', { ...ARMA, calibre: 'a\u0000b' }), /Calibre: contém caracteres inválidos/);
  assert.match(mensagemDe('VALORES', { moeda: 'Real (BRL)', valorTotalDeclarado: '1,234' }), /Valor total declarado: informe um valor com até 2 casas decimais/);
  assert.match(mensagemDe('VALORES', { moeda: 'Real (BRL)', valorTotalDeclarado: '1000000001' }), /Valor total declarado: informe um valor de até 1000000000/);
  assert.match(mensagemDe('VEICULO', { tipoVeiculo: 'Automóvel', placa: 'ABC1D23', ano: 1800 }), /Ano: informe um valor entre 1900 e 2100/);
  assert.match(mensagemDe('OUTRO', { marca: 'Qualquer' }), /campo não aceito para este tipo: marca/);
  assert.match(mensagemDe('BALISTICO', 'texto'), /Atributos do vestígio inválidos/);
  assert.match(mensagemDe('BALISTICO', [ARMA]), /Atributos do vestígio inválidos/);
});

test('privacidade: a mensagem de erro cita o rótulo do campo, nunca o valor informado', () => {
  const segredo = 'SERIE-SECRETA-777';
  const mensagem = mensagemDe('BALISTICO', { ...ARMA, numeroSerie: segredo + 'x'.repeat(60), tipoArma: segredo, quantidadeMunicoes: segredo });
  assert.ok(!mensagem.includes(segredo), mensagem);
  assert.match(mensagem, /Número de série: use até 40 caracteres/);
});

test('atributosHash é determinístico: independe da ordem das chaves, de espaços e de campos vazios', () => {
  const a = normalizarAtributos('BALISTICO', { numeroSerie: ` ${SERIE_SINTETICA} `, calibre: '.40', tipoArma: 'Pistola', municiada: true, quantidadeMunicoes: 12, marca: '' });
  const b = normalizarAtributos('BALISTICO', ARMA);
  assert.equal(hashDosAtributos(a), hashDosAtributos(b));
  assert.equal(hashDosAtributos(a), hashCanonico(ARMA));
  assert.match(hashDosAtributos(a), /^[0-9a-f]{64}$/);
  assert.notEqual(hashDosAtributos({ ...ARMA, numeroSerie: 'SINT-ARMA-0043' }), hashDosAtributos(ARMA));
  assert.equal(hashDosAtributos(null), null);
});

test('cadastro com atributos: o MySQL guarda os valores, o ledger só o atributosHash, e a auditoria não os repete', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    const entrada = entradaDe({ tipo: 'Arma de fogo', atributos: { ...ARMA, calibre: ' .40 ', marca: '' } });
    const resposta = await cadastrar(api, coletor, entrada);
    assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
    assert.deepEqual(resposta.corpo.vestigio.atributos, ARMA, 'a resposta traz os atributos normalizados');
    await api.drenar();

    const linha = api.banco.vestigios.linhas[0];
    assert.deepEqual(linha.atributos, ARMA);
    const envelope = JSON.parse(api.banco.ledger.linhas.find((l) => l.vestigioId).envelopeJson).operation;
    assert.equal(envelope.payload.atributosHash, hashCanonico(ARMA));
    assert.ok(!JSON.stringify(envelope).includes(SERIE_SINTETICA));

    const ativo = await ativoNoLedger(api, linha.assetRef);
    assert.equal(ativo.atributosHash, hashCanonico(ARMA));
    const noLedger = [...api.ledger.ctx.estado.values()].map((valor) => valor.toString()).join('\n');
    for (const proibido of [SERIE_SINTETICA, '.40', 'Pistola']) assert.ok(!noLedger.includes(proibido), `o ledger contém "${proibido}"`);
    assert.ok(!JSON.stringify(api.eventosDeAuditoria).includes(SERIE_SINTETICA), 'a trilha de auditoria não guarda o conteúdo dos atributos');

    const lido = (await api.chamar('GET', `/api/vestigios/${resposta.corpo.vestigio.id}`, { cookie: coletor })).corpo.vestigio;
    assert.deepEqual(lido.atributos, ARMA);
    assert.equal(lido.categoria, 'BALISTICO');
  });
});

test('cadastro sem atributos num tipo sem campos obrigatórios: sem atributosHash e sem atributos (retrocompatível)', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const resposta = await cadastrar(api, coletor, entradaDe({ tipo: 'Outro', atributos: undefined }));
    assert.equal(resposta.status, 202, JSON.stringify(resposta.corpo));
    assert.equal(resposta.corpo.vestigio.atributos, null);
    await api.drenar();
    const envelope = JSON.parse(api.banco.ledger.linhas.find((l) => l.vestigioId).envelopeJson).operation;
    assert.ok(!('atributosHash' in envelope.payload));
    assert.ok(!('atributosHash' in await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef)));
    const integridade = (await api.chamar('GET', `/api/vestigios/${resposta.corpo.vestigio.id}/integridade`, { cookie: administrador })).corpo;
    assert.deepEqual([integridade.integro, integridade.divergencias], [true, []]);
  });
});

test('cadastro com atributos inválidos: 400 claro, nada gravado nem enviado ao ledger', async () => {
  await comPilha({}, async (api) => {
    const { coletor } = await cenario(api);
    for (const [tipo, atributos, esperado] of [
      ['Arma de fogo', { tipoArma: 'Pistola' }, /Calibre: campo obrigatório/],
      ['Aparelho celular', undefined, /Tipo de aparelho: campo obrigatório; Marca: campo obrigatório; IMEI 1: campo obrigatório/],
      ['Arma de fogo', { ...ARMA, quantidadeMunicoes: 'doze' }, /Quantidade de munições: informe um número inteiro/],
      ['Outro', { marca: 'x' }, /campo não aceito para este tipo: marca/],
    ]) {
      const resposta = await cadastrar(api, coletor, entradaDe({ tipo, atributos }));
      assert.equal(resposta.status, 400, JSON.stringify(resposta.corpo));
      assert.equal(resposta.corpo.codigo, 'REQUISICAO_INVALIDA');
      assert.match(resposta.corpo.mensagem, esperado);
    }
    assert.equal(api.banco.vestigios.linhas.length, 0);
    assert.equal(api.banco.ledger.linhas.filter((linha) => linha.vestigioId).length, 0);
    assert.equal((await cadastrar(api, coletor, entradaDe({ tipo: 'Tipo inexistente' }))).status, 400, 'tipo desconhecido segue recusado');
  });
});

test('verificador: alterar, apagar ou inventar atributo no MySQL é Divergente (ATRIBUTOS_DIVERGENTES); restaurar volta a Íntegro', async () => {
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor, entradaDe({ tipo: 'Arma de fogo', atributos: ARMA }))).corpo;
    await api.drenar();
    const verificar = async () => (await api.chamar('GET', `/api/vestigios/${vestigio.id}/integridade`, { cookie: administrador })).corpo;
    const linha = api.banco.vestigios.linhas[0];
    assert.deepEqual([(await verificar()).integro, (await verificar()).divergencias], [true, []]);

    linha.atributos = { ...ARMA, numeroSerie: 'SINT-ARMA-9999' };
    const alterado = await verificar();
    assert.equal(alterado.integro, false);
    assert.deepEqual(alterado.divergencias, ['ATRIBUTOS_DIVERGENTES']);

    linha.atributos = null;
    assert.deepEqual((await verificar()).divergencias, ['ATRIBUTOS_DIVERGENTES']);
    linha.atributos = { ...ARMA, quantidadeMunicoes: 12.5 }; // sem forma canônica: nem o hash é calculado
    assert.deepEqual((await verificar()).divergencias, ['ATRIBUTOS_DIVERGENTES']);

    linha.atributos = ARMA;
    assert.equal((await verificar()).integro, true);

    // Vestígio ancorado sem atributos no ledger: atributos inventados no banco também divergem.
    const { vestigio: simples } = (await cadastrar(api, coletor, entradaDe({ tipo: 'Outro', lacre: 'LAC-SEM-ATRIBUTOS', atributos: undefined }))).corpo;
    await api.drenar();
    api.banco.vestigios.linhas[1].atributos = { marca: 'inventada' };
    const inventado = (await api.chamar('GET', `/api/vestigios/${simples.id}/integridade`, { cookie: administrador })).corpo;
    assert.deepEqual(inventado.divergencias, ['ATRIBUTOS_DIVERGENTES']);
  });
});

test('V1: o pacote leva os atributos e o verificador externo detecta o atributo alterado', async () => {
  const { verificarPacote } = require('../../verificador-externo/src/verificacao');
  const { leitorSobre } = require('../../verificador-externo/src/leitorDoPeer');
  await comPilha({}, async (api) => {
    const { coletor, administrador } = await cenario(api);
    const { vestigio } = (await cadastrar(api, coletor, entradaDe({ tipo: 'Arma de fogo', atributos: ARMA }))).corpo;
    await api.drenar();
    const { corpo: pacote } = await api.chamar('GET', `/api/vestigios/${vestigio.id}/pacote-verificacao`, { cookie: administrador });
    assert.deepEqual(pacote.atributos, ARMA);
    const leitor = leitorSobre(async (funcao, argumento) => api.ledger.avaliar(funcao, argumento));
    assert.deepEqual((await verificarPacote({ pacote, leitor })).divergencias, []);
    const adulterado = await verificarPacote({ pacote: { ...pacote, atributos: { ...ARMA, numeroSerie: 'OUTRA' } }, leitor });
    assert.deepEqual(adulterado.divergencias, ['ATRIBUTOS_DIVERGENTES']);
  });
});
