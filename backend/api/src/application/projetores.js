// Autoria: Lucas Barros Mota (2026)
// Projeções da outbox: o que muda no MySQL DEPOIS que o ledger confirmou cada tipo de evento. Rodam dentro
// da TX2 (junto da marcação PUBLICADO e da auditoria) e NÃO PODEM falhar por regra de negócio: tudo o que
// poderia conflitar (login, DID) foi reservado na TX1. Os dados privados vêm de comando_json (só no MySQL).
'use strict';

const { EVENTOS } = require('../domain/tiposDeOperacao');

const lerComando = (operacao) => JSON.parse(operacao.comandoJson);

function criarProjetores({ carteira }) {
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
  };
}

module.exports = { criarProjetores };
