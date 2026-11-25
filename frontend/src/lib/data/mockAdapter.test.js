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
import { construirSeeds } from './seeds.js';
import { verificar } from './mockCore.js';

api.configurarLatencia(0);

beforeEach(async () => {
  limparSessao();
  await api.reiniciarDemonstracao();
});

const COLETA = { localColeta: 'Sala 3', dataHoraColeta: '2026-10-01T10:00:00.000Z' };
const entrar = (login) => api.login({ login, senha: SENHA_DEMO });

async function cadastrarComoColetor(lacre = 'LAC-9001') {
  await entrar('coletor');
  const dados = { processoId: 'proc-ipe', tipo: 'Celular', descricao: 'Aparelho de teste', lacre, ...COLETA, anexo: null };
  const hashVestigio = await sha256DeObjeto(dadosAncoraveis(dados));
  return api.cadastrarVestigio({ ...dados, hashVestigio });
}

test('login com credenciais erradas falha com mensagem genérica', async () => {
  await assert.rejects(api.login({ login: 'coletor', senha: 'x' }), /Usuário ou senha inválidos/);
  await assert.rejects(api.login({ login: 'naoexiste', senha: SENHA_DEMO }), /Usuário ou senha inválidos/);
});

test('seeds trazem 6 vestígios, todos simulados, com 5 perfis distintos', async () => {
  const vestigios = await api.listarVestigios();
  assert.equal(vestigios.length, 6);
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
  const dados = { processoId: 'proc-ipe', tipo: 'Celular', descricao: 'x', lacre: 'LAC-9002', ...COLETA };
  await assert.rejects(api.cadastrarVestigio({ ...dados, hashVestigio: 'f'.repeat(64) }), /hash informado/);
  await cadastrarComoColetor('LAC-9003');
  await assert.rejects(cadastrarComoColetor('LAC-9003'), /lacre/);
});

test('L1: o cadastro exige local e instante da coleta (não futuro) e os inclui no hash', async () => {
  await entrar('coletor');
  const base = { processoId: 'proc-ipe', tipo: 'Celular', descricao: 'x', lacre: 'LAC-9004', ...COLETA, anexo: null };
  const hashVestigio = await sha256DeObjeto(dadosAncoraveis(base));
  await assert.rejects(api.cadastrarVestigio({ ...base, localColeta: '  ', hashVestigio }), /local da coleta/);
  const futura = { ...base, dataHoraColeta: '2999-01-01T00:00:00.000Z' };
  await assert.rejects(api.cadastrarVestigio({ ...futura, hashVestigio: await sha256DeObjeto(dadosAncoraveis(futura)) }), /sem data futura/);
  await assert.rejects(api.cadastrarVestigio({ ...base, localColeta: 'Outro local', hashVestigio }), /hash informado/);
  const criado = await api.cadastrarVestigio({ ...base, hashVestigio });
  assert.equal(criado.localColeta, 'Sala 3');
  assert.equal(criado.dataHoraColeta, '2026-10-01T10:00:00.000Z');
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

test('S1: remessa seguinte com lacre conferido não restaura a custódia comprometida', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-0000' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.CUSTODIA_COMPROMETIDA);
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
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'resselar', novoLacre: 'LAC-1004-R' }); // R1: o laudo não reseala
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'receber', lacreInformado: 'LAC-1004-R' });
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
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'recusarDestinacao', justificativa: 'A decisão não cita este material.' }), /permissão/);
  await entrar('externo');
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
  const externo = { id: 'u-externo', nome: 'Elisa', perfil: 'externo', cargo: 'JUIZ' };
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
  assert.equal((await api.listarVestigios()).length, 6);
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

test('RN05/DP-7: o laudo é versionado sem sobrescrever; nova versão com o vestígio Periciado; só quem verifica lê', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'iniciarPericia', justificativa: 'Exame do aparelho recebido.' });
  assert.deepEqual((await api.listarLaudos(v.id)).laudos, []);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', conclusao: 'Primeira conclusão.' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', conclusao: 'Conclusão retificada.' });

  const { laudos, simulado } = await api.listarLaudos(v.id);
  assert.equal(simulado, true);
  assert.deepEqual(laudos.map((l) => [l.versao, l.conteudo, l.vigente]), [[1, 'Primeira conclusão.', false], [2, 'Conclusão retificada.', true]]);
  assert.match(laudos[0].hashLaudo, /^[0-9a-f]{64}$/);
  const vigente = (await api.obterVestigio(v.id)).laudoVigente;
  assert.deepEqual([vigente.versao, vigente.hashLaudo], [2, laudos[1].hashLaudo]);
  assert.equal((await api.obterVestigio(v.id)).estado, E.PERICIADO);

  await entrar('coletor');
  await assert.rejects(api.listarLaudos(v.id), /permissão/);
});

