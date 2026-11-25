// Autoria: Lucas Barros Mota (2026)
// Atributos específicos por tipo de vestígio (arma: calibre e série; computador; celular: IMEI; veículo: placa...).
// O catálogo é gerado de backend/contracts/catalogo-de-atributos.json. Aqui ficam a validação e a normalização do
// formulário, com as MESMAS regras e mensagens de backend/api/src/domain/atributos.js (a API é a autoridade; um teste de
// paridade compara as duas). Os valores nunca entram no hashVestigio e, no ledger, só o hash deles é ancorado.
import { CATALOGO_DE_ATRIBUTOS } from './catalogo-de-atributos.js';

const TAMANHO_PADRAO_DO_TEXTO = 120;
const VALOR_MINIMO_PADRAO = 0;
const VALOR_MAXIMO_PADRAO = 1_000_000_000;
const PADRAO_CARACTERE_DE_CONTROLE = /[\u0000-\u001f\u007f]/;
const PADRAO_DECIMAL = /^(\d+)(?:[.,](\d+))?$/;
const PADRAO_INTEIRO = /^\d+$/;

/** Tipos oferecidos no formulário, na ordem do catálogo: `descricao` é o rótulo gravado em tipo_vestigio. */
export const TIPOS_DE_VESTIGIO = Object.freeze(CATALOGO_DE_ATRIBUTOS.tipos.map(({ categoria, descricao }) => ({ categoria, descricao })));

const tipoPorDescricao = new Map(CATALOGO_DE_ATRIBUTOS.tipos.map((tipo) => [tipo.descricao, tipo]));

/** Tipos fora do catálogo (ex.: legados criados antes dele) não têm campos específicos. */
export const camposDoTipo = (descricaoDoTipo) => tipoPorDescricao.get(descricaoDoTipo)?.campos ?? [];

const estaVazio = (valor) => valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');

function normalizarTexto(campo, valor) {
  if (typeof valor !== 'string') return { erro: 'informe um texto' };
  const texto = valor.trim();
  const limite = campo.tamanhoMaximo ?? TAMANHO_PADRAO_DO_TEXTO;
  if (texto.length > limite) return { erro: `use até ${limite} caracteres` };
  if (PADRAO_CARACTERE_DE_CONTROLE.test(texto)) return { erro: 'contém caracteres inválidos' };
  return { valor: campo.maiusculas ? texto.toUpperCase() : texto };
}

function normalizarNumero(campo, valor) {
  if (!Number.isSafeInteger(valor)) return { erro: 'informe um número inteiro' };
  const minimo = campo.valorMinimo ?? VALOR_MINIMO_PADRAO;
  const maximo = campo.valorMaximo ?? VALOR_MAXIMO_PADRAO;
  if (valor < minimo || valor > maximo) return { erro: `informe um valor entre ${minimo} e ${maximo}` };
  return { valor };
}

function normalizarDecimal(campo, valor) {
  const partes = typeof valor === 'string' ? PADRAO_DECIMAL.exec(valor.trim()) : null;
  const casas = campo.casasDecimais ?? 0;
  if (!partes || (partes[2] ?? '').length > casas) return { erro: `informe um valor com até ${casas} casas decimais` };
  const escalado = BigInt(partes[1] + (partes[2] ?? '').padEnd(casas, '0'));
  const limite = BigInt(campo.valorMaximo ?? VALOR_MAXIMO_PADRAO) * 10n ** BigInt(casas);
  if (escalado > limite) return { erro: `informe um valor de até ${campo.valorMaximo ?? VALOR_MAXIMO_PADRAO}` };
  const digitos = escalado.toString().padStart(casas + 1, '0');
  const inteiro = digitos.slice(0, digitos.length - casas);
  return { valor: casas === 0 ? inteiro : `${inteiro}.${digitos.slice(digitos.length - casas)}` };
}

