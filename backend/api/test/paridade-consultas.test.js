// Autoria: Lucas Barros Mota (2026)
// Paridade das consultas paginadas: o contrato único (backend/contracts/consultas.json) contra as constantes da API (domain/consultas.js,
// domain/pendencias.js, cargos.js) e as pendências do Painel contra as do frontend (frontend/src/lib/policy.js). O frontend faz a comparação dele
// com o mesmo arquivo; estes testes impedem que a API e o contrato divirjam.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const consultas = require('../../contracts/consultas.json');
const {
  PAGINACAO, TEXTO_MAXIMO, PADRAO_DE_ROTULO_EXATO, ESTADOS, DIRECOES, VESTIGIOS, ARQUIVO, MOVIMENTACOES, PROCESSOS, USUARIOS, SITUACOES_DO_VINCULO,
  ENTIDADES_DE_AUDITORIA,
} = require('../src/domain/consultas');
const { PENDENCIAS_POR_PERFIL, pendenciasDoUsuario } = require('../src/domain/pendencias');
const { CODIGOS_DE_CARGO, CODIGOS_DE_INSTITUICAO } = require('../src/domain/cargos');
const { ESTADOS_DO_VESTIGIO } = require('../src/domain/estadosDoVestigio');
const { perfilParaFrontend } = require('../src/domain/perfis');
const { COLUNA_DA_ORDENACAO } = require('../src/infra/filtrosDeVestigio');

const lista = (valores) => [...valores];

/** Chaves repetidas dentro de um MESMO objeto JSON (o JSON.parse ficaria com a última e esconderia uma edição concorrente). */
function chavesRepetidas(texto) {
  const repetidas = [];
  const objetos = []; // pilha: Set de chaves de cada objeto aberto, ou null para um array
  let i = 0;
  const proximoSignificativo = (de) => { let j = de; while (/\s/.test(texto[j])) j += 1; return texto[j]; };
  while (i < texto.length) {
    const c = texto[i];
    if (c === '"') {
      let fim = i + 1;
      while (texto[fim] !== '"') fim += texto[fim] === '\\' ? 2 : 1;
      if (objetos.at(-1) && proximoSignificativo(fim + 1) === ':') {
        const chave = texto.slice(i + 1, fim);
        if (objetos.at(-1).has(chave)) repetidas.push(chave);
        objetos.at(-1).add(chave);
      }
      i = fim + 1;
    } else {
      if (c === '{') objetos.push(new Set());
      else if (c === '[') objetos.push(null);
      else if (c === '}' || c === ']') objetos.pop();
      i += 1;
    }
  }
  return repetidas;
}

test('consultas.json não tem chaves repetidas', () => {
  const texto = fs.readFileSync(path.join(__dirname, '..', '..', 'contracts', 'consultas.json'), 'utf8');
  assert.deepEqual(chavesRepetidas(texto), []);
  assert.deepEqual(chavesRepetidas('{"a":1,"b":{"a":2,"a":3},"c":[{"a":1},{"a":1}]}'), ['a'], 'o detector acusa só a repetição no mesmo objeto');
});

test('paginação, tamanho de texto, estados, direções e o padrão do RE exato são os do contrato', () => {
  assert.deepEqual(PAGINACAO, consultas.paginacao);
  assert.equal(TEXTO_MAXIMO, consultas.textoMaximo);
  assert.deepEqual(lista(ESTADOS), consultas.estados);
  assert.deepEqual(lista(Object.values(ESTADOS_DO_VESTIGIO)), consultas.estados);
  assert.deepEqual(lista(DIRECOES), consultas.vestigios.direcao);
  assert.equal(PADRAO_DE_ROTULO_EXATO.source, consultas.rotulo.padraoExato);
  assert.equal(PADRAO_DE_ROTULO_EXATO.flags.includes('i'), consultas.rotulo.semDiferenciarMaiusculas);
});

test('listagem de vestígios: parâmetros, ordenações, padrões e valores fixos do contrato', () => {
  const contrato = consultas.vestigios;
  assert.deepEqual(lista(VESTIGIOS.parametros), contrato.parametros);
  assert.deepEqual(lista(VESTIGIOS.ordenarPor), contrato.ordenarPor);
  assert.deepEqual([VESTIGIOS.ordenarPorPadrao, VESTIGIOS.direcaoPadrao], [contrato.ordenarPorPadrao, contrato.direcaoPadrao]);
  assert.deepEqual(lista(VESTIGIOS.destinacao), contrato.destinacao);
  assert.deepEqual(lista(VESTIGIOS.comprometida), contrato.comprometida);
  assert.equal(contrato.desempate, 'v.id');
  assert.deepEqual(Object.keys(COLUNA_DA_ORDENACAO).sort(), [...contrato.ordenarPor].sort(), 'o repositório ordena por todas as colunas do contrato');
});

