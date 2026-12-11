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

// As telas paginam; os testes de regra só precisam de "todos" (a base de demonstração cabe numa página de 100).
const todos = async () => (await api.pesquisarVestigios({ limite: 100 })).vestigios;
const processosVisiveis = async () => (await api.pesquisarProcessos({ limite: 100 })).processos;
const usuariosCadastrados = async () => (await api.pesquisarUsuarios({ limite: 100 })).usuarios;

const COLETA = { localColeta: 'Sala 3', dataHoraColeta: '2026-10-01T10:00:00.000Z' };
const entrar = (login) => api.login({ login, senha: SENHA_DEMO });
/** Metadados de um PDF de laudo (o mock não guarda o arquivo; o hash é o que importa). */
const laudoPdf = (letra, nome = 'laudo.pdf') => ({ nome, tamanho: 1024, sha256: letra.repeat(64) });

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

test('seeds trazem 7 vestígios, todos simulados, com 5 perfis distintos e 8 usuários', async () => {
  await entrar('admin');
  const vestigios = await todos();
  assert.equal(vestigios.length, 7);
  assert.equal((await usuariosCadastrados()).length, 8);
  assert.ok(vestigios.every((v) => v.simulado === true));
  assert.equal(new Set((await usuariosCadastrados()).map((u) => u.perfil)).size, 5);
  assert.ok((await usuariosCadastrados()).every((u) => !('senha' in u)));
});

test('cadastro gera evento #1, rótulos únicos e hash válido', async () => {
  await entrar('coletor');
  const antes = (await todos()).length;
  const novo = await cadastrarComoColetor();
  const depois = await todos();
  assert.equal(depois.length, antes + 1);
  assert.equal(new Set(depois.map((v) => v.rotuloRE)).size, depois.length);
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

test('lacre divergente na ENTRADA INICIAL: só a recusa; nada é gravado e a nova tentativa com o lacre certo recebe', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  assert.deepEqual(await api.conferirLacre({ vestigioId: v.id, lacreInformado: 'LAC-0000' }), { confere: false, podeProsseguir: false });
  const eventosAntes = (await api.linhaDoTempo(v.id)).length;
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-0000' }), /recuse a remessa/);
  assert.equal((await api.obterVestigio(v.id)).estado, E.EM_TRANSPORTE);
  assert.equal((await api.linhaDoTempo(v.id)).length, eventosAntes);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', motivos: ['VESTIGIO_INCOMPATIVEL'], detalhamento: 'O lacre informado não confere.' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.COLETADO);
  await entrar('coletor');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.RECEBIDO);
});

test('RN21: lacre divergente DEPOIS da entrada inicial prossegue como não conformidade e fica registrado', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  assert.deepEqual(await api.conferirLacre({ vestigioId: v.id, lacreInformado: 'LAC-0000' }), { confere: false, podeProsseguir: true });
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
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-0000' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9001' });
  assert.equal((await api.obterVestigio(v.id)).estado, E.CUSTODIA_COMPROMETIDA);
});

test('RN19: recusa exige justificativa e devolve ao estado e responsável anteriores', async () => {
  const v = await cadastrarComoColetor();
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-central' });
  await entrar('central');
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', motivos: [] }), /ao menos um motivo/);
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', motivos: ['INVENTADO'] }), /ao menos um motivo/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', motivos: ['FAV_ILEGIVEL', 'VESTIGIO_SEM_FAV', 'FAV_ILEGIVEL'], detalhamento: 'Embalagem violada na chegada.' });
  const recusa = (await api.linhaDoTempo(v.id)).at(-1);
  assert.deepEqual(recusa.detalhes.motivos, ['FAV ilegível', 'Vestígio sem FAV'], 'motivos ordenados, sem repetição, pelo rótulo');
  assert.equal(recusa.detalhes.justificativa, 'Embalagem violada na chegada.');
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
  await api.registrarEvento({ vestigioId: v.id, tipo: 'recusar', motivos: ['REQUISICAO_SEM_AUTORIDADE'] });
  const depois = await api.obterVestigio(v.id);
  assert.equal(depois.estado, E.RECEBIDO);
  assert.equal(depois.responsavelId, 'u-central');
});

