// Autoria: Lucas Barros Mota (2026)
// Delegado > Transporte > Custódia (coorientador, 27/11/2026): o Delegado só vê e só envia à Central de Custódia, nunca ao Perito.
// O Agente coletor (sem cargo) mantém o conjunto de quem recebe. Regra só da API (o chaincode aceita qualquer destino que receba).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { comPilha, usuarioPronto, entradaDe, cadastrar } = require('../suporte-teste/cenarioDeVestigios');
const { enviar, ler, executar } = require('../suporte-teste/elencoDeCustodia');

const resumo = (resposta) => [resposta.status, resposta.corpo.codigo];
const idDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login).id;

test('o Delegado só vê e só envia à Central; o Agente coletor continua vendo Central e Perito', async () => {
  await comPilha({}, async (api) => {
    const admin = await api.cookieDeEntrada();
    const delegado = await usuarioPronto(api, admin, 'u-delegado', 'coletor', 'Diego Delegado', 'DELEGADO');
    const agente = await usuarioPronto(api, admin, 'u-agente', 'coletor', 'Aline Agente');
    await usuarioPronto(api, admin, 'u-central', 'central', 'Carlos Central');
    await usuarioPronto(api, admin, 'u-perito', 'perito', 'Paulo Perito');

    const ids = async (cookie) => (await api.chamar('GET', '/api/destinatarios', { cookie })).corpo.destinatarios.map((d) => d.id).sort();
    assert.deepEqual(await ids(delegado), [idDe(api, 'u-central')]);
    assert.deepEqual(await ids(agente), [idDe(api, 'u-central'), idDe(api, 'u-perito')].sort());

    const { vestigio } = (await cadastrar(api, delegado, entradaDe({ lacre: 'LAC-DEL-1' }))).corpo;
    await api.drenar();
    const aoPerito = await enviar(api, delegado, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-perito') });
    assert.deepEqual(resumo(aoPerito), [422, 'DESTINO_INVALIDO']);
    assert.equal((await ler(api, delegado, vestigio.id)).estado, 'Coletado');

    await executar(api, delegado, vestigio.id, { tipo: 'transferir', destinoId: idDe(api, 'u-central') });
    assert.equal((await ler(api, delegado, vestigio.id)).estado, 'EmTransporte');
  });
});
