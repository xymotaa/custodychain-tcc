// Autoria: Lucas Barros Mota (2026)
// R-08: número do procedimento digitado no cadastro do vestígio. Espelho de backend/api/src/domain/procedimento.js; os dois lados rodam os
// vetores de backend/contracts/procedimento-numero-vectors.json (procedimento.test.js).
//   - Forma básica: NFC, sem espaços nas pontas, espaços internos juntados num só, em maiúsculas.
//   - O número é LIVRE em todos os tipos: letras A-Z, dígitos, espaço, ponto, barra e hífen, começando por letra ou dígito, de 3 a 40
//     caracteres e com ao menos um dígito.
//   - Só dígitos, pontos, hífens e espaços com exatamente 20 dígitos é número CNJ: vira a forma canônica NNNNNNN-DD.AAAA.J.TR.OOOO
//     (em qualquer tipo). O dígito verificador CNJ que não confere é só AVISO (o número é aceito), nunca bloqueio.

export const AVISOS_DO_NUMERO = Object.freeze({ CNJ_DIGITO_VERIFICADOR: 'CNJ_DIGITO_VERIFICADOR' });
export const TAMANHO_DO_NUMERO = Object.freeze({ minimo: 3, maximo: 40 });
export const LIMITE_DO_NOME_DA_OPERACAO = 120;

/** Mensagens dos avisos (a API devolve só o código). */
export const MENSAGEM_DO_AVISO = Object.freeze({
  [AVISOS_DO_NUMERO.CNJ_DIGITO_VERIFICADOR]: 'Confira o número: os dígitos verificadores do CNJ não conferem.',
});

const DIGITOS_DO_CNJ = 20;
const PADRAO_DO_NUMERO = /^[A-Z0-9][A-Z0-9 ./-]*$/;
const PADRAO_SO_DIGITOS_E_SEPARADORES = /^[0-9 .-]+$/;
const TEM_DIGITO = /[0-9]/;

/** Forma básica do número digitado; texto que não é string vira ''. */
export function normalizarNumeroDoProcedimento(texto) {
  if (typeof texto !== 'string') return '';
  return texto.normalize('NFC').trim().replace(/\s+/g, ' ').toUpperCase();
}

/** A forma canônica CNJ quando a forma básica é um número CNJ (só dígitos e separadores, 20 dígitos); senão null. */
export function formaCanonicaCnj(basico) {
  if (!PADRAO_SO_DIGITOS_E_SEPARADORES.test(basico)) return null;
  const digitos = basico.replace(/[^0-9]/g, '');
  if (digitos.length !== DIGITOS_DO_CNJ) return null;
  return `${digitos.slice(0, 7)}-${digitos.slice(7, 9)}.${digitos.slice(9, 13)}.${digitos.slice(13, 14)}.${digitos.slice(14, 16)}.${digitos.slice(16, 20)}`;
}

/** Resolução CNJ 65/2008: NNNNNNN AAAA J TR OOOO DD, lido como inteiro, deixa resto 1 na divisão por 97. */
export function digitoVerificadorCnjConfere(cnj) {
  const digitos = cnj.replace(/[^0-9]/g, '');
  return BigInt(digitos.slice(0, 7) + digitos.slice(9) + digitos.slice(7, 9)) % 97n === 1n;
}

const formatoDoNumeroValido = (numero) => numero.length >= TAMANHO_DO_NUMERO.minimo && numero.length <= TAMANHO_DO_NUMERO.maximo
  && PADRAO_DO_NUMERO.test(numero) && TEM_DIGITO.test(numero);

/**
 * O número como será gravado (`numero`: a forma canônica CNJ, quando houver, ou a básica), as chaves de busca do existente (sem
 * repetição, sem vazio), se o formato vale para criar um procedimento novo e os avisos (ex.: dígito verificador CNJ que não confere).
 */
export function interpretarNumeroDoProcedimento(texto) {
  const basico = normalizarNumeroDoProcedimento(texto);
  const cnj = formaCanonicaCnj(basico);
  const numero = cnj ?? basico;
  return {
    numero,
    chavesDeBusca: [...new Set([basico, numero])].filter(Boolean),
    formatoValido: formatoDoNumeroValido(numero),
    avisos: cnj && !digitoVerificadorCnjConfere(cnj) ? [AVISOS_DO_NUMERO.CNJ_DIGITO_VERIFICADOR] : [],
  };
}

/** Nome da operação opcional: aparado; vazio (ou ausente) vira null. Texto que não é string devolve undefined (inválido). */
export function normalizarNomeDaOperacao(texto) {
  if (texto === undefined || texto === null) return null;
  if (typeof texto !== 'string') return undefined;
  return texto.trim() || null;
}
