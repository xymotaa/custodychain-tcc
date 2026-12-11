// Autoria: Lucas Barros Mota (2026)
// Adaptador MOCK: persiste em localStorage e rotula tudo como simulado.
// Implementa o mesmo contrato de lib/data/index.js que a API real implementará.
import { ler, gravar } from './armazenamento.js';
import { construirSeeds } from './seeds.js';
import {
  aplicarEvento, conferirLacreDaRemessa, criarVestigio, verificar, adulterarNoBanco, listarLaudosDoVestigio, reunirPartesDoComprovante,
  processoVisivel, obterVisivel, paraRespostaDoVestigio, garantirProcedimento as garantirProcedimentoNaBase,
} from './mockCore.js';
import {
  pesquisarVestigiosDaBase, consultarArquivoDaBase, obterPainelDaBase, pesquisarProcessosDaBase, pesquisarUsuariosDaBase, listarMovimentacoesDaBase,
  listarMeusVinculosDaBase,
} from './mockConsultas.js';
import { definirSessao, limparSessao, usuarioLogado } from '../stores/session.js';
import { pode, perfisDeDestinoDe, CARGOS_POR_PERFIL, INSTITUICOES, sujeitoAVinculo } from '../policy.js';
import { montarComprovante, montarRelatorioDoProcesso } from './relatorios.js';

// v7: procedimentos com número e nome da operação (R-02) e a marca persistente de não conformidade (R-06); a base anterior é
// descartada sozinha ao abrir a demonstração.
// O mock NÃO grava o log de consultas externas (RN-T10): ele existe só na API real, e a demonstração o declara como simulado.
const CHAVE_BASE = 'cc.mock.base.v7';
let latenciaMs = 300; // deixa os estados de carregamento visíveis na demonstração

export const configurarLatencia = (ms) => {
  latenciaMs = ms;
};

const esperar = () => (latenciaMs > 0 ? new Promise((r) => setTimeout(r, latenciaMs)) : Promise.resolve());
const clonar = (valor) => structuredClone(valor);
// Entradas passam por serialização, como passariam pela rede (aceita proxies de $state).
const viaRede = (valor) => JSON.parse(JSON.stringify(valor));
const agora = () => new Date().toISOString();

const carregarBase = async () => ler(CHAVE_BASE) ?? (await construirSeeds());

const persistir = (base) => gravar(CHAVE_BASE, base);

/** Executa uma operação sobre a base e persiste só se ela terminar sem erro. */
async function comBase(operacao) {
  await esperar();
  const base = await carregarBase();
  const resultado = await operacao(base);
  persistir(base);
  return clonar(resultado);
}

const semSenha = ({ senha, ...usuario }) => usuario;

export async function login({ login: nomeLogin, senha }) {
  await esperar();
  const base = await carregarBase();
  const usuario = base.db.usuarios.find((u) => u.login === nomeLogin?.trim() && u.senha === senha);
  if (!usuario) throw new Error('Usuário ou senha inválidos.');
  definirSessao(usuario);
  return semSenha(usuario);
}

export async function logout() {
  limparSessao();
}

// Quem é sujeito a vínculo (Externo, Delegado) só vê o que está vinculado a ele; as listas nunca dão erro, só vêm vazias.
// As consultas paginadas têm a mesma semântica da API (pesquisa.js e mockConsultas.js).
export const pesquisarVestigios = (filtros) => comBase((b) => pesquisarVestigiosDaBase(b, viaRede(filtros ?? {}), usuarioLogado(), agora()));

export const obterPainel = () => comBase((b) => obterPainelDaBase(b, usuarioLogado(), agora()));

export const listarMovimentacoes = (filtros) => comBase((b) => listarMovimentacoesDaBase(b, viaRede(filtros ?? {}), usuarioLogado(), agora()));

export const pesquisarProcessos = (filtros) => comBase((b) => pesquisarProcessosDaBase(b, viaRede(filtros ?? {}), usuarioLogado(), agora()));

export const pesquisarUsuarios = (filtros) => comBase((b) => pesquisarUsuariosDaBase(b, viaRede(filtros ?? {}), usuarioLogado()));

export const listarMeusVinculos = () => comBase((b) => listarMeusVinculosDaBase(b, usuarioLogado(), agora()));

export const obterVestigio = (id) => comBase((b) => paraRespostaDoVestigio(b, obterVisivel(b, id, usuarioLogado(), agora())));

/** R-08: cria ou reaproveita o procedimento pelo número (mesma semântica de POST /api/processos). */
export const garantirProcedimento = (entrada) => comBase((b) => garantirProcedimentoNaBase(b, viaRede(entrada ?? {}), usuarioLogado(), agora()));

