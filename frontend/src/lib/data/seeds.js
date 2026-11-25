// Autoria: Lucas Barros Mota (2026)
// Dados sintéticos de demonstração. Processos identificados só por pseudônimo.
// Senha fixa de demo é exibida no login e NÃO é credencial real.
import { aplicarEvento, criarVestigio, hashDoVestigio, TIPOS_EVENTO } from './mockCore.js';
import { PERFIS, CARGOS, INSTITUICOES } from '../policy.js';
import { sha256Hex } from '../crypto/hash.js';

export const SENHA_DEMO = 'demo2026';

export const USUARIOS_SEED = [
  { id: 'u-admin', nome: 'Ana Administradora', login: 'admin', perfil: PERFIS.ADMINISTRADOR },
  { id: 'u-central', nome: 'Carlos da Central', login: 'central', perfil: PERFIS.CENTRAL },
  { id: 'u-coletor', nome: 'Clara Coletora', login: 'coletor', perfil: PERFIS.COLETOR },
  { id: 'u-perito', nome: 'Paulo Perito', login: 'perito', perfil: PERFIS.PERITO },
  { id: 'u-externo', nome: 'Elisa do Órgão Externo', login: 'externo', perfil: PERFIS.EXTERNO, cargo: CARGOS.JUIZ },
  { id: 'u-delegado', nome: 'Délio Delegado', login: 'delegado', perfil: PERFIS.COLETOR, cargo: CARGOS.DELEGADO },
  { id: 'u-mp', nome: 'Marta do Ministério Público', login: 'mp', perfil: PERFIS.EXTERNO, cargo: CARGOS.MINISTERIO_PUBLICO },
  { id: 'u-defesa', nome: 'Davi da Defesa', login: 'defesa', perfil: PERFIS.EXTERNO, cargo: CARGOS.ADVOGADO, instituicao: INSTITUICOES.DPE },
].map((u) => ({ ...u, senha: SENHA_DEMO }));

export const PROCESSOS_SEED = [
  { id: 'proc-ipe', pseudonimo: 'Caso Ipê', tipo: 'PROCESSO' },
  { id: 'proc-jatoba', pseudonimo: 'Caso Jatobá', tipo: 'PROCESSO' },
  { id: 'proc-buriti', pseudonimo: 'Caso Buriti', tipo: 'PROCESSO' },
  { id: 'proc-aroeira', pseudonimo: 'Caso Aroeira', tipo: 'INQUERITO' },
];

// Documento fictício de vínculo: só descreve o arquivo (nome, tamanho e um hash sintético), como a API.
const DOCUMENTO_SINTETICO = (tipo, numero, nome) => ({ tipo, numero, nome, tamanho: 2048, sha256: '5'.repeat(64) });

/** Vínculos de demonstração (fictícios): quem é sujeito a vínculo só vê estes procedimentos. */
const VINCULOS_SEED = [
  ...['proc-ipe', 'proc-jatoba', 'proc-buriti', 'proc-aroeira'].map((processoId) => ({ usuarioId: 'u-externo', processoId, documento: DOCUMENTO_SINTETICO('DECISAO', 'DEC-2026/10', 'decisao-designacao.pdf') })),
  { usuarioId: 'u-delegado', processoId: 'proc-aroeira', documento: DOCUMENTO_SINTETICO('PORTARIA', 'PORT-IPL-2026/01', 'portaria-ipl.pdf') },
  ...['proc-ipe', 'proc-aroeira'].map((processoId) => ({ usuarioId: 'u-mp', processoId, documento: DOCUMENTO_SINTETICO('OFICIO', 'OF-MP-2026/07', 'oficio-mp.pdf') })),
  { usuarioId: 'u-defesa', processoId: 'proc-ipe', documento: DOCUMENTO_SINTETICO('PROCURACAO', null, 'procuracao-defesa.pdf') },
].map((v, i) => ({ id: `vn-${i + 1}`, validaAte: null, concedidoPorId: 'u-admin', concedidoEm: '2026-10-01T08:00:00.000Z', revogadoEm: null, ...v }));

