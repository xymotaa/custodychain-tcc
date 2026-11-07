// Autoria: Lucas Barros Mota (2026)
// Wallet (processo separado, loopback). Só a API a acessa; o navegador nunca.
'use strict';

const { criarClienteDeServico } = require('./clienteDeServico');

function criarClienteDaWallet(opcoes) {
  const chamar = criarClienteDeServico({ nome: 'wallet', ...opcoes });
  const sessao = (handle) => `/v1/sessions/${encodeURIComponent(handle)}`;

  return {
    criarIdentidade: ({ did, senha, tipoChave }) => chamar('POST', '/v1/identities', { did, password: senha, tipoChave }),
    consultarIdentidade: (did) => chamar('GET', `/v1/identities/${encodeURIComponent(did)}`),
    /** Prova de posse do registro do DID: assinada pela chave da identidade, autenticada pela senha. */
    assinarRegistroDeDid: ({ did, senha, comando }) =>
      chamar('POST', `/v1/identities/${encodeURIComponent(did)}/registration-proof`, { password: senha, command: comando }),
    /** Gera a chave candidata sob a NOVA senha. Devolve só dados públicos: { keyId, publicKeyMultibase }. */
    prepararRotacao: (handle, { senha }) => chamar('POST', `${sessao(handle)}/rotation-candidate`, { password: senha }),
    assinarRotacao: (handle, command) => chamar('POST', `${sessao(handle)}/sign-rotation`, { command }),
    /** Reset administrativo: chave candidata do TITULAR sob a senha provisória (sem a senha atual). Só dados públicos. */
    prepararRecuperacao: ({ did, senha }) =>
      chamar('POST', `/v1/identities/${encodeURIComponent(did)}/recovery-candidate`, { password: senha }),
    /** A sessão do ADMIN assina o comando; a candidata assina o pedido. Devolve { adminKeyId, adminSignature, candidateSignature }. */
    assinarRecuperacao: (handle, command) => chamar('POST', `${sessao(handle)}/sign-recovery`, { command }),
    /** Chamada só depois de o ledger confirmar a rotação: a candidata vira a chave ativa. Idempotente. */
    confirmarRotacao: ({ did, keyId, publicKeyMultibase }) =>
      chamar('POST', `/v1/identities/${encodeURIComponent(did)}/rotation-commit`, { keyId, publicKeyMultibase }),
    /** Destrava a chave com a senha de login. Devolve { handle, keyId, publicKeyMultibase }. */
    abrirSessao: ({ did, senha }) => chamar('POST', '/v1/sessions', { did, password: senha }),
    encerrarSessao: (handle) => chamar('DELETE', sessao(handle)),
    assinarOperacao: (handle, envelope) => chamar('POST', `${sessao(handle)}/sign-operation`, { envelope }),
    assinarCredencial: (handle, credential) => chamar('POST', `${sessao(handle)}/sign-credential`, { credential }),
    assinarComando: (handle, command) => chamar('POST', `${sessao(handle)}/sign-command`, { command }),
  };
}

module.exports = { criarClienteDaWallet };
