// Autoria: Lucas Barros Mota (2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deIso, paraIso, somarDias, somarMeses, gradeDoMes, mascarar, deTexto, paraTexto, foraDoIntervalo, hojeIso, diasNoMes, anosDoCalendario } from './calendario.js';

test('ISO <-> partes, e datas que não existem viram null', () => {
  assert.deepEqual(deIso('2026-12-11'), { ano: 2026, mes: 12, dia: 11 });
  assert.equal(paraIso({ ano: 2026, mes: 2, dia: 5 }), '2026-02-05');
  assert.equal(deIso('2026-02-30'), null);
  assert.equal(deIso('11/12/2026'), null);
  assert.equal(deIso(''), null);
});

test('dias no mês, inclusive fevereiro bissexto', () => {
  assert.equal(diasNoMes(2024, 2), 29);
  assert.equal(diasNoMes(2026, 2), 28);
  assert.equal(diasNoMes(2026, 12), 31);
});

test('somar dias e meses atravessa mês e ano', () => {
  assert.deepEqual(somarDias({ ano: 2026, mes: 12, dia: 31 }, 1), { ano: 2027, mes: 1, dia: 1 });
  assert.deepEqual(somarDias({ ano: 2026, mes: 3, dia: 1 }, -1), { ano: 2026, mes: 2, dia: 28 });
  assert.deepEqual(somarMeses({ ano: 2026, mes: 1, dia: 31 }, 1), { ano: 2026, mes: 2, dia: 28 });
  assert.deepEqual(somarMeses({ ano: 2026, mes: 1, dia: 15 }, -1), { ano: 2025, mes: 12, dia: 15 });
});

test('grade do mês: 42 dias, começa no domingo e marca os dias do mês', () => {
  const grade = gradeDoMes(2026, 12); // 01/12/2026 é terça-feira
  assert.equal(grade.length, 42);
  assert.equal(grade[0].iso, '2026-11-29');
  assert.equal(grade[2].iso, '2026-12-01');
  assert.equal(grade.filter((d) => d.doMes).length, 31);
});

test('máscara e leitura do texto digitado', () => {
  assert.equal(mascarar('11'), '11');
  assert.equal(mascarar('1112'), '11/12');
  assert.equal(mascarar('11/12/2026x9'), '11/12/2026');
  assert.equal(deTexto('11/12/2026'), '2026-12-11');
  assert.equal(deTexto('31/02/2026'), null);
  assert.equal(deTexto('11/12/26'), null);
  assert.equal(paraTexto('2026-12-11'), '11/12/2026');
  assert.equal(paraTexto(''), '');
});

test('intervalo mínimo e máximo por texto ISO', () => {
  assert.equal(foraDoIntervalo('2026-12-11', '2026-12-12', ''), true);
  assert.equal(foraDoIntervalo('2026-12-11', '', '2026-12-10'), true);
  assert.equal(foraDoIntervalo('2026-12-11', '2026-12-01', '2026-12-31'), false);
});

test('hoje usa a data local do navegador', () => {
  assert.equal(hojeIso(new Date(2026, 11, 11, 23, 59)), '2026-12-11');
});

test('anos da lista: do ano que vem até 1950, do mais recente ao mais antigo, estendendo por min e max', () => {
  const anos = anosDoCalendario(2026);
  assert.equal(anos[0], 2027);
  assert.equal(anos.at(-1), 1950);
  assert.equal(anosDoCalendario(2026, { min: '1940-01-01' }).at(-1), 1940);
  assert.equal(anosDoCalendario(2026, { max: '2030-12-31' })[0], 2030);
});
