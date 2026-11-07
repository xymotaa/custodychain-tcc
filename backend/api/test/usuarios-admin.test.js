// Autoria: Lucas Barros Mota (2026)
// Fatia 5: ações administrativas sobre o usuário. (1) Revogação da VC de permissão (RN17): o usuário continua autenticado,
// mas a próxima operação dele falha no chaincode (CC_CREDENCIAL_INVALIDA) e o domínio não muda. (2) Reset de senha pelo
// administrador (D1): chave nova sob a senha provisória, recuperação administrativa no ledger, senha e chave mudam JUNTAS.
// A parte de ponta a ponta usa a PILHA REAL (wallet, gateway e chaincode reais); as falhas parciais usam wallet/gateway falsos.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarApi } = require('../suporte-teste/falsos');
const { comPilha, usuarioPronto, entradaDe, cadastrar, SENHA_INICIAL, NOVA_SENHA } = require('../suporte-teste/cenarioDeVestigios');
const { comElenco, enviar, ler, integridade, cadastrarColetado } = require('../suporte-teste/elencoDeCustodia');

const SENHA_PROVISORIA = 'provisoria-do-admin-9';
const comApiFalsa = async (opcoes, corpo) => {
  const api = await iniciarApi(opcoes);
  try { await corpo(api); } finally { await api.fechar(); }
};
const idDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login).id;
const usuarioDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login);
const revogar = (api, cookie, usuarioId) => api.chamar('POST', `/api/usuarios/${usuarioId}/revogar-permissao`, { corpo: {}, cookie });
const resetar = (api, cookie, usuarioId, senhaProvisoria = SENHA_PROVISORIA) =>
  api.chamar('POST', `/api/usuarios/${usuarioId}/resetar-senha`, { corpo: { senhaProvisoria }, cookie });
const documentoDoDid = async (api, did) => JSON.parse(await api.ledger.avaliar('ResolverDid', did));

// ------------------------------------------------------------------------------------------ revogação de VC (RN17)

test('RN17 de ponta a ponta: o usuário opera, o admin revoga, a próxima operação vira FALHA (CC_CREDENCIAL_INVALIDA) e o estado fica intacto', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    const vestigioId = await cadastrarColetado(api, cookies.coletor); // o coletor opera normalmente
    const credencial = api.repositorio.credenciais.find((c) => c.titularId === id('coletor'));

    const revogacao = await revogar(api, cookies.administrador, id('coletor'));
    assert.equal(revogacao.status, 202, revogacao.texto);
    assert.match(revogacao.corpo.operationId, /^urn:uuid:/);
    // Entre o pedido e a confirmação o MySQL ainda enxerga a VC como vigente: a transferência é aceita (202)...
    const transferencia = await enviar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.equal(transferencia.status, 202);
    await api.drenar();

    // ... e o chaincode a recusa. A outbox marca FALHA e o domínio não muda.
    const operacao = (await api.chamar('GET', `/api/operacoes/${transferencia.corpo.operationId}`, { cookie: cookies.coletor })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'CC_CREDENCIAL_INVALIDA']);
    const vestigio = await ler(api, cookies.coletor, vestigioId);
    assert.deepEqual([vestigio.estado, vestigio.transferencia, vestigio.responsavelId], ['Coletado', null, id('coletor')]);
    assert.equal(api.banco.custodia.movimentacoes[0].situacao, 'FALHA');
    assert.equal((await integridade(api, cookies.administrador, vestigioId)).integro, true);

    // Projeção: CREDENCIAL.situacao = REVOGADA; o ledger também diz que não vale.
    assert.equal(credencial.situacao, 'REVOGADA');
    const verificacao = JSON.parse(await api.ledger.avaliar('VerificarCredencial', credencial.identificador));
    assert.deepEqual([verificacao.valido, verificacao.motivo], [false, 'Credencial revogada.']);

    // O usuário continua autenticado; a API só o barra de assinar novas operações.
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie: cookies.coletor })).status, 200);
    const barrado = await enviar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
    assert.deepEqual([barrado.status, barrado.corpo.codigo], [403, 'SEM_CREDENCIAL_VIGENTE']);
    const cadastro = await cadastrar(api, cookies.coletor, entradaDe({ lacre: 'LAC-OUTRO-1' }));
    assert.equal(cadastro.status, 403);
    assert.ok(api.eventosDeAuditoria.some((e) => e.acao === 'VC_REVOGADA' && e.intervenienteId === api.admin.id));
  });
});

