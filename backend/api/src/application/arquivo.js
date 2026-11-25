// Autoria: Lucas Barros Mota (2026)
// Arquivo (T-06, RF26/RF27/RF28): inventário do que está ARMAZENADO e busca por hash (do vestígio ou de qualquer
// anexo dele), processo (pseudônimo; o número real não é pesquisável), responsável e categoria do tipo. Somente leitura, paginada e com
// parâmetros ligados no SQL. Só perfis com a ação `consultarArquivo` (policy.js); o número do lacre e dados que a
// tela não precisa não saem daqui.
'use strict';

const { requisicaoInvalida } = require('../domain/erros');
const { exigirPermissao } = require('../domain/permissoes');
const { PADRAO_SHA256, escopoDeLeitura, registrarConsultaExterna } = require('./precondicoes');

const LIMITE_PADRAO = 20;
const LIMITE_MAXIMO = 100;
const TAMANHO_MAXIMO_DO_TEXTO = 80;

const paraItemDoArquivo = (v) => ({
  id: v.id,
  rotuloRE: v.rotuloRE,
  rotuloRC: v.rotuloRC,
  tipo: v.tipo,
  categoria: v.categoria,
  processoId: v.processoId,
  pseudonimo: v.pseudonimo,
  descricao: v.descricao,
  atributos: v.atributos ?? null,
  estado: v.estado,
  responsavelId: v.responsavelId,
  responsavelNome: v.responsavelNome,
  hashVestigio: v.hashGravado,
  anexo: v.anexo,
  simulado: false,
});

/** Texto opcional de filtro: ausente/vazio vira null; texto longo demais é erro do cliente. */
function textoDeFiltro(valor, nome) {
  if (valor === undefined || valor === '') return null;
  if (typeof valor !== 'string' || valor.length > TAMANHO_MAXIMO_DO_TEXTO) {
    throw requisicaoInvalida(`Filtro inválido: ${nome}.`);
  }
  return valor.trim() || null;
}

function inteiroPositivo(valor, padrao, maximo, nome) {
  if (valor === undefined || valor === '') return padrao;
  const numero = typeof valor === 'string' && /^[0-9]{1,6}$/.test(valor) ? Number(valor) : NaN;
  if (!Number.isInteger(numero) || numero < 1 || numero > maximo) throw requisicaoInvalida(`Parâmetro inválido: ${nome}.`);
  return numero;
}

function criarCasosDeUsoDoArquivo({ unidade, agora = () => new Date() }) {
  async function consultar({ ator, filtros = {}, origem = {} }) {
    exigirPermissao(ator, 'consultarArquivo');
    const hash = textoDeFiltro(filtros.hash, 'hash')?.toLowerCase() ?? null;
    if (hash !== null && !PADRAO_SHA256.test(hash)) throw requisicaoInvalida('O hash deve ter 64 caracteres hexadecimais (SHA-256).');
    const categorias = await unidade.vestigios.listarCategorias();
    const categoria = textoDeFiltro(filtros.categoria, 'categoria');
    if (categoria !== null && !categorias.some((item) => item.codigo === categoria)) throw requisicaoInvalida('Categoria desconhecida.');
    const pagina = inteiroPositivo(filtros.pagina, 1, 100_000, 'pagina');
    const limite = inteiroPositivo(filtros.limite, LIMITE_PADRAO, LIMITE_MAXIMO, 'limite');

    await registrarConsultaExterna(unidade, ator, { entidade: 'arquivo', permitida: true, origem });
    const { itens, total } = await unidade.vestigios.buscarNoArquivo({
      escopo: escopoDeLeitura(ator, agora),
      hash, categoria, processo: textoDeFiltro(filtros.processo, 'processo'), responsavel: textoDeFiltro(filtros.responsavel, 'responsavel'),
      limite, deslocamento: (pagina - 1) * limite,
    });
    return { itens: itens.map(paraItemDoArquivo), total, pagina, limite, categorias };
  }

  return { consultar };
}

module.exports = { criarCasosDeUsoDoArquivo, LIMITE_PADRAO, LIMITE_MAXIMO };
