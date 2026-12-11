// Autoria: Lucas Barros Mota (2026)
// R-06 (revisão do Rodrigo, 09/12/2026): a marca persistente de não conformidade de lacre. Na API: o MySQL (`custodia_comprometida`) acende ao
// entrar em CustodiaComprometida e nunca apaga; o verificador acusa NAO_CONFORMIDADE_OMITIDA quando o ledger diz "comprometido" e o MySQL
// zerou a marca (um sentido só); a perícia começa em CustodiaComprometida (CustodiaComprometida -> EmPericia) e a marca sobrevive até o
// recebimento seguinte, que volta a CustodiaComprometida mesmo com o lacre conferido. Pilha real em processo (chaincode sobre stub).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  comElenco, executar, cadastrarColetado, receberNaCentral, ler, integridade, JUSTIFICATIVA_DA_PERICIA, LACRE_NOVO, emitirLaudo, resselar,
} = require('../suporte-teste/elencoDeCustodia');
const { LACRE } = require('../suporte-teste/cenarioDeVestigios');

const LACRE_ERRADO = 'LAC-ERRADO-99';

/** Coletado -> Central -> Perito, que recebe com o lacre errado: CustodiaComprometida com o Perito. */
async function comprometerComPerito({ api, elenco }) {
  const { cookies, id } = elenco;
  const vestigioId = await cadastrarColetado(api, cookies.coletor);
  await receberNaCentral({ api, elenco }, vestigioId);
  await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
  await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE_ERRADO });
  return vestigioId;
}

const linhaDoBanco = (api, vestigioId) => api.banco.vestigios.linhas.find((v) => v.id === vestigioId);

test('a marca acende ao entrar em CustodiaComprometida e a API a expõe; um vestígio sem não conformidade não a tem', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const limpo = await cadastrarColetado(api, elenco.cookies.coletor, { lacre: 'LAC-LIMPO' });
    await receberNaCentral({ api, elenco }, limpo, 'LAC-LIMPO');
    const comprometido = await comprometerComPerito({ api, elenco });
    assert.equal((await ler(api, elenco.cookies.perito, limpo)).custodiaComprometida, false);
    const lido = await ler(api, elenco.cookies.perito, comprometido);
    assert.deepEqual([lido.estado, lido.custodiaComprometida, linhaDoBanco(api, comprometido).custodiaComprometida], ['CustodiaComprometida', true, true]);
  });
});

test('R-06: o Perito inicia a perícia no vestígio com a custódia comprometida e a marca sobrevive; o recebimento seguinte volta a CustodiaComprometida mesmo com o lacre conferido', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await comprometerComPerito({ api, elenco });

    await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });
    let lido = await ler(api, cookies.perito, vestigioId);
    assert.deepEqual([lido.estado, lido.custodiaComprometida, lido.lacreRompido], ['EmPericia', true, true], 'a perícia tira o ESTADO, não a marca');
    await emitirLaudo(api, cookies.perito, vestigioId);
    await resselar({ api, elenco }, vestigioId);
    lido = await ler(api, cookies.perito, vestigioId);
    assert.deepEqual([lido.estado, lido.custodiaComprometida, lido.lacreRompido], ['Periciado', true, false]);
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);

    await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE_NOVO });
    lido = await ler(api, cookies.central, vestigioId);
    assert.deepEqual([lido.estado, lido.custodiaComprometida], ['CustodiaComprometida', true], 'lacre conferido, mas a marca impede "lavar" a não conformidade');
    const resultado = await integridade(api, cookies.administrador, vestigioId);
    assert.equal(resultado.integro, true, JSON.stringify(resultado.divergencias));
  });
});

