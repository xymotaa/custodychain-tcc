// Autoria: Lucas Barros Mota (2026)
// Camada HTTP da API de aplicação. Regras: só JSON; escritas exigem Content-Type application/json;
// erros saem como { codigo, mensagem } sem stack trace; o corpo das requisições nunca é logado
// (o login carrega senha); cookie de sessão httpOnly + SameSite=Strict + Path=/api.
'use strict';

const express = require('express');
const { ErroAplicacao, trocaDeSenhaObrigatoria, servicoIndisponivel } = require('../domain/erros');
const { ErroDeServico } = require('../infra/clienteDeServico');
const { nomeSeguroDeArquivo } = require('../domain/nomeDeArquivo');

const NOME_COOKIE = 'cc_sessao';
const CAMINHO_COOKIE = '/api';
const LIMITE_CORPO = '16kb';
const MAX_AGE_COOKIE_S = 8 * 60 * 60;
const METODOS_COM_CORPO = new Set(['POST', 'PUT', 'PATCH']);
const PREFIXO_DE_ANEXOS = '/api/anexos/';
const LIMITE_PADRAO_DE_ANEXO_BYTES = 25 * 1024 * 1024;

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
  // O envio de anexo é o único corpo binário (application/octet-stream), conferido na própria rota.
  if (req.method === 'PUT' && req.path.startsWith(PREFIXO_DE_ANEXOS)) return next();
  if (METODOS_COM_CORPO.has(req.method) && !req.is('application/json')) {
    return erroJson(res, 415, 'CONTENT_TYPE_INVALIDO', 'Content-Type deve ser application/json.');
  }
  return next();
}

/**
 * Os casos de uso além do de sessão são opcionais: as rotas correspondentes só existem quando o caso de uso
 * é fornecido.
 */
