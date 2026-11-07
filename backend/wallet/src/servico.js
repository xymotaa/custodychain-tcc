// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): regras de criação de identidade, abertura de sessão e
// assinatura. As checagens do envelope são as do original (envelope sem signature; signerDid igual ao
// DID da sessão; keyId igual à chave ativa; janela de no máximo 10 min; relógio com tolerância de 2 min),
// aplicadas agora à chave da SESSÃO. Não existe operação que devolva a chave privada.
'use strict';

const { canonicalizar, hashCanonico } = require('../../shared/c14n.cjs');
const { assinarCanonico } = require('../../shared/ed25519.cjs');
const cripto = require('./cripto');
const { ErroWallet, requisicaoInvalida, credenciaisInvalidas } = require('./erros');

const CANONICALIZACAO = 'custodychain-json-c14n-v1';
const AUDIENCIA = 'custodychain-ledger';
const TOLERANCIA_RELOGIO_MS = 2 * 60 * 1000;
const VALIDADE_MAXIMA_MS = 10 * 60 * 1000;

const PADRAO_DID = /^did:legal:(admin|custodian|delegate|expert|judge|prosecutor|lawyer):[a-zA-Z0-9._-]{3,128}$/;
const PADRAO_DID_ADMIN = /^did:legal:admin:[a-zA-Z0-9._-]{3,128}$/;
const PADRAO_IDENTIFICADOR = /^urn:uuid:[0-9a-fA-F-]{36}$/;
const PADRAO_NONCE = /^[A-Za-z0-9_-]{22,128}$/;
const PADRAO_OPERACAO = /^[A-Z_]{3,64}$/;
const PADRAO_ID_DE_CHAVE = /^(.+)#(auth|key)-(\d+)$/;

/** Tipo do comando -> campo que identifica o DID que assina (precisa ser o da sessão). */
const CAMPO_SIGNATARIO_POR_COMANDO = Object.freeze({
  CustodyChainDidActivation: 'actorDid',
  CustodyChainDidRevocation: 'actorDid',
  CustodyChainDidKeyRecovery: 'actorDid',
  CustodyChainCredentialRevocation: 'issuerDid',
});

const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

/** `did#key-1` -> `did#key-2` (o chaincode exige essa sequência na rotação; o prefixo auth/key se mantém). */
function proximoIdDeChave(keyId) {
  const partes = PADRAO_ID_DE_CHAVE.exec(keyId);
  return `${partes[1]}#${partes[2]}-${Number(partes[3]) + 1}`;
}

function exigir(condicao, mensagem) {
  if (!condicao) throw requisicaoInvalida(mensagem);
}

function exigirCanonicalizavel(valor) {
  try {
    canonicalizar(valor);
  } catch {
    throw requisicaoInvalida('Conteúdo não canonicalizável (apenas inteiros são aceitos).');
  }
}

/** Janela [inicio, fim]: positiva, de até 10 min, não iniciada no futuro além da tolerância e não vencida. */
function exigirJanelaValida(inicioIso, fimIso, agoraMs, descricao) {
  const inicio = Date.parse(inicioIso);
  const fim = Date.parse(fimIso);
  exigir(Number.isFinite(inicio) && Number.isFinite(fim) && fim > inicio && fim - inicio <= VALIDADE_MAXIMA_MS,
    `Janela temporal inválida em ${descricao}.`);
  exigir(inicio <= agoraMs + TOLERANCIA_RELOGIO_MS && fim > agoraMs, `${descricao} fora do relógio da wallet.`);
}

class ServicoWallet {
  /** Chaves candidatas de rotações em curso, destravadas: did -> { keyId, publicKeyMultibase, chavePrivada }. */
  #candidatas = new Map();

  constructor({ armazenamento, sessoes, agora = Date.now, parametrosScrypt = cripto.PARAMETROS_SCRYPT }) {
    this.armazenamento = armazenamento;
    this.sessoes = sessoes;
    this.agora = agora;
    this.parametrosScrypt = parametrosScrypt;
  }

  // ------------------------------------------------------------ identidades

