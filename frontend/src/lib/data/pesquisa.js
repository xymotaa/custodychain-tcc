// Autoria: Lucas Barros Mota (2026)
// Consultas do modo mock: filtros, ordenação, paginação e busca por rótulo, com a MESMA semântica da API paginada (contrato em
// backend/contracts/consultas.json). Módulo puro: recebe as linhas já projetadas e já restritas ao escopo de vínculo do usuário
// (o escopo é de quem chama), nunca lê base, sessão nem relógio.
import { CONSULTAS, ESTADOS_CONHECIDOS, ehRotuloExato } from '../domain/consultas.js';
import { CATEGORIA_DO_TIPO, lacresConferem } from '../domain/vestigio.js';

const PADRAO_SHA256 = /^[0-9a-f]{64}$/;
const PADRAO_INSTANTE_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/; // o da API: ISO 8601 em UTC, com o sufixo Z
const CATEGORIAS = new Set(Object.values(CATEGORIA_DO_TIPO));
const { paginacao, textoMaximo } = CONSULTAS;

const invalido = (nome) => new Error(`Parâmetro inválido: ${nome}.`);

/** Número da ordem de cadastro, a partir do id ("v-012" -> 12): o `v.id` do servidor. */
export const ordemDeCadastro = (id) => Number(String(id).replace(/\D/g, '')) || 0;

const inteiroEntre = (texto, minimo, maximo, nome) => {
  const numero = Number(texto);
  if (!/^\d+$/.test(String(texto)) || numero < minimo || numero > maximo) throw invalido(nome);
  return numero;
};

function texto(parametros, nome) {
  const valor = parametros[nome];
  if (valor === undefined) return undefined;
  if (valor.length > textoMaximo) throw invalido(nome);
  return valor;
}

function dentroDe(parametros, nome, validos) {
  const valor = parametros[nome];
  if (valor !== undefined && !validos.includes(valor)) throw invalido(nome);
  return valor;
}

function instante(parametros, nome) {
  const valor = parametros[nome];
  if (valor === undefined) return undefined;
  const ms = PADRAO_INSTANTE_UTC.test(valor) ? Date.parse(valor) : Number.NaN;
  // Data real: "2026-02-31T00:00:00Z" o JS normaliza, a API recusa (o dia volta diferente).
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== valor.slice(0, 10)) throw invalido(nome);
  return ms;
}

export function lerPaginacao(parametros) {
  return {
    pagina: parametros.pagina === undefined ? paginacao.paginaMinima : inteiroEntre(parametros.pagina, paginacao.paginaMinima, paginacao.paginaMaxima, 'pagina'),
    limite: parametros.limite === undefined ? paginacao.limitePadrao : inteiroEntre(parametros.limite, paginacao.limiteMinimo, paginacao.limiteMaximo, 'limite'),
  };
}

/** Valida e converte os parâmetros (texto) de uma consulta de vestígios. Lança o 400 da API como Error. */
function lerFiltrosDeVestigios(parametros, ordenaveis, direcaoPadrao) {
  const estado = parametros.estado?.split(',').map((e) => e.trim());
  if (estado && !estado.every((e) => ESTADOS_CONHECIDOS.includes(e))) throw invalido('estado');
  const hash = parametros.hash?.toLowerCase(); // a API também aceita maiúsculas
  if (hash !== undefined && !PADRAO_SHA256.test(hash)) throw invalido('hash');
  const categoria = parametros.categoria;
  if (categoria !== undefined && !CATEGORIAS.has(categoria)) throw invalido('categoria');
  return {
    ...lerPaginacao(parametros),
    ordenarPor: dentroDe(parametros, 'ordenarPor', ordenaveis) ?? CONSULTAS.vestigios.ordenarPorPadrao,
    direcao: dentroDe(parametros, 'direcao', CONSULTAS.vestigios.direcao) ?? direcaoPadrao,
    rotulo: texto(parametros, 'rotulo'),
    procedimento: texto(parametros, 'procedimento'),
    processoId: parametros.processoId,
    estado,
    categoria,
    hash,
    responsavel: texto(parametros, 'responsavel'),
    lacre: texto(parametros, 'lacre'),
    coletaDe: instante(parametros, 'coletaDe'),
    coletaAte: instante(parametros, 'coletaAte'),
    custodiante: dentroDe(parametros, 'custodiante', CONSULTAS.vestigios.custodiante),
    transitoPara: dentroDe(parametros, 'transitoPara', CONSULTAS.vestigios.transitoPara),
    destinacao: dentroDe(parametros, 'destinacao', CONSULTAS.vestigios.destinacao),
    comprometida: dentroDe(parametros, 'comprometida', CONSULTAS.vestigios.comprometida),
  };
}

