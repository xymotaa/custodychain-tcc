// Autoria: Lucas Barros Mota (2026)
// Paridade das consultas paginadas com o contrato congelado (backend/contracts/consultas.json): constantes do frontend,
// pendências do Painel, estados e parâmetros aceitos pelo mock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONSULTAS, ESTADOS_CONHECIDOS, ehRotuloExato } from './consultas.js';
import { PENDENCIAS_DO_PAINEL } from '../policy.js';
import { ESTADOS } from './estados.js';
import { pesquisarVestigiosNaLista, pesquisarProcedimentos, pesquisarUsuariosNaLista, pesquisarMovimentacoesNaLista } from '../data/pesquisa.js';

const contrato = JSON.parse(readFileSync(new URL('../../../../backend/contracts/consultas.json', import.meta.url), 'utf8'));
const CONTEXTO = { usuarioId: 'u', hashesDoVestigio: () => [] };

test('as constantes do frontend são as do contrato, seção por seção', () => {
  for (const secao of ['paginacao', 'textoMaximo', 'rotulo', 'vestigios', 'arquivo', 'movimentacoes', 'processos', 'usuarios', 'meusVinculos', 'procedimento']) {
    assert.deepEqual(JSON.parse(JSON.stringify(CONSULTAS[secao])), contrato[secao], secao);
  }
});

test('os 9 estados do contrato são os de estados.js', () => {
  assert.deepEqual([...ESTADOS_CONHECIDOS], contrato.estados);
  assert.deepEqual(Object.values(ESTADOS), contrato.estados);
});

test('as pendências do Painel (policy.js) são as do contrato, na mesma ordem', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(PENDENCIAS_DO_PAINEL)), contrato.painel.pendencias);
});

test('rótulo: o formato do RE completo é busca exata, sem diferenciar maiúsculas; trecho não é', () => {
  for (const exato of ['RE-2026-0016', 're-2026-0016', ' RE-2026-12345 ']) assert.equal(ehRotuloExato(exato), true, exato);
  for (const trecho of ['0016', 'RE-2026', 'RE-2026-016', 'RC-2026-001', '2026']) assert.equal(ehRotuloExato(trecho), false, trecho);
});

test('o mock aceita todos os parâmetros do contrato e recusa o que ele não lista', () => {
  const vestigios = [];
  const exemplo = {
    pagina: '1', limite: '100', ordenarPor: 'cadastro', direcao: 'asc', rotulo: 'RE', procedimento: 'x', processoId: 'p', estado: contrato.estados.join(','),
    categoria: 'DROGA', hash: 'a'.repeat(64), responsavel: 'a', lacre: 'L', coletaDe: '2026-10-01T00:00:00.000Z', coletaAte: '2026-10-02T00:00:00.000Z',
    custodiante: 'eu', transitoPara: 'eu', destinacao: 'DETERMINADA', comprometida: '1',
  };
  assert.deepEqual(Object.keys(exemplo).sort(), [...contrato.vestigios.parametros].sort(), 'o exemplo cobre todos os parâmetros');
  assert.doesNotThrow(() => pesquisarVestigiosNaLista(vestigios, exemplo, CONTEXTO));
  assert.throws(() => pesquisarVestigiosNaLista(vestigios, { pseudonimo: 'x' }, CONTEXTO), /inválido: pseudonimo/);
  assert.throws(() => pesquisarVestigiosNaLista(vestigios, { processo: 'x' }, CONTEXTO), /inválido: processo/);
});

