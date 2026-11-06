// Autoria: Lucas Barros Mota (2026)
// Troca de senha COM ROTAÇÃO DE CHAVE (D1: obrigatória no primeiro acesso e após reset). Só recifrar a chave
// antiga seria insuficiente: uma cópia anterior do wallet.db continuaria abrível com a senha provisória.
//
//   1. confere a senha atual (MySQL) e valida a nova (mín. 12, diferente da atual);
//   2. a wallet gera a chave CANDIDATA cifrada pela nova senha (a chave e a senha antigas seguem valendo);
//   3. a wallet assina a dupla prova (chave antiga + chave nova) do comando de rotação;
//   4. TX1: grava a operação PENDENTE (com o hash da nova senha em comando_json) e devolve 202;
//   5. a outbox publica `rotate-key`; só então (TX2) a wallet promove a candidata e o MySQL troca
//      senha_hash, key_id, public_key_multibase e deve_trocar_senha, de uma vez.
// Falha em qualquer ponto antes da confirmação do ledger deixa o estado anterior intacto e o usuário com acesso.
'use strict';

const { requisicaoInvalida, conflito, ErroAplicacao } = require('../domain/erros');
const { exigirSenhaNova } = require('../domain/senha');
const { montarComandoDeRotacao } = require('../domain/comandosDid');
const { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado } = require('../domain/tiposDeOperacao');
const { hashCanonico } = require('../../../shared/c14n.cjs');
const { comWallet, comoServicoIndisponivel } = require('./errosDeServico');

const LIMITE_SENHA_ATUAL = 200;

function criarCasosDeUsoDeTrocaDeSenha({
  unidade, carteira, gateway, conferirSenha, gerarHashDeSenha, limitador, acordarWorker = () => {},
  aoPerderSessao = () => {}, agora = () => new Date(), gerarUuid, gerarNonce,
}) {
  const relogio = () => ({ agora, gerarUuid, gerarNonce });
  // Duas trocas simultâneas do mesmo usuário (duplo clique) prepararam candidatas diferentes na wallet.
  const emTroca = new Set();
  const operacaoEmAndamento = () => conflito('OPERACAO_EM_ANDAMENTO', 'Já há uma troca de senha em andamento. Aguarde a conclusão.');

  async function exigirSenhaAtualCorreta(ator, senhaAtual) {
    const chave = ator.login.toLowerCase();
    if (limitador.estaBloqueado(chave)) {
      throw new ErroAplicacao(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde alguns minutos.');
    }
    if (!(await conferirSenha(senhaAtual, ator.senhaHash))) {
      limitador.registrarFalha(chave);
      throw new ErroAplicacao(403, 'SENHA_ATUAL_INCORRETA', 'A senha atual está incorreta.');
    }
  }

  /** O ledger precisa estar na versão de chave que a API conhece; senão a rotação assinada não teria efeito. */
  async function lerDocumentoDoDid(ator) {
    let documento;
    try {
      documento = await gateway.resolverDid(ator.did);
    } catch (erro) {
      throw comoServicoIndisponivel(erro);
    }
    const chaveAtiva = documento.verificationMethod?.find((metodo) => metodo.status === 'ACTIVE');
    if (documento.status !== 'ATIVO' || chaveAtiva?.id !== ator.keyId || chaveAtiva.publicKeyMultibase !== ator.publicKeyMultibase) {
      throw conflito('IDENTIDADE_DIVERGENTE', 'A chave deste usuário no ledger não corresponde à registrada. Procure o administrador.');
    }
    return documento;
  }

  async function trocarSenha(pedido) {
    if (emTroca.has(pedido.ator.id)) throw operacaoEmAndamento();
    emTroca.add(pedido.ator.id);
    try {
      return await trocarSenhaExclusiva(pedido);
    } finally {
      emTroca.delete(pedido.ator.id);
    }
  }

  async function trocarSenhaExclusiva({ ator, senhaAtual, novaSenha, origem = {} }) {
    if (typeof senhaAtual !== 'string' || senhaAtual.length === 0 || senhaAtual.length > LIMITE_SENHA_ATUAL) {
      throw requisicaoInvalida('Informe a senha atual.');
    }
    exigirSenhaNova(novaSenha);
    if (novaSenha === senhaAtual) throw new ErroAplicacao(400, 'SENHA_IGUAL', 'A nova senha deve ser diferente da atual.');
    await exigirSenhaAtualCorreta(ator, senhaAtual);
    if (await unidade.ledger.existeOperacaoAberta(ator.did)) throw operacaoEmAndamento();

    const naWallet = (chamada) => comWallet(chamada, { aoPerderSessao: () => aoPerderSessao(ator) });
    const candidata = await naWallet(() => carteira.prepararRotacao(ator.handleDaWallet, { senha: novaSenha }));
    const documento = await lerDocumentoDoDid(ator);
    const comando = montarComandoDeRotacao({
      did: ator.did, currentKeyId: ator.keyId, newKeyId: candidata.keyId,
      newPublicKeyMultibase: candidata.publicKeyMultibase, expectedDocumentVersion: documento.documentVersion,
    }, relogio());
    const provas = await naWallet(() => carteira.assinarRotacao(ator.handleDaWallet, comando));
    const corpo = { command: comando, currentKeyProof: provas.currentKeyProof, newKeyProof: provas.newKeyProof };
    const novaSenhaHash = await gerarHashDeSenha(novaSenha);

    const operationId = await unidade.executar(async (tx) => {
      await tx.intervenientes.travarPorId(ator.id);
      if (await tx.ledger.existeOperacaoAberta(ator.did)) throw operacaoEmAndamento();
      const ordinal = 1 + await tx.ledger.contarEventos({
        entidadeOrigem: 'interveniente', registroOrigemId: ator.id, prefixoDoEvento: EVENTOS.SENHA_ROTACIONAR_CHAVE,
      });
      await tx.ledger.inserirPendente({
        operationId: comando.commandId, tipoEnvelope: TIPOS_DE_OPERACAO.DID_ROTACAO, envelopeJson: JSON.stringify(corpo),
        hashCanonico: hashCanonico(corpo),
        comandoJson: JSON.stringify({
          intervenienteId: ator.id, did: ator.did, novaSenhaHash, novaChaveId: candidata.keyId, novaChavePublica: candidata.publicKeyMultibase,
        }),
        agregadoId: ator.did, solicitanteId: ator.id, entidadeOrigem: 'interveniente', registroOrigemId: ator.id,
        evento: eventoNumerado(EVENTOS.SENHA_ROTACIONAR_CHAVE, ordinal), expiraEm: new Date(comando.expiresAt),
      });
      await tx.auditoria.registrar({ ...origem, intervenienteId: ator.id, acao: 'SENHA_TROCA_SOLICITADA', registroId: ator.id });
      return comando.commandId;
    });
    acordarWorker();
    return { operationId };
  }

  return { trocarSenha };
}

module.exports = { criarCasosDeUsoDeTrocaDeSenha };
