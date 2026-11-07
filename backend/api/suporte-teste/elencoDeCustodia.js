// Autoria: Lucas Barros Mota (2026)
// Elenco e atalhos compartilhados pelos testes de custódia e de destinação sobre a PILHA REAL em processo: um usuário
// por papel (senha provisória já trocada), cadastro de vestígio e os passos do ciclo até Recebido e Periciado.
'use strict';

const assert = require('node:assert/strict');
const { comPilha, usuarioPronto, entradaDe, cadastrar, LACRE } = require('./cenarioDeVestigios');

const CONCLUSAO = 'Sem indícios de adulteração do material examinado.';
const JUSTIFICATIVA_DA_PERICIA = 'Rompimento necessário para o exame do material.';
const LACRE_NOVO = 'LAC-NOVO-88';

const PESSOAS = [
  ['coletor', 'coletor', 'Clara Coletora'],
  ['central', 'central', 'Carlos Central'],
  ['outraCentral', 'central', 'Olga Outra'],
  ['perito', 'perito', 'Paulo Perito'],
  ['externo', 'externo', 'Eva Externa'],
];

/** Elenco do cenário: cookies por papel, mais `id(papel)` para o identificador interno do usuário. */
async function montarElenco(api) {
  const cookieAdmin = await api.cookieDeEntrada();
  const cookies = { administrador: cookieAdmin };
  for (const [papel, perfil, nome] of PESSOAS) cookies[papel] = await usuarioPronto(api, cookieAdmin, `u-${papel.toLowerCase()}`, perfil, nome);
  const id = (papel) => [...api.repositorio.usuarios.values()].find((u) => u.login === `u-${papel.toLowerCase()}`).id;
  return { cookies, id };
}

const enviar = (api, cookie, vestigioId, corpo) => api.chamar('POST', `/api/vestigios/${vestigioId}/eventos`, { corpo, cookie });
const ler = async (api, cookie, vestigioId) => (await api.chamar('GET', `/api/vestigios/${vestigioId}`, { cookie })).corpo.vestigio;
const integridade = async (api, cookie, vestigioId) => (await api.chamar('GET', `/api/vestigios/${vestigioId}/integridade`, { cookie })).corpo;
const linhaDoTempo = async (api, cookie, vestigioId) => (await api.chamar('GET', `/api/vestigios/${vestigioId}/linha-do-tempo`, { cookie })).corpo.eventos;

/** Envia o evento, espera 202, deixa a outbox publicar e devolve o corpo do 202. */
async function executar(api, cookie, vestigioId, corpo) {
  const resposta = await enviar(api, cookie, vestigioId, corpo);
  assert.equal(resposta.status, 202, `${corpo.tipo}: ${resposta.texto}`);
  await api.drenar();
  return resposta.corpo;
}

async function cadastrarColetado(api, cookie, extras = {}) {
  const { vestigio } = (await cadastrar(api, cookie, entradaDe(extras))).corpo;
  await api.drenar();
  return vestigio.id;
}

/** Coletado -> EmTransporte -> Recebido (Central). */
async function receberNaCentral({ api, elenco }, vestigioId, lacre = LACRE) {
  const { cookies, id } = elenco;
  await executar(api, cookies.coletor, vestigioId, { tipo: 'transferir', destinoId: id('central') });
  await executar(api, cookies.central, vestigioId, { tipo: 'receber', lacreInformado: lacre });
}

/** ... -> Recebido (Perito) -> EmPericia -> Periciado. */
async function periciar({ api, elenco }, vestigioId, conclusao = CONCLUSAO) {
  const { cookies, id } = elenco;
  await receberNaCentral({ api, elenco }, vestigioId);
  await executar(api, cookies.central, vestigioId, { tipo: 'transferir', destinoId: id('perito') });
  await executar(api, cookies.perito, vestigioId, { tipo: 'receber', lacreInformado: LACRE });
  await executar(api, cookies.perito, vestigioId, { tipo: 'iniciarPericia', justificativa: JUSTIFICATIVA_DA_PERICIA });
  await executar(api, cookies.perito, vestigioId, { tipo: 'emitirLaudo', conclusao });
}

/** R1: depois do laudo o lacre está rompido; o Perito reseala antes de devolver o vestígio à Central. */
const resselar = ({ api, elenco }, vestigioId, novoLacre = LACRE_NOVO) =>
  executar(api, elenco.cookies.perito, vestigioId, { tipo: 'resselar', novoLacre });

const comElenco = (opcoes, corpo) => comPilha(opcoes, async (api) => corpo({ api, elenco: await montarElenco(api) }));

module.exports = {
  CONCLUSAO, JUSTIFICATIVA_DA_PERICIA, LACRE_NOVO, resselar, PESSOAS, montarElenco, enviar, ler, integridade, linhaDoTempo, executar, cadastrarColetado, receberNaCentral, periciar, comElenco,
};
