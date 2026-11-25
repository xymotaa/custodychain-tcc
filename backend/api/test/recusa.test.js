// Autoria: Lucas Barros Mota (2026)
// F8: recusa de remessa com motivos enumerados (ao menos um) e detalhamento livre opcional. Ao ledger vai só o
// `justificativaHash` = SHA-256 do JSON canônico { motivos (ordenados, sem repetição), detalhamento }; os códigos e o texto ficam no MySQL.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { comElenco, enviar, executar, cadastrarColetado, linhaDoTempo } = require('../suporte-teste/elencoDeCustodia');
const { hashDaRecusa, MOTIVOS_DE_RECUSA, ROTULO_DO_MOTIVO_DE_RECUSA } = require('../src/domain/recusa');
const { hashCanonico } = require('../../shared/c14n.cjs');

const DETALHAMENTO = 'O FAV está borrado; texto livre que NUNCA deve ir ao ledger';

async function emTransitoParaACentral({ api, elenco }) {
  const vestigioId = await cadastrarColetado(api, elenco.cookies.coletor);
  await executar(api, elenco.cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: elenco.id('central') });
  return vestigioId;
}

const hashDaRecusaNoLedger = (api) => {
  const linha = api.banco.ledger.linhas.find((l) => l.evento.startsWith('VESTIGIO_REMESSA_RECUSAR'));
  return JSON.parse(linha.envelopeJson).operation.payload.justificativaHash;
};

test('domínio: o hash da recusa não depende da ordem nem da repetição dos motivos e inclui o detalhamento', () => {
  const base = hashDaRecusa({ motivos: ['VESTIGIO_SEM_FAV', 'FAV_ILEGIVEL'], detalhamento: 'x' });
  assert.equal(base, hashDaRecusa({ motivos: ['FAV_ILEGIVEL', 'VESTIGIO_SEM_FAV', 'FAV_ILEGIVEL'], detalhamento: 'x' }));
  assert.equal(base, hashCanonico({ detalhamento: 'x', motivos: ['FAV_ILEGIVEL', 'VESTIGIO_SEM_FAV'] }));
  assert.notEqual(base, hashDaRecusa({ motivos: ['FAV_ILEGIVEL', 'VESTIGIO_SEM_FAV'], detalhamento: 'y' }));
  assert.notEqual(base, hashDaRecusa({ motivos: ['FAV_ILEGIVEL'], detalhamento: 'x' }));
  assert.equal(hashDaRecusa({ motivos: ['FAV_ILEGIVEL'] }), hashCanonico({ detalhamento: null, motivos: ['FAV_ILEGIVEL'] }));
  assert.deepEqual(Object.keys(ROTULO_DO_MOTIVO_DE_RECUSA), [...MOTIVOS_DE_RECUSA]);
  assert.equal(MOTIVOS_DE_RECUSA.length, 8);
});

test('recusa válida: o hash canônico vai ao ledger, os motivos e o detalhamento ficam no MySQL e a linha do tempo mostra os rótulos', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const vestigioId = await emTransitoParaACentral({ api, elenco });
    await executar(api, elenco.cookies.central, vestigioId, { tipo: 'recusar', motivos: ['VESTIGIO_SEM_FAV', 'FAV_ILEGIVEL', 'FAV_ILEGIVEL'], detalhamento: `  ${DETALHAMENTO}  ` });

    assert.equal(hashDaRecusaNoLedger(api), hashDaRecusa({ motivos: ['FAV_ILEGIVEL', 'VESTIGIO_SEM_FAV'], detalhamento: DETALHAMENTO }));
    const [movimentacao] = api.banco.custodia.movimentacoes;
    assert.deepEqual([movimentacao.situacao, movimentacao.motivoRecusa, movimentacao.motivosRecusa], ['RECUSADA', DETALHAMENTO, ['FAV_ILEGIVEL', 'VESTIGIO_SEM_FAV']]);
    const evento = (await linhaDoTempo(api, elenco.cookies.coletor, vestigioId)).at(-1);
    assert.deepEqual([evento.tipo, evento.detalhes.motivos, evento.detalhes.justificativa], ['recusar', ['FAV ilegível', 'Vestígio sem FAV'], DETALHAMENTO]);
    assert.ok(!(await api.ledger.avaliar('LerAtivo', api.banco.vestigios.linhas[0].assetRef)).includes(DETALHAMENTO));
    assert.ok(!JSON.stringify(api.banco.ledger.linhas.map((l) => JSON.parse(l.envelopeJson))).includes(DETALHAMENTO), 'o envelope não carrega o texto');
  });
});

test('recusa sem detalhamento: vale só com motivos e o hash usa detalhamento nulo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const vestigioId = await emTransitoParaACentral({ api, elenco });
    await executar(api, elenco.cookies.central, vestigioId, { tipo: 'recusar', motivos: ['CHEGADA_FORA_DO_HORARIO'] });
    assert.equal(hashDaRecusaNoLedger(api), hashDaRecusa({ motivos: ['CHEGADA_FORA_DO_HORARIO'] }));
    const [movimentacao] = api.banco.custodia.movimentacoes;
    assert.deepEqual([movimentacao.motivoRecusa, movimentacao.motivosRecusa], [null, ['CHEGADA_FORA_DO_HORARIO']]);
    assert.equal((await linhaDoTempo(api, elenco.cookies.coletor, vestigioId)).at(-1).detalhes.justificativa, null);
  });
});

test('recusa inválida é 400 e nada é assinado nem gravado: sem motivos, motivo desconhecido, não-lista, detalhamento grande, texto livre antigo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const vestigioId = await emTransitoParaACentral({ api, elenco });
    const antes = api.banco.ledger.linhas.length;
    const invalidos = [
      {}, { motivos: [] }, { motivos: 'FAV_ILEGIVEL' }, { motivos: ['INVENTADO'] }, { motivos: ['FAV_ILEGIVEL', 'INVENTADO'] }, { motivos: [1] },
      { motivos: ['FAV_ILEGIVEL'], detalhamento: 'x'.repeat(2001) }, { motivos: ['FAV_ILEGIVEL'], detalhamento: 12 },
      { justificativa: 'Texto livre no formato antigo, que não é mais aceito.' }, { motivos: ['FAV_ILEGIVEL'], justificativa: 'texto antigo ao lado' },
      { motivos: [...MOTIVOS_DE_RECUSA, 'FAV_ILEGIVEL'] },
    ];
    for (const corpo of invalidos) {
      const resposta = await enviar(api, elenco.cookies.central, vestigioId, { tipo: 'recusar', ...corpo });
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], JSON.stringify(corpo).slice(0, 60));
    }
    assert.equal(api.banco.ledger.linhas.length, antes);
    assert.equal(api.banco.custodia.movimentacoes[0].situacao, 'PENDENTE');
    // Detalhamento de exatamente 2000 caracteres é aceito (limite inclusivo).
    assert.equal((await enviar(api, elenco.cookies.central, vestigioId, { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: 'x'.repeat(2000) })).status, 202);
  });
});

test('recusas anteriores (texto livre, sha256 do texto) continuam legíveis: sem motivos enumerados a linha do tempo mostra o texto', async () => {
  const { descreverEvento } = require('../src/domain/linhaDoTempo');
  const antiga = descreverEvento('VESTIGIO_REMESSA_RECUSAR#1', JSON.stringify({ origemId: '5', motivo: 'Embalagem violada.', de: 'EmTransporte', para: 'Coletado' }));
  assert.deepEqual(antiga.detalhes, { origemId: '5', justificativa: 'Embalagem violada.' });
});
