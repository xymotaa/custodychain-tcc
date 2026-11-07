// Autoria: Lucas Barros Mota (2026)
// Sessões da API em MEMÓRIA (decisão aprovada): reiniciar a API desloga todos os usuários. Cada sessão
// guarda só o necessário: quem é e qual o handle da wallet; senha e chave nunca passam por aqui.
// Expira por ociosidade (30 min) e por tempo absoluto (8 h), como as sessões da wallet.
'use strict';

const crypto = require('node:crypto');

const TTL_OCIOSO_MS = 30 * 60 * 1000;
const TTL_ABSOLUTO_MS = 8 * 60 * 60 * 1000;
const TAMANHO_ID_BYTES = 32;

class SessoesEmMemoria {
  constructor({ agora = Date.now, ttlOciosoMs = TTL_OCIOSO_MS, ttlAbsolutoMs = TTL_ABSOLUTO_MS, aoExpirar = () => {} } = {}) {
    this.agora = agora;
    this.ttlOciosoMs = ttlOciosoMs;
    this.ttlAbsolutoMs = ttlAbsolutoMs;
    this.aoExpirar = aoExpirar;
    this.sessoes = new Map();
  }

  criar({ intervenienteId, handleDaWallet }) {
    const id = crypto.randomBytes(TAMANHO_ID_BYTES).toString('base64url');
    const agora = this.agora();
    this.sessoes.set(id, { id, intervenienteId, handleDaWallet, criadaEm: agora, ultimoUsoEm: agora });
    return this.sessoes.get(id);
  }

  /** Sessão viva (renova a ociosidade) ou null. */
  obter(id) {
    const sessao = typeof id === 'string' ? this.sessoes.get(id) : undefined;
    if (!sessao) return null;
    if (this.#expirou(sessao)) {
      this.#remover(sessao, true);
      return null;
    }
    sessao.ultimoUsoEm = this.agora();
    return sessao;
  }

  /** Remove e devolve a sessão (para o chamador encerrar o handle da wallet), ou null. */
  destruir(id) {
    const sessao = this.sessoes.get(id);
    if (!sessao) return null;
    this.#remover(sessao, false);
    return sessao;
  }

  /** Derruba todas as sessões do usuário (ex.: reset de senha) e devolve as removidas, para encerrar os handles da wallet. */
  destruirDoInterveniente(intervenienteId) {
    const removidas = [...this.sessoes.values()].filter((sessao) => sessao.intervenienteId === String(intervenienteId));
    for (const sessao of removidas) this.#remover(sessao, false);
    return removidas;
  }

  removerExpiradas() {
    for (const sessao of [...this.sessoes.values()]) {
      if (this.#expirou(sessao)) this.#remover(sessao, true);
    }
  }

  get quantidade() {
    return this.sessoes.size;
  }

  #expirou(sessao) {
    const agora = this.agora();
    return agora - sessao.ultimoUsoEm >= this.ttlOciosoMs || agora - sessao.criadaEm >= this.ttlAbsolutoMs;
  }

  #remover(sessao, expirou) {
    this.sessoes.delete(sessao.id);
    if (expirou) this.aoExpirar(sessao);
  }
}

module.exports = { SessoesEmMemoria, TTL_OCIOSO_MS, TTL_ABSOLUTO_MS };
