// Autoria: Lucas Barros Mota (2026)
// Cliente HTTP (fetch) para os serviços internos (wallet e gateway): loopback, token de serviço e
// tempo limite. Nunca registra corpos de requisição (podem conter senha).
'use strict';

const TEMPO_LIMITE_MS = 20_000;

/** Falha de um serviço interno. status 0 = sem resposta (rede, tempo limite). */
class ErroDeServico extends Error {
  constructor(servico, status, codigo, mensagem) {
    super(mensagem);
    this.servico = servico;
    this.status = status;
    this.codigo = codigo;
  }
}

function criarClienteDeServico({ nome, url, token, fetchImpl = fetch, tempoLimiteMs = TEMPO_LIMITE_MS }) {
  const base = url.replace(/\/+$/, '');

  return async function chamar(metodo, caminho, corpo) {
    let resposta;
    try {
      resposta = await fetchImpl(base + caminho, {
        method: metodo,
        headers: {
          authorization: `Bearer ${token}`,
          ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(tempoLimiteMs),
      });
    } catch {
      throw new ErroDeServico(nome, 0, 'INDISPONIVEL', `${nome}: sem resposta.`);
    }
    const texto = await resposta.text();
    let json = null;
    if (texto) {
      try { json = JSON.parse(texto); } catch { json = null; }
    }
    if (!resposta.ok) {
      throw new ErroDeServico(nome, resposta.status, json?.codigo ?? 'ERRO_DESCONHECIDO', json?.mensagem ?? `${nome}: falha ${resposta.status}.`);
    }
    return json;
  };
}

module.exports = { criarClienteDeServico, ErroDeServico };