  async criarIdentidade({ did, senha, tipoChave }) {
    exigir(typeof did === 'string' && PADRAO_DID.test(did), 'DID inválido.');
    exigir(typeof senha === 'string' && senha.length >= cripto.SENHA_MINIMA,
      `A senha deve ter pelo menos ${cripto.SENHA_MINIMA} caracteres.`);
    exigir(tipoChave === 'admin' || tipoChave === 'padrao', 'tipoChave deve ser "admin" ou "padrao".');
    exigir(tipoChave !== 'admin' || PADRAO_DID_ADMIN.test(did), 'Chave de administrador exige DID did:legal:admin.');
    if (this.armazenamento.existeIdentidade(did)) {
      throw new ErroWallet(409, 'WALLET_IDENTIDADE_JA_EXISTE', 'A identidade já existe nesta wallet.');
    }
    // O sufixo "#auth-1" do administrador é exigido pelo chaincode no bootstrap; as demais usam "#key-1".
    const keyId = `${did}#${tipoChave === 'admin' ? 'auth' : 'key'}-1`;
    const { publicKeyMultibase, cifrada } = await cripto.criarChaveCifrada({
      did, keyId, senha, parametros: this.parametrosScrypt,
    });
    this.armazenamento.inserirChaveAtiva({
      did, keyId, publicKeyMultibase, cifrada, criadaEm: new Date(this.agora()).toISOString(),
    });
    return { did, keyId, algorithm: 'Ed25519', publicKeyMultibase };
  }

  consultarIdentidade(did) {
    const chave = this.armazenamento.buscarChaveAtivaPublica(did);
    if (!chave) throw new ErroWallet(404, 'WALLET_IDENTIDADE_NAO_ENCONTRADA', 'Identidade não encontrada.');
    return { did: chave.did, keyId: chave.keyId, algorithm: 'Ed25519', publicKeyMultibase: chave.publicKeyMultibase };
  }

  // ------------------------------------------------------------ sessões

  /** Destrava a chave com a senha. DID inexistente e senha errada são indistinguíveis (resposta e tempo). */
  async abrirSessao({ did, senha }) {
    exigir(typeof did === 'string' && PADRAO_DID.test(did) && typeof senha === 'string' && senha.length > 0,
      'did e senha são obrigatórios.');
    const registro = this.armazenamento.buscarChaveAtivaCifrada(did);
    if (!registro) {
      await cripto.gastarCustoDeLogin(this.parametrosScrypt);
      throw credenciaisInvalidas();
    }
    let chavePrivada;
    try {
      chavePrivada = await cripto.decifrarChavePrivada(registro, senha);
    } catch (erro) {
      if (erro instanceof cripto.SenhaIncorreta) throw credenciaisInvalidas();
      throw erro;
    }
    const handle = this.sessoes.abrir({
      did, keyId: registro.keyId, publicKeyMultibase: registro.publicKeyMultibase, chavePrivada,
    });
    return { handle, keyId: registro.keyId, publicKeyMultibase: registro.publicKeyMultibase };
  }

  encerrarSessao(handle) {
    this.sessoes.encerrar(handle);
  }

  // ------------------------------------------------------------ assinaturas (sempre pela sessão)

  assinarOperacao(handle, envelope) {
    const sessao = this.sessoes.obter(handle);
    exigir(ehObjeto(envelope) && !Object.hasOwn(envelope, 'signature'), 'O envelope não pode conter signature.');
    exigir(envelope.type === 'CustodyChainSignedOperation' && envelope.version === 1
      && PADRAO_IDENTIFICADOR.test(envelope.operationId)
      && typeof envelope.operation === 'string' && PADRAO_OPERACAO.test(envelope.operation)
      && ehObjeto(envelope.payload)
      && envelope.algorithm === 'Ed25519' && envelope.canonicalization === CANONICALIZACAO
      && envelope.audience === AUDIENCIA
      && typeof envelope.nonce === 'string' && PADRAO_NONCE.test(envelope.nonce),
    'Envelope não corresponde ao contrato SignedOperationV1.');
    exigir(envelope.signerDid === sessao.did, 'signerDid não corresponde à identidade da sessão.');
    exigir(envelope.keyId === sessao.keyId, 'keyId não corresponde à chave ativa da sessão.');
    exigirJanelaValida(envelope.timestamp, envelope.expiresAt, this.agora(), 'operação');
    exigirCanonicalizavel(envelope);

    this.armazenamento.registrarAssinaturaDeOperacao({
      operationId: envelope.operationId, hash: hashCanonico(envelope), did: sessao.did, keyId: sessao.keyId,
      assinadaEm: new Date(this.agora()).toISOString(),
    });
    return { ...envelope, signature: assinarCanonico(envelope, sessao.chavePrivada) };
  }

