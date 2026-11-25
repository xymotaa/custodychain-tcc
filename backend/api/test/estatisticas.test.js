// Autoria: Lucas Barros Mota (2026)
// Estatística pura da ferramenta de medição de latência (backend/api/scripts/estatisticas.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { media, mediana, desvioPadrao, percentil, resumir } = require('../scripts/estatisticas');

const proximo = (atual, esperado) => assert.ok(Math.abs(atual - esperado) < 1e-9, `${atual} != ${esperado}`);

test('média e mediana, com número ímpar e par de amostras, sem alterar o vetor de entrada', () => {
  const impar = [9, 1, 5];
  assert.equal(media(impar), 5);
  assert.equal(mediana(impar), 5);
  assert.deepEqual(impar, [9, 1, 5]);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([7]), 7);
});

test('desvio-padrão é o amostral (n - 1) e vale 0 para uma amostra só', () => {
  proximo(desvioPadrao([2, 4, 4, 4, 5, 5, 7, 9]), Math.sqrt(32 / 7));
  assert.equal(desvioPadrao([10]), 0);
  assert.equal(desvioPadrao([3, 3, 3]), 0);
});

test('percentil pelo posto mais próximo: sempre um valor observado', () => {
  const de1a100 = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentil(de1a100, 95), 95);
  assert.equal(percentil(de1a100, 99), 99);
  assert.equal(percentil(de1a100, 100), 100);
  assert.equal(percentil([10, 20, 30], 95), 30, 'com poucas amostras o p95 é o máximo');
  assert.equal(percentil([5], 99), 5);
  assert.equal(percentil([30, 10, 20], 50), 20, 'a entrada não precisa vir ordenada');
});

test('resumir reúne n, falhas, mediana, média, desvio, p95, p99, mínimo e máximo', () => {
  const resumo = resumir([100, 200, 300, 400, 500], 2);
  assert.deepEqual(
    [resumo.n, resumo.falhas, resumo.mediana, resumo.media, resumo.p95, resumo.p99, resumo.minimo, resumo.maximo],
    [5, 2, 300, 300, 500, 500, 100, 500],
  );
  proximo(resumo.desvioPadrao, Math.sqrt(25000));
});

test('amostra vazia, não numérica ou percentil fora da faixa falham cedo', () => {
  for (const ruim of [[], undefined, [1, Number.NaN], [1, 'dois'], [Infinity]]) {
    assert.throws(() => resumir(ruim), RangeError, JSON.stringify(ruim));
  }
  assert.throws(() => percentil([1, 2, 3], 0), RangeError);
  assert.throws(() => percentil([1, 2, 3], 101), RangeError);
});

// ---------------------------------------------------------------------------------------------- ferramenta de latência

const { medir, montarMarkdown, carimboParaNomeDeArquivo, lerRepeticoes, montarEntrada, REPETICOES_DE_AQUECIMENTO } = require('../scripts/latencia');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');

/** Cliente falso: aceita o cadastro (202) e passa a ANCORADO na segunda consulta; opcionalmente recusa algumas repetições. */
function clienteFalso({ recusarAPartirDe = Infinity } = {}) {
  const chamadas = [];
  let cadastros = 0;
  const consultas = new Map();
  return {
    chamadas,
    async chamar(metodo, caminho, corpo) {
      chamadas.push([metodo, caminho]);
      if (caminho === '/api/processos') return { status: 200, corpo: { processos: [{ id: '7' }] } };
      if (metodo === 'POST') {
        cadastros += 1;
        if (cadastros >= recusarAPartirDe) return { status: 409, corpo: { codigo: 'LACRE_EM_USO' } };
        assert.match(corpo.lacre, /^MED-[0-9a-f]{8}-\d+$/);
        return { status: 202, corpo: { vestigio: { id: String(cadastros) } } };
      }
      const vezes = (consultas.get(caminho) ?? 0) + 1;
      consultas.set(caminho, vezes);
      return { status: 200, corpo: { vestigio: { ancoragem: vezes >= 2 ? 'ANCORADO' : 'PENDENTE' } } };
    },
  };
}

