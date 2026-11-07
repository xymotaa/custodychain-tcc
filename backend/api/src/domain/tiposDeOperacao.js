// Autoria: Lucas Barros Mota (2026)
'use strict';

/** Valores de registro_ledger.tipo_envelope: cada um corresponde a uma rota do gateway. */
const TIPOS_DE_OPERACAO = Object.freeze({
  DID_REGISTRO: 'DID_REGISTRO',
  DID_ATIVACAO: 'DID_ATIVACAO',
  DID_ROTACAO: 'DID_ROTACAO',
  VC_PERMISSAO: 'VC_PERMISSAO',
  OPERACAO_ASSINADA: 'OPERACAO_ASSINADA',
});

/** Valores de registro_ledger.evento (sem o sufixo `#n` da tentativa). */
const EVENTOS = Object.freeze({
  USUARIO_REGISTRAR_DID: 'USUARIO_REGISTRAR_DID',
  USUARIO_ATIVAR_DID: 'USUARIO_ATIVAR_DID',
  USUARIO_EMITIR_VC: 'USUARIO_EMITIR_VC',
  SENHA_ROTACIONAR_CHAVE: 'SENHA_ROTACIONAR_CHAVE',
  VESTIGIO_COLETA_REGISTRAR: 'VESTIGIO_COLETA_REGISTRAR',
  VESTIGIO_REMESSA_CRIAR: 'VESTIGIO_REMESSA_CRIAR',
  VESTIGIO_REMESSA_RECEBER: 'VESTIGIO_REMESSA_RECEBER',
  VESTIGIO_REMESSA_RECUSAR: 'VESTIGIO_REMESSA_RECUSAR',
  VESTIGIO_PERICIA_INICIAR: 'VESTIGIO_PERICIA_INICIAR',
  VESTIGIO_LAUDO_EMITIR: 'VESTIGIO_LAUDO_EMITIR',
  VESTIGIO_GUARDA_REGISTRAR: 'VESTIGIO_GUARDA_REGISTRAR',
});

/** A mesma origem pode repetir um evento (ex.: nova tentativa depois de FALHA); o sufixo mantém a chave única. */
const eventoNumerado = (nome, ordinal) => `${nome}#${ordinal}`;
const nomeDoEvento = (evento) => evento.split('#')[0];

module.exports = { TIPOS_DE_OPERACAO, EVENTOS, eventoNumerado, nomeDoEvento };