test('D2: o Perito devolve o vestígio Periciado à Central, que o armazena', async () => {
  await entrar('perito');
  const emPericia = (await todos()).find((v) => v.estado === E.EM_PERICIA);
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'emitirLaudo', laudo: laudoPdf('a') });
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
  const emPericia = (await todos()).find((v) => v.estado === E.EM_PERICIA);
  await api.registrarEvento({ vestigioId: emPericia.id, tipo: 'emitirLaudo', laudo: laudoPdf('a') });
  assert.equal((await api.obterVestigio(emPericia.id)).estado, E.PERICIADO);
});

const ANEXO_DA_DECISAO = { nome: 'decisao.pdf', tamanho: 12, sha256: 'd'.repeat(64) };
const pedido = (armazenado, extras = {}) => ({
  vestigioId: armazenado.id, tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: ANEXO_DA_DECISAO, numeroDocumentoDecisao: 'DEC-1/2026', ...extras,
});
const encerramento = (extras = {}) => ({ tipo: 'executarDestinacao', numeroDocumentoEncerramento: 'TERMO-1/2026', localDestinacao: 'Pátio da Central', ...extras });
// Um armazenado de PROCESSO sem destinação (o do inquérito já tem uma determinação do Delegado): o Juiz determina qualquer tipo.
const armazenadoDaCentral = async () => (await todos()).find((v) => v.estado === E.ARMAZENADO && v.procedimentoTipo === 'PROCESSO' && !v.destinacao);

test('destinação em três atos: o Juiz determina, a Central executa e o vestígio vai a Descartado, permanecendo registrado (RN11)', async () => {
  await entrar('externo');
  const armazenado = await armazenadoDaCentral();
  await api.registrarEvento(pedido(armazenado, { observacao: 'Ofício sintético 1/2026' }));
  let atual = await api.obterVestigio(armazenado.id);
  assert.equal(atual.estado, E.ARMAZENADO, 'determinar não muda o estado nem o responsável');
  assert.equal(atual.responsavelId, 'u-central');
  assert.deepEqual([atual.destinacao.fluxo, atual.destinacao.situacao, atual.destinacao.tipo, atual.destinacao.anexo], ['DETERMINACAO', 'DETERMINADA', 'DESCARTE', ANEXO_DA_DECISAO]);
  assert.deepEqual([atual.destinacao.determinante.id, atual.destinacao.numeroDocumentoDecisao, atual.destinacao.executadaEm], ['u-externo', 'DEC-1/2026', null]);
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id })), /permissão/, 'o Juiz não executa');
  await assert.rejects(api.registrarEvento(pedido(armazenado)), /Já existe uma destinação/);

  await entrar('central');
  await api.registrarEvento(encerramento({ vestigioId: armazenado.id, recibo: { nome: 'recibo.pdf', tamanho: 5, sha256: 'e'.repeat(64) } }));
  atual = await api.obterVestigio(armazenado.id);
  assert.deepEqual([atual.estado, atual.destinacao.situacao], [E.DESCARTADO, 'EXECUTADA']);
  assert.deepEqual([atual.destinacao.numeroDocumentoEncerramento, atual.destinacao.localDestinacao], ['TERMO-1/2026', 'Pátio da Central']);
  assert.deepEqual(atual.destinacao.executor, { nome: 'Carlos da Central', perfil: 'central', matricula: null }, 'a matrícula vazia não bloqueia');
  assert.equal(atual.destinacao.recibo.sha256, 'e'.repeat(64));
  assert.equal(atual.destinacao.dataHoraEncerramento, atual.destinacao.executadaEm);
  assert.ok((await todos()).some((v) => v.id === armazenado.id), 'vestígio permanece registrado');
  const linha = await api.linhaDoTempo(armazenado.id);
  assert.deepEqual(linha.slice(-2).map((e) => [e.tipo, e.para]), [['determinarDestinacao', E.ARMAZENADO], ['executarDestinacao', E.DESCARTADO]]);
  assert.equal((await api.verificarIntegridade(armazenado.id)).integro, true);
});

test('determinar: perfis sem a ação, tipo, decisão, guarda da contraprova e observação em "outros" são recusados', async () => {
  await entrar('admin');
  const armazenado = await armazenadoDaCentral();
  await assert.rejects(api.registrarEvento(pedido(armazenado)), /permissão/);
  await entrar('central');
  await assert.rejects(api.registrarEvento(pedido(armazenado)), /permissão/, 'a Central não determina');
  await entrar('externo');
  await assert.rejects(api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'INCINERAR' })), /tipo de destinação/);
  await assert.rejects(api.registrarEvento(pedido(armazenado, { anexo: null })), /Anexe a decisão/);
  await assert.rejects(api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'GUARDA_CONTRAPROVA' })), /etapa 2/);
  await assert.rejects(api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'OUTROS' })), /observação/);
  await api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'OUTROS', observacao: 'Entrega à instituição de ensino.' }));
  assert.equal((await api.obterVestigio(armazenado.id)).destinacao.tipo, 'OUTROS');
});

