// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): funções de identidade (DID v2) e credencial (VC de
// permissão v2) do contrato antigo, mais a operação assinada genérica. Mudanças em relação ao
// original: erros com código `CC_<CODIGO>:`; relógio sem o limite de 2038; verificação e
// canonicalização vindas dos módulos compartilhados (mesmos vetores de backend/contracts); um único
// MSP de escrita (Org1MSP, identidade única do gateway); nenhum fluxo legado v1.
//
// Fatias 3 e 4: máquina de estados por ativo (cadastro, remessa, recebimento, recusa, perícia, laudo e guarda)
// e leitura (LerAtivo, HistoricoDoAtivo). A política de cada operação está em politicaDeCustodia.js. RN15/RNF17:
// o ledger guarda SOMENTE identificadores opacos, DIDs, hashes, booleanos e inteiros; todo payload tem esquema
// fechado e nenhum campo de texto livre. Operação sem política é recusada (CC_OPERACAO_DESCONHECIDA).
//
// Determinismo: o único relógio é ctx.stub.getTxTimestamp(); não há aleatoriedade nem deleteState.
// Nenhuma chave global é escrita por operação (sem contador): duas coletas simultâneas não conflitam (MVCC).
'use strict';

const { Contract } = require('fabric-contract-api');
const { hashCanonico } = require('./compartilhado/c14n.cjs');
const { multikeyValido, assinaturaBase64UrlValida, verificarAssinaturaCanonica } = require('./compartilhado/ed25519.cjs');
const { CODIGOS, erroCC } = require('./erros');
const {
  ESTADOS_DO_VESTIGIO, OPERACOES, operacaoConhecida, validarPayload, aplicarOperacao, PADRAO_ASSET_REF,
} = require('./politicaDeCustodia');
const {
  cargoDaCredencial, cargoBemFormado, validarCargoParaPerfil, exigirCargoDaOperacao, exigirDestinoDoCargo,
} = require('./regrasDeCargo');

const PREFIXO_DID = 'DID';
const PREFIXO_CREDENCIAL = 'CRED';
const PREFIXO_HISTORICO = 'HIST';
const PREFIXO_GOVERNANCA = 'GOV';
const PREFIXO_OPERACAO_ASSINADA = 'SOP';
const PREFIXO_ATIVO = 'ASSET';
const PREFIXO_ATIVO_OPERACAO = 'AOP';

const MSP_ESCRITA = 'Org1MSP';
const CANONICALIZACAO = 'custodychain-json-c14n-v1';
const AUDIENCIA = 'custodychain-ledger';
const TOLERANCIA_RELOGIO_MS = 2 * 60 * 1000;
const VALIDADE_MAXIMA_OPERACAO_MS = 10 * 60 * 1000;

const METODOS_DID = ['admin', 'custodian', 'delegate', 'expert', 'judge', 'prosecutor', 'lawyer'];
const PADRAO_DID = new RegExp(`^did:legal:(${METODOS_DID.join('|')}):[a-zA-Z0-9._-]{3,128}$`);
const PADRAO_DID_ADMIN = /^did:legal:admin:[a-zA-Z0-9._-]{3,128}$/;
const PADRAO_NONCE = /^[A-Za-z0-9_-]{22,128}$/;
const PADRAO_IDENTIFICADOR = /^urn:uuid:[0-9a-fA-F-]{36}$/;
const PADRAO_ID_NUMERICO = /^[1-9][0-9]*$/;

const DIGITOS_DA_SEQUENCIA = 10;

// Perfis da VC que podem ser destinatários de uma remessa (matriz de frontend/src/lib/policy.js: receber).
const PERFIS_QUE_RECEBEM_REMESSA = ['CUSTODIA', 'PERITO'];

const LIMITE_COMANDO = 8192;
const LIMITE_CREDENCIAL = 16384;
const LIMITE_OPERACAO = 32768;

const OPERACOES_PERMITIDAS_EM_VC = new Set([
  'PERICIA_INICIAR', 'PERICIA_RECEBER', 'LACRE_ROMPER', 'LACRE_RESSELAR', 'LAUDO_EMITIR', 'AMOSTRA_FRACIONAR', 'AMOSTRA_UNIFICAR',
  'AMOSTRA_CONSUMIR', 'AMOSTRA_EXAURIR', 'COLETA_REGISTRAR', 'REMESSA_CRIAR', 'REMESSA_RECEBER',
  'REMESSA_RECUSAR', 'GUARDA_REGISTRAR',
  'DESTINACAO_DETERMINAR', 'DESTINACAO_EXECUTAR', 'DESTINACAO_REVOGAR',
]);

// Perfil da VC -> método do DID do titular e operações que o escopo pode listar.
const ESCOPO_POR_PERFIL = Object.freeze({
  PERITO: {
    metodoDid: 'did:legal:expert', exigeAtivo: true,
    operacoes: [
      'PERICIA_INICIAR', 'PERICIA_RECEBER', 'LACRE_ROMPER', 'LACRE_RESSELAR', 'LAUDO_EMITIR', 'REMESSA_CRIAR', 'REMESSA_RECEBER', 'REMESSA_RECUSAR',
      'AMOSTRA_FRACIONAR', 'AMOSTRA_UNIFICAR', 'AMOSTRA_CONSUMIR', 'AMOSTRA_EXAURIR',
    ],
  },
  // O Delegado é COLETOR com cargo: o teto do perfil inclui determinar e revogar destinação; o cargo da VC (regrasDeCargo.js) fecha a regra.
  COLETOR: {
    metodoDid: 'did:legal:delegate', exigeAtivo: false,
    operacoes: ['COLETA_REGISTRAR', 'REMESSA_CRIAR', 'DESTINACAO_DETERMINAR', 'DESTINACAO_REVOGAR'],
  },
  CUSTODIA: {
    metodoDid: 'did:legal:custodian', exigeAtivo: true,
    operacoes: ['REMESSA_CRIAR', 'REMESSA_RECEBER', 'REMESSA_RECUSAR', 'GUARDA_REGISTRAR', 'DESTINACAO_EXECUTAR'],
  },
  // RN20: "credencial de magistrado" = VC de permissão cujo titular tem o método did:legal do perfil que a matriz
  // autoriza a determinar a destinação: o EXTERNO (did:legal:judge) e o COLETOR (did:legal:delegate, o Delegado). O ADMIN não a determina.
  ADMIN: { metodoDid: 'did:legal:admin', exigeAtivo: false, operacoes: [] }, // o administrador só gere perfis e audita: não pratica atos de custódia
  // O EXTERNO também registra a coleta e encaminha o vestígio (só o cargo Ministério Público, conferido pela VC): sem REMESSA_CRIAR
  // o ativo ficaria preso com o custodiante inicial.
  EXTERNO: {
    metodoDid: 'did:legal:judge', exigeAtivo: false,
    operacoes: ['COLETA_REGISTRAR', 'REMESSA_CRIAR', 'DESTINACAO_DETERMINAR', 'DESTINACAO_REVOGAR'],
  },
});

const ehObjetoSimples = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const ehInteiroPositivo = (valor) => Number.isInteger(valor) && valor >= 1;
const estadoVazio = (bytes) => !bytes || bytes.length === 0;

function segundosParaNumero(segundos) {
  // O protobuf do Fabric entrega Long; `.low` truncaria em 32 bits (quebra em 2038).
  return segundos !== null && typeof segundos === 'object' && typeof segundos.toNumber === 'function'
    ? segundos.toNumber()
    : Number(segundos);
}

class CustodyChainContract extends Contract {
  // ---------------------------------------------------------------- identidade (DID v2)

