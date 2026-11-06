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
    /** Destrava a chave com a senha de login. Devolve { handle, keyId, publicKeyMultibase }. */
    abrirSessao: ({ did, senha }) => chamar('POST', '/v1/sessions', { did, password: senha }),
    encerrarSessao: (handle) => chamar('DELETE', sessao(handle)),
    assinarOperacao: (handle, envelope) => chamar('POST', `${sessao(handle)}/sign-operation`, { envelope }),
    assinarCredencial: (handle, credential) => chamar('POST', `${sessao(handle)}/sign-credential`, { credential }),
    assinarComando: (handle, command) => chamar('POST', `${sessao(handle)}/sign-command`, { command }),
  };
}

module.exports = { criarClienteDaWallet };
