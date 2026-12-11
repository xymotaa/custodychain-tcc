// Autoria: Lucas Barros Mota (2026)
// "Seus vínculos" (R-07): ao usuário sujeito a vínculo, os procedimentos a que ele tem acesso hoje (VIGENTE) e os que venceram (VENCIDO, com a
// data), mais quantos vestígios cada procedimento vigente tem, para a tela explicar por que a lista de vestígios está vazia. Os vínculos
// revogados não aparecem. Quem não é sujeito a vínculo recebe a lista vazia (a visão dele é global).
'use strict';

const { sujeitoAVinculo } = require('../domain/escopoDeAcesso');
const { SITUACOES_DO_VINCULO, ENTIDADES_DE_AUDITORIA } = require('../domain/consultas');
const { registrarConsultaExterna } = require('./precondicoes');
const { estaVencido } = require('./vinculos');

function criarCasosDeMeusVinculos({ unidade, agora = () => new Date() }) {
  async function listar({ ator, origem = {} }) {
    if (!sujeitoAVinculo(ator)) return { sujeitoAVinculo: false, vinculos: [] };
    await registrarConsultaExterna(unidade, ator, { entidade: ENTIDADES_DE_AUDITORIA.vinculos, permitida: true, origem });
    const instante = agora();
    const vinculos = await unidade.vinculos.listarNaoRevogadosDoUsuario(ator.id);
    const vigentes = vinculos.filter((vinculo) => !estaVencido(vinculo, instante));
    const quantidades = await unidade.vestigios.contarPorProcesso({ processoIds: vigentes.map((vinculo) => vinculo.processoId) });
    return {
      sujeitoAVinculo: true,
      vinculos: vinculos.map((vinculo) => {
        const vencido = estaVencido(vinculo, instante);
        return {
          processo: {
            id: vinculo.processoId, numero: vinculo.procedimentoNumero, tipo: vinculo.procedimentoTipo, nomeOperacao: vinculo.procedimentoNome,
          },
          validaAte: vinculo.validaAte?.toISOString() ?? null,
          situacao: vencido ? SITUACOES_DO_VINCULO.VENCIDO : SITUACOES_DO_VINCULO.VIGENTE,
          vestigios: vencido ? null : quantidades[vinculo.processoId] ?? 0,
        };
      }),
    };
  }

  return { listar };
}

module.exports = { criarCasosDeMeusVinculos };
