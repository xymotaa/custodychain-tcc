// Autoria: Lucas Barros Mota (2026)
// Projeções da outbox: o que muda no MySQL DEPOIS que o ledger confirmou cada tipo de evento. Rodam dentro
// da TX2 (junto da marcação PUBLICADO e da auditoria) e NÃO PODEM falhar por regra de negócio: tudo o que
// poderia conflitar (login, DID) foi reservado na TX1. Os dados privados vêm de comando_json (só no MySQL).
'use strict';

const { EVENTOS } = require('../domain/tiposDeOperacao');
const { ESTADOS_DO_VESTIGIO } = require('../domain/estadosDoVestigio');
const { nomeSeguroDeArquivo } = require('../domain/nomeDeArquivo');

const TIPO_DO_ANEXO_DE_RECIBO = 'RECIBO';

const lerComando = (operacao) => JSON.parse(operacao.comandoJson);

/**
 * Projeções do ciclo de custódia. O estado de domínio só muda aqui, depois que o ledger confirmou, e os campos
 * "para"/custodiante vêm do comando gravado na TX1 (calculado pela mesma tabela de transições do chaincode).
 */
function criarProjetoresDeCustodia(agora) {
  const auditar = (tx, acao, comando) => tx.auditoria.registrar({
    acao, entidade: 'vestigio', registroId: comando.vestigioId, intervenienteId: comando.autorId,
  });
  const mudarEstado = (tx, comando, custodianteId) => tx.vestigios.projetarEstado({
    id: comando.vestigioId, estado: comando.para, custodianteId, em: agora(),
  });

  return {
    // Em trânsito a custódia continua com quem remeteu.
    [EVENTOS.VESTIGIO_REMESSA_CRIAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await mudarEstado(tx, comando, comando.autorId);
      await auditar(tx, 'REMESSA_CRIADA', comando);
    },

    [EVENTOS.VESTIGIO_REMESSA_RECEBER]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarRemessaAceita({
        id: comando.movimentacaoId, aprovadoPorId: comando.autorId, lacreConfere: comando.lacreConfere, em: agora(), chegada: comando.chegada,
      });
      await mudarEstado(tx, comando, comando.autorId);
      await auditar(tx, comando.lacreConfere ? 'REMESSA_ACEITA' : 'LACRE_DIVERGENTE', comando);
    },

    // RN19: volta ao estado anterior e a custódia retorna a quem criou a remessa.
    [EVENTOS.VESTIGIO_REMESSA_RECUSAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarRemessaRecusada({
        id: comando.movimentacaoId, recusadaPorId: comando.autorId, motivo: comando.detalhamento ?? comando.motivo ?? null,
        motivos: comando.motivos ?? null, em: agora(),
      });
      await mudarEstado(tx, comando, comando.origemId);
      await auditar(tx, 'REMESSA_RECUSADA', comando);
    },

    [EVENTOS.VESTIGIO_PERICIA_INICIAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.inserirPericiaEmExecucao({
        vestigioId: comando.vestigioId, processoId: comando.processoId, peritoId: comando.autorId, em: agora(),
      });
      // R1: iniciar a perícia rompe o lacre; a justificativa fica só aqui (o ledger recebeu o hash).
      await tx.vestigios.romperLacre({
        vestigioId: comando.vestigioId, rompidoPorId: comando.autorId, em: agora(), justificativa: comando.justificativa,
      });
      await mudarEstado(tx, comando, comando.autorId);
      await auditar(tx, 'PERICIA_INICIADA', comando);
    },

    [EVENTOS.VESTIGIO_LAUDO_EMITIR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.confirmarLaudo({ id: comando.laudoId, assinadoPorId: comando.autorId, em: agora() });
      const pericia = await tx.custodia.buscarUltimaPericia(comando.vestigioId);
      if (pericia) await tx.custodia.concluirPericia({ id: pericia.id, em: agora() });
      await mudarEstado(tx, comando, comando.autorId);
      await auditar(tx, 'LAUDO_EMITIDO', comando);
    },

    // R1: o lacre novo, reservado na TX1, passa a ser o vigente; o estado e o custodiante não mudam.
    [EVENTOS.VESTIGIO_LACRE_RESSELAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.vestigios.ativarLacreSubstituto({ id: comando.lacreNovoId });
      await auditar(tx, 'LACRE_RESSELADO', comando);
    },

    // Destinação final em três atos. Determinar e revogar não mudam o estado; só a execução leva o vestígio FÍSICO a Descartado e a
    // custódia fica com quem o guardava (RN11). O recibo é anexado aqui, na confirmação (a execução recusada pelo ledger não deixa anexo).
    [EVENTOS.VESTIGIO_DESTINACAO_DETERMINAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarDeterminacaoConfirmada({ id: comando.descarteId, em: agora() });
      await auditar(tx, 'DESTINACAO_DETERMINADA', comando);
    },

    [EVENTOS.VESTIGIO_DESTINACAO_EXECUTAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      const aindaDeterminada = (await tx.custodia.buscarDestinacao(comando.descarteId))?.situacao === 'DETERMINADA';
      const reciboAnexoId = aindaDeterminada && comando.recibo
        ? await tx.vestigios.inserirAnexo({
          vestigioId: comando.vestigioId, tipo: TIPO_DO_ANEXO_DE_RECIBO, nomeArquivo: nomeSeguroDeArquivo(comando.recibo.nome),
          caminhoRelativo: comando.recibo.sha256, hashSha256: comando.recibo.sha256, tamanhoBytes: comando.recibo.tamanho, enviadoPorId: comando.autorId,
        })
        : null;
      await tx.custodia.projetarDestinacaoExecutada({
        id: comando.descarteId, executadoPorId: comando.autorId, execucaoOperationId: operacao.operationId, executorMatricula: comando.executorMatricula,
        dataHoraEncerramento: comando.dataHoraEncerramento, numeroDocumentoEncerramento: comando.numeroDocumentoEncerramento,
        localDestinacao: comando.localDestinacao, reciboAnexoId, encerramentoHash: comando.encerramentoHash,
      });
      await mudarEstado(tx, comando, comando.custodianteId);
      await auditar(tx, 'DESTINACAO_EXECUTADA', comando);
    },

    [EVENTOS.VESTIGIO_DESTINACAO_REVOGAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarDeterminacaoRevogada({ id: comando.descarteId, revogadoPorId: comando.autorId, motivo: comando.motivo });
      await auditar(tx, 'DESTINACAO_REVOGADA', comando);
    },

    // Fluxo antigo (só leitura de registros anteriores). A solicitação não muda o estado; a aprovação leva o vestígio FÍSICO a Descartado e a
    // custódia fica com quem o guardava (RN11: o registro digital e os anexos permanecem).
    [EVENTOS.VESTIGIO_DESTINACAO_SOLICITAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarDestinacaoSolicitada(comando.descarteId);
      await auditar(tx, 'DESTINACAO_SOLICITADA', comando);
    },

    [EVENTOS.VESTIGIO_DESTINACAO_APROVAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarDestinacaoAprovada({
        id: comando.descarteId, aprovadoPorId: comando.autorId, didMagistrado: comando.didAprovador, em: agora(),
      });
      await mudarEstado(tx, comando, comando.custodianteId);
      await auditar(tx, 'DESTINACAO_APROVADA', comando);
    },

    [EVENTOS.VESTIGIO_DESTINACAO_RECUSAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.projetarDestinacaoRecusada({ id: comando.descarteId, recusadaPorId: comando.autorId, motivo: comando.motivo });
      await auditar(tx, 'DESTINACAO_RECUSADA', comando);
    },

    [EVENTOS.VESTIGIO_GUARDA_REGISTRAR]: async (tx, operacao) => {
      const comando = lerComando(operacao);
      await tx.custodia.inserirArmazenamento({ vestigioId: comando.vestigioId, recebidoPorId: comando.autorId, em: agora() });
      await mudarEstado(tx, comando, comando.autorId);
      await auditar(tx, 'VESTIGIO_ARMAZENADO', comando);
    },
  };
}

