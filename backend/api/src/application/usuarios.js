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
const { requisicaoInvalida, acessoNegado, conflito } = require('../domain/erros');
const { JANELA_DE_VALIDADE_MS } = require('../domain/envelopeAssinado');
const { exigirLoginNovo, exigirSenhaNova } = require('../domain/senha');
const { perfilParaBanco, perfilParaFrontend } = require('../domain/perfis');
const {
  montarComandoDeRegistro, montarComandoDeAtivacao, montarCredencialDePermissao,
} = require('../domain/comandosDid');
const { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado } = require('../domain/tiposDeOperacao');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { ErroDeServico } = require('../infra/clienteDeServico');
const { comWallet, comoServicoIndisponivel } = require('./errosDeServico');

const LIMITE_NOME = 120;
const ERRNO_DUPLICADO = 'ER_DUP_ENTRY';

const LOGIN_EM_USO = () => conflito('LOGIN_EM_USO', 'Este login já está em uso.');
const OPERACAO_EM_ANDAMENTO = () => conflito('OPERACAO_EM_ANDAMENTO', 'Há uma operação em andamento para este usuário. Aguarde a conclusão.');

const paraUsuarioListado = (usuario) => ({
  id: usuario.id,
  login: usuario.login,
  nome: usuario.nome,
  perfil: perfilParaFrontend(usuario.perfilCodigo),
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

  async function listarUsuarios({ ator }) {
    exigirAdministrador(ator);
    return (await unidade.intervenientes.listar()).map(paraUsuarioListado);
  }

  function validarEntrada({ login, nome, perfil, senha }) {
    exigirLoginNovo(login);
    exigirSenhaNova(senha);
    if (typeof nome !== 'string' || nome.trim().length === 0 || nome.length > LIMITE_NOME) {
      throw requisicaoInvalida(`O nome deve ter de 1 a ${LIMITE_NOME} caracteres.`);
    }
    const perfilCodigo = perfilParaBanco(perfil);
    if (!perfilCodigo) throw requisicaoInvalida('Perfil inválido.');
    return { perfilCodigo, nome: nome.trim() };
  }

  /** Usuário novo (DID aleatório: nunca derivado do login, RN15/RNF17) ou GERADO a retomar. */
  async function definirAlvo({ login, perfilCodigo, senha }) {
    const existente = await unidade.intervenientes.buscarPorLogin(login);
    if (!existente) {
      const metodoDid = await unidade.intervenientes.buscarMetodoDid(perfilCodigo);
      return { existente: null, metodoDid, did: `${metodoDid}:${gerarSufixoDeDid()}` };
    }
    if (existente.situacao !== 'GERADO' || existente.perfilCodigo !== perfilCodigo) throw LOGIN_EM_USO();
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

  async function assinarEtapas({ ator, alvo, identidade, plano, documento, perfilCodigo, senha }) {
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
      { emissorDid: ator.did, titularDid: alvo.did, perfilCodigo }, relogio(),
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
  async function gravarNaOutbox({ ator, origem, alvo, identidade, plano, etapas, nome, login, senhaHash, perfilCodigo }) {
    return unidade.executar(async (tx) => {
      let id;
      if (alvo.existente) {
        id = alvo.existente.id;
        await tx.intervenientes.travarPorId(id);
      } else {
        try {
          id = await tx.intervenientes.criarGerado({ perfilCodigo, login, nome, did: alvo.did, senhaHash });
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

  async function criarUsuario({ ator, login, nome, perfil, senha, origem = {} }) {
    exigirAdministrador(ator);
    const entrada = validarEntrada({ login, nome, perfil, senha });
    const alvo = await definirAlvo({ login, perfilCodigo: entrada.perfilCodigo, senha });
    const identidade = await obterOuCriarIdentidadeNaWallet(ator, { did: alvo.did, senha, retomada: Boolean(alvo.existente) });
    const documento = alvo.existente ? await consultarDidNoLedger(alvo.did) : null;
    const plano = planejar(documento, identidade);
    const etapas = await assinarEtapas({ ator, alvo, identidade, plano, documento, perfilCodigo: entrada.perfilCodigo, senha });
    const senhaHash = alvo.existente ? null : await gerarHashDeSenha(senha);

    const { id, operacoes } = await gravarNaOutbox({
      ator, origem, alvo, identidade, plano, etapas, login, nome: entrada.nome, senhaHash, perfilCodigo: entrada.perfilCodigo,
    });
    acordarWorker();
    return {
      usuario: { id, login, nome: entrada.nome, perfil, situacao: 'GERADO', simulado: false },
      operacoes,
    };
  }

  return { listarUsuarios, criarUsuario };
}

module.exports = { criarCasosDeUsoDeUsuarios, paraUsuarioListado };
