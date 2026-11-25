// Autoria: Lucas Barros Mota (2026)
// API real + wallet real + gateway real + chaincode real (stub em memória): o ciclo completo de usuário e a
// rotação de chave, SEM mocks de assinatura. É o que garante que os comandos que a API monta e a wallet assina
// são aceitos pelas validações do gateway e do chaincode.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { iniciarPilhaReal } = require('../suporte-teste/pilhaReal');
const { montarEnvelopeDeOperacao } = require('../src/domain/envelopeAssinado');

const SENHA_INICIAL = 'senha-inicial-12';
const NOVA_SENHA = 'nova-senha-bem-forte';

const comPilha = async (opcoes, corpo) => {
  const pilha = await iniciarPilhaReal(opcoes);
  try { await corpo(pilha); } finally { await pilha.fechar(); }
};
const usuarioDe = (api, login) => [...api.repositorio.usuarios.values()].find((u) => u.login === login);
const documentoNoLedger = async (api, did) => JSON.parse(await api.ledger.avaliar('ResolverDid', did));
const criar = (api, cookie, dados) => api.chamar('POST', '/api/usuarios', { corpo: { nome: 'Fulano', senha: SENHA_INICIAL, ...dados }, cookie });

test('cada perfil: DID registrado, ativado e VC emitida de verdade; o usuário entra e fica ATIVO no MySQL', async () => {
  await comPilha({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    const perfis = [['central', 'did:legal:custodian', 'CUSTODIA'], ['coletor', 'did:legal:delegate', 'COLETOR'],
      ['perito', 'did:legal:expert', 'PERITO'], ['externo', 'did:legal:judge', 'EXTERNO'], ['administrador', 'did:legal:admin', 'ADMIN']];
    for (const [perfil] of perfis) assert.equal((await criar(api, cookie, { login: `u-${perfil}`, perfil, ...(perfil === 'externo' ? { cargo: 'JUIZ' } : {}) })).status, 202, perfil);
    await api.drenar();

    for (const [perfil, metodo, codigoVc] of perfis) {
      const usuario = usuarioDe(api, `u-${perfil}`);
      assert.equal(usuario.situacao, 'ATIVO', perfil);
      assert.equal(usuario.identidadeEstado, 'ATIVA', perfil);
      const documento = await documentoNoLedger(api, usuario.did);
      assert.equal(documento.status, 'ATIVO', perfil);
      assert.ok(usuario.did.startsWith(`${metodo}:`));
      assert.equal(documento.verificationMethod[0].publicKeyMultibase, usuario.publicKeyMultibase);
      assert.equal(documento.didEmissor, api.admin.did, 'ativado pelo admin');
      const [credencial] = api.repositorio.credenciais.filter((c) => c.titularId === usuario.id);
      const verificacao = JSON.parse(await api.ledger.avaliar('VerificarCredencial', credencial.identificador));
      assert.equal(verificacao.valido, true, perfil);
      const gravada = JSON.parse(await api.ledger.avaliar('ObterCredencial', credencial.identificador));
      assert.equal(gravada.perfil, codigoVc);
      assert.equal(gravada.didEmissor, api.admin.did);

      const entrada = await api.entrar(`u-${perfil}`, SENHA_INICIAL);
      assert.equal(entrada.status, 200, perfil);
      assert.equal(entrada.corpo.usuario.deveTrocarSenha, true);
    }
    assert.deepEqual(await api.banco.ledger.contarPorEstado(), { PUBLICADO: 15 });
  });
});

