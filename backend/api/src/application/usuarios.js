// Autoria: Lucas Barros Mota (2026)
// Gestão de usuários (T-10, RN07: SOMENTE o administrador cria usuários e emite VC de permissão).
//
// Criar usuário = três operações do ledger em sequência, todas ASSINADAS AGORA, enquanto o admin tem a
// sessão da wallet viva, e publicadas depois pela outbox, em ordem (cada uma vale 10 minutos a partir da
// assinatura; depois disso viram FALHA e o mesmo POST retoma):
//   1. registro do DID (prova de posse da chave do usuário, assinada pela wallet com a senha inicial);
//   2. ativação do DID (assinada pelo admin);
//   3. VC de permissão do perfil (assinada pelo admin).
// O usuário fica GERADO até a 3ª ser confirmada; só então vira ATIVO e pode entrar. O login é reservado na
// TX1 (UNIQUE no MySQL), então a projeção nunca falha por conflito. Se uma etapa falhar ou expirar, o mesmo
// POST (mesma senha inicial) RETOMA: consulta o ledger e assina só o que falta.
'use strict';

const crypto = require('node:crypto');
const { requisicaoInvalida, acessoNegado, conflito, naoEncontrado } = require('../domain/erros');
const { JANELA_DE_VALIDADE_MS } = require('../domain/envelopeAssinado');
const { exigirLoginNovo, exigirSenhaNova } = require('../domain/senha');
const { perfilParaBanco, perfilParaFrontend } = require('../domain/perfis');
const { cargoParaPerfil, CODIGOS_DE_CARGO, CODIGOS_DE_INSTITUICAO } = require('../domain/cargos');
const { USUARIOS } = require('../domain/consultas');
const {
  montarComandoDeRegistro, montarComandoDeAtivacao, montarCredencialDePermissao, montarComandoDeRecuperacao,
  montarComandoDeRevogacaoDeCredencial,
} = require('../domain/comandosDid');
const { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado } = require('../domain/tiposDeOperacao');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { ErroDeServico } = require('../infra/clienteDeServico');
const { comWallet, comoServicoIndisponivel } = require('./errosDeServico');
const { lerPaginacao, lerTexto, lerEscolha, parametroInvalido } = require('./parametrosDeConsulta');

const LIMITE_NOME = 120;
const LIMITE_MATRICULA = 30;
const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';
const PADRAO_ID_DE_USUARIO = /^[1-9][0-9]{0,17}$/;

const LOGIN_EM_USO = () => conflito('LOGIN_EM_USO', 'Este login já está em uso.');
const OPERACAO_EM_ANDAMENTO = () => conflito('OPERACAO_EM_ANDAMENTO', 'Há uma operação em andamento para este usuário. Aguarde a conclusão.');

const paraUsuarioListado = (usuario) => ({
  id: usuario.id,
  login: usuario.login,
  nome: usuario.nome,
  perfil: perfilParaFrontend(usuario.perfilCodigo),
  ...(usuario.cargo ? { cargo: usuario.cargo } : {}),
  ...(usuario.instituicao ? { instituicao: usuario.instituicao } : {}),
  ...(usuario.matricula ? { matricula: usuario.matricula } : {}),
  situacao: usuario.situacao,
  simulado: false,
});

function exigirAdministrador(ator) {
  if (ator?.perfilCodigo !== 'ADMIN') throw acessoNegado();
}

