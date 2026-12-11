// Autoria: Lucas Barros Mota (2026)
// httpAdapter com fetch falso: login/logout/sessão, usuários (202 + polling), troca de senha e operações ainda não implementadas.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as http from './httpAdapter.js';
import { sessao, limparSessao } from '../stores/session.js';
import { get } from 'svelte/store';

const resposta = (status, corpo) => ({ ok: status < 400, status, text: async () => (corpo === undefined ? '' : JSON.stringify(corpo)) });
const ADMIN = { id: '1', login: 'admin', nome: 'Ana', perfil: 'administrador', deveTrocarSenha: false };

let chamadas;
const falso = (...respostas) => {
  chamadas = [];
  http.configurarFetch(async (url, opcoes) => { chamadas.push({ url, ...opcoes }); return respostas.shift(); });
};

let esperas;
beforeEach(() => {
  limparSessao();
  esperas = [];
  http.configurarEspera(async (ms) => { esperas.push(ms); });
});

test('login chama POST /api/sessao com JSON e define a sessão de exibição (sem senha)', async () => {
  falso(resposta(200, { usuario: ADMIN }));
  const usuario = await http.login({ login: ' admin ', senha: 'senha-longa-123' });
  assert.deepEqual(usuario, ADMIN);
  assert.equal(chamadas[0].url, '/api/sessao');
  assert.equal(chamadas[0].method, 'POST');
  assert.equal(chamadas[0].credentials, 'same-origin');
  assert.deepEqual(JSON.parse(chamadas[0].body), { login: 'admin', senha: 'senha-longa-123' });
  assert.deepEqual(get(sessao), { id: '1', nome: 'Ana', login: 'admin', perfil: 'administrador', deveTrocarSenha: false });
});

test('login com credenciais inválidas lança mensagem genérica e não cria sessão', async () => {
  falso(resposta(401, { codigo: 'CREDENCIAIS_INVALIDAS', mensagem: 'x' }));
  await assert.rejects(http.login({ login: 'admin', senha: 'errada' }), /Usuário ou senha inválidos/);
  assert.equal(get(sessao), null);
});

test('login com API fora do ar e erro do servidor viram mensagens claras', async () => {
  http.configurarFetch(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), /Não foi possível falar com o servidor/);
  falso(resposta(503, { codigo: 'SERVICO_INDISPONIVEL', mensagem: 'Serviço temporariamente indisponível.' }));
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), /temporariamente indisponível/);
});