function normalizarEscolha(campo, valor) {
  const escolhido = typeof valor === 'string' ? valor.trim() : null;
  return campo.opcoes.includes(escolhido) ? { valor: escolhido } : { erro: 'escolha uma das opções' };
}

const normalizarBooleano = (_campo, valor) => (typeof valor === 'boolean' ? { valor } : { erro: 'informe sim ou não' });

const NORMALIZADORES = Object.freeze({
  texto: normalizarTexto, numero: normalizarNumero, decimal: normalizarDecimal, escolha: normalizarEscolha, booleano: normalizarBooleano,
});

/**
 * Valida e normaliza os atributos já tipados (texto, inteiro, booleano) de um tipo. Devolve `atributos` (objeto sem os
 * vazios, ou null se nada sobrar) e `erros` por chave de campo (`{}` quando válido). Campos que o tipo não conhece
 * entram em `erros` pela própria chave.
 */
export function normalizarAtributos(descricaoDoTipo, entrada) {
  const campos = camposDoTipo(descricaoDoTipo);
  const informados = entrada ?? {};
  const conhecidos = new Set(campos.map((campo) => campo.chave));
  const erros = {};
  for (const chave of Object.keys(informados)) {
    if (!conhecidos.has(chave) && !estaVazio(informados[chave])) erros[chave] = 'Campo não aceito para este tipo.';
  }
  const atributos = {};
  for (const campo of campos) {
    const valor = informados[campo.chave];
    if (estaVazio(valor)) {
      if (campo.obrigatorio) erros[campo.chave] = 'Campo obrigatório.';
      continue;
    }
    const resultado = NORMALIZADORES[campo.tipo](campo, valor);
    if (resultado.erro) erros[campo.chave] = `${resultado.erro.charAt(0).toUpperCase()}${resultado.erro.slice(1)}.`;
    else atributos[campo.chave] = resultado.valor;
  }
  return { atributos: Object.keys(atributos).length > 0 ? atributos : null, erros };
}

/**
 * O formulário guarda tudo como texto (campo vazio = ''): converte para o valor tipado do campo antes de validar.
 * Número digitado errado vira o próprio texto, que `normalizarAtributos` recusa com a mensagem do campo.
 */
export function converterEntradasDoFormulario(descricaoDoTipo, entradas) {
  const tipado = {};
  for (const campo of camposDoTipo(descricaoDoTipo)) {
    const digitado = entradas[campo.chave];
    if (estaVazio(digitado)) continue;
    if (campo.tipo === 'numero') tipado[campo.chave] = PADRAO_INTEIRO.test(digitado.trim()) ? Number(digitado.trim()) : digitado;
    else if (campo.tipo === 'booleano') tipado[campo.chave] = digitado === 'sim' ? true : digitado === 'nao' ? false : digitado;
    else tipado[campo.chave] = digitado;
  }
  return tipado;
}

/** Valida o que o formulário digitou: `{ atributos, erros }` (as mensagens são por chave de campo). */
export const validarEntradasDoFormulario = (descricaoDoTipo, entradas) =>
  normalizarAtributos(descricaoDoTipo, converterEntradasDoFormulario(descricaoDoTipo, entradas));

function textoDoValor(campo, valor) {
  if (campo.tipo === 'booleano') return valor ? 'Sim' : 'Não';
  if (campo.tipo === 'decimal') return String(valor).replace('.', ',');
  return String(valor);
}

/** Pares rótulo/valor, na ordem do catálogo, só dos atributos preenchidos (exibição compacta nas telas). */
export function listarAtributos(descricaoDoTipo, atributos) {
  if (!atributos) return [];
  return camposDoTipo(descricaoDoTipo)
    .filter((campo) => atributos[campo.chave] !== undefined && atributos[campo.chave] !== null)
    .map((campo) => ({ chave: campo.chave, rotulo: campo.rotulo, valor: textoDoValor(campo, atributos[campo.chave]) }));
}
