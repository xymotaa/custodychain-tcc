// Autoria: Lucas Barros Mota (2026)
// Gateway Fabric (processo separado, loopback). Só a API o acessa; o navegador nunca.
'use strict';

const { criarClienteDeServico } = require('./clienteDeServico');

function criarClienteDoGateway(opcoes) {
  const chamar = criarClienteDeServico({ nome: 'gateway', ...opcoes });
  const porId = encodeURIComponent;

  return {
    bootstrapAdmin: ({ did, verificationMethodId, publicKeyMultibase }) =>
      chamar('POST', '/v2/bootstrap/admin', { did, verificationMethodId, publicKeyMultibase }),
    resolverDid: (did) => chamar('GET', `/v2/dids/${porId(did)}`),
    emitirCredencialPermissao: (credential) => chamar('POST', '/v2/credenciais/permissao', { credential }),
    verificarCredencial: (credencialId) => chamar('GET', `/v2/credenciais/${porId(credencialId)}/verificar`),
  };
}

module.exports = { criarClienteDoGateway };
