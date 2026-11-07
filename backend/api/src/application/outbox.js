// Autoria: Lucas Barros Mota (2026)
// Processador e worker da OUTBOX genérica (tabela registro_ledger).
//
// Contrato: o caso de uso valida, pede a assinatura e grava a linha PENDENTE (TX1). Aqui a linha é
// reivindicada com lease, publicada NO GATEWAY com os bytes exatos gravados e só então o estado de
// domínio muda (TX2: projeção + auditoria + PUBLICADO, condicional ao lease). Nunca se reassina nem se
// muda payload, assinatura ou operation_id em nova tentativa: o ledger é idempotente por esses dados.
//
//   sucesso (inclui reenvio idempotente) -> TX2 -> PUBLICADO
//   rejeição definitiva (CC_*, 4xx)       -> FALHA, sem tocar no estado de domínio
//   transitória (timeout, 5xx, 502...)    -> PENDENTE com backoff exponencial + jitter
//   passou de expires_at                  -> FALHA (reassinar sem novo gesto do usuário é proibido)
//   TX2 falhou depois de o Fabric confirmar -> PENDENTE; o reenvio volta idempotente e conclui a projeção
'use strict';

const { classificarFalhaDePublicacao, DEFINITIVA } = require('../domain/classificarFalha');
const { nomeDoEvento } = require('../domain/tiposDeOperacao');

const DURACAO_DO_LEASE_MS = 60 * 1000;
const BACKOFF_BASE_MS = 2 * 1000;
const BACKOFF_TETO_MS = 60 * 1000;
const INTERVALO_DO_WORKER_MS = 5 * 1000;
const LIMITE_MENSAGEM = 500;

/** Outra instância assumiu a linha (lease vencido): esta conclusão não vale e a transação é desfeita. */
class LeaseVencido extends Error {}

const CONCORRENCIA_PADRAO = 4;

/**
 * C1: o gateway devolve { txId, bloco } nas operações assinadas. Os campos são opcionais (as demais rotas e gateways
 * antigos não os trazem) e só são aceitos no formato esperado, para nunca gravar lixo em tx_hash/bloco.
 */
function reciboDoLedger(resposta) {
  const txHash = typeof resposta?.txId === 'string' && /^[0-9A-Za-z]{8,128}$/.test(resposta.txId) ? resposta.txId : null;
  const bloco = Number.isSafeInteger(resposta?.bloco) && resposta.bloco >= 0 ? resposta.bloco : null;
  return { txHash, bloco };
}

/** Espera exponencial com teto e jitter de 50% a 100%, para várias instâncias não baterem juntas no gateway. */
function calcularEsperaMs(tentativas, aleatorio = Math.random) {
  const exponencial = Math.min(BACKOFF_TETO_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, tentativas - 1));
  return Math.round(exponencial * (0.5 + aleatorio() * 0.5));
}