test('executar: só a Central custodiante, com o vestígio Armazenado, encerramento completo e data coerente; RN16', async () => {
  await entrar('externo');
  const armazenado = await armazenadoDaCentral();
  await api.registrarEvento(pedido(armazenado));
  await entrar('perito');
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id })), /permissão/);
  await entrar('central');
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id, numeroDocumentoEncerramento: ' ' })), /documento de encerramento/);
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id, localDestinacao: '' })), /local da destinação/);
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id, dataHoraEncerramento: '2999-01-01T00:00:00.000Z' })), /futura/);
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id, dataHoraEncerramento: '2020-01-01T00:00:00.000Z' })), /anterior à determinação/);
  assert.equal((await api.obterVestigio(armazenado.id)).estado, E.ARMAZENADO);
  await api.registrarEvento(encerramento({ vestigioId: armazenado.id }));
  await assert.rejects(api.registrarEvento(encerramento({ vestigioId: armazenado.id })), /aguardando execução/);
});

test('RN16: quem determinou não executa, mesmo com a permissão de executar (regra do núcleo do mock)', async () => {
  const { aplicarEvento } = await import('./mockCore.js');
  await entrar('central');
  const armazenado = await armazenadoDaCentral();
  const baseEmMemoria = {
    db: {
      vestigios: [{ ...armazenado, destinacao: { fluxo: 'DETERMINACAO', situacao: 'DETERMINADA', determinante: { id: 'u-central' }, determinadaEm: '2026-10-09T10:00:00.000Z', tipo: 'DESCARTE', anexo: ANEXO_DA_DECISAO } }],
      eventos: {}, usuarios: [], processos: [{ id: armazenado.processoId, numero: 'x', nomeOperacao: 'x', tipo: 'PROCESSO' }], vinculos: [],
    },
    ledger: { [armazenado.id]: { eventos: [] } },
  };
  const central = { id: 'u-central', nome: 'Carlos', perfil: 'central' };
  await assert.rejects(
    aplicarEvento(baseEmMemoria, { vestigioId: armazenado.id, ...encerramento() }, central, '2026-10-10T10:00:00.000Z'), /RN16/,
  );
});

test('revogar: a autoridade competente revoga com justificativa; a destinação some e pode ser determinada de novo', async () => {
  await entrar('externo');
  const armazenado = await armazenadoDaCentral();
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'revogarDeterminacao', justificativa: 'Sem determinação aguardando.' }), /aguardando execução/);
  await api.registrarEvento(pedido(armazenado));
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'revogarDeterminacao', justificativa: 'curta' }), /justificativa/);
  await entrar('central');
  await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo: 'revogarDeterminacao', justificativa: 'A Central não revoga.' }), /permissão/);
  await entrar('externo');
  await api.registrarEvento({ vestigioId: armazenado.id, tipo: 'revogarDeterminacao', justificativa: 'A decisão não cita este material.' });
  const atual = await api.obterVestigio(armazenado.id);
  assert.deepEqual([atual.estado, atual.destinacao], [E.ARMAZENADO, null]);
  await api.registrarEvento(pedido(armazenado, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' }));
  assert.equal((await api.obterVestigio(armazenado.id)).destinacao.tipo, 'DEVOLUCAO_INTERESSADO');
  assert.equal((await api.linhaDoTempo(armazenado.id)).filter((e) => e.tipo === 'revogarDeterminacao').length, 1);
});