const contem = (alvo, trecho) => String(alvo ?? '').toLowerCase().includes(trecho.trim().toLowerCase());

/** D-1: formato do RE completo = igualdade com o RE (sem diferenciar maiúsculas); outro texto = trecho em RE ou RC. */
export function casaComRotulo(vestigio, busca) {
  if (ehRotuloExato(busca)) return vestigio.rotuloRE.toLowerCase() === busca.trim().toLowerCase();
  return contem(vestigio.rotuloRE, busca) || contem(vestigio.rotuloRC, busca);
}

const determinada = (vestigio) => vestigio.destinacao?.situacao === 'DETERMINADA';
// NENHUMA: sem destinação ativa (a revogada some do vestígio; a executada continua nele, como na API).
const semDestinacao = (vestigio) => !vestigio.destinacao;

/**
 * @param {object} vestigio vestígio projetado (com procedimentoNumero/Nome e responsavelNome)
 * @param {ReturnType<typeof lerFiltrosDeVestigios>} f
 * @param {{ usuarioId: string, hashesDoVestigio: (vestigio: object) => string[] }} contexto
 */
function casaComOsFiltros(vestigio, f, { usuarioId, hashesDoVestigio }) {
  const momentoDaColeta = Date.parse(vestigio.dataHoraColeta);
  return (f.rotulo === undefined || casaComRotulo(vestigio, f.rotulo))
    && (f.procedimento === undefined || contem(vestigio.procedimentoNumero, f.procedimento) || contem(vestigio.procedimentoNome, f.procedimento))
    && (f.processoId === undefined || vestigio.processoId === f.processoId)
    && (f.estado === undefined || f.estado.includes(vestigio.estado))
    && (f.categoria === undefined || CATEGORIA_DO_TIPO[vestigio.tipo] === f.categoria)
    && (f.hash === undefined || hashesDoVestigio(vestigio).includes(f.hash))
    && (f.responsavel === undefined || contem(vestigio.responsavelNome, f.responsavel))
    && (f.lacre === undefined || [vestigio.lacre, vestigio.lacreVigente].some((lacre) => lacre && lacresConferem(lacre, f.lacre)))
    && (f.coletaDe === undefined || momentoDaColeta >= f.coletaDe)
    && (f.coletaAte === undefined || momentoDaColeta <= f.coletaAte)
    && (f.custodiante === undefined || vestigio.responsavelId === usuarioId)
    && (f.transitoPara === undefined || (vestigio.estado === 'EmTransporte' && vestigio.transferencia?.destinoId === usuarioId))
    && (f.destinacao === undefined || (f.destinacao === 'DETERMINADA' ? determinada(vestigio) : semDestinacao(vestigio)))
    && (f.comprometida === undefined || vestigio.custodiaComprometida === true);
}

const compararTexto = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { sensitivity: 'base' });

const CHAVES_DE_ORDENACAO = Object.freeze({
  cadastro: (v) => ordemDeCadastro(v.id),
  rotulo: (v) => ordemDeCadastro(v.id), // o RE passa de 4 dígitos: a ordem alfabética quebraria (SPEC, decisão 9)
  estado: (v) => v.estado,
  tipo: (v) => v.tipo,
  procedimento: (v) => v.procedimentoNumero,
  coleta: (v) => v.dataHoraColeta,
});

function comparar(chave, direcao) {
  const sentido = direcao === 'desc' ? -1 : 1;
  return (a, b) => {
    const x = chave(a);
    const y = chave(b);
    const principal = typeof x === 'number' ? x - y : compararTexto(x, y);
    return principal * sentido || ordemDeCadastro(a.id) - ordemDeCadastro(b.id); // desempate: v.id, sempre crescente
  };
}

/**
 * Filtra, ordena e pagina os vestígios visíveis ao usuário.
 * @param {object[]} vestigios já no escopo de vínculo do usuário
 * @param {Record<string, string>} parametros parâmetros de consulta (texto), já normalizados
 * @param {{ usuarioId: string, hashesDoVestigio: (vestigio: object) => string[] }} contexto
 * @param {{ ordenaveis?: readonly string[], direcaoPadrao?: string, estadoFixo?: string, permitidos?: readonly string[] }} [regras]
 */
