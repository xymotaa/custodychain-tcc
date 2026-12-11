// Autoria: Lucas Barros Mota (2026)
// Espelho VISUAL da matriz de permissões (Quadro 10): decide o que cada perfil enxerga.
// Não é controle de acesso. No futuro, a API decidirá e rejeitará o que não for permitido.
import { ESTADOS } from './domain/estados.js';

export const PERFIS = Object.freeze({
  ADMINISTRADOR: 'administrador',
  CENTRAL: 'central',
  COLETOR: 'coletor',
  PERITO: 'perito',
  EXTERNO: 'externo',
});

export const ROTULO_PERFIL = Object.freeze({
  [PERFIS.ADMINISTRADOR]: 'Administrador',
  [PERFIS.CENTRAL]: 'Central de Custódia',
  [PERFIS.COLETOR]: 'Agente Coletor',
  [PERFIS.PERITO]: 'Perito',
  [PERFIS.EXTERNO]: 'Órgão externo',
});

/**
 * Cargo do usuário (a API grava os mesmos códigos). EXTERNO: JUIZ (magistrado), MINISTERIO_PUBLICO ou ADVOGADO (defesa);
 * COLETOR: DELEGADO (opcional; o COLETOR sem cargo é o Agente coletor). A API é a autoridade; aqui só se esconde o que não cabe.
 */
export const CARGOS = Object.freeze({ JUIZ: 'JUIZ', MINISTERIO_PUBLICO: 'MINISTERIO_PUBLICO', ADVOGADO: 'ADVOGADO', DELEGADO: 'DELEGADO' });

export const ROTULO_CARGO = Object.freeze({
  [CARGOS.JUIZ]: 'Magistrado (juiz)',
  [CARGOS.MINISTERIO_PUBLICO]: 'Ministério Público',
  [CARGOS.ADVOGADO]: 'Defesa',
  [CARGOS.DELEGADO]: 'Delegado',
});

export const INSTITUICOES = Object.freeze({ OAB: 'OAB', DPE: 'DPE' });
export const ROTULO_INSTITUICAO = Object.freeze({ [INSTITUICOES.OAB]: 'OAB', [INSTITUICOES.DPE]: 'Defensoria Pública (DPE)' });

/** Cargos que cada perfil admite no cadastro de usuário (T-10). `obrigatorio`: o perfil Externo não existe sem cargo. */
export const CARGOS_POR_PERFIL = Object.freeze({
  externo: { obrigatorio: true, cargos: [CARGOS.JUIZ, CARGOS.MINISTERIO_PUBLICO, CARGOS.ADVOGADO] },
  coletor: { obrigatorio: false, cargos: [CARGOS.DELEGADO] },
});

const { ADMINISTRADOR, CENTRAL, COLETOR, PERITO, EXTERNO } = PERFIS;

export const ACOES = Object.freeze({
  // Teto do perfil, igual ao chaincode: o Externo entra por causa do Ministério Público (cadastra a FAV e encaminha à Central);
  // juiz e defesa nunca (podeUsuario aplica o cargo).
  cadastrar: [CENTRAL, COLETOR, EXTERNO],
  movimentar: [CENTRAL, COLETOR, PERITO, EXTERNO], // o Perito devolve à Central depois da perícia (D2)
  receber: [CENTRAL, PERITO], // receber e recusar
  iniciarPericia: [PERITO],
  emitirLaudo: [PERITO],
  resselar: [PERITO], // R1: o lacre rompido ao iniciar a perícia é substituído antes de o vestígio seguir
  armazenar: [CENTRAL],
  // Destinação em três atos. Determinar e revogar: teto do perfil, igual ao chaincode (o Coletor entra por causa do Delegado; o Agente
  // coletor, sem cargo, nunca determina; quem determina de fato: podeDecidirDestinacao). Executar: a Central custodiante (RN16).
  autorizarDestinacao: [COLETOR, EXTERNO],
  executarDestinacao: [CENTRAL],
  consultarArquivo: [ADMINISTRADOR, CENTRAL, PERITO, EXTERNO],
  verificar: [ADMINISTRADOR, CENTRAL, PERITO, EXTERNO],
  gerarRelatorio: [ADMINISTRADOR, CENTRAL, PERITO, EXTERNO], // T-08: relatório do processo e comprovante do vestígio
  gerirUsuarios: [ADMINISTRADOR],
  gerirVinculos: [ADMINISTRADOR], // conceder e revogar o vínculo de usuário a procedimento (T-10)
});