test('o fluxo anterior (solicitar, aprovar, recusar) não existe mais no mock', async () => {
  await entrar('central');
  const armazenado = await armazenadoDaCentral();
  for (const tipo of ['solicitarDestinacao', 'aprovarDestinacao', 'recusarDestinacao']) {
    await assert.rejects(api.registrarEvento({ vestigioId: armazenado.id, tipo }), /Evento desconhecido/, tipo);
  }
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
  assert.equal((await api.consultarArquivo({ procedimento: item.procedimentoNumero.toUpperCase() })).total >= 1, true);
  assert.equal((await api.consultarArquivo({ procedimento: item.procedimentoNome.toLowerCase() })).total >= 1, true, 'pelo nome da operação');
  assert.equal((await api.consultarArquivo({ responsavel: item.responsavelNome.slice(0, 5) })).total >= 1, true);
  assert.equal((await api.consultarArquivo({ categoria: item.categoria })).total >= 1, true);
  assert.equal((await api.consultarArquivo({ categoria: 'DROGA' })).total, 0);
  await assert.rejects(api.consultarArquivo({ categoria: 'ARMA' }), /Parâmetro inválido: categoria/);
  assert.ok(tudo.categorias.some((c) => c.codigo === 'MATERIAL_BIOLOGICO'));
  await entrar('coletor');
  await assert.rejects(api.consultarArquivo({}), /permissão/);
});

test('simular adulteração do banco torna a verificação Divergente; o hash registrado permanece', async () => {
  await entrar('admin');
  const [v] = await todos();
  const antes = await api.verificarIntegridade(v.id);
  assert.equal(antes.integro, true);
  await api.simularAdulteracao(v.id);
  const depois = await api.verificarIntegridade(v.id);
  assert.equal(depois.integro, false);
  assert.equal(depois.hashRegistrado, antes.hashRegistrado);
  assert.notEqual(depois.hashRecalculado, depois.hashRegistrado);
});

test('seeds têm todas as linhas do tempo íntegras', async () => {
  await entrar('admin');
  for (const v of await todos()) {
    assert.equal((await api.verificarIntegridade(v.id)).integro, true, v.id);
  }
});

test('reiniciar demonstração restaura os seeds', async () => {
  await cadastrarComoColetor();
  await api.reiniciarDemonstracao();
  assert.equal((await todos()).length, 7);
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
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: laudoPdf('b') });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: laudoPdf('c', 'laudo-v2.pdf') });

  const { laudos, simulado } = await api.listarLaudos(v.id);
  assert.equal(simulado, true);
  assert.deepEqual(laudos.map((l) => [l.versao, l.conteudo, l.hashLaudo, l.arquivo, l.vigente]), [
    [1, null, 'b'.repeat(64), { nome: 'laudo.pdf', tamanho: 1024 }, false],
    [2, null, 'c'.repeat(64), { nome: 'laudo-v2.pdf', tamanho: 1024 }, true],
  ]);
  const vigente = (await api.obterVestigio(v.id)).laudoVigente;
  assert.deepEqual([vigente.versao, vigente.hashLaudo, vigente.arquivo], [2, laudos[1].hashLaudo, { nome: 'laudo-v2.pdf', tamanho: 1024 }]);
  assert.equal((await api.obterVestigio(v.id)).estado, E.PERICIADO);

  await entrar('coletor');
  await assert.rejects(api.listarLaudos(v.id), /permissão/);
});

test('laudo em PDF: o mesmo arquivo do laudo vigente é recusado, o arquivo é obrigatório e a linha do tempo não traz conclusão', async () => {
  const v = await cadastrarComoColetor('LAC-9002');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'transferir', destinoId: 'u-perito' });
  await entrar('perito');
  await api.registrarEvento({ vestigioId: v.id, tipo: 'receber', lacreInformado: 'LAC-9002' });
  await api.registrarEvento({ vestigioId: v.id, tipo: 'iniciarPericia', justificativa: 'Exame do aparelho recebido.' });
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo' }), /PDF do laudo/);
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: { nome: 'x.pdf', tamanho: 0, sha256: 'z' } }), /PDF do laudo/);
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: laudoPdf('e') });
  await assert.rejects(api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: laudoPdf('e', 'outro.pdf') }), /já é o laudo vigente/);
  assert.equal((await api.listarLaudos(v.id)).laudos.length, 1, 'a recusa não grava versão');
  const evento = (await api.linhaDoTempo(v.id)).find((e) => e.tipo === 'emitirLaudo');
  assert.deepEqual(evento.detalhes, { laudoVersao: 1 });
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
  await api.registrarEvento({ vestigioId: v.id, tipo: 'emitirLaudo', laudo: laudoPdf('d') });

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