test('R1: iniciar a perícia rompe o lacre (justificativa obrigatória); só resselado o vestígio segue; a Central confere o lacre vigente', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'iniciarPericia', justificativa: 'curta' }), /justificativa/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'iniciarPericia', justificativa: 'Exame do conteúdo do aparelho.' });
  assert.equal((await api.obterVestigio(v.id)).lacreRompido, true);
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'resselar', novoLacre: 'LAC-9500' }), /Periciado/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', conclusao: 'Conclusão.' });

  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' }), /lacre está rompido/);
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'resselar', novoLacre: ' lac-9001 ' }), /número de lacre/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'resselar', novoLacre: 'LAC-9500' });
  const resselado = await api.obterVestigio(v.id);
  assert.deepEqual([resselado.lacreRompido, resselado.estado, resselado.lacre, resselado.lacreVigente], [false, E.PERICIADO, 'LAC-9001', 'LAC-9500']);
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'resselar', novoLacre: 'LAC-9501' }), /lacre rompido/);

  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.CUSTODIA_COMPROMETIDA, 'o lacre do cadastro já não é o vigente');
  assert.equal((await api.verificarIntegridade(v.id)).integro, true, 'o hash do vestígio continua usando o lacre do cadastro');
  const tipos = (await api.linhaDoTempo(v.id)).map((e) => e.tipo);
  assert.deepEqual(tipos.slice(-3), ['resselar', 'transferir', 'receber']);
});

test('T-08 (mock): comprovante e relatório do processo, só com pseudônimo, com txId/bloco simulados e o selo de simulado', async () => {
  await entrar('perito');
  const [primeiro] = await api.listarVestigios();
  const comprovante = await api.comprovanteDoVestigio(primeiro.id);
  assert.equal(comprovante.simulado, true);
  assert.equal(comprovante.verificacao.resultado, 'INTEGRO');
  assert.equal(comprovante.vestigio.processo, 'Caso Ipê');
  assert.ok(comprovante.eventos.every((e, i) => /^sim-[0-9a-f]{12}$/.test(e.txId) && e.bloco === i + 1 && e.integro === true));

  const relatorio = await api.relatorioDoProcesso('proc-ipe');
  assert.deepEqual([relatorio.processo.pseudonimo, relatorio.resumo.total, relatorio.resumo.integros, relatorio.simulado], ['Caso Ipê', 3, 3, true]);
  await api.simularAdulteracao(primeiro.id);
  assert.equal((await api.relatorioDoProcesso('proc-ipe')).resumo.divergentes, 1);

  await assert.rejects(api.relatorioDoProcesso('inexistente'), /Processo não encontrado/);
  await entrar('coletor');
  await assert.rejects(api.comprovanteDoVestigio(primeiro.id), /permissão/);
});

test('B2: o seed externo é juiz; outro cargo externo consulta mas não aprova nem recusa; cargo é exigido só do Externo', async () => {
  await entrar('central');
  const armazenado = await armazenadoDaCentral();
  await api.registrarEvento(pedido(armazenado));
  await entrar('admin');
  await api.criarUsuario({ nome: 'Dra. Advogada', login: 'adv', senha: 'x', perfil: 'externo', cargo: 'ADVOGADO' });
  await assert.rejects(api.criarUsuario({ nome: 'Sem Cargo', login: 'sc', senha: 'x', perfil: 'externo' }), /cargo/);
  await assert.rejects(api.criarUsuario({ nome: 'Perito Y', login: 'py', senha: 'x', perfil: 'perito', cargo: 'JUIZ' }), /cargo/);
  assert.equal((await api.listarUsuarios()).find((u) => u.login === 'externo').cargo, 'JUIZ');
  assert.equal((await api.login({ login: 'adv', senha: 'x' })).cargo, 'ADVOGADO');
  for (const comando of [{ tipo: 'aprovarDestinacao' }, { tipo: 'recusarDestinacao', justificativa: 'A decisão não cita este material.' }]) {
    await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, ...comando }), /Somente o juiz/);
  }
  assert.equal((await api.obterVestigio(armazenado.id)).destinacao.situacao, 'SOLICITADA');
});

async function emTransito(transporte) {
  await entrar('coletor');
  const { id } = await cadastrarComoColetor('LAC-TRANSP');
  await api.registrarEvento({ vestigioId: id, tipo: 'transferir', destinoId: 'u-central', ...(transporte ? { transporte } : {}) });
  await entrar('central');
  return id;
}
const SAIDA = { saidaEm: '2026-10-01T11:00:00.000Z', motorista: 'José da Silva', placa: 'abc-1d23', codigoRastreamento: 'RAST-1' };
const CHEGADA = { chegadaEm: '2026-10-01T12:00:00.000Z', condicoesAdequadas: true, houveIntercorrencia: true, descricaoIntercorrencia: ' Pneu furado ' };

