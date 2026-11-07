// Autoria: Lucas Barros Mota (2026)
// Ferramenta de diagnóstico: GET autenticado no gateway usando o token do ambiente (nunca impresso).
// Uso: npm run --silent gateway:get -- /v2/dids/<did>
'use strict';

const { lerConfig } = require('../src/infra/config');
const { criarClienteDeServico } = require('../src/infra/clienteDeServico');
const { criarFetchComCa } = require('../src/infra/fetchHttps');

const caminho = process.argv[2];
if (!caminho?.startsWith('/v2/')) {
  console.error('Uso: npm run --silent gateway:get -- /v2/<rota>');
  process.exit(1);
}
const { gateway } = lerConfig();
criarClienteDeServico({ nome: 'gateway', url: gateway.url, token: gateway.token, fetchImpl: criarFetchComCa(gateway.caminhoDaCa) })('GET', caminho)
  .then((corpo) => console.log(JSON.stringify(corpo, null, 2)))
  .catch((erro) => { console.log(JSON.stringify({ status: erro.status, codigo: erro.codigo, mensagem: erro.message })); process.exit(2); });