/** Ações que o cargo concede além do perfil (espelho de ACOES_POR_CARGO da API). */
export const ACOES_POR_CARGO = Object.freeze({
  [CARGOS.DELEGADO]: ['consultarArquivo', 'verificar', 'gerarRelatorio'],
});

export const pode = (perfil, acao) => Boolean(ACOES[acao]?.includes(perfil));

/**
 * Perfis que podem receber o que o usuário envia (espelho de perfisDeDestinoDe da API; regra do coorientador, 27/11/2026:
 * Delegado > Transporte > Custódia). O Delegado e o Ministério Público só enviam à Central; os demais, a quem recebe.
 */
export function perfisDeDestinoDe(usuario) {
  const soCentral = (usuario?.perfil === COLETOR && usuario.cargo === CARGOS.DELEGADO)
    || (usuario?.perfil === EXTERNO && usuario.cargo === CARGOS.MINISTERIO_PUBLICO);
  return soCentral ? [CENTRAL] : [CENTRAL, PERITO];
}

/** Cargos que liberam, para o perfil Externo, as ações cujo teto o inclui (espelho de CARGOS_DO_EXTERNO_POR_ACAO da API). */
const CARGOS_DO_EXTERNO_POR_ACAO = Object.freeze({
  cadastrar: [CARGOS.MINISTERIO_PUBLICO],
  movimentar: [CARGOS.MINISTERIO_PUBLICO],
});

/**
 * Perfil OU cargo. Para determinar destinação o Coletor só conta com o cargo de Delegado (sem ele é Agente coletor); para registrar
 * e encaminhar vestígios o Externo só conta com o cargo de Ministério Público.
 */
export function podeUsuario(usuario, acao) {
  if (ACOES_POR_CARGO[usuario?.cargo]?.includes(acao)) return true;
  if (acao === 'autorizarDestinacao' && usuario?.perfil === COLETOR) return usuario.cargo === CARGOS.DELEGADO;
  if (usuario?.perfil === EXTERNO && CARGOS_DO_EXTERNO_POR_ACAO[acao]) return CARGOS_DO_EXTERNO_POR_ACAO[acao].includes(usuario.cargo);
  return pode(usuario?.perfil, acao);
}

/** Só enxerga os procedimentos vinculados a ele: Externo (qualquer cargo) e Delegado. Os demais perfis têm a visão global. */
export const sujeitoAVinculo = (usuario) => usuario?.perfil === EXTERNO || (usuario?.perfil === COLETOR && usuario?.cargo === CARGOS.DELEGADO);

export const TIPOS_DE_PROCEDIMENTO = Object.freeze({ INQUERITO: 'INQUERITO', PROCESSO: 'PROCESSO', PIC: 'PIC', NOTICIA_DE_FATO: 'NOTICIA_DE_FATO' });
export const ROTULO_PROCEDIMENTO = Object.freeze({ INQUERITO: 'Inquérito', PROCESSO: 'Processo', PIC: 'PIC', NOTICIA_DE_FATO: 'Notícia de fato' });

/** Confirmado em 25/11 (Rodrigo): no inquérito o delegado determina apenas a devolução ao interessado (espelho de domain/destinacao.js da API). */
export const TIPOS_QUE_O_DELEGADO_DETERMINA = Object.freeze(['DEVOLUCAO_INTERESSADO']);

/**
 * `{ permitido, mensagem? }`: quem determina a destinação, por cargo, tipo do procedimento e tipo da destinação (espelho da API).
 * O delegado só em INQUÉRITO policial (PIC e notícia de fato são do Ministério Público e não contam); o juiz em qualquer procedimento.
 */