const hora = (diaHora) => `2026-10-${diaHora}:00.000Z`;

const VESTIGIOS_SEED = [
  { processoId: 'proc-ipe', tipo: 'Aparelho celular', descricao: 'Smartphone preto, tela trincada, sem cartão SIM.', lacre: 'LAC-1001', atributos: { tipoAparelho: 'Smartphone', marca: 'Marca Sintética', modelo: 'Modelo S1', imei1: 'IMEI-SINTETICO-0001', quantidadeChips: 0, bloqueado: true, tipoBloqueio: 'PIN', estadoNaApreensao: 'Ligado', capacidadeGb: 128 }, localColeta: 'Residência, Rua das Mangueiras, 120', coletor: 'u-coletor', em: hora('06T09:10'), ate: 'coletado' },
  { processoId: 'proc-ipe', tipo: 'Documento', descricao: 'Envelope pardo com três folhas manuscritas.', lacre: 'LAC-1002', atributos: { tipoDocumento: 'Manuscrito', quantidadeFolhas: 3 }, localColeta: 'Escritório comercial, Av. Central, 45', coletor: 'u-coletor', em: hora('06T09:40'), ate: 'emTransito' },
  { processoId: 'proc-jatoba', tipo: 'Mídia de armazenamento', descricao: 'Pen drive de 32 GB encontrado em gaveta.', lacre: 'LAC-1003', atributos: { tipoMidia: 'Pen drive', marca: 'Marca Sintética', capacidadeGb: 32, sistemaArquivos: 'FAT32' }, localColeta: 'Galpão 7, Doca B', coletor: 'u-coletor', em: hora('07T14:05'), ate: 'recebido' },
  { processoId: 'proc-jatoba', tipo: 'Computador', descricao: 'Notebook cinza com adesivos na tampa.', lacre: 'LAC-1004', atributos: { tipoComputador: 'Notebook', marca: 'Marca Sintética', modelo: 'Modelo N1', numeroSerie: 'SINT-NB-0001', sistemaOperacional: 'Sistema sintético', tipoArmazenamento: 'SSD', capacidadeGb: 512, quantidadeDiscos: 1, estadoNaApreensao: 'Desligado', bloqueadoOuCriptografado: true }, localColeta: 'Sala 3, Delegacia Central', coletor: 'u-coletor', em: hora('08T10:20'), ate: 'emPericia' },
  { processoId: 'proc-buriti', tipo: 'Material biológico', descricao: 'Amostra em tubo coletor, identificada por lacre.', lacre: 'LAC-1005', atributos: { tipoMaterial: 'Sangue', origem: 'Local sintético', necessitaRefrigeracao: true, quantidade: '5 mL' }, localColeta: 'Laboratório de campo, Unidade Sul', coletor: 'u-coletor', em: hora('09T16:30'), ate: 'armazenado' },
  { processoId: 'proc-aroeira', tipo: 'Documento', descricao: 'Carteira de identidade encontrada no local do inquérito.', lacre: 'LAC-1007', atributos: { tipoDocumento: 'Identidade', quantidadeFolhas: 1 }, localColeta: 'Rua das Aroeiras, 88', coletor: 'u-delegado', em: hora('11T08:50'), ate: 'armazenado', solicitarDevolucao: true },
  { processoId: 'proc-ipe', tipo: 'Arma de fogo', descricao: 'Pistola de cor escura, sem carregador.', lacre: 'LAC-1006', atributos: { tipoArma: 'Pistola', marca: 'Marca Sintética', modelo: 'Modelo P1', calibre: '.40', numeroSerie: 'SINT-ARMA-0001', paisFabricacao: 'País sintético', estadoConservacao: 'Regular', municiada: false }, localColeta: 'Residência, Rua das Mangueiras, 120', coletor: 'u-coletor', em: hora('10T11:15'), ate: 'armazenado' },
];