test('o mock aceita cada ordenação, direção, estado e enumeração do contrato', () => {
  for (const ordenarPor of contrato.vestigios.ordenarPor) for (const direcao of contrato.vestigios.direcao) {
    assert.doesNotThrow(() => pesquisarVestigiosNaLista([], { ordenarPor, direcao }, CONTEXTO), `${ordenarPor} ${direcao}`);
  }
  for (const estado of contrato.estados) assert.doesNotThrow(() => pesquisarVestigiosNaLista([], { estado }, CONTEXTO), estado);
  for (const chave of ['custodiante', 'transitoPara', 'destinacao', 'comprometida']) {
    for (const valor of contrato.vestigios[chave]) assert.doesNotThrow(() => pesquisarVestigiosNaLista([], { [chave]: valor }, CONTEXTO), `${chave}=${valor}`);
    assert.throws(() => pesquisarVestigiosNaLista([], { [chave]: 'qualquer-outro' }, CONTEXTO), new RegExp(`inválido: ${chave}`));
  }
  for (const ordenarPor of contrato.vestigios.ordenarPor.filter((o) => !contrato.arquivo.ordenarPor.includes(o))) {
    assert.throws(() => pesquisarVestigiosNaLista([], { ordenarPor }, CONTEXTO, { ordenaveis: contrato.arquivo.ordenarPor }), /inválido: ordenarPor/, `arquivo não ordena por ${ordenarPor}`);
  }
  assert.throws(() => pesquisarVestigiosNaLista([], { estado: 'Inexistente' }, CONTEXTO), /inválido: estado/);
});

test('limites do contrato: página 1..100000, limite 1..100 e texto até 80 caracteres', () => {
  const { paginacao, textoMaximo } = contrato;
  const consulta = (parametros) => () => pesquisarVestigiosNaLista([], parametros, CONTEXTO);
  assert.doesNotThrow(consulta({ pagina: String(paginacao.paginaMaxima), limite: String(paginacao.limiteMaximo) }));
  assert.doesNotThrow(consulta({ pagina: String(paginacao.paginaMinima), limite: String(paginacao.limiteMinimo) }));
  for (const [nome, valor] of [['pagina', paginacao.paginaMinima - 1], ['pagina', paginacao.paginaMaxima + 1], ['limite', paginacao.limiteMinimo - 1], ['limite', paginacao.limiteMaximo + 1]]) {
    assert.throws(consulta({ [nome]: String(valor) }), new RegExp(`inválido: ${nome}`), `${nome}=${valor}`);
  }
  assert.throws(consulta({ pagina: '1.5' }), /inválido: pagina/);
  assert.throws(consulta({ pagina: 'abc' }), /inválido: pagina/);
  assert.doesNotThrow(consulta({ rotulo: 'a'.repeat(textoMaximo) }));
  assert.throws(consulta({ rotulo: 'a'.repeat(textoMaximo + 1) }), /inválido: rotulo/);
  assert.equal(pesquisarVestigiosNaLista([], {}, CONTEXTO).limite, paginacao.limitePadrao);
});

test('processos, usuários e movimentações: parâmetros e enumerações do contrato', () => {
  for (const nome of contrato.processos.parametros.filter((n) => !['pagina', 'limite'].includes(n))) {
    assert.doesNotThrow(() => pesquisarProcedimentos([], { [nome]: nome === 'tipo' ? contrato.processos.tipos[0] : 'x' }), nome);
  }
  assert.throws(() => pesquisarProcedimentos([], { tipo: 'BO' }), /inválido: tipo/, 'o BO não é tipo de procedimento (depende do Rodrigo)');
  assert.throws(() => pesquisarProcedimentos([], { estado: 'x' }), /inválido: estado/);
  for (const situacao of contrato.usuarios.situacoes) assert.doesNotThrow(() => pesquisarUsuariosNaLista([], { situacao }), situacao);
  for (const cargo of contrato.usuarios.cargos) assert.doesNotThrow(() => pesquisarUsuariosNaLista([], { cargo }), cargo);
  for (const instituicao of contrato.usuarios.instituicoes) assert.doesNotThrow(() => pesquisarUsuariosNaLista([], { instituicao }), instituicao);
  assert.throws(() => pesquisarUsuariosNaLista([], { situacao: 'EXCLUIDO' }), /inválido: situacao/);
  assert.throws(() => pesquisarMovimentacoesNaLista([], { estado: 'x' }), /inválido: estado/);
});
