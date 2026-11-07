// Autoria: Lucas Barros Mota (2026)
// Fluxos ponta a ponta do adaptador mock (sem navegador: armazenamento cai para memória).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as api from './mockAdapter.js';
import { SENHA_DEMO } from './seeds.js';
import { limparSessao } from '../stores/session.js';
import { dadosAncoraveis } from '../domain/vestigio.js';
import { sha256DeObjeto } from '../crypto/hash.js';
import { ESTADOS as E } from '../domain/estados.js';

api.configurarLatencia(0);

beforeEach(async () => {
  limparSessao();
  await api.reiniciarDemonstracao();
});

const entrar = (login) => api.login({ login, senha: SENHA_DEMO });

async function cadastrarComoColetor(lacre = 'LAC-9001') {
  await entrar('coletor');
  const dados = { processoId: 'proc-ipe', tipo: 'Celular', descricao: 'Aparelho de teste', lacre, anexo: null };
  const hashVestigio = await sha256DeObjeto(dadosAncoraveis(dados));
  return api.cadastrarVestigio({ ...dados, hashVestigio });
}

test('login com credenciais erradas falha com mensagem genérica', async () => {
  await assert.rejects(api.login({ login: 'coletor', senha: 'x' }), /Usuário ou senha inválidos/);
  await assert.rejects(api.login({ login: 'naoexiste', senha: SENHA_DEMO }), /Usuário ou senha inválidos/);
});

test('seeds trazem 5 vestígios, todos simulados, com 5 perfis distintos', async () => {
  const vestigios = await api.listarVestigios();
  assert.equal(vestigios.length, 5);
  assert.ok(vestigios.every((v) => v.simulado === true));
  assert.equal(new Set((await api.listarUsuarios()).map((u) => u.perfil)).size, 5);
  assert.ok((await api.listarUsuarios()).every((u) => !('senha' in u)));
});

test('cadastro gera evento #1, rótulos únicos e hash válido', async () => {
  const antes = (await api.listarVestigios()).length;
  const novo = await cadastrarComoColetor();
  const todos = await api.listarVestigios();
  assert.equal(todos.length, antes + 1);
  assert.equal(new Set(todos.map((v) => v.rotuloRE)).size, todos.length);
  const linha = await api.linhaDoTempo(novo.id);
  assert.equal(linha.length, 1);
  assert.equal(linha[0].seq, 1);
  assert.equal(novo.estado, E.COLETADO);
  assert.equal((await api.verificarIntegridade(novo.id)).integro, true);
});

test('cadastro rejeita hash que não confere e lacre duplicado', async () => {
  await entrar('coletor');
  const dados = { processoId: 'proc-ipe', tipo: 'Celular', descricao: 'x', lacre: 'LAC-9002' };
  await assert.rejects(api.cadastrarVestigio({ ...dados, hashVestigio: 'f'.repeat(64) }), /hash informado/);
  await cadastrarComoColetor('LAC-9003');
  await assert.rejects(cadastrarComoColetor('LAC-9003'), /lacre/);
});

test('perito não pode cadastrar (perfil sem permissão)', async () => {
  await entrar('perito');
  await assert.rejects(api.cadastrarVestigio({ processoId: 'proc-ipe', tipo: 'a', descricao: 'b', lacre: 'c', hashVestigio: 'x' }), /permissão/);
});

test('transferir e receber com lacre correto leva a Recebido', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.EM_TRANSPORTE);
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'lac-9001' });
  const depois = await api.obterVestigio(v.id);
  assert.equal(depois.estado, E.RECEBIDO);
  assert.equal(depois.responsavelId, 'u-central');
});

test('RN21: lacre divergente leva a CustodiaComprometida e fica registrado', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-0000' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.CUSTODIA_COMPROMETIDA);
  const ultimo = (await api.linhaDoTempo(v.id)).at(-1);
  assert.equal(ultimo.detalhes.lacreEsperado, 'LAC-9001');
  assert.equal(ultimo.detalhes.lacreInformado, 'LAC-0000');
});

test('RN19: recusa exige justificativa e devolve ao estado e responsável anteriores', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', justificativa: '  ' }), /justificativa/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', justificativa: 'Embalagem violada na chegada.' });
  const depois = await api.obterVestigio(v.id);
  assert.equal(depois.estado, E.COLETADO);
  assert.equal(depois.responsavelId, 'u-coletor');
  assert.equal(depois.transferencia, null);
});

test('D2: a Central transfere o vestígio já Recebido ao Perito e a recusa devolve a Recebido, não a Coletado', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  assert.equal((await api.obterVestigio(v.id)).transferencia.estadoAnterior, E.RECEBIDO);
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', justificativa: 'Sem requisição de perícia.' });
  const depois = await api.obterVestigio(v.id);
  assert.equal(depois.estado, E.RECEBIDO);
  assert.equal(depois.responsavelId, 'u-central');
});

