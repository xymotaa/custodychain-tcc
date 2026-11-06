// Autoria: Lucas Barros Mota (2026)
// Bootstrap do primeiro administrador (./custody.sh seed). Idempotente e retomável: cada etapa confere o
// estado atual antes de agir, então rodar de novo depois de uma falha no meio continua de onde parou,
// sem duplicar nem sobrescrever (a senha, a chave e o DID existentes nunca são trocados).
//
// Etapas: (1) interveniente pendente no MySQL, com DID de sufixo aleatório (nunca o login: RN15/RNF17);
// (2) chave Ed25519 criada e custodiada pela wallet, cifrada pela senha; (3) bootstrap do DID admin no
// chaincode (já nasce ATIVO e inicializa a governança); (4) projeção da identidade no MySQL;
// (5) VC de permissão do admin, assinada pela wallet e verificada no ledger.
//
// deve_trocar_senha = 0 para este administrador: ele mesmo escolhe a senha no seed, então forçar uma
// troca no primeiro acesso seria inútil (a troca obrigatória é um corte de escopo de qualquer forma).
'use strict';

const crypto = require('node:crypto');
const { ErroAplicacao, requisicaoInvalida } = require('../domain/erros');
const { exigirLoginNovo, exigirSenhaNova } = require('../domain/senha');
const { ErroDeServico } = require('../infra/clienteDeServico');

const METODO_DID_ADMIN = 'did:legal:admin';
const VALIDADE_VC_MS = 365 * 24 * 60 * 60 * 1000;
const LIMITE_NOME = 120;

const conflito = (mensagem) => new ErroAplicacao(409, 'CONFIGURACAO_INCONSISTENTE', mensagem);

const gerarDidAdmin = () => `${METODO_DID_ADMIN}:${crypto.randomBytes(16).toString('hex')}`;

const temCodigo = (erro, codigo) => erro instanceof ErroDeServico && erro.codigo === codigo;

