// Autoria: Lucas Barros Mota (2026)
'use strict';

const { requisicaoInvalida } = require('./erros');

const SENHA_MINIMA = 12;
const SENHA_MAXIMA = 200;
const PADRAO_LOGIN = /^[a-z0-9][a-z0-9._-]{2,59}$/;

/** Senha nova (criação/troca): mínimo de 12 caracteres. Não se aplica ao login (a senha digitada vale como veio). */
function exigirSenhaNova(senha) {
  if (typeof senha !== 'string' || senha.length < SENHA_MINIMA || senha.length > SENHA_MAXIMA || senha.trim().length === 0) {
    throw requisicaoInvalida(`A senha deve ter entre ${SENHA_MINIMA} e ${SENHA_MAXIMA} caracteres.`);
  }
}

function exigirLoginNovo(login) {
  if (typeof login !== 'string' || !PADRAO_LOGIN.test(login)) {
    throw requisicaoInvalida('O login deve ter 3 a 60 caracteres: letras minúsculas, números, ponto, hífen ou sublinhado.');
  }
}

module.exports = { SENHA_MINIMA, SENHA_MAXIMA, exigirSenhaNova, exigirLoginNovo };