export function decisaoDeDestinacao(usuario, procedimentoTipo, tipoDestinacao) {
  if (usuario?.cargo === CARGOS.JUIZ) return { permitido: true };
  if (usuario?.cargo === CARGOS.DELEGADO) {
    if (procedimentoTipo !== TIPOS_DE_PROCEDIMENTO.INQUERITO) return { permitido: false, mensagem: 'Fora do inquérito policial, a destinação é determinada pelo magistrado.' };
    return TIPOS_QUE_O_DELEGADO_DETERMINA.includes(tipoDestinacao)
      ? { permitido: true } : { permitido: false, mensagem: 'No inquérito, o delegado só determina: devolução ao interessado.' };
  }
  return { permitido: false, mensagem: 'Somente o magistrado ou, no inquérito, o delegado determinam a destinação.' };
}

/**
 * `{ permitido, mensagem? }`: quem REVOGA a determinação (espelho de podeRevogarDeterminacao da API): o magistrado revoga qualquer
 * uma, inclusive a do delegado; o delegado só a que ele mesmo determinou (pelo id do determinante), nunca a do magistrado.
 */
export function decisaoDeRevogacao(usuario, determinante) {
  if (usuario?.cargo === CARGOS.JUIZ) return { permitido: true };
  if (usuario?.cargo !== CARGOS.DELEGADO) return { permitido: false, mensagem: 'Somente o magistrado ou o delegado que determinou a destinação podem revogá-la.' };
  if (determinante?.id !== undefined && determinante.id === usuario.id) return { permitido: true };
  return {
    permitido: false,
    mensagem: determinante?.cargo === CARGOS.JUIZ
      ? 'Esta destinação foi determinada pelo magistrado: o delegado não pode revogá-la.'
      : 'O delegado só revoga a destinação que ele mesmo determinou.',
  };
}

/** O usuário pode revogar a determinação aguardando execução deste vestígio? (a API é quem decide). */
export const podeRevogarDestinacao = (usuario, vestigio) =>
  podeUsuario(usuario, 'autorizarDestinacao') && decisaoDeRevogacao(usuario, vestigio?.destinacao?.determinante).permitido;

/** O usuário pode determinar a destinação deste vestígio? (a API é quem decide). */
export const podeDecidirDestinacao = (usuario, vestigio, tipoDestinacao = vestigio?.destinacao?.tipo) =>
  podeUsuario(usuario, 'autorizarDestinacao') && decisaoDeDestinacao(usuario, vestigio?.procedimentoTipo, tipoDestinacao).permitido;

/** "Órgão externo · Magistrado (juiz)", "Agente coletor · Delegado"; só o perfil para quem não tem cargo. */
export const rotuloDoUsuario = (usuario) => (usuario?.cargo ? `${ROTULO_PERFIL[usuario.perfil]} · ${ROTULO_CARGO[usuario.cargo] ?? usuario.cargo}` : ROTULO_PERFIL[usuario?.perfil]);

/** Rotas protegidas e entradas de menu. `menu` ausente = rota sem item na barra lateral. */
export const ROTAS = Object.freeze([
  { caminho: '/painel', acao: null, menu: { rotulo: 'Painel', icone: 'dashboard' } },
  { caminho: '/vestigios/novo', acao: 'cadastrar', menu: { rotulo: 'Cadastrar vestígio', icone: 'package-plus' } },
  { caminho: '/movimentacoes', acao: 'movimentar', menu: { rotulo: 'Movimentações', icone: 'transfer' } },
  { caminho: '/recebimento', acao: 'receber', menu: { rotulo: 'Recebimento', icone: 'inbox' } },
  { caminho: '/pericia', acao: ['iniciarPericia', 'emitirLaudo'], menu: { rotulo: 'Perícia', icone: 'flask' } },
  { caminho: '/pericia/:id', acao: ['iniciarPericia', 'emitirLaudo'] },
  { caminho: '/arquivo', acao: 'consultarArquivo', menu: { rotulo: 'Arquivo', icone: 'archive' } },
  { caminho: '/destinacao', acao: ['autorizarDestinacao', 'executarDestinacao'], menu: { rotulo: 'Destinação', icone: 'ban' } },
  { caminho: '/verificador', acao: 'verificar', menu: { rotulo: 'Verificador', icone: 'shield-check' } },
  { caminho: '/verificador/:id', acao: 'verificar' },
  { caminho: '/relatorios', acao: 'gerarRelatorio', menu: { rotulo: 'Relatórios', icone: 'file' } },
  { caminho: '/relatorios/vestigio/:id', acao: 'gerarRelatorio' },
  { caminho: '/usuarios', acao: 'gerirUsuarios', menu: { rotulo: 'Usuários', icone: 'users' } },
]);