test('revogar: só o administrador, usuário inexistente, sem VC vigente e operação já em andamento', async () => {
  await comElenco({}, async ({ api, elenco }) => {
    const { cookies, id } = elenco;
    assert.equal((await revogar(api, cookies.central, id('coletor'))).status, 403);
    assert.equal((await revogar(api, undefined, id('coletor'))).status, 401);
    assert.equal((await revogar(api, cookies.administrador, '999')).status, 404);
    assert.equal((await revogar(api, cookies.administrador, 'abc')).status, 404);

    assert.equal((await revogar(api, cookies.administrador, id('perito'))).status, 202);
    const emAndamento = await revogar(api, cookies.administrador, id('perito'));
    assert.deepEqual([emAndamento.status, emAndamento.corpo.codigo], [409, 'OPERACAO_EM_ANDAMENTO']);
    await api.drenar();
    const jaRevogada = await revogar(api, cookies.administrador, id('perito'));
    assert.deepEqual([jaRevogada.status, jaRevogada.corpo.codigo], [409, 'SEM_CREDENCIAL_VIGENTE']);
  });
});

test('revogar: nunca a VC do último administrador ativo (auto-revogação protegida); com dois admins, só até sobrar um', async () => {
  await comPilha({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    const sozinho = await revogar(api, cookieAdmin, api.admin.id);
    assert.deepEqual([sozinho.status, sozinho.corpo.codigo], [409, 'ULTIMO_ADMIN']);

    const cookieSegundo = await usuarioPronto(api, cookieAdmin, 'segundo-admin', 'administrador', 'Segundo Admin');
    assert.equal((await revogar(api, cookieAdmin, idDe(api, 'segundo-admin'))).status, 202);
    await api.drenar();
    const restante = await revogar(api, cookieAdmin, api.admin.id);
    assert.deepEqual([restante.status, restante.corpo.codigo], [409, 'ULTIMO_ADMIN'], 'o segundo já perdeu a VC: o primeiro é o último apto');
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie: cookieSegundo })).status, 200, 'revogado continua autenticado');
  });
});

// ------------------------------------------------------------------------------------------ reset de senha (D1)

test('reset de ponta a ponta: chave e senha mudam juntas, a chave antiga cai no ledger e o usuário troca a senha no próximo login', async () => {
  await comPilha({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    const cookieAntigo = await usuarioPronto(api, cookieAdmin, 'maria', 'perito', 'Maria Perita');
    const antes = usuarioDe(api, 'maria');
    const chaveAntiga = antes.keyId;
    const senhaHashAntigo = antes.senhaHash;

    const pedido = await resetar(api, cookieAdmin, antes.id);
    assert.equal(pedido.status, 202, pedido.texto);
    // Nada muda antes da confirmação do ledger: senha e chave seguem as antigas.
    assert.deepEqual([usuarioDe(api, 'maria').senhaHash, usuarioDe(api, 'maria').keyId, usuarioDe(api, 'maria').deveTrocarSenha], [senhaHashAntigo, chaveAntiga, false]);
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie: cookieAntigo })).status, 200);
    await api.drenar();

    const depois = { ...usuarioDe(api, 'maria') };
    assert.notEqual(depois.keyId, chaveAntiga);
    assert.notEqual(depois.senhaHash, senhaHashAntigo);
    assert.equal(depois.deveTrocarSenha, true);
    const documento = await documentoDoDid(api, depois.did);
    assert.deepEqual(documento.capabilityInvocation, [depois.keyId]);
    assert.equal(documento.verificationMethod.find((m) => m.id === chaveAntiga).status, 'COMPROMISED');
    assert.equal(documento.recoveredByDid, api.admin.did);
    assert.equal(depois.publicKeyMultibase, documento.verificationMethod.find((m) => m.id === depois.keyId).publicKeyMultibase);

    // Sessões antigas caíram; a senha antiga não entra mais; a provisória entra e exige a troca (D1).
    assert.equal((await api.chamar('GET', '/api/sessao', { cookie: cookieAntigo })).status, 401);
    assert.equal((await api.entrar('maria', NOVA_SENHA)).status, 401);
    const cookieNovo = await api.cookieDeEntrada('maria', SENHA_PROVISORIA);
    const bloqueada = await api.chamar('GET', '/api/vestigios', { cookie: cookieNovo });
    assert.deepEqual([bloqueada.status, bloqueada.corpo.codigo], [403, 'TROCA_SENHA_OBRIGATORIA']);
    const troca = await api.chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: SENHA_PROVISORIA, novaSenha: 'senha-definitiva-da-maria' }, cookie: cookieNovo });
    assert.equal(troca.status, 202, troca.texto);
    await api.drenar();
    assert.equal(usuarioDe(api, 'maria').deveTrocarSenha, false);
    assert.notEqual(usuarioDe(api, 'maria').keyId, depois.keyId, 'a troca rotaciona de novo: o admin deixa de conhecer a chave');
    assert.equal((await api.entrar('maria', SENHA_PROVISORIA)).status, 401);
    assert.equal((await api.entrar('maria', 'senha-definitiva-da-maria')).status, 200);
    assert.ok(api.eventosDeAuditoria.some((e) => e.acao === 'SENHA_RESETADA'));
  });
});

