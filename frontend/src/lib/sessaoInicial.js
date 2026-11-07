// Autoria: Lucas Barros Mota (2026)
// Ao carregar a página (modo api), a sessão guardada no navegador pode estar morta no servidor (API reiniciada, sessão
// expirada, usuário desativado). Esta revalidação consulta o servidor uma vez: `sessaoAtual` limpa a sessão local se o
// servidor responder 401. Falha de rede NÃO derruba a sessão local (o servidor pode estar só indisponível).
// No modo mock `consultarSessao` não existe e nada acontece.

/** @returns {Promise<'ignorada'|'valida'|'invalida'|'indeterminada'>} */
export async function revalidarSessaoLocal({ consultarSessao, possuiSessaoLocal }) {
  if (typeof consultarSessao !== 'function' || !possuiSessaoLocal()) return 'ignorada';
  try {
    return (await consultarSessao()) ? 'valida' : 'invalida';
  } catch {
    return 'indeterminada';
  }
}
