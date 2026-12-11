// Autoria: Lucas Barros Mota (2026)
// Arquivo (T-06, RF26/RF27/RF28): inventário do que está ARMAZENADO, pesquisado no servidor, paginado e ordenado por: rótulo (RE ou RC, exato
// ou por trecho), procedimento (número ou nome da operação), hash (do vestígio ou de qualquer anexo dele), responsável, categoria do tipo,
// lacre (exato) e período da coleta. Somente leitura, com parâmetros ligados no SQL. Só perfis com a ação `consultarArquivo` (policy.js); quem é
// sujeito a vínculo só vê os procedimentos vinculados (RN22). O número do procedimento aparece a quem já o enxerga; o número do lacre e dados que
// a tela não precisa não saem daqui.
'use strict';

const { exigirPermissao } = require('../domain/permissoes');
const { ARQUIVO } = require('../domain/consultas');
const { consultarVestigios } = require('./consultaDeVestigios');

const paraItemDoArquivo = (v) => ({
  id: v.id,
  rotuloRE: v.rotuloRE,
  rotuloRC: v.rotuloRC,
  tipo: v.tipo,
  categoria: v.categoria,
  processoId: v.processoId,
  procedimentoNumero: v.procedimentoNumero,
  procedimentoTipo: v.procedimentoTipo,
  procedimentoNome: v.procedimentoNome,
  descricao: v.descricao,
  atributos: v.atributos ?? null,
  estado: v.estado,
  responsavelId: v.responsavelId,
  responsavelNome: v.responsavelNome,
  hashVestigio: v.hashGravado,
  anexo: v.anexo,
  simulado: false,
});

function criarCasosDeUsoDoArquivo({ unidade, agora = () => new Date() }) {
  async function consultar({ ator, filtros = {}, origem = {} }) {
    exigirPermissao(ator, 'consultarArquivo');
    const categorias = await unidade.vestigios.listarCategorias();
    const { vestigios, total, pagina, limite } = await consultarVestigios({
      unidade, ator, consulta: filtros, definicao: ARQUIVO, entidade: 'arquivo', estadoFixo: ARQUIVO.estadoFixo,
      categorias: categorias.map((categoria) => categoria.codigo), origem, agora,
    });
    return { itens: vestigios.map(paraItemDoArquivo), total, pagina, limite, categorias };
  }

  return { consultar };
}

module.exports = { criarCasosDeUsoDoArquivo };
