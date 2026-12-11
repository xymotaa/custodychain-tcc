// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordenacaoDoClique, ultimaPagina, parametrosDaConsulta } from './consulta.js';
import { posicaoDaLista, estiloDaLista } from './posicaoDaLista.js';
import { temMarcaDeNaoConformidade } from '../domain/vestigio.js';

test('ordenar: coluna nova começa crescente; a coluna crescente inverte; a decrescente volta a crescente', () => {
  assert.deepEqual(ordenacaoDoClique(undefined, 'rotulo'), { ordenarPor: 'rotulo', direcao: 'asc' });
  assert.deepEqual(ordenacaoDoClique({ ordenarPor: 'estado', direcao: 'asc' }, 'rotulo'), { ordenarPor: 'rotulo', direcao: 'asc' });
  assert.deepEqual(ordenacaoDoClique({ ordenarPor: 'rotulo', direcao: 'asc' }, 'rotulo'), { ordenarPor: 'rotulo', direcao: 'desc' });
  assert.deepEqual(ordenacaoDoClique({ ordenarPor: 'rotulo', direcao: 'desc' }, 'rotulo'), { ordenarPor: 'rotulo', direcao: 'asc' });
  assert.deepEqual(ordenacaoDoClique({ ordenarPor: 'cadastro' }, 'cadastro'), { ordenarPor: 'cadastro', direcao: 'desc' }, 'sem direção, vale a padrão (crescente)');
});

test('última página: nunca menor que 1', () => {
  assert.deepEqual([ultimaPagina(0, 20), ultimaPagina(20, 20), ultimaPagina(21, 20), ultimaPagina(101, 100)], [1, 1, 2, 2]);
});

test('parâmetros da consulta: filtros aplicados, página, limite e, quando houver, ordenação', () => {
  assert.deepEqual(parametrosDaConsulta({}), { pagina: 1, limite: 20 });
  assert.deepEqual(
    parametrosDaConsulta({ filtros: { rotulo: '0016' }, pagina: 3, limite: 50, ordenacao: { ordenarPor: 'coleta', direcao: 'desc' } }),
    { rotulo: '0016', pagina: 3, limite: 50, ordenarPor: 'coleta', direcao: 'desc' },
  );
});

test('lista aberta: abaixo do campo quando cabe; acima quando falta espaço e há mais acima; altura máxima de 288px', () => {
  const campo = { top: 100, bottom: 132, left: 40, width: 300 };
  const abaixo = posicaoDaLista(campo, 900);
  assert.deepEqual([abaixo.top, abaixo.bottom, abaixo.left, abaixo.width, abaixo.maxHeight], [134, null, 40, 300, 288]);
  const acima = posicaoDaLista({ top: 600, bottom: 632, left: 0, width: 200 }, 700);
  assert.deepEqual([acima.top, acima.bottom, acima.maxHeight], [null, 102, 288]);
  assert.match(estiloDaLista(abaixo), /top: 134px/);
  assert.match(estiloDaLista(acima), /bottom: 102px/);
  assert.equal(posicaoDaLista({ top: 30, bottom: 62, left: 0, width: 100 }, 300).top, 64, 'sem espaço em nenhum lado, fica abaixo');
});

test('R-06: a marca persistente só aparece fora do estado CustodiaComprometida', () => {
  assert.equal(temMarcaDeNaoConformidade({ custodiaComprometida: true, estado: 'EmPericia' }), true);
  assert.equal(temMarcaDeNaoConformidade({ custodiaComprometida: true, estado: 'CustodiaComprometida' }), false);
  assert.equal(temMarcaDeNaoConformidade({ custodiaComprometida: false, estado: 'Armazenado' }), false);
  assert.equal(temMarcaDeNaoConformidade({ estado: 'Armazenado' }), false, 'resposta sem o campo (servidor antigo)');
  assert.equal(temMarcaDeNaoConformidade(undefined), false);
});
