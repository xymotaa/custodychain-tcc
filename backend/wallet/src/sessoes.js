// Autoria: Lucas Barros Mota (2026)
// Sessões da wallet: a chave destravada (KeyObject) vive só em memória, indexada por um handle
// aleatório de 32 bytes. Expira por ociosidade (30 min) e por tempo absoluto (8 h).
// Reiniciar a wallet encerra todas as sessões.
'use strict';

const crypto = require('node:crypto');
const { sessaoInvalida, ErroWallet } = require('./erros');

const TTL_OCIOSO_MS = 30 * 60 * 1000;
const TTL_ABSOLUTO_MS = 8 * 60 * 60 * 1000;
const MAXIMO_SESSOES = 500;
const TAMANHO_HANDLE_BYTES = 32;
const PADRAO_HANDLE = /^[A-Za-z0-9_-]{43}$/;

class RepositorioSessoes {
  constructor({
    agora = Date.now, ttlOciosoMs = TTL_OCIOSO_MS, ttlAbsolutoMs = TTL_ABSOLUTO_MS, maximo = MAXIMO_SESSOES,
  } = {}) {
    this.agora = agora;
    this.ttlOciosoMs = ttlOciosoMs;
    this.ttlAbsolutoMs = ttlAbsolutoMs;
    this.maximo = maximo;
    this.sessoes = new Map();
  }

  abrir({ did, keyId, publicKeyMultibase, chavePrivada }) {
    this.removerExpiradas();
    if (this.sessoes.size >= this.maximo) {
      throw new ErroWallet(503, 'WALLET_SESSOES_ESGOTADAS', 'Limite de sessões atingido.');
    }
    const handle = crypto.randomBytes(TAMANHO_HANDLE_BYTES).toString('base64url');
    const agora = this.agora();
    this.sessoes.set(handle, { did, keyId, publicKeyMultibase, chavePrivada, criadaEm: agora, ultimoUsoEm: agora });
    return handle;
  }

  /** Devolve a sessão viva (renovando a ociosidade) ou lança 401. */
  obter(handle) {
    const sessao = typeof handle === 'string' && PADRAO_HANDLE.test(handle) ? this.sessoes.get(handle) : undefined;
    if (!sessao || this.expirou(sessao)) {
      if (sessao) this.sessoes.delete(handle);
      throw sessaoInvalida();
    }
    sessao.ultimoUsoEm = this.agora();
    return sessao;
  }

  /** Depois de uma rotação confirmada, as sessões vivas do DID passam a assinar com a chave nova. */
  trocarChave(did, { keyId, publicKeyMultibase, chavePrivada }) {
    for (const sessao of this.sessoes.values()) {
      if (sessao.did === did) Object.assign(sessao, { keyId, publicKeyMultibase, chavePrivada });
    }
  }

  encerrar(handle) {
    return this.sessoes.delete(handle);
  }

  expirou(sessao) {
    const agora = this.agora();
    return agora - sessao.ultimoUsoEm >= this.ttlOciosoMs || agora - sessao.criadaEm >= this.ttlAbsolutoMs;
  }

  removerExpiradas() {
    for (const [handle, sessao] of this.sessoes) {
      if (this.expirou(sessao)) this.sessoes.delete(handle);
    }
  }

  get quantidade() {
    return this.sessoes.size;
  }
}

module.exports = { RepositorioSessoes, PADRAO_HANDLE };