function criarProjetores({ carteira, agora = () => new Date(), encerrarSessoesDoUsuario = async () => {} }) {
  return {
    [EVENTOS.USUARIO_REGISTRAR_DID]: async (tx, operacao) => {
      const { intervenienteId, keyId, publicKeyMultibase } = lerComando(operacao);
      await tx.intervenientes.projetarRegistroDeDid({ id: intervenienteId, keyId, publicKeyMultibase });
    },

    [EVENTOS.USUARIO_ATIVAR_DID]: async (tx, operacao) => {
      await tx.intervenientes.projetarAtivacaoDeDid({ id: lerComando(operacao).intervenienteId });
    },

    [EVENTOS.USUARIO_EMITIR_VC]: async (tx, operacao) => {
      const { intervenienteId, emissorId, credencialId, emitidaEm, validaAte } = lerComando(operacao);
      await tx.intervenientes.inserirCredencialDePermissao({
        identificador: credencialId, titularId: intervenienteId, emissorId,
        emitidaEm: new Date(emitidaEm), validaAte: new Date(validaAte),
      });
      await tx.intervenientes.projetarUsuarioAtivo({ id: intervenienteId });
      await tx.auditoria.registrar({
        acao: 'USUARIO_ATIVADO', intervenienteId: emissorId, registroId: intervenienteId,
      });
    },

    // A wallet é confirmada ANTES do MySQL: se o commit do MySQL falhar, o reenvio (idempotente no ledger e
    // na wallet) refaz as duas coisas. O contrário deixaria o MySQL apontando para uma chave que a wallet ainda não ativou.
    [EVENTOS.SENHA_ROTACIONAR_CHAVE]: async (tx, operacao) => {
      const { intervenienteId, did, novaSenhaHash, novaChaveId, novaChavePublica } = lerComando(operacao);
      await carteira.confirmarRotacao({ did, keyId: novaChaveId, publicKeyMultibase: novaChavePublica });
      await tx.intervenientes.aplicarRotacaoDeChave({
        id: intervenienteId, senhaHash: novaSenhaHash, keyId: novaChaveId, publicKeyMultibase: novaChavePublica,
      });
      await tx.auditoria.registrar({ acao: 'SENHA_TROCADA', intervenienteId, registroId: intervenienteId });
    },

    // Reset administrativo: o mesmo caminho da rotação (wallet primeiro, MySQL depois, idempotentes), mas com
    // deve_trocar_senha = 1. As sessões vivas do usuário caem: quem entra de novo usa a senha provisória.
    [EVENTOS.SENHA_RESETAR]: async (tx, operacao) => {
      const { intervenienteId, did, novaSenhaHash, novaChaveId, novaChavePublica } = lerComando(operacao);
      await carteira.confirmarRotacao({ did, keyId: novaChaveId, publicKeyMultibase: novaChavePublica });
      await tx.intervenientes.aplicarResetDeSenha({
        id: intervenienteId, senhaHash: novaSenhaHash, keyId: novaChaveId, publicKeyMultibase: novaChavePublica,
      });
      await tx.auditoria.registrar({ acao: 'SENHA_RESETADA', intervenienteId: operacao.solicitanteId, registroId: intervenienteId });
      await encerrarSessoesDoUsuario(intervenienteId);
    },

    // RN17: depois da confirmação do ledger a VC deixa de ser vigente também para a API.
    [EVENTOS.USUARIO_REVOGAR_VC]: async (tx, operacao) => {
      const { intervenienteId, credencialId, emissorId } = lerComando(operacao);
      await tx.intervenientes.revogarCredencial({ identificador: credencialId });
      await tx.auditoria.registrar({ acao: 'VC_REVOGADA', intervenienteId: emissorId, registroId: intervenienteId });
    },

    ...criarProjetoresDeCustodia(agora),

    // Só depois da confirmação do ledger o vestígio deixa de ser "intenção": estado, custodiante e ancoragem.
    [EVENTOS.VESTIGIO_COLETA_REGISTRAR]: async (tx, operacao) => {
      const { vestigioId, autorId } = lerComando(operacao);
      await tx.vestigios.projetarCadastroConfirmado({
        id: vestigioId, estado: ESTADOS_DO_VESTIGIO.COLETADO, custodianteId: autorId, em: agora(),
      });
      await tx.auditoria.registrar({ acao: 'VESTIGIO_ANCORADO', entidade: 'vestigio', registroId: vestigioId, intervenienteId: autorId });
    },
  };
}