/** `acao` pode ser uma ação, várias (basta uma) ou null (qualquer usuário autenticado). Recebe o USUÁRIO (perfil + cargo). */
export const permiteRota = (rota, usuario) => rota.acao === null || [rota.acao].flat().some((acao) => podeUsuario(usuario, acao));

export function menuDoPerfil(usuario) {
  return ROTAS.filter((r) => r.menu && permiteRota(r, usuario)).map((r) => ({ caminho: r.caminho, ...r.menu }));
}

/**
 * Pendências do Painel, declarativas: cada uma é um conjunto de filtros de GET /api/vestigios (contrato em
 * backend/contracts/consultas.json; teste de paridade com o arquivo e com `pendencias.js` da API). O perfil usa os códigos do
 * contrato (CUSTODIA = Central, ADMIN = administrador); EXTERNO_MP vale só para o externo com cargo de Ministério Público.
 */
export const PENDENCIAS_DO_PAINEL = Object.freeze([
  { perfil: 'COLETOR', codigo: 'COLETADOS_PARA_TRANSFERIR', rotulo: 'Coletados para transferir', caminho: '/movimentacoes', filtros: { custodiante: 'eu', estado: 'Coletado' } },
  { perfil: 'CUSTODIA', codigo: 'EM_TRANSITO_PARA_MIM', rotulo: 'Em trânsito para você', caminho: '/recebimento', filtros: { transitoPara: 'eu', estado: 'EmTransporte' } },
  { perfil: 'CUSTODIA', codigo: 'PRONTOS_PARA_ARMAZENAR', rotulo: 'Prontos para armazenar', caminho: '/verificador', filtros: { custodiante: 'eu', estado: 'Recebido,Periciado' } },
  { perfil: 'CUSTODIA', codigo: 'DESTINACOES_PARA_EXECUTAR', rotulo: 'Destinações autorizadas para executar', caminho: '/destinacao', filtros: { custodiante: 'eu', estado: 'Armazenado', destinacao: 'DETERMINADA' } },
  { perfil: 'CUSTODIA', codigo: 'COLETADOS_PARA_TRANSFERIR', rotulo: 'Coletados para transferir', caminho: '/movimentacoes', filtros: { custodiante: 'eu', estado: 'Coletado' } },
  { perfil: 'PERITO', codigo: 'EM_TRANSITO_PARA_MIM', rotulo: 'Em trânsito para você', caminho: '/recebimento', filtros: { transitoPara: 'eu', estado: 'EmTransporte' } },
  // R-06: o item de custódia comprometida também é periciado.
  { perfil: 'PERITO', codigo: 'AGUARDANDO_PERICIA', rotulo: 'Aguardando perícia', caminho: '/pericia', filtros: { custodiante: 'eu', estado: 'Recebido,EmPericia,CustodiaComprometida' } },
  { perfil: 'PERITO', codigo: 'PERICIADOS_PARA_DEVOLVER', rotulo: 'Periciados para devolver', caminho: '/pericia', filtros: { custodiante: 'eu', estado: 'Periciado' } },
  { perfil: 'ADMIN', codigo: 'CUSTODIA_COMPROMETIDA', rotulo: 'Custódia comprometida', caminho: '/verificador', filtros: { estado: 'CustodiaComprometida' } },
  { perfil: 'EXTERNO', codigo: 'CUSTODIA_COMPROMETIDA', rotulo: 'Custódia comprometida', caminho: '/verificador', filtros: { estado: 'CustodiaComprometida' } },
  { perfil: 'EXTERNO_MP', codigo: 'COLETADOS_PARA_TRANSFERIR', rotulo: 'Coletados para transferir', caminho: '/movimentacoes', filtros: { custodiante: 'eu', estado: 'Coletado' } },
]);