export const cadastrarVestigio = (entrada) => comBase((b) => criarVestigio(b, viaRede(entrada), usuarioLogado(), agora()));

export const registrarEvento = (comando) => comBase((b) => aplicarEvento(b, viaRede(comando), usuarioLogado(), agora()));

/** T-04: confere o lacre antes de registrar o recebimento; só o booleano `confere`, nada é gravado. */
export const conferirLacre = ({ vestigioId, lacreInformado }) =>
  comBase((b) => conferirLacreDaRemessa(b, vestigioId, lacreInformado, usuarioLogado()));

/** C4: versões do laudo do vestígio, com o selo de simulado. */
export const listarLaudos = (vestigioId) =>
  comBase((b) => ({ laudos: listarLaudosDoVestigio(b, vestigioId, usuarioLogado()), geradoEm: agora(), simulado: true }));

/** C4/T-08: comprovante do vestígio (hash, carimbo, txId e bloco por evento, resultado do verificador). */
export const comprovanteDoVestigio = (vestigioId) =>
  comBase(async (b) => montarComprovante({ ...(await reunirPartesDoComprovante(b, vestigioId, usuarioLogado())), geradoEm: agora(), simulado: true }));

/** C4/T-08: relatório de um processo, com um resumo por vestígio. */
export const relatorioDoProcesso = (processoId) =>
  comBase(async (b) => {
    const processo = b.db.processos.find((p) => p.id === processoId && processoVisivel(b, usuarioLogado(), p.id, agora()));
    if (!processo) throw new Error('Processo não encontrado.');
    const geradoEm = agora();
    const comprovantes = [];
    for (const v of b.db.vestigios.filter((x) => x.processoId === processoId)) {
      comprovantes.push(montarComprovante({ ...(await reunirPartesDoComprovante(b, v.id, usuarioLogado())), geradoEm, simulado: true }));
    }
    return montarRelatorioDoProcesso({ processo, comprovantes, geradoEm, simulado: true });
  });

export const linhaDoTempo = (vestigioId) => comBase((b) => {
  obterVisivel(b, vestigioId, usuarioLogado(), agora());
  return b.db.eventos[vestigioId] ?? [];
});

export const verificarIntegridade = (vestigioId) => comBase((b) => {
  obterVisivel(b, vestigioId, usuarioLogado(), agora());
  return verificar(b, vestigioId);
});

/** Candidatos a destinatário: usuários que podem receber, menos quem está logado. */
export const listarDestinatarios = () =>
  comBase((b) => b.db.usuarios.filter((u) => u.id !== usuarioLogado().id && pode(u.perfil, 'receber')
    && perfisDeDestinoDe(usuarioLogado()).includes(u.perfil)).map(semSenha));

export const consultarArquivo = (filtros) => comBase((b) => consultarArquivoDaBase(b, viaRede(filtros ?? {}), usuarioLogado(), agora()));

/** Mesma regra de cargos.js da API: cargo por perfil, instituição só para a defesa, matrícula opcional. */
function exigirCargoValido({ perfil, cargo, instituicao }) {
  const regra = CARGOS_POR_PERFIL[perfil];
  if (!regra) {
    if (cargo || instituicao) throw new Error('Este perfil não tem cargo.');
    return;
  }
  if (!cargo) {
    if (regra.obrigatorio) throw new Error('Informe o cargo do usuário externo (magistrado, ministério público ou defesa).');
    if (instituicao) throw new Error('A instituição só se aplica à defesa.');
    return;
  }
  if (!regra.cargos.includes(cargo)) throw new Error('Cargo inválido para o perfil.');
  if (instituicao && cargo !== 'ADVOGADO') throw new Error('A instituição só se aplica à defesa.');
  if (instituicao && !Object.values(INSTITUICOES).includes(instituicao)) throw new Error('Instituição inválida (OAB ou DPE).');
}

export const criarUsuario = ({ nome, login: nomeLogin, senha, perfil, cargo, instituicao, matricula }) =>
  comBase((b) => {
    const ator = usuarioLogado();
    if (!pode(ator.perfil, 'gerirUsuarios')) throw new Error('Somente o administrador gerencia usuários.');
    if (![nome, nomeLogin, senha].every((t) => t?.trim())) throw new Error('Preencha nome, login e senha.');
    if (b.db.usuarios.some((u) => u.login === nomeLogin.trim())) throw new Error('Este login já está em uso.');
    exigirCargoValido({ perfil, cargo, instituicao });
    const usuario = {
      id: `u-${b.db.usuarios.length + 1}-${Date.now().toString(36)}`, nome: nome.trim(), login: nomeLogin.trim(), senha, perfil,
      ...(cargo ? { cargo } : {}), ...(instituicao ? { instituicao } : {}), ...(matricula?.trim() ? { matricula: matricula.trim() } : {}),
    };
    b.db.usuarios.push(usuario);
    return semSenha(usuario);
  });

