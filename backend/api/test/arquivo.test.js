// Autoria: Lucas Barros Mota (2026)
// T-06 no backend: GET /api/arquivo (RF26 a RF28). Inventário do Armazenado, busca por hash do vestígio ou do anexo,
// procedimento, responsável e categoria; paginação com teto; permissão por perfil; parâmetros ligados (nada concatenado).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { entradaDe, cadastrar } = require('../suporte-teste/cenarioDeVestigios');
const { comElenco, executar, ler, receberNaCentral } = require('../suporte-teste/elencoDeCustodia');
const { ACOES_POR_PERFIL } = require('../src/domain/permissoes');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');

const CONTEUDO_DO_ANEXO = Buffer.from('foto sintética do vestígio');
const SHA_DO_ANEXO = crypto.createHash('sha256').update(CONTEUDO_DO_ANEXO).digest('hex');

async function cadastrarArmazenado({ api, elenco }, extras = {}) {
  const { cookies } = elenco;
  const entrada = entradaDe(extras);
  const { vestigio } = (await cadastrar(api, cookies.coletor, entrada)).corpo;
  await api.drenar();
  await receberNaCentral({ api, elenco }, vestigio.id, entrada.lacre);
  await executar(api, cookies.central, vestigio.id, { tipo: 'armazenar' });
  return { id: vestigio.id, hash: calcularHashDoVestigio({ ...entrada, anexoSha256: entrada.anexo?.sha256 }) };
}

const buscar = (api, cookie, consulta = '') => api.chamar('GET', `/api/arquivo${consulta}`, { cookie });

test('inventário: só o Armazenado, mais recente primeiro, sem o número do lacre, com categorias para o filtro', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    const primeiro = await cadastrarArmazenado({ api, elenco });
    const naoArmazenado = (await cadastrar(api, cookies.coletor, entradaDe({ lacre: 'LAC-OUTRO' }))).corpo.vestigio.id;
    await api.drenar();

    const resposta = await buscar(api, cookies.perito);
    assert.equal(resposta.status, 200, resposta.texto);
    assert.deepEqual(resposta.corpo.itens.map((v) => v.id), [primeiro.id]);
    assert.notEqual(naoArmazenado, primeiro.id);
    const [item] = resposta.corpo.itens;
    assert.deepEqual([item.estado, item.categoria, item.hashVestigio, item.simulado], ['Armazenado', 'APARELHO_CELULAR', primeiro.hash, false]);
    assert.ok(!('lacre' in item));
    assert.ok(!resposta.texto.includes('LAC-SEGREDO'), 'o número do lacre não sai pelo arquivo');
    assert.deepEqual([resposta.corpo.total, resposta.corpo.pagina, resposta.corpo.limite], [1, 1, 20]);
    assert.ok(resposta.corpo.categorias.some((c) => c.codigo === 'ARMA' && c.rotulo === 'Arma'));
  });
});

test('filtros: hash do vestígio, hash do anexo, procedimento (número ou nome), responsável e categoria', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    assert.equal((await api.chamar('PUT', `/api/anexos/${SHA_DO_ANEXO}`, { bruto: CONTEUDO_DO_ANEXO, tipo: 'application/octet-stream', cookie: cookies.coletor })).status, 201);
    const anexo = { nome: 'foto.jpg', tamanho: CONTEUDO_DO_ANEXO.length, sha256: SHA_DO_ANEXO };
    const comAnexo = await cadastrarArmazenado({ api, elenco }, { anexo, lacre: 'LAC-FOTO' });
    const arma = await cadastrarArmazenado({ api, elenco }, { tipo: 'Arma', atributos: {}, processoId: '2', lacre: 'LAC-ARMA' });

    const ids = async (consulta) => (await buscar(api, cookies.administrador, consulta)).corpo.itens.map((v) => v.id);
    assert.deepEqual(await ids(''), [arma.id, comAnexo.id]);
    assert.deepEqual(await ids(`?hash=${comAnexo.hash}`), [comAnexo.id]);
    assert.deepEqual(await ids(`?hash=${SHA_DO_ANEXO.toUpperCase()}`), [comAnexo.id], 'o hash é normalizado para minúsculas');
    assert.deepEqual(await ids(`?hash=${SHA_DO_ANEXO}`), [comAnexo.id]);
    assert.deepEqual(await ids(`?hash=${'e'.repeat(64)}`), []);
    assert.deepEqual(await ids('?procedimento=SINTETICO-0002'), [arma.id], 'pelo número do procedimento (R-02)');
    assert.deepEqual(await ids('?procedimento=sintetico-0002'), [arma.id], 'sem diferenciar caixa');
    assert.deepEqual(await ids(`?procedimento=${encodeURIComponent('jatobá')}`), [arma.id], 'pelo nome da operação, sem diferenciar caixa');
    assert.deepEqual(await ids('?categoria=ARMA'), [arma.id]);
    assert.deepEqual(await ids('?responsavel=carlos'), [arma.id, comAnexo.id]);
    assert.deepEqual(await ids('?responsavel=ninguem'), []);
    assert.deepEqual(await ids('?categoria=ARMA&procedimento=SINTETICO-0001'), [], 'filtros se combinam (E)');
    const resposta = await buscar(api, cookies.administrador, `?hash=${comAnexo.hash}`);
    assert.deepEqual(resposta.corpo.itens[0].anexo, anexo);
    assert.deepEqual(resposta.corpo.itens[0].atributos, { tipoAparelho: 'Smartphone', marca: 'Marca Sintética', imei1: 'IMEI-SINTETICO-0001' }, 'o inventário traz as características do tipo');
    assert.equal((await ler(api, cookies.administrador, comAnexo.id)).estado, 'Armazenado');
  });
});

