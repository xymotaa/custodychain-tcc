// Autoria: Lucas Barros Mota (2026)
// Dados de transporte (etapa 6, RF13/RF14): a saída é informada na transferência (T-05) e a chegada no recebimento
// (T-04). Regras puras, as mesmas da API (backend/api/src/domain/transporte.js), usadas pelos formulários e pelo mock.
// Tudo fica no banco; ao ledger vai só um hash calculado no servidor.

export const LIMITE_MOTORISTA = 120;
export const LIMITE_RASTREAMENTO = 40;
export const LIMITE_INTERCORRENCIA = 500;
const TOLERANCIA_DE_RELOGIO_MS = 5 * 60 * 1000;
const PADRAO_PLACA = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/; // antiga (ABC1234) e Mercosul (ABC1D23)

export const normalizarPlaca = (placa) => String(placa ?? '').replace(/[\s-]/g, '').toUpperCase();

const textoLimitado = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= limite;

function erroDoInstante(iso, agora) {
  const instante = Date.parse(iso);
  if (!Number.isFinite(instante)) return 'Informe a data e a hora.';
  return instante > agora + TOLERANCIA_DE_RELOGIO_MS ? 'A data e a hora não podem estar no futuro.' : null;
}

/** Erros por campo da saída; `saidaEm` (ISO) só é conferido quando informado. */
export function errosDaSaida({ saidaEm, motorista, placa, codigoRastreamento }, agora = Date.now()) {
  const erros = {};
  if (saidaEm !== undefined && erroDoInstante(saidaEm, agora)) erros.saidaEm = erroDoInstante(saidaEm, agora);
  if (!textoLimitado(motorista, LIMITE_MOTORISTA)) erros.motorista = 'Informe o responsável pelo transporte.';
  if (!PADRAO_PLACA.test(normalizarPlaca(placa))) erros.placa = 'Informe a placa do veículo (ex.: ABC1D23).';
  if (!textoLimitado(codigoRastreamento, LIMITE_RASTREAMENTO)) erros.codigoRastreamento = 'Informe o código de rastreamento.';
  return erros;
}

/** Saída pronta para enviar: textos aparados, placa em maiúsculas sem hífen. Só chamar com `errosDaSaida` vazio. */
export const saidaNormalizada = ({ saidaEm, motorista, placa, codigoRastreamento }) => ({
  ...(saidaEm ? { saidaEm: new Date(saidaEm).toISOString() } : {}),
  motorista: motorista.trim(), placa: normalizarPlaca(placa), codigoRastreamento: codigoRastreamento.trim().toUpperCase(),
});

/** Erros por campo da chegada (`houveIntercorrencia` booleano; `chegadaEm` ISO só é conferido quando informado). */
export function errosDaChegada({ chegadaEm, condicoesAdequadas, houveIntercorrencia, descricaoIntercorrencia }, agora = Date.now()) {
  const erros = {};
  if (chegadaEm !== undefined && erroDoInstante(chegadaEm, agora)) erros.chegadaEm = erroDoInstante(chegadaEm, agora);
  if (condicoesAdequadas !== undefined && typeof condicoesAdequadas !== 'boolean') erros.condicoesAdequadas = 'Informe se as condições eram adequadas.';
  const descricao = (descricaoIntercorrencia ?? '').trim();
  if (descricao.length > LIMITE_INTERCORRENCIA) erros.descricaoIntercorrencia = `Use até ${LIMITE_INTERCORRENCIA} caracteres.`;
  else if (descricao && houveIntercorrencia === false) erros.descricaoIntercorrencia = 'A descrição só se aplica quando houve intercorrência.';
  return erros;
}

/** Chegada pronta para enviar; `chegadaEm` vazio ou inválido é mantido como veio (o erro sai de `errosDaChegada`). */
export function chegadaNormalizada({ chegadaEm, condicoesAdequadas, houveIntercorrencia, descricaoIntercorrencia }) {
  const descricao = (descricaoIntercorrencia ?? '').trim();
  const instante = Number.isFinite(Date.parse(chegadaEm)) ? new Date(chegadaEm).toISOString() : chegadaEm;
  return { chegadaEm: instante, condicoesAdequadas, houveIntercorrencia, ...(descricao && houveIntercorrencia ? { descricaoIntercorrencia: descricao } : {}) };
}