test('reset: a senha provisória nunca aparece em log, banco, auditoria nem na operação', async () => {
  await comPilha({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    await usuarioPronto(api, cookieAdmin, 'joao', 'coletor', 'João Coletor');
    const pedido = await resetar(api, cookieAdmin, idDe(api, 'joao'));
    await api.drenar();
    const tudo = JSON.stringify([api.logsDeErro, api.banco.ledger.linhas, api.eventosDeAuditoria, [...api.repositorio.usuarios.values()], pedido.corpo]);
    assert.ok(!tudo.includes(SENHA_PROVISORIA));
    assert.ok(!(await api.ledger.avaliar('ResolverDid', usuarioDe(api, 'joao').did)).includes(SENHA_PROVISORIA));
  });
});

test('reset: validações (admin, senha mínima, próprio admin, usuário inexistente ou inativo, operação em andamento)', async () => {
  await comApiFalsa({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    const cookieUsuario = await usuarioProntoFalso(api, cookieAdmin, 'ana');
    const alvo = idDe(api, 'ana');
    assert.equal((await resetar(api, cookieUsuario, alvo)).status, 403);
    assert.equal((await resetar(api, undefined, alvo)).status, 401);
    assert.equal((await resetar(api, cookieAdmin, alvo, 'curta')).status, 400, 'senha curta');
    assert.equal((await resetar(api, cookieAdmin, alvo, null)).status, 400, 'sem senha');
    assert.equal((await resetar(api, cookieAdmin, api.admin.id)).status, 400, 'a própria conta');
    assert.equal((await resetar(api, cookieAdmin, '999')).status, 404);
    const inativo = await api.chamar('POST', '/api/usuarios', { corpo: { nome: 'Ina Ativa', senha: 'senha-inicial-12', login: 'ina', perfil: 'coletor' }, cookie: cookieAdmin });
    assert.equal(inativo.status, 202);
    const gerado = await resetar(api, cookieAdmin, idDe(api, 'ina'));
    assert.deepEqual([gerado.status, gerado.corpo.codigo], [409, 'USUARIO_INATIVO'], 'ainda não ativado');
    await api.drenar();

    assert.equal((await resetar(api, cookieAdmin, alvo)).status, 202);
    assert.deepEqual([(await resetar(api, cookieAdmin, alvo)).status], [409]);
  });
});

async function usuarioProntoFalso(api, cookieAdmin, login) {
  const { usuarioPronto: criar } = require('../suporte-teste/cenarioDeVestigios');
  return criar(api, cookieAdmin, login, 'coletor', 'Ana Coletora');
}

