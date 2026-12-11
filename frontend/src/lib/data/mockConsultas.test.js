// Autoria: Lucas Barros Mota (2026)
// Consultas paginadas do mock pelo adaptador: mesma semântica e mesmo formato da API (contrato em backend/contracts/consultas.json).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as api from './mockAdapter.js';
import { SENHA_DEMO, PROCESSOS_SEED, numeroCnj } from './seeds.js';
import { limparSessao } from '../stores/session.js';
import { dadosAncoraveis } from '../domain/vestigio.js';
import { sha256DeObjeto } from '../crypto/hash.js';
import { ESTADOS as E } from '../domain/estados.js';
import { ESTADOS_CONHECIDOS } from '../domain/consultas.js';

api.configurarLatencia(0);

beforeEach(async () => {
  limparSessao();
  await api.reiniciarDemonstracao();
});

const entrar = (login) => api.login({ login, senha: SENHA_DEMO });
const achar = async (filtros) => (await api.pesquisarVestigios(filtros)).vestigios;
const rotulos = async (filtros) => (await achar(filtros)).map((v) => v.rotuloRE);

async function cadastrarComoColetor(lacre = 'LAC-9001') {
  await entrar('coletor');
  const dados = { processoId: 'proc-ipe', tipo: 'Celular', descricao: 'Aparelho de teste', lacre, localColeta: 'Sala 3', dataHoraColeta: '2026-10-01T10:00:00.000Z', anexo: null };
  return api.cadastrarVestigio({ ...dados, hashVestigio: await sha256DeObjeto(dadosAncoraveis(dados)) });
}

test('seeds: números de procedimento coerentes (CNJ do TJPA com dígitos verificadores; IPL no inquérito) e nome da operação à parte', () => {
  const [ipe, jatoba, buriti, aroeira] = PROCESSOS_SEED;
  for (const processo of [ipe, jatoba, buriti]) {
    assert.equal(processo.tipo, 'PROCESSO');
    assert.match(processo.numero, /^90000\d\d-\d{2}\.2026\.8\.14\.0001$/);
    const [sequencial, digitos, ano, justica, tribunal, origem] = processo.numero.split(/[-.]/);
    assert.equal(Number(BigInt(`${sequencial}${ano}${justica}${tribunal}${origem}${digitos}`) % 97n), 1, `módulo 97 do CNJ: ${processo.numero}`);
  }
  assert.deepEqual([aroeira.tipo, aroeira.numero], ['INQUERITO', 'IPL 90001/2026.000123']);
  assert.deepEqual(PROCESSOS_SEED.map((p) => p.nomeOperacao), ['Caso Ipê', 'Caso Jatobá', 'Caso Buriti', 'Caso Aroeira']);
  assert.ok(PROCESSOS_SEED.every((p) => !('pseudonimo' in p)));
  for (const [sequencial, origem] of [[1, 1], [9000099, 123], [1234567, 9999]]) {
    const [n, dd, ano, j, tr, oooo] = numeroCnj(sequencial, 2026, origem).split(/[-.]/);
    assert.equal(Number(BigInt(`${n}${ano}${j}${tr}${oooo}${dd}`) % 97n), 1, `${sequencial}/${origem}`);
  }
});

test('o vestígio traz o procedimento (número, nome, tipo), o nome do responsável, a marca de não conformidade e os nomes da remessa; nunca pseudonimo', async () => {
  await entrar('admin');
  const vestigios = await achar({ limite: 100 });
  assert.equal(vestigios.length, 7);
  for (const v of vestigios) {
    assert.ok(v.procedimentoNumero && v.procedimentoNome && v.procedimentoTipo, v.id);
    assert.equal(typeof v.responsavelNome, 'string');
    assert.equal(v.custodiaComprometida, false);
    assert.ok(!('pseudonimo' in v));
  }
  const emTransito = vestigios.find((v) => v.estado === E.EM_TRANSPORTE);
  assert.deepEqual([emTransito.transferencia.origemNome, emTransito.transferencia.destinoNome], ['Clara Coletora', 'Carlos da Central']);
  assert.equal((await api.obterVestigio(emTransito.id)).transferencia.destinoNome, 'Carlos da Central', 'o detalhe traz os mesmos campos');
});

