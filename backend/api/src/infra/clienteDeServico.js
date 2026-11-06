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

  /** `corpoTexto` vai como está: a outbox reenvia os bytes exatos que foram assinados e gravados. */
  async function enviar(metodo, caminho, corpoTexto) {
    let resposta;
    try {
      resposta = await fetchImpl(base + caminho, {
        method: metodo,
        headers: {
          authorization: `Bearer ${token}`,
          ...(corpoTexto === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: corpoTexto,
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
  }

  const chamar = (metodo, caminho, corpo) => enviar(metodo, caminho, corpo === undefined ? undefined : JSON.stringify(corpo));
  chamar.comTextoJson = enviar;
  return chamar;
}

module.exports = { criarClienteDeServico, ErroDeServico };