function criarConfigurarAdminInicial({
  repositorio, carteira, gateway, conferirSenha, gerarHashDeSenha, auditoria,
  agora = () => new Date(), gerarDid = gerarDidAdmin, gerarUuid = () => crypto.randomUUID(),
}) {
  async function obterOuCriarUsuarioPendente({ login, nome, senha }) {
    const existente = await repositorio.buscarPorLogin(login);
    if (existente) {
      if (existente.perfilCodigo !== 'ADMIN') throw conflito('Este login já pertence a um usuário que não é administrador.');
      if (!(await conferirSenha(senha, existente.senhaHash))) {
        throw conflito('Este administrador já existe com outra senha. Informe a mesma senha usada na primeira execução.');
      }
      return existente;
    }
    if (await repositorio.existeAdminAtivo()) {
      throw conflito('Já existe um administrador ativo. O seed cria apenas o primeiro; os demais usuários são criados pela tela de usuários.');
    }
    const id = await repositorio.criarAdminPendente({ login, nome, did: gerarDid(), senhaHash: await gerarHashDeSenha(senha) });
    return repositorio.buscarPorId(id);
  }

  async function obterOuCriarChaveNaWallet(usuario, senha) {
    try {
      return await carteira.consultarIdentidade(usuario.did);
    } catch (erro) {
      if (!(erro instanceof ErroDeServico) || erro.status !== 404) throw erro;
    }
    return carteira.criarIdentidade({ did: usuario.did, senha, tipoChave: 'admin' });
  }

  async function garantirDidAtivoNoLedger(usuario, identidade) {
    let documento = null;
    try {
      documento = await gateway.resolverDid(usuario.did);
    } catch (erro) {
      if (!temCodigo(erro, 'CC_DID_NAO_ENCONTRADO')) throw erro;
    }
    if (!documento) {
      try {
        documento = await gateway.bootstrapAdmin({
          did: usuario.did, verificationMethodId: identidade.keyId, publicKeyMultibase: identidade.publicKeyMultibase,
        });
      } catch (erro) {
        if (temCodigo(erro, 'CC_BOOTSTRAP_CONCLUIDO')) {
          throw conflito('O ledger já tem outro administrador de bootstrap. Este seed só serve para a primeira configuração.');
        }
        throw erro;
      }
    }
    const chaveAtiva = documento.verificationMethod?.find((metodo) => metodo.status === 'ACTIVE');
    if (documento.status !== 'ATIVO' || chaveAtiva?.id !== identidade.keyId || chaveAtiva.publicKeyMultibase !== identidade.publicKeyMultibase) {
      throw conflito('O DID no ledger não corresponde à chave guardada na wallet.');
    }
  }

  async function projetarIdentidade(usuario, identidade) {
    if (usuario.identidadeEstado === 'ATIVA') {
      if (usuario.keyId !== identidade.keyId || usuario.publicKeyMultibase !== identidade.publicKeyMultibase) {
        throw conflito('A chave registrada no banco difere da chave da wallet para este administrador.');
      }
      return;
    }
    await repositorio.ativarIdentidade({ id: usuario.id, keyId: identidade.keyId, publicKeyMultibase: identidade.publicKeyMultibase });
  }

  async function ledgerAceitaCredencial(identificador) {
    try {
      return (await gateway.verificarCredencial(identificador)).valido === true;
    } catch {
      return false;
    }
  }

  function montarCredencial(usuario) {
    const emitidaEm = agora();
    const id = `urn:uuid:${gerarUuid()}`;
    return {
      credencial: {
        '@context': ['https://www.w3.org/2018/credentials/v1'],
        id,
        type: ['VerifiableCredential', 'CustodyChainPermissionCredential'],
        issuer: usuario.did,
        issuanceDate: emitidaEm.toISOString(),
        expirationDate: new Date(emitidaEm.getTime() + VALIDADE_VC_MS).toISOString(),
        credentialSubject: { id: usuario.did, perfil: 'ADMIN' },
        credentialStatus: { id: `${id}#status`, type: 'CustodyChainLedgerStatusV1' },
      },
      emitidaEm,
      validaAte: new Date(emitidaEm.getTime() + VALIDADE_VC_MS),
    };
  }

  async function garantirCredencialDePermissao(usuario, senha) {
    const vigente = await repositorio.buscarCredencialDePermissaoVigente(usuario.id);
    if (vigente && await ledgerAceitaCredencial(vigente.identificador)) {
      return { identificador: vigente.identificador, emitida: false };
    }
    const { handle } = await carteira.abrirSessao({ did: usuario.did, senha });
    try {
      const { credencial, emitidaEm, validaAte } = montarCredencial(usuario);
      const assinada = await carteira.assinarCredencial(handle, credencial);
      await gateway.emitirCredencialPermissao(assinada);
      await repositorio.inserirCredencialDePermissao({
        identificador: credencial.id, titularId: usuario.id, emissorId: usuario.id, emitidaEm, validaAte,
      });
      if (!(await ledgerAceitaCredencial(credencial.id))) {
        throw conflito('O ledger não validou a VC de permissão recém-emitida.');
      }
      return { identificador: credencial.id, emitida: true };
    } finally {
      await carteira.encerrarSessao(handle).catch(() => {});
    }
  }

  return async function configurarAdminInicial({ login, nome, senha }) {
    exigirLoginNovo(login);
    exigirSenhaNova(senha);
    if (typeof nome !== 'string' || nome.trim().length === 0 || nome.length > LIMITE_NOME) {
      throw requisicaoInvalida(`O nome deve ter de 1 a ${LIMITE_NOME} caracteres.`);
    }
    const usuario = await obterOuCriarUsuarioPendente({ login, nome: nome.trim(), senha });
    const identidade = await obterOuCriarChaveNaWallet(usuario, senha);
    await garantirDidAtivoNoLedger(usuario, identidade);
    const identidadeJaAtiva = usuario.identidadeEstado === 'ATIVA';
    await projetarIdentidade(usuario, identidade);
    const credencial = await garantirCredencialDePermissao(usuario, senha);
    if (!identidadeJaAtiva || credencial.emitida) {
      await auditoria.registrar({ intervenienteId: usuario.id, acao: 'SEED_ADMIN', registroId: usuario.id });
    }
    return {
      login, did: usuario.did, keyId: identidade.keyId,
      credencialId: credencial.identificador, credencialEmitidaAgora: credencial.emitida,
    };
  };
}

module.exports = { criarConfigurarAdminInicial, gerarDidAdmin };