  assinarCredencial(handle, credencial) {
    const sessao = this.sessoes.obter(handle);
    exigir(ehObjeto(credencial) && !Object.hasOwn(credencial, 'proof') && credencial.issuer === sessao.did
      && PADRAO_DID_ADMIN.test(sessao.did)
      && Array.isArray(credencial.type) && credencial.type.includes('VerifiableCredential')
      && credencial.type.includes('CustodyChainPermissionCredential'),
    'A credencial não corresponde à identidade emissora da sessão.');
    exigirCanonicalizavel(credencial);
    return {
      ...credencial,
      proof: {
        type: 'CustodyChainEd25519Signature2026',
        created: new Date(this.agora()).toISOString(),
        proofPurpose: 'assertionMethod',
        verificationMethod: sessao.keyId,
        canonicalization: CANONICALIZACAO,
        proofValue: assinarCanonico(credencial, sessao.chavePrivada),
      },
    };
  }

  assinarComando(handle, comando) {
    const sessao = this.sessoes.obter(handle);
    exigir(ehObjeto(comando), 'Comando inválido.');
    const campoSignatario = CAMPO_SIGNATARIO_POR_COMANDO[comando.type];
    exigir(campoSignatario && comando.version === 1 && comando[campoSignatario] === sessao.did,
      'O comando não corresponde à identidade da sessão.');
    this.#exigirMetadadosDeComando(comando);
    return {
      did: sessao.did, keyId: sessao.keyId, algorithm: 'Ed25519',
      signature: assinarCanonico(comando, sessao.chavePrivada),
    };
  }

  /**
   * Prova de posse do registro de um DID: assinada pela chave recém-criada, autenticada pela senha
   * (a sessão ainda não existe, pois o titular nem está ativo no ledger).
   */
  async assinarRegistroDeDid({ did, senha, comando }) {
    exigir(typeof did === 'string' && PADRAO_DID.test(did) && typeof senha === 'string' && ehObjeto(comando),
      'did, senha e comando são obrigatórios.');
    const registro = this.armazenamento.buscarChaveAtivaCifrada(did);
    if (!registro) {
      await cripto.gastarCustoDeLogin(this.parametrosScrypt);
      throw credenciaisInvalidas();
    }
    exigir(comando.type === 'CustodyChainDidRegistration' && comando.version === 1 && comando.did === did
      && comando.publicKeyMultibase === registro.publicKeyMultibase
      && comando.verificationMethodId === registro.keyId,
    'O comando de registro não corresponde à chave desta identidade.');
    this.#exigirMetadadosDeComando(comando);
    let chavePrivada;
    try {
      chavePrivada = await cripto.decifrarChavePrivada(registro, senha);
    } catch (erro) {
      if (erro instanceof cripto.SenhaIncorreta) throw credenciaisInvalidas();
      throw erro;
    }
    return { did, keyId: registro.keyId, algorithm: 'Ed25519', signature: assinarCanonico(comando, chavePrivada) };
  }

  // ------------------------------------------------------------ rotação de chave (troca de senha)

  /**
   * Passo 1: gera a chave candidata, cifrada pela NOVA senha, e a guarda à parte. A chave ativa e a senha
   * antiga continuam valendo até `confirmarRotacao`. Devolve só dados públicos.
   */
  async prepararRotacao(handle, { senha }) {
    const sessao = this.sessoes.obter(handle);
    exigir(typeof senha === 'string' && senha.length >= cripto.SENHA_MINIMA,
      `A senha deve ter pelo menos ${cripto.SENHA_MINIMA} caracteres.`);
    exigir(PADRAO_ID_DE_CHAVE.test(sessao.keyId), 'A chave da sessão não segue o formato de identificador esperado.');
    const keyId = proximoIdDeChave(sessao.keyId);
    const { publicKeyMultibase, cifrada, chavePrivada } = await cripto.criarChaveCifrada({
      did: sessao.did, keyId, senha, parametros: this.parametrosScrypt,
    });
    this.armazenamento.guardarCandidata({
      did: sessao.did, keyId, publicKeyMultibase, cifrada, criadaEm: new Date(this.agora()).toISOString(),
    });
    this.#candidatas.set(sessao.did, { keyId, publicKeyMultibase, chavePrivada });
    return { did: sessao.did, keyId, algorithm: 'Ed25519', publicKeyMultibase };
  }

