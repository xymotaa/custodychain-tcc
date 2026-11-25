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

/** Cargo do usuário de perfil Externo (a API grava os mesmos códigos). Só o juiz decide a destinação. */
export const CARGOS = Object.freeze({ JUIZ: 'JUIZ', MINISTERIO_PUBLICO: 'MINISTERIO_PUBLICO', ADVOGADO: 'ADVOGADO' });

export const ROTULO_CARGO = Object.freeze({
  [CARGOS.JUIZ]: 'Juiz',
  [CARGOS.MINISTERIO_PUBLICO]: 'Ministério Público',
  [CARGOS.ADVOGADO]: 'Advogado',
});

const { ADMINISTRADOR, CENTRAL, COLETOR, PERITO, EXTERNO } = PERFIS;

export const ACOES = Object.freeze({
  cadastrar: [CENTRAL, COLETOR],
  movimentar: [CENTRAL, COLETOR, PERITO], // o Perito devolve à Central depois da perícia (D2)
  receber: [CENTRAL, PERITO], // receber e recusar
  iniciarPericia: [PERITO],
  emitirLaudo: [PERITO],
  resselar: [PERITO], // R1: o lacre rompido ao iniciar a perícia é substituído antes de o vestígio seguir
  armazenar: [CENTRAL],
  solicitarDestinacao: [CENTRAL], // D3, etapa 1: a Central solicita anexando a decisão judicial
  autorizarDestinacao: [EXTERNO], // D3, etapa 2: aprovar ou recusar (distinto de quem solicitou, RN16)
  consultarArquivo: [ADMINISTRADOR, CENTRAL, PERITO, EXTERNO],
  verificar: [ADMINISTRADOR, CENTRAL, PERITO, EXTERNO],
  gerarRelatorio: [ADMINISTRADOR, CENTRAL, PERITO, EXTERNO], // T-08: relatório do processo e comprovante do vestígio
  gerirUsuarios: [ADMINISTRADOR],
});

export const pode = (perfil, acao) => Boolean(ACOES[acao]?.includes(perfil));

/** Perfil + cargo: aprovar ou recusar destinação exige o perfil Externo com cargo de juiz (a API é quem decide). */
export const podeResponderDestinacao = (usuario) => pode(usuario?.perfil, 'autorizarDestinacao') && usuario?.cargo === CARGOS.JUIZ;

/** "Órgão externo · Juiz" para o Externo; só o perfil para os demais. */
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
  { caminho: '/destinacao', acao: ['solicitarDestinacao', 'autorizarDestinacao'], menu: { rotulo: 'Destinação', icone: 'ban' } },
  { caminho: '/verificador', acao: 'verificar', menu: { rotulo: 'Verificador', icone: 'shield-check' } },
  { caminho: '/verificador/:id', acao: 'verificar' },
  { caminho: '/relatorios', acao: 'gerarRelatorio', menu: { rotulo: 'Relatórios', icone: 'file' } },
  { caminho: '/relatorios/vestigio/:id', acao: 'gerarRelatorio' },
  { caminho: '/usuarios', acao: 'gerirUsuarios', menu: { rotulo: 'Usuários', icone: 'users' } },
]);

/** `acao` pode ser uma ação, várias (basta uma) ou null (qualquer perfil autenticado). */
export const permiteRota = (rota, perfil) => rota.acao === null || [rota.acao].flat().some((acao) => pode(perfil, acao));

export function menuDoPerfil(perfil) {
  return ROTAS.filter((r) => r.menu && permiteRota(r, perfil)).map((r) => ({ caminho: r.caminho, ...r.menu }));
}

/**
 * Pendências exibidas no painel. Cada item aponta para a tela onde se resolve.
 * @returns {{ rotulo: string, vestigios: object[], caminho: string }[]}
 */
