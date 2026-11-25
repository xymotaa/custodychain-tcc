// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TIPOS_DE_VESTIGIO, camposDoTipo, normalizarAtributos, validarEntradasDoFormulario, converterEntradasDoFormulario, listarAtributos,
} from './atributos.js';
import { CATEGORIA_DO_TIPO } from './vestigio.js';

test('catálogo: 12 tipos oferecidos no formulário, cada um com a categoria do banco', () => {
  assert.equal(TIPOS_DE_VESTIGIO.length, 12);
  assert.equal(CATEGORIA_DO_TIPO['Arma de fogo'], 'BALISTICO');
  assert.equal(CATEGORIA_DO_TIPO['Aparelho celular'], 'APARELHO_CELULAR');
  assert.deepEqual(TIPOS_DE_VESTIGIO.at(-1), { categoria: 'OUTRO', descricao: 'Outro' });
});

test('arma de fogo exige tipo, calibre e número de série; celular exige IMEI 1; Outro não tem campos', () => {
  const obrigatorios = (tipo) => camposDoTipo(tipo).filter((campo) => campo.obrigatorio).map((campo) => campo.chave);
  assert.deepEqual(obrigatorios('Arma de fogo'), ['tipoArma', 'calibre', 'numeroSerie']);
  assert.ok(obrigatorios('Aparelho celular').includes('imei1'));
  assert.deepEqual(camposDoTipo('Outro'), []);
  assert.deepEqual(camposDoTipo('Tipo legado'), []);
});

test('formulário: campos obrigatórios ausentes dão erro por chave; vazio opcional é omitido', () => {
  const { atributos, erros } = validarEntradasDoFormulario('Arma de fogo', { tipoArma: 'Pistola', calibre: '', numeroSerie: '   ', marca: '' });
  assert.equal(atributos?.tipoArma, 'Pistola');
  assert.deepEqual(Object.keys(erros).sort(), ['calibre', 'numeroSerie']);
  assert.equal(erros.calibre, 'Campo obrigatório.');
  assert.equal(validarEntradasDoFormulario('Outro', {}).atributos, null);
});

test('formulário: número, sim/não, decimal e escolha são convertidos e validados', () => {
  const entradas = { tipoArma: 'Revólver', calibre: ' .38 ', numeroSerie: 'SINT-1', municiada: 'sim', quantidadeMunicoes: '6' };
  assert.deepEqual(converterEntradasDoFormulario('Arma de fogo', entradas), { ...entradas, municiada: true, quantidadeMunicoes: 6 });
  assert.deepEqual(validarEntradasDoFormulario('Arma de fogo', entradas).atributos,
    { tipoArma: 'Revólver', calibre: '.38', numeroSerie: 'SINT-1', municiada: true, quantidadeMunicoes: 6 });
  assert.deepEqual(validarEntradasDoFormulario('Valores', { moeda: 'Real (BRL)', valorTotalDeclarado: '1250,5' }).atributos,
    { moeda: 'Real (BRL)', valorTotalDeclarado: '1250.50' });
  const ruins = validarEntradasDoFormulario('Arma de fogo', { ...entradas, quantidadeMunicoes: 'seis', municiada: 'talvez', tipoArma: 'Bazuca', calibre: 'x'.repeat(31) }).erros;
  assert.deepEqual(ruins, {
    quantidadeMunicoes: 'Informe um número inteiro.', municiada: 'Informe sim ou não.', tipoArma: 'Escolha uma das opções.', calibre: 'Use até 30 caracteres.',
  });
  assert.equal(validarEntradasDoFormulario('Valores', { moeda: 'Real (BRL)', valorTotalDeclarado: '1,234' }).erros.valorTotalDeclarado, 'Informe um valor com até 2 casas decimais.');
});

test('campo que o tipo não conhece é erro, exceto vazio; zero é valor válido', () => {
  assert.deepEqual(normalizarAtributos('Outro', { marca: 'x' }).erros, { marca: 'Campo não aceito para este tipo.' });
  assert.deepEqual(normalizarAtributos('Outro', { marca: '' }).erros, {});
  assert.deepEqual(normalizarAtributos('Aparelho celular', { tipoAparelho: 'Celular', marca: 'M', imei1: 'I', quantidadeChips: 0 }).atributos.quantidadeChips, 0);
});

test('exibição: rótulo e valor na ordem do catálogo, só o que foi preenchido, sim/não e decimal em português', () => {
  const linhas = listarAtributos('Valores', { valorTotalDeclarado: '1250.50', moeda: 'Real (BRL)' });
  assert.deepEqual(linhas.map(({ rotulo, valor }) => [rotulo, valor]), [['Moeda', 'Real (BRL)'], ['Valor total declarado', '1250,50']]);
  assert.deepEqual(listarAtributos('Arma de fogo', { municiada: false }).map(({ valor }) => valor), ['Não']);
  assert.deepEqual(listarAtributos('Arma de fogo', null), []);
  assert.deepEqual(listarAtributos('Tipo legado', { x: 1 }), []);
});