  /**
   * Passo 2: assina o comando de rotação com a chave da sessão (atual) E com a candidata (dupla prova).
   * O comando precisa descrever exatamente a rotação desta sessão para a candidata preparada.
   */
  assinarRotacao(handle, comando) {
    const sessao = this.sessoes.obter(handle);
    const candidata = this.#candidatas.get(sessao.did);
    if (!candidata) {
      throw new ErroWallet(409, 'WALLET_ROTACAO_NAO_PREPARADA', 'Não há rotação preparada para esta identidade.');
    }
    const novoMetodo = ehObjeto(comando) ? comando.newVerificationMethod : undefined;
    exigir(ehObjeto(comando) && comando.type === 'CustodyChainDidKeyRotation' && comando.version === 1
      && comando.subjectDid === sessao.did && comando.currentKeyId === sessao.keyId
      && comando.algorithm === 'Ed25519' && comando.canonicalization === CANONICALIZACAO
      && typeof comando.nonce === 'string' && PADRAO_NONCE.test(comando.nonce)
      && ehObjeto(novoMetodo) && novoMetodo.id === candidata.keyId && novoMetodo.type === 'Multikey'
      && novoMetodo.controller === sessao.did && novoMetodo.publicKeyMultibase === candidata.publicKeyMultibase,
    'O comando de rotação não corresponde à sessão e à chave candidata preparada.');
    this.#exigirMetadadosDeComando(comando);
    this.armazenamento.registrarAssinaturaDeOperacao({
      operationId: comando.commandId, hash: hashCanonico(comando), did: sessao.did, keyId: sessao.keyId,
      assinadaEm: new Date(this.agora()).toISOString(),
    });
    return {
      currentKeyProof: { keyId: sessao.keyId, signature: assinarCanonico(comando, sessao.chavePrivada) },
      newKeyProof: { keyId: candidata.keyId, signature: assinarCanonico(comando, candidata.chavePrivada) },
    };
  }

  // ------------------------------------------------------------ recuperação administrativa (reset de senha pelo admin)

  /**
   * Gera a chave candidata de um DID que o ADMINISTRADOR vai recuperar, cifrada pela senha provisória que ele
   * definiu. Não exige a senha atual (o titular não participa) e não exporta nada: devolve só dados públicos. A chave
   * ativa e a senha antiga continuam valendo até `confirmarRotacao`, que reutiliza o mesmo caminho da rotação.
   */
  async prepararRecuperacao({ did, senha }) {
    exigir(typeof did === 'string' && PADRAO_DID.test(did), 'DID inválido.');
    exigir(typeof senha === 'string' && senha.length >= cripto.SENHA_MINIMA,
      `A senha deve ter pelo menos ${cripto.SENHA_MINIMA} caracteres.`);
    const ativa = this.armazenamento.buscarChaveAtivaPublica(did);
    if (!ativa) throw new ErroWallet(404, 'WALLET_IDENTIDADE_NAO_ENCONTRADA', 'Identidade não encontrada.');
    exigir(PADRAO_ID_DE_CHAVE.test(ativa.keyId), 'A chave ativa não segue o formato de identificador esperado.');
    const keyId = proximoIdDeChave(ativa.keyId);
    const { publicKeyMultibase, cifrada, chavePrivada } = await cripto.criarChaveCifrada({
      did, keyId, senha, parametros: this.parametrosScrypt,
    });
    this.armazenamento.guardarCandidata({
      did, keyId, publicKeyMultibase, cifrada, criadaEm: new Date(this.agora()).toISOString(),
    });
    this.#candidatas.set(did, { keyId, publicKeyMultibase, chavePrivada });
    return { did, keyId, algorithm: 'Ed25519', publicKeyMultibase };
  }

