// Autoria: Lucas Barros Mota (2026)
// Leitura e validação dos parâmetros de consulta (query string) das listagens paginadas. Tudo o que chega é texto do cliente: o que não
// cabe no contrato vira 400 REQUISICAO_INVALIDA dizendo o parâmetro; parâmetro ausente ou vazio vale "sem filtro". Os valores devolvidos já
// estão normalizados (instantes em Date, "eu" resolvido pela sessão) e só então chegam ao repositório, que os liga como parâmetros do SQL.
'use strict';

const { requisicaoInvalida } = require('../domain/erros');
const { PADRAO_ID, PADRAO_SHA256 } = require('./precondicoes');
const {
  PAGINACAO, TEXTO_MAXIMO, ESTADOS, DIRECOES, VALOR_EU, VESTIGIOS,
} = require('../domain/consultas');

const PADRAO_INSTANTE_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const PADRAO_INTEIRO = /^[0-9]{1,6}$/;

const parametroInvalido = (nome) => requisicaoInvalida(`Parâmetro inválido: ${nome}.`);
const estaAusente = (valor) => valor === undefined || valor === '';

/** Texto opcional (até TEXTO_MAXIMO caracteres); ausente ou só espaços vira null. */
function lerTexto(valor, nome) {
  if (estaAusente(valor)) return null;
  if (typeof valor !== 'string' || valor.length > TEXTO_MAXIMO) throw parametroInvalido(nome);
  return valor.trim() || null;
}

function lerInteiro(valor, { padrao, minimo, maximo }, nome) {
  if (estaAusente(valor)) return padrao;
  const numero = typeof valor === 'string' && PADRAO_INTEIRO.test(valor) ? Number(valor) : NaN;
  if (!Number.isInteger(numero) || numero < minimo || numero > maximo) throw parametroInvalido(nome);
  return numero;
}

/** Um valor da lista fechada (ou null se ausente). */
function lerEscolha(valor, permitidos, nome) {
  if (estaAusente(valor)) return null;
  if (typeof valor !== 'string' || !permitidos.includes(valor)) throw parametroInvalido(nome);
  return valor;
}

/** ISO 8601 em UTC (sufixo Z), data real. */
function lerInstante(valor, nome) {
  if (estaAusente(valor)) return null;
  if (typeof valor !== 'string' || !PADRAO_INSTANTE_UTC.test(valor)) throw parametroInvalido(nome);
  const instante = new Date(valor);
  if (Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== valor.slice(0, 10)) throw parametroInvalido(nome);
  return instante;
}

/** `pagina`, `limite` e o deslocamento (OFFSET) correspondente. */
function lerPaginacao(query) {
  const pagina = lerInteiro(query.pagina, { padrao: PAGINACAO.paginaMinima, minimo: PAGINACAO.paginaMinima, maximo: PAGINACAO.paginaMaxima }, 'pagina');
  const limite = lerInteiro(query.limite, { padrao: PAGINACAO.limitePadrao, minimo: PAGINACAO.limiteMinimo, maximo: PAGINACAO.limiteMaximo }, 'limite');
  return { pagina, limite, deslocamento: (pagina - 1) * limite };
}

/** `{ campo, direcao }`; ausentes valem o padrão da consulta (o desempate por v.id é do repositório). */
function lerOrdenacao(query, { ordenarPor, ordenarPorPadrao, direcaoPadrao }) {
  return {
    campo: lerEscolha(query.ordenarPor, ordenarPor, 'ordenarPor') ?? ordenarPorPadrao,
    direcao: lerEscolha(query.direcao, DIRECOES, 'direcao') ?? direcaoPadrao,
  };
}

const TAMANHO_DA_LISTA_COMPLETA_DE_ESTADOS = ESTADOS.join(',').length;

/** Lista de estados separada por vírgula, cada um um dos 9 estados do vestígio (o limite de tamanho é o da lista com todos eles). */
function lerEstados(valor) {
  if (estaAusente(valor)) return null;
  if (typeof valor !== 'string' || valor.length > TAMANHO_DA_LISTA_COMPLETA_DE_ESTADOS) throw parametroInvalido('estado');
  const estados = [...new Set(valor.split(',').map((estado) => estado.trim()))];
  if (estados.some((estado) => !ESTADOS.includes(estado))) throw parametroInvalido('estado');
  return estados;
}

/** O servidor resolve "eu" pela sessão; nunca aceita o identificador de outro usuário. */
function lerEu(valor, nome, ator) {
  return lerEscolha(valor, [VALOR_EU], nome) === null ? null : ator.id;
}

/**
 * Leitores dos filtros de vestígio, por nome de parâmetro. Cada um devolve o que entra em `filtros` (ou nada). `categorias` são os códigos
 * válidos do banco; `ator` resolve "eu".
 */
const LEITORES_DE_FILTRO = {
  rotulo: (valor) => ({ rotulo: lerTexto(valor, 'rotulo') }),
  procedimento: (valor) => ({ procedimento: lerTexto(valor, 'procedimento') }),
  processoId: (valor) => {
    if (estaAusente(valor)) return {};
    if (typeof valor !== 'string' || !PADRAO_ID.test(valor)) throw parametroInvalido('processoId');
    return { processoId: valor };
  },
  estado: (valor) => ({ estados: lerEstados(valor) }),
  categoria: (valor, { categorias }) => {
    const codigo = lerTexto(valor, 'categoria');
    if (codigo !== null && !categorias.includes(codigo)) throw parametroInvalido('categoria');
    return { categoria: codigo };
  },
  hash: (valor) => {
    const hash = lerTexto(valor, 'hash')?.toLowerCase() ?? null;
    if (hash !== null && !PADRAO_SHA256.test(hash)) throw requisicaoInvalida('O hash deve ter 64 caracteres hexadecimais (SHA-256).');
    return { hash };
  },
  responsavel: (valor) => ({ responsavel: lerTexto(valor, 'responsavel') }),
  lacre: (valor) => ({ lacre: lerTexto(valor, 'lacre') }),
  coletaDe: (valor) => ({ coletaDe: lerInstante(valor, 'coletaDe') }),
  coletaAte: (valor) => ({ coletaAte: lerInstante(valor, 'coletaAte') }),
  custodiante: (valor, { ator }) => ({ custodianteId: lerEu(valor, 'custodiante', ator) }),
  transitoPara: (valor, { ator }) => ({ transitoParaId: lerEu(valor, 'transitoPara', ator) }),
  destinacao: (valor) => ({ destinacao: lerEscolha(valor, VESTIGIOS.destinacao, 'destinacao') }),
  comprometida: (valor) => ({ comprometida: lerEscolha(valor, VESTIGIOS.comprometida, 'comprometida') !== null }),
};

/** Filtros normalizados dos parâmetros de `nomesAceitos` presentes na consulta (os demais parâmetros são ignorados). */
function lerFiltrosDeVestigio(query, nomesAceitos, contexto) {
  const filtros = {};
  for (const nome of nomesAceitos) {
    const leitor = LEITORES_DE_FILTRO[nome];
    if (!leitor) continue; // paginação e ordenação têm leitura própria
    for (const [chave, valor] of Object.entries(leitor(query[nome], contexto))) {
      if (valor !== null && valor !== undefined && valor !== false) filtros[chave] = valor;
    }
  }
  return filtros;
}

module.exports = {
  lerTexto, lerInteiro, lerEscolha, lerInstante, lerPaginacao, lerOrdenacao, lerFiltrosDeVestigio, parametroInvalido,
};