function criarApp({
  casosDeUsoDeSessao, casosDeUsoDeUsuarios, casosDeUsoDeTrocaDeSenha, casosDeUsoDeOperacoes,
  casosDeUsoDeVestigios, casosDeUsoDeCustodia, casosDoArquivo, casosDeUsoDeAnexos, casosDoVerificador, casosDeUsoDeVinculos,
  casosDeProcessos, casosDoPainel, casosDeMovimentacoes, casosDeMeusVinculos, limiteDeAnexoBytes = LIMITE_PADRAO_DE_ANEXO_BYTES,
  cookieSeguro = false, registrarErro = console.error,
}) {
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
  const corpoDaRequisicao = (req) => (req.body && typeof req.body === 'object' ? req.body : {});

  /**
   * Exige sessão viva e põe em `req.contexto` o ator (linha interna do usuário + handle da wallet) e a origem.
   * Enquanto deve_trocar_senha=1 (D1) só passam as rotas que declaram `aceitaSenhaProvisoria`.
   */
  const autenticada = ({ aceitaSenhaProvisoria = false } = {}) => async (req, res, next) => {
    try {
      const { sessao, registro } = await casosDeUsoDeSessao.obterSessaoAtual(lerCookie(req.get('cookie'), NOME_COOKIE));
      if (registro.deveTrocarSenha && !aceitaSenhaProvisoria) throw trocaDeSenhaObrigatoria();
      req.contexto = { ator: { ...registro, handleDaWallet: sessao.handleDaWallet, sessaoId: sessao.id }, origem: origemDaRequisicao(req) };
      next();
    } catch (erro) {
      if (erro instanceof ErroAplicacao && erro.codigo === 'SESSAO_INVALIDA') limparCookieDeSessao(res, cookieSeguro);
      next(erro);
    }
  };

  app.post('/api/sessao', rota(async (req, res) => {
    const corpo = corpoDaRequisicao(req);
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

  if (casosDeUsoDeTrocaDeSenha) {
    // Aceita a senha provisória: é a única rota de escrita que o usuário com troca pendente pode chamar.
    app.post('/api/sessao/senha', autenticada({ aceitaSenhaProvisoria: true }), rota(async (req, res) => {
      const { senhaAtual, novaSenha } = corpoDaRequisicao(req);
      const { ator, origem } = req.contexto;
      res.status(202).json(await casosDeUsoDeTrocaDeSenha.trocarSenha({ ator, senhaAtual, novaSenha, origem }));
    }));
  }

  if (casosDeUsoDeUsuarios) {
    app.get('/api/usuarios', autenticada(), rota(async (req, res) => {
      res.json(await casosDeUsoDeUsuarios.pesquisarUsuarios({ ator: req.contexto.ator, consulta: req.query }));
    }));

    app.post('/api/usuarios', autenticada(), rota(async (req, res) => {
      const { login, nome, perfil, cargo, instituicao, matricula, senha } = corpoDaRequisicao(req);
      const { ator, origem } = req.contexto;
      res.status(202).json(await casosDeUsoDeUsuarios.criarUsuario({ ator, login, nome, perfil, cargo, instituicao, matricula, senha, origem }));
    }));

    app.post('/api/usuarios/:id/revogar-permissao', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.status(202).json(await casosDeUsoDeUsuarios.revogarPermissao({ ator, usuarioId: req.params.id, origem }));
    }));

    app.post('/api/usuarios/:id/resetar-senha', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      const { senhaProvisoria } = corpoDaRequisicao(req);
      res.status(202).json(await casosDeUsoDeUsuarios.resetarSenha({ ator, usuarioId: req.params.id, senhaProvisoria, origem }));
    }));
  }

  if (casosDeUsoDeVinculos) {
    // Vínculo do usuário (externo ou delegado) ao procedimento: só o administrador (gerirVinculos).
    app.get('/api/usuarios/:id/vinculos', autenticada(), rota(async (req, res) => {
      res.json({ vinculos: await casosDeUsoDeVinculos.listar({ ator: req.contexto.ator, usuarioId: req.params.id }) });
    }));

    app.post('/api/usuarios/:id/vinculos', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.status(201).json({ vinculo: await casosDeUsoDeVinculos.conceder({ ator, usuarioId: req.params.id, entrada: corpoDaRequisicao(req), origem }) });
    }));

    app.post('/api/usuarios/:id/vinculos/:vinculoId/revogar', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json({ vinculo: await casosDeUsoDeVinculos.revogar({ ator, usuarioId: req.params.id, vinculoId: req.params.vinculoId, origem }) });
    }));
  }

  if (casosDeUsoDeOperacoes) {
    // Leitura do próprio resultado: o usuário com troca de senha pendente precisa acompanhar a rotação.
    app.get('/api/operacoes/:operationId', autenticada({ aceitaSenhaProvisoria: true }), rota(async (req, res) => {
      res.json(await casosDeUsoDeOperacoes.consultarOperacao({ ator: req.contexto.ator, operationId: req.params.operationId }));
    }));
  }

  if (casosDeUsoDeVestigios) {
    // Leituras: qualquer usuário autenticado (o painel e as listas dependem delas, como no mock).
    // Quem é sujeito a vínculo (externo, delegado) só recebe o que está vinculado; cada leitura sua entra na trilha (RN-T10).
    // Listagem paginada, filtrada e ordenada no servidor (contrato: backend/contracts/consultas.json).
    app.get('/api/vestigios', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json(await casosDeUsoDeVestigios.pesquisarVestigios({ ator, consulta: req.query, origem }));
    }));

    app.get('/api/vestigios/:id', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json({ vestigio: await casosDeUsoDeVestigios.obterVestigio({ ator, id: req.params.id, origem }) });
    }));

    // DP-7: o texto do laudo só sai para os perfis de verificar (o Coletor não lê).
    app.get('/api/vestigios/:id/laudos', autenticada(), rota(async (req, res) => {
      res.json({ laudos: await casosDeUsoDeVestigios.listarLaudos({ ator: req.contexto.ator, id: req.params.id, origem: req.contexto.origem }) });
    }));

    // Download do PDF do laudo: attachment com CSP sandbox, para o navegador nunca renderizar o arquivo na origem da API.
    app.get('/api/vestigios/:id/laudos/:versao/arquivo', autenticada(), rota(async (req, res) => {
      const { conteudo, nome } = await casosDeUsoDeVestigios.baixarArquivoDoLaudo({
        ator: req.contexto.ator, id: req.params.id, versao: req.params.versao, origem: req.contexto.origem,
      });
      const nomeSeguro = nomeSeguroDeArquivo(nome);
      res.set({
        'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${/\.pdf$/i.test(nomeSeguro) ? nomeSeguro : `${nomeSeguro}.pdf`}"`,
        'Content-Length': String(conteudo.length), 'Content-Security-Policy': 'sandbox',
      });
      res.send(conteudo);
    }));

    app.get('/api/vestigios/:id/linha-do-tempo', autenticada(), rota(async (req, res) => {
      res.json({ eventos: await casosDeUsoDeVestigios.linhaDoTempo({ ator: req.contexto.ator, id: req.params.id, origem: req.contexto.origem }) });
    }));

    app.post('/api/vestigios', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.status(202).json(await casosDeUsoDeVestigios.cadastrarVestigio({ ator, entrada: corpoDaRequisicao(req), origem }));
    }));
  }

  if (casosDeProcessos) {
    app.get('/api/processos', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json(await casosDeProcessos.pesquisar({ ator, consulta: req.query, origem }));
    }));
    // R-08: cria ou reaproveita o procedimento pelo número, chamado pela T-03 só no envio do cadastro (201 criado, 200 reaproveitado).
    app.post('/api/processos', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      const resultado = await casosDeProcessos.garantir({ ator, entrada: corpoDaRequisicao(req), origem });
      res.status(resultado.criado ? 201 : 200).json(resultado);
    }));
  }

  // Agregados do Painel, remessas (T-05) e vínculos do próprio usuário: leitura de qualquer usuário autenticado, no escopo dele (RN22).
  if (casosDoPainel) {
    app.get('/api/painel', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json(await casosDoPainel.obter({ ator, origem }));
    }));
  }

  if (casosDeMovimentacoes) {
    app.get('/api/movimentacoes', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json(await casosDeMovimentacoes.listar({ ator, consulta: req.query, origem }));
    }));
  }

  if (casosDeMeusVinculos) {
    app.get('/api/meus-vinculos', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json(await casosDeMeusVinculos.listar({ ator, origem }));
    }));
  }

  if (casosDeUsoDeCustodia) {
    app.post('/api/vestigios/:id/eventos', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.status(202).json(await casosDeUsoDeCustodia.registrarEvento({
        ator, vestigioId: req.params.id, entrada: corpoDaRequisicao(req), origem,
      }));
    }));

    // T-04: conferência de lacre somente de leitura, antes de registrar o recebimento (corpo: { lacreInformado }).
    app.post('/api/vestigios/:id/conferir-lacre', autenticada(), rota(async (req, res) => {
      const { lacreInformado } = corpoDaRequisicao(req);
      res.json(await casosDeUsoDeCustodia.conferirLacre({ ator: req.contexto.ator, vestigioId: req.params.id, lacreInformado }));
    }));

    app.get('/api/destinatarios', autenticada(), rota(async (req, res) => {
      res.json({ destinatarios: await casosDeUsoDeCustodia.listarDestinatarios({ ator: req.contexto.ator }) });
    }));
  }

  if (casosDoArquivo) {
    // Pesquisa paginada; os filtros chegam como query string e são validados no caso de uso.
    app.get('/api/arquivo', autenticada(), rota(async (req, res) => {
      res.json(await casosDoArquivo.consultar({ ator: req.contexto.ator, filtros: req.query, origem: req.contexto.origem }));
    }));
  }

  if (casosDoVerificador) {
    app.get('/api/vestigios/:id/pacote-verificacao', autenticada(), rota(async (req, res) => {
      const { ator, origem } = req.contexto;
      res.json(await casosDoVerificador.emitirPacoteDeVerificacao({ ator, id: req.params.id, origem }));
    }));

    app.get('/api/vestigios/:id/integridade', autenticada(), rota(async (req, res) => {
      res.json(await casosDoVerificador.verificarIntegridade({ ator: req.contexto.ator, id: req.params.id, origem: req.contexto.origem }));
    }));
  }

  if (casosDeUsoDeAnexos) {
    const corpoBinario = express.raw({ type: 'application/octet-stream', limit: limiteDeAnexoBytes });
    const tratarExcessoDeTamanho = (erro, _req, res, next) => (erro?.type === 'entity.too.large'
      ? erroJson(res, 413, 'ANEXO_GRANDE_DEMAIS', 'O arquivo excede o tamanho máximo permitido.')
      : next(erro));

    app.put('/api/anexos/:sha256', autenticada(), corpoBinario, tratarExcessoDeTamanho, rota(async (req, res) => {
      if (!req.is('application/octet-stream')) {
        return erroJson(res, 415, 'CONTENT_TYPE_INVALIDO', 'Content-Type deve ser application/octet-stream.');
      }
      // Sem corpo, o body-parser deixa `{}`: o caso de uso recusa o arquivo vazio.
      const conteudo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const resultado = await casosDeUsoDeAnexos.guardarAnexo({
        ator: req.contexto.ator, sha256Informado: req.params.sha256, conteudo,
      });
      return res.status(resultado.jaExistia ? 200 : 201).json(resultado);
    }));
  }

  app.use((_req, res) => erroJson(res, 404, 'ROTA_INEXISTENTE', 'Rota inexistente.'));

  // eslint-disable-next-line no-unused-vars -- Express identifica o tratador de erros pela aridade 4.
  app.use((erro, _req, res, _next) => {
    if (erro instanceof ErroAplicacao) return erroJson(res, erro.status, erro.codigo, erro.message);
    if (erro instanceof ErroDeServico) {
      registrarErro(`api: falha no serviço ${erro.servico} (${erro.status} ${erro.codigo})`);
      const indisponivel = servicoIndisponivel();
      return erroJson(res, indisponivel.status, indisponivel.codigo, indisponivel.message);
    }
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
