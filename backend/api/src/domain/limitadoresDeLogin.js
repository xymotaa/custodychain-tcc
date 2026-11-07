// Autoria: Lucas Barros Mota (2026)
// Endurecimento do login contra força bruta e contra inflar a trilha de auditoria. Os dois ficam em MEMÓRIA (reiniciar a
// API zera, como o bloqueio por login) e usam só constantes, sem dependência nova.
'use strict';

const TETO_DE_TENTATIVAS_POR_IP = 30;
const JANELA_DO_LIMITE_POR_IP_MS = 60 * 1000;
const JANELA_DA_AUDITORIA_AGREGADA_MS = 15 * 60 * 1000;
const MAXIMO_DE_IPS = 10_000;

/** Descarta as entradas mais antigas quando o mapa passa do teto (a memória nunca cresce sem limite). */
function limitarTamanho(registros, maximo) {
  while (registros.size > maximo) registros.delete(registros.keys().next().value);
}

/**
 * Rate limit por IP em POST /api/sessao: no máximo `teto` tentativas (certas ou erradas) por janela fixa. Atrás do proxy
 * de desenvolvimento todos chegam do mesmo endereço (127.0.0.1), por isso o teto é generoso: ele freia script de força
 * bruta, não o uso humano. O bloqueio por LOGIN (limitadorDeFalhas.js) continua valendo por baixo.
 */
class LimitadorPorIp {
  constructor({
    agora = Date.now, teto = TETO_DE_TENTATIVAS_POR_IP, janelaMs = JANELA_DO_LIMITE_POR_IP_MS, maximoDeIps = MAXIMO_DE_IPS,
  } = {}) {
    this.agora = agora;
    this.teto = teto;
    this.janelaMs = janelaMs;
    this.maximoDeIps = maximoDeIps;
    this.registros = new Map();
  }

  /** Conta a tentativa e devolve false quando o IP passou do teto da janela. */
  permitir(ip) {
    const chave = ip || 'desconhecido';
    const instante = this.agora();
    const registro = this.registros.get(chave);
    if (!registro || instante - registro.inicio >= this.janelaMs) {
      this.registros.delete(chave);
      this.registros.set(chave, { inicio: instante, tentativas: 1 });
      limitarTamanho(this.registros, this.maximoDeIps);
      return true;
    }
    registro.tentativas += 1;
    return registro.tentativas <= this.teto;
  }
}

/**
 * Agrega, por IP e janela, a auditoria de falhas de login de usuários INEXISTENTES: a primeira falha da janela vira uma
 * linha de log_auditoria (encadeada, RN14) e as demais só incrementam um contador, que é gravado como UMA linha-resumo
 * quando a janela termina. Assim um script que tenta milhares de logins não infla a tabela, e nada some em silêncio.
 */
class AgregadorDeFalhasDeLogin {
  constructor({ agora = Date.now, janelaMs = JANELA_DA_AUDITORIA_AGREGADA_MS, maximoDeIps = MAXIMO_DE_IPS } = {}) {
    this.agora = agora;
    this.janelaMs = janelaMs;
    this.maximoDeIps = maximoDeIps;
    this.registros = new Map();
  }

  /** `{ registrar, resumo }`: se esta falha deve virar linha e o resumo (ou null) da janela anterior do mesmo IP. */
  avaliar(ip) {
    const chave = ip || 'desconhecido';
    const instante = this.agora();
    const registro = this.registros.get(chave);
    if (!registro || instante - registro.inicio >= this.janelaMs) {
      this.registros.delete(chave);
      this.registros.set(chave, { inicio: instante, suprimidas: 0 });
      limitarTamanho(this.registros, this.maximoDeIps);
      return { registrar: true, resumo: registro?.suprimidas > 0 ? { ip: chave, quantidade: registro.suprimidas } : null };
    }
    registro.suprimidas += 1;
    return { registrar: false, resumo: null };
  }

  /** Resumos das janelas já encerradas (para gravar sem esperar uma nova falha do mesmo IP). */
  descarregarEncerrados() {
    const instante = this.agora();
    const resumos = [];
    for (const [chave, registro] of [...this.registros]) {
      if (instante - registro.inicio < this.janelaMs) continue;
      if (registro.suprimidas > 0) resumos.push({ ip: chave, quantidade: registro.suprimidas });
      this.registros.delete(chave);
    }
    return resumos;
  }
}

module.exports = {
  LimitadorPorIp, AgregadorDeFalhasDeLogin, TETO_DE_TENTATIVAS_POR_IP, JANELA_DO_LIMITE_POR_IP_MS, JANELA_DA_AUDITORIA_AGREGADA_MS,
};