/**
 * O que muda no MySQL quando o ledger recusa DEFINITIVAMENTE a operação (ou a assinatura expira). O estado de
 * domínio NÃO muda: só a situação da ancoragem, para a tela mostrar a falha. Roda na mesma transação da FALHA.
 */
function criarProjetoresDeFalha() {
  return {
    [EVENTOS.VESTIGIO_COLETA_REGISTRAR]: async (tx, operacao) => {
      await tx.vestigios.marcarAncoragemFalha(lerComando(operacao).vestigioId);
    },

    // As demais operações de custódia não deixam rastro de domínio a desfazer, exceto a remessa PENDENTE da TX1
    // (o laudo recusado fica sem `assinado_em`, ou seja, nunca foi confirmado).
    [EVENTOS.VESTIGIO_REMESSA_CRIAR]: async (tx, operacao) => {
      await tx.custodia.marcarRemessaFalha(lerComando(operacao).movimentacaoId);
    },

    // A determinação ou a solicitação de destinação recusada em definitivo não vale; a autoridade pode determinar de novo. A execução
    // e a revogação recusadas não deixam rastro de domínio a desfazer: a determinação segue DETERMINADA.
    [EVENTOS.VESTIGIO_DESTINACAO_DETERMINAR]: async (tx, operacao) => {
      await tx.custodia.marcarDestinacaoFalha(lerComando(operacao).descarteId);
    },
    [EVENTOS.VESTIGIO_DESTINACAO_SOLICITAR]: async (tx, operacao) => {
      await tx.custodia.marcarDestinacaoFalha(lerComando(operacao).descarteId);
    },
  };
}

module.exports = { criarProjetores, criarProjetoresDeFalha };
