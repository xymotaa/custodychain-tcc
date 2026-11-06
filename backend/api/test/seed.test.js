// Autoria: Lucas Barros Mota (2026)
// Bootstrap do administrador (./custody.sh seed): idempotência, retomada e recusas, com falsos.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarConfigurarAdminInicial } = require('../src/application/configurarAdminInicial');
const { gerarHashDeSenha, conferirSenha } = require('../src/infra/hashSenha');
const { ErroDeServico } = require('../src/infra/clienteDeServico');

const SENHA = 'senha-longa-do-admin';
const PARAMETROS = { n: 1024, r: 8, p: 1 };
const PUBLICA = 'z6MkwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw1';

function criarCenario() {
  const estado = { usuarios: [], credenciais: [], proximoId: 1, auditoria: [], wallet: new Map(), ledger: new Map(), ledgerCredenciais: new Map(), contagens: { bootstrap: 0, criarChave: 0, emitir: 0 } };
  const repositorio = {
    buscarPorLogin: async (login) => estado.usuarios.find((u) => u.login === login) ?? null,
    buscarPorId: async (id) => estado.usuarios.find((u) => u.id === id) ?? null,
    existeAdminAtivo: async () => estado.usuarios.some((u) => u.perfilCodigo === 'ADMIN' && u.situacao === 'ATIVO'),
    criarAdminPendente: async ({ login, nome, did, senhaHash }) => {
      const id = String(estado.proximoId++);
      estado.usuarios.push({ id, login, nome, did, senhaHash, perfilCodigo: 'ADMIN', identidadeEstado: 'PENDENTE_ATIVACAO', situacao: 'GERADO', keyId: null, publicKeyMultibase: null });
      return id;
    },
    ativarIdentidade: async ({ id, keyId, publicKeyMultibase }) => {
      Object.assign(estado.usuarios.find((u) => u.id === id), { keyId, publicKeyMultibase, identidadeEstado: 'ATIVA', situacao: 'ATIVO' });
    },
    buscarCredencialDePermissaoVigente: async (titularId) => estado.credenciais.find((c) => c.titularId === titularId) ?? null,
    inserirCredencialDePermissao: async (c) => { estado.credenciais.push(c); },
  };
  const naoEncontrado = (servico, codigo) => new ErroDeServico(servico, 404, codigo, 'não encontrado');
  const carteira = {
    consultarIdentidade: async (did) => {
      if (!estado.wallet.has(did)) throw naoEncontrado('wallet', 'WALLET_IDENTIDADE_NAO_ENCONTRADA');
      const { keyId, publicKeyMultibase } = estado.wallet.get(did);
      return { did, keyId, publicKeyMultibase };
    },
    criarIdentidade: async ({ did, senha, tipoChave }) => {
      assert.equal(tipoChave, 'admin');
      estado.contagens.criarChave += 1;
      const identidade = { keyId: `${did}#auth-1`, publicKeyMultibase: PUBLICA, senha };
      estado.wallet.set(did, identidade);
      return { did, keyId: identidade.keyId, publicKeyMultibase: PUBLICA };
    },
    abrirSessao: async ({ did, senha }) => {
      assert.equal(estado.wallet.get(did).senha, senha);
      return { handle: 'handle-fake', keyId: estado.wallet.get(did).keyId, publicKeyMultibase: PUBLICA };
    },
    assinarCredencial: async (_handle, credencial) => ({ ...credencial, proof: { proofValue: 'assinatura' } }),
    encerrarSessao: async () => {},
  };
  const gateway = {
    resolverDid: async (did) => {
      if (!estado.ledger.has(did)) throw naoEncontrado('gateway', 'CC_DID_NAO_ENCONTRADO');
      return estado.ledger.get(did);
    },
    bootstrapAdmin: async ({ did, verificationMethodId, publicKeyMultibase }) => {
      estado.contagens.bootstrap += 1;
      if (estado.falharBootstrap) throw new ErroDeServico('gateway', 0, 'INDISPONIVEL', 'fora do ar');
      if ([...estado.ledger.keys()].length > 0) throw new ErroDeServico('gateway', 409, 'CC_BOOTSTRAP_CONCLUIDO', 'já concluído');
      const documento = { did, status: 'ATIVO', verificationMethod: [{ id: verificationMethodId, publicKeyMultibase, status: 'ACTIVE' }] };
      estado.ledger.set(did, documento);
      return documento;
    },
    emitirCredencialPermissao: async (credencial) => {
      estado.contagens.emitir += 1;
      estado.ledgerCredenciais.set(credencial.id, { valido: !estado.vcInvalida });
      return { credencialId: credencial.id };
    },
    verificarCredencial: async (id) => estado.ledgerCredenciais.get(id) ?? { valido: false, motivo: 'inexistente' },
  };
  const auditoria = { registrar: async (e) => { estado.auditoria.push(e.acao); } };
  const configurar = criarConfigurarAdminInicial({
    repositorio, carteira, gateway, auditoria,
    conferirSenha, gerarHashDeSenha: (senha) => gerarHashDeSenha(senha, PARAMETROS),
    agora: () => new Date('2027-01-15T08:00:00.000Z'),
  });
  return { estado, configurar };
}

const dados = { login: 'ana.admin', nome: 'Ana Administradora', senha: SENHA };

