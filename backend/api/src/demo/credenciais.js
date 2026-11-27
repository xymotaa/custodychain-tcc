// Autoria: Lucas Barros Mota (2026)
// Arquivo de credenciais da demonstração. É o ÚNICO lugar onde as senhas geradas existem: modo 0600, nunca em argumento de
// linha de comando, variável de ambiente, log ou stdout. Cada linha: login<TAB>papel<TAB>senha[<TAB>senha anterior].
// A "senha anterior" só existe enquanto uma troca de senha está em andamento: se o seeder cair no meio da rotação, a
// execução seguinte ainda consegue entrar com uma das duas.
// Seção separada "contas reais" (opção --reais): login<TAB>perfil<TAB>nome<TAB>senha PROVISÓRIA. O seeder nunca conclui a troca
// dessas contas: cada pessoa define a própria senha no primeiro acesso, então a senha definitiva jamais passa por aqui.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TAMANHO_DA_SENHA_EM_BYTES = 18; // 24 caracteres em base64url (a API exige no mínimo 12)
const MODO_DO_ARQUIVO = 0o600;
const SEPARADOR = '\t';
const CABECALHO = [
  '# CustodyChain: credenciais de DEMONSTRAÇÃO (dados 100% sintéticos). Arquivo gerado pelo seeder, modo 0600.',
  '# Troque as senhas antes de qualquer uso além da demonstração. Colunas: login, papel, senha, [senha anterior].',
].join('\n');

const MARCADOR_DA_SECAO_REAL = '# == CONTAS REAIS: senha PROVISÓRIA (a pessoa a troca no primeiro acesso; o seeder não a altera). Colunas: login, perfil, nome, senha provisória. ==';

const caminhoPadrao = () => path.join(os.homedir(), 'credenciais-demo.txt');

const gerarSenhaAleatoria = () => crypto.randomBytes(TAMANHO_DA_SENHA_EM_BYTES).toString('base64url');

function lerEntradas(caminho) {
  const entradas = new Map();
  const provisorias = new Map();
  let texto;
  try {
    texto = fs.readFileSync(caminho, 'utf8');
  } catch (erro) {
    if (erro.code === 'ENOENT') return { entradas, provisorias };
    throw erro;
  }
  let naSecaoReal = false;
  for (const linha of texto.split('\n')) {
    if (linha === MARCADOR_DA_SECAO_REAL) naSecaoReal = true;
    if (linha.trim() === '' || linha.startsWith('#')) continue;
    const campos = linha.split(SEPARADOR);
    if (naSecaoReal) {
      const [login, perfil, nome, senha] = campos;
      if (login && senha) provisorias.set(login, { perfil, nome, senha });
    } else {
      const [login, papel, senha, anterior] = campos;
      if (login && senha) entradas.set(login, { papel, senha, ...(anterior ? { anterior } : {}) });
    }
  }
  return { entradas, provisorias };
}

/** Grava por arquivo temporário 0600 + rename: nunca existe um instante com a senha legível por outros nem arquivo pela metade. */
function gravarEntradas(caminho, entradas, provisorias) {
  const linhas = [...entradas].map(([login, { papel, senha, anterior }]) => [login, papel, senha, ...(anterior ? [anterior] : [])].join(SEPARADOR));
  const linhasReais = [...provisorias].map(([login, { perfil, nome, senha }]) => [login, perfil, nome, senha].join(SEPARADOR));
  const secaoReal = linhasReais.length > 0 ? `\n${MARCADOR_DA_SECAO_REAL}\n${linhasReais.join('\n')}\n` : '';
  const temporario = `${caminho}.${process.pid}.tmp`;
  fs.rmSync(temporario, { force: true }); // sobra de uma queda anterior: 'wx' abaixo recusa seguir um link ou reaproveitar o modo dele
  fs.writeFileSync(temporario, `${CABECALHO}\n${linhas.join('\n')}\n${secaoReal}`, { mode: MODO_DO_ARQUIVO, flag: 'wx' });
  fs.renameSync(temporario, caminho);
  fs.chmodSync(caminho, MODO_DO_ARQUIVO);
}

/** Repositório em arquivo, com cache em memória e persistência a cada mudança. */
function criarArquivoDeCredenciais(caminho = caminhoPadrao()) {
  const { entradas, provisorias } = lerEntradas(caminho);
  const persistir = () => gravarEntradas(caminho, entradas, provisorias);
  if (entradas.size + provisorias.size > 0) persistir(); // corrige o modo de um arquivo pré-existente

  return {
    caminho,
    obter: (login) => entradas.get(login) ?? null,
    definir(login, entrada) {
      entradas.set(login, entrada);
      persistir();
    },
    remover(login) {
      entradas.delete(login);
      persistir();
    },
    logins: () => [...entradas.keys()],
    /** Conta real: `{ perfil, nome, senha }` com a senha PROVISÓRIA, ou null. */
    obterProvisoria: (login) => provisorias.get(login) ?? null,
    definirProvisoria(login, entrada) {
      provisorias.set(login, entrada);
      persistir();
    },
    removerProvisoria(login) {
      provisorias.delete(login);
      persistir();
    },
    /** Todas as senhas guardadas (inclusive as provisórias): os testes a usam para provar que nenhuma vazou para stdout ou log. */
    senhas: () => [
      ...[...entradas.values()].flatMap(({ senha, anterior }) => [senha, ...(anterior ? [anterior] : [])]),
      ...[...provisorias.values()].map(({ senha }) => senha),
    ],
  };
}

module.exports = { criarArquivoDeCredenciais, gerarSenhaAleatoria, caminhoPadrao, TAMANHO_DA_SENHA_EM_BYTES };