test('logout chama DELETE /api/sessao e limpa a sessão local mesmo se a API falhar', async () => {
  falso(resposta(200, { usuario: ADMIN }), resposta(204));
  await http.login({ login: 'admin', senha: 'senha-longa-123' });
  await http.logout();
  assert.equal(chamadas[1].method, 'DELETE');
  assert.equal(get(sessao), null);

  falso(resposta(200, { usuario: ADMIN }));
  await http.login({ login: 'admin', senha: 'senha-longa-123' });
  http.configurarFetch(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(http.logout());
  assert.equal(get(sessao), null);
});

test('sessaoAtual devolve o usuário ou null (e limpa o estado) em 401', async () => {
  falso(resposta(200, { usuario: ADMIN }));
  assert.equal((await http.sessaoAtual()).login, 'admin');
  falso(resposta(401, { codigo: 'SESSAO_INVALIDA', mensagem: 'x' }));
  assert.equal(await http.sessaoAtual(), null);
  assert.equal(get(sessao), null);
});

test('o modo api não oferece "simular adulteração" (ela é feita por ./custody.sh simular-adulteracao); o mock oferece', async () => {
  const mock = await import('./mockAdapter.js');
  assert.equal(typeof http.simularAdulteracao, 'undefined');
  assert.equal(typeof mock.simularAdulteracao, 'function');
  const { suportaSimularAdulteracao } = await import('./index.js');
  assert.equal(suportaSimularAdulteracao, true, 'sem VITE_DATA_MODE=api o adaptador é o mock');
});

test('resposta não-JSON (ex.: página de erro do proxy) vira erro claro, não SyntaxError', async () => {
  http.configurarFetch(async () => ({ ok: false, status: 502, text: async () => '<html>Bad Gateway</html>' }));
  await assert.rejects(http.login({ login: 'a', senha: 'b' }), (erro) => erro.status === 502 && !(erro instanceof SyntaxError)
    && /Falha ao processar/.test(erro.message));
});

// ------------------------------------------------------------------ usuários e troca de senha (API assíncrona)

const OP1 = 'urn:uuid:11111111-1111-1111-1111-111111111111';
const OP2 = 'urn:uuid:22222222-2222-2222-2222-222222222222';
const OP3 = 'urn:uuid:33333333-3333-3333-3333-333333333333';
const estado = (estadoDaOperacao, erro = null) => resposta(200, { operationId: OP1, estado: estadoDaOperacao, erro, resultado: null });
const NOVO = { nome: ' Carla Central ', login: ' central ', senha: 'senha-inicial-12', perfil: 'central' };

test('pesquisarUsuarios chama GET /api/usuarios com só os filtros preenchidos e devolve a página (R-03)', async () => {
  const pagina = { usuarios: [{ id: '1', login: 'admin', nome: 'Ana', perfil: 'administrador', situacao: 'ATIVO', simulado: false }], total: 1, pagina: 1, limite: 20 };
  falso(resposta(200, pagina));
  assert.deepEqual(await http.pesquisarUsuarios(), pagina);
  assert.equal(chamadas[0].url, '/api/usuarios');
  assert.equal(chamadas[0].method, 'GET');
  falso(resposta(200, pagina));
  await http.pesquisarUsuarios({ texto: ' dpe ', perfil: '', cargo: 'ADVOGADO', instituicao: 'DPE', situacao: undefined, pagina: 2 });
  assert.equal(chamadas[0].url, `/api/usuarios?${new URLSearchParams({ texto: 'dpe', cargo: 'ADVOGADO', instituicao: 'DPE', pagina: '2' })}`);
});

test('pesquisarUsuarios propaga 403 como erro com a mensagem do servidor', async () => {
  falso(resposta(403, { codigo: 'ACESSO_NEGADO', mensagem: 'Seu perfil não tem permissão para esta operação.' }));
  await assert.rejects(http.pesquisarUsuarios(), (erro) => erro.status === 403 && /não tem permissão/.test(erro.message));
});

test('criarUsuario esconde o 202: envia o cadastro, consulta cada operação até PUBLICADO e resolve com o usuário ATIVO', async () => {
  falso(
    resposta(202, { usuario: { id: '7', login: 'central', nome: 'Carla Central', perfil: 'central', situacao: 'GERADO', simulado: false },
      operacoes: [{ operationId: OP1, tipo: 'DID_REGISTRO' }, { operationId: OP2, tipo: 'DID_ATIVACAO' }, { operationId: OP3, tipo: 'VC_PERMISSAO' }] }),
    estado('PENDENTE'), estado('PROCESSANDO'), estado('PUBLICADO'), // OP1
    resposta(200, { operationId: OP2, estado: 'PUBLICADO', erro: null, resultado: {} }),
    resposta(200, { operationId: OP3, estado: 'PUBLICADO', erro: null, resultado: {} }),
  );
  const usuario = await http.criarUsuario(NOVO);

  assert.equal(usuario.situacao, 'ATIVO');
  assert.equal(usuario.id, '7');
  assert.equal(chamadas[0].method, 'POST');
  assert.equal(chamadas[0].url, '/api/usuarios');
  assert.deepEqual(JSON.parse(chamadas[0].body), { nome: 'Carla Central', login: 'central', senha: 'senha-inicial-12', perfil: 'central' });
  assert.deepEqual(chamadas.slice(1).map((c) => c.url), [`/api/operacoes/${encodeURIComponent(OP1)}`, `/api/operacoes/${encodeURIComponent(OP1)}`,
    `/api/operacoes/${encodeURIComponent(OP1)}`, `/api/operacoes/${encodeURIComponent(OP2)}`, `/api/operacoes/${encodeURIComponent(OP3)}`]);
  assert.deepEqual(esperas, [500, 500], 'espera entre as consultas, nunca depois do PUBLICADO');
});

test('criarUsuario: operação em FALHA vira erro legível (sem o 202 aparecer para a tela)', async () => {
  falso(
    resposta(202, { usuario: { id: '7' }, operacoes: [{ operationId: OP1 }] }),
    estado('FALHA', { codigo: 'CC_ESTADO_INVALIDO', mensagem: 'DID não está pendente' }),
  );
  await assert.rejects(http.criarUsuario(NOVO), (erro) => erro.codigo === 'CC_ESTADO_INVALIDO' && /não foi concluída/.test(erro.message));

  falso(resposta(202, { usuario: { id: '7' }, operacoes: [{ operationId: OP1 }] }), estado('FALHA', { codigo: 'EXPIRADA', mensagem: 'x' }));
  await assert.rejects(http.criarUsuario(NOVO), /tempo para concluir a operação expirou/);
});

test('criarUsuario: passou de ~15 s sem concluir lança EM_ANDAMENTO (a operação segue no servidor)', async () => {
  http.configurarFetch(async (url, opcoes) => {
    if (opcoes.method === 'POST') return resposta(202, { usuario: { id: '7' }, operacoes: [{ operationId: OP1 }] });
    return estado('PENDENTE');
  });
  await assert.rejects(http.criarUsuario(NOVO), (erro) => erro.codigo === 'EM_ANDAMENTO' && /continua em andamento/.test(erro.message));
  assert.equal(esperas.reduce((total, ms) => total + ms, 0), 15_500);
});

test('criarUsuario: erros do POST chegam como mensagens do servidor (login em uso, senha curta, sem permissão)', async () => {
  falso(resposta(409, { codigo: 'LOGIN_EM_USO', mensagem: 'Este login já está em uso.' }));
  await assert.rejects(http.criarUsuario(NOVO), (erro) => erro.status === 409 && erro.message === 'Este login já está em uso.');
  falso(resposta(400, { codigo: 'REQUISICAO_INVALIDA', mensagem: 'A senha deve ter entre 12 e 200 caracteres.' }));
  await assert.rejects(http.criarUsuario({ ...NOVO, senha: 'curta' }), /pelo menos|entre 12/);
  assert.equal(chamadas.length, 1, 'nenhuma consulta de operação quando o POST falha');
});

test('trocarSenha: POST /api/sessao/senha, espera a rotação confirmar e resolve com a sessão já liberada', async () => {
  const liberado = { ...ADMIN, perfil: 'central', login: 'central', deveTrocarSenha: false };
  falso(
    resposta(200, { usuario: { ...liberado, deveTrocarSenha: true } }), // login
    resposta(202, { operationId: OP1 }),
    estado('PENDENTE'), estado('PUBLICADO'),
    resposta(200, { usuario: liberado }), // GET /api/sessao depois da confirmação
  );
  await http.login({ login: 'central', senha: 'provisoria-12345' });
  assert.equal(get(sessao).deveTrocarSenha, true);

  const usuario = await http.trocarSenha({ senhaAtual: 'provisoria-12345', novaSenha: 'nova-senha-bem-forte' });

  assert.equal(usuario.deveTrocarSenha, false);
  assert.equal(get(sessao).deveTrocarSenha, false, 'a tela é liberada pelo estado da sessão');
  assert.equal(chamadas[1].url, '/api/sessao/senha');
  assert.deepEqual(JSON.parse(chamadas[1].body), { senhaAtual: 'provisoria-12345', novaSenha: 'nova-senha-bem-forte' });
  assert.equal(chamadas.at(-1).url, '/api/sessao');
});

test('trocarSenha: senha atual incorreta e rotação em FALHA viram erros e mantêm a troca pendente', async () => {
  falso(resposta(403, { codigo: 'SENHA_ATUAL_INCORRETA', mensagem: 'A senha atual está incorreta.' }));
  await assert.rejects(http.trocarSenha({ senhaAtual: 'x', novaSenha: 'nova-senha-bem-forte' }), /senha atual está incorreta/);

  falso(resposta(202, { operationId: OP1 }), estado('FALHA', { codigo: 'CC_VERSAO_CONFLITANTE', mensagem: 'versão' }));
  await assert.rejects(http.trocarSenha({ senhaAtual: 'x', novaSenha: 'nova-senha-bem-forte' }), (erro) => erro.codigo === 'CC_VERSAO_CONFLITANTE');
});

test('401 SESSAO_INVALIDA em qualquer chamada limpa a sessão local (volta ao login)', async () => {
  falso(resposta(200, { usuario: ADMIN }), resposta(401, { codigo: 'SESSAO_INVALIDA', mensagem: 'Sessão inexistente ou expirada.' }));
  await http.login({ login: 'admin', senha: 'senha-longa-123' });
  assert.ok(get(sessao));
  await assert.rejects(http.pesquisarUsuarios());
  assert.equal(get(sessao), null);
});

test('403 TROCA_SENHA_OBRIGATORIA chega com o código para a tela decidir', async () => {
  falso(resposta(403, { codigo: 'TROCA_SENHA_OBRIGATORIA', mensagem: 'Troque a senha provisória antes de continuar.' }));
  await assert.rejects(http.pesquisarUsuarios(), (erro) => erro.codigo === 'TROCA_SENHA_OBRIGATORIA' && erro.status === 403);
});

// ------------------------------------------------------------------ vestígios e verificador

const VESTIGIO = { id: '5', rotuloRE: 'RE-2027-0001', estado: 'Coletado', ancoragem: 'ANCORADO', simulado: false };
const arquivoFalso = (conteudo) => ({ arrayBuffer: async () => new TextEncoder().encode(conteudo).buffer });
const SHA = 'a'.repeat(64);

test('consultas de vestígio: GET nas rotas da API e dados reais (simulado=false)', async () => {
  const procedimentos = { processos: [{ id: '1', numero: '9000001-30.2026.8.14.0001', tipo: 'PROCESSO', nomeOperacao: 'Caso Ipê' }], total: 1, pagina: 1, limite: 20 };
  falso(resposta(200, procedimentos));
  assert.deepEqual(await http.pesquisarProcessos(), procedimentos);
  assert.equal(chamadas[0].url, '/api/processos');
  falso(resposta(200, procedimentos));
  await http.pesquisarProcessos({ texto: '9000001', tipo: 'PROCESSO', limite: 10 });
  assert.equal(chamadas[0].url, `/api/processos?${new URLSearchParams({ texto: '9000001', tipo: 'PROCESSO', limite: '10' })}`);

  falso(resposta(200, { vestigios: [VESTIGIO], total: 1, pagina: 1, limite: 20 }));
  assert.deepEqual(await http.pesquisarVestigios(), { vestigios: [VESTIGIO], total: 1, pagina: 1, limite: 20 });
  assert.equal(chamadas[0].url, '/api/vestigios');

  falso(resposta(200, { vestigio: VESTIGIO }));
  assert.deepEqual(await http.obterVestigio('5'), VESTIGIO);
  assert.equal(chamadas[0].url, '/api/vestigios/5');

  falso(resposta(200, { eventos: [{ seq: 1, confirmado: true }] }));
  assert.deepEqual(await http.linhaDoTempo('5'), [{ seq: 1, confirmado: true }]);
  assert.equal(chamadas[0].url, '/api/vestigios/5/linha-do-tempo');

  const integridade = { vestigioId: '5', integro: true, situacao: 'VERIFICADO', eventos: [{ seq: 1, ok: true }] };
  falso(resposta(200, integridade));
  assert.deepEqual(await http.verificarIntegridade('5'), integridade);
  assert.equal(chamadas[0].url, '/api/vestigios/5/integridade');
});

test('verificarIntegridade: ledger indisponível chega como erro legível, nunca como resultado', async () => {
  falso(resposta(503, { codigo: 'LEDGER_INDISPONIVEL', mensagem: 'Não foi possível consultar o ledger agora; a integridade não pôde ser verificada.' }));
  await assert.rejects(http.verificarIntegridade('5'), (erro) => erro.status === 503 && /não pôde ser verificada/.test(erro.message));
});

test('cadastrarVestigio esconde o 202: envia o anexo cru, cadastra, espera o ledger e devolve o vestígio Coletado', async () => {
  falso(
    resposta(201, { sha256: SHA, tamanho: 3, jaExistia: false }),
    resposta(202, { operationId: OP1, vestigio: { ...VESTIGIO, estado: 'Reconhecido', ancoragem: 'PENDENTE' } }),
    estado('PENDENTE'), estado('PUBLICADO'),
    resposta(200, { vestigio: VESTIGIO }),
  );
  const entrada = {
    processoId: '1', tipo: 'Aparelho celular', descricao: 'Smartphone', lacre: 'LAC-1', localColeta: 'Sala 3',
    dataHoraColeta: '2026-10-06T09:10:00.000Z', hashVestigio: 'b'.repeat(64),
    anexo: { nome: 'foto.jpg', tamanho: 3, sha256: SHA }, arquivoAnexo: arquivoFalso('abc'),
    atributos: { tipoAparelho: 'Smartphone', marca: 'Marca Sintética', imei1: 'IMEI-SINTETICO-0001' },
  };
  const vestigio = await http.cadastrarVestigio(entrada);

  assert.deepEqual(vestigio, VESTIGIO);
  assert.equal(chamadas[0].url, `/api/anexos/${SHA}`);
  assert.equal(chamadas[0].method, 'PUT');
  assert.equal(chamadas[0].headers['Content-Type'], 'application/octet-stream');
  assert.ok(chamadas[0].body instanceof ArrayBuffer, 'o corpo do anexo vai cru, sem JSON');
  assert.equal(chamadas[1].url, '/api/vestigios');
  assert.deepEqual(JSON.parse(chamadas[1].body), {
    processoId: '1', tipo: 'Aparelho celular', descricao: 'Smartphone', lacre: 'LAC-1', localColeta: 'Sala 3',
    dataHoraColeta: '2026-10-06T09:10:00.000Z', hashVestigio: 'b'.repeat(64),
    anexo: { nome: 'foto.jpg', tamanho: 3, sha256: SHA },
    atributos: { tipoAparelho: 'Smartphone', marca: 'Marca Sintética', imei1: 'IMEI-SINTETICO-0001' },
  });
  assert.deepEqual(chamadas.slice(2).map((c) => c.url), [`/api/operacoes/${encodeURIComponent(OP1)}`, `/api/operacoes/${encodeURIComponent(OP1)}`, '/api/vestigios/5']);
});

test('cadastrarVestigio sem anexo não faz PUT; anexo sem arquivo é recusado antes de qualquer chamada', async () => {
  falso(resposta(202, { operationId: OP1, vestigio: VESTIGIO }), estado('PUBLICADO'), resposta(200, { vestigio: VESTIGIO }));
  await http.cadastrarVestigio({ processoId: '1', tipo: 'Outro', descricao: 'x', lacre: 'L', hashVestigio: 'c'.repeat(64), anexo: null });
  assert.deepEqual(chamadas.map((c) => c.method), ['POST', 'GET', 'GET']);
  assert.equal(JSON.parse(chamadas[0].body).anexo, null);
  assert.equal(JSON.parse(chamadas[0].body).atributos, null, 'sem atributos o corpo leva null');

  falso();
  await assert.rejects(http.cadastrarVestigio({ processoId: '1', tipo: 'Outro', descricao: 'x', lacre: 'L', hashVestigio: 'c'.repeat(64), anexo: { nome: 'a', tamanho: 1, sha256: SHA } }), /Selecione-o novamente/);
  assert.equal(chamadas.length, 0);
});

test('cadastrarVestigio: lacre repetido, hash divergente e FALHA do ledger viram erros com a mensagem do servidor', async () => {
  const entrada = { processoId: '1', tipo: 'Outro', descricao: 'x', lacre: 'L', hashVestigio: 'c'.repeat(64), anexo: null };
  falso(resposta(409, { codigo: 'LACRE_EM_USO', mensagem: 'Já existe vestígio com este número de lacre.' }));
  await assert.rejects(http.cadastrarVestigio(entrada), (erro) => erro.status === 409 && /número de lacre/.test(erro.message));
  falso(resposta(422, { codigo: 'HASH_DIVERGENTE', mensagem: 'O hash informado não corresponde aos dados do vestígio.' }));
  await assert.rejects(http.cadastrarVestigio(entrada), (erro) => erro.codigo === 'HASH_DIVERGENTE');
  falso(resposta(202, { operationId: OP1, vestigio: VESTIGIO }), estado('FALHA', { codigo: 'CC_CREDENCIAL_INVALIDA', mensagem: 'revogada' }));
  await assert.rejects(http.cadastrarVestigio(entrada), (erro) => erro.codigo === 'CC_CREDENCIAL_INVALIDA' && /não foi concluída/.test(erro.message));
});

// ------------------------------------------------------------------ ciclo de custódia (Fatia 4)

test('registrarEvento esconde o 202: POST /vestigios/:id/eventos, espera o ledger e devolve o estado novo em `para`', async () => {
  falso(
    resposta(202, { operationId: OP1 }), estado('PENDENTE'), estado('PUBLICADO'),
    resposta(200, { vestigio: { ...VESTIGIO, estado: 'Recebido' } }),
  );
  const retorno = await http.registrarEvento({ vestigioId: '5', tipo: 'receber', lacreInformado: 'LAC-1' });

  assert.deepEqual(retorno, { vestigioId: '5', tipo: 'receber', para: 'Recebido', simulado: false });
  assert.equal(chamadas[0].url, '/api/vestigios/5/eventos');
  assert.equal(chamadas[0].method, 'POST');
  assert.deepEqual(JSON.parse(chamadas[0].body), { tipo: 'receber', lacreInformado: 'LAC-1' });
  assert.deepEqual(chamadas.slice(1).map((c) => c.url), [
    `/api/operacoes/${encodeURIComponent(OP1)}`, `/api/operacoes/${encodeURIComponent(OP1)}`, '/api/vestigios/5',
  ]);
});

test('registrarEvento: cada tipo do contrato chega ao servidor com os seus parâmetros e nada além', async () => {
  const pedidos = [
    { vestigioId: '5', tipo: 'transferir', destinoId: '7' },
    { vestigioId: '5', tipo: 'recusar', justificativa: 'Embalagem violada.' },
    { vestigioId: '5', tipo: 'iniciarPericia' },
        { vestigioId: '5', tipo: 'armazenar' },
  ];
  for (const { vestigioId, ...corpo } of pedidos) {
    falso(resposta(202, { operationId: OP1 }), estado('PUBLICADO'), resposta(200, { vestigio: VESTIGIO }));
    await http.registrarEvento({ vestigioId, ...corpo });
    assert.deepEqual(JSON.parse(chamadas[0].body), corpo);
  }
});

test('registrarEvento (emitirLaudo): o PDF é enviado ANTES do POST e o arquivo não vai no corpo; sem o arquivo nada é chamado', async () => {
  const pdf = new Blob(['%PDF-1.4 laudo'], { type: 'application/pdf' });
  const laudo = { nome: 'laudo.pdf', tamanho: pdf.size, sha256: 'a'.repeat(64) };
  falso(resposta(201, { sha256: laudo.sha256 }), resposta(202, { operationId: OP1 }), estado('PUBLICADO'), resposta(200, { vestigio: VESTIGIO }));
  await http.registrarEvento({ vestigioId: '5', tipo: 'emitirLaudo', laudo, arquivoLaudo: pdf });
  assert.deepEqual(chamadas.slice(0, 2).map((c) => [c.method, c.url]), [['PUT', `/api/anexos/${laudo.sha256}`], ['POST', '/api/vestigios/5/eventos']]);
  assert.equal(chamadas[0].headers['Content-Type'], 'application/octet-stream');
  assert.deepEqual(JSON.parse(chamadas[1].body), { tipo: 'emitirLaudo', laudo });

  falso();
  await assert.rejects(http.registrarEvento({ vestigioId: '5', tipo: 'emitirLaudo', laudo }), /PDF do laudo não está disponível/);
  assert.deepEqual(chamadas, []);
});

test('baixarArquivoDoLaudo: GET do arquivo da versão devolve o blob e o nome do Content-Disposition; erro do servidor vira mensagem', async () => {
  const blob = new Blob(['%PDF-1.4']);
  falso({ ok: true, status: 200, headers: { get: (nome) => (nome === 'content-disposition' ? 'attachment; filename="laudo_v2.pdf"' : null) }, blob: async () => blob });
  const baixado = await http.baixarArquivoDoLaudo('5', 2);
  assert.equal(chamadas[0].url, '/api/vestigios/5/laudos/2/arquivo');
  assert.deepEqual([baixado.blob === blob, baixado.nome], [true, 'laudo_v2.pdf']);

  falso({ ok: true, status: 200, headers: { get: () => null }, blob: async () => blob });
  assert.equal((await http.baixarArquivoDoLaudo('5', 3)).nome, 'laudo-v3.pdf');

  falso(resposta(409, { codigo: 'ARQUIVO_DO_LAUDO_ALTERADO', mensagem: 'O arquivo guardado deste laudo não confere com o hash registrado.' }));
  await assert.rejects(http.baixarArquivoDoLaudo('5', 1), (erro) => erro.status === 409 && erro.codigo === 'ARQUIVO_DO_LAUDO_ALTERADO' && /não confere/.test(erro.message));
});

test('registrarEvento: 409 por agregado ocupado, RN16, transição inválida e FALHA do ledger chegam como mensagens legíveis', async () => {
  falso(resposta(409, { codigo: 'OPERACAO_EM_ANDAMENTO', mensagem: 'Já existe uma operação em andamento para este vestígio.' }));
  await assert.rejects(http.registrarEvento({ vestigioId: '5', tipo: 'armazenar' }), (erro) => erro.status === 409 && erro.codigo === 'OPERACAO_EM_ANDAMENTO');
  falso(resposta(403, { codigo: 'RN16_MESMO_ATOR', mensagem: 'RN16: quem registrou a transferência não pode aprová-la.' }));
  await assert.rejects(http.registrarEvento({ vestigioId: '5', tipo: 'receber', lacreInformado: 'x' }), /RN16/);
  falso(resposta(409, { codigo: 'DESTINACAO_INEXISTENTE', mensagem: 'Não há destinação determinada aguardando execução para este vestígio.' }));
  await assert.rejects(http.registrarEvento({ vestigioId: '5', tipo: 'executarDestinacao', numeroDocumentoEncerramento: 'T-1', localDestinacao: 'Pátio' }), (erro) => erro.codigo === 'DESTINACAO_INEXISTENTE');
  falso(resposta(202, { operationId: OP1 }), resposta(200, { operationId: OP1, estado: 'FALHA', erro: { codigo: 'CC_TRANSICAO_INVALIDA', mensagem: 'Transição inválida' } }));
  await assert.rejects(http.registrarEvento({ vestigioId: '5', tipo: 'armazenar' }), /CC_TRANSICAO_INVALIDA/);
});

test('listarDestinatarios: GET /api/destinatarios', async () => {
  falso(resposta(200, { destinatarios: [{ id: '2', nome: 'Carlos', perfil: 'central' }] }));
  assert.deepEqual(await http.listarDestinatarios(), [{ id: '2', nome: 'Carlos', perfil: 'central' }]);
  assert.equal(chamadas[0].url, '/api/destinatarios');
});

const ANEXO = { nome: 'decisao.pdf', tamanho: 3, sha256: 'a'.repeat(64) };

test('destinação: determinar envia antes o arquivo da decisão (octet-stream) e depois só os parâmetros do contrato', async () => {
  const arquivoAnexo = { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  falso(resposta(201, {}), resposta(202, { operationId: OP1 }), estado('PUBLICADO'), resposta(200, { vestigio: VESTIGIO }));
  await http.registrarEvento({ vestigioId: '5', tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: ANEXO, arquivoAnexo, observacao: 'ofício' });
  assert.deepEqual([chamadas[0].method, chamadas[0].url, chamadas[0].headers['Content-Type']], ['PUT', `/api/anexos/${ANEXO.sha256}`, 'application/octet-stream']);
  assert.deepEqual(JSON.parse(chamadas[1].body), { tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: ANEXO, observacao: 'ofício' });
  assert.ok(!('arquivoAnexo' in JSON.parse(chamadas[1].body)));

  falso();
  await assert.rejects(http.registrarEvento({ vestigioId: '5', tipo: 'determinarDestinacao', tipoDestinacao: 'DESCARTE', anexo: ANEXO }), /decisão não está disponível/);
  assert.equal(chamadas.length, 0, 'sem o arquivo nada é enviado');
});

test('destinação: executar com recibo envia o arquivo do recibo antes; sem recibo vai só o POST /eventos', async () => {
  const arquivoRecibo = { arrayBuffer: async () => new Uint8Array([9]).buffer };
  const encerramento = { tipo: 'executarDestinacao', numeroDocumentoEncerramento: 'TERMO-1', localDestinacao: 'Pátio', dataHoraEncerramento: '2026-11-25T10:00:00.000Z' };
  falso(resposta(201, {}), resposta(202, { operationId: OP1 }), estado('PUBLICADO'), resposta(200, { vestigio: { ...VESTIGIO, estado: 'Descartado' } }));
  const retorno = await http.registrarEvento({ vestigioId: '5', ...encerramento, recibo: ANEXO, arquivoRecibo });
  assert.deepEqual([chamadas[0].method, chamadas[0].url], ['PUT', `/api/anexos/${ANEXO.sha256}`]);
  assert.deepEqual(JSON.parse(chamadas[1].body), { ...encerramento, recibo: ANEXO });
  assert.equal(retorno.para, 'Descartado');

  falso(resposta(202, { operationId: OP1 }), estado('PUBLICADO'), resposta(200, { vestigio: { ...VESTIGIO, estado: 'Descartado' } }));
  await http.registrarEvento({ vestigioId: '5', ...encerramento });
  assert.deepEqual(JSON.parse(chamadas[0].body), encerramento);

  falso();
  await assert.rejects(http.registrarEvento({ vestigioId: '5', ...encerramento, recibo: ANEXO }), /recibo não está disponível/);
  assert.equal(chamadas.length, 0);
});

test('destinação: revogar vira POST /eventos e espera o ledger', async () => {
  falso(resposta(202, { operationId: OP1 }), estado('PUBLICADO'), resposta(200, { vestigio: { ...VESTIGIO, estado: 'Armazenado' } }));
  const retorno = await http.registrarEvento({ vestigioId: '5', tipo: 'revogarDeterminacao', justificativa: 'Decisão ilegível, reenviar.' });
  assert.deepEqual(JSON.parse(chamadas[0].body), { tipo: 'revogarDeterminacao', justificativa: 'Decisão ilegível, reenviar.' });
  assert.equal(retorno.para, 'Armazenado');
});

test('consultarArquivo: GET /api/arquivo só com os filtros preenchidos, codificados', async () => {
  const pagina = { itens: [], total: 0, pagina: 1, limite: 20, categorias: [] };
  falso(resposta(200, pagina));
  assert.deepEqual(await http.consultarArquivo({
    hash: ' ', procedimento: 'Caso Ipê', responsavel: '', categoria: 'ARMA_BRANCA', rotulo: ' re-2026-0016 ', lacre: 'LAC-1', coletaDe: '2026-10-01T00:00:00.000Z', ordenarPor: 'coleta', direcao: 'desc', pagina: 2,
  }), pagina);
  assert.equal(chamadas[0].url, `/api/arquivo?${new URLSearchParams({
    procedimento: 'Caso Ipê', categoria: 'ARMA_BRANCA', rotulo: 're-2026-0016', lacre: 'LAC-1', coletaDe: '2026-10-01T00:00:00.000Z', ordenarPor: 'coleta', direcao: 'desc', pagina: '2',
  })}`);
  falso(resposta(200, pagina));
  await http.consultarArquivo();
  assert.equal(chamadas[0].url, '/api/arquivo');
  falso(resposta(403, { codigo: 'ACESSO_NEGADO', mensagem: 'Seu perfil não tem permissão para esta operação.' }));
  await assert.rejects(http.consultarArquivo({}), (erro) => erro.status === 403);
});

test('administração de usuários: revogar permissão e resetar senha (202 + polling); a senha só vai no corpo', async () => {
  falso(resposta(202, { operationId: OP1 }), estado('PUBLICADO'));
  await http.revogarPermissao('7');
  assert.deepEqual([chamadas[0].method, chamadas[0].url], ['POST', '/api/usuarios/7/revogar-permissao']);
  falso(resposta(202, { operationId: OP1 }), estado('PUBLICADO'));
  await http.resetarSenha('7', 'provisoria-12345');
  assert.deepEqual([chamadas[0].url, JSON.parse(chamadas[0].body)], ['/api/usuarios/7/resetar-senha', { senhaProvisoria: 'provisoria-12345' }]);
  assert.ok(!chamadas.some((c) => c.url.includes('provisoria')), 'a senha nunca vai na URL');
  falso(resposta(409, { codigo: 'ULTIMO_ADMIN', mensagem: 'Não é permitido revogar a credencial do último administrador ativo.' }));
  await assert.rejects(http.revogarPermissao('1'), (erro) => erro.codigo === 'ULTIMO_ADMIN');
});

test('listarLaudos (DP-7/C4) lê /vestigios/:id/laudos e acrescenta geradoEm e simulado=false', async () => {
  const laudos = [{ versao: 1, hashLaudo: 'a'.repeat(64), conteudo: 'texto', emitidoEm: '2026-11-01T10:00:00.000Z', vigente: true }];
  falso(resposta(200, { laudos }));
  const resultado = await http.listarLaudos('5');
  assert.equal(chamadas[0].url, '/api/vestigios/5/laudos');
  assert.deepEqual(resultado.laudos, laudos);
  assert.equal(resultado.simulado, false);
  assert.match(resultado.geradoEm, /^\d{4}-\d{2}-\d{2}T/);
});

test('T-08 (api): comprovante e relatório compõem vestígio, linha do tempo, verificador e laudos; txId e bloco vêm do verificador', async () => {
  const vestigio = {
    ...VESTIGIO, id: '5', processoId: '1', rotuloRE: 'RE-2026-0005', tipo: 'Documento', estado: 'Coletado',
    procedimentoNumero: '9000001-30.2026.8.14.0001', procedimentoNome: 'Caso Ipê', procedimentoTipo: 'PROCESSO',
  };
  const evento = { seq: 1, tipo: 'cadastro', em: '2026-10-01T10:00:00.000Z', autorNome: 'Clara', para: 'Coletado', hash: 'h', confirmado: true };
  const integridade = { situacao: 'VERIFICADO', integro: true, hashRegistrado: 'a'.repeat(64), hashRecalculado: 'a'.repeat(64), ancoradoEm: evento.em, eventos: [{ seq: 1, ok: true, txId: 'tx9', bloco: 12 }] };
  falso(resposta(200, { vestigio }), resposta(200, { eventos: [evento] }), resposta(200, integridade), resposta(200, { laudos: [] }));
  const comprovante = await http.comprovanteDoVestigio('5');
  assert.deepEqual([comprovante.simulado, comprovante.verificacao.resultado, comprovante.vestigio.processo], [false, 'INTEGRO', '9000001-30.2026.8.14.0001 · Processo']);
  assert.equal(comprovante.vestigio.procedimentoNome, 'Caso Ipê');
  assert.deepEqual(comprovante.eventos.map((e) => [e.txId, e.bloco]), [['tx9', 12]]);
  assert.deepEqual(chamadas.map((c) => c.url).sort(), [
    '/api/vestigios/5', '/api/vestigios/5/integridade', '/api/vestigios/5/laudos', '/api/vestigios/5/linha-do-tempo',
  ], 'o comprovante não baixa a lista de procedimentos: o vestígio já traz o procedimento');

  falso(
    resposta(200, { vestigios: [vestigio], total: 1, pagina: 1, limite: 100 }),
    resposta(200, { vestigio }), resposta(200, { eventos: [evento] }), resposta(200, integridade), resposta(200, { laudos: [] }),
  );
  const relatorio = await http.relatorioDoProcesso('1');
  assert.equal(chamadas[0].url, `/api/vestigios?${new URLSearchParams({ pagina: '1', limite: '100', processoId: '1' })}`, 'só os vestígios do procedimento, paginados');
  assert.deepEqual([relatorio.resumo.total, relatorio.resumo.integros, relatorio.simulado, relatorio.processo.nomeOperacao], [1, 1, false, 'Caso Ipê']);
});

test('relatório do procedimento: lê todas as páginas e monta os comprovantes com no máximo 4 em paralelo', async () => {
  const doProcedimento = { processoId: '1', procedimentoNumero: 'N-1', procedimentoNome: 'Caso Ipê', procedimentoTipo: 'PROCESSO', tipo: 'Documento', estado: 'Coletado' };
  const vestigios = Array.from({ length: 9 }, (_, i) => ({ ...doProcedimento, id: `v${i}`, rotuloRE: `RE-2026-000${i}` }));
  const evento = { seq: 1, tipo: 'cadastro', em: '2026-10-01T10:00:00.000Z', autorNome: 'Clara', para: 'Coletado', hash: 'h', confirmado: true };
  const integridade = { situacao: 'VERIFICADO', integro: true, hashRegistrado: 'a'.repeat(64), hashRecalculado: 'a'.repeat(64), eventos: [] };
  let emAndamento = 0;
  let pico = 0;
  http.configurarFetch(async (url) => {
    const caminho = new URL(url, 'http://x').pathname;
    const consulta = new URL(url, 'http://x').searchParams;
    if (caminho === '/api/vestigios') {
      return consulta.get('pagina') === '1'
        ? resposta(200, { vestigios: vestigios.slice(0, 5), total: 9, pagina: 1, limite: 100 })
        : resposta(200, { vestigios: vestigios.slice(5), total: 9, pagina: 2, limite: 100 });
    }
    emAndamento += 1;
    pico = Math.max(pico, emAndamento);
    await new Promise((resolver) => { setImmediate(resolver); });
    emAndamento -= 1;
    const id = caminho.split('/')[3];
    if (caminho.endsWith('/linha-do-tempo')) return resposta(200, { eventos: [evento] });
    if (caminho.endsWith('/integridade')) return resposta(200, integridade);
    if (caminho.endsWith('/laudos')) return resposta(200, { laudos: [] });
    return resposta(200, { vestigio: vestigios.find((v) => v.id === id) });
  });
  const relatorio = await http.relatorioDoProcesso('1');
  assert.equal(relatorio.resumo.total, 9);
  assert.ok(pico <= 16, `no máximo 4 comprovantes em paralelo (4 requisições cada), medido: ${pico}`);
  assert.deepEqual(relatorio.itens.map((i) => i.id), vestigios.map((v) => v.id), 'a ordem do relatório é a da lista');
});

test('relatório de procedimento sem vestígios: o procedimento vem da lista de procedimentos; fora do escopo é "não encontrado"', async () => {
  const procedimento = { id: '3', numero: 'N-3', tipo: 'INQUERITO', nomeOperacao: 'Caso Aroeira' };
  falso(resposta(200, { vestigios: [], total: 0, pagina: 1, limite: 100 }), resposta(200, { processos: [procedimento], total: 1, pagina: 1, limite: 100 }));
  const relatorio = await http.relatorioDoProcesso('3');
  assert.deepEqual([relatorio.resumo.total, relatorio.processo.rotulo], [0, 'N-3 · Inquérito']);
  falso(resposta(200, { vestigios: [], total: 0, pagina: 1, limite: 100 }), resposta(200, { processos: [], total: 0, pagina: 1, limite: 100 }));
  await assert.rejects(http.relatorioDoProcesso('9'), /Processo não encontrado/);
});

test('R-05: pesquisarVestigios monta a consulta do contrato (lista de estados, true vira 1, "eu" literal) e recusa parâmetro desconhecido', async () => {
  const pagina = { vestigios: [], total: 0, pagina: 3, limite: 50 };
  falso(resposta(200, pagina));
  await http.pesquisarVestigios({
    pagina: 3, limite: 50, ordenarPor: 'rotulo', direcao: 'desc', estado: ['Recebido', 'EmPericia'], custodiante: 'eu', comprometida: true, rotulo: ' 0016 ', hash: ' ', processoId: '4',
  });
  assert.equal(chamadas[0].url, `/api/vestigios?${new URLSearchParams({
    pagina: '3', limite: '50', ordenarPor: 'rotulo', direcao: 'desc', estado: 'Recebido,EmPericia', custodiante: 'eu', comprometida: '1', rotulo: '0016', processoId: '4',
  })}`);
  await assert.rejects(http.pesquisarVestigios({ pseudonimo: 'x' }), /desconhecido: pseudonimo/);
  await assert.rejects(http.consultarArquivo({ processo: 'x' }), /desconhecido: processo/, 'o parâmetro antigo do Arquivo foi substituído por procedimento');
  assert.equal(chamadas.length, 1, 'nada vai à rede com parâmetro inválido');
});

test('R-05: obterPainel, listarMovimentacoes e listarMeusVinculos leem as rotas novas', async () => {
  const painel = { porEstado: {}, comprometidos: 0, pendencias: [], procedimentosVisiveis: 3 };
  falso(resposta(200, painel));
  assert.deepEqual(await http.obterPainel(), painel);
  assert.deepEqual([chamadas[0].method, chamadas[0].url], ['GET', '/api/painel']);

  const movimentacoes = { movimentacoes: [{ id: '1', tipo: 'transferir' }], total: 1, pagina: 1, limite: 20 };
  falso(resposta(200, movimentacoes));
  assert.deepEqual(await http.listarMovimentacoes({ rotulo: '0016', pagina: 2 }), movimentacoes);
  assert.equal(chamadas[0].url, `/api/movimentacoes?${new URLSearchParams({ rotulo: '0016', pagina: '2' })}`);
  await assert.rejects(http.listarMovimentacoes({ estado: 'Recebido' }), /desconhecido: estado/);

  const vinculos = { sujeitoAVinculo: true, vinculos: [{ processo: { id: '1' }, validaAte: null, situacao: 'VIGENTE', vestigios: 2 }] };
  falso(resposta(200, vinculos));
  assert.deepEqual(await http.listarMeusVinculos(), vinculos);
  assert.equal(chamadas[0].url, '/api/meus-vinculos');
});

test('B2: login guarda o cargo na sessão; criarUsuario envia o cargo só quando informado', async () => {
  const juiz = { id: '9', login: 'externo', nome: 'Elisa', perfil: 'externo', cargo: 'JUIZ', deveTrocarSenha: false };
  falso(resposta(200, { usuario: juiz }));
  await http.login({ login: 'externo', senha: 'senha-longa-123' });
  assert.equal(get(sessao).cargo, 'JUIZ');

  falso(resposta(202, { usuario: { id: '8', login: 'adv', nome: 'Ana', perfil: 'externo', cargo: 'ADVOGADO', situacao: 'GERADO' }, operacoes: [] }));
  const criado = await http.criarUsuario({ nome: 'Ana', login: 'adv', senha: 'senha-inicial-12', perfil: 'externo', cargo: 'ADVOGADO' });
  assert.deepEqual(JSON.parse(chamadas[0].body), { nome: 'Ana', login: 'adv', senha: 'senha-inicial-12', perfil: 'externo', cargo: 'ADVOGADO' });
  assert.equal(criado.cargo, 'ADVOGADO');
  falso(resposta(202, { usuario: { id: '7', situacao: 'GERADO' }, operacoes: [] }));
  await http.criarUsuario({ nome: 'C', login: 'c', senha: 'senha-inicial-12', perfil: 'central' });
  assert.ok(!('cargo' in JSON.parse(chamadas[0].body)));
});

test('T-04: conferirLacre faz POST em /conferir-lacre só com o número informado e devolve { confere, podeProsseguir }', async () => {
  falso(resposta(200, { confere: false, podeProsseguir: false }));
  assert.deepEqual(await http.conferirLacre({ vestigioId: 'v 1', lacreInformado: 'LAC-1' }), { confere: false, podeProsseguir: false });
  assert.equal(chamadas[0].url, '/api/vestigios/v%201/conferir-lacre');
  assert.equal(chamadas[0].method, 'POST');
  assert.deepEqual(JSON.parse(chamadas[0].body), { lacreInformado: 'LAC-1' });
});

test('RF13/RF14: registrarEvento repassa os dados de transporte ao servidor', async () => {
  const transporte = { saidaEm: '2026-10-01T11:00:00.000Z', motorista: 'José', placa: 'ABC1D23', codigoRastreamento: 'R-1' };
  falso(resposta(202, { operationId: 'urn:uuid:op' }), resposta(200, { estado: 'PUBLICADO' }), resposta(200, { vestigio: { id: '1', estado: 'EmTransporte' } }));
  await http.registrarEvento({ vestigioId: '1', tipo: 'transferir', destinoId: '2', transporte });
  assert.deepEqual(JSON.parse(chamadas[0].body), { tipo: 'transferir', destinoId: '2', transporte });
});

test('criarUsuario envia cargo, instituição e matrícula só quando informados', async () => {
  falso(resposta(202, { usuario: { id: '9', login: 'defesa' }, operacoes: [] }), resposta(202, { usuario: { id: '10', login: 'pessoa' }, operacoes: [] }));
  await http.criarUsuario({ nome: ' Davi ', login: 'defesa', senha: 'senha-longa-123', perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'DPE', matricula: ' 77 ' });
  assert.deepEqual(JSON.parse(chamadas[0].body), { nome: 'Davi', login: 'defesa', senha: 'senha-longa-123', perfil: 'externo', cargo: 'ADVOGADO', instituicao: 'DPE', matricula: '77' });
  await http.criarUsuario({ nome: 'Pessoa', login: 'pessoa', senha: 'senha-longa-123', perfil: 'perito', matricula: '  ' });
  assert.deepEqual(JSON.parse(chamadas[1].body), { nome: 'Pessoa', login: 'pessoa', senha: 'senha-longa-123', perfil: 'perito' });
});

test('vínculos: listar, conceder (envia o documento antes, pelo sha256) e revogar usam as rotas do administrador', async () => {
  const vinculo = { id: '5', processoId: '1', pseudonimo: 'Caso Ipê', procedimentoTipo: 'PROCESSO', situacao: 'VIGENTE' };
  const documento = { tipo: 'PORTARIA', numero: '1/2026', nome: 'portaria.pdf', tamanho: 3, sha256: 'a'.repeat(64) };
  const arquivoDocumento = { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  falso(resposta(200, { vinculos: [vinculo] }), resposta(201, { sha256: documento.sha256 }), resposta(201, { vinculo }), resposta(200, { vinculo: { id: '5', revogadoEm: 'x' } }));
  assert.deepEqual(await http.listarVinculos('7'), [vinculo]);
  assert.deepEqual([chamadas[0].url, chamadas[0].method], ['/api/usuarios/7/vinculos', 'GET']);

  assert.deepEqual(await http.concederVinculo({ usuarioId: '7', processoId: '1', documento, arquivoDocumento, validaAte: '2999-01-01T00:00:00.000Z' }), vinculo);
  assert.deepEqual([chamadas[1].url, chamadas[1].method], [`/api/anexos/${documento.sha256}`, 'PUT']);
  assert.deepEqual([chamadas[2].url, chamadas[2].method], ['/api/usuarios/7/vinculos', 'POST']);
  assert.deepEqual(JSON.parse(chamadas[2].body), { processoId: '1', documento, validaAte: '2999-01-01T00:00:00.000Z' });

  assert.deepEqual(await http.revogarVinculo({ usuarioId: '7', vinculoId: '5' }), { id: '5', revogadoEm: 'x' });
  assert.deepEqual([chamadas[3].url, chamadas[3].method], ['/api/usuarios/7/vinculos/5/revogar', 'POST']);
});

test('vínculo: sem o arquivo do documento nada é enviado; erro da API chega legível', async () => {
  falso();
  await assert.rejects(http.concederVinculo({ usuarioId: '7', processoId: '1', documento: { sha256: 'a'.repeat(64) } }), /arquivo do documento não está disponível/);
  assert.equal(chamadas.length, 0);
  falso(resposta(409, { codigo: 'VINCULO_JA_VIGENTE', mensagem: 'Este usuário já tem vínculo vigente com o procedimento.' }));
  await assert.rejects(http.revogarVinculo({ usuarioId: '7', vinculoId: '5' }), (erro) => erro.codigo === 'VINCULO_JA_VIGENTE' && /já tem vínculo vigente/.test(erro.message));
});

test('recusa e destinação passam os campos novos sem alteração (a API valida; o adaptador não os reescreve)', async () => {
  const pedido = { vestigioId: '3', tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: 'borrado' };
  falso(resposta(202, { operationId: 'op1' }), resposta(200, { estado: 'PUBLICADO' }), resposta(200, { vestigio: { estado: 'Coletado' } }));
  assert.equal((await http.registrarEvento(pedido)).para, 'Coletado');
  assert.deepEqual(JSON.parse(chamadas[0].body), { tipo: 'recusar', motivos: ['FAV_ILEGIVEL'], detalhamento: 'borrado' });
});
