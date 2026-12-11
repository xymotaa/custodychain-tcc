// Autoria: Lucas Barros Mota (2026)
// Painel (T-02): agregados calculados no servidor (nenhuma lista de vestígios desce ao navegador): contagem por estado, vestígios com a marca
// de não conformidade de lacre, pendências do perfil (domain/pendencias.js, cada uma um conjunto de filtros contado com `contar`) e quantos
// procedimentos o usuário enxerga. Respeita o escopo de vínculo (RN22) e grava UMA leitura por chamada para quem é sujeito a vínculo (RN-T10).
'use strict';

const { ESTADOS, VESTIGIOS, ENTIDADES_DE_AUDITORIA } = require('../domain/consultas');
const { pendenciasDoUsuario } = require('../domain/pendencias');
const { lerFiltrosDeVestigio } = require('./parametrosDeConsulta');
const { registrarConsultaExterna, escopoDeLeitura } = require('./precondicoes');

function criarCasosDoPainel({ unidade, agora = () => new Date() }) {
  async function obter({ ator, origem = {} }) {
    await registrarConsultaExterna(unidade, ator, { entidade: ENTIDADES_DE_AUDITORIA.painel, permitida: true, origem });
    const escopo = escopoDeLeitura(ator, agora);

    const contarPendencia = async (pendencia) => {
      const filtros = lerFiltrosDeVestigio(pendencia.filtros, VESTIGIOS.parametros, { ator, categorias: [] });
      return { codigo: pendencia.codigo, rotulo: pendencia.rotulo, quantidade: await unidade.vestigios.contar({ filtros, escopo }), caminho: pendencia.caminho };
    };
    const [contagemPorEstado, comprometidos, pendencias, procedimentosVisiveis] = await Promise.all([
      unidade.vestigios.contarPorEstado({ escopo }),
      unidade.vestigios.contar({ filtros: { comprometida: true }, escopo }),
      Promise.all(pendenciasDoUsuario(ator).map(contarPendencia)),
      unidade.vestigios.contarProcessos({ escopo }),
    ]);
    return {
      porEstado: Object.fromEntries(ESTADOS.map((estado) => [estado, contagemPorEstado[estado] ?? 0])),
      comprometidos, pendencias, procedimentosVisiveis,
    };
  }

  return { obter };
}

module.exports = { criarCasosDoPainel };