test('T-08 (mock): comprovante e relatório do processo, identificados por "número · tipo", com txId/bloco simulados e o selo de simulado', async () => {
  await entrar('perito');
  const [primeiro] = await todos();
  const comprovante = await api.comprovanteDoVestigio(primeiro.id);
  assert.equal(comprovante.simulado, true);
  assert.equal(comprovante.verificacao.resultado, 'INTEGRO');
  assert.equal(comprovante.vestigio.processo, `${primeiro.procedimentoNumero} · Processo`);
  assert.equal(comprovante.vestigio.procedimentoNome, 'Caso Ipê');
  assert.ok(comprovante.eventos.every((e, i) => /^sim-[0-9a-f]{12}$/.test(e.txId) && e.bloco === i + 1 && e.integro === true));

  const relatorio = await api.relatorioDoProcesso('proc-ipe');
  assert.deepEqual([relatorio.processo.nomeOperacao, relatorio.resumo.total, relatorio.resumo.integros, relatorio.simulado], ['Caso Ipê', 3, 3, true]);
  assert.equal(relatorio.processo.rotulo, `${primeiro.procedimentoNumero} · Processo`);
  await api.simularAdulteracao(primeiro.id);
  assert.equal((await api.relatorioDoProcesso('proc-ipe')).resumo.divergentes, 1);

  await assert.rejects(api.relatorioDoProcesso('inexistente'), /Processo não encontrado/);
  await entrar('coletor');
  await assert.rejects(api.comprovanteDoVestigio(primeiro.id), /permissão/);
});

test('B2: o seed externo é juiz; MP e defesa consultam mas não determinam nem revogam; cargo é exigido do Externo e opcional ao Coletor', async () => {
  await entrar('externo');
  const armazenado = await armazenadoDaCentral();
  await api.registrarEvento(pedido(armazenado));
  await entrar('admin');
  await api.criarUsuario({ nome: 'Dra. Advogada', login: 'adv', senha: 'x', perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'OAB' });
  await assert.rejects(api.criarUsuario({ nome: 'Sem Cargo', login: 'sc', senha: 'x', perfil: 'externo' }), /cargo/);
  await assert.rejects(api.criarUsuario({ nome: 'Perito Y', login: 'py', senha: 'x', perfil: 'perito', cargo: 'JUIZ' }), /cargo/);
  await assert.rejects(api.criarUsuario({ nome: 'Juiz Z', login: 'jz', senha: 'x', perfil: 'externo', cargo: 'JUIZ', instituicao: 'OAB' }), /instituição só se aplica à defesa/);
  await assert.rejects(api.criarUsuario({ nome: 'Coletor D', login: 'cd', senha: 'x', perfil: 'coletor', cargo: 'JUIZ' }), /Cargo inválido/);
  await api.criarUsuario({ nome: 'Delegada Nova', login: 'dn', senha: 'x', perfil: 'coletor', cargo: 'DELEGADO', matricula: ' 123 ' });
  assert.equal((await usuariosCadastrados()).find((u) => u.login === 'externo').cargo, 'JUIZ');
  assert.equal((await usuariosCadastrados()).find((u) => u.login === 'dn').matricula, '123');
  const defesa = await api.login({ login: 'adv', senha: 'x' });
  assert.deepEqual([defesa.cargo, defesa.instituicao], ['ADVOGADO', 'OAB']);
  // Sem vínculo a defesa recém-criada não vê nada; com ele, vê mas não decide.
  assert.deepEqual(await todos(), []);
  for (const login of ['mp', 'defesa']) {
    await entrar(login);
    for (const comando of [{ tipo: 'revogarDeterminacao', justificativa: 'A decisão não cita este material.' }, { tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: ANEXO_DA_DECISAO }]) {
      const alvo = (await todos()).find((v) => v.procedimentoTipo === 'PROCESSO' && v.estado === E.ARMAZENADO);
      if (alvo) await assert.rejects(api.registrarEvento({ vestigioId: alvo.id, ...comando }), /Somente o magistrado/);
    }
  }
  await entrar('admin');
  assert.equal((await api.obterVestigio(armazenado.id)).destinacao.situacao, 'DETERMINADA');
});

