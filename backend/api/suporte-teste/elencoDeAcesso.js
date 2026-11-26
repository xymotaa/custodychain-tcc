// Autoria: Lucas Barros Mota (2026)
// Elenco dos testes de ESCOPO POR VÍNCULO e de decisão de destinação por cargo, sobre a PILHA REAL: um usuário por papel,
// SEM vínculo nenhum (quem é sujeito a vínculo só enxerga o que o teste vincular), e atalhos para cadastrar, levar um
// vestígio até Armazenado e determinar e executar a destinação. Os papéis: Agente coletor (COLETOR sem cargo), Delegado (COLETOR + DELEGADO),
// Magistrado (EXTERNO + JUIZ), MP e Defesa (EXTERNO + MINISTERIO_PUBLICO / ADVOGADO com instituição DPE), Central e Perito.
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { comPilha, usuarioPronto, vincularDiretamente } = require('./cenarioDeVestigios');
const { enviar, executar, cadastrarColetado } = require('./elencoDeCustodia');

const PAPEIS = [
  ['agente', 'coletor', 'Aline Agente', undefined],
  ['delegado', 'coletor', 'Délio Delegado', 'DELEGADO'],
  ['central', 'central', 'Carlos Central', undefined],
  ['perito', 'perito', 'Paulo Perito', undefined],
  ['juiz', 'externo', 'Joana Juíza', 'JUIZ'],
  ['mp', 'externo', 'Marta Promotora', 'MINISTERIO_PUBLICO'],
  ['defesa', 'externo', 'Davi Defensor', 'ADVOGADO'],
];

// Procedimentos semeados (bancoEmMemoria.js e migration 012): 1 Ipê, 2 Jatobá e 3 Buriti são PROCESSO; 4 Aroeira é INQUERITO.
const PROCESSO_IPE = '1';
const PROCESSO_JATOBA = '2';
const INQUERITO_AROEIRA = '4';

const DECISAO = Buffer.from('Decisão sintética do magistrado: autoriza a destinação do material.');
const ANEXO_DA_DECISAO = { nome: 'decisao.pdf', tamanho: DECISAO.length, sha256: crypto.createHash('sha256').update(DECISAO).digest('hex') };

async function montarElencoDeAcesso(api) {
  const cookieAdmin = await api.cookieDeEntrada();
  const cookies = { administrador: cookieAdmin };
  for (const [papel, perfil, nome, cargo] of PAPEIS) {
    cookies[papel] = await usuarioPronto(api, cookieAdmin, `u-${papel}`, perfil, nome, cargo, {
      vincular: false, ...(papel === 'defesa' ? { instituicao: 'DPE' } : {}),
    });
  }
  const id = (papel) => [...api.repositorio.usuarios.values()].find((u) => u.login === `u-${papel}`).id;
  return { cookies, id, vincular: (papel, processos) => vincularDiretamente(api, id(papel), processos) };
}

const comElencoDeAcesso = (opcoes, corpo) => comPilha(opcoes, async (api) => corpo({ api, elenco: await montarElencoDeAcesso(api) }));

const unico = () => crypto.randomBytes(4).toString('hex').toUpperCase();

/** O Agente coletor cadastra (já Coletado). Devolve o id do vestígio. */
const cadastrarEm = (api, elenco, processoId, extras = {}) => cadastrarColetado(api, elenco.cookies.agente, { processoId, lacre: `LAC-${unico()}`, ...extras });

/** Coletado -> Recebido na Central -> Armazenado. Devolve o id do vestígio. */
async function armazenarEm({ api, elenco }, processoId) {
  const lacre = `LAC-${unico()}`;
  const vestigioId = await cadastrarColetado(api, elenco.cookies.agente, { processoId, lacre });
  await executar(api, elenco.cookies.agente, vestigioId, { tipo: 'transferir', destinoId: elenco.id('central') });
  await executar(api, elenco.cookies.central, vestigioId, { tipo: 'receber', lacreInformado: lacre });
  await executar(api, elenco.cookies.central, vestigioId, { tipo: 'armazenar' });
  return vestigioId;
}

const enviarDecisao = (api, cookie) => api.chamar('PUT', `/api/anexos/${ANEXO_DA_DECISAO.sha256}`, { bruto: DECISAO, tipo: 'application/octet-stream', cookie });

const pedidoDeDeterminacao = (extras = {}) => ({
  tipo: 'determinarDestinacao', tipoDestinacao: 'DEVOLUCAO_INTERESSADO', anexo: ANEXO_DA_DECISAO, numeroDocumentoDecisao: 'DEC-2026/42', ...extras,
});

const pedidoDeEncerramento = (extras = {}) => ({
  tipo: 'executarDestinacao', numeroDocumentoEncerramento: 'TERMO-2026/42', localDestinacao: 'Balcão de entregas da Central', ...extras,
});

/** A autoridade (por padrão o Juiz) envia a decisão e determina; a outbox confirma: a destinação fica aguardando a execução da Central. */
async function determinarDestinacao({ api, elenco }, vestigioId, { papel = 'juiz', ...extras } = {}) {
  assert.equal((await enviarDecisao(api, elenco.cookies[papel])).status < 300, true);
  return executar(api, elenco.cookies[papel], vestigioId, pedidoDeDeterminacao(extras));
}

/** A Central custodiante executa a destinação determinada e a outbox confirma. */
const executarDestinacao = ({ api, elenco }, vestigioId, extras = {}) =>
  executar(api, elenco.cookies.central, vestigioId, pedidoDeEncerramento(extras));

const eventosDeAuditoria = (api, acaoInicial) => api.banco.auditoria.eventos.filter((e) => e.acao.startsWith(acaoInicial));
const get = (api, cookie, caminho) => api.chamar('GET', caminho, { cookie });

module.exports = {
  PROCESSO_IPE, PROCESSO_JATOBA, INQUERITO_AROEIRA, ANEXO_DA_DECISAO, DECISAO, montarElencoDeAcesso, comElencoDeAcesso, cadastrarEm, armazenarEm,
  enviarDecisao, pedidoDeDeterminacao, pedidoDeEncerramento, determinarDestinacao, executarDestinacao, eventosDeAuditoria, get, enviar, executar,
};