test('R-01: RE exato (maiúsculas ou não) e por trecho; procedimento por número ou nome da operação', async () => {
  await entrar('central');
  const [primeiro] = await achar({});
  assert.deepEqual(await rotulos({ rotulo: primeiro.rotuloRE }), [primeiro.rotuloRE]);
  assert.deepEqual(await rotulos({ rotulo: primeiro.rotuloRE.toLowerCase() }), [primeiro.rotuloRE]);
  assert.deepEqual(await rotulos({ rotulo: primeiro.rotuloRE.slice(-4) }), [primeiro.rotuloRE], 'trecho: só o número sequencial');
  assert.equal((await api.pesquisarVestigios({ rotulo: 'RE-2026-9999' })).total, 0);
  assert.equal((await api.pesquisarVestigios({ procedimento: '2026' })).total, 7, 'pelo número do procedimento');
  assert.equal((await api.pesquisarVestigios({ procedimento: 'ipê' })).total, 3, 'pelo nome da operação');
  assert.equal((await api.pesquisarVestigios({ procedimento: 'IPL 90001' })).total, 1, 'o inquérito tem um vestígio');
});

test('paginação, ordenação e total: a página não limita o total; desempate por cadastro', async () => {
  await entrar('central');
  const pagina = await api.pesquisarVestigios({ limite: 3, ordenarPor: 'estado', direcao: 'desc' });
  assert.deepEqual([pagina.vestigios.length, pagina.total, pagina.pagina, pagina.limite], [3, 7, 1, 3]);
  const estados = pagina.vestigios.map((v) => v.estado);
  assert.deepEqual(estados, [...estados].sort((a, b) => b.localeCompare(a)));
  const ultima = await api.pesquisarVestigios({ limite: 3, pagina: 3 });
  assert.equal(ultima.vestigios.length, 1);
  const alem = await api.pesquisarVestigios({ limite: 3, pagina: 4 });
  assert.deepEqual([alem.vestigios, alem.total], [[], 7]);
  await assert.rejects(api.pesquisarVestigios({ limite: 101 }), /inválido: limite/);
  await assert.rejects(api.pesquisarVestigios({ estado: 'Voando' }), /inválido: estado/);
});

test('RN22: o escopo de vínculo vale para a contagem e a página (a defesa só conta o que vê)', async () => {
  await entrar('defesa');
  const resposta = await api.pesquisarVestigios({ limite: 2 });
  assert.deepEqual([resposta.total, resposta.vestigios.length], [3, 2]);
  assert.ok((await achar({ limite: 100 })).every((v) => v.processoId === 'proc-ipe'));
  assert.equal((await api.pesquisarVestigios({ procedimento: 'Jatobá' })).total, 0, 'a busca não revela o que está fora do vínculo');
  assert.deepEqual((await api.pesquisarProcessos({})).processos.map((p) => p.id), ['proc-ipe']);
  assert.equal((await api.consultarArquivo({})).total, 1);
});

test('Arquivo: só o Armazenado, com rótulo, procedimento, lacre e coleta; mais recente primeiro por padrão; itens com procedimentoNumero/Tipo/Nome', async () => {
  await entrar('central');
  const tudo = await api.consultarArquivo({});
  assert.ok(tudo.itens.every((v) => v.estado === E.ARMAZENADO && !('pseudonimo' in v)));
  assert.ok(tudo.itens.every((v) => v.procedimentoNumero && v.procedimentoTipo && v.procedimentoNome));
  const ids = tudo.itens.map((v) => v.id);
  assert.deepEqual(ids, [...ids].sort().reverse());
  const [item] = tudo.itens;
  assert.deepEqual((await api.consultarArquivo({ rotulo: item.rotuloRE.toLowerCase() })).itens.map((v) => v.id), [item.id]);
  const registrado = (await api.obterVestigio(item.id)).lacre;
  assert.deepEqual((await api.consultarArquivo({ lacre: registrado })).itens.map((v) => v.id), [item.id]);
  assert.equal((await api.consultarArquivo({ lacre: registrado.slice(0, -1) })).total, 0, 'lacre exato');
  assert.equal((await api.consultarArquivo({ coletaDe: '2999-01-01T00:00:00.000Z' })).total, 0);
  assert.equal((await api.consultarArquivo({ coletaAte: '2999-01-01T00:00:00.000Z' })).total, tudo.total);
  await assert.rejects(api.consultarArquivo({ estado: 'Coletado' }), /desconhecido: estado/);
});