test('Arquivo, movimentações, procedimentos, usuários, vínculos e Painel: os mesmos parâmetros, tipos e entidades do contrato', () => {
  assert.deepEqual(
    { ordenarPor: lista(ARQUIVO.ordenarPor), parametros: lista(ARQUIVO.parametros), ordenarPorPadrao: ARQUIVO.ordenarPorPadrao, direcaoPadrao: ARQUIVO.direcaoPadrao, estadoFixo: ARQUIVO.estadoFixo },
    consultas.arquivo,
  );
  assert.deepEqual(lista(MOVIMENTACOES.parametros), consultas.movimentacoes.parametros);
  assert.deepEqual(lista(MOVIMENTACOES.tipos), consultas.movimentacoes.tipos);
  assert.deepEqual(MOVIMENTACOES.eventos.map((evento) => evento.replace('VESTIGIO_', '')), consultas.movimentacoes.eventos, 'a consulta lê os eventos de remessa da outbox');
  assert.deepEqual(lista(PROCESSOS.parametros), consultas.processos.parametros);
  assert.deepEqual(lista(PROCESSOS.tipos), consultas.processos.tipos);
  assert.deepEqual(lista(USUARIOS.parametros), consultas.usuarios.parametros);
  assert.deepEqual(lista(USUARIOS.situacoes), consultas.usuarios.situacoes);
  assert.deepEqual(lista(CODIGOS_DE_CARGO), consultas.usuarios.cargos);
  assert.deepEqual(lista(CODIGOS_DE_INSTITUICAO), consultas.usuarios.instituicoes);
  assert.deepEqual(Object.values(SITUACOES_DO_VINCULO), consultas.meusVinculos.situacoes);
  assert.equal(ENTIDADES_DE_AUDITORIA.painel, consultas.painel.entidadeDeAuditoria);
  assert.deepEqual(['porEstado', 'comprometidos', 'pendencias', 'procedimentosVisiveis'], consultas.painel.chaves);
});

test('as pendências do Painel (domain/pendencias.js) são as do contrato, perfil por perfil, com os mesmos filtros', () => {
  const doContrato = Object.groupBy(consultas.painel.pendencias, (pendencia) => pendencia.perfil);
  assert.deepEqual(Object.keys(PENDENCIAS_POR_PERFIL).sort(), Object.keys(doContrato).sort());
  for (const [perfil, pendencias] of Object.entries(PENDENCIAS_POR_PERFIL)) {
    assert.deepEqual(
      pendencias.map(({ codigo, rotulo, caminho, filtros }) => ({ codigo, rotulo, caminho, filtros })),
      doContrato[perfil].map(({ codigo, rotulo, caminho, filtros }) => ({ codigo, rotulo, caminho, filtros })),
      perfil,
    );
    for (const { filtros } of pendencias) {
      for (const nome of Object.keys(filtros)) assert.ok(VESTIGIOS.parametros.includes(nome), `${perfil}: ${nome} é um filtro da listagem`);
    }
  }
});

test('as pendências do Painel da API são as do frontend (policy.js): mesmas definições e a mesma seleção por perfil e cargo', async () => {
  const { PENDENCIAS_DO_PAINEL, pendenciasDoPerfil } = await import('../../../frontend/src/lib/policy.js');
  const definicao = ({ perfil, codigo, rotulo, caminho, filtros }) => ({ perfil, codigo, rotulo, caminho, filtros });
  const daApi = Object.entries(PENDENCIAS_POR_PERFIL).flatMap(([perfil, pendencias]) => pendencias.map((pendencia) => definicao({ perfil, ...pendencia })));
  assert.deepEqual(daApi, PENDENCIAS_DO_PAINEL.map(definicao), 'a tabela do frontend é a da API');

  const casos = [
    { perfilCodigo: 'COLETOR' }, { perfilCodigo: 'COLETOR', cargo: 'DELEGADO' }, { perfilCodigo: 'CUSTODIA' }, { perfilCodigo: 'PERITO' }, { perfilCodigo: 'ADMIN' },
    { perfilCodigo: 'EXTERNO', cargo: 'JUIZ' }, { perfilCodigo: 'EXTERNO', cargo: 'MINISTERIO_PUBLICO' }, { perfilCodigo: 'EXTERNO', cargo: 'ADVOGADO' },
  ];
  for (const usuario of casos) {
    const codigos = pendenciasDoUsuario(usuario).map(({ codigo, rotulo }) => `${codigo}:${rotulo}`);
    const doNavegador = pendenciasDoPerfil({ perfil: perfilParaFrontend(usuario.perfilCodigo), cargo: usuario.cargo }).map(({ codigo, rotulo }) => `${codigo}:${rotulo}`);
    assert.deepEqual(codigos, doNavegador, `${usuario.perfilCodigo}/${usuario.cargo ?? '-'}`);
  }
});