// Vínculos (só o administrador). O mock guarda nome, tamanho e hash do documento, como a API; não há envio de arquivo.

function exigirAdministradorDeVinculos() {
  const ator = usuarioLogado();
  if (!pode(ator.perfil, 'gerirVinculos')) throw new Error('Seu perfil não tem permissão para esta ação.');
  return ator;
}

function exigirUsuarioSujeitoAVinculo(b, usuarioId) {
  const usuario = b.db.usuarios.find((u) => u.id === usuarioId);
  if (!usuario) throw new Error('Usuário não encontrado.');
  if (!sujeitoAVinculo(usuario)) throw new Error('Só o usuário externo ou o delegado tem vínculo com procedimento.');
  return usuario;
}

const paraVinculoDaTela = (b, vinculo, instante) => {
  const processo = b.db.processos.find((p) => p.id === vinculo.processoId);
  return {
    id: vinculo.id, processoId: vinculo.processoId, procedimentoNumero: processo.numero, procedimentoNome: processo.nomeOperacao, procedimentoTipo: processo.tipo, documento: vinculo.documento,
    validaAte: vinculo.validaAte, situacao: vinculo.validaAte && Date.parse(vinculo.validaAte) <= Date.parse(instante) ? 'VENCIDO' : 'VIGENTE',
    concedidoEm: vinculo.concedidoEm, concedidoPorNome: b.db.usuarios.find((u) => u.id === vinculo.concedidoPorId)?.nome ?? null,
    criadoPeloTitular: vinculo.concedidoPorId === vinculo.usuarioId,
  };
};

export const listarVinculos = (usuarioId) =>
  comBase((b) => {
    exigirAdministradorDeVinculos();
    exigirUsuarioSujeitoAVinculo(b, usuarioId);
    return (b.db.vinculos ?? []).filter((v) => v.usuarioId === usuarioId && !v.revogadoEm).map((v) => paraVinculoDaTela(b, v, agora()));
  });

export const concederVinculo = ({ usuarioId, processoId, documento, validaAte }) =>
  comBase((b) => {
    const ator = exigirAdministradorDeVinculos();
    exigirUsuarioSujeitoAVinculo(b, usuarioId);
    if (!b.db.processos.some((p) => p.id === processoId)) throw new Error('Selecione um processo válido.');
    if (!documento?.nome?.trim() || !documento.sha256 || !documento.tipo) throw new Error('Informe o documento do vínculo.');
    const instante = agora();
    if (validaAte && Date.parse(validaAte) <= Date.parse(instante)) throw new Error('A validade do vínculo deve estar no futuro.');
    const vinculos = (b.db.vinculos ??= []);
    const atual = vinculos.find((v) => v.usuarioId === usuarioId && v.processoId === processoId && !v.revogadoEm);
    if (atual && !(atual.validaAte && Date.parse(atual.validaAte) <= Date.parse(instante))) {
      throw new Error('Este usuário já tem vínculo vigente com o procedimento. Revogue-o antes de conceder outro.');
    }
    if (atual) atual.revogadoEm = instante; // o vencido é revogado e o novo é criado (como na API)
    const vinculo = {
      id: `vn-${vinculos.length + 1}`, usuarioId, processoId, validaAte: validaAte ?? null, concedidoPorId: ator.id, concedidoEm: instante, revogadoEm: null,
      documento: { tipo: documento.tipo, numero: documento.numero?.trim() || null, nome: documento.nome, tamanho: documento.tamanho, sha256: documento.sha256 },
    };
    vinculos.push(vinculo);
    return paraVinculoDaTela(b, vinculo, instante);
  });

export const revogarVinculo = ({ usuarioId, vinculoId }) =>
  comBase((b) => {
    exigirAdministradorDeVinculos();
    exigirUsuarioSujeitoAVinculo(b, usuarioId);
    const vinculo = (b.db.vinculos ?? []).find((v) => v.id === vinculoId && v.usuarioId === usuarioId);
    if (!vinculo) throw new Error('Vínculo não encontrado.');
    if (vinculo.revogadoEm) throw new Error('Este vínculo já foi revogado.');
    vinculo.revogadoEm = agora();
    return { id: vinculo.id, revogadoEm: vinculo.revogadoEm };
  });

// Operações exclusivas da demonstração (não existem no contrato da API real).

export const simularAdulteracao = (vestigioId) => comBase((b) => adulterarNoBanco(b, vestigioId));

export async function reiniciarDemonstracao() {
  await esperar();
  const base = await construirSeeds();
  persistir(base);
  const atual = ler('cc.sessao');
  if (atual && !base.db.usuarios.some((u) => u.id === atual.id)) limparSessao();
}