test('vínculos (mock): o Externo e o Delegado só veem o que está vinculado; quem não é sujeito vê tudo; 404 igual ao inexistente', async () => {
  await entrar('admin');
  const doAdmin = await todos();
  const processosDe = (lista) => [...new Set(lista.map((v) => v.processoId))].sort();
  await entrar('defesa');
  assert.deepEqual(processosDe(await todos()), ['proc-ipe'], 'a defesa só tem o Caso Ipê');
  assert.deepEqual((await processosVisiveis()).map((p) => p.id), ['proc-ipe']);
  const foraDoVinculo = doAdmin.find((v) => v.processoId === 'proc-jatoba');
  await assert.rejects(api.obterVestigio(foraDoVinculo.id), /Vestígio não encontrado\./);
  await assert.rejects(api.obterVestigio('v-999'), /Vestígio não encontrado\./);
  await assert.rejects(api.linhaDoTempo(foraDoVinculo.id), /Vestígio não encontrado\./);
  await assert.rejects(api.verificarIntegridade(foraDoVinculo.id), /Vestígio não encontrado\./);
  assert.equal((await api.consultarArquivo({})).itens.every((v) => v.processoId === 'proc-ipe'), true);
  await entrar('delegado');
  assert.deepEqual(processosDe(await todos()), ['proc-aroeira']);
  await entrar('externo');
  assert.deepEqual(processosDe(await todos()), ['proc-aroeira', 'proc-buriti', 'proc-ipe', 'proc-jatoba']);
  for (const login of ['coletor', 'central', 'perito']) {
    await entrar(login);
    assert.equal((await todos()).length, 7, login);
  }
  await entrar('delegado');
  const dados = { processoId: 'proc-ipe', tipo: 'Outro', descricao: 'fora do vínculo', lacre: 'LAC-FORA', ...COLETA, anexo: null };
  await assert.rejects(api.cadastrarVestigio({ ...dados, hashVestigio: await sha256DeObjeto(dadosAncoraveis(dados)) }), /Selecione um processo válido/);
});

test('vínculos (mock): só o administrador concede e revoga; exige documento; vencido é substituído; revogado some da lista', async () => {
  const documento = { tipo: 'PORTARIA', numero: '9/2026', nome: 'portaria.pdf', tamanho: 10, sha256: 'a'.repeat(64) };
  await entrar('externo');
  await assert.rejects(api.concederVinculo({ usuarioId: 'u-defesa', processoId: 'proc-jatoba', documento }), /permissão/);
  await entrar('admin');
  await assert.rejects(api.concederVinculo({ usuarioId: 'u-central', processoId: 'proc-jatoba', documento }), /externo ou o delegado/);
  await assert.rejects(api.concederVinculo({ usuarioId: 'u-defesa', processoId: 'proc-jatoba', documento: null }), /documento/);
  await assert.rejects(api.concederVinculo({ usuarioId: 'u-defesa', processoId: 'proc-ipe', documento }), /já tem vínculo vigente/);
  await assert.rejects(api.concederVinculo({ usuarioId: 'u-defesa', processoId: 'proc-jatoba', documento, validaAte: '2020-01-01T00:00:00.000Z' }), /no futuro/);
  const concedido = await api.concederVinculo({ usuarioId: 'u-defesa', processoId: 'proc-jatoba', documento, validaAte: '2999-01-01T00:00:00.000Z' });
  assert.deepEqual([concedido.procedimentoNome, concedido.situacao, concedido.procedimentoTipo, concedido.concedidoPorNome], ['Caso Jatobá', 'VIGENTE', 'PROCESSO', 'Ana Administradora']);
  await entrar('defesa');
  assert.equal((await processosVisiveis()).some((p) => p.id === 'proc-jatoba'), true);
  await entrar('admin');
  await api.revogarVinculo({ usuarioId: 'u-defesa', vinculoId: concedido.id });
  await assert.rejects(api.revogarVinculo({ usuarioId: 'u-defesa', vinculoId: concedido.id }), /já foi revogado/);
  await assert.rejects(api.revogarVinculo({ usuarioId: 'u-defesa', vinculoId: 'vn-999' }), /não encontrado/);
  assert.deepEqual((await api.listarVinculos('u-defesa')).map((v) => v.processoId), ['proc-ipe']);
  await entrar('defesa');
  assert.equal((await processosVisiveis()).some((p) => p.id === 'proc-jatoba'), false);
});

