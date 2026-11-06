// Autoria: Lucas Barros Mota (2026)
// Wallet real (HTTP, SQLite em memória) em porta efêmera, com relógio controlável e scrypt barato
// (N=1024) para os testes não levarem segundos; o parâmetro padrão de produção é testado à parte.
'use strict';

const { Armazenamento } = require('../src/armazenamento');
const { RepositorioSessoes } = require('../src/sessoes');
const { ServicoWallet } = require('../src/servico');
const { criarServidorWallet } = require('../src/servidor');

const TOKEN = 'w'.repeat(40);
const SCRYPT_RAPIDO = Object.freeze({ n: 1024, r: 8, p: 1 });
const SENHA = 'senha-de-teste-forte';
const DID_ADMIN = 'did:legal:admin:abcdef0123456789abcdef0123456789';
const DID_PERITO = 'did:legal:expert:0123456789abcdef0123456789abcdef';

async function iniciarWallet({ inicio = Date.parse('2027-01-15T08:00:00.000Z'), banco = ':memory:', ttl } = {}) {
  const relogio = { agora: inicio };
  const armazenamento = new Armazenamento(banco);
  const sessoes = new RepositorioSessoes({ agora: () => relogio.agora, ...ttl });
  const servico = new ServicoWallet({ armazenamento, sessoes, agora: () => relogio.agora, parametrosScrypt: SCRYPT_RAPIDO });
  const linhasDeLog = [];
  const servidor = criarServidorWallet({ servico, serviceToken: TOKEN, registrar: (linha) => linhasDeLog.push(linha) });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const base = `http://127.0.0.1:${servidor.address().port}`;

  const chamar = async (metodo, caminho, corpo, cabecalhos = {}) => {
    const resposta = await fetch(base + caminho, {
      method: metodo,
      headers: { authorization: `Bearer ${TOKEN}`, ...(corpo === undefined ? {} : { 'content-type': 'application/json' }), ...cabecalhos },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await resposta.text();
    return { status: resposta.status, texto, corpo: texto ? JSON.parse(texto) : null };
  };
  return {
    relogio, armazenamento, sessoes, linhasDeLog, base, chamar,
    avancar: (ms) => { relogio.agora += ms; },
    fechar: async () => { await new Promise((resolver) => servidor.close(resolver)); armazenamento.fechar(); },
  };
}

async function criarEAbrirSessao(wallet, { did, tipoChave, senha = SENHA }) {
  const criada = await wallet.chamar('POST', '/v1/identities', { did, password: senha, tipoChave });
  const sessao = await wallet.chamar('POST', '/v1/sessions', { did, password: senha });
  return { criada: criada.corpo, handle: sessao.corpo.handle, sessao: sessao.corpo };
}

function envelopeBase(did, keyId, extras = {}, relogioMs = Date.parse('2027-01-15T08:00:00.000Z')) {
  return {
    type: 'CustodyChainSignedOperation', version: 1,
    operationId: 'urn:uuid:77777777-7777-7777-7777-777777777777',
    operation: 'LAUDO_EMITIR', payload: { assetId: '42' },
    signerDid: did, keyId, algorithm: 'Ed25519', canonicalization: 'custodychain-json-c14n-v1',
    audience: 'custodychain-ledger',
    timestamp: new Date(relogioMs).toISOString(), expiresAt: new Date(relogioMs + 5 * 60 * 1000).toISOString(),
    nonce: 'AAAAAAAAAAAAAAAAAAAAAAAA', ...extras,
  };
}

module.exports = { TOKEN, SENHA, SCRYPT_RAPIDO, DID_ADMIN, DID_PERITO, iniciarWallet, criarEAbrirSessao, envelopeBase };