  /**
   * Assina a recuperação: a chave da sessão do ADMINISTRADOR assina o comando e a candidata (do DID recuperado)
   * assina o pedido. O comando precisa descrever exatamente a candidata preparada.
   */
  assinarRecuperacao(handle, comando) {
    const sessao = this.sessoes.obter(handle);
    const pedido = ehObjeto(comando) ? comando.recoveryRequest : undefined;
    const candidata = ehObjeto(pedido) ? this.#candidatas.get(pedido.subjectDid) : undefined;
    if (!candidata) {
      throw new ErroWallet(409, 'WALLET_ROTACAO_NAO_PREPARADA', 'Não há recuperação preparada para esta identidade.');
    }
    const novoMetodo = pedido.newVerificationMethod;
    exigir(comando.type === 'CustodyChainDidKeyRecovery' && comando.version === 1
      && comando.actorDid === sessao.did && PADRAO_DID_ADMIN.test(sessao.did)
      && comando.subjectDid === pedido.subjectDid && pedido.type === 'CustodyChainDidKeyRecoveryRequest' && pedido.version === 1
      && pedido.algorithm === 'Ed25519' && pedido.canonicalization === CANONICALIZACAO && pedido.audience === AUDIENCIA
      && typeof pedido.nonce === 'string' && PADRAO_NONCE.test(pedido.nonce)
      && ehObjeto(novoMetodo) && novoMetodo.id === candidata.keyId && novoMetodo.type === 'Multikey'
      && novoMetodo.controller === pedido.subjectDid && novoMetodo.publicKeyMultibase === candidata.publicKeyMultibase,
    'O comando de recuperação não corresponde ao administrador da sessão e à chave candidata preparada.');
    this.#exigirMetadadosDeComando(comando);
    exigirJanelaValida(pedido.issuedAt, pedido.expiresAt, this.agora(), 'pedido de recuperação');
    exigirCanonicalizavel(pedido);
    this.armazenamento.registrarAssinaturaDeOperacao({
      operationId: comando.commandId, hash: hashCanonico(comando), did: sessao.did, keyId: sessao.keyId,
      assinadaEm: new Date(this.agora()).toISOString(),
    });
    return {
      adminKeyId: sessao.keyId,
      adminSignature: assinarCanonico(comando, sessao.chavePrivada),
      candidateSignature: assinarCanonico(pedido, candidata.chavePrivada),
    };
  }

  /**
   * Passo 3, chamado só depois de o ledger confirmar a rotação: a candidata vira a chave ativa (a antiga é
   * aposentada) de forma atômica e as sessões vivas do DID passam a assinar com ela. Idempotente.
   */
  confirmarRotacao({ did, keyId, publicKeyMultibase }) {
    exigir(typeof did === 'string' && PADRAO_DID.test(did) && typeof keyId === 'string' && keyId.startsWith(`${did}#`)
      && typeof publicKeyMultibase === 'string' && publicKeyMultibase.length > 0,
    'did, keyId e publicKeyMultibase são obrigatórios.');
    const resultado = this.armazenamento.promoverCandidata({
      did, keyId, publicKeyMultibase, promovidaEm: new Date(this.agora()).toISOString(),
    });
    if (resultado === null) {
      throw new ErroWallet(404, 'WALLET_ROTACAO_NAO_ENCONTRADA', 'Não há chave candidata com esse identificador.');
    }
    const candidata = this.#candidatas.get(did);
    if (candidata?.keyId === keyId && candidata.publicKeyMultibase === publicKeyMultibase) {
      this.sessoes.trocarChave(did, candidata);
      this.#candidatas.delete(did);
    }
    return { did, keyId, status: 'ACTIVE' };
  }

  #exigirMetadadosDeComando(comando) {
    exigir(typeof comando.commandId === 'string' && PADRAO_IDENTIFICADOR.test(comando.commandId)
      && comando.audience === AUDIENCIA, 'Metadados do comando inválidos.');
    exigirJanelaValida(comando.issuedAt, comando.expiresAt, this.agora(), 'comando');
    exigirCanonicalizavel(comando);
  }
}

module.exports = { ServicoWallet, CAMPO_SIGNATARIO_POR_COMANDO };