  async BootstrapAdminDid(ctx, did, verificationMethodId, publicKeyMultibase) {
    this._exigirMspEscrita(ctx);
    this._validarDocumentoDidAdmin(did, verificationMethodId, publicKeyMultibase);

    const chaveBootstrap = ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['admin-bootstrap']);
    if (!estadoVazio(await ctx.stub.getState(chaveBootstrap))) {
      throw erroCC(CODIGOS.BOOTSTRAP_CONCLUIDO, 'O bootstrap do DID administrador já foi concluído.');
    }
    const chaveDid = ctx.stub.createCompositeKey(PREFIXO_DID, [did]);
    if (!estadoVazio(await ctx.stub.getState(chaveDid))) {
      throw erroCC(CODIGOS.DID_JA_EXISTE, `DID já existe: ${did}`);
    }

    const agora = this._agora(ctx);
    const documento = {
      id: did,
      did,
      metodoDid: 'did:legal:admin',
      version: 2,
      status: 'ATIVO',
      ativo: true,
      controller: did,
      verificationMethod: [{
        id: verificationMethodId, type: 'Multikey', controller: did, publicKeyMultibase,
        status: 'ACTIVE', validFrom: agora,
      }],
      authentication: [verificationMethodId],
      assertionMethod: [verificationMethodId],
      capabilityInvocation: [verificationMethodId],
      documentVersion: 1,
      keySequence: 1,
      organizationMspId: MSP_ESCRITA,
      didEmissor: null,
      criadoEm: agora,
      ativadoEm: agora,
    };
    await this._gravar(ctx, chaveDid, documento);
    await this._gravar(ctx, chaveBootstrap, { did, criadoEm: agora });
    await this._salvarGovernancaIdentidades(ctx, {
      type: 'CustodyChainIdentityGovernance',
      version: 1,
      revision: 1,
      activeAdminDids: [did],
      initializedAt: agora,
      updatedAt: agora,
    });
    return JSON.stringify(documento);
  }

  async RegistrarDidV2Pendente(ctx, comandoJson, assinatura) {
    this._exigirMspEscrita(ctx);
    const comando = this._lerComando(comandoJson, 'CustodyChainDidRegistration');
    this._validarJanelaComando(ctx, comando);
    this._validarComandoRegistro(comando);
    this._verificarAssinatura(comando, assinatura, comando.publicKeyMultibase);

    const chaveComando = ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['command', comando.commandId]);
    const hash = hashCanonico(comando);
    const comandoExistente = await this._lerEstado(ctx, chaveComando);
    if (comandoExistente) {
      this._exigirMesmoHash(comandoExistente.hash, hash, 'o comando de registro DID');
      return this.ResolverDid(ctx, comando.did);
    }

    const chaveDid = ctx.stub.createCompositeKey(PREFIXO_DID, [comando.did]);
    if (!estadoVazio(await ctx.stub.getState(chaveDid))) {
      throw erroCC(CODIGOS.DID_JA_EXISTE, `DID já existe: ${comando.did}`);
    }

    const agora = this._agora(ctx);
    const documento = {
      id: comando.did,
      did: comando.did,
      metodoDid: comando.metodoDid,
      version: 2,
      documentVersion: 1,
      status: 'PENDENTE',
      ativo: false,
      controller: comando.did,
      verificationMethod: [{
        id: comando.verificationMethodId, type: 'Multikey', controller: comando.did,
        publicKeyMultibase: comando.publicKeyMultibase, status: 'PENDING', validFrom: null,
      }],
      authentication: [comando.verificationMethodId],
      assertionMethod: [comando.verificationMethodId],
      capabilityInvocation: [comando.verificationMethodId],
      keySequence: 1,
      organizationMspId: MSP_ESCRITA,
      didEmissor: null,
      criadoEm: agora,
      enrollmentId: comando.enrollmentId,
    };
    await this._gravar(ctx, chaveDid, documento);
    await this._gravar(ctx, chaveComando, { hash, did: comando.did, criadoEm: agora });
    return JSON.stringify(documento);
  }

  async AtivarDidV2(ctx, comandoJson, keyId, assinatura) {
    this._exigirMspEscrita(ctx);
    const comando = this._lerComando(comandoJson, 'CustodyChainDidActivation');
    this._validarJanelaComando(ctx, comando);
    this._validarComandoAtivacao(comando, keyId);

    const administrador = await this._obterDocumentoDid(ctx, comando.actorDid);
    const governanca = await this._obterGovernancaIdentidades(ctx);
    if (!governanca.activeAdminDids.includes(comando.actorDid)
        || administrador.status !== 'ATIVO' || administrador.ativo !== true
        || !administrador.capabilityInvocation?.includes(keyId)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'DID administrador não possui capacidade para ativar identidades.');
    }
    const chaveAdministrativa = administrador.verificationMethod.find((metodo) => metodo.id === keyId);
    if (!chaveAdministrativa) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'Método de verificação administrativo não encontrado.');
    }
    this._verificarAssinatura(comando, assinatura, chaveAdministrativa.publicKeyMultibase);

    const chaveComando = ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['command', comando.commandId]);
    const hash = hashCanonico(comando);
    const comandoExistente = await this._lerEstado(ctx, chaveComando);
    if (comandoExistente) {
      this._exigirMesmoHash(comandoExistente.hash, hash, 'o comando de ativação DID');
      return this.ResolverDid(ctx, comando.subjectDid);
    }

    const chaveDid = ctx.stub.createCompositeKey(PREFIXO_DID, [comando.subjectDid]);
    const documento = await this._obterDocumentoDid(ctx, comando.subjectDid);
    if (documento.version !== 2 || documento.status !== 'PENDENTE'
        || documento.documentVersion !== comando.expectedDocumentVersion) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'DID não está pendente na versão esperada para ativação.');
    }

    const agora = this._agora(ctx);
    documento.status = 'ATIVO';
    documento.ativo = true;
    documento.didEmissor = comando.actorDid;
    documento.ativadoEm = agora;
    for (const metodo of documento.verificationMethod || []) {
      if (metodo.id === documento.authentication?.[0]) {
        metodo.status = 'ACTIVE';
        metodo.validFrom = agora;
      }
    }
    documento.documentVersion += 1;
    await this._gravar(ctx, chaveDid, documento);
    if (documento.metodoDid === 'did:legal:admin') {
      governanca.activeAdminDids = [...new Set([...governanca.activeAdminDids, documento.did])].sort();
      governanca.revision += 1;
      governanca.updatedAt = agora;
      await this._salvarGovernancaIdentidades(ctx, governanca);
    }
    await this._gravar(ctx, chaveComando, { hash, did: comando.subjectDid, criadoEm: agora });
    return JSON.stringify(documento);
  }

  async RotacionarChaveDidV2(ctx, comandoJson, assinaturaAtual, assinaturaNova) {
    this._exigirMspEscrita(ctx);
    const comando = this._lerComando(comandoJson, 'CustodyChainDidKeyRotation');
    this._validarComandoRotacao(comando);

    const documento = await this._obterDocumentoDid(ctx, comando.subjectDid);
    const metodoAtual = documento.verificationMethod?.find((metodo) => metodo.id === comando.currentKeyId);
    if (!metodoAtual) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'Método de verificação atual não encontrado no documento DID.');
    }
    this._verificarAssinatura(comando, assinaturaAtual, metodoAtual.publicKeyMultibase);
    this._verificarAssinatura(comando, assinaturaNova, comando.newVerificationMethod.publicKeyMultibase);

    const chaveComando = ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['command', comando.commandId]);
    const hash = hashCanonico(comando);
    const comandoExistente = await this._lerEstado(ctx, chaveComando);
    if (comandoExistente) {
      this._exigirMesmoHash(comandoExistente.hash, hash, 'o comando de rotação DID');
      return this.ResolverDid(ctx, comando.subjectDid);
    }

    this._validarJanelaComando(ctx, comando);
    if (documento.version !== 2 || documento.status !== 'ATIVO' || documento.ativo !== true) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'Somente um DID v2 ativo pode rotacionar sua chave.');
    }
    if (documento.documentVersion !== comando.expectedDocumentVersion) {
      throw erroCC(CODIGOS.VERSAO_CONFLITANTE, 'A versão do documento DID mudou; reinicie a rotação.');
    }
    if (!documento.capabilityInvocation?.includes(comando.currentKeyId)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A chave atual não possui capabilityInvocation para rotacionar o DID.');
    }
    if (documento.verificationMethod.some((metodo) => metodo.id === comando.newVerificationMethod.id)) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'A nova chave já existe no documento DID.');
    }
    const sequenciaAtual = this._obterSequenciaChave(documento);
    const prefixo = comando.currentKeyId.startsWith(`${comando.subjectDid}#auth-`) ? 'auth' : 'key';
    if (comando.newVerificationMethod.id !== `${comando.subjectDid}#${prefixo}-${sequenciaAtual + 1}`) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'O identificador da nova chave não segue a sequência esperada.');
    }

    const agora = this._agora(ctx);
    const novoId = comando.newVerificationMethod.id;
    metodoAtual.status = 'RETIRED';
    metodoAtual.validUntil = agora;
    metodoAtual.retirementReason = 'ROTATION';
    documento.verificationMethod.push({
      id: novoId,
      type: comando.newVerificationMethod.type,
      controller: comando.newVerificationMethod.controller,
      publicKeyMultibase: comando.newVerificationMethod.publicKeyMultibase,
      status: 'ACTIVE',
      validFrom: agora,
    });
    for (const capacidade of ['authentication', 'assertionMethod', 'capabilityInvocation']) {
      documento[capacidade] = this._substituirCapacidade(documento[capacidade], comando.currentKeyId, novoId);
    }
    documento.keySequence = sequenciaAtual + 1;
    documento.documentVersion += 1;
    documento.atualizadoEm = agora;
    documento.ultimaRotacaoEm = agora;

    await this._gravar(ctx, ctx.stub.createCompositeKey(PREFIXO_DID, [comando.subjectDid]), documento);
    await this._gravar(ctx, chaveComando, { hash, did: comando.subjectDid, criadoEm: agora, tipo: 'ROTACAO_CHAVE' });
    return JSON.stringify(documento);
  }

  async RecuperarChaveDidV2(ctx, comandoJson, keyIdAdmin, assinaturaAdmin, assinaturaCandidata) {
    this._exigirMspEscrita(ctx);
    const comando = this._lerComando(comandoJson, 'CustodyChainDidKeyRecovery');
    this._validarComandoRecuperacao(comando, keyIdAdmin);
    this._validarJanelaComando(ctx, comando);

    const administrador = await this._obterDocumentoDid(ctx, comando.actorDid);
    const governanca = await this._obterGovernancaIdentidades(ctx);
    if (!governanca.activeAdminDids.includes(comando.actorDid)
        || administrador.status !== 'ATIVO' || administrador.ativo !== true) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'DID administrador não está ativo na governança de identidades.');
    }
    const chaveAdmin = administrador.verificationMethod?.find((chave) => chave.id === keyIdAdmin);
    if (!chaveAdmin || !administrador.capabilityInvocation?.includes(keyIdAdmin)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A chave administrativa não possui capacidade para recuperar identidade.');
    }
    this._verificarAssinatura(comando, assinaturaAdmin, chaveAdmin.publicKeyMultibase);

    const documento = await this._obterDocumentoDid(ctx, comando.subjectDid);
    const pedido = comando.recoveryRequest;
    this._validarPedidoRecuperacao(ctx, pedido, documento, comando);
    this._verificarAssinatura(pedido, assinaturaCandidata, pedido.newVerificationMethod.publicKeyMultibase);

    const chaveComando = ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['command', comando.commandId]);
    const hash = hashCanonico(comando);
    const comandoExistente = await this._lerEstado(ctx, chaveComando);
    if (comandoExistente) {
      this._exigirMesmoHash(comandoExistente.hash, hash, 'a recuperação DID');
      return this.ResolverDid(ctx, comando.subjectDid);
    }

    const agora = this._agora(ctx);
    for (const chave of documento.verificationMethod || []) {
      if (chave.status === 'ACTIVE') {
        chave.status = 'COMPROMISED';
        chave.validUntil = agora;
        chave.retirementReason = 'ADMIN_RECOVERY';
      }
    }
    const novoMetodo = pedido.newVerificationMethod;
    documento.verificationMethod.push({
      id: novoMetodo.id, type: novoMetodo.type, controller: novoMetodo.controller,
      publicKeyMultibase: novoMetodo.publicKeyMultibase, status: 'ACTIVE', validFrom: agora,
    });
    documento.authentication = [novoMetodo.id];
    documento.assertionMethod = [novoMetodo.id];
    documento.capabilityInvocation = [novoMetodo.id];
    // O pedido já foi validado contra `sequência atual + 1`; sem isto a sequência ficaria defasada
    // (bug do contrato antigo) e a próxima rotação/recuperação reutilizaria um id de chave existente.
    documento.keySequence = this._obterSequenciaChave(documento) + 1;
    documento.documentVersion += 1;
    documento.recoveredByDid = comando.actorDid;
    documento.recoveryReason = comando.reason;
    documento.recoveryRequestId = pedido.requestId;
    documento.recoveredAt = agora;
    await this._gravar(ctx, ctx.stub.createCompositeKey(PREFIXO_DID, [comando.subjectDid]), documento);
    await this._gravar(ctx, chaveComando, { hash, did: comando.subjectDid, criadoEm: agora, tipo: 'RECUPERACAO_CHAVE' });
    return JSON.stringify(documento);
  }

  async RevogarDidV2Assinado(ctx, comandoJson, keyId, assinatura) {
    this._exigirMspEscrita(ctx);
    const comando = this._lerComando(comandoJson, 'CustodyChainDidRevocation');
    this._validarComandoRevogacaoDid(comando, keyId);

    const chaveComando = ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['command', comando.commandId]);
    const hash = hashCanonico(comando);
    const comandoExistente = await this._lerEstado(ctx, chaveComando);
    if (comandoExistente) {
      this._exigirMesmoHash(comandoExistente.hash, hash, 'a revogação DID');
      return this.ResolverDid(ctx, comando.subjectDid);
    }
    this._validarJanelaComando(ctx, comando);

    const governanca = await this._obterGovernancaIdentidades(ctx);
    if (comando.actorDid === comando.subjectDid) {
      throw erroCC(CODIGOS.AUTO_REVOGACAO, 'Um administrador não pode revogar a própria identidade.');
    }
    if (governanca.revision !== comando.expectedGovernanceRevision) {
      throw erroCC(CODIGOS.VERSAO_CONFLITANTE, 'A governança de identidades mudou; prepare uma nova revogação.');
    }
    if (!governanca.activeAdminDids.includes(comando.actorDid)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'O DID signatário não é administrador ativo na governança.');
    }
    const administrador = await this._obterDocumentoDid(ctx, comando.actorDid);
    const chaveAdministrativa = administrador.verificationMethod?.find((metodo) => metodo.id === keyId);
    if (administrador.status !== 'ATIVO' || administrador.ativo !== true
        || !chaveAdministrativa || !administrador.capabilityInvocation?.includes(keyId)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'DID administrador não possui capacidade para revogar identidades.');
    }
    this._verificarAssinatura(comando, assinatura, chaveAdministrativa.publicKeyMultibase);

    const chaveDid = ctx.stub.createCompositeKey(PREFIXO_DID, [comando.subjectDid]);
    const documento = await this._obterDocumentoDid(ctx, comando.subjectDid);
    if (documento.version !== 2 || documento.status !== 'ATIVO' || documento.ativo !== true
        || documento.documentVersion !== comando.expectedDocumentVersion) {
      throw erroCC(CODIGOS.VERSAO_CONFLITANTE, 'DID não está ativo na versão esperada para revogação.');
    }
    if (documento.metodoDid === 'did:legal:admin' && governanca.activeAdminDids.length <= 1) {
      throw erroCC(CODIGOS.ULTIMO_ADMIN, 'Não é permitido revogar o último administrador ativo.');
    }

    const agora = this._agora(ctx);
    documento.status = 'REVOGADO';
    documento.ativo = false;
    documento.revogadoEm = agora;
    documento.revogadoPorDid = comando.actorDid;
    documento.motivoRevogacao = comando.reason;
    documento.documentVersion += 1;
    for (const metodo of documento.verificationMethod || []) {
      if (metodo.status === 'ACTIVE') {
        metodo.status = 'REVOKED';
        metodo.validUntil = agora;
        metodo.retirementReason = 'ADMIN_REVOCATION';
      }
    }
    if (documento.metodoDid === 'did:legal:admin') {
      governanca.activeAdminDids = governanca.activeAdminDids.filter((did) => did !== documento.did);
    }
    governanca.revision += 1;
    governanca.updatedAt = agora;
    await this._gravar(ctx, chaveDid, documento);
    await this._salvarGovernancaIdentidades(ctx, governanca);
    await this._gravar(ctx, chaveComando, {
      hash, did: comando.subjectDid, actorDid: comando.actorDid, criadoEm: agora,
      tipo: 'REVOGACAO_DID', governanceRevision: governanca.revision,
    });
    return JSON.stringify(documento);
  }

  async ResolverDid(ctx, did) {
    return JSON.stringify(await this._obterDocumentoDid(ctx, did));
  }

  async ConsultarGovernancaIdentidadesV1(ctx) {
    return JSON.stringify(await this._obterGovernancaIdentidades(ctx));
  }

  // ---------------------------------------------------------------- credencial de permissão (VC v2)

  async EmitirCredencialPermissaoV2(ctx, credencialJson) {
    this._exigirMspEscrita(ctx);
    const credencial = this._lerCredencialPermissao(credencialJson);
    this._validarEnvelopeCredencialPermissao(credencial);

    const chave = ctx.stub.createCompositeKey(PREFIXO_CREDENCIAL, [credencial.id]);
    const { proof, ...credencialSemProva } = credencial;
    const hashCredencial = this._hashCanonico(credencialSemProva);

    // Reenvio: confere só o conteúdo gravado. A chave atual do emissor pode ter girado desde a emissão.
    const registroExistente = await this._lerEstado(ctx, chave);
    if (registroExistente) {
      this._exigirMesmoHash(registroExistente.credentialHashSha256, hashCredencial, `a credencial ${credencial.id}`);
      return credencial.id;
    }

    const emissor = await this._obterDocumentoDid(ctx, credencial.issuer);
    const titular = await this._obterDocumentoDid(ctx, credencial.credentialSubject.id);
    const metodo = emissor.verificationMethod?.find((item) => item.id === proof.verificationMethod);
    if (!metodo || !emissor.assertionMethod?.includes(metodo.id)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A chave do emissor não possui capacidade assertionMethod para emitir VC.');
    }
    this._verificarAssinatura(credencialSemProva, proof.proofValue, metodo.publicKeyMultibase);

    if (!this._documentoAtivoV2(emissor) || emissor.metodoDid !== 'did:legal:admin') {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'DID emissor não é um administrador ativo para emitir VC de permissão.');
    }
    if (!this._documentoAtivoV2(titular)) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'DID titular não está ativo para receber VC de permissão.');
    }
    this._validarEscopoCredencial(credencial.credentialSubject, titular);
    validarCargoParaPerfil(credencial.credentialSubject.perfil, credencial.credentialSubject.cargo);

    const subject = credencial.credentialSubject;
    await this._gravar(ctx, chave, {
      credencialId: credencial.id,
      tipo: 'PERMISSAO',
      formato: 'VC_V1',
      did: subject.id,
      didEmissor: credencial.issuer,
      perfil: subject.perfil,
      ...(subject.cargo === undefined ? {} : { cargo: subject.cargo }),
      processoId: subject.authorization?.processoId || null,
      assetId: subject.authorization?.assetId || null,
      operacoes: subject.authorization?.operations || [],
      emitidaEm: credencial.issuanceDate,
      expiraEm: credencial.expirationDate || null,
      vcHashSha256: this._hashCanonico(credencial),
      credentialHashSha256: hashCredencial,
      verifiableCredential: credencial,
      status: 'ATIVA',
      revogada: false,
      registradaEm: this._agora(ctx),
    });
    return credencial.id;
  }

  async RevogarCredencialV2(ctx, comandoJson, keyId, assinatura) {
    this._exigirMspEscrita(ctx);
    const comando = this._lerComando(comandoJson, 'CustodyChainCredentialRevocation');
    this._validarJanelaComando(ctx, comando);
    this._validarComandoRevogacaoCredencial(comando, keyId);

    const chave = ctx.stub.createCompositeKey(PREFIXO_CREDENCIAL, [comando.credentialId]);
    const credencial = await this._lerEstado(ctx, chave);
    if (!credencial) {
      throw erroCC(CODIGOS.CREDENCIAL_NAO_ENCONTRADA, `Credencial não encontrada: ${comando.credentialId}`);
    }
    if (credencial.formato !== 'VC_V1' || credencial.didEmissor !== comando.issuerDid) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A credencial não pode ser revogada por este emissor.');
    }

    const emissor = await this._obterDocumentoDid(ctx, comando.issuerDid);
    const metodo = emissor.verificationMethod?.find((item) => item.id === keyId);
    if (!this._documentoAtivoV2(emissor) || !metodo || !emissor.assertionMethod?.includes(keyId)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A chave do emissor não possui capacidade assertionMethod para revogar VC.');
    }
    this._verificarAssinatura(comando, assinatura, metodo.publicKeyMultibase);

    if (credencial.revogada) return JSON.stringify(credencial);
    credencial.revogada = true;
    credencial.status = 'REVOGADA';
    credencial.revogadaEm = this._agora(ctx);
    await this._gravar(ctx, chave, credencial);
    return JSON.stringify(credencial);
  }

  async VerificarCredencial(ctx, credencialId) {
    const credencial = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_CREDENCIAL, [credencialId]));
    if (!credencial) return JSON.stringify({ valido: false, motivo: 'Credencial não encontrada no ledger.' });
    if (credencial.revogada) return JSON.stringify({ valido: false, motivo: 'Credencial revogada.' });
    if (credencial.expiraEm && Date.parse(credencial.expiraEm) <= this._agoraMs(ctx)) {
      return JSON.stringify({ valido: false, motivo: 'Credencial expirada.' });
    }
    if (credencial.tipo === 'PERMISSAO' && !(await this._didEstaAtivo(ctx, credencial.did))) {
      return JSON.stringify({ valido: false, motivo: 'DID do titular não está ativo.' });
    }
    return JSON.stringify({ valido: true, motivo: null });
  }

  async ObterCredencial(ctx, credencialId) {
    const credencial = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_CREDENCIAL, [credencialId]));
    if (!credencial) {
      throw erroCC(CODIGOS.CREDENCIAL_NAO_ENCONTRADA, `Credencial não encontrada: ${credencialId}`);
    }
    return JSON.stringify(credencial);
  }

  // ---------------------------------------------------------------- operação assinada genérica

  async RegistrarOperacaoAssinadaV1(ctx, operacaoJson) {
    this._exigirMspEscrita(ctx);
    const txId = ctx.stub.getTxID();
    const operacao = this._lerOperacaoAssinada(operacaoJson);
    this._validarOperacaoAssinada(operacao);

    const chave = ctx.stub.createCompositeKey(PREFIXO_OPERACAO_ASSINADA, [operacao.operationId]);
    const { signature, ...operacaoSemAssinatura } = operacao;
    const hashOperacao = this._hashCanonico(operacaoSemAssinatura);

    // Reenvio: compara hash e assinatura com o gravado e NÃO consulta a chave atual do DID, que pode
    // ter girado ou sido retirada desde o primeiro registro (o contrato antigo falhava aí).
    const registroExistente = await this._lerEstado(ctx, chave);
    if (registroExistente) {
      const mesmaAssinatura = registroExistente.signedOperation?.signature === signature;
      if (registroExistente.operationHashSha256 !== hashOperacao || !mesmaAssinatura) {
        throw erroCC(CODIGOS.CONFLITO_IDEMPOTENCIA, `Conflito de idempotência para a operação: ${operacao.operationId}`);
      }
      return operacao.operationId;
    }

    const signatario = await this._obterDocumentoDid(ctx, operacao.signerDid);
    const metodo = signatario.verificationMethod?.find((item) => item.id === operacao.keyId);
    if (!metodo) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A chave do signatário não existe no documento DID.');
    }
    this._verificarAssinatura(operacaoSemAssinatura, signature, metodo.publicKeyMultibase);
    if (!signatario.capabilityInvocation?.includes(metodo.id)) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, 'A chave do signatário não possui capabilityInvocation para publicar a operação.');
    }
    this._validarJanelaOperacao(ctx, operacao);
    if (!this._documentoAtivoV2(signatario)) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'DID do signatário não está ativo para publicar a operação.');
    }
    const efeito = await this._prepararEfeito(ctx, operacao, signatario, txId);

    await this._gravar(ctx, chave, {
      operationId: operacao.operationId,
      formato: 'SIGNED_OPERATION_V1',
      operation: operacao.operation,
      signerDid: operacao.signerDid,
      keyId: operacao.keyId,
      timestamp: operacao.timestamp,
      expiresAt: operacao.expiresAt,
      nonce: operacao.nonce,
      operationHashSha256: hashOperacao,
      signedOperation: operacao,
      registradaEm: this._agora(ctx),
    });
    await this._gravarNovoEstadoDoAtivo(ctx, operacao, hashOperacao, efeito, txId);
    return operacao.operationId;
  }

  // ---------------------------------------------------------------- ativo (vestígio) no ledger

  async LerAtivo(ctx, assetRef) {
    return JSON.stringify(await this._obterAtivo(ctx, assetRef));
  }

  /** Índice AOP do ativo em ordem de seq: a linha do tempo DO LEDGER (cada item aponta para a operação assinada). */
  async HistoricoDoAtivo(ctx, assetRef) {
    this._exigirAssetRef(assetRef);
    const iterator = await ctx.stub.getStateByPartialCompositeKey(PREFIXO_ATIVO_OPERACAO, [assetRef]);
    const entradas = [];
    try {
      for (let resultado = await iterator.next(); !resultado.done; resultado = await iterator.next()) {
        if (resultado.value?.value?.length > 0) {
          entradas.push(JSON.parse(Buffer.from(resultado.value.value).toString('utf8')));
        }
      }
    } finally {
      await iterator.close();
    }
    entradas.sort((a, b) => a.seq - b.seq);
    return JSON.stringify(entradas);
  }

  /**
   * Valida o payload (esquema fechado), a permissão do signatário (RN17) e a regra de domínio da operação.
   * Não escreve nada: devolve o ASSET que ficará gravado (sem seq e ultimoOperationHash, que vêm depois).
   */
  async _prepararEfeito(ctx, operacao, signatario, txId) {
    const nome = operacao.operation;
    const payload = validarPayload(nome, operacao.payload);
    const { cargo } = await this._exigirPermissaoDaOperacao(ctx, operacao, signatario);
    if (nome === 'COLETA_REGISTRAR') return this._prepararColeta(ctx, operacao, payload, txId);
    const ativo = await this._obterAtivo(ctx, payload.assetRef);
    const proximo = aplicarOperacao({
      nomeDaOperacao: nome, payload, ativo, signerDid: operacao.signerDid, operationId: operacao.operationId, signerCargo: cargo,
    });
    if (nome === 'REMESSA_CRIAR') await this._exigirDestinoApto(ctx, payload, cargo);
    return proximo;
  }

  async _prepararColeta(ctx, operacao, payload, txId) {
    const chaveAtivo = ctx.stub.createCompositeKey(PREFIXO_ATIVO, [payload.assetRef]);
    if (!estadoVazio(await ctx.stub.getState(chaveAtivo))) {
      throw erroCC(CODIGOS.ATIVO_JA_EXISTE, 'Já existe um ativo com este assetRef.');
    }
    const agora = this._agora(ctx);
    return {
      assetRef: payload.assetRef,
      estado: ESTADOS_DO_VESTIGIO.COLETADO,
      custodianDid: operacao.signerDid,
      hashVestigio: payload.hashVestigio,
      ...(payload.anexoSha256 === undefined ? {} : { anexoSha256: payload.anexoSha256 }),
      ...(payload.atributosHash === undefined ? {} : { atributosHash: payload.atributosHash }),
      criadoEm: agora,
      criadoEmTx: txId,
    };
  }

  /**
   * Grava ASSET e o índice AOP: a coleta cria o ativo em seq 1; as demais operações incrementam a seq. C2: o índice
   * guarda o id da transação que registrou a operação (é o `txId` que a linha do tempo e o verificador mostram).
   */
  async _gravarNovoEstadoDoAtivo(ctx, operacao, hashOperacao, conteudo, txId) {
    const seq = (conteudo.seq ?? 0) + 1;
    const ativo = { ...conteudo, seq, ultimoOperationHash: hashOperacao };
    await this._gravar(ctx, ctx.stub.createCompositeKey(PREFIXO_ATIVO, [ativo.assetRef]), ativo);
    await this._gravar(ctx, ctx.stub.createCompositeKey(PREFIXO_ATIVO_OPERACAO, [ativo.assetRef, this._sequenciaOrdenavel(seq)]), {
      seq,
      operationId: operacao.operationId,
      operation: operacao.operation,
      operationHashSha256: hashOperacao,
      signerDid: operacao.signerDid,
      estadoApos: ativo.estado,
      txId,
      registradaEm: this._agora(ctx),
    });
  }

  /**
   * RN17: a VC do signatário existe, é dele, tem perfil permitido para a operação e método de DID coerente. O cargo da VC
   * (fail-closed: ausente nega o que depende de cargo) é conferido aqui; devolve `{ perfil, cargo }` (o efeito usa o cargo).
   */
  async _exigirPermissaoDaOperacao(ctx, operacao, signatario) {
    const credencial = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_CREDENCIAL, [operacao.payload.credencialId]));
    const regra = credencial ? ESCOPO_POR_PERFIL[credencial.perfil] : undefined;
    if (!credencial || credencial.tipo !== 'PERMISSAO' || credencial.did !== operacao.signerDid
        || !OPERACOES[operacao.operation].perfis.includes(credencial.perfil) || !regra || signatario.metodoDid !== regra.metodoDid
        || (credencial.operacoes?.length > 0 && !credencial.operacoes.includes(operacao.operation))) {
      throw erroCC(CODIGOS.NAO_AUTORIZADO, `O signatário não possui permissão vigente para ${operacao.operation}.`);
    }
    this._exigirCredencialVigente(ctx, credencial);
    const cargo = cargoDaCredencial(credencial);
    exigirCargoDaOperacao(operacao.operation, credencial.perfil, cargo);
    return { perfil: credencial.perfil, cargo };
  }

  _exigirCredencialVigente(ctx, credencial, codigo = CODIGOS.CREDENCIAL_INVALIDA) {
    if (credencial.revogada || credencial.status !== 'ATIVA'
        || (credencial.expiraEm && Date.parse(credencial.expiraEm) <= this._agoraMs(ctx))) {
      throw erroCC(codigo, 'A credencial de permissão está revogada ou expirada.');
    }
  }

  /**
   * O destinatário precisa ser um DID ativo com VC vigente de perfil que recebe (RN17 também vale para quem recebe). Delegado e MP só
   * enviam a perfil CUSTODIA; o perfil do destino sai da VC dele, já conferida como do DID informado e com método de DID coerente.
   */
  async _exigirDestinoApto(ctx, payload, cargoDoRemetente) {
    const credencial = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_CREDENCIAL, [payload.destinoCredencialId]));
    const regra = credencial ? ESCOPO_POR_PERFIL[credencial.perfil] : undefined;
    const destino = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_DID, [payload.destinoDid]));
    const apto = credencial && credencial.tipo === 'PERMISSAO' && credencial.did === payload.destinoDid
      && PERFIS_QUE_RECEBEM_REMESSA.includes(credencial.perfil) && regra
      && destino && this._documentoAtivoV2(destino) && destino.metodoDid === regra.metodoDid
      && !(credencial.operacoes?.length > 0 && !credencial.operacoes.includes('REMESSA_RECEBER'));
    if (!apto) throw erroCC(CODIGOS.DESTINO_INVALIDO, 'O destinatário não possui permissão para receber remessas.');
    this._exigirCredencialVigente(ctx, credencial, CODIGOS.DESTINO_INVALIDO);
    exigirDestinoDoCargo(cargoDoRemetente, credencial.perfil);
  }

  async _obterAtivo(ctx, assetRef) {
    this._exigirAssetRef(assetRef);
    const ativo = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_ATIVO, [assetRef]));
    if (!ativo) throw erroCC(CODIGOS.ATIVO_NAO_ENCONTRADO, 'Ativo não encontrado.');
    return ativo;
  }

  _exigirAssetRef(assetRef) {
    if (typeof assetRef !== 'string' || !PADRAO_ASSET_REF.test(assetRef)) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'assetRef inválido.');
    }
  }

  /** Zeros à esquerda: a ordem lexical das chaves AOP coincide com a ordem numérica de seq. */
  _sequenciaOrdenavel(seq) {
    return String(seq).padStart(DIGITOS_DA_SEQUENCIA, '0');
  }

  async ObterOperacaoAssinadaV1(ctx, operationId) {
    if (!this._identificadorValido(operationId)) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'Identificador de operação inválido.');
    }
    const registro = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_OPERACAO_ASSINADA, [operationId]));
    if (!registro) {
      throw erroCC(CODIGOS.OPERACAO_NAO_ENCONTRADA, `Operação assinada não encontrada: ${operationId}`);
    }
    return JSON.stringify(registro);
  }

  async HistoricoRegistro(ctx, assetId) {
    if (typeof assetId !== 'string' || !PADRAO_ID_NUMERICO.test(assetId)) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'Identificador de ativo inválido.');
    }
    const iterator = await ctx.stub.getStateByPartialCompositeKey(PREFIXO_HISTORICO, [assetId]);
    const eventos = [];
    try {
      for (let resultado = await iterator.next(); !resultado.done; resultado = await iterator.next()) {
        if (resultado.value?.value?.length > 0) {
          eventos.push(JSON.parse(Buffer.from(resultado.value.value).toString('utf8')));
        }
      }
    } finally {
      await iterator.close();
    }
    eventos.sort((a, b) => Date.parse(a.ocorridoEm) - Date.parse(b.ocorridoEm));
    return JSON.stringify(eventos);
  }

  // ---------------------------------------------------------------- relógio e armazenamento

  _agoraMs(ctx) {
    const { seconds, nanos } = ctx.stub.getTxTimestamp();
    return segundosParaNumero(seconds) * 1000 + Math.floor(nanos / 1e6);
  }

  _agora(ctx) {
    return new Date(this._agoraMs(ctx)).toISOString();
  }

  async _gravar(ctx, chave, valor) {
    await ctx.stub.putState(chave, Buffer.from(JSON.stringify(valor)));
  }

  async _lerEstado(ctx, chave) {
    const bytes = await ctx.stub.getState(chave);
    return estadoVazio(bytes) ? null : JSON.parse(Buffer.from(bytes).toString('utf8'));
  }

  async _obterDocumentoDid(ctx, did) {
    if (typeof did !== 'string' || !PADRAO_DID.test(did)) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'DID inválido.');
    }
    const documento = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_DID, [did]));
    if (!documento) throw erroCC(CODIGOS.DID_NAO_ENCONTRADO, `DID não encontrado: ${did}`);
    return documento;
  }

  async _didEstaAtivo(ctx, did) {
    const documento = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_DID, [did]));
    return documento?.ativo === true;
  }

  async _obterGovernancaIdentidades(ctx) {
    const governanca = await this._lerEstado(ctx, ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['identity-governance']));
    if (!governanca) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'A governança de identidades ainda não foi inicializada (faça o bootstrap).');
    }
    if (governanca.type !== 'CustodyChainIdentityGovernance' || governanca.version !== 1
        || !ehInteiroPositivo(governanca.revision)
        || !Array.isArray(governanca.activeAdminDids) || governanca.activeAdminDids.length === 0
        || governanca.activeAdminDids.some((did) => !PADRAO_DID_ADMIN.test(did))) {
      throw erroCC(CODIGOS.GOVERNANCA_INVALIDA, 'O registro de governança de identidades está inválido.');
    }
    return governanca;
  }

  async _salvarGovernancaIdentidades(ctx, governanca) {
    await this._gravar(ctx, ctx.stub.createCompositeKey(PREFIXO_GOVERNANCA, ['identity-governance']), governanca);
  }

  // ---------------------------------------------------------------- autorização e criptografia

  _exigirMspEscrita(ctx) {
    const mspId = ctx.clientIdentity.getMSPID();
    if (mspId !== MSP_ESCRITA) {
      throw erroCC(CODIGOS.MSP_NAO_AUTORIZADO, `MSP não autorizado para esta operação: ${mspId}`);
    }
  }

  _documentoAtivoV2(documento) {
    return documento.version === 2 && documento.status === 'ATIVO' && documento.ativo === true;
  }

  _hashCanonico(valor) {
    try {
      return hashCanonico(valor);
    } catch {
      throw erroCC(CODIGOS.ENVELOPE_INVALIDO, 'O conteúdo não possui forma canônica válida (apenas inteiros seguros).');
    }
  }

  _verificarAssinatura(valor, assinatura, publicKeyMultibase) {
    if (!assinaturaBase64UrlValida(assinatura) || !multikeyValido(publicKeyMultibase)) {
      throw erroCC(CODIGOS.ASSINATURA_INVALIDA, 'Assinatura ou chave pública em formato inválido.');
    }
    this._hashCanonico(valor);
    if (!verificarAssinaturaCanonica(valor, assinatura, publicKeyMultibase)) {
      throw erroCC(CODIGOS.ASSINATURA_INVALIDA, 'A assinatura não confere com o conteúdo e a chave do DID.');
    }
  }

  _exigirMesmoHash(hashGravado, hashRecebido, descricao) {
    if (hashGravado !== hashRecebido) {
      throw erroCC(CODIGOS.CONFLITO_IDEMPOTENCIA, `Conflito de idempotência para ${descricao}.`);
    }
  }

  _identificadorValido(valor) {
    return typeof valor === 'string' && PADRAO_IDENTIFICADOR.test(valor);
  }

  // ---------------------------------------------------------------- leitura e validação de entrada

  _lerJson(texto, limite, codigo, descricao) {
    if (typeof texto !== 'string' || texto.length === 0 || texto.length > limite) {
      throw erroCC(codigo, `${descricao} inválido.`);
    }
    let valor;
    try {
      valor = JSON.parse(texto);
    } catch {
      throw erroCC(codigo, `${descricao} não contém JSON válido.`);
    }
    if (!ehObjetoSimples(valor)) throw erroCC(codigo, `${descricao} inválido.`);
    return valor;
  }

  _lerComando(comandoJson, tipoEsperado) {
    const comando = this._lerJson(comandoJson, LIMITE_COMANDO, CODIGOS.COMANDO_INVALIDO, 'Comando DID');
    if (comando.type !== tipoEsperado || comando.version !== 1) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Tipo ou versão do comando DID inválido.');
    }
    return comando;
  }

  _lerCredencialPermissao(credencialJson) {
    return this._lerJson(credencialJson, LIMITE_CREDENCIAL, CODIGOS.ENVELOPE_INVALIDO, 'VC de permissão');
  }

  _lerOperacaoAssinada(operacaoJson) {
    return this._lerJson(operacaoJson, LIMITE_OPERACAO, CODIGOS.ENVELOPE_INVALIDO, 'Operação assinada');
  }

  _valoresCanonicos(valor) {
    if (valor === null || typeof valor === 'string' || typeof valor === 'boolean') return true;
    if (typeof valor === 'number') return Number.isSafeInteger(valor);
    if (Array.isArray(valor)) return valor.every((item) => this._valoresCanonicos(item));
    if (typeof valor === 'object') return Object.values(valor).every((item) => this._valoresCanonicos(item));
    return false;
  }

  _validarOperacaoAssinada(operacao) {
    if (operacao.type !== 'CustodyChainSignedOperation'
        || operacao.version !== 1
        || !this._identificadorValido(operacao.operationId)
        || !ehObjetoSimples(operacao.payload)
        || typeof operacao.signerDid !== 'string' || !PADRAO_DID.test(operacao.signerDid)
        || typeof operacao.keyId !== 'string' || !operacao.keyId.startsWith(`${operacao.signerDid}#`)
        || operacao.algorithm !== 'Ed25519'
        || operacao.canonicalization !== CANONICALIZACAO
        || operacao.audience !== AUDIENCIA
        || typeof operacao.timestamp !== 'string' || typeof operacao.expiresAt !== 'string'
        || typeof operacao.nonce !== 'string' || !PADRAO_NONCE.test(operacao.nonce)
        || !assinaturaBase64UrlValida(operacao.signature)
        || !this._valoresCanonicos(operacao)) {
      throw erroCC(CODIGOS.ENVELOPE_INVALIDO, 'Envelope da operação assinada inválido.');
    }
    // Sem política não há operação: nada é gravado "só porque está assinado".
    if (!operacaoConhecida(operacao.operation)) {
      throw erroCC(CODIGOS.OPERACAO_DESCONHECIDA, 'Operação desconhecida: não há política de custódia para ela.');
    }
  }

  _validarJanelaOperacao(ctx, operacao) {
    const emitidaEm = Date.parse(operacao.timestamp);
    const expiraEm = Date.parse(operacao.expiresAt);
    const agora = this._agoraMs(ctx);
    if (!Number.isFinite(emitidaEm) || !Number.isFinite(expiraEm)
        || expiraEm <= emitidaEm || expiraEm - emitidaEm > VALIDADE_MAXIMA_OPERACAO_MS
        || expiraEm < agora || emitidaEm > agora + TOLERANCIA_RELOGIO_MS) {
      throw erroCC(CODIGOS.JANELA_TEMPORAL, 'Janela temporal da operação assinada inválida ou expirada.');
    }
  }

  _validarJanelaComando(ctx, comando) {
    if (!this._identificadorValido(comando.commandId)
        || comando.audience !== AUDIENCIA
        || typeof comando.issuedAt !== 'string' || typeof comando.expiresAt !== 'string') {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Metadados do comando DID inválidos.');
    }
    const emitidoEm = Date.parse(comando.issuedAt);
    const expiraEm = Date.parse(comando.expiresAt);
    const agora = this._agoraMs(ctx);
    if (!Number.isFinite(emitidoEm) || !Number.isFinite(expiraEm)
        || expiraEm <= emitidoEm || expiraEm < agora || emitidoEm > agora + TOLERANCIA_RELOGIO_MS) {
      throw erroCC(CODIGOS.JANELA_TEMPORAL, 'Janela temporal do comando DID inválida ou expirada.');
    }
  }

  _validarDocumentoDidAdmin(did, verificationMethodId, publicKeyMultibase) {
    if (typeof did !== 'string' || !PADRAO_DID_ADMIN.test(did)) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'DID administrador inválido.');
    }
    if (verificationMethodId !== `${did}#auth-1`) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'Identificador do método de verificação inválido.');
    }
    if (!multikeyValido(publicKeyMultibase)) {
      throw erroCC(CODIGOS.ARGUMENTO_INVALIDO, 'Chave pública Multikey inválida.');
    }
  }

  _validarComandoRegistro(comando) {
    if (typeof comando.did !== 'string' || !PADRAO_DID.test(comando.did)
        || comando.metodoDid !== comando.did.split(':').slice(0, 3).join(':')
        || comando.verificationMethodId !== `${comando.did}#key-1`
        || !this._identificadorValido(comando.enrollmentId)
        || !multikeyValido(comando.publicKeyMultibase)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Conteúdo do comando de registro DID inválido.');
    }
  }

  _validarComandoAtivacao(comando, keyId) {
    if (typeof comando.actorDid !== 'string' || !PADRAO_DID_ADMIN.test(comando.actorDid)
        || typeof comando.subjectDid !== 'string' || !PADRAO_DID.test(comando.subjectDid)
        || typeof keyId !== 'string' || !keyId.startsWith(`${comando.actorDid}#`)
        || !ehInteiroPositivo(comando.expectedDocumentVersion)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Conteúdo do comando de ativação DID inválido.');
    }
  }

  _validarComandoRotacao(comando) {
    const novoMetodo = comando.newVerificationMethod;
    if (typeof comando.subjectDid !== 'string' || !PADRAO_DID.test(comando.subjectDid)
        || !ehInteiroPositivo(comando.expectedDocumentVersion)
        || typeof comando.currentKeyId !== 'string' || !comando.currentKeyId.startsWith(`${comando.subjectDid}#`)
        || !ehObjetoSimples(novoMetodo)
        || typeof novoMetodo.id !== 'string' || !novoMetodo.id.startsWith(`${comando.subjectDid}#`)
        || novoMetodo.type !== 'Multikey' || novoMetodo.controller !== comando.subjectDid
        || !multikeyValido(novoMetodo.publicKeyMultibase)
        || comando.algorithm !== 'Ed25519'
        || comando.canonicalization !== CANONICALIZACAO
        || typeof comando.nonce !== 'string' || !PADRAO_NONCE.test(comando.nonce)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Conteúdo do comando de rotação DID inválido.');
    }
  }

  _validarComandoRecuperacao(comando, keyIdAdmin) {
    if (typeof comando.actorDid !== 'string' || !PADRAO_DID_ADMIN.test(comando.actorDid)
        || typeof comando.subjectDid !== 'string' || !PADRAO_DID.test(comando.subjectDid)
        || typeof keyIdAdmin !== 'string' || !keyIdAdmin.startsWith(`${comando.actorDid}#`)
        || !['LOST_KEY', 'DEVICE_LOST', 'COMPROMISED'].includes(comando.reason)
        || !ehObjetoSimples(comando.recoveryRequest)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Conteúdo do comando de recuperação DID inválido.');
    }
  }

  _validarPedidoRecuperacao(ctx, pedido, documento, comando) {
    const novoMetodo = pedido.newVerificationMethod;
    const prefixo = documento.authentication?.[0]?.includes('#auth-') ? 'auth' : 'key';
    if (!this._identificadorValido(pedido.requestId)
        || pedido.type !== 'CustodyChainDidKeyRecoveryRequest' || pedido.version !== 1
        || pedido.subjectDid !== comando.subjectDid || pedido.expectedDocumentVersion !== documento.documentVersion
        || pedido.algorithm !== 'Ed25519' || pedido.canonicalization !== CANONICALIZACAO
        || pedido.audience !== AUDIENCIA
        || typeof pedido.nonce !== 'string' || !PADRAO_NONCE.test(pedido.nonce)
        || !ehObjetoSimples(novoMetodo) || novoMetodo.type !== 'Multikey' || novoMetodo.controller !== pedido.subjectDid
        || novoMetodo.id !== `${pedido.subjectDid}#${prefixo}-${this._obterSequenciaChave(documento) + 1}`
        || !multikeyValido(novoMetodo.publicKeyMultibase)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Pedido de recuperação DID inválido.');
    }
    this._validarJanelaComando(ctx, pedido);
    if (!this._documentoAtivoV2(documento)) {
      throw erroCC(CODIGOS.ESTADO_INVALIDO, 'Somente um DID v2 ativo pode ser recuperado.');
    }
  }

  _validarComandoRevogacaoDid(comando, keyId) {
    if (typeof comando.actorDid !== 'string' || !PADRAO_DID_ADMIN.test(comando.actorDid)
        || typeof comando.subjectDid !== 'string' || !PADRAO_DID.test(comando.subjectDid)
        || typeof keyId !== 'string' || !keyId.startsWith(`${comando.actorDid}#`)
        || !ehInteiroPositivo(comando.expectedDocumentVersion)
        || !ehInteiroPositivo(comando.expectedGovernanceRevision)
        || typeof comando.reason !== 'string' || !/^[A-Z_]{3,64}$/.test(comando.reason)
        || comando.algorithm !== 'Ed25519'
        || comando.canonicalization !== CANONICALIZACAO
        || typeof comando.nonce !== 'string' || !PADRAO_NONCE.test(comando.nonce)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Conteúdo do comando de revogação DID inválido.');
    }
  }

  _validarComandoRevogacaoCredencial(comando, keyId) {
    if (!this._identificadorValido(comando.credentialId)
        || typeof comando.issuerDid !== 'string' || !PADRAO_DID_ADMIN.test(comando.issuerDid)
        || typeof keyId !== 'string' || !keyId.startsWith(`${comando.issuerDid}#`)) {
      throw erroCC(CODIGOS.COMANDO_INVALIDO, 'Conteúdo do comando de revogação de VC inválido.');
    }
  }

  _validarEnvelopeCredencialPermissao(credencial) {
    const subject = credencial.credentialSubject;
    const status = credencial.credentialStatus;
    const proof = credencial.proof;
    const emitidaEm = Date.parse(credencial.issuanceDate);
    const expiraEm = Date.parse(credencial.expirationDate);
    const valida = this._identificadorValido(credencial.id)
      && Array.isArray(credencial['@context'])
      && credencial['@context'].includes('https://www.w3.org/2018/credentials/v1')
      && Array.isArray(credencial.type)
      && credencial.type.includes('VerifiableCredential')
      && credencial.type.includes('CustodyChainPermissionCredential')
      && typeof credencial.issuer === 'string' && PADRAO_DID_ADMIN.test(credencial.issuer)
      && Number.isFinite(emitidaEm)
      && (credencial.expirationDate === undefined || (Number.isFinite(expiraEm) && expiraEm > emitidaEm))
      && ehObjetoSimples(subject)
      && typeof subject.id === 'string' && PADRAO_DID.test(subject.id)
      && typeof subject.perfil === 'string' && /^[A-Z_]{3,20}$/.test(subject.perfil)
      && cargoBemFormado(subject.cargo)
      && this._escopoBemFormado(subject.authorization)
      && ehObjetoSimples(status)
      && status.id === `${credencial.id}#status` && status.type === 'CustodyChainLedgerStatusV1'
      && ehObjetoSimples(proof)
      && proof.type === 'CustodyChainEd25519Signature2026'
      && proof.proofPurpose === 'assertionMethod'
      && proof.canonicalization === CANONICALIZACAO
      && typeof proof.verificationMethod === 'string' && proof.verificationMethod.startsWith(`${credencial.issuer}#`)
      && Number.isFinite(Date.parse(proof.created))
      && typeof proof.proofValue === 'string'
      && this._valoresCanonicos(credencial);
    if (!valida) throw erroCC(CODIGOS.ENVELOPE_INVALIDO, 'Envelope da VC de permissão inválido.');
  }

  _escopoBemFormado(authorization) {
    if (authorization === undefined) return true;
    return ehObjetoSimples(authorization)
      && typeof authorization.processoId === 'string' && PADRAO_ID_NUMERICO.test(authorization.processoId)
      && (authorization.assetId === undefined
        || (typeof authorization.assetId === 'string' && PADRAO_ID_NUMERICO.test(authorization.assetId)))
      && Array.isArray(authorization.operations) && authorization.operations.length > 0
      && new Set(authorization.operations).size === authorization.operations.length
      && authorization.operations.every((operacao) => OPERACOES_PERMITIDAS_EM_VC.has(operacao));
  }

  /** Perfil, método do DID do titular e operações do escopo precisam ser coerentes entre si. */
  _validarEscopoCredencial(subject, titular) {
    const authorization = subject.authorization;
    if (!authorization) return;
    const regra = ESCOPO_POR_PERFIL[subject.perfil];
    const coerente = regra
      && titular.metodoDid === regra.metodoDid
      && authorization.operations.every((operacao) => regra.operacoes.includes(operacao))
      && (regra.exigeAtivo ? authorization.assetId !== undefined : authorization.assetId === undefined);
    if (!coerente) {
      throw erroCC(CODIGOS.ESCOPO_INVALIDO, 'Perfil, DID ou escopo da VC de permissão não é autorizado.');
    }
  }

  // ---------------------------------------------------------------- chaves

  _obterSequenciaChave(documento) {
    if (ehInteiroPositivo(documento.keySequence)) return documento.keySequence;
    return Math.max(1, ...(documento.verificationMethod || []).map((metodo) => {
      const resultado = /#(?:key|auth)-(\d+)$/.exec(metodo.id);
      return resultado ? Number(resultado[1]) : 0;
    }));
  }

  _substituirCapacidade(capacidades, chaveAtual, chaveNova) {
    const resultado = (capacidades || []).filter((chave) => chave !== chaveAtual);
    if ((capacidades || []).includes(chaveAtual)) resultado.push(chaveNova);
    return resultado;
  }
}

// Exposto só para o teste que compara os nomes com frontend/src/lib/domain/estados.js.
CustodyChainContract.ESTADOS_DO_VESTIGIO = ESTADOS_DO_VESTIGIO;

module.exports = CustodyChainContract;