function criarProcessadorDaOutbox({
  unidade, gateway, projetores, projetoresDeFalha = {}, agora = () => new Date(), aleatorio = Math.random,
  duracaoDoLeaseMs = DURACAO_DO_LEASE_MS, registrarErro = () => {},
}) {
  const diagnostico = (codigo, mensagem) => ({ codigo, mensagem: String(mensagem).slice(0, LIMITE_MENSAGEM) });

  async function falhar(operacao, { codigo, mensagem }) {
    await unidade.executar(async (tx) => {
      const registrada = await tx.ledger.marcarFalha({
        id: operacao.id, leaseToken: operacao.leaseToken, agregadoId: operacao.agregadoId, erroCodigo: codigo, erro: mensagem,
      });
      if (!registrada) throw new LeaseVencido();
      await projetoresDeFalha[nomeDoEvento(operacao.evento)]?.(tx, operacao);
      await tx.auditoria.registrar({
        acao: 'OPERACAO_FALHOU', entidade: 'registro_ledger', registroId: operacao.id, intervenienteId: operacao.solicitanteId,
      });
    }).catch((erro) => {
      if (!(erro instanceof LeaseVencido)) throw erro;
    });
  }

  async function reagendar(operacao, { codigo, mensagem }) {
    const proximaTentativaEm = new Date(agora().getTime() + calcularEsperaMs(operacao.tentativas, aleatorio));
    await unidade.ledger.devolverParaPendente({
      id: operacao.id, leaseToken: operacao.leaseToken, proximaTentativaEm, erroCodigo: codigo, erro: mensagem,
    });
  }

  async function concluir(operacao, resposta) {
    const projetar = projetores[nomeDoEvento(operacao.evento)];
    try {
      if (!projetar) throw new Error(`Sem projeção para o evento ${operacao.evento}.`);
      await unidade.executar(async (tx) => {
        await projetar(tx, operacao, resposta);
        const publicada = await tx.ledger.marcarPublicada({
          id: operacao.id, leaseToken: operacao.leaseToken, agora: agora(), ...reciboDoLedger(resposta),
        });
        if (!publicada) throw new LeaseVencido();
        await tx.auditoria.registrar({
          acao: 'OPERACAO_PUBLICADA', entidade: 'registro_ledger', registroId: operacao.id, intervenienteId: operacao.solicitanteId,
        });
      });
    } catch (erro) {
      if (erro instanceof LeaseVencido) return;
      registrarErro(`outbox: projeção falhou para ${operacao.operationId} (${erro?.code ?? erro?.name})`);
      await reagendar(operacao, diagnostico('PROJECAO_FALHOU', erro?.message ?? erro?.name));
    }
  }

  /** Processa a próxima operação possível. Devolve false quando não há nada a fazer agora. */
  async function processarProxima() {
    const operacao = await unidade.ledger.reivindicarProxima({ agora: agora(), duracaoDoLeaseMs });
    if (!operacao) return false;
    if (operacao.expiraEm && agora() >= operacao.expiraEm) {
      await falhar(operacao, diagnostico('EXPIRADA', 'A assinatura expirou antes de o ledger confirmar; refaça a operação.'));
      return true;
    }
    let resposta;
    try {
      resposta = await gateway.publicar(operacao);
    } catch (erro) {
      const falha = classificarFalhaDePublicacao(erro);
      const motivo = diagnostico(falha.codigo, falha.mensagem);
      await (falha.natureza === DEFINITIVA ? falhar(operacao, motivo) : reagendar(operacao, motivo));
      return true;
    }
    await concluir(operacao, resposta);
    return true;
  }

  return { processarProxima };
}

/**
 * Worker no mesmo processo da API: acorda na hora (acordar()) e periodicamente. Várias instâncias podem
 * rodar ao mesmo tempo porque a reivindicação é atômica no MySQL.
 * P1: cada ciclo roda `concorrencia` laços de drenagem em paralelo (OUTBOX_CONCORRENCIA). A ordem por agregado não
 * depende do worker: a reivindicação nunca entrega uma operação com outra aberta antes dela no mesmo agregado.
 */
function criarWorkerDaOutbox({
  processador, intervaloMs = INTERVALO_DO_WORKER_MS, concorrencia = CONCORRENCIA_PADRAO, registrarErro = () => {},
}) {
  let temporizador = null;
  let drenando = null;
  let repetir = false;
  let parado = false;

  /** Um laço segue enquanto houver operação elegível; o erro de um laço não interrompe os outros. */
  async function lacoDeDrenagem() {
    try {
      while (await processador.processarProxima()) { /* próxima operação elegível */ }
    } catch (erro) {
      registrarErro(`outbox: ciclo interrompido (${erro?.code ?? erro?.name})`);
    }
  }

  async function drenarAteAcabar() {
    do {
      repetir = false;
      await Promise.all(Array.from({ length: concorrencia }, lacoDeDrenagem));
    } while (repetir);
  }

  /** Roda um ciclo completo e resolve quando a fila ficou sem operações elegíveis (útil em testes). */
  function drenar() {
    if (drenando) {
      repetir = true;
      return drenando;
    }
    drenando = drenarAteAcabar().finally(() => { drenando = null; });
    return drenando;
  }

  return {
    drenar,
    acordar() {
      if (!parado) setImmediate(() => { drenar(); });
    },
    iniciar() {
      parado = false;
      temporizador = setInterval(() => { drenar(); }, intervaloMs);
      temporizador.unref();
      this.acordar();
    },
    async parar() {
      parado = true;
      clearInterval(temporizador);
      await drenando;
    },
  };
}

module.exports = {
  criarProcessadorDaOutbox, criarWorkerDaOutbox, calcularEsperaMs, reciboDoLedger, LeaseVencido, DURACAO_DO_LEASE_MS, CONCORRENCIA_PADRAO,
};