test('D2: o Perito devolve o vestígio Periciado à Central, que o armazena', async () => {
  await entrar('perito');
  const emPericia = (await api.listarVestigios()).find((v) => v.estado === E.EM_PERICIA);
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'emitirLaudo', conclusao: 'Sem indícios de violação.' });
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'receber', lacreInformado: emPericia.lacre });
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'armazenar' });
  assert.equal((await api.obterVestigio(emPericia.id)).estado, E.ARMAZENADO);
});

test('RN16: o autor da transferência não recebe o próprio envio; destino precisa ser diferente', async () => {
  const v = await cadastrarComoColetor();
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-coletor' }), /diferente da origem/);
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-admin' }), /perfil de recebimento/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' }), /permissão/);
});

test('transição inválida é rejeitada e não altera o estado', async () => {
  const v = await cadastrarComoColetor();
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'armazenar' }), /permissão/);
  await entrar('central');
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'iniciarPericia' }), /permissão/);
  assert.equal((await api.obterVestigio(v.id)).estado, E.COLETADO);
});

test('só o perito emite laudo', async () => {
  await entrar('perito');
  const emPericia = (await api.listarVestigios()).find((v) => v.estado === E.EM_PERICIA);
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'emitirLaudo', conclusao: 'Sem indícios de violação.' });
  assert.equal((await api.obterVestigio(emPericia.id)).estado, E.PERICIADO);
});

const ANEXO_DA_DECISAO = { nome: 'decisao.pdf', tamanho: 12, sha256: 'd'.repeat(64) };
const pedido = (armazenado, extras = {}) => ({ vestigioId: armazenado.id, tipo: 'solicitarDestinacao', tipoDestinacao: 'DESCARTE', anexo: ANEXO_DA_DECISAO, ...extras });
const armazenadoDaCentral = async () => (await api.listarVestigios()).find((v) => v.estado === E.ARMAZENADO);

test('D3: a Central solicita com a decisão judicial e Admin ou Externo aprovam; o vestígio permanece registrado (RN11)', async () => {
  await entrar('central');
  const armazenado = await armazenadoDaCentral();
  await api.registrarEvento(pedido(armazenado, { observacao: 'Ofício sintético 1/2026' }));
  let atual = await api.obterVestigio(armazenado.id);
  assert.equal(atual.estado, E.ARMAZENADO, 'solicitar não muda o estado');
  assert.deepEqual([atual.destinacao.situacao, atual.destinacao.tipo, atual.destinacao.solicitanteId, atual.destinacao.anexo], ['SOLICITADA', 'DESCARTE', 'u-central', ANEXO_DA_DECISAO]);
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'aprovarDestinacao' }), /permissão/);
  await assert.rejects(api.registrarEvento(pedido(armazenado)), /aguardando resposta/);

  await entrar('externo');
  await api.registrarEvento({ vestigioId: armazenado.id, tipo: 'aprovarDestinacao' });
  atual = await api.obterVestigio(armazenado.id);
  assert.deepEqual([atual.estado, atual.destinacao.situacao], [E.DESCARTADO, 'APROVADA']);
  assert.ok((await api.listarVestigios()).some((v) => v.id === armazenado.id), 'vestígio permanece registrado');
  const linha = await api.linhaDoTempo(armazenado.id);
  assert.deepEqual(linha.slice(-2).map((e) => [e.tipo, e.para]), [['solicitarDestinacao', E.ARMAZENADO], ['aprovarDestinacao', E.DESCARTADO]]);
  assert.equal((await api.verificarIntegridade(armazenado.id)).integro, true);
});

test('D3: quem não tem a permissão não solicita nem aprova; recusa limpa a pendência e permite nova solicitação', async () => {
  await entrar('admin');
  const armazenado = await armazenadoDaCentral();
  await assert.rejects(api.registrarEvento(pedido(armazenado)), /permissão/);
  await entrar('perito');
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'aprovarDestinacao' }), /permissão/);

  await entrar('central');
  await assert.rejects(api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'INCINERAR' })), /descarte ou restituição/);
  await assert.rejects(api.registrarEvento(pedido(armazenado, { anexo: null })), /decisão judicial/);
  await api.registrarEvento(pedido(armazenado));
  await entrar('admin');
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'recusarDestinacao', justificativa: 'curta' }), /justificativa/);
  await api.registrarEvento({ vestigioId: armazenado.id, tipo: 'recusarDestinacao', justificativa: 'A decisão não cita este material.' });
  const atual = await api.obterVestigio(armazenado.id);
  assert.deepEqual([atual.estado, atual.destinacao], [E.ARMAZENADO, null]);
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'aprovarDestinacao' }), /aguardando resposta/);

  await entrar('central');
  await api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'RESTITUICAO' }));
  assert.equal((await api.obterVestigio(armazenado.id)).destinacao.tipo, 'RESTITUICAO');
});