function criarCasosDeUsoDeUsuarios({
  unidade, carteira, gateway, conferirSenha, gerarHashDeSenha, acordarWorker = () => {}, aoPerderSessao = () => {},
  agora = () => new Date(), gerarUuid = () => crypto.randomUUID(),
  gerarSufixoDeDid = () => crypto.randomBytes(16).toString('hex'),
}) {
  const relogio = () => ({ agora, gerarUuid });
  const naWallet = (ator, chamada) => comWallet(chamada, { aoPerderSessao: () => aoPerderSessao(ator) });

  /** Busca paginada no servidor (só o administrador): nome ou login, perfil, cargo, instituição e situação; ordem por nome e id. */
  async function pesquisarUsuarios({ ator, consulta = {} }) {
    exigirAdministrador(ator);
    const { pagina, limite, deslocamento } = lerPaginacao(consulta);
    const perfil = lerTexto(consulta.perfil, 'perfil');
    const perfilCodigo = perfil === null ? null : perfilParaBanco(perfil);
    if (perfil !== null && perfilCodigo === null) throw parametroInvalido('perfil');
    const filtros = {
      texto: lerTexto(consulta.texto, 'texto'), perfilCodigo,
      cargo: lerEscolha(consulta.cargo, CODIGOS_DE_CARGO, 'cargo'),
      instituicao: lerEscolha(consulta.instituicao, CODIGOS_DE_INSTITUICAO, 'instituicao'),
      situacao: lerEscolha(consulta.situacao, USUARIOS.situacoes, 'situacao'),
    };
    const [usuarios, total] = await Promise.all([
      unidade.intervenientes.pesquisar({ filtros, limite, deslocamento }),
      unidade.intervenientes.contar({ filtros }),
    ]);
    return { usuarios: usuarios.map(paraUsuarioListado), total, pagina, limite };
  }

  function validarEntrada({ login, nome, perfil, cargo, instituicao, matricula, senha }) {
    exigirLoginNovo(login);
    exigirSenhaNova(senha);
    if (typeof nome !== 'string' || nome.trim().length === 0 || nome.length > LIMITE_NOME) {
      throw requisicaoInvalida(`O nome deve ter de 1 a ${LIMITE_NOME} caracteres.`);
    }
    const perfilCodigo = perfilParaBanco(perfil);
    if (!perfilCodigo) throw requisicaoInvalida('Perfil inválido.');
    const { cargo: cargoValido, instituicao: instituicaoValida, erro } = cargoParaPerfil(perfilCodigo, cargo, instituicao);
    if (erro) throw requisicaoInvalida(erro);
    const matriculaInformada = matricula !== undefined && matricula !== null && matricula !== '';
    if (matriculaInformada && (typeof matricula !== 'string' || matricula.trim().length === 0 || matricula.length > LIMITE_MATRICULA)) {
      throw requisicaoInvalida(`A matrícula deve ter até ${LIMITE_MATRICULA} caracteres.`);
    }
    return {
      perfilCodigo, nome: nome.trim(), cargo: cargoValido, instituicao: instituicaoValida, matricula: matriculaInformada ? matricula.trim() : null,
    };
  }

  /** Usuário novo (DID aleatório: nunca derivado do login, RN15/RNF17) ou GERADO a retomar. */
  async function definirAlvo({ login, perfilCodigo, cargo, instituicao, senha }) {
    const existente = await unidade.intervenientes.buscarPorLogin(login);
    if (!existente) {
      const metodoDid = await unidade.intervenientes.buscarMetodoDid(perfilCodigo);
      return { existente: null, metodoDid, did: `${metodoDid}:${gerarSufixoDeDid()}` };
    }
    if (existente.situacao !== 'GERADO' || existente.perfilCodigo !== perfilCodigo || (existente.cargo ?? null) !== cargo
      || (existente.instituicao ?? null) !== instituicao) throw LOGIN_EM_USO();
    if (!(await conferirSenha(senha, existente.senhaHash))) {
      throw conflito('RETOMADA_SENHA_DIVERGENTE', 'Este usuário está com a ativação pendente. Para retomar, informe a mesma senha inicial.');
    }
    if (await unidade.ledger.existeOperacaoAberta(existente.did)) throw OPERACAO_EM_ANDAMENTO();
    return { existente, metodoDid: await unidade.intervenientes.buscarMetodoDid(perfilCodigo), did: existente.did };
  }

  async function obterOuCriarIdentidadeNaWallet(ator, { did, senha, retomada }) {
    if (retomada) {
      try {
        return await naWallet(ator, () => carteira.consultarIdentidade(did));
      } catch (erro) {
        if (!(erro.codigo === 'WALLET_IDENTIDADE_NAO_ENCONTRADA')) throw erro;
      }
    }
    return naWallet(ator, () => carteira.criarIdentidade({ did, senha, tipoChave: 'padrao' }));
  }

  /** Documento DID no ledger, ou null se ainda não foi registrado. */
  async function consultarDidNoLedger(did) {
    try {
      return await gateway.resolverDid(did);
    } catch (erro) {
      if (erro instanceof ErroDeServico && erro.codigo === 'CC_DID_NAO_ENCONTRADO') return null;
      throw comoServicoIndisponivel(erro);
    }
  }

  /**
   * O que ainda falta no ledger. O que o ledger já confirmou é projetado direto na TX1 (a confirmação foi
   * observada, não presumida); o resto vira operação da outbox.
   */
  function planejar(documento, identidade) {
    if (!documento) return { registrar: true, ativar: true, projetarRegistro: false, projetarAtivacao: false };
    const chave = documento.verificationMethod?.find((metodo) => metodo.id === identidade.keyId);
    if (!chave || chave.publicKeyMultibase !== identidade.publicKeyMultibase) {
      throw conflito('IDENTIDADE_DIVERGENTE', 'O DID no ledger não corresponde à chave guardada na wallet.');
    }
    const ativo = documento.status === 'ATIVO';
    return { registrar: false, ativar: !ativo, projetarRegistro: true, projetarAtivacao: ativo };
  }

  async function assinarEtapas({ ator, alvo, identidade, plano, documento, perfilCodigo, cargo, senha }) {
    const etapas = [];
    if (plano.registrar) {
      const comando = montarComandoDeRegistro({
        did: alvo.did, metodoDid: alvo.metodoDid, keyId: identidade.keyId, publicKeyMultibase: identidade.publicKeyMultibase,
      }, relogio());
      const prova = await naWallet(ator, () => carteira.assinarRegistroDeDid({ did: alvo.did, senha, comando }));
      etapas.push({
        tipo: TIPOS_DE_OPERACAO.DID_REGISTRO, evento: EVENTOS.USUARIO_REGISTRAR_DID, operationId: comando.commandId,
        corpo: { command: comando, signature: prova.signature }, expiraEm: new Date(comando.expiresAt),
        projecao: { keyId: identidade.keyId, publicKeyMultibase: identidade.publicKeyMultibase },
      });
    }
    if (plano.ativar) {
      const comando = montarComandoDeAtivacao({
        actorDid: ator.did, subjectDid: alvo.did, expectedDocumentVersion: documento?.documentVersion ?? 1,
      }, relogio());
      const prova = await naWallet(ator, () => carteira.assinarComando(ator.handleDaWallet, comando));
      etapas.push({
        tipo: TIPOS_DE_OPERACAO.DID_ATIVACAO, evento: EVENTOS.USUARIO_ATIVAR_DID, operationId: comando.commandId,
        corpo: { command: comando, keyId: prova.keyId, signature: prova.signature }, expiraEm: new Date(comando.expiresAt),
        projecao: {},
      });
    }
    const { credencial, emitidaEm, validaAte } = montarCredencialDePermissao(
      { emissorDid: ator.did, titularDid: alvo.did, perfilCodigo, cargo }, relogio(),
    );
    const assinada = await naWallet(ator, () => carteira.assinarCredencial(ator.handleDaWallet, credencial));
    etapas.push({
      tipo: TIPOS_DE_OPERACAO.VC_PERMISSAO, evento: EVENTOS.USUARIO_EMITIR_VC, operationId: credencial.id,
      corpo: { credential: assinada }, expiraEm: new Date(emitidaEm.getTime() + JANELA_DE_VALIDADE_MS),
      projecao: { credencialId: credencial.id, emitidaEm: emitidaEm.toISOString(), validaAte: validaAte.toISOString() },
    });
    return etapas;
  }

  /** TX1: reserva o usuário, projeta o já confirmado, grava as operações PENDENTES e audita. */
  async function gravarNaOutbox({ ator, origem, alvo, identidade, plano, etapas, nome, login, senhaHash, perfilCodigo, cargo, instituicao, matricula }) {
    return unidade.executar(async (tx) => {
      let id;
      if (alvo.existente) {
        id = alvo.existente.id;
        await tx.intervenientes.travarPorId(id);
      } else {
        try {
          id = await tx.intervenientes.criarGerado({ perfilCodigo, login, nome, did: alvo.did, senhaHash, cargo, instituicao, matricula });
        } catch (erro) {
          if (erro?.code === ERRNO_DUPLICADO) throw LOGIN_EM_USO();
          throw erro;
        }
      }
      if (await tx.ledger.existeOperacaoAberta(alvo.did)) throw OPERACAO_EM_ANDAMENTO();
      if (plano.projetarRegistro) {
        await tx.intervenientes.projetarRegistroDeDid({ id, keyId: identidade.keyId, publicKeyMultibase: identidade.publicKeyMultibase });
      }
      if (plano.projetarAtivacao) await tx.intervenientes.projetarAtivacaoDeDid({ id });

      const operacoes = [];
      for (const etapa of etapas) {
        const ordinal = 1 + await tx.ledger.contarEventos({
          entidadeOrigem: 'interveniente', registroOrigemId: id, prefixoDoEvento: etapa.evento,
        });
        await tx.ledger.inserirPendente({
          operationId: etapa.operationId, tipoEnvelope: etapa.tipo, envelopeJson: JSON.stringify(etapa.corpo),
          hashCanonico: hashCanonico(etapa.corpo), comandoJson: JSON.stringify({
            intervenienteId: id, emissorId: ator.id, ...etapa.projecao,
          }),
          agregadoId: alvo.did, solicitanteId: ator.id, entidadeOrigem: 'interveniente', registroOrigemId: id,
          evento: eventoNumerado(etapa.evento, ordinal), expiraEm: etapa.expiraEm,
        });
        operacoes.push({ operationId: etapa.operationId, tipo: etapa.tipo });
      }
      await tx.auditoria.registrar({
        ...origem, intervenienteId: ator.id, acao: alvo.existente ? 'USUARIO_RETOMADO' : 'USUARIO_CRIADO', registroId: id,
      });
      return { id, operacoes };
    });
  }

  async function criarUsuario({ ator, login, nome, perfil, cargo, instituicao, matricula, senha, origem = {} }) {
    exigirAdministrador(ator);
    const entrada = validarEntrada({ login, nome, perfil, cargo, instituicao, matricula, senha });
    const alvo = await definirAlvo({ login, perfilCodigo: entrada.perfilCodigo, cargo: entrada.cargo, instituicao: entrada.instituicao, senha });
    const identidade = await obterOuCriarIdentidadeNaWallet(ator, { did: alvo.did, senha, retomada: Boolean(alvo.existente) });
    const documento = alvo.existente ? await consultarDidNoLedger(alvo.did) : null;
    const plano = planejar(documento, identidade);
    const etapas = await assinarEtapas({ ator, alvo, identidade, plano, documento, perfilCodigo: entrada.perfilCodigo, cargo: entrada.cargo, senha });
    const senhaHash = alvo.existente ? null : await gerarHashDeSenha(senha);

    const { id, operacoes } = await gravarNaOutbox({
      ator, origem, alvo, identidade, plano, etapas, login, nome: entrada.nome, senhaHash, perfilCodigo: entrada.perfilCodigo,
      cargo: entrada.cargo, instituicao: entrada.instituicao, matricula: entrada.matricula,
    });
    acordarWorker();
    return {
      usuario: { id, login, nome: entrada.nome, perfil, ...(entrada.cargo ? { cargo: entrada.cargo } : {}),
        ...(entrada.instituicao ? { instituicao: entrada.instituicao } : {}), ...(entrada.matricula ? { matricula: entrada.matricula } : {}), situacao: 'GERADO', simulado: false },
      operacoes,
    };
  }

  // ------------------------------------------------------------------ revogação de VC e reset de senha (admin)

  async function exigirUsuarioExistente(usuarioId) {
    const usuario = PADRAO_ID_DE_USUARIO.test(String(usuarioId)) ? await unidade.intervenientes.buscarPorId(usuarioId) : null;
    if (!usuario) throw naoEncontrado('USUARIO_NAO_ENCONTRADO', 'Usuário não encontrado.');
    return usuario;
  }

  /** Grava na TX1 a operação de um usuário já ativo (travando a linha dele) e audita. Devolve o operationId. */
  async function enfileirarOperacaoAdministrativa({ ator, alvo, origem, etapa, comandoPrivado, auditoria }) {
    return unidade.executar(async (tx) => {
      await tx.intervenientes.travarPorId(alvo.id);
      if (await tx.ledger.existeOperacaoAberta(alvo.did)) throw OPERACAO_EM_ANDAMENTO();
      const ordinal = 1 + await tx.ledger.contarEventos({
        entidadeOrigem: 'interveniente', registroOrigemId: alvo.id, prefixoDoEvento: etapa.evento,
      });
      await tx.ledger.inserirPendente({
        operationId: etapa.operationId, tipoEnvelope: etapa.tipo, envelopeJson: JSON.stringify(etapa.corpo),
        hashCanonico: hashCanonico(etapa.corpo), comandoJson: JSON.stringify(comandoPrivado),
        agregadoId: alvo.did, solicitanteId: ator.id, entidadeOrigem: 'interveniente', registroOrigemId: alvo.id,
        evento: eventoNumerado(etapa.evento, ordinal), expiraEm: etapa.expiraEm,
      });
      await tx.auditoria.registrar({ ...origem, intervenienteId: ator.id, acao: auditoria, registroId: alvo.id });
      return etapa.operationId;
    });
  }

  /**
   * RN17: revoga a VC de permissão do usuário no ledger (comando assinado pela sessão do admin). O usuário continua
   * autenticado; a próxima operação dele no chaincode falha com CC_CREDENCIAL_INVALIDA (a outbox marca FALHA sem mudar
   * o domínio) e, confirmada a revogação, a projeção marca credencial.situacao = REVOGADA. Nunca revoga o último
   * administrador apto: sem ele ninguém mais emitiria nem revogaria credenciais.
   */
  async function revogarPermissao({ ator, usuarioId, origem = {} }) {
    exigirAdministrador(ator);
    const alvo = await exigirUsuarioExistente(usuarioId);
    const credencial = await unidade.intervenientes.buscarCredencialDePermissaoVigente(alvo.id);
    if (!credencial) throw conflito('SEM_CREDENCIAL_VIGENTE', 'Este usuário não possui credencial de permissão vigente.');
    if (alvo.perfilCodigo === 'ADMIN' && await unidade.intervenientes.contarAdministradoresAptos(agora()) <= 1) {
      throw conflito('ULTIMO_ADMIN', 'Não é permitido revogar a credencial do último administrador ativo.');
    }
    if (await unidade.ledger.existeOperacaoAberta(alvo.did)) throw OPERACAO_EM_ANDAMENTO();

    const comando = montarComandoDeRevogacaoDeCredencial({ issuerDid: ator.did, credentialId: credencial.identificador }, relogio());
    const prova = await naWallet(ator, () => carteira.assinarComando(ator.handleDaWallet, comando));
    const operationId = await enfileirarOperacaoAdministrativa({
      ator, alvo, origem,
      etapa: {
        tipo: TIPOS_DE_OPERACAO.VC_REVOGACAO, evento: EVENTOS.USUARIO_REVOGAR_VC, operationId: comando.commandId,
        corpo: { command: comando, keyId: prova.keyId, signature: prova.signature }, expiraEm: new Date(comando.expiresAt),
      },
      comandoPrivado: { intervenienteId: alvo.id, credencialId: credencial.identificador, emissorId: ator.id },
      auditoria: 'VC_REVOGACAO_SOLICITADA',
    });
    acordarWorker();
    return { operationId };
  }

  // Dois resets simultâneos do mesmo usuário prepararam candidatas diferentes na wallet (a segunda substitui a primeira).
  const emReset = new Set();

  /** O ledger precisa estar na versão de chave que a API conhece; senão a recuperação assinada não teria efeito. */
  async function lerDocumentoAtivoDoAlvo(alvo) {
    const documento = await consultarDidNoLedger(alvo.did);
    const chaveAtiva = documento?.verificationMethod?.find((metodo) => metodo.status === 'ACTIVE');
    if (!documento || documento.status !== 'ATIVO' || chaveAtiva?.id !== alvo.keyId || chaveAtiva.publicKeyMultibase !== alvo.publicKeyMultibase) {
      throw conflito('IDENTIDADE_DIVERGENTE', 'A chave deste usuário no ledger não corresponde à registrada.');
    }
    return documento;
  }

  /**
   * Reset de senha pelo administrador (D1): a wallet gera uma chave NOVA sob a senha provisória definida pelo admin, o
   * admin assina a recuperação administrativa no ledger (a chave antiga deixa de valer) e, confirmada, senha_hash e chave
   * mudam JUNTOS na projeção, com deve_trocar_senha = 1. Limite conhecido (b2): até o usuário trocar a senha no próximo
   * login, o administrador conhece a senha que abre a chave dele. A senha nunca é registrada em log.
   */
  async function resetarSenha(pedido) {
    if (emReset.has(String(pedido.usuarioId))) throw OPERACAO_EM_ANDAMENTO();
    emReset.add(String(pedido.usuarioId));
    try {
      return await resetarSenhaExclusivo(pedido);
    } finally {
      emReset.delete(String(pedido.usuarioId));
    }
  }

  async function resetarSenhaExclusivo({ ator, usuarioId, senhaProvisoria, origem = {} }) {
    exigirAdministrador(ator);
    exigirSenhaNova(senhaProvisoria);
    const alvo = await exigirUsuarioExistente(usuarioId);
    if (alvo.id === ator.id) throw requisicaoInvalida('Use a troca de senha da sua própria conta.');
    if (alvo.situacao !== 'ATIVO' || alvo.identidadeEstado !== 'ATIVA' || !alvo.keyId) {
      throw conflito('USUARIO_INATIVO', 'Só é possível redefinir a senha de um usuário ativo.');
    }
    if (await unidade.ledger.existeOperacaoAberta(alvo.did)) throw OPERACAO_EM_ANDAMENTO();

    const documento = await lerDocumentoAtivoDoAlvo(alvo);
    const candidata = await naWallet(ator, () => carteira.prepararRecuperacao({ did: alvo.did, senha: senhaProvisoria }));
    const comando = montarComandoDeRecuperacao({
      actorDid: ator.did, subjectDid: alvo.did, expectedDocumentVersion: documento.documentVersion,
      newKeyId: candidata.keyId, newPublicKeyMultibase: candidata.publicKeyMultibase,
    }, relogio());
    const provas = await naWallet(ator, () => carteira.assinarRecuperacao(ator.handleDaWallet, comando));
    const novaSenhaHash = await gerarHashDeSenha(senhaProvisoria);

    const operationId = await enfileirarOperacaoAdministrativa({
      ator, alvo, origem,
      etapa: {
        tipo: TIPOS_DE_OPERACAO.DID_RECUPERACAO, evento: EVENTOS.SENHA_RESETAR, operationId: comando.commandId,
        corpo: {
          command: comando, adminKeyId: provas.adminKeyId, adminSignature: provas.adminSignature, candidateSignature: provas.candidateSignature,
        },
        expiraEm: new Date(comando.expiresAt),
      },
      comandoPrivado: {
        intervenienteId: alvo.id, did: alvo.did, novaSenhaHash, novaChaveId: candidata.keyId, novaChavePublica: candidata.publicKeyMultibase,
      },
      auditoria: 'SENHA_RESET_SOLICITADA',
    });
    acordarWorker();
    return { operationId };
  }

  return { pesquisarUsuarios, criarUsuario, revogarPermissao, resetarSenha };
}

module.exports = { criarCasosDeUsoDeUsuarios, paraUsuarioListado, LIMITE_NOME };
