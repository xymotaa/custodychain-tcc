// Autoria: Lucas Barros Mota (2026)
// R-08: o procedimento pelo NÚMERO no cadastro do vestígio (POST /api/processos, cria ou reaproveita). Pilha real em processo (API +
// wallet + gateway + chaincode sobre stub em memória); só o banco é o fake em memória. Cobre: 201/200 e a idempotência por grafia,
// o aviso do CNJ sem bloqueio, os 400/403/409, o vínculo de criação do sujeito a vínculo (termo no armazém e trilha na mesma transação),
// o 403 sem vínculo que não revela nada, a corrida (ER_DUP_ENTRY) e o ciclo criar -> cadastrar o vestígio com o id.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { PROCESSO_IPE, comElencoDeAcesso, eventosDeAuditoria, get, cadastrarEm } = require('../suporte-teste/elencoDeAcesso');
const { cadastrar, entradaDe } = require('../suporte-teste/cenarioDeVestigios');
const { criarBancoEmMemoria } = require('../suporte-teste/bancoEmMemoria');
const { criarCasosDeProcessos } = require('../src/application/processos');

const CNJ_VALIDO = '9000001-51.2026.8.14.0001';
const CNJ_VALIDO_SO_DIGITOS = '90000015120268140001';
const CNJ_COM_DIGITO_ERRADO = '9000001-52.2026.8.14.0001';

const garantir = (api, cookie, corpo) => api.chamar('POST', '/api/processos', { corpo, cookie });
const processosDoBanco = (api) => api.banco.vestigios.processos;
const vinculosDoBanco = (api) => api.banco.unidade.vinculos.linhas;
const unico = () => crypto.randomBytes(3).toString('hex').toUpperCase();

test('Agente coletor cria pelo número (201) e o mesmo número, em outra grafia, reaproveita o procedimento (200); a criação entra na trilha', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const criado = await garantir(api, elenco.cookies.agente, { numero: ` ${CNJ_VALIDO_SO_DIGITOS} `, tipo: 'PROCESSO', nomeOperacao: '  Caso Cedro ' });
    assert.equal(criado.status, 201, criado.texto);
    const { processo } = criado.corpo;
    assert.deepEqual(criado.corpo, { processo: { id: processo.id, numero: CNJ_VALIDO, tipo: 'PROCESSO', nomeOperacao: 'Caso Cedro' }, criado: true, avisos: [] });
    assert.deepEqual(eventosDeAuditoria(api, 'PROCEDIMENTO_CRIADO').map(({ entidade, registroId, intervenienteId }) => ({ entidade, registroId, intervenienteId })),
      [{ entidade: 'processo', registroId: processo.id, intervenienteId: elenco.id('agente') }]);
    assert.deepEqual(vinculosDoBanco(api), [], 'quem não é sujeito a vínculo não ganha vínculo de criação');

    const reaproveitado = await garantir(api, elenco.cookies.central, { numero: CNJ_VALIDO, tipo: 'PROCESSO' });
    assert.equal(reaproveitado.status, 200, reaproveitado.texto);
    assert.deepEqual(reaproveitado.corpo, { processo: criado.corpo.processo, criado: false, avisos: [] });
    assert.equal(processosDoBanco(api).filter((p) => p.numero === CNJ_VALIDO).length, 1);
    assert.equal(eventosDeAuditoria(api, 'PROCEDIMENTO_CRIADO').length, 1);
  });
});