test('troca de senha: rotação com dupla prova aceita pelo chaincode; chave antiga aposentada; sessão e login seguem com a nova', async () => {
  await comPilha({}, async (api) => {
    const cookieAdmin = await api.cookieDeEntrada();
    await criar(api, cookieAdmin, { login: 'perito', perfil: 'perito' });
    await api.drenar();
    const antes = { ...usuarioDe(api, 'perito') };
    const cookie = await api.cookieDeEntrada('perito', SENHA_INICIAL);

    const bloqueado = await api.chamar('GET', '/api/usuarios', { cookie });
    assert.equal(bloqueado.corpo.codigo, 'TROCA_SENHA_OBRIGATORIA');
    const resposta = await api.chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: SENHA_INICIAL, novaSenha: NOVA_SENHA }, cookie });
    assert.equal(resposta.status, 202);
    assert.equal(usuarioDe(api, 'perito').keyId, antes.keyId, 'até o ledger confirmar nada muda');
    await api.drenar();

    const depois = usuarioDe(api, 'perito');
    assert.equal(depois.keyId, `${antes.did}#key-2`);
    assert.equal(depois.deveTrocarSenha, false);
    const documento = await documentoNoLedger(api, antes.did);
    assert.deepEqual(documento.verificationMethod.map((m) => [m.id, m.status]), [[antes.keyId, 'RETIRED'], [`${antes.did}#key-2`, 'ACTIVE']]);
    assert.equal(documento.verificationMethod[1].publicKeyMultibase, depois.publicKeyMultibase);
    assert.equal(documento.keySequence, 2);

    assert.equal((await api.chamar('GET', '/api/sessao', { cookie })).corpo.usuario.deveTrocarSenha, false);
    assert.equal((await api.entrar('perito', SENHA_INICIAL)).status, 401, 'a senha provisória não abre mais nada');
    assert.equal((await api.entrar('perito', NOVA_SENHA)).status, 200);

    // A wallet agora só assina com a chave nova, inclusive na sessão que já estava aberta.
    const { handleDaWallet } = [...api.sessoes.sessoes.values()].find((sessao) => sessao.intervenienteId === antes.id);
    const envelope = (keyId) => montarEnvelopeDeOperacao({ operation: 'LAUDO_EMITIR', payload: { assetId: '1' }, signerDid: antes.did, keyId, agora: () => new Date(api.relogio.agora) });
    const assinada = await api.carteira.assinarOperacao(handleDaWallet, envelope(depois.keyId));
    assert.match(assinada.signature, /^[A-Za-z0-9_-]{86}$/);
    await assert.rejects(api.carteira.assinarOperacao(handleDaWallet, envelope(antes.keyId)), (erro) => erro.status === 400,
      'a chave antiga não assina mais, nem na sessão que já estava aberta');
    const linhas = api.armazenamento.banco.prepare('SELECT key_id, status FROM identity_keys WHERE did = ? ORDER BY key_sequence').all(antes.did);
    assert.deepEqual(linhas.map((l) => ({ ...l })), [{ key_id: antes.keyId, status: 'RETIRED' }, { key_id: `${antes.did}#key-2`, status: 'ACTIVE' }]);
    assert.equal(api.armazenamento.banco.prepare('SELECT COUNT(*) AS n FROM pending_key_rotations').get().n, 0);
  });
});

test('falha transitória do Fabric (conflito de leitura, 502 no gateway): a outbox repete os mesmos bytes e conclui', async () => {
  let falhasRestantes = 2;
  await comPilha({
    ledger: (ledger) => {
      const submeter = ledger.submeter;
      ledger.submeter = async (funcao, ...argumentos) => {
        if (funcao === 'AtivarDidV2' && falhasRestantes > 0) {
          falhasRestantes -= 1;
          throw new Error('MVCC_READ_CONFLICT');
        }
        return submeter(funcao, ...argumentos);
      };
    },
  }, async (api) => {
    const cookie = await api.cookieDeEntrada();
    await criar(api, cookie, { login: 'central', perfil: 'central' });
    await api.drenar();
    const estados = () => api.banco.ledger.linhas.map((l) => l.estado);
    assert.deepEqual(estados(), ['PUBLICADO', 'PENDENTE', 'PENDENTE']);
    assert.equal(api.banco.ledger.linhas[1].erroCodigo, 'GW_LEDGER_INDISPONIVEL');
    assert.equal(usuarioDe(api, 'central').identidadeEstado, 'PENDENTE_ATIVACAO');

    for (let i = 0; i < 6 && usuarioDe(api, 'central').situacao !== 'ATIVO'; i += 1) {
      api.avancar(30_000);
      await api.drenar();
    }
    assert.equal(usuarioDe(api, 'central').situacao, 'ATIVO');
    assert.equal(api.banco.ledger.linhas[1].tentativas, 3);
    assert.equal(falhasRestantes, 0);
  });
});

test('rejeição definitiva do chaincode (CC_JANELA_TEMPORAL): FALHA sem mudar o domínio; o mesmo POST retoma e conclui', async () => {
  await comPilha({}, async (api) => {
    const cookie = await api.cookieDeEntrada();
    await criar(api, cookie, { login: 'central', perfil: 'central' });
    // O relógio do ledger anda 11 min à frente do da API: as assinaturas (válidas por 10 min) já vencidas lá.
    api.ledger.ctx.definirHorario(new Date(api.relogio.agora + 11 * 60 * 1000).toISOString());
    await api.drenar();

    assert.deepEqual(api.banco.ledger.linhas.map((l) => l.estado), ['FALHA', 'FALHA', 'FALHA']);
    assert.equal(api.banco.ledger.linhas[0].erroCodigo, 'CC_JANELA_TEMPORAL');
    assert.equal(usuarioDe(api, 'central').situacao, 'GERADO');
    assert.equal(usuarioDe(api, 'central').identidadeEstado, 'DESCONHECIDA');

    api.relogio.agora += 11 * 60 * 1000; // o relógio da API alcança o do ledger
    const retomada = await criar(api, cookie, { login: 'central', perfil: 'central' });
    assert.equal(retomada.status, 202);
    await api.drenar();
    assert.equal(usuarioDe(api, 'central').situacao, 'ATIVO');
    assert.equal((await documentoNoLedger(api, usuarioDe(api, 'central').did)).status, 'ATIVO');
  });
});
