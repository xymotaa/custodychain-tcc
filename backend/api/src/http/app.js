// Autoria: Lucas Barros Mota (2026)
// Camada HTTP da API de aplicação. Regras: só JSON; escritas exigem Content-Type application/json;
// erros saem como { codigo, mensagem } sem stack trace; o corpo das requisições nunca é logado
// (o login carrega senha); cookie de sessão httpOnly + SameSite=Strict + Path=/api.
'use strict';

const express = require('express');
const { ErroAplicacao } = require('../domain/erros');

const NOME_COOKIE = 'cc_sessao';
const CAMINHO_COOKIE = '/api';
const LIMITE_CORPO = '16kb';
const MAX_AGE_COOKIE_S = 8 * 60 * 60;
const METODOS_COM_CORPO = new Set(['POST', 'PUT', 'PATCH']);

function lerCookie(cabecalho, nome) {
  for (const parte of (cabecalho || '').split(';')) {
    const [chave, ...resto] = parte.trim().split('=');
    if (chave === nome) return resto.join('=');
  }
  return undefined;
}

const atributosDoCookie = (cookieSeguro) =>
  `HttpOnly; SameSite=Strict; Path=${CAMINHO_COOKIE}${cookieSeguro ? '; Secure' : ''}`;

function definirCookieDeSessao(res, sessaoId, cookieSeguro) {
  res.append('Set-Cookie', `${NOME_COOKIE}=${sessaoId}; Max-Age=${MAX_AGE_COOKIE_S}; ${atributosDoCookie(cookieSeguro)}`);
}

function limparCookieDeSessao(res, cookieSeguro) {
  res.append('Set-Cookie', `${NOME_COOKIE}=; Max-Age=0; ${atributosDoCookie(cookieSeguro)}`);
}

const erroJson = (res, status, codigo, mensagem) => res.status(status).json({ codigo, mensagem });

function exigirJsonNasEscritas(req, res, next) {
  if (METODOS_COM_CORPO.has(req.method) && !req.is('application/json')) {
    return erroJson(res, 415, 'CONTENT_TYPE_INVALIDO', 'Content-Type deve ser application/json.');
  }
  return next();
}

function criarApp({ casosDeUsoDeSessao, cookieSeguro = false, registrarErro = console.error }) {
  const app = express();
  app.disable('x-powered-by');

  app.use('/api', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use(exigirJsonNasEscritas);
  app.use(express.json({ limit: LIMITE_CORPO }));

  const rota = (manipulador) => async (req, res, next) => {
    try {
      await manipulador(req, res);
    } catch (erro) {
      next(erro);
    }
  };
  const origemDaRequisicao = (req) => ({ ip: req.socket.remoteAddress, userAgent: req.get('user-agent') });

  app.post('/api/sessao', rota(async (req, res) => {
    const corpo = req.body && typeof req.body === 'object' ? req.body : {};
    const { sessaoId, usuario } = await casosDeUsoDeSessao.autenticar({
      login: corpo.login, senha: corpo.senha, ...origemDaRequisicao(req),
    });
    definirCookieDeSessao(res, sessaoId, cookieSeguro);
    res.json({ usuario });
  }));

  app.get('/api/sessao', rota(async (req, res) => {
    try {
      const { usuario } = await casosDeUsoDeSessao.obterSessaoAtual(lerCookie(req.get('cookie'), NOME_COOKIE));
      res.json({ usuario });
    } catch (erro) {
      if (erro instanceof ErroAplicacao && erro.codigo === 'SESSAO_INVALIDA') limparCookieDeSessao(res, cookieSeguro);
      throw erro;
    }
  }));

  app.delete('/api/sessao', rota(async (req, res) => {
    await casosDeUsoDeSessao.encerrar({ sessaoId: lerCookie(req.get('cookie'), NOME_COOKIE), ...origemDaRequisicao(req) });
    limparCookieDeSessao(res, cookieSeguro);
    res.status(204).end();
  }));

  app.use((_req, res) => erroJson(res, 404, 'ROTA_INEXISTENTE', 'Rota inexistente.'));

  // eslint-disable-next-line no-unused-vars -- Express identifica o tratador de erros pela aridade 4.
  app.use((erro, _req, res, _next) => {
    if (erro instanceof ErroAplicacao) return erroJson(res, erro.status, erro.codigo, erro.message);
    if (erro?.type === 'entity.parse.failed' || erro?.type === 'entity.too.large') {
      return erroJson(res, 400, 'REQUISICAO_INVALIDA', 'Corpo da requisição inválido.');
    }
    // Só o nome/código do erro vai ao log: a mensagem pode citar parte do corpo da requisição.
    registrarErro(`api: erro interno (${erro?.code ?? erro?.name})`);
    return erroJson(res, 500, 'ERRO_INTERNO', 'Erro interno. Tente novamente.');
  });

  return app;
}

module.exports = { criarApp, NOME_COOKIE, lerCookie };