test('número livre em todos os tipos; nome vazio vira null; dígito verificador CNJ errado é só aviso (cria com o aviso)', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    for (const [numero, tipo] of [[`ipl ${unico()}/2026`, 'INQUERITO'], [`PIC ${unico()}/2026`, 'PIC'], [`NF 2026.${unico()}1`, 'NOTICIA_DE_FATO']]) {
      const resposta = await garantir(api, elenco.cookies.agente, { numero, tipo, nomeOperacao: '   ' });
      assert.equal(resposta.status, 201, `${tipo}: ${resposta.texto}`);
      assert.deepEqual([resposta.corpo.processo.numero, resposta.corpo.processo.tipo, resposta.corpo.processo.nomeOperacao], [numero.toUpperCase(), tipo, null]);
    }
    const comAviso = await garantir(api, elenco.cookies.agente, { numero: CNJ_COM_DIGITO_ERRADO, tipo: 'PROCESSO' });
    assert.equal(comAviso.status, 201, comAviso.texto);
    assert.deepEqual(comAviso.corpo.avisos, ['CNJ_DIGITO_VERIFICADOR']);
    const deNovo = await garantir(api, elenco.cookies.central, { numero: CNJ_COM_DIGITO_ERRADO, tipo: 'PROCESSO' });
    assert.deepEqual([deNovo.status, deNovo.corpo.criado, deNovo.corpo.avisos], [200, false, ['CNJ_DIGITO_VERIFICADOR']]);
  });
});

test('400: tipo fora dos quatro, número vazio ou fora do formato (só para criar), nome da operação longo ou que não é texto; nada é criado', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const antes = processosDoBanco(api).length;
    for (const corpo of [
      { numero: 'IPL 1/2026', tipo: 'BO' }, { numero: 'IPL 1/2026' }, { numero: '   ', tipo: 'INQUERITO' }, { tipo: 'INQUERITO' },
      { numero: 'BO-ABC', tipo: 'INQUERITO' }, { numero: '12', tipo: 'INQUERITO' }, { numero: '123#45', tipo: 'INQUERITO' },
      { numero: `${'A'.repeat(40)}1`, tipo: 'INQUERITO' }, { numero: 'INQUÉRITO 12', tipo: 'INQUERITO' },
      { numero: 'IPL 2/2026', tipo: 'INQUERITO', nomeOperacao: 'x'.repeat(121) }, { numero: 'IPL 2/2026', tipo: 'INQUERITO', nomeOperacao: 7 },
    ]) {
      const resposta = await garantir(api, elenco.cookies.agente, corpo);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], JSON.stringify(corpo));
    }
    assert.equal(processosDoBanco(api).length, antes);
  });
});

test('número já registrado: busca antes da validação (legado fora do padrão é reaproveitado); outro tipo e procedimento inativo são 409', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const legado = await garantir(api, elenco.cookies.agente, { numero: 'sintetico-0001', tipo: 'PROCESSO' });
    assert.deepEqual([legado.status, legado.corpo.processo.id, legado.corpo.processo.numero], [200, PROCESSO_IPE, 'SINTETICO-0001']);

    processosDoBanco(api).push({ id: '90', numero: 'ab', tipo: 'PIC', nomeOperacao: null, situacao: 'ATIVO' });
    const foraDoPadrao = await garantir(api, elenco.cookies.agente, { numero: 'AB', tipo: 'PIC' });
    assert.deepEqual([foraDoPadrao.status, foraDoPadrao.corpo.processo.id], [200, '90']);

    const outroTipo = await garantir(api, elenco.cookies.central, { numero: 'SINTETICO-0001', tipo: 'INQUERITO' });
    assert.deepEqual([outroTipo.status, outroTipo.corpo.codigo], [409, 'PROCEDIMENTO_TIPO_DIVERGENTE']);
    assert.match(outroTipo.corpo.mensagem, /SINTETICO-0001 já está registrado como processo/);

    processosDoBanco(api).find((p) => p.id === '3').situacao = 'ENCERRADO';
    const inativo = await garantir(api, elenco.cookies.agente, { numero: 'SINTETICO-0003', tipo: 'PROCESSO' });
    assert.deepEqual([inativo.status, inativo.corpo.codigo], [409, 'PROCEDIMENTO_INATIVO']);
  });
});