const PERFIL_DA_PENDENCIA = Object.freeze({
  [COLETOR]: ['COLETOR'], [CENTRAL]: ['CUSTODIA'], [PERITO]: ['PERITO'], [ADMINISTRADOR]: ['ADMIN'],
});

/** As definições de pendência do usuário (sem contagem): quem conta é o servidor (obterPainel) ou o mock. */
export function pendenciasDoPerfil(usuario) {
  const perfis = usuario?.perfil === EXTERNO
    ? ['EXTERNO', ...(usuario.cargo === CARGOS.MINISTERIO_PUBLICO ? ['EXTERNO_MP'] : [])]
    : PERFIL_DA_PENDENCIA[usuario?.perfil] ?? [];
  return PENDENCIAS_DO_PAINEL.filter((pendencia) => perfis.includes(pendencia.perfil));
}

/** Destinação DETERMINADA pela autoridade e já confirmada pelo ledger: o vestígio aguarda a execução da Central. */
export const destinacaoAutorizada = (vestigio) => vestigio.destinacao?.fluxo === 'DETERMINACAO' && vestigio.destinacao.situacao === 'DETERMINADA';

/**
 * Ações de custódia oferecidas no verificador (T-11): só a guarda. A perícia, o laudo e a devolução têm tela própria
 * (T-09); a destinação também (T-07). Mesma regra de estado/responsável que o mock aplica; a API é quem decide.
 */
export function acoesDoVestigio(perfil, usuarioId, vestigio) {
  const souResponsavel = vestigio.responsavelId === usuarioId;
  const estadosQueArmazenam = [ESTADOS.RECEBIDO, ESTADOS.PERICIADO, ESTADOS.CUSTODIA_COMPROMETIDA];
  return pode(perfil, 'armazenar') && estadosQueArmazenam.includes(vestigio.estado) && souResponsavel && !vestigio.lacreRompido
    ? ['armazenar']
    : [];
}

/** Estados em que o Perito trabalha o vestígio na T-09 (Recebido e CustodiaComprometida iniciam a perícia, R-06; EmPericia; Periciado, onde também devolve). */
export const ESTADOS_DA_PERICIA = Object.freeze([ESTADOS.RECEBIDO, ESTADOS.EM_PERICIA, ESTADOS.PERICIADO, ESTADOS.CUSTODIA_COMPROMETIDA]);

/**
 * Ações da T-09: iniciar a perícia (rompe o lacre), emitir o laudo (ou nova versão), resselar e devolver à Central.
 * R1: só se devolve com o lacre intacto; só se reseala com o lacre rompido.
 */
export function acoesDaPericia(perfil, usuarioId, vestigio) {
  if (vestigio.responsavelId !== usuarioId) return [];
  const candidatas = [
    { acao: 'iniciarPericia', estados: [ESTADOS.RECEBIDO, ESTADOS.CUSTODIA_COMPROMETIDA] },
    { acao: 'emitirLaudo', estados: [ESTADOS.EM_PERICIA, ESTADOS.PERICIADO] },
    { acao: 'resselar', estados: [ESTADOS.PERICIADO], exigeLacreRompido: true },
    { acao: 'devolver', permissao: 'movimentar', estados: [ESTADOS.PERICIADO], exigeLacreIntacto: true },
  ];
  return candidatas
    .filter((c) => pode(perfil, c.permissao ?? c.acao) && c.estados.includes(vestigio.estado)
      && (!c.exigeLacreRompido || vestigio.lacreRompido) && (!c.exigeLacreIntacto || !vestigio.lacreRompido))
    .map((c) => c.acao);
}
