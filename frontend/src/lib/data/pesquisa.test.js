// Autoria: Lucas Barros Mota (2026)
// Semântica das consultas do mock (a mesma da API paginada): rótulo exato ou por trecho, filtros, ordenação com desempate,
// paginação e curingas. As linhas são sintéticas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pesquisarVestigiosNaLista, vestigiosQueCasam, pesquisarProcedimentos, pesquisarUsuariosNaLista, pesquisarMovimentacoesNaLista, casaComRotulo,
} from './pesquisa.js';

const vestigio = (n, extra = {}) => ({
  id: `v-${String(n).padStart(3, '0')}`, rotuloRE: `RE-2026-${String(n).padStart(4, '0')}`, rotuloRC: `RC-2026-00${(n % 3) + 1}`, processoId: `p${n % 3}`,
  procedimentoNumero: `900000${n % 3}-01.2026.8.14.0001`, procedimentoNome: `Caso ${['Ipê', 'Jatobá', 'Buriti'][n % 3]}`, estado: 'Armazenado', tipo: 'Documento',
  responsavelId: 'u-central', responsavelNome: 'Carlos da Central', lacre: `LAC-${1000 + n}`, lacreVigente: `LAC-${1000 + n}`,
  dataHoraColeta: `2026-10-${String(n).padStart(2, '0')}T10:00:00.000Z`, custodiaComprometida: false, transferencia: null, destinacao: null, ...extra,
});
const LISTA = Array.from({ length: 12 }, (_, i) => vestigio(i + 1));
const hashDe = (id) => id.replace(/\D/g, '').padStart(64, 'a');
const contexto = { usuarioId: 'u-central', hashesDoVestigio: (v) => [hashDe(v.id), v.anexo?.sha256].filter(Boolean) };
const ids = (resultado) => resultado.itens.map((v) => v.id);
const buscar = (parametros, regras) => pesquisarVestigiosNaLista(LISTA, parametros, contexto, regras);

test('R-01: RE completo é busca exata e não diferencia maiúsculas; outro texto é trecho em RE e RC', () => {
  assert.deepEqual(ids(buscar({ rotulo: 'RE-2026-0012' })), ['v-012'], 'exata: 0012 não casa com 0001 nem traz trechos');
  assert.deepEqual(ids(buscar({ rotulo: 're-2026-0012' })), ['v-012']);
  assert.deepEqual(ids(buscar({ rotulo: '0012' })), ['v-012'], 'trecho');
  assert.deepEqual(ids(buscar({ rotulo: 'RE-2026-001' })), ['v-010', 'v-011', 'v-012'], 'sem o formato completo do RE: trecho');
  assert.equal(buscar({ rotulo: 'RC-2026-002' }).total, 4, 'trecho no RC');
  assert.equal(casaComRotulo(vestigio(7), 'RE-2026-0070'), false);
  assert.equal(casaComRotulo(vestigio(7), 'RE-2026-00007'), false, 'o RE exato exige igualdade, não prefixo');
});

test('R-01: procedimento por número ou por nome da operação, sem diferenciar maiúsculas', () => {
  assert.equal(buscar({ procedimento: '2026' }).total, 12);
  assert.equal(buscar({ procedimento: '9000001' }).total, 4);
  assert.equal(buscar({ procedimento: 'JATOBÁ' }).total, 4);
});

test('curingas % e _ do LIKE são texto comum', () => {
  assert.equal(buscar({ procedimento: '%' }).total, 0);
  assert.equal(buscar({ rotulo: '_' }).total, 0);
  assert.equal(buscar({ responsavel: 'Carlos%' }).total, 0);
});

