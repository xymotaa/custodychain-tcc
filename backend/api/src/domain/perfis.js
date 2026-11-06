// Autoria: Lucas Barros Mota (2026)
'use strict';

/** Código do perfil no banco (tabela perfil) -> código que o frontend usa (frontend/src/lib/policy.js). */
const PERFIL_PARA_FRONTEND = Object.freeze({
  ADMIN: 'administrador',
  CUSTODIA: 'central',
  COLETOR: 'coletor',
  PERITO: 'perito',
  EXTERNO: 'externo',
});

function perfilParaFrontend(codigoBanco) {
  const codigo = PERFIL_PARA_FRONTEND[codigoBanco];
  if (!codigo) throw new Error(`Perfil sem correspondência no frontend: ${codigoBanco}`);
  return codigo;
}

/** Código do frontend -> código do banco, ou null se não existir. */
function perfilParaBanco(codigoFrontend) {
  const entrada = Object.entries(PERFIL_PARA_FRONTEND).find(([, codigo]) => codigo === codigoFrontend);
  return entrada ? entrada[0] : null;
}

module.exports = { PERFIL_PARA_FRONTEND, perfilParaFrontend, perfilParaBanco };
