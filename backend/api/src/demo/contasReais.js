// Autoria: Lucas Barros Mota (2026)
// Contas REAIS (autor, coautor e orientadores): as únicas contas não fictícias que o seeder cria. Este módulo lê e valida o
// arquivo JSON da opção --reais ANTES de qualquer chamada à API. O arquivo tem nomes de pessoas e deve ficar FORA do repositório.
// As mensagens de erro citam a posição da entrada, nunca o conteúdo: nenhum nome real chega a log ou stdout.
'use strict';

const fs = require('node:fs');
const { exigirLoginNovo } = require('../domain/senha');
const { cargoParaPerfil } = require('../domain/cargos');
const { perfilParaFrontend } = require('../domain/perfis');
const { sujeitoAVinculo } = require('../domain/escopoDeAcesso');
const { LIMITE_NOME } = require('../application/usuarios');

const PREFIXO_DAS_CONTAS_FICTICIAS = 'demo.';
const PERFIL_PADRAO = 'ADMIN';
// O nome vai ao arquivo de credenciais, que separa colunas por tabulação e registros por linha.
const CARACTERE_DE_CONTROLE = /[\u0000-\u001f\u007f]/;
const CAMPOS_ACEITOS = new Set(['login', 'nome', 'perfil', 'cargo']);

/** Perfil escrito no arquivo -> código do perfil no banco (CENTRAL é o perfil CUSTODIA). */
const PERFIL_DO_ARQUIVO_PARA_O_BANCO = Object.freeze({
  ADMIN: 'ADMIN', CENTRAL: 'CUSTODIA', PERITO: 'PERITO', COLETOR: 'COLETOR', EXTERNO: 'EXTERNO',
});

/** O arquivo de contas reais é inválido; `problemas` já vem sem nenhum conteúdo do arquivo. */
class ErroNoArquivoDeContasReais extends Error {
  constructor(problemas) {
    super(`Arquivo de contas reais inválido:\n${problemas.map((problema) => `  - ${problema}`).join('\n')}`);
    this.name = 'ErroNoArquivoDeContasReais';
    this.problemas = problemas;
  }
}

const eTextoPreenchido = (valor) => typeof valor === 'string' && valor.trim().length > 0;

/** Problemas de uma entrada (lista vazia se válida) e, quando válida, a conta normalizada. */
function validarEntrada(entrada) {
  if (entrada === null || typeof entrada !== 'object' || Array.isArray(entrada)) return { problemas: ['não é um objeto {login, nome, perfil?, cargo?}'] };
  const problemas = [];
  if (Object.keys(entrada).some((campo) => !CAMPOS_ACEITOS.has(campo))) problemas.push('tem campos além de login, nome, perfil e cargo');

  const { login, nome, cargo } = entrada;
  try {
    exigirLoginNovo(login);
    if (login.startsWith(PREFIXO_DAS_CONTAS_FICTICIAS)) problemas.push(`o login não pode começar com "${PREFIXO_DAS_CONTAS_FICTICIAS}" (reservado às contas fictícias)`);
  } catch (erro) {
    problemas.push(erro.message);
  }
  if (!eTextoPreenchido(nome) || nome.length > LIMITE_NOME) problemas.push(`o nome deve ter de 1 a ${LIMITE_NOME} caracteres`);
  else if (CARACTERE_DE_CONTROLE.test(nome)) problemas.push('o nome não pode ter tabulação nem quebra de linha');

  const perfilDoArquivo = entrada.perfil === undefined ? PERFIL_PADRAO : String(entrada.perfil).toUpperCase();
  const perfilCodigo = PERFIL_DO_ARQUIVO_PARA_O_BANCO[perfilDoArquivo];
  if (!perfilCodigo) {
    problemas.push(`perfil inválido (aceitos: ${Object.keys(PERFIL_DO_ARQUIVO_PARA_O_BANCO).join(', ')})`);
    return { problemas };
  }
  const { cargo: cargoValido, erro } = cargoParaPerfil(perfilCodigo, cargo, undefined);
  if (erro) problemas.push(erro);
  if (problemas.length > 0) return { problemas };
  return {
    problemas,
    conta: {
      login, nome: nome.trim(), perfilDoArquivo, perfil: perfilParaFrontend(perfilCodigo), cargo: cargoValido,
      precisaDeVinculo: sujeitoAVinculo({ perfilCodigo, cargo: cargoValido }),
    },
  };
}

/** @returns {Array<object>} contas normalizadas; lança ErroNoArquivoDeContasReais com TODOS os problemas encontrados. */
function validarContasReais(lista) {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErroNoArquivoDeContasReais(['esperada uma lista não vazia de {login, nome, perfil?, cargo?}']);
  const problemas = [];
  const contas = [];
  const posicaoPorLogin = new Map();
  lista.forEach((entrada, indice) => {
    const posicao = indice + 1;
    const resultado = validarEntrada(entrada);
    resultado.problemas.forEach((problema) => problemas.push(`entrada ${posicao}: ${problema}`));
    if (!resultado.conta) return;
    const anterior = posicaoPorLogin.get(resultado.conta.login);
    if (anterior) problemas.push(`entrada ${posicao}: login repetido (já usado na entrada ${anterior})`);
    posicaoPorLogin.set(resultado.conta.login, posicao);
    contas.push(resultado.conta);
  });
  if (problemas.length > 0) throw new ErroNoArquivoDeContasReais(problemas);
  return contas;
}

/** Lê e valida o arquivo. Nunca ecoa o conteúdo: um JSON malformado só diz que é malformado. */
function lerContasReais(caminho) {
  let texto;
  try {
    texto = fs.readFileSync(caminho, 'utf8');
  } catch (erro) {
    throw new ErroNoArquivoDeContasReais([`não foi possível ler o arquivo (${erro.code ?? 'erro de leitura'})`]);
  }
  let lista;
  try {
    lista = JSON.parse(texto);
  } catch {
    throw new ErroNoArquivoDeContasReais(['o arquivo não é um JSON válido']);
  }
  return validarContasReais(lista);
}

module.exports = { lerContasReais, validarContasReais, ErroNoArquivoDeContasReais };
