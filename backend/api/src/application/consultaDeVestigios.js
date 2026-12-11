// Autoria: Lucas Barros Mota (2026)
// Consulta paginada de vestígios, comum à listagem (GET /api/vestigios) e ao Arquivo (GET /api/arquivo): valida os parâmetros, grava a
// leitura de quem é sujeito a vínculo (RN-T10, UMA gravação por chamada) e pede ao repositório a página e o total com o mesmo escopo (RN22).
'use strict';

const { lerPaginacao, lerOrdenacao, lerFiltrosDeVestigio } = require('./parametrosDeConsulta');
const { registrarConsultaExterna, escopoDeLeitura } = require('./precondicoes');

/**
 * @param {object} p
 * @param {object} p.unidade
 * @param {object} p.ator
 * @param {object} p.consulta query string (valores ainda não validados)
 * @param {{ parametros: string[], ordenarPor: string[], ordenarPorPadrao: string, direcaoPadrao: string }} p.definicao contrato da consulta
 * @param {string} p.entidade entidade da trilha de auditoria ('vestigios' ou 'arquivo')
 * @param {string} [p.estadoFixo] estado imposto pela consulta (o Arquivo só mostra Armazenado)
 * @param {string[]} [p.categorias] códigos de categoria válidos, se o chamador já os tem
 */
async function consultarVestigios({ unidade, ator, consulta, definicao, entidade, estadoFixo, categorias, origem, agora }) {
  const paginacao = lerPaginacao(consulta);
  const ordenacao = lerOrdenacao(consulta, definicao);
  const categoriasValidas = categorias ?? (consulta.categoria ? (await unidade.vestigios.listarCategorias()).map((item) => item.codigo) : []);
  const filtros = lerFiltrosDeVestigio(consulta, definicao.parametros, { ator, categorias: categoriasValidas });
  if (estadoFixo) filtros.estados = [estadoFixo];

  await registrarConsultaExterna(unidade, ator, { entidade, permitida: true, origem });
  const escopo = escopoDeLeitura(ator, agora);
  const [vestigios, total] = await Promise.all([
    unidade.vestigios.pesquisar({ filtros, ordenacao, limite: paginacao.limite, deslocamento: paginacao.deslocamento, escopo }),
    unidade.vestigios.contar({ filtros, escopo }),
  ]);
  return { vestigios, total, pagina: paginacao.pagina, limite: paginacao.limite };
}

module.exports = { consultarVestigios };