test('filtros: estado (lista), categoria, hash (do vestígio ou do anexo), lacre exato, coleta de/até inclusivos, processoId', () => {
  const lista = [vestigio(1, { estado: 'Coletado' }), vestigio(2, { estado: 'Recebido' }), vestigio(3, { anexo: { sha256: 'b'.repeat(64) } })];
  const consulta = (parametros) => ids(pesquisarVestigiosNaLista(lista, parametros, contexto));
  assert.deepEqual(consulta({ estado: 'Coletado,Recebido' }), ['v-001', 'v-002']);
  assert.deepEqual(consulta({ hash: 'b'.repeat(64) }), ['v-003']);
  assert.deepEqual(consulta({ hash: hashDe('v-001') }), ['v-001']);
  assert.deepEqual(consulta({ lacre: 'lac-1002' }), ['v-002'], 'igual, sem diferenciar caixa');
  assert.deepEqual(consulta({ lacre: 'LAC-100' }), [], 'lacre é exato, não trecho');
  assert.deepEqual(consulta({ coletaDe: '2026-10-02T10:00:00.000Z', coletaAte: '2026-10-02T10:00:00.000Z' }), ['v-002']);
  assert.deepEqual(consulta({ processoId: 'p1' }), ['v-001']);
  assert.deepEqual(consulta({ categoria: 'DOCUMENTO' }), ['v-001', 'v-002', 'v-003']);
  assert.deepEqual(consulta({ categoria: 'DROGA' }), []);
  assert.throws(() => consulta({ hash: 'curto' }), /inválido: hash/);
  assert.throws(() => consulta({ coletaDe: 'ontem' }), /inválido: coletaDe/);
  // Paridade com a API: hash em maiúsculas vale; o instante precisa ser ISO UTC com Z e uma data real.
  assert.deepEqual(consulta({ hash: 'B'.repeat(64) }), ['v-003'], 'a API põe o hash em minúsculas');
  assert.throws(() => consulta({ coletaDe: '2026-10-02' }), /inválido: coletaDe/, 'só data: a API recusa');
  assert.throws(() => consulta({ coletaDe: '2026-10-02T10:00' }), /inválido: coletaDe/, 'sem fuso: a API recusa');
  assert.throws(() => consulta({ coletaAte: '2026-02-31T10:00:00Z' }), /inválido: coletaAte/, 'data inexistente');
  assert.doesNotThrow(() => consulta({ coletaDe: '2026-10-02T10:00:00Z' }));
});

test('filtros do Painel: custodiante e transitoPara resolvem "eu" pelo contexto; destinação DETERMINADA/NENHUMA; comprometida', () => {
  const lista = [
    vestigio(1, { responsavelId: 'outra' }),
    vestigio(2, { estado: 'EmTransporte', transferencia: { destinoId: 'u-central' } }),
    vestigio(3, { estado: 'EmTransporte', transferencia: { destinoId: 'outra' } }),
    vestigio(4, { destinacao: { situacao: 'DETERMINADA' } }),
    vestigio(5, { custodiaComprometida: true }),
    vestigio(6, { destinacao: { situacao: 'EXECUTADA' } }),
  ];
  const consulta = (parametros) => ids(pesquisarVestigiosNaLista(lista, parametros, contexto));
  assert.deepEqual(consulta({ custodiante: 'eu' }), ['v-002', 'v-003', 'v-004', 'v-005', 'v-006']);
  assert.deepEqual(consulta({ transitoPara: 'eu' }), ['v-002']);
  assert.deepEqual(consulta({ destinacao: 'DETERMINADA' }), ['v-004']);
  assert.deepEqual(consulta({ destinacao: 'NENHUMA' }), ['v-001', 'v-002', 'v-003', 'v-005'], 'a executada também é uma destinação');
  assert.deepEqual(consulta({ comprometida: '1' }), ['v-005']);
  assert.equal(vestigiosQueCasam(lista, { estado: 'EmTransporte' }, contexto).length, 2);
});

test('ordenação: por rótulo usa a ordem de cadastro (não a alfabética), desempate por id, direção e coluna', () => {
  const lista = [vestigio(2, { estado: 'B' }), vestigio(10, { estado: 'A' }), vestigio(1, { estado: 'B' })];
  const consulta = (parametros) => ids(pesquisarVestigiosNaLista(lista, parametros, contexto));
  assert.deepEqual(consulta({ ordenarPor: 'rotulo' }), ['v-001', 'v-002', 'v-010']);
  assert.deepEqual(consulta({ ordenarPor: 'rotulo', direcao: 'desc' }), ['v-010', 'v-002', 'v-001']);
  assert.deepEqual(consulta({}), ['v-001', 'v-002', 'v-010'], 'padrão: cadastro, crescente');
  assert.deepEqual(consulta({ ordenarPor: 'estado' }), ['v-010', 'v-001', 'v-002'], 'empate no estado B: desempate por id crescente');
  assert.deepEqual(consulta({ ordenarPor: 'estado', direcao: 'desc' }), ['v-001', 'v-002', 'v-010'], 'o desempate continua crescente');
  assert.deepEqual(consulta({ ordenarPor: 'coleta', direcao: 'desc' }), ['v-010', 'v-002', 'v-001']);
});

test('paginação: total independe da página; página além da última é vazia com o total; limite e página ecoados', () => {
  const primeira = buscar({ limite: '5' });
  assert.deepEqual([primeira.itens.length, primeira.total, primeira.pagina, primeira.limite], [5, 12, 1, 5]);
  assert.deepEqual(ids(buscar({ limite: '5', pagina: '3' })), ['v-011', 'v-012']);
  const alem = buscar({ limite: '5', pagina: '9' });
  assert.deepEqual([alem.itens, alem.total, alem.pagina], [[], 12, 9]);
  assert.equal(buscar({}).limite, 20);
});

