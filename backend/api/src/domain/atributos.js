// Autoria: Lucas Barros Mota (2026)
// Atributos específicos por tipo de vestígio (número de série, IMEI, placa, calibre...). O catálogo declarativo é
// backend/contracts/catalogo-de-atributos.json, espelhado no frontend (lib/domain/catalogo-de-atributos.js; um teste
// de paridade compara os dois). Aqui ficam a normalização e a validação AUTORITATIVAS: os valores normalizados vão ao
// MySQL e só o `atributosHash` (SHA-256 do JSON canônico deles) chega ao ledger (RN15/RNF17). O hashVestigio NÃO muda.
// Nenhuma mensagem de erro repete o VALOR informado, só o rótulo do campo (os valores são dado sensível).
'use strict';

const catalogo = require('../../../contracts/catalogo-de-atributos.json');
const { requisicaoInvalida } = require('./erros');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const TAMANHO_PADRAO_DO_TEXTO = 120;
const VALOR_MINIMO_PADRAO = 0;
const VALOR_MAXIMO_PADRAO = 1_000_000_000;
const PADRAO_CARACTERE_DE_CONTROLE = /[\u0000-\u001f\u007f]/;
const PADRAO_DECIMAL = /^(\d+)(?:[.,](\d+))?$/;
const TAMANHO_MAXIMO_DA_CHAVE_CITADA = 40;

const camposPorCategoria = new Map(catalogo.tipos.map((tipo) => [tipo.categoria, tipo.campos]));

const ehObjetoSimples = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const estaVazio = (valor) => valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');

/** Tipos fora do catálogo (ex.: os legados) não têm campos específicos. */
const camposDoTipo = (categoria) => camposPorCategoria.get(categoria) ?? [];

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

/** Decimal em texto com casas fixas ("12.50"): ponto flutuante não tem forma canônica estável (ver shared/c14n.cjs). */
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
 * Valida e normaliza os atributos de um tipo (campos aparados, vazios omitidos). Devolve `null` quando não sobra
 * nenhum atributo. Lança 400 listando TODOS os problemas, sempre pelo rótulo do campo e nunca pelo valor.
 * @param {string} categoria `tipo_vestigio.categoria`
 * @param {unknown} entrada
 */
function normalizarAtributos(categoria, entrada) {
  const informados = estaVazio(entrada) ? {} : entrada;
  if (!ehObjetoSimples(informados)) throw requisicaoInvalida('Atributos do vestígio inválidos.');

  const campos = camposDoTipo(categoria);
  const conhecidos = new Set(campos.map((campo) => campo.chave));
  const problemas = Object.keys(informados)
    .filter((chave) => !conhecidos.has(chave) && !estaVazio(informados[chave]))
    .map((chave) => `campo não aceito para este tipo: ${chave.slice(0, TAMANHO_MAXIMO_DA_CHAVE_CITADA)}`);

  const normalizados = {};
  for (const campo of campos) {
    const valor = informados[campo.chave];
    if (estaVazio(valor)) {
      if (campo.obrigatorio) problemas.push(`${campo.rotulo}: campo obrigatório`);
      continue;
    }
    const resultado = NORMALIZADORES[campo.tipo](campo, valor);
    if (resultado.erro) problemas.push(`${campo.rotulo}: ${resultado.erro}`);
    else normalizados[campo.chave] = resultado.valor;
  }
  if (problemas.length > 0) throw requisicaoInvalida(`Atributos do vestígio inválidos. ${problemas.join('; ')}.`);
  return Object.keys(normalizados).length > 0 ? normalizados : null;
}

/** Único derivado dos atributos que chega ao ledger (opcional no esquema do chaincode); `null` sem atributos. */
const hashDosAtributos = (atributos) => (atributos ? hashCanonico(atributos) : null);

module.exports = { camposDoTipo, normalizarAtributos, hashDosAtributos, catalogo };
