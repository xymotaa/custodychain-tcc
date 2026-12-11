// Autoria: Lucas Barros Mota (2026)
// Encerramento dos procedimentos sintéticos antigos (`SINTETICO-*`, migrations 006 e 012), decisão A.5 do SPEC de 09/12/2026:
// passam a ENCERRADO só os que não têm vestígio nem vínculo vigente. Encerrar é a única mudança (situacao, permitida pelo trigger
// trg_processo_bu): nada é apagado e número, tipo e criação seguem imutáveis (RN03). Cada encerramento vai à trilha encadeada (RN14).
// A migration não faz isso porque os testes com SQL real dependem desses procedimentos ATIVOS; o script roda só na VPS.
'use strict';

const PREFIXO_DOS_SINTETICOS = 'SINTETICO-';
const SITUACAO_ENCERRADA = 'ENCERRADO';

const MOTIVOS_PARA_MANTER = Object.freeze({
  NAO_SINTETICO: 'não é um procedimento SINTETICO-*',
  JA_ENCERRADO: 'já está encerrado',
  TEM_VESTIGIO: 'tem vestígio cadastrado',
  TEM_VINCULO_VIGENTE: 'tem vínculo vigente',
  INEXISTENTE: 'não foi encontrado na hora de encerrar',
});

/**
 * Por que o procedimento NÃO pode ser encerrado agora, ou null se pode. Regra única, usada na simulação e, de novo, dentro da
 * transação que encerra (o estado pode ter mudado entre as duas).
 * `procedimento` = { numero, situacao, vestigios, vinculosVigentes } (contagens já calculadas no instante da decisão).
 */
function motivoParaManter({ numero, situacao, vestigios, vinculosVigentes }) {
  if (!String(numero).toUpperCase().startsWith(PREFIXO_DOS_SINTETICOS)) return 'NAO_SINTETICO';
  if (situacao === SITUACAO_ENCERRADA) return 'JA_ENCERRADO';
  if (Number(vestigios) > 0) return 'TEM_VESTIGIO';
  if (Number(vinculosVigentes) > 0) return 'TEM_VINCULO_VIGENTE';
  return null;
}

function separarPorDecisao(procedimentos) {
  const aEncerrar = [];
  const mantidos = [];
  for (const procedimento of procedimentos) {
    const motivo = motivoParaManter(procedimento);
    if (motivo) mantidos.push({ ...procedimento, motivo });
    else aEncerrar.push(procedimento);
  }
  return { aEncerrar, mantidos };
}

/**
 * `repositorio`:
 *   listarSinteticos(instante) -> [{ id, numero, nomeOperacao, situacao, vestigios, vinculosVigentes }]
 *   encerrarSeElegivel(id, instante, decidir) -> { encerrado: true } | { encerrado: false, motivo }
 *     (relê e trava o procedimento, decide com `decidir` e, se puder, encerra e grava a trilha na MESMA transação)
 */
function criarEncerramentoDeSinteticos({ repositorio, agora = () => new Date() }) {
  async function simular() {
    return separarPorDecisao(await repositorio.listarSinteticos(agora()));
  }

  async function aplicar() {
    const plano = await simular();
    const encerrados = [];
    const mantidos = [...plano.mantidos];
    for (const procedimento of plano.aEncerrar) {
      const resultado = await repositorio.encerrarSeElegivel(procedimento.id, agora(), motivoParaManter);
      if (resultado.encerrado) encerrados.push(procedimento);
      else mantidos.push({ ...procedimento, motivo: resultado.motivo });
    }
    return { encerrados, mantidos };
  }

  return { simular, aplicar };
}

module.exports = { criarEncerramentoDeSinteticos, motivoParaManter, MOTIVOS_PARA_MANTER, PREFIXO_DOS_SINTETICOS, SITUACAO_ENCERRADA };