test('paginação: página e limite, total correto, teto de 100 e valores inválidos são 400', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    for (let i = 1; i <= 3; i += 1) await cadastrarArmazenado({ api, elenco }, { lacre: `LAC-PAG-${i}` });
    const pagina = async (consulta) => (await buscar(api, cookies.externo, consulta)).corpo;
    const primeira = await pagina('?limite=2&pagina=1');
    const segunda = await pagina('?limite=2&pagina=2');
    assert.deepEqual([primeira.itens.length, segunda.itens.length, primeira.total, segunda.total], [2, 1, 3, 3]);
    assert.equal(new Set([...primeira.itens, ...segunda.itens].map((v) => v.id)).size, 3);
    assert.deepEqual((await pagina('?pagina=9')).itens, []);
    for (const invalido of ['?limite=101', '?limite=0', '?pagina=0', '?pagina=abc', '?limite=-1', '?limite=1.5', `?hash=${'z'.repeat(64)}`, '?hash=abc', '?categoria=NAO_EXISTE', `?procedimento=${'x'.repeat(81)}`]) {
      const resposta = await buscar(api, cookies.externo, invalido);
      assert.deepEqual([resposta.status, resposta.corpo.codigo], [400, 'REQUISICAO_INVALIDA'], invalido);
    }
    assert.equal((await buscar(api, cookies.externo, '?responsavel[]=a&responsavel[]=b')).status, 400, 'parâmetro repetido não vira array');
  });
});

test('permissão: só os perfis com consultarArquivo (como policy.js); sem sessão é 401', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    assert.equal((await buscar(api, undefined)).status, 401);
    const perfis = { administrador: 'ADMIN', central: 'CUSTODIA', perito: 'PERITO', externo: 'EXTERNO', coletor: 'COLETOR' };
    for (const [papel, perfil] of Object.entries(perfis)) {
      const resposta = await buscar(api, cookies[papel]);
      assert.equal(resposta.status, ACOES_POR_PERFIL.consultarArquivo.includes(perfil) ? 200 : 403, papel);
    }
  });
});

test('SQL com parâmetros ligados: texto malicioso é tratado como dado e curingas não casam tudo', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies } = elenco;
    await cadastrarArmazenado({ api, elenco });
    for (const texto of ["' OR '1'='1", '%', '_', '\\', '"; DROP TABLE vestigio; --']) {
      const resposta = await buscar(api, cookies.administrador, `?procedimento=${encodeURIComponent(texto)}&responsavel=${encodeURIComponent(texto)}&rotulo=${encodeURIComponent(texto)}`);
      assert.equal(resposta.status, 200);
      assert.equal(resposta.corpo.total, 0, `texto: ${texto}`);
    }
    const fonte = fs.readFileSync(path.join(__dirname, '..', 'src', 'infra', 'filtrosDeVestigio.js'), 'utf8');
    // Única interpolação permitida: a lista de marcadores `?` do IN (estados); o valor de cada filtro é sempre parâmetro ligado.
    const semMarcadores = fonte.replace("${filtros.estados.map(() => '?').join(', ')}", '');
    assert.ok(!/\$\{[^}]*filtros\.[^}]*\}/.test(semMarcadores), 'filtros nunca entram na string SQL');
  });
});

test('as categorias do mock do frontend são as do banco (migrations 003, 006 e 011)', async () => {
  const { CATEGORIA_DO_TIPO } = await import('../../../frontend/src/lib/domain/vestigio.js');
  const sql = ['003_seed_dominio.sql', '006_cadastro_de_vestigio.sql', '011_atributos_do_vestigio.sql'].map((nome) => fs.readFileSync(path.join(__dirname, '..', 'migrations', nome), 'utf8')).join('\n');
  for (const [descricao, codigo] of Object.entries(CATEGORIA_DO_TIPO)) {
    assert.ok((sql.includes(`('${codigo}',`) || sql.includes(`'${codigo}' AS categoria`) || sql.includes(`UNION ALL SELECT '${codigo}',`)) && sql.includes(`'${descricao}'`), `${descricao} -> ${codigo}`);
  }
});
