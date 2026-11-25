// Autoria: Lucas Barros Mota (2026)
// Dados de transporte (etapa 6, RF13/RF14). A saída é informada na transferência e a chegada no recebimento.
// Tudo fica no MySQL; ao ledger vai somente `transporteHash` (SHA-256 do JSON canônico), nunca o texto (RN15).
// Não entram no hashVestigio: vestígios já ancorados não podem ficar Divergentes.
'use strict';

const { requisicaoInvalida } = require('./erros');
const { hashCanonico } = require('../../../shared/c14n.cjs');

const LIMITE_MOTORISTA = 120;
const LIMITE_RASTREAMENTO = 40;
const LIMITE_INTERCORRENCIA = 500;
const TOLERANCIA_DE_RELOGIO_MS = 5 * 60 * 1000;
const PADRAO_PLACA = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/; // antiga (ABC1234) e Mercosul (ABC1D23)

const ehTextoLimitado = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= limite;
const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

function instanteInformado(valor, agora, rotulo) {
  if (valor === undefined || valor === null) return agora.toISOString();
  const instante = typeof valor === 'string' ? new Date(valor) : null;
  if (!instante || Number.isNaN(instante.getTime())) throw requisicaoInvalida(`${rotulo}: informe uma data e hora válidas.`);
  if (instante.getTime() > agora.getTime() + TOLERANCIA_DE_RELOGIO_MS) throw requisicaoInvalida(`${rotulo}: a data e hora não podem estar no futuro.`);
  return instante.toISOString();
}

function exigirCamposConhecidos(entrada, permitidos) {
  const desconhecidos = Object.keys(entrada).filter((nome) => !permitidos.includes(nome));
  if (desconhecidos.length > 0) throw requisicaoInvalida(`Dado de transporte não aceito: ${desconhecidos.join(', ')}.`);
}

/** Saída: `{ saidaEm, motorista, placa, codigoRastreamento }`. `saidaEm` assume o instante atual quando omitido. */
function normalizarTransporteDeSaida(entrada, agora) {
  if (!ehObjeto(entrada)) throw requisicaoInvalida('Dados de transporte inválidos.');
  exigirCamposConhecidos(entrada, ['saidaEm', 'motorista', 'placa', 'codigoRastreamento']);
  if (!ehTextoLimitado(entrada.motorista, LIMITE_MOTORISTA)) throw requisicaoInvalida('Informe o responsável pelo transporte (motorista).');
  const placa = typeof entrada.placa === 'string' ? entrada.placa.replace(/[\s-]/g, '').toUpperCase() : '';
  if (!PADRAO_PLACA.test(placa)) throw requisicaoInvalida('Informe a placa do veículo (ex.: ABC1D23).');
  if (!ehTextoLimitado(entrada.codigoRastreamento, LIMITE_RASTREAMENTO)) throw requisicaoInvalida('Informe o código de rastreamento.');
  return {
    saidaEm: instanteInformado(entrada.saidaEm, agora, 'Saída'),
    motorista: entrada.motorista.trim(), placa, codigoRastreamento: entrada.codigoRastreamento.trim().toUpperCase(),
  };
}

/** Chegada: `{ chegadaEm, condicoesAdequadas, houveIntercorrencia, descricaoIntercorrencia? }`. */
function normalizarTransporteDeChegada(entrada, agora) {
  if (!ehObjeto(entrada)) throw requisicaoInvalida('Dados de transporte inválidos.');
  exigirCamposConhecidos(entrada, ['chegadaEm', 'condicoesAdequadas', 'houveIntercorrencia', 'descricaoIntercorrencia']);
  const { condicoesAdequadas, houveIntercorrencia, descricaoIntercorrencia } = entrada;
  if (typeof condicoesAdequadas !== 'boolean' || typeof houveIntercorrencia !== 'boolean') {
    throw requisicaoInvalida('Informe se as condições do transporte eram adequadas e se houve intercorrência.');
  }
  const dados = { chegadaEm: instanteInformado(entrada.chegadaEm, agora, 'Chegada'), condicoesAdequadas, houveIntercorrencia };
  const descricao = typeof descricaoIntercorrencia === 'string' ? descricaoIntercorrencia.trim() : '';
  if (descricaoIntercorrencia !== undefined && descricaoIntercorrencia !== null && typeof descricaoIntercorrencia !== 'string') {
    throw requisicaoInvalida('A descrição da intercorrência deve ser um texto.');
  }
  if (descricao.length > 0) {
    if (!houveIntercorrencia) throw requisicaoInvalida('A descrição só se aplica quando houve intercorrência.');
    if (descricao.length > LIMITE_INTERCORRENCIA) throw requisicaoInvalida(`A descrição da intercorrência deve ter até ${LIMITE_INTERCORRENCIA} caracteres.`);
    dados.descricaoIntercorrencia = descricao;
  }
  return dados;
}

/** Único campo de transporte que chega ao ledger (opcional no esquema do chaincode). */
const hashDoTransporte = (dados) => hashCanonico(dados);

module.exports = { normalizarTransporteDeSaida, normalizarTransporteDeChegada, hashDoTransporte, LIMITE_INTERCORRENCIA };