test('403 por perfil e cargo: Juiz e Defesa (CARGO_SEM_PERMISSAO), Admin e Perito (ACESSO_NEGADO); sem sessão é 401', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const corpo = { numero: `IPL ${unico()}/2026`, tipo: 'INQUERITO' };
    for (const [papel, codigo] of [['juiz', 'CARGO_SEM_PERMISSAO'], ['defesa', 'CARGO_SEM_PERMISSAO'], ['administrador', 'ACESSO_NEGADO'], ['perito', 'ACESSO_NEGADO']]) {
      const resposta = await garantir(api, elenco.cookies[papel], corpo);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [403, codigo], papel);
    }
    assert.equal((await garantir(api, undefined, corpo)).status, 401);
    assert.equal(processosDoBanco(api).some((p) => p.numero === corpo.numero), false);
  });
});

test('Delegado e MP criam com vínculo de criação: termo no armazém (sha conferido), trilha na mesma transação e criadoPeloTitular na T-10', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    for (const papel of ['delegado', 'mp']) {
      const numero = `IPL ${unico()}/2026`;
      const resposta = await garantir(api, elenco.cookies[papel], { numero, tipo: 'INQUERITO' });
      assert.equal(resposta.status, 201, `${papel}: ${resposta.texto}`);
      const processoId = resposta.corpo.processo.id;
      const titular = elenco.id(papel);

      const vinculo = vinculosDoBanco(api).find((v) => v.processoId === processoId);
      assert.deepEqual([vinculo.intervenienteId, vinculo.concedidoPorId, vinculo.validaAte, vinculo.documento.tipo, vinculo.documento.numero, vinculo.documento.nome],
        [titular, titular, null, 'OUTRO', null, `termo-registro-procedimento-${processoId}.json`]);
      const bytes = await api.armazem.ler(vinculo.documento.sha256);
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), vinculo.documento.sha256);
      assert.equal(bytes.length, vinculo.documento.tamanho);
      const termo = JSON.parse(bytes.toString('utf8'));
      assert.deepEqual({ ...termo, registradoEm: undefined }, {
        documento: 'TERMO_DE_REGISTRO_DE_PROCEDIMENTO', versao: 1, processoId, numero: numero.toUpperCase(), tipo: 'INQUERITO', intervenienteId: titular, registradoEm: undefined,
      });

      const daCriacao = api.eventosDeAuditoria.filter((e) => e.intervenienteId === titular && ['PROCEDIMENTO_CRIADO', 'VINCULO_CONCEDIDO'].includes(e.acao));
      assert.deepEqual(daCriacao.map(({ acao, entidade, registroId }) => ({ acao, entidade, registroId })), [
        { acao: 'PROCEDIMENTO_CRIADO', entidade: 'processo', registroId: processoId },
        { acao: 'VINCULO_CONCEDIDO', entidade: 'vinculo_processo', registroId: vinculo.id },
      ]);

      const visiveis = (await get(api, elenco.cookies[papel], '/api/processos')).corpo.processos.map((p) => p.id);
      assert.deepEqual(visiveis, [processoId], `${papel} enxerga o que criou`);
      const listados = (await get(api, elenco.cookies.administrador, `/api/usuarios/${titular}/vinculos`)).corpo.vinculos;
      assert.deepEqual(listados.map((v) => [v.processoId, v.criadoPeloTitular, v.documento.tipo]), [[processoId, true, 'OUTRO']]);
    }
  });
});

