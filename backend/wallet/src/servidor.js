// Autoria: Lucas Barros Mota (2026)
// Servidor HTTP da wallet (node:http, sem dependências): escuta só em 127.0.0.1, exige token de serviço
// (timingSafeEqual), não tem CORS e NÃO tem rota de exportação de chave. Nada do corpo, da URL com
// handle ou de mensagens de erro internas vai para o log.
'use strict';

const crypto = require('node:crypto');
const http = require('node:http');
const { ErroWallet, requisicaoInvalida } = require('./erros');
const { PADRAO_HANDLE } = require('./sessoes');

const LIMITE_CORPO_BYTES = 64 * 1024;
const SEGMENTO = '([^/]+)';

const digest = (texto) => crypto.createHash('sha256').update(texto, 'utf8').digest();

function tokenConfere(informado, esperado) {
  return esperado.length > 0 && crypto.timingSafeEqual(digest(informado), digest(esperado));
}

async function lerCorpoJson(req) {
  if (req.method === 'DELETE' || req.method === 'GET') return undefined;
  if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ErroWallet(415, 'WALLET_CONTENT_TYPE', 'Content-Type deve ser application/json.');
  }
  const pedacos = [];
  let total = 0;
  for await (const pedaco of req) {
    total += pedaco.length;
    if (total > LIMITE_CORPO_BYTES) throw new ErroWallet(413, 'WALLET_CORPO_GRANDE', 'Corpo da requisição grande demais.');
    pedacos.push(pedaco);
  }
  try {
    return JSON.parse(Buffer.concat(pedacos).toString('utf8'));
  } catch {
    // Não propaga a mensagem do parser: ela cita trechos do corpo, que pode conter senha.
    throw requisicaoInvalida('Corpo JSON inválido.');
  }
}

/** Segmento de URL percentual-codificado; malformado (ex.: "%E0%A4%A") é erro do cliente, não 500. */
function decodificar(segmento) {
  try {
    return decodeURIComponent(segmento);
  } catch {
    throw requisicaoInvalida('Identificador malformado na URL.');
  }
}

function montarRotas(servico) {
  const handleDe = (casamento) => {
    if (!PADRAO_HANDLE.test(casamento[1])) throw new ErroWallet(401, 'WALLET_SESSAO_INVALIDA', 'Sessão inexistente ou expirada.');
    return casamento[1];
  };
  const corpoObjeto = (corpo) => {
    if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) throw requisicaoInvalida('Corpo deve ser um objeto JSON.');
    return corpo;
  };
  return [
    { metodo: 'POST', caminho: '/v1/identities', status: 201,
      tratar: (_c, corpo) => servico.criarIdentidade({ did: corpoObjeto(corpo).did, senha: corpo.password, tipoChave: corpo.tipoChave }) },
    { metodo: 'GET', caminho: `/v1/identities/${SEGMENTO}`,
      tratar: (c) => servico.consultarIdentidade(decodificar(c[1])) },
    { metodo: 'POST', caminho: `/v1/identities/${SEGMENTO}/registration-proof`,
      tratar: (c, corpo) => servico.assinarRegistroDeDid({ did: decodificar(c[1]), senha: corpoObjeto(corpo).password, comando: corpo.command }) },
    { metodo: 'POST', caminho: `/v1/identities/${SEGMENTO}/rotation-commit`,
      tratar: (c, corpo) => servico.confirmarRotacao({ did: decodificar(c[1]), keyId: corpoObjeto(corpo).keyId, publicKeyMultibase: corpo.publicKeyMultibase }) },
    { metodo: 'POST', caminho: `/v1/identities/${SEGMENTO}/recovery-candidate`, status: 201,
      tratar: (c, corpo) => servico.prepararRecuperacao({ did: decodificar(c[1]), senha: corpoObjeto(corpo).password }) },
    { metodo: 'POST', caminho: '/v1/sessions', status: 201,
      tratar: (_c, corpo) => servico.abrirSessao({ did: corpoObjeto(corpo).did, senha: corpo.password }) },
    { metodo: 'DELETE', caminho: `/v1/sessions/${SEGMENTO}`, status: 204,
      tratar: (c) => servico.encerrarSessao(handleDe(c)) },
    { metodo: 'POST', caminho: `/v1/sessions/${SEGMENTO}/sign-operation`,
      tratar: (c, corpo) => servico.assinarOperacao(handleDe(c), corpoObjeto(corpo).envelope) },
    { metodo: 'POST', caminho: `/v1/sessions/${SEGMENTO}/sign-credential`,
      tratar: (c, corpo) => servico.assinarCredencial(handleDe(c), corpoObjeto(corpo).credential) },
    { metodo: 'POST', caminho: `/v1/sessions/${SEGMENTO}/rotation-candidate`, status: 201,
      tratar: (c, corpo) => servico.prepararRotacao(handleDe(c), { senha: corpoObjeto(corpo).password }) },
    { metodo: 'POST', caminho: `/v1/sessions/${SEGMENTO}/sign-rotation`,
      tratar: (c, corpo) => servico.assinarRotacao(handleDe(c), corpoObjeto(corpo).command) },
    { metodo: 'POST', caminho: `/v1/sessions/${SEGMENTO}/sign-recovery`,
      tratar: (c, corpo) => servico.assinarRecuperacao(handleDe(c), corpoObjeto(corpo).command) },
    { metodo: 'POST', caminho: `/v1/sessions/${SEGMENTO}/sign-command`,
      tratar: (c, corpo) => servico.assinarComando(handleDe(c), corpoObjeto(corpo).command) },
  ].map((rota) => ({ ...rota, padrao: new RegExp(`^${rota.caminho}$`), modelo: rota.caminho.replace(SEGMENTO, ':id') }));
}