test('reset, falha parcial 1: a wallet cai antes de preparar a chave; nada muda e a senha antiga continua valendo', async () => {
  await comApiFalsa({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    await usuarioProntoFalso(api, cookieAdmin, 'ana');
    const antes = { ...usuarioDe(api, 'ana') };
    api.carteira.falharNaProxima('prepararRecuperacao');
    const falha = await resetar(api, cookieAdmin, antes.id);
    assert.equal(falha.status, 503);
    assert.deepEqual(api.banco.ledger.linhas.filter((l) => l.evento.startsWith('SENHA_RESETAR')), []);
    assert.equal(usuarioDe(api, 'ana').senhaHash, antes.senhaHash);
    assert.equal((await api.entrar('ana', 'nova-senha-bem-forte')).status, 200);
    assert.equal((await resetar(api, cookieAdmin, antes.id)).status, 202, 'retomável: o mesmo pedido funciona depois');
  });
});

test('reset, falha parcial 2: o ledger recusa em definitivo; a operação é FALHA, o estado anterior fica e o reset é refeito', async () => {
  await comApiFalsa({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    await usuarioProntoFalso(api, cookieAdmin, 'ana');
    const antes = { ...usuarioDe(api, 'ana') };
    api.gateway.falharAntes(api.gateway.definitiva('CC_VERSAO_CONFLITANTE'));
    const pedido = await resetar(api, cookieAdmin, antes.id);
    assert.equal(pedido.status, 202);
    await api.drenar();
    const operacao = (await api.chamar('GET', `/api/operacoes/${pedido.corpo.operationId}`, { cookie: cookieAdmin })).corpo;
    assert.deepEqual([operacao.estado, operacao.erro.codigo], ['FALHA', 'CC_VERSAO_CONFLITANTE']);
    const intacto = usuarioDe(api, 'ana');
    assert.deepEqual([intacto.senhaHash, intacto.keyId, intacto.deveTrocarSenha], [antes.senhaHash, antes.keyId, false]);
    assert.equal((await api.entrar('ana', 'nova-senha-bem-forte')).status, 200);

    assert.equal((await resetar(api, cookieAdmin, antes.id, 'outra-provisoria-12')).status, 202);
    await api.drenar();
    assert.equal(usuarioDe(api, 'ana').deveTrocarSenha, true);
    assert.equal((await api.entrar('ana', 'outra-provisoria-12')).status, 200);
  });
});

test('reset, falha parcial 3: o ledger confirma e a projeção falha; a outbox retoma sozinha sem duplicar nem perder a troca', async () => {
  let projecaoFalha = true;
  await comApiFalsa({ projecaoFalha: (evento) => projecaoFalha && evento === 'SENHA_RESETAR' }, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    await usuarioProntoFalso(api, cookieAdmin, 'ana');
    const antes = { ...usuarioDe(api, 'ana') };
    const pedido = await resetar(api, cookieAdmin, antes.id);
    assert.equal(pedido.status, 202);
    await api.drenar();
    // O ledger já recuperou a chave, mas o MySQL ainda não: continua tudo como antes e a operação segue pendente.
    assert.equal(usuarioDe(api, 'ana').keyId, antes.keyId);
    assert.equal(api.banco.ledger.linhas.find((l) => l.operationId === pedido.corpo.operationId).estado, 'PENDENTE');
    assert.equal(api.gateway.dids.get(antes.did).documentVersion, 4);

    projecaoFalha = false;
    api.avancar(60_000);
    await api.drenar();
    assert.equal(api.banco.ledger.linhas.find((l) => l.operationId === pedido.corpo.operationId).estado, 'PUBLICADO');
    assert.deepEqual([usuarioDe(api, 'ana').deveTrocarSenha, usuarioDe(api, 'ana').keyId !== antes.keyId], [true, true]);
    assert.equal(api.gateway.dids.get(antes.did).documentVersion, 4, 'o reenvio idempotente não aplicou a recuperação duas vezes');
    assert.equal((await api.entrar('ana', SENHA_PROVISORIA)).status, 200);
  });
});
