// Autoria: Lucas Barros Mota (2026)
// Verificador de integridade (RF37/RF52): o diferencial do trabalho. Recalcula o hashVestigio e o hash canônico
// de cada envelope A PARTIR DO MYSQL e compara com o que o LEDGER guarda (ASSET, AOP e SOP, lidos pelo
// gateway). Nunca confere o banco contra o próprio banco: se um DBA alterar o vestígio (inclusive derrubando
// o trigger), o hash recalculado deixa de bater com o do ledger e o resultado é Divergente.
// Ledger indisponível NÃO é "Íntegro": a consulta falha com 503 LEDGER_INDISPONIVEL.
'use strict';

const { naoEncontrado, ledgerIndisponivel } = require('../domain/erros');
const { exigirPermissao } = require('../domain/permissoes');
const { calcularHashDoVestigio } = require('../domain/hashVestigio');
const { lerOperacaoGravada } = require('../domain/envelopeAssinado');
const { ErroDeServico } = require('../infra/clienteDeServico');

const DIVERGENCIAS = Object.freeze({
  HASH_DO_VESTIGIO: 'HASH_DO_VESTIGIO',
  ESTADO: 'ESTADO',
  CUSTODIANTE: 'CUSTODIANTE',
  ANEXO_DIVERGENTE: 'ANEXO_DIVERGENTE',
  ANEXO_ALTERADO: 'ANEXO_ALTERADO',
  ANEXO_AUSENTE: 'ANEXO_AUSENTE',
  ATIVO_AUSENTE_NO_LEDGER: 'ATIVO_AUSENTE_NO_LEDGER',
  OPERACAO_AUSENTE_NO_LEDGER: 'OPERACAO_AUSENTE_NO_LEDGER',
  ENVELOPE_ILEGIVEL: 'ENVELOPE_ILEGIVEL',
  ENVELOPE_ALTERADO: 'ENVELOPE_ALTERADO',
  ASSINATURA_DIVERGENTE: 'ASSINATURA_DIVERGENTE',
  OPERACAO_AUSENTE_NO_BANCO: 'OPERACAO_AUSENTE_NO_BANCO',
  ANCORAGEM_INCONSISTENTE: 'ANCORAGEM_INCONSISTENTE',
});

const CODIGOS_DE_AUSENCIA = new Set(['CC_ATIVO_NAO_ENCONTRADO', 'CC_OPERACAO_NAO_ENCONTRADA']);

/** Consulta o ledger: devolve null se o item não existe; qualquer outra falha do gateway vira 503. */
async function noLedger(consulta) {
  try {
    return await consulta();
  } catch (erro) {
    if (!(erro instanceof ErroDeServico)) throw erro;
    if (erro.status === 404 && CODIGOS_DE_AUSENCIA.has(erro.codigo)) return null;
    throw ledgerIndisponivel();
  }
}