test('atomicidade: se a trilha falha (criação ou vínculo), nada fica gravado e a resposta é 500', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    for (const [papel, acaoQueFalha] of [['agente', 'PROCEDIMENTO_CRIADO'], ['delegado', 'VINCULO_CONCEDIDO']]) {
      const processosAntes = processosDoBanco(api).length;
      const vinculosAntes = vinculosDoBanco(api).length;
      api.banco.falhas.auditoria = (evento) => evento.acao === acaoQueFalha;
      const resposta = await garantir(api, elenco.cookies[papel], { numero: `IPL ${unico()}/2026`, tipo: 'INQUERITO' });
      api.banco.falhas.auditoria = null;
      assert.equal(resposta.status, 500, papel);
      assert.deepEqual([processosDoBanco(api).length, vinculosDoBanco(api).length], [processosAntes, vinculosAntes], papel);
      assert.equal(api.eventosDeAuditoria.some((e) => e.acao === 'PROCEDIMENTO_CRIADO' && e.intervenienteId === elenco.id(papel)), false, papel);
    }
  });
});

test('sujeito a vínculo e número existente: sem vínculo, 403 que não revela tipo, nome nem id (com CONSULTA_EXTERNA_NEGADA); com vínculo, 200 e CONSULTA_EXTERNA', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const respostas = [];
    for (const tipo of ['PROCESSO', 'INQUERITO']) {
      const resposta = await garantir(api, elenco.cookies.delegado, { numero: 'SINTETICO-0001', tipo });
      assert.equal(resposta.status, 403, tipo);
      respostas.push(resposta.corpo);
    }
    const esperado = { codigo: 'PROCEDIMENTO_SEM_VINCULO', mensagem: 'Este número já está registrado e você não tem vínculo com ele. Peça o vínculo ao administrador.' };
    assert.deepEqual(respostas, [esperado, esperado], 'o tipo diferente não muda a resposta');
    assert.deepEqual(vinculosDoBanco(api), [], 'nunca vínculo automático sobre procedimento existente');
    const negadas = eventosDeAuditoria(api, 'CONSULTA_EXTERNA_NEGADA').filter((e) => e.entidade === 'processo');
    assert.deepEqual(negadas.map(({ registroId, intervenienteId }) => [registroId, intervenienteId]), [[PROCESSO_IPE, elenco.id('delegado')], [PROCESSO_IPE, elenco.id('delegado')]]);

    await elenco.vincular('mp', [PROCESSO_IPE]);
    const comVinculo = await garantir(api, elenco.cookies.mp, { numero: 'SINTETICO-0001', tipo: 'PROCESSO' });
    assert.deepEqual([comVinculo.status, comVinculo.corpo.processo.id, comVinculo.corpo.criado], [200, PROCESSO_IPE, false]);
    const permitidas = eventosDeAuditoria(api, 'CONSULTA_EXTERNA').filter((e) => e.acao === 'CONSULTA_EXTERNA' && e.entidade === 'processo');
    assert.deepEqual(permitidas.map(({ registroId, intervenienteId }) => [registroId, intervenienteId]), [[PROCESSO_IPE, elenco.id('mp')]]);
    const tipoErrado = await garantir(api, elenco.cookies.mp, { numero: 'SINTETICO-0001', tipo: 'INQUERITO' });
    assert.deepEqual([tipoErrado.status, tipoErrado.corpo.codigo], [409, 'PROCEDIMENTO_TIPO_DIVERGENTE'], 'com vínculo o tipo registrado pode ser citado');
  });
});

test('corrida pelo mesmo número novo: Agente e Central dão 201 e 200 com o mesmo id; Delegado e MP dão 201 e 403', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const numero = `IPL ${unico()}/2026`;
    const [a, b] = await Promise.all(['agente', 'central'].map((papel) => garantir(api, elenco.cookies[papel], { numero, tipo: 'INQUERITO' })));
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.corpo.processo.id, b.corpo.processo.id);
    assert.equal(processosDoBanco(api).filter((p) => p.numero === numero.toUpperCase()).length, 1);

    const outro = `IPL ${unico()}/2026`;
    const sujeitos = await Promise.all(['delegado', 'mp'].map((papel) => garantir(api, elenco.cookies[papel], { numero: outro, tipo: 'INQUERITO' })));
    assert.deepEqual(sujeitos.map((r) => r.status).sort(), [201, 403]);
    assert.equal(sujeitos.find((r) => r.status === 403).corpo.codigo, 'PROCEDIMENTO_SEM_VINCULO');
    assert.equal(vinculosDoBanco(api).length, 1, 'só quem criou ganhou o vínculo de criação');
  });
});