const ETAPAS = ['coletado', 'emTransito', 'recebido', 'emPericia', 'armazenado'];
const alcanca = (alvo, etapa) => ETAPAS.indexOf(alvo) >= ETAPAS.indexOf(etapa);

function criarBaseVazia() {
  return {
    db: {
      usuarios: USUARIOS_SEED.map((u) => ({ ...u })), processos: PROCESSOS_SEED.map((p) => ({ ...p })), vinculos: VINCULOS_SEED.map((v) => ({ ...v })),
      vestigios: [], eventos: {},
    },
    ledger: {},
  };
}

async function avancar(base, vestigioId, ate, em) {
  const por = (id) => base.db.usuarios.find((u) => u.id === id);
  const vestigio = base.db.vestigios.find((v) => v.id === vestigioId);
  const origem = por(vestigio.criadoPor);
  const destino = por(ate === 'emPericia' ? 'u-perito' : 'u-central');
  const passo = (n) => new Date(Date.parse(em) + n * 3_600_000).toISOString();

  if (alcanca(ate, 'emTransito')) await aplicarEvento(base, { vestigioId, tipo: TIPOS_EVENTO.TRANSFERIR, destinoId: destino.id }, origem, passo(1));
  if (alcanca(ate, 'recebido')) await aplicarEvento(base, { vestigioId, tipo: TIPOS_EVENTO.RECEBER, lacreInformado: vestigio.lacre }, destino, passo(2));
  if (ate === 'emPericia') await aplicarEvento(base, { vestigioId, tipo: TIPOS_EVENTO.INICIAR_PERICIA, justificativa: 'Rompimento do lacre para o exame do material.' }, destino, passo(3));
  if (ate === 'armazenado') await aplicarEvento(base, { vestigioId, tipo: TIPOS_EVENTO.ARMAZENAR }, destino, passo(3));
}

/** A Central pede a devolução ao interessado (decisão judicial sintética) e a solicitação fica aguardando o Delegado. */
async function solicitarDevolucao(base, vestigioId, em) {
  const central = base.db.usuarios.find((u) => u.id === 'u-central');
  await aplicarEvento(base, {
    vestigioId, tipo: TIPOS_EVENTO.SOLICITAR_DESTINACAO, tipoDestinacao: 'DEVOLUCAO_INTERESSADO',
    anexo: { nome: 'decisao-devolucao.pdf', tamanho: 1024, sha256: await sha256Hex('decisao-devolucao-sintetica') },
    numeroDocumentoEncerramento: 'TERMO-DEV-2026/03', localDestinacao: 'Balcão de entregas da Central',
  }, central, new Date(Date.parse(em) + 4 * 3_600_000).toISOString());
}

/** Constrói a base inicial usando as mesmas regras do adaptador (hashes e eventos reais). */
export async function construirSeeds() {
  const base = criarBaseVazia();
  for (const seed of VESTIGIOS_SEED) {
    const coletor = base.db.usuarios.find((u) => u.id === seed.coletor);
    const anexo = { nome: 'registro-fotografico.jpg', tamanho: 1024, sha256: await sha256Hex(`anexo-sintetico-${seed.lacre}`) };
    const dataHoraColeta = new Date(Date.parse(seed.em) - 30 * 60_000).toISOString();
    const entrada = { ...seed, dataHoraColeta, anexo };
    const hashVestigio = await hashDoVestigio(entrada);
    const vestigio = await criarVestigio(base, { ...entrada, hashVestigio }, coletor, seed.em);
    await avancar(base, vestigio.id, seed.ate, seed.em);
    if (seed.solicitarDevolucao) await solicitarDevolucao(base, vestigio.id, seed.em);
  }
  return base;
}