test('destinação (mock): o delegado determina só a devolução ao interessado no inquérito vinculado; o seed já deixa uma aguardando a Central', async () => {
  await entrar('delegado');
  const pendente = (await todos()).find((v) => v.destinacao?.situacao === 'DETERMINADA');
  assert.deepEqual([pendente.procedimentoTipo, pendente.destinacao.tipo, pendente.destinacao.determinante.id], ['INQUERITO', 'DEVOLUCAO_INTERESSADO', 'u-delegado']);
  await assert.rejects(api.registrarEvento(pedido(pendente, { tipoDestinacao: 'DESCARTE' })), /Já existe uma destinação|só determina/);
  await api.registrarEvento({ vestigioId: pendente.id, tipo: 'revogarDeterminacao', justificativa: 'Revogada para nova decisão do inquérito.' });
  await assert.rejects(api.registrarEvento(pedido(pendente, { tipoDestinacao: 'DESCARTE' })), /No inquérito, o delegado só determina/);
  await api.registrarEvento(pedido(pendente, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' }));
  await entrar('central');
  await api.registrarEvento(encerramento({ vestigioId: pendente.id }));
  assert.equal((await api.obterVestigio(pendente.id)).estado, E.DESCARTADO);
});

test('revogação (mock): o juiz revoga a determinação do delegado; o delegado não revoga a do juiz e a mensagem diz por quê', async () => {
  await entrar('externo');
  const doDelegado = (await todos()).find((v) => v.destinacao?.situacao === 'DETERMINADA');
  assert.equal(doDelegado.destinacao.determinante.id, 'u-delegado');
  await api.registrarEvento({ vestigioId: doDelegado.id, tipo: 'revogarDeterminacao', justificativa: 'O magistrado revoga a determinação do delegado.' });
  assert.equal((await api.obterVestigio(doDelegado.id)).destinacao, null);
  await api.registrarEvento(pedido(doDelegado, { tipoDestinacao: 'DEVOLUCAO_INTERESSADO' }));
  await entrar('delegado');
  await assert.rejects(
    api.registrarEvento({ vestigioId: doDelegado.id, tipo: 'revogarDeterminacao', justificativa: 'O delegado tenta revogar a do juiz.' }),
    /determinada pelo magistrado: o delegado não pode revogá-la/,
  );
  assert.equal((await api.obterVestigio(doDelegado.id)).destinacao.situacao, 'DETERMINADA');
});

test('seed v6: há um Armazenado de processo sem destinação (o Juiz determina) e o MP cadastra e encaminha à Central', async () => {
  await entrar('externo');
  assert.ok(await armazenadoDaCentral(), 'o Juiz tem um vestígio para determinar a destinação');
  await entrar('mp');
  const dados = { processoId: 'proc-ipe', tipo: 'Documento', descricao: 'FAV cadastrada pelo MP', lacre: 'LAC-MP-1', ...COLETA, anexo: null, atributos: { tipoDocumento: 'Manuscrito', quantidadeFolhas: 1 } };
  const { id } = await api.cadastrarVestigio({ ...dados, hashVestigio: await sha256DeObjeto(dadosAncoraveis(dados)) });
  await api.registrarEvento({ vestigioId: id, tipo: 'transferir', destinoId: 'u-central' });
  assert.equal((await api.obterVestigio(id)).estado, E.EM_TRANSPORTE);
  await entrar('externo');
  await assert.rejects(api.cadastrarVestigio({ ...dados, lacre: 'LAC-JUIZ-1', hashVestigio: await sha256DeObjeto(dadosAncoraveis({ ...dados, lacre: 'LAC-JUIZ-1' })) }), /permissão/);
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
  assert.deepEqual(await api.conferirLacre({ vestigioId: id, lacreInformado: ' lac-transp ' }), { confere: true, podeProsseguir: true });
  assert.deepEqual(await api.conferirLacre({ vestigioId: id, lacreInformado: 'LAC-ERRADO' }), { confere: false, podeProsseguir: false });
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
  await entrar('coletor');
  const antes = (await todos()).length;
  await assert.rejects(cadastrarArma({ atributos: { tipoArma: 'Pistola' } }), /Atributos do vestígio inválidos\. Calibre: Campo obrigatório\. Número de série: Campo obrigatório\./);
  await assert.rejects(cadastrarArma({ atributos: { ...ATRIBUTOS_DA_ARMA, cor: 'preta' } }), /cor: Campo não aceito/);
  await assert.rejects(cadastrarArma({ atributos: { ...ATRIBUTOS_DA_ARMA, quantidadeMunicoes: 'doze' } }), /Quantidade de munições: Informe um número inteiro/);
  assert.equal((await todos()).length, antes);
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