test('T-04: conferirLacre só devolve o booleano, sem alterar nada, e só ao destinatário da remessa em trânsito', async () => {
  const id = await emTransito();
  const antes = JSON.stringify(await api.linhaDoTempo(id));
  assert.deepEqual(await api.conferirLacre({ vestigioId: id, lacreInformado: ' lac-transp ' }), { confere: true });
  assert.deepEqual(await api.conferirLacre({ vestigioId: id, lacreInformado: 'LAC-ERRADO' }), { confere: false });
  assert.equal(JSON.stringify(await api.linhaDoTempo(id)), antes);
  assert.equal((await api.obterVestigio(id)).estado, E.EM_TRANSPORTE);
  await assert.rejects(api.conferirLacre({ vestigioId: id, lacreInformado: '' }), /lacre/);
  await entrar('perito');
  await assert.rejects(api.conferirLacre({ vestigioId: id, lacreInformado: 'LAC-TRANSP' }), /outro responsável/);
});

test('RF13/RF14: transporte de saída e de chegada normalizados na linha do tempo; opcional e validado', async () => {
  const id = await emTransito(SAIDA);
  await api.registrarEvento({ vestigioId: id, tipo: 'receber', lacreInformado: 'LAC-TRANSP', transporte: CHEGADA });
  const [, transferir, receber] = await api.linhaDoTempo(id);
  assert.deepEqual(transferir.detalhes.transporte, { ...SAIDA, placa: 'ABC1D23' });
  assert.deepEqual(receber.detalhes.transporte, { ...CHEGADA, descricaoIntercorrencia: 'Pneu furado' });
  assert.equal((await api.verificarIntegridade(id)).integro, true);

  await entrar('coletor');
  const outro = await cadastrarComoColetor('LAC-TRANSP2');
  await assert.rejects(api.registrarEvento({ vestigioId: outro.id, tipo: 'transferir', destinoId: 'u-central', transporte: { ...SAIDA, placa: 'XX' } }), /transporte/);
  await api.registrarEvento({ vestigioId: outro.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await assert.rejects(api.registrarEvento({ vestigioId: outro.id, tipo: 'receber', lacreInformado: 'LAC-TRANSP2', transporte: { ...CHEGADA, houveIntercorrencia: false } }), /chegada/);
  await api.registrarEvento({ vestigioId: outro.id, tipo: 'receber', lacreInformado: 'LAC-TRANSP2' });
  assert.equal((await api.linhaDoTempo(outro.id)).at(-1).detalhes.transporte, undefined);
});

const ATRIBUTOS_DA_ARMA = { tipoArma: 'Pistola', calibre: '.40', numeroSerie: 'SINT-ARMA-0777' };

async function cadastrarArma(extras = {}) {
  await entrar('coletor');
  const dados = { processoId: 'proc-ipe', tipo: 'Arma de fogo', descricao: 'Pistola de teste', lacre: 'LAC-9100', ...COLETA, anexo: null, ...extras };
  return api.cadastrarVestigio({ ...dados, hashVestigio: await sha256DeObjeto(dadosAncoraveis(dados)) });
}

test('atributos por tipo (mock): cadastro grava os valores normalizados e a verificação continua Íntegra', async () => {
  const arma = await cadastrarArma({ atributos: { ...ATRIBUTOS_DA_ARMA, calibre: ' .40 ', marca: '' } });
  assert.deepEqual(arma.atributos, ATRIBUTOS_DA_ARMA);
  assert.deepEqual((await api.obterVestigio(arma.id)).atributos, ATRIBUTOS_DA_ARMA);
  assert.equal((await api.verificarIntegridade(arma.id)).integro, true);
});

test('atributos por tipo (mock): obrigatório ausente, campo desconhecido e valor inválido são recusados sem gravar', async () => {
  const antes = (await api.listarVestigios()).length;
  await assert.rejects(cadastrarArma({ atributos: { tipoArma: 'Pistola' } }), /Atributos do vestígio inválidos\. Calibre: Campo obrigatório\. Número de série: Campo obrigatório\./);
  await assert.rejects(cadastrarArma({ atributos: { ...ATRIBUTOS_DA_ARMA, cor: 'preta' } }), /cor: Campo não aceito/);
  await assert.rejects(cadastrarArma({ atributos: { ...ATRIBUTOS_DA_ARMA, quantidadeMunicoes: 'doze' } }), /Quantidade de munições: Informe um número inteiro/);
  assert.equal((await api.listarVestigios()).length, antes);
});

test('atributos por tipo (mock): sem atributos num tipo sem campos obrigatórios fica null', async () => {
  const outro = await cadastrarArma({ tipo: 'Outro', lacre: 'LAC-9101' });
  assert.equal(outro.atributos, null);
});

test('atributos por tipo (mock): seeds têm arma, computador e celular com atributos, e alterar um atributo no banco simulado torna o vestígio Divergente', async () => {
  const base = await construirSeeds();
  const porTipo = (tipo) => base.db.vestigios.find((v) => v.tipo === tipo);
  for (const tipo of ['Arma de fogo', 'Computador', 'Aparelho celular']) assert.ok(porTipo(tipo).atributos, tipo);
  const computador = porTipo('Computador');
  assert.equal((await verificar(base, computador.id)).integro, true);
  computador.atributos.numeroSerie = 'ALTERADO';
  assert.equal((await verificar(base, computador.id)).integro, false);
  computador.atributos = null;
  assert.equal((await verificar(base, computador.id)).integro, false);
});