function criarCasosDoVerificador({ unidade, gateway, armazem }) {
  async function conferirOperacao(operacao, itemDoIndice) {
    const gravada = lerOperacaoGravada(operacao.envelopeJson);
    if (!gravada) return [DIVERGENCIAS.ENVELOPE_ILEGIVEL];
    const noLedgerDaOperacao = await noLedger(() => gateway.obterOperacao(operacao.operationId));
    if (!noLedgerDaOperacao || itemDoIndice?.operationId !== operacao.operationId) {
      return [DIVERGENCIAS.OPERACAO_AUSENTE_NO_LEDGER];
    }
    const divergencias = [];
    if (noLedgerDaOperacao.operationHashSha256 !== gravada.hash || itemDoIndice.operationHashSha256 !== gravada.hash) {
      divergencias.push(DIVERGENCIAS.ENVELOPE_ALTERADO);
    }
    if (noLedgerDaOperacao.signedOperation?.signature !== gravada.assinatura) divergencias.push(DIVERGENCIAS.ASSINATURA_DIVERGENTE);
    return divergencias;
  }

  async function conferirAnexo(vestigio, ativo) {
    if ((vestigio.anexo?.sha256 ?? null) !== (ativo.anexoSha256 ?? null)) return [DIVERGENCIAS.ANEXO_DIVERGENTE];
    if (!vestigio.anexo) return [];
    const emDisco = await armazem.calcularSha256(vestigio.anexo.sha256);
    if (emDisco === null) return [DIVERGENCIAS.ANEXO_AUSENTE];
    return emDisco === vestigio.anexo.sha256 ? [] : [DIVERGENCIAS.ANEXO_ALTERADO];
  }

  function conferirAtivo(vestigio, ativo, hashRecalculado) {
    const divergencias = [];
    if (hashRecalculado !== ativo.hashVestigio) divergencias.push(DIVERGENCIAS.HASH_DO_VESTIGIO);
    if (vestigio.estado !== ativo.estado) divergencias.push(DIVERGENCIAS.ESTADO);
    if (vestigio.responsavelDid !== ativo.custodianDid) divergencias.push(DIVERGENCIAS.CUSTODIANTE);
    return divergencias;
  }

  /**
   * O histórico do ledger e as linhas do MySQL são comparados por CONJUNTO de operationId, não por contagem:
   * operação do ledger que o banco não conhece = linha apagada no banco; PUBLICADO ausente do ledger = histórico
   * adulterado. PENDENTE/PROCESSANDO podem estar ou não no ledger (a confirmação pode ter ocorrido sem a TX2).
   */
  function conferirConjuntoDeOperacoes(historico, registros) {
    const conhecidas = new Set(registros.map((registro) => registro.operationId));
    return historico.some((item) => !conhecidas.has(item.operationId)) ? [DIVERGENCIAS.OPERACAO_AUSENTE_NO_BANCO] : [];
  }

  async function conferirNoLedger(vestigio, operacoes, registros, hashRecalculado) {
    const ativo = await noLedger(() => gateway.lerAtivo(vestigio.assetRef));
    if (!ativo) {
      return { ativo: null, divergencias: [DIVERGENCIAS.ATIVO_AUSENTE_NO_LEDGER], eventos: operacoes.map((_, i) => ({ seq: i + 1, ok: false })) };
    }
    const historico = await noLedger(() => gateway.historicoDoAtivo(vestigio.assetRef)) ?? [];
    const divergencias = [...conferirAtivo(vestigio, ativo, hashRecalculado), ...await conferirAnexo(vestigio, ativo)];
    divergencias.push(...conferirConjuntoDeOperacoes(historico, registros));
    const itemPorOperacao = new Map(historico.map((item) => [item.operationId, item]));

    const eventos = [];
    for (const [indice, operacao] of operacoes.entries()) {
      if (operacao.estado !== 'PUBLICADO') {
        eventos.push({ seq: indice + 1, ok: null });
        continue;
      }
      const falhas = await conferirOperacao(operacao, itemPorOperacao.get(operacao.operationId));
      divergencias.push(...falhas);
      eventos.push({ seq: indice + 1, ok: falhas.length === 0 });
    }
    return { ativo, divergencias, eventos };
  }

  async function verificarIntegridade({ ator, id }) {
    exigirPermissao(ator, 'verificar');
    // Vestígio e operações vêm de UM snapshot (mesma transação): lidos separadamente, uma TX2 confirmada entre as
    // duas leituras pareceria ANCORAGEM_INCONSISTENTE (falso Divergente) quando é só ancoragem em andamento.
    const lido = /^[1-9][0-9]{0,17}$/.test(String(id))
      ? await unidade.executar(async (repos) => {
        const encontrado = await repos.vestigios.buscarPorId(id);
        return encontrado && { vestigio: encontrado, registros: await repos.ledger.listarDoVestigio(encontrado.id) };
      })
      : null;
    if (!lido) throw naoEncontrado('VESTIGIO_NAO_ENCONTRADO', 'Vestígio não encontrado.');
    const { vestigio } = lido;

    const hashRecalculado = calcularHashDoVestigio({ ...vestigio, anexoSha256: vestigio.anexo?.sha256 });
    const operacoes = lido.registros.filter((operacao) => operacao.estado !== 'FALHA');
    const temConfirmada = operacoes.some((operacao) => operacao.estado === 'PUBLICADO');
    const base = { vestigioId: vestigio.id, simulado: false, hashRecalculado, ancoragem: vestigio.ancoragem };

    if (!temConfirmada && vestigio.ancoragem !== 'ANCORADO') {
      return {
        ...base, situacao: vestigio.ancoragem === 'FALHA' ? 'FALHA' : 'PENDENTE', integro: false, hashRegistrado: null,
        eventos: operacoes.map((_, i) => ({ seq: i + 1, ok: null })), ancoradoEm: null, txId: null, divergencias: [],
      };
    }

    // Vestígio ANCORADO sem nenhuma linha PUBLICADA (linhas apagadas) também exige conferir o ledger.
    const { ativo, divergencias, eventos } = temConfirmada || vestigio.ancoragem === 'ANCORADO'
      ? await conferirNoLedger(vestigio, operacoes, lido.registros, hashRecalculado)
      : { ativo: null, divergencias: [], eventos: [] };
    if (temConfirmada !== (vestigio.ancoragem === 'ANCORADO')) divergencias.push(DIVERGENCIAS.ANCORAGEM_INCONSISTENTE);

    const unicas = [...new Set(divergencias)];
    return {
      ...base, situacao: 'VERIFICADO', integro: unicas.length === 0,
      hashRegistrado: ativo?.hashVestigio ?? null, eventos, ancoradoEm: ativo?.criadoEm ?? null,
      txId: ativo?.criadoEmTx ?? null, divergencias: unicas,
    };
  }

  return { verificarIntegridade };
}

module.exports = { criarCasosDoVerificador, DIVERGENCIAS };
