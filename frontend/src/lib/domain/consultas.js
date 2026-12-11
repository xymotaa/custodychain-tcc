// Autoria: Lucas Barros Mota (2026)
// Constantes das consultas paginadas. Espelho de backend/contracts/consultas.json (contrato congelado no SPEC de 09/12/2026,
// seção B): o teste de paridade (consultas.paridade.test.js) compara estas constantes com o arquivo.
import { ESTADOS } from './estados.js';

export const CONSULTAS = Object.freeze({
  paginacao: Object.freeze({ paginaMinima: 1, paginaMaxima: 100000, limitePadrao: 20, limiteMinimo: 1, limiteMaximo: 100 }),
  textoMaximo: 80,
  rotulo: Object.freeze({ padraoExato: '^RE-\\d{4}-\\d{4,}$', semDiferenciarMaiusculas: true }),
  vestigios: Object.freeze({
    ordenarPor: Object.freeze(['cadastro', 'rotulo', 'estado', 'tipo', 'procedimento', 'coleta']),
    ordenarPorPadrao: 'cadastro',
    direcao: Object.freeze(['asc', 'desc']),
    direcaoPadrao: 'asc',
    desempate: 'v.id',
    parametros: Object.freeze(['pagina', 'limite', 'ordenarPor', 'direcao', 'rotulo', 'procedimento', 'processoId', 'estado', 'categoria', 'hash',
      'responsavel', 'lacre', 'coletaDe', 'coletaAte', 'custodiante', 'transitoPara', 'destinacao', 'comprometida']),
    custodiante: Object.freeze(['eu']),
    transitoPara: Object.freeze(['eu']),
    destinacao: Object.freeze(['DETERMINADA', 'NENHUMA']),
    comprometida: Object.freeze(['1']),
  }),
  arquivo: Object.freeze({
    ordenarPor: Object.freeze(['cadastro', 'rotulo', 'tipo', 'procedimento', 'coleta']),
    parametros: Object.freeze(['pagina', 'limite', 'ordenarPor', 'direcao', 'rotulo', 'procedimento', 'hash', 'responsavel', 'categoria', 'lacre', 'coletaDe', 'coletaAte']),
    estadoFixo: ESTADOS.ARMAZENADO,
    ordenarPorPadrao: 'cadastro',
    direcaoPadrao: 'desc',
  }),
  movimentacoes: Object.freeze({
    parametros: Object.freeze(['pagina', 'limite', 'rotulo']),
    tipos: Object.freeze(['transferir', 'receber', 'recusar']),
    eventos: Object.freeze(['REMESSA_CRIAR', 'REMESSA_RECEBER', 'REMESSA_RECUSAR']),
  }),
  processos: Object.freeze({
    parametros: Object.freeze(['pagina', 'limite', 'texto', 'tipo']),
    tipos: Object.freeze(['INQUERITO', 'PROCESSO', 'PIC', 'NOTICIA_DE_FATO']),
  }),
  usuarios: Object.freeze({
    parametros: Object.freeze(['pagina', 'limite', 'texto', 'perfil', 'cargo', 'instituicao', 'situacao']),
    situacoes: Object.freeze(['GERADO', 'ATIVO', 'REVOGADO']),
    cargos: Object.freeze(['JUIZ', 'MINISTERIO_PUBLICO', 'ADVOGADO', 'DELEGADO']),
    instituicoes: Object.freeze(['OAB', 'DPE']),
  }),
  meusVinculos: Object.freeze({ situacoes: Object.freeze(['VIGENTE', 'VENCIDO']) }),
  procedimento: Object.freeze({ formato: 'numero · tipo', separador: ' · ' }),
});

export const ESTADOS_CONHECIDOS = Object.freeze(Object.values(ESTADOS));

const padraoDoRotuloExato = new RegExp(CONSULTAS.rotulo.padraoExato, 'i');

/** D-1: texto no formato do RE completo = busca exata; qualquer outro = trecho em RE e RC. */
export const ehRotuloExato = (texto) => padraoDoRotuloExato.test(String(texto ?? '').trim());

const vazio = (valor) => valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '') || (Array.isArray(valor) && valor.length === 0);

/**
 * Filtros de uma tela -> parâmetros de consulta: só os preenchidos, como texto aparado, e só os nomes que o contrato do
 * endpoint conhece (um nome desconhecido é erro de programação e falha na hora). Lista vira "a,b"; `true` vira "1".
 * @param {readonly string[]} permitidos
 * @param {Record<string, unknown>} filtros
 * @returns {Record<string, string>}
 */
export function normalizarFiltros(permitidos, filtros = {}) {
  const parametros = {};
  for (const [nome, valor] of Object.entries(filtros)) {
    if (!permitidos.includes(nome)) throw new Error(`Parâmetro de consulta desconhecido: ${nome}.`);
    if (vazio(valor)) continue;
    if (valor === false) continue;
    parametros[nome] = Array.isArray(valor) ? valor.join(',') : valor === true ? '1' : String(valor).trim();
  }
  return parametros;
}
