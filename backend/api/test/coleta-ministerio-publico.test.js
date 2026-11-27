// Autoria: Lucas Barros Mota (2026)
// O Ministério Público cadastra a FAV (registra a coleta) e encaminha o vestígio à Central. O chaincode aceita o perfil EXTERNO
// (teto do perfil); a API só deixa o cargo MINISTERIO_PUBLICO e só nos procedimentos com vínculo vigente. Juiz e defesa recebem
// 403 CARGO_SEM_PERMISSAO. Pilha real: o ledger confere a VC EXTERNO do MP.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  comPilha, usuarioPronto, entradaDe, cadastrar, ativoNoLedger,
} = require('../suporte-teste/cenarioDeVestigios');
const { enviar, ler, integridade, executar } = require('../suporte-teste/elencoDeCustodia');

const resumo = (resposta) => [resposta.status, resposta.corpo.codigo];

async function montar(api) {
  const admin = await api.cookieDeEntrada();
  return {
    admin,
    mp: await usuarioPronto(api, admin, 'u-mp', 'externo', 'Marta Promotora', 'MINISTERIO_PUBLICO'),
    mpSemVinculo: await usuarioPronto(api, admin, 'u-mp-sem', 'externo', 'Mauro Promotor', 'MINISTERIO_PUBLICO', { vincular: false }),
    juiz: await usuarioPronto(api, admin, 'u-juiz', 'externo', 'Joana Juíza', 'JUIZ'),
    defesa: await usuarioPronto(api, admin, 'u-defesa', 'externo', 'Davi Defensor', 'ADVOGADO'),
    central: await usuarioPronto(api, admin, 'u-central', 'central', 'Carlos Central'),
    perito: await usuarioPronto(api, admin, 'u-perito', 'perito', 'Paulo Perito'),
  };
}
const idDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login).id;

test('MP cadastra a FAV em procedimento vinculado: o vestígio é ancorado com o MP como custodiante e o verificador o confere Íntegro', async () => {
  await comPilha({}, async (api) => {
    const c = await montar(api);
    const resposta = await cadastrar(api, c.mp, entradaDe({ lacre: 'LAC-MP-1' }));
    assert.equal(resposta.status, 202, resposta.texto);
    await api.drenar();
    const vestigio = await ler(api, c.mp, resposta.corpo.vestigio.id);
    assert.deepEqual([vestigio.ancoragem, vestigio.estado, vestigio.responsavelId], ['ANCORADO', 'Coletado', idDe(api, 'u-mp')]);
    const ativo = await ativoNoLedger(api, api.banco.vestigios.linhas[0].assetRef);
    assert.deepEqual([ativo.estado, ativo.custodianDid], ['Coletado', api.repositorio.usuarios.get(idDe(api, 'u-mp')).did]);
    assert.equal((await integridade(api, c.admin, vestigio.id)).integro, true);
  });
});

test('Juiz e Advogado (defesa) não cadastram: 403 CARGO_SEM_PERMISSAO e nada é gravado; MP fora do vínculo é recusado como processo inválido', async () => {
  await comPilha({}, async (api) => {
    const c = await montar(api);
    for (const papel of ['juiz', 'defesa']) {
      assert.deepEqual(resumo(await cadastrar(api, c[papel], entradaDe({ lacre: `LAC-${papel}` }))), [403, 'CARGO_SEM_PERMISSAO'], papel);
    }
    const foraDoVinculo = await cadastrar(api, c.mpSemVinculo, entradaDe({ lacre: 'LAC-SEM-VINCULO' }));
    assert.deepEqual([foraDoVinculo.status, foraDoVinculo.corpo.mensagem], [400, 'Selecione um processo válido.']);
    assert.equal(api.banco.vestigios.linhas.length, 0);
  });
});

test('MP encaminha o que cadastrou à Central, que recebe; o MP não executa os demais atos de custódia nem determina destinação', async () => {
  await comPilha({}, async (api) => {
    const c = await montar(api);
    const { vestigio } = (await cadastrar(api, c.mp, entradaDe({ lacre: 'LAC-MP-2' }))).corpo;
    await api.drenar();

    const destinatarios = (await api.chamar('GET', '/api/destinatarios', { cookie: c.mp })).corpo.destinatarios.map((d) => d.id).sort();
    // Delegado > Transporte > Custódia (27/11): o MP só vê e só envia à Central, nunca ao Perito.
    assert.deepEqual(destinatarios, [idDe(api, 'u-central')]);
    const aoPerito = await enviar(api, c.mp, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-perito') });
    assert.deepEqual(resumo(aoPerito), [422, 'DESTINO_INVALIDO']);
    assert.deepEqual(resumo(await api.chamar('GET', '/api/destinatarios', { cookie: c.juiz })), [403, 'CARGO_SEM_PERMISSAO']);
    assert.deepEqual(resumo(await enviar(api, c.juiz, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-central') })), [403, 'CARGO_SEM_PERMISSAO']);

    await executar(api, c.mp, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-central') });
    assert.equal((await ler(api, c.mp, vestigio.id)).estado, 'EmTransporte');
    await executar(api, c.central, vestigio.id, { tipo: 'receber', lacreInformado: 'LAC-MP-2' });
    const recebido = await ler(api, c.central, vestigio.id);
    assert.deepEqual([recebido.estado, recebido.responsavelId], ['Recebido', idDe(api, 'u-central')]);
    assert.equal((await integridade(api, c.admin, vestigio.id)).integro, true);

    assert.deepEqual(resumo(await enviar(api, c.mp, vestigio.id, { tipo: 'armazenar' })), [403, 'ACESSO_NEGADO']);
    assert.deepEqual(resumo(await enviar(api, c.mp, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-perito') })), [403, 'NAO_E_CUSTODIANTE']);
    const decisao = await enviar(api, c.mp, vestigio.id, { tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: { nome: 'd.pdf', tamanho: 1, sha256: 'a'.repeat(64) } });
    assert.deepEqual(resumo(decisao), [403, 'CARGO_SEM_PERMISSAO']);
  });
});

test('o MP só encaminha o vestígio de procedimento com vínculo vigente: sem vínculo, 404 igual ao inexistente', async () => {
  await comPilha({}, async (api) => {
    const c = await montar(api);
    const { vestigio } = (await cadastrar(api, c.mp, entradaDe({ lacre: 'LAC-MP-3' }))).corpo;
    await api.drenar();
    for (const vinculo of api.banco.vinculos.linhas.filter((v) => v.intervenienteId === idDe(api, 'u-mp'))) vinculo.vigente = false;
    assert.deepEqual(resumo(await enviar(api, c.mp, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-central') })), [404, 'VESTIGIO_NAO_ENCONTRADO']);
  });
});
