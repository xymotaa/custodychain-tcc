// Autoria: Lucas Barros Mota (2026)
// T-08: monta o comprovante de um vestígio e o relatório de um processo a partir do que os adaptadores já sabem ler
// (vestígio, linha do tempo, verificador, laudos). Função pura, igual no modo mock e no modo api, para o relatório não
// divergir do que as telas de verificação mostram. O procedimento se identifica por "número · tipo", com o nome da operação como
// informação secundária (R-02); do laudo saem apenas a versão, o hash e o instante, nunca o texto.
import { rotuloDoProcedimento } from '../format.js';

/** Resultado do verificador em uma palavra, a mesma que a T-11 mostra. */
export function resultadoDaVerificacao(integridade) {
  if (integridade.situacao === 'PENDENTE') return 'PENDENTE';
  if (integridade.situacao === 'FALHA') return 'FALHA';
  return integridade.integro ? 'INTEGRO' : 'DIVERGENTE';
}

/**
 * @param {{ vestigio: object, processo: { id: string, numero: string, tipo: string, nomeOperacao: string }, eventos: object[], integridade: object,
 *   laudos: object[], geradoEm: string, simulado: boolean }} partes
 */
export function montarComprovante({ vestigio, processo, eventos, integridade, laudos, geradoEm, simulado }) {
  const vigente = laudos.find((laudo) => laudo.vigente) ?? null;
  const dadosDoLedger = new Map((integridade.eventos ?? []).map((item) => [item.seq, item]));
  return {
    vestigio: {
      id: vestigio.id,
      rotuloRE: vestigio.rotuloRE,
      rotuloRC: vestigio.rotuloRC,
      tipo: vestigio.tipo,
      atributos: vestigio.atributos ?? null,
      estado: vestigio.estado,
      processo: rotuloDoProcedimento(processo),
      procedimentoNumero: processo.numero ?? null,
      procedimentoNome: processo.nomeOperacao ?? null,
      procedimentoTipo: vestigio.procedimentoTipo ?? processo.tipo ?? null,
      hashVestigio: integridade.hashRegistrado ?? integridade.hashRecalculado,
      anexoSha256: vestigio.anexo?.sha256 ?? null,
      localColeta: vestigio.localColeta ?? null,
      dataHoraColeta: vestigio.dataHoraColeta ?? null,
    },
    verificacao: {
      resultado: resultadoDaVerificacao(integridade),
      hashRegistrado: integridade.hashRegistrado ?? null,
      hashRecalculado: integridade.hashRecalculado,
      ancoradoEm: integridade.ancoradoEm ?? null,
      divergencias: integridade.divergencias ?? [],
    },
    eventos: eventos.map((evento) => {
      const doLedger = dadosDoLedger.get(evento.seq);
      return {
        seq: evento.seq, tipo: evento.tipo, em: evento.em, autorNome: evento.autorNome, de: evento.de ?? null, para: evento.para,
        hash: evento.hash, confirmado: evento.confirmado !== false, transporte: evento.detalhes?.transporte ?? null,
        txId: doLedger?.txId ?? evento.txId ?? null, bloco: doLedger?.bloco ?? evento.bloco ?? null,
        integro: doLedger?.ok ?? null,
      };
    }),
    laudoVigente: vigente ? { versao: vigente.versao, hashLaudo: vigente.hashLaudo, emitidoEm: vigente.emitidoEm, arquivo: vigente.arquivo ?? null } : null,
    geradoEm,
    simulado,
  };
}

/** Resumo de um vestígio para a tabela do relatório do processo. */
const resumoDoComprovante = ({ vestigio, verificacao, eventos, laudoVigente }) => ({
  id: vestigio.id,
  rotuloRE: vestigio.rotuloRE,
  tipo: vestigio.tipo,
  estado: vestigio.estado,
  hashVestigio: vestigio.hashVestigio,
  resultado: verificacao.resultado,
  totalDeEventos: eventos.length,
  ultimoEventoEm: eventos.at(-1)?.em ?? null,
  laudoVigente: laudoVigente ? { versao: laudoVigente.versao, hashLaudo: laudoVigente.hashLaudo } : null,
});

export function montarRelatorioDoProcesso({ processo, comprovantes, geradoEm, simulado }) {
  const itens = comprovantes.map(resumoDoComprovante);
  const contar = (chave, valor) => itens.filter((item) => item[chave] === valor).length;
  const porEstado = {};
  for (const item of itens) porEstado[item.estado] = (porEstado[item.estado] ?? 0) + 1;
  return {
    processo: {
      id: processo.id, numero: processo.numero, tipo: processo.tipo, nomeOperacao: processo.nomeOperacao, rotulo: rotuloDoProcedimento(processo),
    },
    itens,
    resumo: {
      total: itens.length,
      porEstado,
      integros: contar('resultado', 'INTEGRO'),
      divergentes: contar('resultado', 'DIVERGENTE'),
      pendentes: itens.filter((item) => item.resultado === 'PENDENTE' || item.resultado === 'FALHA').length,
    },
    geradoEm,
    simulado,
  };
}
