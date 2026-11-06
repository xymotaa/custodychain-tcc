// Autoria: Lucas Barros Mota (2026)
'use strict';

const MAXIMO_DE_FALHAS = 5;
const DURACAO_DO_BLOQUEIO_MS = 15 * 60 * 1000;
const MAXIMO_DE_CHAVES = 10_000;

/**
 * Bloqueio temporário por login após falhas consecutivas. Fica em memória (reiniciar a API zera):
 * a chave é o login normalizado e vale também para logins inexistentes, então o bloqueio não revela
 * se o usuário existe.
 */
class LimitadorDeFalhas {
  constructor({
    agora = Date.now, maximoDeFalhas = MAXIMO_DE_FALHAS, duracaoMs = DURACAO_DO_BLOQUEIO_MS, maximoDeChaves = MAXIMO_DE_CHAVES,
  } = {}) {
    this.agora = agora;
    this.maximoDeFalhas = maximoDeFalhas;
    this.duracaoMs = duracaoMs;
    this.maximoDeChaves = maximoDeChaves;
    this.registros = new Map();
  }

  estaBloqueado(chave) {
    const registro = this.registros.get(chave);
    if (!registro?.bloqueadoAte) return false;
    if (this.agora() < registro.bloqueadoAte) return true;
    this.registros.delete(chave);
    return false;
  }

  /** Registra uma falha; devolve true quando ESTA falha iniciou o bloqueio. */
  registrarFalha(chave) {
    const registro = this.registros.get(chave) ?? { falhas: 0, bloqueadoAte: null };
    registro.falhas += 1;
    const iniciouBloqueio = registro.falhas >= this.maximoDeFalhas;
    if (iniciouBloqueio) registro.bloqueadoAte = this.agora() + this.duracaoMs;
    this.registros.delete(chave);
    this.registros.set(chave, registro);
    this.#limitarTamanho();
    return iniciouBloqueio;
  }

  limpar(chave) {
    this.registros.delete(chave);
  }

  #limitarTamanho() {
    while (this.registros.size > this.maximoDeChaves) {
      this.registros.delete(this.registros.keys().next().value);
    }
  }
}

module.exports = { LimitadorDeFalhas, MAXIMO_DE_FALHAS, DURACAO_DO_BLOQUEIO_MS };
