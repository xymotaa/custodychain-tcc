// Autoria: Lucas Barros Mota (2026)
// Arquivo de credenciais da demonstração. É o ÚNICO lugar onde as senhas geradas existem: modo 0600, nunca em argumento de
// linha de comando, variável de ambiente, log ou stdout. Cada linha: login<TAB>papel<TAB>senha[<TAB>senha anterior].
// A "senha anterior" só existe enquanto uma troca de senha está em andamento: se o seeder cair no meio da rotação, a
// execução seguinte ainda consegue entrar com uma das duas.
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

const caminhoPadrao = () => path.join(os.homedir(), 'credenciais-demo.txt');

const gerarSenhaAleatoria = () => crypto.randomBytes(TAMANHO_DA_SENHA_EM_BYTES).toString('base64url');

function lerEntradas(caminho) {
  let texto;
  try {
    texto = fs.readFileSync(caminho, 'utf8');
  } catch (erro) {
    if (erro.code === 'ENOENT') return new Map();
    throw erro;
  }
  const entradas = new Map();
  for (const linha of texto.split('\n')) {
    if (linha.trim() === '' || linha.startsWith('#')) continue;
    const [login, papel, senha, anterior] = linha.split(SEPARADOR);
    if (login && senha) entradas.set(login, { papel, senha, ...(anterior ? { anterior } : {}) });
  }
  return entradas;
}

/** Grava por arquivo temporário 0600 + rename: nunca existe um instante com a senha legível por outros nem arquivo pela metade. */
function gravarEntradas(caminho, entradas) {
  const linhas = [...entradas].map(([login, { papel, senha, anterior }]) => [login, papel, senha, ...(anterior ? [anterior] : [])].join(SEPARADOR));
  const temporario = `${caminho}.${process.pid}.tmp`;
  fs.rmSync(temporario, { force: true }); // sobra de uma queda anterior: 'wx' abaixo recusa seguir um link ou reaproveitar o modo dele
  fs.writeFileSync(temporario, `${CABECALHO}\n${linhas.join('\n')}\n`, { mode: MODO_DO_ARQUIVO, flag: 'wx' });
  fs.renameSync(temporario, caminho);
  fs.chmodSync(caminho, MODO_DO_ARQUIVO);
}

/** Repositório em arquivo, com cache em memória e persistência a cada mudança. */
function criarArquivoDeCredenciais(caminho = caminhoPadrao()) {
  const entradas = lerEntradas(caminho);
  const persistir = () => gravarEntradas(caminho, entradas);
  if (entradas.size > 0) persistir(); // corrige o modo de um arquivo pré-existente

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
    /** Todas as senhas guardadas: os testes a usam para provar que nenhuma vazou para stdout ou log. */
    senhas: () => [...entradas.values()].flatMap(({ senha, anterior }) => [senha, ...(anterior ? [anterior] : [])]),
  };
}

module.exports = { criarArquivoDeCredenciais, gerarSenhaAleatoria, caminhoPadrao, TAMANHO_DA_SENHA_EM_BYTES };