test('Painel: agregados por estado nos 9 estados e pendências do perfil contadas pelos filtros do contrato', async () => {
  await entrar('central');
  const painel = await api.obterPainel();
  assert.deepEqual(Object.keys(painel.porEstado), ESTADOS_CONHECIDOS);
  assert.equal(Object.values(painel.porEstado).reduce((a, b) => a + b, 0), 7);
  assert.deepEqual([painel.comprometidos, painel.procedimentosVisiveis], [0, 4]);
  assert.deepEqual(painel.pendencias.map((p) => p.codigo), ['EM_TRANSITO_PARA_MIM', 'PRONTOS_PARA_ARMAZENAR', 'DESTINACOES_PARA_EXECUTAR', 'COLETADOS_PARA_TRANSFERIR']);
  const quantidade = (codigo) => painel.pendencias.find((p) => p.codigo === codigo).quantidade;
  assert.equal(quantidade('EM_TRANSITO_PARA_MIM'), 1);
  assert.equal(quantidade('DESTINACOES_PARA_EXECUTAR'), 1, 'a devolução determinada pelo Delegado no seed');
  assert.equal(quantidade('COLETADOS_PARA_TRANSFERIR'), 0);
  assert.ok(painel.pendencias.every((p) => p.caminho.startsWith('/')));

  await entrar('coletor');
  assert.equal((await api.obterPainel()).pendencias.find((p) => p.codigo === 'COLETADOS_PARA_TRANSFERIR').quantidade, 1);
  await entrar('defesa');
  const daDefesa = await api.obterPainel();
  assert.deepEqual([daDefesa.procedimentosVisiveis, Object.values(daDefesa.porEstado).reduce((a, b) => a + b, 0)], [1, 3]);
  assert.deepEqual(daDefesa.pendencias.map((p) => p.codigo), ['CUSTODIA_COMPROMETIDA']);
  await entrar('mp');
  assert.deepEqual((await api.obterPainel()).pendencias.map((p) => p.codigo), ['CUSTODIA_COMPROMETIDA', 'COLETADOS_PARA_TRANSFERIR']);
});

test('R-06: a marca persiste por CC -> EmPericia -> Periciado -> remessa -> recebimento (volta a CC) e o Perito vê o item como aguardando perícia', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-0000' });
  assert.deepEqual([(await api.obterVestigio(v.id)).estado, (await api.obterVestigio(v.id)).custodiaComprometida], [E.CUSTODIA_COMPROMETIDA, true]);
  const painel = await api.obterPainel();
  assert.equal(painel.pendencias.find((p) => p.codigo === 'AGUARDANDO_PERICIA').quantidade, 2, 'o item comprometido e o que já está em perícia no seed');

  await api.registrarEvento({ vestigioId: v.id, tipo: 'iniciarPericia', justificativa: 'Exame do aparelho comprometido.' });
  assert.deepEqual([(await api.obterVestigio(v.id)).estado, (await api.obterVestigio(v.id)).custodiaComprometida], [E.EM_PERICIA, true], 'a marca sobrevive à mudança de estado');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: { nome: 'l.pdf', tamanho: 10, sha256: 'a'.repeat(64) } });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'resselar', novoLacre: 'LAC-9500' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9500' });
  const depois = await api.obterVestigio(v.id);
  assert.deepEqual([depois.estado, depois.custodiaComprometida], [E.CUSTODIA_COMPROMETIDA, true], 'lacre conferido, mas a marca mantém CC');
  assert.equal((await api.pesquisarVestigios({ comprometida: '1' })).total, 1);
  assert.equal((await api.obterPainel()).comprometidos, 1);
  assert.equal((await api.verificarIntegridade(v.id)).integro, true);
  assert.equal((await api.pesquisarVestigios({ estado: E.CUSTODIA_COMPROMETIDA })).total, 1);
});

test('R-06: a perícia só parte de Recebido ou CustodiaComprometida; Armazenado e Periciado seguem fechados (P-08)', async () => {
  await entrar('perito');
  const [armazenado] = await achar({ estado: E.ARMAZENADO });
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'iniciarPericia', justificativa: 'Tentativa de nova perícia.' }), /permissão|responsável|Transição inválida/);
});

test('movimentações: remessas criadas, recebidas e recusadas com nomes, do mais recente ao mais antigo; busca por rótulo', async () => {
  await entrar('central');
  const todas = await api.listarMovimentacoes({});
  assert.ok(todas.total >= 4);
  assert.ok(todas.movimentacoes.every((m) => ['transferir', 'receber', 'recusar'].includes(m.tipo) && m.autorNome && m.confirmado === true));
  const datas = todas.movimentacoes.map((m) => m.em);
  assert.deepEqual(datas, [...datas].sort().reverse());
  const transferencia = todas.movimentacoes.find((m) => m.tipo === 'transferir' && m.origemNome === 'Clara Coletora');
  assert.deepEqual([transferencia.origemNome, transferencia.destinoNome], ['Clara Coletora', 'Carlos da Central']);
  const recebimento = todas.movimentacoes.find((m) => m.tipo === 'receber');
  assert.deepEqual([recebimento.destinoNome, recebimento.lacreConferido], ['Carlos da Central', true]);
  assert.ok(!('rotuloRC' in recebimento) && !('ordem' in recebimento), 'campos internos não vazam');
  const um = todas.movimentacoes[0];
  assert.ok((await api.listarMovimentacoes({ rotulo: um.rotuloRE.toLowerCase() })).movimentacoes.every((m) => m.rotuloRE === um.rotuloRE));
  assert.equal((await api.listarMovimentacoes({ limite: 2 })).movimentacoes.length, 2);
  await entrar('defesa');
  assert.ok((await api.listarMovimentacoes({})).total < todas.total, 'o escopo de vínculo vale para as movimentações');
});