test('D3/RN16: quem solicitou não responde à própria solicitação, mesmo com a permissão (regra do núcleo do mock)', async () => {
  const { aplicarEvento } = await import('./mockCore.js');
  await entrar('central');
  const armazenado = await armazenadoDaCentral();
  const baseEmMemoria = { db: { vestigios: [{ ...armazenado, destinacao: { situacao: 'SOLICITADA', solicitanteId: 'u-externo', tipo: 'DESCARTE', anexo: ANEXO_DA_DECISAO } }], eventos: {}, usuarios: [], processos: [] }, ledger: { [armazenado.id]: { eventos: [] } } };
  const externo = { id: 'u-externo', nome: 'Elisa', perfil: 'externo' };
  await assert.rejects(aplicarEvento(baseEmMemoria, { vestigioId: armazenado.id, tipo: 'aprovarDestinacao' }, externo, '2026-10-10T10:00:00.000Z'), /RN16/);
});

test('T-06: o arquivo lista só o Armazenado, filtra por hash, processo, responsável e categoria, e rotula tudo como simulado', async () => {
  await entrar('perito');
  const tudo = await api.consultarArquivo({});
  assert.ok(tudo.itens.length >= 1 && tudo.itens.every((v) => v.estado === E.ARMAZENADO && v.simulado === true));
  assert.equal(tudo.total, tudo.itens.length);
  const [item] = tudo.itens;
  assert.deepEqual((await api.consultarArquivo({ hash: item.hashVestigio })).itens.map((v) => v.id), [item.id]);
  assert.deepEqual((await api.consultarArquivo({ hash: item.anexo.sha256 })).itens.map((v) => v.id), [item.id]);
  assert.equal((await api.consultarArquivo({ hash: 'e'.repeat(64) })).total, 0);
  assert.equal((await api.consultarArquivo({ processo: item.pseudonimo.toUpperCase() })).total >= 1, true);
  assert.equal((await api.consultarArquivo({ responsavel: item.responsavelNome.slice(0, 5) })).total >= 1, true);
  assert.equal((await api.consultarArquivo({ categoria: item.categoria })).total >= 1, true);
  assert.equal((await api.consultarArquivo({ categoria: 'ARMA' })).total, 0);
  assert.ok(tudo.categorias.some((c) => c.codigo === 'MATERIAL_BIOLOGICO'));
  await entrar('coletor');
  await assert.rejects(api.consultarArquivo({}), /permissão/);
});

test('simular adulteração do banco torna a verificação Divergente; o hash registrado permanece', async () => {
  await entrar('admin');
  const [v] = await api.listarVestigios();
  const antes = await api.verificarIntegridade(v.id);
  assert.equal(antes.integro, true);
  await api.simularAdulteracao(v.id);
  const depois = await api.verificarIntegridade(v.id);
  assert.equal(depois.integro, false);
  assert.equal(depois.hashRegistrado, antes.hashRegistrado);
  assert.notEqual(depois.hashRecalculado, depois.hashRegistrado);
});

test('seeds têm todas as linhas do tempo íntegras', async () => {
  for (const v of await api.listarVestigios()) {
    assert.equal((await api.verificarIntegridade(v.id)).integro, true, v.id);
  }
});

test('reiniciar demonstração restaura os seeds', async () => {
  await cadastrarComoColetor();
  await api.reiniciarDemonstracao();
  assert.equal((await api.listarVestigios()).length, 5);
});

test('admin cria usuário; outros perfis não', async () => {
  await entrar('coletor');
  await assert.rejects(api.criarUsuario({ nome: 'X', login: 'x', senha: 'y', perfil: 'perito' }), /administrador/);
  await entrar('admin');
  const criado = await api.criarUsuario({ nome: 'Novo Perito', login: 'perito2', senha: 'demo', perfil: 'perito' });
  assert.equal('senha' in criado, false);
  await assert.rejects(api.criarUsuario({ nome: 'Dup', login: 'perito2', senha: 'demo', perfil: 'perito' }), /em uso/);
});

test('destinatários: quem pode receber, sem o usuário logado (T-05 não depende de listar usuários)', async () => {
  await entrar('coletor');
  assert.deepEqual((await api.listarDestinatarios()).map((u) => u.login).sort(), ['central', 'perito']);
  await entrar('central');
  const doCentral = await api.listarDestinatarios();
  assert.deepEqual(doCentral.map((u) => u.login), ['perito']);
  assert.ok(doCentral.every((u) => !('senha' in u)));
});
