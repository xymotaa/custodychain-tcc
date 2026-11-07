// Autoria: Lucas Barros Mota (2026)
// `fetch` mínimo sobre node:https para falar com o gateway por TLS validando o certificado contra a CA LOCAL do
// projeto (RNF03). O fetch global do Node não aceita uma CA própria sem depender de pacotes externos, e o
// projeto nunca desliga a validação do certificado (um teste confere isso no código-fonte).
// Devolve só o que clienteDeServico.js usa: { ok, status, text() }.
'use strict';

const fs = require('node:fs');
const https = require('node:https');

function criarFetchHttps({ ca }) {
  if (!ca || ca.length === 0) throw new Error('A CA do gateway é obrigatória para a conexão HTTPS.');
  return function fetchHttps(url, { method = 'GET', headers = {}, body, signal } = {}) {
    return new Promise((resolver, rejeitar) => {
      const alvo = new URL(url);
      if (alvo.protocol !== 'https:') {
        rejeitar(new Error('O gateway só é acessado por HTTPS.'));
        return;
      }
      const requisicao = https.request({
        protocol: alvo.protocol, hostname: alvo.hostname, port: alvo.port, path: `${alvo.pathname}${alvo.search}`,
        method, headers, ca, minVersion: 'TLSv1.2', signal,
      }, (resposta) => {
        const pedacos = [];
        resposta.on('data', (pedaco) => pedacos.push(pedaco));
        resposta.on('error', rejeitar);
        resposta.on('end', () => {
          const texto = Buffer.concat(pedacos).toString('utf8');
          resolver({ ok: resposta.statusCode >= 200 && resposta.statusCode < 300, status: resposta.statusCode, text: async () => texto });
        });
      });
      requisicao.on('error', rejeitar);
      requisicao.end(body);
    });
  };
}

/** Lê o certificado público da CA local (arquivo PEM) e devolve o fetch que a usa. */
const criarFetchComCa = (caminhoDaCa) => criarFetchHttps({ ca: fs.readFileSync(caminhoDaCa) });

module.exports = { criarFetchHttps, criarFetchComCa };