test('primeira execução cria usuário, chave, DID no ledger, projeção e VC válida', async () => {
  const { estado, configurar } = criarCenario();
  const resultado = await configurar(dados);

  const usuario = estado.usuarios[0];
  assert.equal(usuario.identidadeEstado, 'ATIVA');
  assert.equal(usuario.situacao, 'ATIVO');
  assert.equal(usuario.publicKeyMultibase, PUBLICA);
  assert.equal(usuario.keyId, `${usuario.did}#auth-1`);
  assert.match(usuario.did, /^did:legal:admin:[0-9a-f]{32}$/);
  assert.ok(!usuario.did.includes('ana'), 'o DID nunca deriva do login (RN15)');
  assert.ok(!usuario.senhaHash.includes(SENHA));
  assert.ok(await conferirSenha(SENHA, usuario.senhaHash));
  assert.equal(estado.ledger.get(usuario.did).status, 'ATIVO');
  assert.equal(estado.credenciais.length, 1);
  assert.equal(estado.credenciais[0].emissorId, usuario.id);
  assert.equal(estado.credenciais[0].validaAte.toISOString(), '2028-01-15T08:00:00.000Z');
  assert.equal(resultado.credencialEmitidaAgora, true);
  assert.deepEqual(estado.auditoria, ['SEED_ADMIN']);
});

test('segunda execução é idempotente: não duplica usuário, chave, bootstrap, VC nem auditoria', async () => {
  const { estado, configurar } = criarCenario();
  const primeira = await configurar(dados);
  const hashAntes = estado.usuarios[0].senhaHash;
  const segunda = await configurar(dados);

  assert.equal(estado.usuarios.length, 1);
  assert.equal(estado.usuarios[0].senhaHash, hashAntes, 'senha não é sobrescrita');
  assert.deepEqual(estado.contagens, { bootstrap: 1, criarChave: 1, emitir: 1 });
  assert.equal(segunda.did, primeira.did);
  assert.equal(segunda.credencialId, primeira.credencialId);
  assert.equal(segunda.credencialEmitidaAgora, false);
  assert.deepEqual(estado.auditoria, ['SEED_ADMIN']);
});

test('retoma depois de falha no bootstrap do ledger sem recriar usuário nem chave', async () => {
  const { estado, configurar } = criarCenario();
  estado.falharBootstrap = true;
  await assert.rejects(configurar(dados), (erro) => erro instanceof ErroDeServico);
  assert.equal(estado.usuarios[0].identidadeEstado, 'PENDENTE_ATIVACAO');
  assert.equal(estado.ledger.size, 0);

  estado.falharBootstrap = false;
  await configurar(dados);
  assert.equal(estado.usuarios.length, 1);
  assert.equal(estado.contagens.criarChave, 1, 'a chave da primeira tentativa foi reaproveitada');
  assert.equal(estado.usuarios[0].identidadeEstado, 'ATIVA');
  assert.equal(estado.credenciais.length, 1);
});

test('retomada com outra senha é recusada sem alterar nada', async () => {
  const { estado, configurar } = criarCenario();
  await configurar(dados);
  const hash = estado.usuarios[0].senhaHash;
  await assert.rejects(configurar({ ...dados, senha: 'outra-senha-bem-longa' }), /outra senha/);
  assert.equal(estado.usuarios[0].senhaHash, hash);
});

test('recusa um segundo administrador, login de outro perfil e entradas inválidas', async () => {
  const { estado, configurar } = criarCenario();
  await configurar(dados);
  await assert.rejects(configurar({ ...dados, login: 'outro.admin' }), /Já existe um administrador ativo/);
  estado.usuarios.push({ id: '9', login: 'perito', perfilCodigo: 'PERITO', senhaHash: 'x' });
  await assert.rejects(configurar({ ...dados, login: 'perito' }), /não é administrador/);
  await assert.rejects(configurar({ ...dados, senha: 'curta' }), /entre 12 e 200/);
  await assert.rejects(configurar({ ...dados, login: 'Ana Admin' }), /login/);
  await assert.rejects(configurar({ ...dados, nome: '   ' }), /nome/);
});

test('recusa quando o ledger já tem outro administrador de bootstrap', async () => {
  const { estado, configurar } = criarCenario();
  estado.ledger.set('did:legal:admin:00000000000000000000000000000000', { status: 'ATIVO', verificationMethod: [] });
  await assert.rejects(configurar(dados), /outro administrador de bootstrap/);
  assert.equal(estado.credenciais.length, 0);
});

test('detecta chave do banco diferente da wallet e VC que o ledger não valida', async () => {
  const cenario = criarCenario();
  await cenario.configurar(dados);
  cenario.estado.usuarios[0].publicKeyMultibase = 'z6MkOutraChaveDoBanco11111111111111111111111';
  await assert.rejects(cenario.configurar(dados), /difere da chave da wallet/);

  const outro = criarCenario();
  outro.estado.vcInvalida = true;
  await assert.rejects(outro.configurar(dados), /não validou a VC/);
});

test('re-emite a VC quando a vigente deixou de ser válida no ledger', async () => {
  const { estado, configurar } = criarCenario();
  const primeira = await configurar(dados);
  estado.ledgerCredenciais.set(primeira.credencialId, { valido: false });
  const segunda = await configurar(dados);
  assert.notEqual(segunda.credencialId, primeira.credencialId);
  assert.equal(estado.contagens.emitir, 2);
});