test('Arquivo: estado fixo, ordenação padrão do mais recente e conjunto reduzido de parâmetros', () => {
  const lista = [vestigio(1, { estado: 'Coletado' }), vestigio(2), vestigio(3)];
  const regras = { estadoFixo: 'Armazenado', direcaoPadrao: 'desc', permitidos: ['pagina', 'limite', 'ordenarPor', 'direcao', 'rotulo'] };
  assert.deepEqual(ids(pesquisarVestigiosNaLista(lista, {}, contexto, regras)), ['v-003', 'v-002']);
  assert.throws(() => pesquisarVestigiosNaLista(lista, { estado: 'Coletado' }, contexto, regras), /inválido: estado/);
});

test('procedimentos: por número ou nome, tipo, ordenados por número e paginados', () => {
  const procedimentos = [
    { id: 'b', numero: '9000002', tipo: 'PROCESSO', nomeOperacao: 'Caso Jatobá' },
    { id: 'a', numero: '9000001', tipo: 'PROCESSO', nomeOperacao: 'Caso Ipê' },
    { id: 'c', numero: 'IPL 90001/2026.000123', tipo: 'INQUERITO', nomeOperacao: 'Caso Aroeira' },
  ];
  assert.deepEqual(pesquisarProcedimentos(procedimentos, {}).itens.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(pesquisarProcedimentos(procedimentos, { texto: 'ipl' }).itens.map((p) => p.id), ['c']);
  assert.deepEqual(pesquisarProcedimentos(procedimentos, { texto: 'JATOBA' }).itens.map((p) => p.id), [], 'o acento conta nos procedimentos (como no LIKE com a collation do número e do nome)');
  assert.deepEqual(pesquisarProcedimentos(procedimentos, { tipo: 'INQUERITO' }).itens.map((p) => p.id), ['c']);
  assert.equal(pesquisarProcedimentos(procedimentos, { limite: '2', pagina: '2' }).itens.length, 1);
});

test('usuários (R-03): nome ou login sem acento nem caixa, perfil, cargo, instituição e situação; ordenados por nome', () => {
  const usuarios = [
    { id: '3', nome: 'Davi da Defesa', login: 'demo.defesa-dpe', perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'DPE', situacao: 'ATIVO' },
    { id: '1', nome: 'Ângela Admin', login: 'admin', perfil: 'administrador', situacao: 'ATIVO' },
    { id: '2', nome: 'Davi da OAB', login: 'demo.defesa-oab', perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'OAB', situacao: 'REVOGADO' },
  ];
  const consulta = (parametros) => pesquisarUsuariosNaLista(usuarios, parametros).itens.map((u) => u.id);
  assert.deepEqual(consulta({}), ['1', '3', '2']);
  assert.deepEqual(consulta({ texto: 'dpe' }), ['3']);
  assert.deepEqual(consulta({ texto: 'angela' }), ['1'], 'sem acento');
  assert.deepEqual(consulta({ instituicao: 'DPE' }), ['3']);
  assert.deepEqual(consulta({ cargo: 'ADVOGADO', situacao: 'REVOGADO' }), ['2']);
  assert.deepEqual(consulta({ perfil: 'administrador' }), ['1']);
});

test('movimentações: mais recentes primeiro e busca por rótulo com a mesma regra', () => {
  const linhas = [
    { id: 'a', rotuloRE: 'RE-2026-0001', rotuloRC: 'RC-2026-001', em: '2026-10-01T10:00:00.000Z', ordem: 0 },
    { id: 'b', rotuloRE: 'RE-2026-0002', rotuloRC: 'RC-2026-001', em: '2026-10-03T10:00:00.000Z', ordem: 1 },
    { id: 'c', rotuloRE: 'RE-2026-0001', rotuloRC: 'RC-2026-001', em: '2026-10-02T10:00:00.000Z', ordem: 2 },
  ];
  assert.deepEqual(pesquisarMovimentacoesNaLista(linhas, {}).itens.map((m) => m.id), ['b', 'c', 'a']);
  assert.deepEqual(pesquisarMovimentacoesNaLista(linhas, { rotulo: 'RE-2026-0001' }).itens.map((m) => m.id), ['c', 'a']);
  assert.equal(pesquisarMovimentacoesNaLista(linhas, { rotulo: 'RC-2026' }).total, 3);
});
