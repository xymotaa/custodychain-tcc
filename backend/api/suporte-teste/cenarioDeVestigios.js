// Autoria: Lucas Barros Mota (2026)
// Cenário comum dos testes de vestígio e de custódia sobre a PILHA REAL: usuários prontos (senha provisória já
// trocada), cadastro de vestígio e leitura do ativo no ledger.
'use strict';

const assert = require('node:assert/strict');
const { iniciarPilhaReal } = require('./pilhaReal');
const { calcularHashDoVestigio } = require('../src/domain/hashVestigio');

const SENHA_INICIAL = 'senha-inicial-12';
const NOVA_SENHA = 'nova-senha-bem-forte';
const DESCRICAO = 'Pistola calibre .40 apreendida na rua das Mangueiras';
const LACRE = 'LAC-SEGREDO-77';
const LOCAL_DA_COLETA = 'Rua das Mangueiras, 120';
const DATA_HORA_DA_COLETA = '2026-10-01T10:00:00.000Z';
// Valores sintéticos (nada que pareça IMEI ou série reais) do tipo padrão dos testes, 'Aparelho celular'.
const ATRIBUTOS_DO_CELULAR = Object.freeze({ tipoAparelho: 'Smartphone', marca: 'Marca Sintética', imei1: 'IMEI-SINTETICO-0001' });

const comPilha = async (opcoes, corpo) => {
  const pilha = await iniciarPilhaReal(opcoes);
  try { await corpo(pilha); } finally { await pilha.fechar(); }
};

const PROCESSOS_DO_VINCULO_PADRAO = ['1', '2', '3', '4'];
const DOCUMENTO_DE_TESTE = Object.freeze({ tipo: 'PORTARIA', numero: '1/2026', nome: 'portaria.pdf', tamanho: 10, sha256: 'c'.repeat(64) });

/**
 * Concede, direto no banco em memória, o vínculo vigente do usuário aos procedimentos. Quem é sujeito a vínculo (Juiz, Delegado)
 * não enxerga nada sem ele; os testes do ciclo de custódia só querem o usuário operando, então vinculam por aqui. Os testes
 * das ROTAS de vínculo (vinculos.test.js) usam a API.
 */
async function vincularDiretamente(api, usuarioId, processos = PROCESSOS_DO_VINCULO_PADRAO) {
  for (const processoId of processos) {
    await api.banco.unidade.vinculos.inserir({
      intervenienteId: usuarioId, processoId, documento: DOCUMENTO_DE_TESTE, concedidoPorId: api.admin.id, concedidoEm: new Date(api.relogio.agora),
    });
  }
}

/** Cria o usuário pelo admin, troca a senha provisória e devolve o cookie já liberado. */
async function usuarioPronto(
  api, cookieAdmin, login, perfil, nome = 'Fulano de Tal', cargo = perfil === 'externo' ? 'JUIZ' : undefined, { vincular = true, instituicao } = {},
) {
  const criado = await api.chamar('POST', '/api/usuarios', { corpo: { nome, senha: SENHA_INICIAL, login, perfil, cargo, instituicao }, cookie: cookieAdmin });
  assert.equal(criado.status, 202, JSON.stringify(criado.corpo));
  if (vincular && (perfil === 'externo' || cargo === 'DELEGADO')) await vincularDiretamente(api, criado.corpo.usuario.id);
  await api.drenar();
  const cookie = await api.cookieDeEntrada(login, SENHA_INICIAL);
  const troca = await api.chamar('POST', '/api/sessao/senha', { corpo: { senhaAtual: SENHA_INICIAL, novaSenha: NOVA_SENHA }, cookie });
  assert.equal(troca.status, 202);
  await api.drenar();
  return cookie;
}

async function cenario(api, perfis = ['coletor']) {
  const cookieAdmin = await api.cookieDeEntrada();
  const cookies = { administrador: cookieAdmin };
  for (const perfil of perfis) cookies[perfil] = await usuarioPronto(api, cookieAdmin, `u-${perfil}`, perfil);
  return cookies;
}

const entradaDe = (extras = {}) => {
  const base = { processoId: '1', tipo: 'Aparelho celular', descricao: DESCRICAO, lacre: LACRE, localColeta: LOCAL_DA_COLETA, dataHoraColeta: DATA_HORA_DA_COLETA, anexo: null, atributos: { ...ATRIBUTOS_DO_CELULAR }, ...extras };
  return { ...base, hashVestigio: calcularHashDoVestigio({ ...base, anexoSha256: base.anexo?.sha256 }) };
};
const cadastrar = (api, cookie, entrada = entradaDe()) => api.chamar('POST', '/api/vestigios', { corpo: entrada, cookie });
const ativoNoLedger = async (api, assetRef) => JSON.parse(await api.ledger.avaliar('LerAtivo', assetRef));

module.exports = {
  vincularDiretamente, DOCUMENTO_DE_TESTE, PROCESSOS_DO_VINCULO_PADRAO, SENHA_INICIAL, NOVA_SENHA, ATRIBUTOS_DO_CELULAR, DESCRICAO, LACRE, LOCAL_DA_COLETA, DATA_HORA_DA_COLETA, comPilha, usuarioPronto, cenario, entradaDe, cadastrar, ativoNoLedger,
};
