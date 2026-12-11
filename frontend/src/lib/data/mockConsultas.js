// Autoria: Lucas Barros Mota (2026)
// Consultas do modo mock sobre a base { db, ledger }: pesquisa de vestígios, Arquivo, Painel, movimentações, procedimentos, usuários e
// "Seus vínculos". Mesma semântica e mesmo formato da API paginada (contrato em backend/contracts/consultas.json); a lógica de
// filtro, ordenação e paginação é de pesquisa.js. O escopo de vínculo (RN22) é aplicado aqui, antes da contagem e da página.
import { CATEGORIA_DO_TIPO } from '../domain/vestigio.js';
import { CONSULTAS, ESTADOS_CONHECIDOS, normalizarFiltros } from '../domain/consultas.js';
import { pendenciasDoPerfil, podeUsuario, sujeitoAVinculo } from '../policy.js';
import { paraRespostaDoVestigio, processoVisivel, temVinculoVigente } from './mockCore.js';
import {
  pesquisarVestigiosNaLista, vestigiosQueCasam, pesquisarProcedimentos, pesquisarUsuariosNaLista, pesquisarMovimentacoesNaLista,
} from './pesquisa.js';

const SEM_PERMISSAO = 'Seu perfil não tem permissão para esta ação.';
const TIPOS_DE_MOVIMENTACAO = new Set(CONSULTAS.movimentacoes.tipos);

function exigirAcao(ator, acao) {
  if (!podeUsuario(ator, acao)) throw new Error(SEM_PERMISSAO);
}

const vestigiosVisiveis = (base, ator, instante) =>
  base.db.vestigios.filter((v) => processoVisivel(base, ator, v.processoId, instante)).map((v) => paraRespostaDoVestigio(base, v));

const hashesDoVestigioNaBase = (base) => (vestigio) => [base.ledger[vestigio.id]?.hashVestigio, vestigio.anexo?.sha256].filter(Boolean);

const contextoDePesquisa = (base, ator) => ({ usuarioId: ator.id, hashesDoVestigio: hashesDoVestigioNaBase(base) });

const resposta = ({ itens, total, pagina, limite }, chave) => ({ [chave]: itens, total, pagina, limite });

/** GET /api/vestigios: página de vestígios (com o escopo de vínculo do usuário). */
export function pesquisarVestigiosDaBase(base, filtros, ator, instante) {
  const parametros = normalizarFiltros(CONSULTAS.vestigios.parametros, filtros);
  return resposta(pesquisarVestigiosNaLista(vestigiosVisiveis(base, ator, instante), parametros, contextoDePesquisa(base, ator)), 'vestigios');
}

/**
 * T-06: inventário do que está Armazenado. Os filtros do Arquivo são um subconjunto dos de vestígios, com o estado fixo.
 * Sem ordenação informada, o mais recente primeiro (como sempre foi o Arquivo).
 */