export function pendenciasDoPerfil(perfil, usuarioId, vestigios, cargo = null) {
  const minhasCustodias = (estado) =>
    vestigios.filter((v) => v.estado === estado && v.responsavelId === usuarioId);
  const todosEm = (estado) => vestigios.filter((v) => v.estado === estado);

  const regras = {
    [COLETOR]: [
      { rotulo: 'Coletados aguardando transferência', vestigios: minhasCustodias(ESTADOS.COLETADO), caminho: '/movimentacoes' },
    ],
    [CENTRAL]: [
      { rotulo: 'Em trânsito para você', vestigios: emTransitoPara(vestigios, usuarioId), caminho: '/recebimento' },
      { rotulo: 'Prontos para armazenar', vestigios: [...minhasCustodias(ESTADOS.RECEBIDO), ...minhasCustodias(ESTADOS.PERICIADO)], caminho: '/verificador' },
      { rotulo: 'Armazenados para destinar', vestigios: minhasCustodias(ESTADOS.ARMAZENADO).filter((v) => !v.destinacao), caminho: '/destinacao' },
      { rotulo: 'Coletados aguardando transferência', vestigios: minhasCustodias(ESTADOS.COLETADO), caminho: '/movimentacoes' },
    ],
    [PERITO]: [
      { rotulo: 'Em trânsito para você', vestigios: emTransitoPara(vestigios, usuarioId), caminho: '/recebimento' },
      { rotulo: 'Aguardando perícia ou laudo', vestigios: [...minhasCustodias(ESTADOS.RECEBIDO), ...minhasCustodias(ESTADOS.EM_PERICIA)], caminho: '/pericia' },
      { rotulo: 'Periciados para devolver à Central', vestigios: minhasCustodias(ESTADOS.PERICIADO), caminho: '/pericia' },
    ],
    [ADMINISTRADOR]: [
      { rotulo: 'Custódia comprometida', vestigios: todosEm(ESTADOS.CUSTODIA_COMPROMETIDA), caminho: '/verificador' },
    ],
    [EXTERNO]: [
      { rotulo: 'Custódia comprometida', vestigios: todosEm(ESTADOS.CUSTODIA_COMPROMETIDA), caminho: '/verificador' },
      ...(cargo === CARGOS.JUIZ
        ? [{ rotulo: 'Destinação aguardando resposta', vestigios: aguardandoDestinacao(vestigios, usuarioId), caminho: '/destinacao' }]
        : []),
    ],
  };
  return regras[perfil] ?? [];
}

/** Solicitações de destinação (D3) que o usuário pode responder: já enviadas ao ledger e feitas por outra pessoa (RN16). */
export const aguardandoDestinacao = (vestigios, usuarioId) =>
  vestigios.filter((v) => v.estado === ESTADOS.ARMAZENADO && v.destinacao?.situacao === 'SOLICITADA' && v.destinacao.solicitanteId !== usuarioId);

export const emTransitoPara = (vestigios, usuarioId) =>
  vestigios.filter((v) => v.estado === ESTADOS.EM_TRANSPORTE && v.transferencia?.destinoId === usuarioId);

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

/** Estados em que o Perito trabalha o vestígio na T-09 (Recebido, EmPericia e Periciado, onde também devolve). */
export const ESTADOS_DA_PERICIA = Object.freeze([ESTADOS.RECEBIDO, ESTADOS.EM_PERICIA, ESTADOS.PERICIADO]);

/**
 * Ações da T-09: iniciar a perícia (rompe o lacre), emitir o laudo (ou nova versão), resselar e devolver à Central.
 * R1: só se devolve com o lacre intacto; só se reseala com o lacre rompido.
 */
export function acoesDaPericia(perfil, usuarioId, vestigio) {
  if (vestigio.responsavelId !== usuarioId) return [];
  const candidatas = [
    { acao: 'iniciarPericia', estados: [ESTADOS.RECEBIDO] },
    { acao: 'emitirLaudo', estados: [ESTADOS.EM_PERICIA, ESTADOS.PERICIADO] },
    { acao: 'resselar', estados: [ESTADOS.PERICIADO], exigeLacreRompido: true },
    { acao: 'devolver', permissao: 'movimentar', estados: [ESTADOS.PERICIADO], exigeLacreIntacto: true },
  ];
  return candidatas
    .filter((c) => pode(perfil, c.permissao ?? c.acao) && c.estados.includes(vestigio.estado)
      && (!c.exigeLacreRompido || vestigio.lacreRompido) && (!c.exigeLacreIntacto || !vestigio.lacreRompido))
    .map((c) => c.acao);
}