test('Armazenado e Periciado continuam sem voltar a EmPericia (P-08 aberta): só CustodiaComprometida abre a perícia', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const armazenado = await cadastrarColetado(api, cookies.coletor, { lacre: 'LAC-ARM' });
    await receberNaCentral({ api, elenco }, armazenado, 'LAC-ARM');
    await executar(api, cookies.central, armazenado, { tipo: 'armazenar' });
    const resposta = await api.chamar('POST', `/api/vestigios/${armazenado}/eventos`, {
      corpo: { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA }, cookie: cookies.central,
    });
    assert.ok([403, 409, 422].includes(resposta.status), `Armazenado -> EmPericia segue recusado (${resposta.status})`);
  });
});

test('verificador: NAO_CONFORMIDADE_OMITIDA quando o MySQL zera a marca e o ledger diz comprometido; íntegro com a marca; MySQL = 1 com ledger sem marca não é divergência', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await comprometerComPerito({ api, elenco });
    const linha = linhaDoBanco(api, vestigioId);
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);

    // Alguém zera a marca no MySQL: o ledger (estado CustodiaComprometida) a contradiz.
    linha.custodiaComprometida = false;
    const adulterado = await integridade(api, cookies.administrador, vestigioId);
    assert.deepEqual([adulterado.integro, adulterado.divergencias], [false, ['NAO_CONFORMIDADE_OMITIDA']]);
    linha.custodiaComprometida = true;
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);

    // Depois da perícia o ledger carrega a marca (`custodiaComprometida`), mesmo fora do estado CustodiaComprometida.
    await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });
    const ativo = JSON.parse(await api.ledger.avaliar('LerAtivo', linha.assetRef));
    assert.deepEqual([ativo.estado, ativo.custodiaComprometida], ['EmPericia', true]);
    linha.custodiaComprometida = false;
    assert.deepEqual((await integridade(api, cookies.administrador, vestigioId)).divergencias, ['NAO_CONFORMIDADE_OMITIDA']);
    linha.custodiaComprometida = true;

    // Um sentido só: marca no MySQL (preenchida pela migration) com o ledger sem marca NÃO é divergência.
    const limpo = await cadastrarColetado(api, cookies.coletor, { lacre: 'LAC-LIMPO-2' });
    linhaDoBanco(api, limpo).custodiaComprometida = true;
    assert.equal((await integridade(api, cookies.administrador, limpo)).integro, true);
  });
});

test('ativo da sequência 1 (ledger sem o campo `custodiaComprometida`): já fora de CustodiaComprometida não há o que acusar; ainda em CustodiaComprometida o estado basta', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const vestigioId = await comprometerComPerito({ api, elenco });
    const lerAtivoOriginal = api.gateway.lerAtivo;
    // O ativo antigo não tem o campo: o gateway o devolve sem ele.
    api.gateway.lerAtivo = async (...argumentos) => {
      const { custodiaComprometida, ...semMarca } = await lerAtivoOriginal(...argumentos);
      return semMarca;
    };
    try {
      const linha = linhaDoBanco(api, vestigioId);
      assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true, 'em CustodiaComprometida, com a marca no MySQL');
      linha.custodiaComprometida = false;
      assert.deepEqual((await integridade(api, cookies.administrador, vestigioId)).divergencias, ['NAO_CONFORMIDADE_OMITIDA'], 'o estado do ledger basta para acusar');
      linha.custodiaComprometida = true;

      // Perito devolve à Central, que armazena: o ledger antigo (Armazenado, sem a marca) não tem como dizer que já foi comprometido.
      await executar(api, cookies.perito, vestigioId, { tipo: 'transferir', destinoId: elenco.id('central') });
      await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
      await executar(api, cookies.central, vestigioId, { tipo: 'armazenar' });
      assert.equal((await ler(api, cookies.central, vestigioId)).estado, 'Armazenado');
      assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true, 'MySQL = 1 com ledger sem marca: sem divergência');
      linha.custodiaComprometida = false;
      assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true, 'e sem o campo nem o estado, o ledger não tem o que contradizer');
      linha.custodiaComprometida = true;
    } finally {
      api.gateway.lerAtivo = lerAtivoOriginal;
    }
  });
});