test('ciclo: o Delegado cria, cadastra o vestígio com o id (hash aceito), enxerga o vestígio e o segundo vestígio repete o RC', async () => {
  await comElencoDeAcesso({}, async ({ api, elenco }) => {
    const criado = await garantir(api, elenco.cookies.delegado, { numero: `IPL ${unico()}/2026`, tipo: 'INQUERITO', nomeOperacao: 'Caso Cedro' });
    assert.equal(criado.status, 201, criado.texto);
    const processoId = criado.corpo.processo.id;

    const primeiro = await cadastrar(api, elenco.cookies.delegado, entradaDe({ processoId, lacre: `LAC-${unico()}` }));
    assert.equal(primeiro.status, 202, primeiro.texto);
    await api.drenar();
    const lido = await get(api, elenco.cookies.delegado, `/api/vestigios/${primeiro.corpo.vestigio.id}`);
    assert.equal(lido.status, 200, lido.texto);
    assert.deepEqual([lido.corpo.vestigio.processoId, lido.corpo.vestigio.procedimentoNome], [processoId, 'Caso Cedro']);

    const segundoId = await cadastrarEm(api, elenco, processoId);
    const rotulos = api.banco.vestigios.linhas.filter((v) => v.processoId === processoId).map((v) => v.rotuloRC);
    assert.equal(rotulos.length, 2);
    assert.equal(new Set(rotulos).size, 1, `mesmo RC (${segundoId})`);
  });
});

/** Casos de uso sobre o banco em memória em que a PRIMEIRA busca não vê o número que um cadastro concorrente acabou de gravar. */
function casosComCorridaPerdida(numeroDoConcorrente) {
  const banco = criarBancoEmMemoria();
  let primeiraBusca = true;
  const vestigios = {
    ...banco.unidade.vestigios,
    buscarProcessoPorNumeros: async (numeros) => {
      if (!primeiraBusca) return banco.unidade.vestigios.buscarProcessoPorNumeros(numeros);
      primeiraBusca = false;
      await banco.unidade.vestigios.inserirProcesso({ numero: numeroDoConcorrente, tipo: 'INQUERITO' });
      return null;
    },
  };
  const casos = criarCasosDeProcessos({ unidade: { ...banco.unidade, vestigios }, armazem: null });
  return { banco, casos };
}

test('ER_DUP_ENTRY no INSERT (perdeu a corrida): desfaz, busca de novo e trata como existente (200 ou 403 para o sujeito sem vínculo)', async () => {
  const agente = { id: '50', perfilCodigo: 'COLETOR', cargo: null };
  const delegado = { id: '51', perfilCodigo: 'COLETOR', cargo: 'DELEGADO' };
  const pedido = { numero: 'ipl 77/2026', tipo: 'INQUERITO' };

  const doAgente = casosComCorridaPerdida('IPL 77/2026');
  const resultado = await doAgente.casos.garantir({ ator: agente, entrada: pedido });
  assert.deepEqual([resultado.criado, resultado.processo.numero], [false, 'IPL 77/2026']);
  assert.equal(doAgente.banco.auditoria.eventos.some((e) => e.acao === 'PROCEDIMENTO_CRIADO'), false, 'a trilha da tentativa foi desfeita');

  const doDelegado = casosComCorridaPerdida('IPL 77/2026');
  await assert.rejects(doDelegado.casos.garantir({ ator: delegado, entrada: pedido }), (erro) => erro.status === 403 && erro.codigo === 'PROCEDIMENTO_SEM_VINCULO');
  assert.deepEqual(doDelegado.banco.unidade.vinculos.linhas, []);
});
