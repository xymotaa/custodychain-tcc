// Autoria: Lucas Barros Mota (2026)
// Cliente HTTP do seeder: fala só com a API de aplicação (fetch + cookie de sessão). Separado da lógica de semeadura para ela
// rodar tanto contra a API real (`CCTCC_API_URL`) quanto contra a pilha em processo dos testes. As operações assíncronas da API
// respondem 202 com um operationId: `aguardarOperacao` faz o polling de GET /api/operacoes/:id até o ledger confirmar.
'use strict';

const PRAZO_DA_OPERACAO_MS = 120_000;
const INTERVALO_DO_POLLING_MS = 500;
const ESPERA_DO_LIMITE_DE_LOGIN_MS = 15_000;
const TENTATIVAS_CONTRA_O_LIMITE = 6;
const STATUS_MUITAS_TENTATIVAS = 429;

const ANFITRIOES_LOCAIS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** A senha viaja no corpo do login e da criação de usuário: em texto puro só é aceitável dentro da própria máquina. */
function exigirCanalSeguro(urlBase) {
  const { protocol, hostname } = new URL(urlBase);
  if (protocol !== 'https:' && !ANFITRIOES_LOCAIS.has(hostname)) {
    throw new Error(`A API ${hostname} não é local e a URL não é https: as senhas da demonstração trafegariam em texto puro.`);
  }
}

const dormir = (ms) => new Promise((resolver) => { setTimeout(resolver, ms); });

/** Erro de uma chamada à API; `codigo` e `mensagem` são os do corpo { codigo, mensagem } (nunca carregam senha). */
class ErroDaApi extends Error {
  constructor(status, codigo, mensagem, contexto) {
    super(`${contexto}: ${status} ${codigo ?? ''} ${mensagem ?? ''}`.trim());
    this.name = 'ErroDaApi';
    this.status = status;
    this.codigo = codigo;
  }
}

/**
 * @param {object} opcoes
 * @param {string} opcoes.urlBase ex.: http://127.0.0.1:3020
 * @param {typeof fetch} [opcoes.fetchImpl]
 * @param {() => Promise<void>} [opcoes.aoEsperar] chamado entre uma consulta e outra do polling (padrão: dorme 500 ms;
 *   os testes o trocam por "drenar a outbox")
 * @param {() => Promise<void>} [opcoes.aoBater429] chamado quando o login é limitado (padrão: dorme 15 s)
 * @param {number} [opcoes.prazoDaOperacaoMs]
 */
function criarClienteHttp({
  urlBase, fetchImpl = fetch, aoEsperar = () => dormir(INTERVALO_DO_POLLING_MS), aoBater429 = () => dormir(ESPERA_DO_LIMITE_DE_LOGIN_MS),
  prazoDaOperacaoMs = PRAZO_DA_OPERACAO_MS,
}) {
  exigirCanalSeguro(urlBase);

  async function requisitar(metodo, caminho, { corpo, bruto, cookie } = {}) {
    const cabecalhos = { ...(cookie ? { cookie } : {}) };
    let body;
    if (bruto !== undefined) {
      cabecalhos['content-type'] = 'application/octet-stream';
      body = bruto;
    } else if (corpo !== undefined) {
      cabecalhos['content-type'] = 'application/json';
      body = JSON.stringify(corpo);
    }
    const resposta = await fetchImpl(urlBase + caminho, { method: metodo, headers: cabecalhos, body });
    const texto = await resposta.text();
    const ehJson = (resposta.headers.get('content-type') ?? '').includes('json');
    return {
      status: resposta.status, corpo: ehJson && texto ? JSON.parse(texto) : null,
      cookie: (resposta.headers.get('set-cookie') ?? '').split(';')[0],
    };
  }

  /** Chamada que deve dar certo: qualquer status fora de `aceitos` vira ErroDaApi. */
  async function chamar(sessao, metodo, caminho, { corpo, bruto, aceitos = [200, 201, 202, 204], contexto = `${metodo} ${caminho}` } = {}) {
    const resposta = await requisitar(metodo, caminho, { corpo, bruto, cookie: sessao?.cookie });
    if (!aceitos.includes(resposta.status)) throw new ErroDaApi(resposta.status, resposta.corpo?.codigo, resposta.corpo?.mensagem, contexto);
    return resposta;
  }

  /** Entra com login e senha. Devolve `{ cookie, usuario }` ou lança ErroDaApi (401 para credencial recusada). */
  async function entrar(login, senha) {
    for (let tentativa = 1; ; tentativa += 1) {
      const resposta = await requisitar('POST', '/api/sessao', { corpo: { login, senha } });
      if (resposta.status === 200) return { cookie: resposta.cookie, usuario: resposta.corpo.usuario };
      if (resposta.status === STATUS_MUITAS_TENTATIVAS && resposta.corpo?.codigo === 'MUITAS_TENTATIVAS' && tentativa < TENTATIVAS_CONTRA_O_LIMITE) {
        await aoBater429();
        continue;
      }
      throw new ErroDaApi(resposta.status, resposta.corpo?.codigo, resposta.corpo?.mensagem, `login de ${login}`);
    }
  }

  /** Espera o ledger confirmar a operação (PUBLICADO). FALHA e prazo esgotado lançam erro com o motivo. */
  async function aguardarOperacao(sessao, operationId) {
    const limite = Date.now() + prazoDaOperacaoMs;
    for (;;) {
      const { corpo } = await chamar(sessao, 'GET', `/api/operacoes/${encodeURIComponent(operationId)}`);
      if (corpo.estado === 'PUBLICADO') return corpo;
      if (corpo.estado === 'FALHA') throw new ErroDaApi(200, corpo.erro?.codigo, corpo.erro?.mensagem, `operação ${operationId} falhou`);
      if (Date.now() > limite) throw new Error(`Operação ${operationId} não foi confirmada em ${prazoDaOperacaoMs / 1000}s (estado ${corpo.estado}).`);
      await aoEsperar();
    }
  }

  return { requisitar, chamar, entrar, aguardarOperacao, aguardarProgresso: aoEsperar };
}

module.exports = { criarClienteHttp, exigirCanalSeguro, ErroDaApi };