export function consultarArquivoDaBase(base, filtros, ator, instante) {
  exigirAcao(ator, 'consultarArquivo');
  const parametros = normalizarFiltros(CONSULTAS.arquivo.parametros, filtros);
  const { itens, total, pagina, limite } = pesquisarVestigiosNaLista(vestigiosVisiveis(base, ator, instante), parametros, contextoDePesquisa(base, ator), {
    ordenaveis: CONSULTAS.arquivo.ordenarPor, direcaoPadrao: 'desc', estadoFixo: CONSULTAS.arquivo.estadoFixo, permitidos: CONSULTAS.arquivo.parametros,
  });
  const categorias = Object.entries(CATEGORIA_DO_TIPO).map(([rotulo, codigo]) => ({ codigo, rotulo })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  return {
    itens: itens.map((v) => ({
      id: v.id, rotuloRE: v.rotuloRE, rotuloRC: v.rotuloRC, tipo: v.tipo, categoria: CATEGORIA_DO_TIPO[v.tipo] ?? null,
      processoId: v.processoId, procedimentoNumero: v.procedimentoNumero, procedimentoTipo: v.procedimentoTipo, procedimentoNome: v.procedimentoNome,
      descricao: v.descricao, atributos: v.atributos ?? null, estado: v.estado, responsavelId: v.responsavelId, responsavelNome: v.responsavelNome,
      hashVestigio: base.ledger[v.id].hashVestigio, anexo: v.anexo, simulado: true,
    })),
    total, pagina, limite, categorias,
  };
}

/** GET /api/painel: agregados no escopo do usuário e as pendências declarativas do perfil (contadas pelos mesmos filtros de B1). */
export function obterPainelDaBase(base, ator, instante) {
  const visiveis = vestigiosVisiveis(base, ator, instante);
  const contexto = contextoDePesquisa(base, ator);
  const porEstado = Object.fromEntries(ESTADOS_CONHECIDOS.map((estado) => [estado, 0]));
  for (const vestigio of visiveis) porEstado[vestigio.estado] += 1;
  return {
    porEstado,
    comprometidos: visiveis.filter((v) => v.custodiaComprometida).length,
    pendencias: pendenciasDoPerfil(ator).map(({ codigo, rotulo, caminho, filtros }) => (
      { codigo, rotulo, quantidade: vestigiosQueCasam(visiveis, filtros, contexto).length, caminho })),
    procedimentosVisiveis: base.db.processos.filter((p) => processoVisivel(base, ator, p.id, instante)).length,
  };
}

const paraProcedimentoDaTela = ({ id, numero, tipo, nomeOperacao }) => ({ id, numero, tipo, nomeOperacao });

/** GET /api/processos: procedimentos no escopo do usuário, por número ou nome da operação. */
export function pesquisarProcessosDaBase(base, filtros, ator, instante) {
  const parametros = normalizarFiltros(CONSULTAS.processos.parametros, filtros);
  const visiveis = base.db.processos.filter((p) => processoVisivel(base, ator, p.id, instante)).map(paraProcedimentoDaTela);
  return resposta(pesquisarProcedimentos(visiveis, parametros), 'processos');
}

const semSenha = ({ senha, ...usuario }) => ({ situacao: 'ATIVO', ...usuario });

/** GET /api/usuarios (só o administrador). */
export function pesquisarUsuariosDaBase(base, filtros, ator) {
  exigirAcao(ator, 'gerirUsuarios');
  const parametros = normalizarFiltros(CONSULTAS.usuarios.parametros, filtros);
  return resposta(pesquisarUsuariosNaLista(base.db.usuarios.map(semSenha), parametros), 'usuarios');
}

/** Cada remessa criada, recebida ou recusada dos vestígios visíveis, com os nomes já resolvidos. */
function movimentacoesDaBase(base, ator, instante) {
  const nomeDe = (id) => base.db.usuarios.find((u) => u.id === id)?.nome ?? null;
  const movimentacoes = [];
  for (const vestigio of vestigiosVisiveis(base, ator, instante)) {
    for (const evento of base.db.eventos[vestigio.id] ?? []) {
      if (!TIPOS_DE_MOVIMENTACAO.has(evento.tipo)) continue;
      const origemId = evento.detalhes?.origemId;
      const destinoId = evento.tipo === 'transferir' ? evento.detalhes?.destinoId : evento.autorId;
      movimentacoes.push({
        id: `${vestigio.id}-${evento.seq}`, vestigioId: vestigio.id, rotuloRE: vestigio.rotuloRE, rotuloRC: vestigio.rotuloRC, tipoVestigio: vestigio.tipo,
        tipo: evento.tipo, em: evento.em, de: evento.de, para: evento.para, origemNome: nomeDe(origemId), destinoNome: nomeDe(destinoId),
        autorNome: evento.autorNome, confirmado: true, ...(evento.detalhes?.lacreConferido === undefined ? {} : { lacreConferido: evento.detalhes.lacreConferido }),
        ordem: movimentacoes.length,
      });
    }
  }
  return movimentacoes;
}

/** GET /api/movimentacoes: remessas, da mais recente à mais antiga, com busca por rótulo. */
export function listarMovimentacoesDaBase(base, filtros, ator, instante) {
  const parametros = normalizarFiltros(CONSULTAS.movimentacoes.parametros, filtros);
  const { itens, total, pagina, limite } = pesquisarMovimentacoesNaLista(movimentacoesDaBase(base, ator, instante), parametros);
  return resposta({ itens: itens.map(({ rotuloRC, ordem, ...movimentacao }) => movimentacao), total, pagina, limite }, 'movimentacoes');
}

/** GET /api/meus-vinculos (R-07): vínculos vigentes e vencidos do próprio usuário; a contagem de vestígios só dos vigentes. */
export function listarMeusVinculosDaBase(base, ator, instante) {
  if (!sujeitoAVinculo(ator)) return { sujeitoAVinculo: false, vinculos: [] };
  const vinculos = (base.db.vinculos ?? [])
    .filter((v) => v.usuarioId === ator.id && !v.revogadoEm)
    .map((v) => {
      const processo = base.db.processos.find((p) => p.id === v.processoId);
      const vigente = temVinculoVigente(base, ator.id, v.processoId, instante);
      return {
        processo: paraProcedimentoDaTela(processo), validaAte: v.validaAte, situacao: vigente ? 'VIGENTE' : 'VENCIDO',
        vestigios: vigente ? base.db.vestigios.filter((x) => x.processoId === v.processoId).length : null,
      };
    });
  return { sujeitoAVinculo: true, vinculos };
}