function responder(res, status, corpo) {
  if (corpo === undefined) {
    res.writeHead(status).end();
    return;
  }
  const texto = JSON.stringify(corpo);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(texto) });
  res.end(texto);
}

/** Servidor pronto para `listen`. `registrar` recebe só "METODO modelo-da-rota status". */
function criarServidorWallet({ servico, serviceToken, registrar = () => {} }) {
  const rotas = montarRotas(servico);

  return http.createServer(async (req, res) => {
    const caminho = (req.url || '').split('?')[0];
    let modelo = 'desconhecida';
    let status = 500;
    try {
      if (req.method === 'GET' && caminho === '/health') {
        status = 200;
        return responder(res, status, { status: 'ok' });
      }
      const cabecalho = req.headers.authorization || '';
      if (!tokenConfere(cabecalho.startsWith('Bearer ') ? cabecalho.slice(7) : '', serviceToken)) {
        status = 401;
        return responder(res, status, { codigo: 'WALLET_NAO_AUTENTICADA', mensagem: 'Credencial de serviço inválida.' });
      }
      const alvo = rotas.map((rota) => ({ rota, casamento: rota.padrao.exec(caminho) }))
        .find(({ rota, casamento }) => casamento && rota.metodo === req.method);
      if (!alvo) {
        status = 404;
        return responder(res, status, { codigo: 'WALLET_ROTA_INEXISTENTE', mensagem: 'Rota inexistente.' });
      }
      modelo = alvo.rota.modelo;
      const resultado = await alvo.rota.tratar(alvo.casamento, await lerCorpoJson(req));
      status = alvo.rota.status || 200;
      return responder(res, status, status === 204 ? undefined : resultado);
    } catch (erro) {
      if (erro instanceof ErroWallet) {
        status = erro.status;
        return responder(res, status, { codigo: erro.codigo, mensagem: erro.message });
      }
      status = 500;
      registrar(`erro interno em ${req.method} ${modelo}: ${erro?.name}`);
      return responder(res, status, { codigo: 'WALLET_ERRO_INTERNO', mensagem: 'Erro interno da wallet.' });
    } finally {
      registrar(`${req.method} ${modelo} ${status}`);
    }
  });
}

module.exports = { criarServidorWallet, tokenConfere };
