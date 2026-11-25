// Autoria: Lucas Barros Mota (2026)
// Paridade do catálogo de atributos por tipo de vestígio: o frontend (gerado de backend/contracts/catalogo-de-atributos.json
// por `npm run catalogo:sincronizar`) e a API têm de aceitar, recusar e normalizar exatamente as mesmas entradas.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogo, normalizarAtributos } = require('../src/domain/atributos');

/** Um valor válido para cada tipo de campo, escolhido a partir do próprio catálogo. */
function valorValido(campo) {
  if (campo.tipo === 'escolha') return campo.opcoes[0];
  if (campo.tipo === 'numero') return campo.valorMinimo ?? 1;
  if (campo.tipo === 'decimal') return '12,5';
  if (campo.tipo === 'booleano') return true;
  return `  valor ${campo.chave} `;
}

const valoresValidos = (campos) => Object.fromEntries(campos.map((campo) => [campo.chave, valorValido(campo)]));
const doFrontend = async () => import('../../../frontend/src/lib/domain/atributos.js');

test('o catálogo gerado do frontend é idêntico ao JSON de backend/contracts (rode `npm run catalogo:sincronizar` em frontend/)', async () => {
  const { CATALOGO_DE_ATRIBUTOS } = await import('../../../frontend/src/lib/domain/catalogo-de-atributos.js');
  assert.deepEqual(CATALOGO_DE_ATRIBUTOS, catalogo);
  const { TIPOS_DE_VESTIGIO } = await doFrontend();
  assert.deepEqual(TIPOS_DE_VESTIGIO.map((t) => t.descricao), catalogo.tipos.map((t) => t.descricao));
});

test('para todo tipo do catálogo, API e frontend normalizam do mesmo jeito a entrada válida (com e sem os opcionais)', async () => {
  const frontend = await doFrontend();
  for (const { categoria, descricao, campos } of catalogo.tipos) {
    const completo = valoresValidos(campos);
    const soObrigatorios = valoresValidos(campos.filter((campo) => campo.obrigatorio));
    for (const entrada of [completo, soObrigatorios, {}]) {
      const naFrente = frontend.normalizarAtributos(descricao, entrada);
      const naApi = (() => { try { return normalizarAtributos(categoria, entrada); } catch { return undefined; } })();
      if (Object.keys(naFrente.erros).length > 0) {
        assert.equal(naApi, undefined, `${descricao}: o frontend recusa e a API aceita ${JSON.stringify(Object.keys(naFrente.erros))}`);
      } else {
        assert.deepEqual(naApi, naFrente.atributos, descricao);
      }
    }
  }
});

test('as mesmas entradas inválidas são recusadas dos dois lados, pelos mesmos campos', async () => {
  const frontend = await doFrontend();
  const casos = [
    ['BALISTICO', 'Arma de fogo', { tipoArma: 'Pistola' }, ['calibre', 'numeroSerie']],
    ['BALISTICO', 'Arma de fogo', { tipoArma: 'Bazuca', calibre: '.40', numeroSerie: 'S' }, ['tipoArma']],
    ['BALISTICO', 'Arma de fogo', { tipoArma: 'Pistola', calibre: '.40', numeroSerie: 'S', quantidadeMunicoes: -1 }, ['quantidadeMunicoes']],
    ['BALISTICO', 'Arma de fogo', { tipoArma: 'Pistola', calibre: '.40', numeroSerie: 'S', municiada: 'sim' }, ['municiada']],
    ['VEICULO', 'Veículo automotor', { tipoVeiculo: 'Automóvel', placa: 'ABC1D23', ano: 1800 }, ['ano']],
    ['VALORES', 'Valores', { moeda: 'Real (BRL)', valorTotalDeclarado: '1,234' }, ['valorTotalDeclarado']],
    ['VALORES', 'Valores', { moeda: 'Real (BRL)', valorTotalDeclarado: '1000000001' }, ['valorTotalDeclarado']],
    ['OUTRO', 'Outro', { marca: 'x' }, ['marca']],
  ];
  for (const [categoria, descricao, entrada, camposComErro] of casos) {
    assert.deepEqual(Object.keys(frontend.normalizarAtributos(descricao, entrada).erros).sort(), camposComErro, `frontend ${descricao}`);
    assert.throws(() => normalizarAtributos(categoria, entrada), (erro) => erro.status === 400, `API ${descricao}`);
  }
});