export function pesquisarVestigiosNaLista(vestigios, parametros, contexto, regras = {}) {
  const {
    ordenaveis = CONSULTAS.vestigios.ordenarPor, direcaoPadrao = CONSULTAS.vestigios.direcaoPadrao, estadoFixo, permitidos = CONSULTAS.vestigios.parametros,
  } = regras;
  for (const nome of Object.keys(parametros)) if (!permitidos.includes(nome)) throw invalido(nome);
  const filtros = lerFiltrosDeVestigios(parametros, ordenaveis, direcaoPadrao);
  if (estadoFixo) filtros.estado = [estadoFixo];
  const selecionados = vestigios.filter((v) => casaComOsFiltros(v, filtros, contexto))
    .sort(comparar(CHAVES_DE_ORDENACAO[filtros.ordenarPor], filtros.direcao));
  const { pagina, limite } = filtros;
  return { itens: selecionados.slice((pagina - 1) * limite, pagina * limite), total: selecionados.length, pagina, limite };
}

/** Os vestígios que casam com os filtros, sem paginar nem ordenar: as contagens do Painel e as pendências. */
export function vestigiosQueCasam(vestigios, parametros, contexto) {
  const filtros = lerFiltrosDeVestigios(parametros, CONSULTAS.vestigios.ordenarPor, CONSULTAS.vestigios.direcaoPadrao);
  return vestigios.filter((v) => casaComOsFiltros(v, filtros, contexto));
}

/** Procedimentos ativos por texto (número ou nome da operação) e tipo, ordenados por número. `processos` já no escopo de vínculo. */
export function pesquisarProcedimentos(processos, parametros) {
  for (const nome of Object.keys(parametros)) if (!CONSULTAS.processos.parametros.includes(nome)) throw invalido(nome);
  const { pagina, limite } = lerPaginacao(parametros);
  const busca = texto(parametros, 'texto');
  const tipo = dentroDe(parametros, 'tipo', CONSULTAS.processos.tipos);
  const selecionados = processos
    .filter((p) => (busca === undefined || contem(p.numero, busca) || contem(p.nomeOperacao, busca)) && (tipo === undefined || p.tipo === tipo))
    .sort((a, b) => compararTexto(a.numero, b.numero) || compararTexto(a.id, b.id));
  return { itens: selecionados.slice((pagina - 1) * limite, pagina * limite), total: selecionados.length, pagina, limite };
}

/** Usuários por nome ou login (sem diferenciar maiúsculas nem acentos), perfil, cargo, instituição e situação; ordenados por nome. */
export function pesquisarUsuariosNaLista(usuarios, parametros) {
  for (const nome of Object.keys(parametros)) if (!CONSULTAS.usuarios.parametros.includes(nome)) throw invalido(nome);
  const { pagina, limite } = lerPaginacao(parametros);
  const busca = texto(parametros, 'texto');
  const situacao = dentroDe(parametros, 'situacao', CONSULTAS.usuarios.situacoes);
  const cargo = dentroDe(parametros, 'cargo', CONSULTAS.usuarios.cargos);
  const instituicao = dentroDe(parametros, 'instituicao', CONSULTAS.usuarios.instituicoes);
  const semAcento = (valor) => String(valor ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const selecionados = usuarios
    .filter((u) => (busca === undefined || [u.nome, u.login].some((campo) => semAcento(campo).includes(semAcento(busca))))
      && (parametros.perfil === undefined || u.perfil === parametros.perfil)
      && (cargo === undefined || u.cargo === cargo)
      && (instituicao === undefined || u.instituicao === instituicao)
      && (situacao === undefined || (u.situacao ?? 'ATIVO') === situacao))
    .sort((a, b) => compararTexto(a.nome, b.nome) || compararTexto(a.id, b.id));
  return { itens: selecionados.slice((pagina - 1) * limite, pagina * limite), total: selecionados.length, pagina, limite };
}

/** Movimentações (do mais recente ao mais antigo), com busca opcional por rótulo do vestígio (mesma regra D-1). */
export function pesquisarMovimentacoesNaLista(movimentacoes, parametros) {
  for (const nome of Object.keys(parametros)) if (!CONSULTAS.movimentacoes.parametros.includes(nome)) throw invalido(nome);
  const { pagina, limite } = lerPaginacao(parametros);
  const busca = texto(parametros, 'rotulo');
  const selecionadas = movimentacoes
    .filter((m) => busca === undefined || casaComRotulo({ rotuloRE: m.rotuloRE, rotuloRC: m.rotuloRC ?? '' }, busca))
    .sort((a, b) => b.em.localeCompare(a.em) || b.ordem - a.ordem);
  return { itens: selecionadas.slice((pagina - 1) * limite, pagina * limite), total: selecionadas.length, pagina, limite };
}
