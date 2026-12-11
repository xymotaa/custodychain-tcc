// Autoria: Lucas Barros Mota (2026)
// Constantes das consultas paginadas (listagem de vestígios, Arquivo, movimentações, procedimentos, usuários, Painel). A fonte do contrato
// é backend/contracts/consultas.json; um teste (test/paridade-consultas.test.js) compara estas constantes com ele, e o frontend faz o mesmo.
'use strict';

const { ESTADOS_DO_VESTIGIO } = require('./estadosDoVestigio');
const { EVENTOS } = require('./tiposDeOperacao');

const PAGINACAO = Object.freeze({ paginaMinima: 1, paginaMaxima: 100_000, limitePadrao: 20, limiteMinimo: 1, limiteMaximo: 100 });
const TEXTO_MAXIMO = 80;

/** Texto com este formato é busca EXATA do RE (pelo índice único); qualquer outro é busca por trecho em RE e RC. */
const PADRAO_DE_ROTULO_EXATO = /^RE-\d{4}-\d{4,}$/i;

const ESTADOS = Object.freeze(Object.values(ESTADOS_DO_VESTIGIO));
const DIRECOES = Object.freeze(['asc', 'desc']);
const VALOR_EU = 'eu';

const VESTIGIOS = Object.freeze({
  ordenarPor: Object.freeze(['cadastro', 'rotulo', 'estado', 'tipo', 'procedimento', 'coleta']),
  ordenarPorPadrao: 'cadastro',
  direcaoPadrao: 'asc',
  parametros: Object.freeze([
    'pagina', 'limite', 'ordenarPor', 'direcao', 'rotulo', 'procedimento', 'processoId', 'estado', 'categoria', 'hash', 'responsavel', 'lacre',
    'coletaDe', 'coletaAte', 'custodiante', 'transitoPara', 'destinacao', 'comprometida',
  ]),
  destinacao: Object.freeze(['DETERMINADA', 'NENHUMA']),
  comprometida: Object.freeze(['1']),
});

/** O Arquivo mostra o mais recente primeiro (comportamento anterior à paginação por contrato). */
const ARQUIVO = Object.freeze({
  ordenarPor: Object.freeze(['cadastro', 'rotulo', 'tipo', 'procedimento', 'coleta']),
  ordenarPorPadrao: 'cadastro',
  direcaoPadrao: 'desc',
  parametros: Object.freeze(['pagina', 'limite', 'ordenarPor', 'direcao', 'rotulo', 'procedimento', 'hash', 'responsavel', 'categoria', 'lacre', 'coletaDe', 'coletaAte']),
  estadoFixo: ESTADOS_DO_VESTIGIO.ARMAZENADO,
});

const MOVIMENTACOES = Object.freeze({
  parametros: Object.freeze(['pagina', 'limite', 'rotulo']),
  tipos: Object.freeze(['transferir', 'receber', 'recusar']),
  /** Nomes dos eventos da outbox (registro_ledger.evento_nome) que viram linhas da consulta de movimentações. */
  eventos: Object.freeze([EVENTOS.VESTIGIO_REMESSA_CRIAR, EVENTOS.VESTIGIO_REMESSA_RECEBER, EVENTOS.VESTIGIO_REMESSA_RECUSAR]),
});

const TIPOS_DE_PROCEDIMENTO_DA_CONSULTA = Object.freeze(['INQUERITO', 'PROCESSO', 'PIC', 'NOTICIA_DE_FATO']);
const PROCESSOS = Object.freeze({ parametros: Object.freeze(['pagina', 'limite', 'texto', 'tipo']), tipos: TIPOS_DE_PROCEDIMENTO_DA_CONSULTA });

const USUARIOS = Object.freeze({
  parametros: Object.freeze(['pagina', 'limite', 'texto', 'perfil', 'cargo', 'instituicao', 'situacao']),
  situacoes: Object.freeze(['GERADO', 'ATIVO', 'REVOGADO']),
});

const SITUACOES_DO_VINCULO = Object.freeze({ VIGENTE: 'VIGENTE', VENCIDO: 'VENCIDO' });

const ENTIDADES_DE_AUDITORIA = Object.freeze({
  vestigios: 'vestigios', arquivo: 'arquivo', processos: 'processos', movimentacoes: 'movimentacoes', painel: 'painel', vinculos: 'vinculos',
});

module.exports = {
  PAGINACAO, TEXTO_MAXIMO, PADRAO_DE_ROTULO_EXATO, ESTADOS, DIRECOES, VALOR_EU, VESTIGIOS, ARQUIVO, MOVIMENTACOES, PROCESSOS, USUARIOS,
  SITUACOES_DO_VINCULO, ENTIDADES_DE_AUDITORIA,
};