test('medir descarta o aquecimento, mede N repetições e resume resposta 202 e ancoragem', async () => {
  const cliente = clienteFalso();
  const progresso = [];
  const resultados = await medir({ cliente, repeticoesMedidas: 4, aoProgredir: (p) => progresso.push(p) });
  assert.equal(progresso.length, REPETICOES_DE_AQUECIMENTO + 4);
  assert.equal(progresso.filter((p) => p.aquecimento).length, REPETICOES_DE_AQUECIMENTO);
  assert.deepEqual([resultados.resposta202.n, resultados.ancorado.n, resultados.ancorado.falhas], [4, 4, 0]);
  assert.ok(resultados.ancorado.mediana >= resultados.resposta202.mediana, 'ancorar leva pelo menos o tempo da resposta');
  assert.equal(cliente.chamadas.filter(([metodo]) => metodo === 'POST').length, REPETICOES_DE_AQUECIMENTO + 4);
});

test('medir conta as falhas medidas, ignora as de aquecimento e falha se nada concluir', async () => {
  const comFalhas = await medir({ cliente: clienteFalso({ recusarAPartirDe: 6 }), repeticoesMedidas: 5 });
  assert.deepEqual([comFalhas.ancorado.n, comFalhas.ancorado.falhas], [2, 3]);
  const emAquecimento = await medir({ cliente: clienteFalso({ recusarAPartirDe: 2 }), repeticoesMedidas: 1 }).catch((erro) => erro);
  assert.match(emAquecimento.message, /Nenhuma repetição concluiu/);
});

test('montarEntrada gera lacre único e hashVestigio que a API aceitaria', () => {
  const a = montarEntrada({ processoId: '1', identificadorDaRodada: 'abcd1234', indice: 1 });
  const b = montarEntrada({ processoId: '1', identificadorDaRodada: 'abcd1234', indice: 2 });
  assert.notEqual(a.lacre, b.lacre);
  assert.equal(a.hashVestigio, calcularHashDoVestigio({ ...a, anexoSha256: null }));
});

test('N vem de --n, depois do ambiente, com padrão 30; valor inválido é recusado', () => {
  assert.equal(lerRepeticoes([], {}), 30);
  assert.equal(lerRepeticoes(['--n', '50'], { CCTCC_MEDICAO_N: '10' }), 50);
  assert.equal(lerRepeticoes([], { CCTCC_MEDICAO_N: '12' }), 12);
  for (const ruim of ['0', '-1', '2.5', 'abc']) assert.throws(() => lerRepeticoes(['--n', ruim], {}), /inteiro positivo/);
});

test('o Markdown traz as duas métricas, as colunas pedidas e o ambiente, sem nenhuma senha', () => {
  const resumo = resumir([100, 200, 300], 1);
  const texto = montarMarkdown({
    iniciadoEm: '2026-11-25T10:00:00.000Z',
    configuracao: { repeticoesMedidas: 3, repeticoesDeAquecimento: 3, intervaloDaConsultaMs: 50 },
    ambiente: {
      cpu: { modelo: 'CPU de teste', nucleos: 8 }, memoriaGiB: 16, sistema: 'Linux', node: 'v22', docker: 'Docker 29', fabric: '3.1.5',
      fabricCa: '1.5.12', batchTimeout: '2s', commit: 'abc123', arvoreLimpa: false,
    },
    resultados: { resposta202: resumo, ancorado: resumo },
  });
  for (const trecho of ['Resposta HTTP 202', 'Até ficar ANCORADO', 'Mediana', 'p95', 'p99', 'Desvio-padrão', 'BatchTimeout do orderer: 2s', '3.1.5', 'não commitadas']) {
    assert.ok(texto.includes(trecho), trecho);
  }
  assert.match(carimboParaNomeDeArquivo(new Date(2026, 10, 25, 9, 8, 7)), /^20261125-090807$/);
});
