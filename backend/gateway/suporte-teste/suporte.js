// Autoria: Lucas Barros Mota (2026)
// Sobe o gateway real (Express) em porta efêmera com um ledger FALSO. O ledger pode ser o próprio
// chaincode rodando sobre o stub em memória, o que testa rotas + chaincode juntos sem Fabric.
'use strict';

const CustodyChainContract = require('../../chaincode-custodychain/lib/custodyChainContract');
const harness = require('../../chaincode-custodychain/suporte-teste/harness');
const { criarApp } = require('../src/app');

const TOKEN_DE_TESTE = 't'.repeat(40);

/** Ledger que delega ao chaincode real; erros saem exatamente como o contrato os lança. */
function ledgerComChaincode(ctx = harness.contexto()) {
  const contrato = new CustodyChainContract();
  const executar = async (funcao, ...argumentos) => {
    const resultado = await contrato[funcao](ctx, ...argumentos);
    return typeof resultado === 'string' ? resultado : String(resultado);
  };
  return { ctx, conectado: true, avaliar: executar, submeter: executar, fechar() {} };
}

async function iniciarServidor(ledger, opcoes = {}) {
  const app = criarApp({ ledger, serviceToken: TOKEN_DE_TESTE, registrarErro: () => {}, ...opcoes });
  const servidor = await new Promise((resolver) => {
    const instancia = app.listen(0, '127.0.0.1', () => resolver(instancia));
  });
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const chamar = async (metodo, caminho, corpo, cabecalhos = {}) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: {
        authorization: `Bearer ${TOKEN_DE_TESTE}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...cabecalhos,
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await resposta.text();
    return { status: resposta.status, cabecalhos: resposta.headers, corpo: texto ? JSON.parse(texto) : null };
  };
  return { base, chamar, fechar: () => new Promise((resolver) => servidor.close(resolver)) };
}

module.exports = { TOKEN_DE_TESTE, ledgerComChaincode, iniciarServidor, harness };
