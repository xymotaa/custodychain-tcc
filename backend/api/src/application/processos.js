// Autoria: Lucas Barros Mota (2026)
// Procedimentos (processo judicial, inquérito, PIC, notícia de fato): busca paginada por número ou nome da operação e por tipo. Só os ATIVOS,
// ordenados por número. Quem é sujeito a vínculo só recebe os procedimentos vinculados a ele (RN22) e cada leitura entra na trilha (RN-T10).
'use strict';

const { PROCESSOS, ENTIDADES_DE_AUDITORIA } = require('../domain/consultas');
const { lerPaginacao, lerTexto, lerEscolha } = require('./parametrosDeConsulta');
const { registrarConsultaExterna, escopoDeLeitura } = require('./precondicoes');

function criarCasosDeProcessos({ unidade, agora = () => new Date() }) {
  async function pesquisar({ ator, consulta = {}, origem = {} }) {
    const { pagina, limite, deslocamento } = lerPaginacao(consulta);
    const filtro = { texto: lerTexto(consulta.texto, 'texto'), tipo: lerEscolha(consulta.tipo, PROCESSOS.tipos, 'tipo'), escopo: escopoDeLeitura(ator, agora) };
    await registrarConsultaExterna(unidade, ator, { entidade: ENTIDADES_DE_AUDITORIA.processos, permitida: true, origem });
    const [processos, total] = await Promise.all([
      unidade.vestigios.pesquisarProcessos({ ...filtro, limite, deslocamento }),
      unidade.vestigios.contarProcessos(filtro),
    ]);
    return { processos, total, pagina, limite };
  }

  return { pesquisar };
}

module.exports = { criarCasosDeProcessos };