test('R-03: só o administrador pesquisa usuários; texto (nome ou login), perfil, cargo, instituição e situação; sem senha', async () => {
  await entrar('central');
  await assert.rejects(api.pesquisarUsuarios({}), /permissão/);
  await entrar('admin');
  const todos = await api.pesquisarUsuarios({});
  assert.deepEqual([todos.total, todos.usuarios.length], [8, 8]);
  assert.ok(todos.usuarios.every((u) => !('senha' in u) && u.situacao === 'ATIVO'));
  assert.deepEqual((await api.pesquisarUsuarios({ texto: 'defesa' })).usuarios.map((u) => u.login), ['defesa']);
  assert.deepEqual((await api.pesquisarUsuarios({ instituicao: 'DPE' })).usuarios.map((u) => u.login), ['defesa']);
  assert.deepEqual((await api.pesquisarUsuarios({ cargo: 'DELEGADO' })).usuarios.map((u) => u.login), ['delegado']);
  assert.equal((await api.pesquisarUsuarios({ perfil: 'externo' })).total, 3);
  assert.equal((await api.pesquisarUsuarios({ situacao: 'REVOGADO' })).total, 0);
  assert.equal((await api.pesquisarUsuarios({ limite: 3, pagina: 3 })).usuarios.length, 2);
  const nomes = todos.usuarios.map((u) => u.nome);
  assert.deepEqual(nomes, [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')));
});

test('R-07: "Seus vínculos": vigentes e vencidos do próprio usuário, a contagem só dos vigentes; vazio para quem não é sujeito a vínculo', async () => {
  await entrar('central');
  assert.deepEqual(await api.listarMeusVinculos(), { sujeitoAVinculo: false, vinculos: [] });
  await entrar('defesa');
  const { sujeitoAVinculo, vinculos } = await api.listarMeusVinculos();
  assert.equal(sujeitoAVinculo, true);
  assert.deepEqual(vinculos.map((v) => [v.processo.id, v.processo.nomeOperacao, v.situacao, v.vestigios, v.validaAte]), [['proc-ipe', 'Caso Ipê', 'VIGENTE', 3, null]]);
  assert.deepEqual(Object.keys(vinculos[0].processo).sort(), ['id', 'nomeOperacao', 'numero', 'tipo']);

  const documento = { tipo: 'PORTARIA', numero: '9/2026', nome: 'portaria.pdf', tamanho: 10, sha256: 'a'.repeat(64) };
  await entrar('admin');
  const curto = await api.concederVinculo({ usuarioId: 'u-defesa', processoId: 'proc-jatoba', documento, validaAte: new Date(Date.now() + 50).toISOString() });
  await entrar('defesa');
  assert.equal((await api.listarMeusVinculos()).vinculos.find((v) => v.processo.id === 'proc-jatoba').situacao, 'VIGENTE');
  await new Promise((resolver) => { setTimeout(resolver, 80); });
  const vencido = (await api.listarMeusVinculos()).vinculos.find((v) => v.processo.id === 'proc-jatoba');
  assert.deepEqual([vencido.situacao, vencido.vestigios, vencido.validaAte], ['VENCIDO', null, curto.validaAte]);
  await entrar('admin');
  await api.revogarVinculo({ usuarioId: 'u-defesa', vinculoId: curto.id });
  await entrar('defesa');
  assert.ok(!(await api.listarMeusVinculos()).vinculos.some((v) => v.processo.id === 'proc-jatoba'), 'o revogado não aparece');
});

test('administrador: os 4 procedimentos e os 8 usuários da semente, cada um identificado por "número · tipo" e login', async () => {
  await entrar('admin');
  const { processos, total } = await api.pesquisarProcessos({});
  assert.equal(total, 4);
  assert.ok(processos.every((p) => p.numero && p.tipo));
  assert.equal((await api.pesquisarUsuarios({})).total, 8);
});
