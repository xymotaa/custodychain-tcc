// Autoria: Lucas Barros Mota (2026)
// Banco FALSO em memória com a mesma interface de unidadeDeTrabalho.js (intervenientes, ledger, auditoria,
// executar): transação com rollback de verdade (snapshot) e execução serializada, como o MySQL. A semântica
// do ledger (claim com lease, ordem por agregado, cascata de falha) é a mesma do repositorioDeLedger.js; o
// contrato em contratoDoLedger.js roda contra este fake E contra o MySQL real para impedir que divirjam.
'use strict';

const crypto = require('node:crypto');
const { prefixoDoRE } = require('../src/domain/rotulos');
const { ETAPA_E_FASE_POR_ESTADO } = require('../src/domain/estadosDoVestigio');
const { perfilParaFrontend } = require('../src/domain/perfis');
const { PADRAO_DE_ROTULO_EXATO } = require('../src/domain/consultas');
const { nomeDoEvento } = require('../src/domain/tiposDeOperacao');

const METODO_DID_POR_PERFIL = Object.freeze({
  ADMIN: 'did:legal:admin', CUSTODIA: 'did:legal:custodian', COLETOR: 'did:legal:delegate',
  PERITO: 'did:legal:expert', EXTERNO: 'did:legal:judge',
});

// Mesmos dados das migrations 006 e 012: três processos judiciais e o inquérito "Caso Aroeira".
const PROCESSOS_SINTETICOS = [
  { nomeOperacao: 'Caso Ipê', numero: 'SINTETICO-0001', tipo: 'PROCESSO' },
  { nomeOperacao: 'Caso Jatobá', numero: 'SINTETICO-0002', tipo: 'PROCESSO' },
  { nomeOperacao: 'Caso Buriti', numero: 'SINTETICO-0003', tipo: 'PROCESSO' },
  { nomeOperacao: 'Caso Aroeira', numero: 'SINTETICO-IPL-0001', tipo: 'INQUERITO' },
];
// Os 7 tipos da migration 006, o legado 'Arma' e os demais do catálogo de atributos (migrations 003 e 011).
const TIPOS_DE_VESTIGIO = [
  ['Aparelho celular', 'APARELHO_CELULAR'], ['Computador', 'COMPUTADOR'], ['Mídia de armazenamento', 'MIDIA_ARMAZENAMENTO'],
  ['Documento', 'DOCUMENTO'], ['Material biológico', 'MATERIAL_BIOLOGICO'], ['Arma', 'ARMA'], ['Outro', 'OUTRO'],
  ['Arma de fogo', 'BALISTICO'], ['Veículo automotor', 'VEICULO'], ['Substância entorpecente', 'DROGA'],
  ['Munição, estojo ou projétil', 'MUNICAO'], ['Arma branca', 'ARMA_BRANCA'], ['Valores', 'VALORES'],
];

/** Mesma comparação do LIKE do MySQL (collation sem distinção de caixa nem de acento) para o texto "contém". */
const normalizar = (texto) => String(texto ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// A mensagem cita a chave violada como o MySQL faz ("... for key 'tabela.uq_...'"): o código depende disso.
const duplicado = (mensagem) => Object.assign(new Error(mensagem), { code: 'ER_DUP_ENTRY' });
const copiaDaLinha = (linha) => ({ ...linha });
/** Comparação de ordenação: null antes de tudo (como o MySQL em ordem crescente), depois números ou textos. */
const comparar = (a, b) => {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return a < b ? -1 : 1;
};
const estaAberta = (linha) => linha.estado === 'PENDENTE' || linha.estado === 'PROCESSANDO';

function restaurarLista(lista, copia) {
  lista.splice(0, lista.length, ...copia.map(copiaDaLinha));
}

function criarBancoEmMemoria({ agora = () => new Date() } = {}) {
  const usuarios = new Map();
  const credenciais = [];
  const linhasDoLedger = [];
  const eventosDeAuditoria = [];
  const linhasDeVestigio = [];
  const movimentacoes = [];
  const pericias = [];
  const laudos = [];
  const armazenamentos = [];
  const descartes = [];
  const processos = PROCESSOS_SINTETICOS.map((processo, i) => ({ id: String(i + 1), situacao: 'ATIVO', ...processo }));
  const vinculos = [];
  const tipos = TIPOS_DE_VESTIGIO.map(([descricao, categoria], i) => ({ id: String(i + 1), descricao, categoria }));
  const proximo = { vinculo: 1, usuario: 2, ledger: 1, vestigio: 1, movimentacao: 1, pericia: 1, laudo: 1, armazenamento: 1, anexo: 1, descarte: 1, lacre: 1, processo: PROCESSOS_SINTETICOS.length + 1 };
  const falhas = { auditoria: null, rotuloDuplicado: 0 };

  const correspondentesAoFiltroDeUsuarios = ({ texto, perfilCodigo, cargo, instituicao, situacao }) => [...usuarios.values()]
    .filter((u) => (!texto || normalizar(u.nome).includes(normalizar(texto)) || normalizar(u.login).includes(normalizar(texto)))
      && (!perfilCodigo || u.perfilCodigo === perfilCodigo) && (!cargo || u.cargo === cargo)
      && (!instituicao || u.instituicao === instituicao) && (!situacao || u.situacao === situacao))
    .sort((a, b) => comparar(normalizar(a.nome), normalizar(b.nome)) || Number(a.id) - Number(b.id));

  const intervenientes = {
    usuarios, credenciais,
    adicionar: (usuario) => { usuarios.set(usuario.id, usuario); },
    buscarPorLogin: async (login) => [...usuarios.values()].find((u) => u.login.toLowerCase() === login.toLowerCase()) ?? null,
    buscarPorId: async (id) => usuarios.get(String(id)) ?? null,
    /** Mesmos filtros e ordem (nome, id) de repositorioDeIntervenientes.pesquisar (contrato em contratoDeConsultas.js). */
    pesquisar: async ({ filtros = {}, limite, deslocamento }) => correspondentesAoFiltroDeUsuarios(filtros).slice(deslocamento, deslocamento + limite),
    contar: async ({ filtros = {} }) => correspondentesAoFiltroDeUsuarios(filtros).length,
    nomesPorIds: async (ids) => Object.fromEntries(ids.map((id) => [String(id), usuarios.get(String(id))?.nome]).filter(([, nome]) => nome !== undefined)),
    buscarMetodoDid: async (perfilCodigo) => METODO_DID_POR_PERFIL[perfilCodigo] ?? null,
    travarPorId: async (id) => usuarios.get(String(id)) ?? null,
    async criarGerado({ perfilCodigo, login, nome, did, senhaHash, cargo = null, instituicao = null, matricula = null }) {
      if ([...usuarios.values()].some((u) => u.login === login || u.did === did)) throw duplicado('login ou did já existe');
      const id = String(proximo.usuario++);
      usuarios.set(id, {
        id, login, nome, did, senhaHash, deveTrocarSenha: true, keyId: null, publicKeyMultibase: null,
        identidadeEstado: 'DESCONHECIDA', situacao: 'GERADO', perfilCodigo, cargo, instituicao, matricula, metodoDid: METODO_DID_POR_PERFIL[perfilCodigo],
      });
      return id;
    },
    async projetarRegistroDeDid({ id, keyId, publicKeyMultibase }) {
      const u = usuarios.get(String(id));
      if (['DESCONHECIDA', 'PENDENTE_ATIVACAO'].includes(u.identidadeEstado) && (u.keyId === null || u.keyId === keyId)) {
        Object.assign(u, { keyId, publicKeyMultibase, identidadeEstado: 'PENDENTE_ATIVACAO' });
      }
    },
    async projetarAtivacaoDeDid({ id }) {
      const u = usuarios.get(String(id));
      if (u.identidadeEstado === 'PENDENTE_ATIVACAO') u.identidadeEstado = 'ATIVA';
    },
    async projetarUsuarioAtivo({ id }) {
      const u = usuarios.get(String(id));
      if (u.situacao === 'GERADO') u.situacao = 'ATIVO';
    },
    async aplicarRotacaoDeChave({ id, senhaHash, keyId, publicKeyMultibase }) {
      Object.assign(usuarios.get(String(id)), { senhaHash, keyId, publicKeyMultibase, deveTrocarSenha: false });
    },
    async inserirCredencialDePermissao(credencial) {
      if (credenciais.some((c) => c.identificador === credencial.identificador)) throw duplicado('credencial duplicada');
      credenciais.push({ ...credencial, situacao: 'VIGENTE' });
    },
    async buscarCredencialDePermissaoVigente(titularId) {
      return credenciais.filter((c) => c.titularId === String(titularId) && c.situacao === 'VIGENTE').at(-1) ?? null;
    },
    async listarAptosPorPerfis({ perfisCodigos, agora: instante }) {
      return [...usuarios.values()].filter((u) => u.situacao === 'ATIVO' && u.identidadeEstado === 'ATIVA'
        && perfisCodigos.includes(u.perfilCodigo)
        && credenciais.some((c) => c.titularId === u.id && c.situacao === 'VIGENTE' && c.validaAte.getTime() > instante.getTime()));
    },
    async aplicarResetDeSenha({ id, senhaHash, keyId, publicKeyMultibase }) {
      Object.assign(usuarios.get(String(id)), { senhaHash, keyId, publicKeyMultibase, deveTrocarSenha: true });
    },
    async contarAdministradoresAptos(instante) {
      return [...usuarios.values()].filter((u) => u.perfilCodigo === 'ADMIN' && u.situacao === 'ATIVO' && u.identidadeEstado === 'ATIVA'
        && credenciais.some((c) => c.titularId === u.id && c.situacao === 'VIGENTE' && c.validaAte.getTime() > instante.getTime())).length;
    },
    async revogarCredencial({ identificador }) {
      const credencial = credenciais.find((c) => c.identificador === identificador);
      if (credencial?.situacao === 'VIGENTE') credencial.situacao = 'REVOGADA';
    },
  };

  const ledger = {
    linhas: linhasDoLedger,
    async inserirPendente(dados) {
      if (linhasDoLedger.some((l) => l.operationId === dados.operationId)) throw duplicado('operation_id duplicado');
      if (linhasDoLedger.some((l) => l.entidadeOrigem === dados.entidadeOrigem
        && l.registroOrigemId === String(dados.registroOrigemId) && l.evento === dados.evento)) {
        throw duplicado('origem+evento duplicado');
      }
      const id = String(proximo.ledger++);
      linhasDoLedger.push({
        id, ...dados, comandoJson: dados.comandoJson ?? null, registroOrigemId: String(dados.registroOrigemId),
        vestigioId: dados.vestigioId === undefined || dados.vestigioId === null ? null : String(dados.vestigioId),
        solicitanteId: dados.solicitanteId === null ? null : String(dados.solicitanteId),
        estado: 'PENDENTE', tentativas: 0, leaseAte: null, leaseToken: null, proximaTentativaEm: null,
        txHash: null, bloco: null, erro: null, erroCodigo: null, criadoEm: agora(), ancoradoEm: null,
      });
      return id;
    },
    async existeOperacaoAberta(agregadoId) {
      return linhasDoLedger.some((l) => l.agregadoId === agregadoId && estaAberta(l));
    },
    async contarEventos({ entidadeOrigem, registroOrigemId, prefixoDoEvento }) {
      return linhasDoLedger.filter((l) => l.entidadeOrigem === entidadeOrigem
        && l.registroOrigemId === String(registroOrigemId) && l.evento.startsWith(`${prefixoDoEvento}#`)).length;
    },
    async buscarPorOperationId(operationId) {
      const linha = linhasDoLedger.find((l) => l.operationId === operationId);
      return linha ? copiaDaLinha(linha) : null;
    },
    async listarDaOrigem({ entidadeOrigem, registroOrigemId }) {
      return linhasDoLedger.filter((l) => l.entidadeOrigem === entidadeOrigem && l.registroOrigemId === String(registroOrigemId))
        .map(copiaDaLinha);
    },
    async listarDoVestigio(vestigioId) {
      return linhasDoLedger.filter((l) => l.vestigioId === String(vestigioId)).map(copiaDaLinha);
    },
    /** Mesma consulta de repositorioDeLedger.listarMovimentacoes: remessas não falhas, do vestígio visível, da mais recente à mais antiga. */
    async listarMovimentacoes({ nomesDeEvento, rotulo = null, limite, deslocamento, escopo }) {
      return remessasDoLedger({ nomesDeEvento, rotulo, escopo }).slice(deslocamento, deslocamento + limite);
    },
    async contarMovimentacoes({ nomesDeEvento, rotulo = null, escopo }) {
      return remessasDoLedger({ nomesDeEvento, rotulo, escopo }).length;
    },
    async reivindicarProxima({ agora: instante, duracaoDoLeaseMs }) {
      const elegivel = linhasDoLedger.find((l) => (
        (l.estado === 'PENDENTE' && (!l.proximaTentativaEm || l.proximaTentativaEm <= instante))
        || (l.estado === 'PROCESSANDO' && l.leaseAte <= instante)
      ) && !linhasDoLedger.some((a) => a.agregadoId === l.agregadoId && Number(a.id) < Number(l.id) && estaAberta(a)));
      if (!elegivel) return null;
      Object.assign(elegivel, {
        estado: 'PROCESSANDO', leaseAte: new Date(instante.getTime() + duracaoDoLeaseMs),
        leaseToken: crypto.randomBytes(16).toString('hex'), tentativas: elegivel.tentativas + 1,
      });
      return copiaDaLinha(elegivel);
    },
    async marcarPublicada({ id, leaseToken, agora: instante, txHash = null, bloco = null }) {
      const l = linhasDoLedger.find((x) => x.id === String(id));
      if (l?.estado !== 'PROCESSANDO' || l.leaseToken !== leaseToken) return false;
      Object.assign(l, { estado: 'PUBLICADO', ancoradoEm: instante, txHash, bloco, erro: null, erroCodigo: null, leaseAte: null, leaseToken: null, proximaTentativaEm: null });
      return true;
    },
    async devolverParaPendente({ id, leaseToken, proximaTentativaEm, erroCodigo, erro }) {
      const l = linhasDoLedger.find((x) => x.id === String(id));
      if (l?.estado !== 'PROCESSANDO' || l.leaseToken !== leaseToken) return false;
      Object.assign(l, { estado: 'PENDENTE', proximaTentativaEm, erroCodigo, erro, leaseAte: null, leaseToken: null });
      return true;
    },
    async marcarFalha({ id, leaseToken, agregadoId, erroCodigo, erro }) {
      const l = linhasDoLedger.find((x) => x.id === String(id));
      if (l?.estado !== 'PROCESSANDO' || l.leaseToken !== leaseToken) return false;
      Object.assign(l, { estado: 'FALHA', erroCodigo, erro, leaseAte: null, leaseToken: null, proximaTentativaEm: null });
      for (const seguinte of linhasDoLedger) {
        if (agregadoId && seguinte.agregadoId === agregadoId && Number(seguinte.id) > Number(id) && seguinte.estado === 'PENDENTE') {
          Object.assign(seguinte, { estado: 'FALHA', erroCodigo: 'DEPENDENCIA_FALHOU', erro: 'Uma operação anterior do mesmo agregado falhou.', proximaTentativaEm: null });
        }
      }
      return true;
    },
    async contarPorEstado() {
      const contagem = {};
      for (const l of linhasDoLedger) contagem[l.estado] = (contagem[l.estado] ?? 0) + 1;
      return contagem;
    },
  };


  /** Vigente = não revogado e (validade nula ou futura); mesma regra do SQL de repositorioDeVinculos. */
  const temVinculoVigente = (intervenienteId, processoId, instante) => vinculos.some((v) => v.vigente
    && v.intervenienteId === String(intervenienteId) && v.processoId === String(processoId)
    && (v.validaAte === null || v.validaAte.getTime() > instante.getTime()));

  const paraVinculo = (v) => (v ? {
    id: v.id, intervenienteId: v.intervenienteId, processoId: v.processoId,
    procedimentoNumero: processos.find((p) => p.id === v.processoId).numero, procedimentoNome: processos.find((p) => p.id === v.processoId).nomeOperacao ?? null,
    procedimentoTipo: processos.find((p) => p.id === v.processoId).tipo,
    documento: { ...v.documento, numero: v.documento.numero ?? null }, validaAte: v.validaAte, concedidoEm: v.concedidoEm,
    concedidoPorId: v.concedidoPorId, concedidoPorNome: usuarios.get(v.concedidoPorId)?.nome ?? null, revogado: !v.vigente,
  } : null);

  const vinculosRepositorio = {
    linhas: vinculos,
    async listarNaoRevogadosDoUsuario(intervenienteId) {
      return vinculos.filter((v) => v.vigente && v.intervenienteId === String(intervenienteId)).map(paraVinculo);
    },
    async buscarNaoRevogado({ intervenienteId, processoId }) {
      return paraVinculo(vinculos.find((v) => v.vigente && v.intervenienteId === String(intervenienteId) && v.processoId === String(processoId)));
    },
    async buscarPorId(id) { return paraVinculo(vinculos.find((v) => v.id === String(id))); },
    async inserir({ intervenienteId, processoId, documento, validaAte = null, concedidoPorId, concedidoEm }) {
      if (vinculos.some((v) => v.vigente && v.intervenienteId === String(intervenienteId) && v.processoId === String(processoId))) {
        throw duplicado("Duplicate entry for key 'vinculo_processo.uq_vinculo_vigente'");
      }
      const id = String(proximo.vinculo++);
      vinculos.push({
        id, intervenienteId: String(intervenienteId), processoId: String(processoId), documento: { ...documento }, validaAte,
        concedidoPorId: String(concedidoPorId), concedidoEm, vigente: true, revogadoPorId: null, revogadoEm: null,
      });
      return id;
    },
    async revogar({ id, revogadoPorId, em }) {
      const v = vinculos.find((x) => x.id === String(id));
      if (!v?.vigente) return false;
      Object.assign(v, { vigente: false, revogadoPorId: String(revogadoPorId), revogadoEm: em });
      return true;
    },
    async possuiVinculoVigente({ intervenienteId, processoId, agora: instante }) { return temVinculoVigente(intervenienteId, processoId, instante); },
    async contarVigentesDoUsuario({ intervenienteId, agora: instante }) {
      return processos.filter((p) => temVinculoVigente(intervenienteId, p.id, instante)).length;
    },
  };

  const correspondentesAoFiltroDeProcessos = ({ texto, tipo, escopo }) => processos
    .filter((p) => p.situacao === 'ATIVO' && (!texto || normalizar(p.numero).includes(normalizar(texto)) || normalizar(p.nomeOperacao).includes(normalizar(texto)))
      && (!tipo || p.tipo === tipo) && (!escopo || temVinculoVigente(escopo.intervenienteId, p.id, escopo.agora)))
    .sort((a, b) => comparar(normalizar(a.numero), normalizar(b.numero)) || Number(a.id) - Number(b.id));

  const tipoDe = (v) => tipos.find((t) => t.id === v.tipoId);
  const processoDe = (v) => processos.find((p) => p.id === v.processoId);
  const SITUACOES_DE_DESTINACAO_ATIVA = ['SOLICITADA', 'APROVADA', 'DETERMINADA', 'EXECUTADA'];

  /** Os filtros de B1 sobre as linhas em memória, com a mesma semântica de filtrosDeVestigio.js (SQL). */
  const casaComOsFiltros = (v, filtros, escopo) => {
    const rotuloCasa = (rotulo) => (PADRAO_DE_ROTULO_EXATO.test(rotulo)
      ? v.rotuloRE === rotulo.toUpperCase()
      : normalizar(v.rotuloRE).includes(normalizar(rotulo)) || normalizar(v.rotuloRC).includes(normalizar(rotulo)));
    const responsavel = usuarios.get(v.custodianteId ?? v.criadorId);
    const processo = processoDe(v);
    return (!escopo || temVinculoVigente(escopo.intervenienteId, v.processoId, escopo.agora))
      && (!filtros.rotulo || rotuloCasa(filtros.rotulo))
      && (!filtros.procedimento || normalizar(processo.numero).includes(normalizar(filtros.procedimento)) || normalizar(processo.nomeOperacao).includes(normalizar(filtros.procedimento)))
      && (!filtros.processoId || v.processoId === filtros.processoId)
      && (!filtros.estados?.length || filtros.estados.includes(v.estado))
      && (!filtros.categoria || tipoDe(v).categoria === filtros.categoria)
      && (!filtros.hash || v.hashGravado === filtros.hash || v.anexos.some((a) => a.hashSha256 === filtros.hash))
      && (!filtros.responsavel || normalizar(responsavel?.nome).includes(normalizar(filtros.responsavel)))
      && (!filtros.lacre || v.lacres.some((l) => normalizar(l.numero) === normalizar(filtros.lacre)))
      && (!filtros.coletaDe || (v.dataHoraColeta !== null && v.dataHoraColeta >= filtros.coletaDe))
      && (!filtros.coletaAte || (v.dataHoraColeta !== null && v.dataHoraColeta <= filtros.coletaAte))
      && (!filtros.custodianteId || v.custodianteId === String(filtros.custodianteId))
      && (!filtros.transitoParaId || movimentacoes.some((m) => m.vestigioId === v.id && m.destinoId === String(filtros.transitoParaId) && m.situacao === 'PENDENTE'))
      && (filtros.destinacao !== 'DETERMINADA' || descartes.some((d) => d.vestigioId === v.id && d.situacao === 'DETERMINADA'))
      && (filtros.destinacao !== 'NENHUMA' || !descartes.some((d) => d.vestigioId === v.id && SITUACOES_DE_DESTINACAO_ATIVA.includes(d.situacao)))
      && (!filtros.comprometida || v.custodiaComprometida === true);
  };

  const CHAVE_DA_ORDENACAO = {
    cadastro: (v) => Number(v.id), rotulo: (v) => Number(v.id), estado: (v) => normalizar(v.estado), tipo: (v) => normalizar(tipoDe(v).descricao),
    procedimento: (v) => normalizar(processoDe(v).numero), coleta: (v) => v.dataHoraColeta?.getTime() ?? null,
  };

  /** As remessas da outbox (sem as que falharam) dos vestígios visíveis, da mais recente à mais antiga. */
  const remessasDoLedger = ({ nomesDeEvento, rotulo, escopo }) => linhasDoLedger
    .filter((l) => nomesDeEvento.includes(nomeDoEvento(l.evento)) && l.estado !== 'FALHA')
    .map((l) => ({ l, v: linhasDeVestigio.find((x) => x.id === l.vestigioId) }))
    .filter(({ v }) => v && casaComOsFiltros(v, { rotulo }, escopo))
    .sort((a, b) => Number(b.l.id) - Number(a.l.id))
    .map(({ l, v }) => ({
      id: l.id, evento: l.evento, estado: l.estado, comandoJson: l.comandoJson, criadoEm: l.criadoEm, ancoradoEm: l.ancoradoEm,
      solicitanteId: l.solicitanteId, vestigioId: l.vestigioId, rotuloRE: v.rotuloRE, tipoVestigio: tipoDe(v).descricao,
    }));

  const vestigios = {
    linhas: linhasDeVestigio, processos,
    /** Mesmos filtros e ordem (número, id) de repositorioDeVestigios.pesquisarProcessos; só procedimentos ATIVOS (todos, aqui). */
    async pesquisarProcessos({ texto = null, tipo = null, limite, deslocamento, escopo }) {
      return correspondentesAoFiltroDeProcessos({ texto, tipo, escopo }).slice(deslocamento, deslocamento + limite)
        .map(({ id, numero, tipo: tipoDoProcesso, nomeOperacao }) => ({ id, numero, tipo: tipoDoProcesso, nomeOperacao: nomeOperacao ?? null }));
    },
    async contarProcessos({ texto = null, tipo = null, escopo }) { return correspondentesAoFiltroDeProcessos({ texto, tipo, escopo }).length; },
    async buscarProcessoPorId(id) { return processos.some((p) => p.id === String(id) && p.situacao === 'ATIVO') ? { id: String(id) } : null; },
    /** Mesma semântica de repositorioDeVestigios: qualquer situação, sem diferenciar maiúsculas (collation da coluna), o de menor id. */
    async buscarProcessoPorNumeros(numeros) {
      const chaves = numeros.map((numero) => numero.toUpperCase());
      const processo = processos.find((p) => chaves.includes(p.numero.toUpperCase()));
      return processo
        ? { id: processo.id, numero: processo.numero, tipo: processo.tipo, nomeOperacao: processo.nomeOperacao ?? null, situacao: processo.situacao }
        : null;
    },
    async inserirProcesso({ numero, tipo, nomeOperacao = null }) {
      if (processos.some((p) => p.numero.toUpperCase() === numero.toUpperCase())) throw duplicado("Duplicate entry for key 'processo.uq_processo_numero'");
      const id = String(proximo.processo++);
      processos.push({ id, numero, tipo, nomeOperacao, situacao: 'ATIVO' });
      return id;
    },
    async buscarTipoPorDescricao(descricao) {
      const tipo = tipos.find((t) => t.descricao === descricao);
      return tipo ? copiaDaLinha(tipo) : null;
    },
    async proximoNumeroDoRE(ano) {
      const prefixo = prefixoDoRE(ano);
      const numeros = linhasDeVestigio.filter((v) => v.rotuloRE.startsWith(prefixo)).map((v) => Number(v.rotuloRE.slice(prefixo.length)));
      return Math.max(0, ...numeros) + 1;
    },
    async buscarRotuloDeConjunto(processoId) {
      return linhasDeVestigio.find((v) => v.processoId === String(processoId))?.rotuloRC ?? null;
    },
    async inserir({
      processoId, tipoId, rotuloRE, rotuloRC, descricao, hashVestigio, assetRef, criadorId, estado, localColeta = null, dataHoraColeta = null, atributos = null,
    }) {
      if (falhas.rotuloDuplicado > 0) {
        falhas.rotuloDuplicado -= 1;
        throw duplicado("Duplicate entry for key 'vestigio.uq_vestigio_rotulo_evidencia'");
      }
      if (linhasDeVestigio.some((v) => v.rotuloRE === rotuloRE)) throw duplicado("Duplicate entry for key 'vestigio.uq_vestigio_rotulo_evidencia'");
      if (linhasDeVestigio.some((v) => v.assetRef === assetRef)) throw duplicado("Duplicate entry for key 'vestigio.uq_vestigio_asset_ref'");
      const id = String(proximo.vestigio++);
      linhasDeVestigio.push({
        id, processoId: String(processoId), tipoId: String(tipoId), rotuloRE, rotuloRC, descricao, hashGravado: hashVestigio, assetRef,
        criadorId: String(criadorId), custodianteId: null, estado, etapa: 1, fase: 'EXTERNA', ancoragem: 'PENDENTE', criadoEm: agora(), lacres: [], anexos: [], custodiaComprometida: false,
        localColeta, dataHoraColeta, atributos: atributos ? structuredClone(atributos) : null,
      });
      return id;
    },
    async inserirLacre({ vestigioId, numero, aplicadoPorId, aplicadoEm, lacreAnteriorId = null, situacao = 'INTACTO' }) {
      if (linhasDeVestigio.some((v) => v.lacres.some((l) => l.numero.toLowerCase() === numero.toLowerCase()))) {
        throw duplicado("Duplicate entry for key 'lacre.uq_lacre_numero'");
      }
      const id = String(proximo.lacre++);
      linhasDeVestigio.find((v) => v.id === String(vestigioId)).lacres.push({
        id, numero, aplicadoPorId, aplicadoEm, situacao, lacreAnteriorId: lacreAnteriorId === null ? null : String(lacreAnteriorId),
        justificativaRompimento: null,
      });
      return id;
    },
    async ativarLacreSubstituto({ id }) {
      const lacre = linhasDeVestigio.flatMap((v) => v.lacres).find((l) => l.id === String(id));
      if (lacre?.situacao === 'SUBSTITUIDO') lacre.situacao = 'INTACTO';
    },
    async inserirAnexo({ vestigioId, tipo, nomeArquivo, caminhoRelativo, hashSha256, tamanhoBytes, enviadoPorId }) {
      const id = String(proximo.anexo++);
      linhasDeVestigio.find((v) => v.id === String(vestigioId)).anexos.push({ id, tipo, nomeArquivo, caminhoRelativo, hashSha256, tamanhoBytes, enviadoPorId });
      return id;
    },
    async projetarCadastroConfirmado({ id, estado, custodianteId }) {
      const v = linhasDeVestigio.find((x) => x.id === String(id));
      if (v?.ancoragem === 'PENDENTE') {
        Object.assign(v, { estado, ...ETAPA_E_FASE_POR_ESTADO[estado], ancoragem: 'ANCORADO', custodianteId: String(custodianteId) });
      }
    },
    async projetarEstado({ id, estado, custodianteId }) {
      const v = linhasDeVestigio.find((x) => x.id === String(id));
      // R-06: entrar em CustodiaComprometida acende a marca; nenhum outro estado a apaga.
      Object.assign(v, { estado, ...ETAPA_E_FASE_POR_ESTADO[estado], custodianteId: String(custodianteId), custodiaComprometida: v.custodiaComprometida || estado === 'CustodiaComprometida' });
    },
    async romperLacre({ vestigioId, rompidoPorId, em, justificativa }) {
      const lacre = linhasDeVestigio.find((x) => x.id === String(vestigioId)).lacres.find((l) => l.situacao === 'INTACTO');
      if (lacre) Object.assign(lacre, { situacao: 'ROMPIDO', rompidoPorId: String(rompidoPorId), rompidoEm: em, justificativaRompimento: justificativa ?? null });
    },
    async travarPorId(id) { return linhasDeVestigio.some((x) => x.id === String(id)); },
    async marcarAncoragemFalha(id) {
      const v = linhasDeVestigio.find((x) => x.id === String(id));
      if (v?.ancoragem === 'PENDENTE') v.ancoragem = 'FALHA';
    },
    async buscarPorId(id) { return paraVestigio(linhasDeVestigio.find((v) => v.id === String(id))); },
    async buscarPorRotuloDeEvidencia(rotulo) { return paraVestigio(linhasDeVestigio.find((v) => v.rotuloRE === rotulo)); },
    /** Mesmos filtros, ordenação (com desempate por id) e página de repositorioDeVestigios.pesquisar (contrato em contratoDeConsultas.js). */
    async pesquisar({ filtros = {}, ordenacao = { campo: 'cadastro', direcao: 'asc' }, limite, deslocamento, escopo }) {
      const sentido = ordenacao.direcao === 'desc' ? -1 : 1;
      const chave = CHAVE_DA_ORDENACAO[ordenacao.campo];
      return linhasDeVestigio.filter((v) => casaComOsFiltros(v, filtros, escopo))
        .sort((a, b) => sentido * (comparar(chave(a), chave(b)) || Number(a.id) - Number(b.id)))
        .slice(deslocamento, deslocamento + limite).map(paraVestigio);
    },
    async contar({ filtros = {}, escopo }) { return linhasDeVestigio.filter((v) => casaComOsFiltros(v, filtros, escopo)).length; },
    async contarPorEstado({ escopo } = {}) {
      const contagem = {};
      for (const v of linhasDeVestigio) {
        if (!escopo || temVinculoVigente(escopo.intervenienteId, v.processoId, escopo.agora)) contagem[v.estado] = (contagem[v.estado] ?? 0) + 1;
      }
      return contagem;
    },
    async contarPorProcesso({ processoIds }) {
      const contagem = {};
      for (const v of linhasDeVestigio) if (processoIds.includes(v.processoId)) contagem[v.processoId] = (contagem[v.processoId] ?? 0) + 1;
      return contagem;
    },
    async listarCategorias() {
      return tipos.map((t) => ({ codigo: t.categoria, rotulo: t.descricao })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
    },
  };

  /** R1: o lacre vigente é o de maior id que não é reserva (SUBSTITUIDO); mesma regra do SQL de repositorioDeVestigios. */
  function lacreVigenteDe(v) {
    const vigente = v.lacres.filter((l) => l.situacao !== 'SUBSTITUIDO').at(-1);
    const anterior = vigente.lacreAnteriorId ? v.lacres.find((l) => l.id === vigente.lacreAnteriorId) : null;
    return {
      lacreVigenteId: vigente.id, lacreVigente: vigente.numero, lacreVigenteJustificativa: vigente.justificativaRompimento ?? null,
      lacreAnteriorNumero: anterior?.numero ?? null, lacreAnteriorJustificativa: anterior?.justificativaRompimento ?? null,
      lacreRompido: vigente.situacao === 'ROMPIDO',
    };
  }

  /** A remessa PENDENTE mais recente do vestígio (o SQL usa MAX(id) com situacao = 'PENDENTE'). */
  function remessaPendenteDe(v) {
    const remessa = movimentacoes.filter((m) => m.vestigioId === v.id && m.situacao === 'PENDENTE').at(-1);
    return remessa ? {
      movimentacaoId: remessa.id, origemId: remessa.origemId, destinoId: remessa.destinoId, destinoDid: usuarios.get(remessa.destinoId)?.did ?? null,
      origemNome: usuarios.get(remessa.origemId)?.nome ?? null, destinoNome: usuarios.get(remessa.destinoId)?.nome ?? null,
      em: remessa.dataHoraSaida, estadoAnterior: remessa.estadoAnterior, remessaOperationId: remessa.remessaOperationId,
    } : null;
  }

  /** Mesma junção do SQL: tipo, primeiro lacre e primeiro anexo, e o responsável (custodiante ou, antes da confirmação, criador). */
  function paraVestigio(v) {
    if (!v) return null;
    const responsavel = usuarios.get(v.custodianteId ?? v.criadorId);
    const anexo = v.anexos.find((a) => !['AUTORIZACAO', 'RECIBO', 'LAUDO'].includes(a.tipo));
    const decisao = descartes.filter((d) => d.vestigioId === v.id && ['SOLICITADA', 'APROVADA', 'DETERMINADA', 'EXECUTADA'].includes(d.situacao)).at(-1);
    const anexoDaDecisao = decisao && v.anexos.find((a) => a.id === decisao.autorizacaoAnexoId);
    const anexoDoRecibo = decisao?.reciboAnexoId ? v.anexos.find((a) => a.id === decisao.reciboAnexoId) : null;
    const determinante = decisao?.determinadoPorId ? usuarios.get(decisao.determinadoPorId) : null;
    const executor = decisao?.executadoPorId ? usuarios.get(decisao.executadoPorId) : null;
    return {
      id: v.id, rotuloRE: v.rotuloRE, rotuloRC: v.rotuloRC, processoId: v.processoId,
      tipo: tipos.find((t) => t.id === v.tipoId).descricao, categoria: tipos.find((t) => t.id === v.tipoId).categoria,
      procedimentoNumero: processoDe(v).numero, procedimentoNome: processoDe(v).nomeOperacao ?? null, procedimentoTipo: processoDe(v).tipo,
      custodiaComprometida: v.custodiaComprometida === true, descricao: v.descricao, lacre: v.lacres[0].numero,
      lacreSituacao: v.lacres[0].situacao, ...lacreVigenteDe(v), localColeta: v.localColeta ?? null, dataHoraColeta: v.dataHoraColeta ?? null, estado: v.estado, etapa: v.etapa, fase: v.fase, ancoragem: v.ancoragem, assetRef: v.assetRef, atributos: v.atributos ? structuredClone(v.atributos) : null, hashGravado: v.hashGravado, criadorId: v.criadorId,
      custodianteId: v.custodianteId, criadoEm: v.criadoEm, responsavelId: responsavel?.id ?? null,
      responsavelNome: responsavel?.nome ?? null, responsavelDid: responsavel?.did ?? null,
      anexo: anexo ? { nome: anexo.nomeArquivo, tamanho: anexo.tamanhoBytes, sha256: anexo.hashSha256 } : null,
      remessaPendente: remessaPendenteDe(v),
      destinacao: decisao ? {
        id: decisao.id, fluxo: decisao.fluxo, tipo: decisao.tipo, situacao: decisao.situacao, observacao: decisao.observacao,
        solicitanteId: decisao.solicitadoPorId, solicitanteDid: usuarios.get(decisao.solicitadoPorId)?.did ?? null,
        numeroDocumentoEncerramento: decisao.numeroDocumentoEncerramento ?? null, localDestinacao: decisao.localDestinacao ?? null,
        solicitanteNome: usuarios.get(decisao.solicitadoPorId)?.nome ?? null,
        solicitantePerfil: usuarios.get(decisao.solicitadoPorId) ? perfilParaFrontend(usuarios.get(decisao.solicitadoPorId).perfilCodigo) : null,
        solicitanteMatricula: usuarios.get(decisao.solicitadoPorId)?.matricula ?? null,
        aprovadorDid: decisao.aprovadoPorId ? usuarios.get(decisao.aprovadoPorId)?.did ?? null : null,
        solicitacaoOperationId: decisao.solicitacaoOperationId ?? null, executadaEm: decisao.executadoEm,
        anexo: { nome: anexoDaDecisao.nomeArquivo, tamanho: anexoDaDecisao.tamanhoBytes, sha256: anexoDaDecisao.hashSha256 },
        determinacaoOperationId: decisao.determinacaoOperationId ?? null, determinadaEm: decisao.determinadaEm ?? null,
        numeroDocumentoDecisao: decisao.numeroDocumentoDecisao ?? null,
        determinante: determinante ? { id: determinante.id, nome: determinante.nome, cargo: determinante.cargo ?? null, did: determinante.did } : null,
        execucaoOperationId: decisao.execucaoOperationId ?? null,
        executor: executor ? { nome: executor.nome, perfil: perfilParaFrontend(executor.perfilCodigo), matricula: decisao.executorMatricula ?? null, did: executor.did } : null,
        dataHoraEncerramento: decisao.dataHoraEncerramento ?? null,
        recibo: anexoDoRecibo ? { nome: anexoDoRecibo.nomeArquivo, tamanho: anexoDoRecibo.tamanhoBytes, sha256: anexoDoRecibo.hashSha256 } : null,
        encerramentoHash: decisao.encerramentoHash ?? null,
      } : null,
    };
  }


  /** Mesma junção do SQL (LEFT JOIN anexo ON anexo.id = laudo.anexo_pdf_id). */
  const arquivoDoLaudo = (laudo) => {
    const anexo = laudo.anexoPdfId ? linhasDeVestigio.flatMap((v) => v.anexos).find((a) => a.id === laudo.anexoPdfId) : null;
    return anexo ? { id: anexo.id, nome: anexo.nomeArquivo, tamanho: anexo.tamanhoBytes, sha256: anexo.hashSha256 } : null;
  };

  const custodia = {
    movimentacoes, pericias, laudos, armazenamentos, descartes,
    async inserirRemessa({ vestigioId, origemId, destinoId, criadoPorId, estadoAnterior, remessaOperationId, saidaEm, transporte = null }) {
      if (movimentacoes.some((m) => m.remessaOperationId === remessaOperationId)) {
        throw duplicado("Duplicate entry for key 'movimentacao.uq_movimentacao_remessa_operation'");
      }
      const id = String(proximo.movimentacao++);
      movimentacoes.push({
        id, vestigioId: String(vestigioId), tipo: 'REMESSA', etapa: 6, situacao: 'PENDENTE', origemId: String(origemId), destinoId: String(destinoId),
        criadoPorId: String(criadoPorId), aprovadoPorId: null, motivoRecusa: null, estadoAnterior, remessaOperationId,
        lacreConfere: null, dataHoraSaida: saidaEm, dataHoraChegada: null, transporte, chegada: null,
      });
      return id;
    },
    async projetarRemessaAceita({ id, aprovadoPorId, lacreConfere, em, chegada = null }) {
      const m = movimentacoes.find((x) => x.id === String(id));
      if (m?.situacao !== 'PENDENTE') return;
      // Mesmo CHECK do banco (ck_movimentacao_rn16): quem criou não aprova.
      if (String(aprovadoPorId) === m.criadoPorId) throw new Error('ck_movimentacao_rn16');
      Object.assign(m, { situacao: 'ACEITA', aprovadoPorId: String(aprovadoPorId), lacreConfere, dataHoraChegada: chegada ? new Date(chegada.chegadaEm) : em, chegada });
    },
    async projetarRemessaRecusada({ id, recusadaPorId, motivo = null, motivos = null, em }) {
      const m = movimentacoes.find((x) => x.id === String(id));
      if (m?.situacao !== 'PENDENTE') return;
      if (String(recusadaPorId) === m.criadoPorId) throw new Error('ck_movimentacao_rn16');
      Object.assign(m, { situacao: 'RECUSADA', aprovadoPorId: String(recusadaPorId), motivoRecusa: motivo, motivosRecusa: motivos, dataHoraChegada: em });
    },
    async marcarRemessaFalha(id) {
      const m = movimentacoes.find((x) => x.id === String(id));
      if (m?.situacao === 'PENDENTE') m.situacao = 'FALHA';
    },
    async buscarRemessa(id) {
      const m = movimentacoes.find((x) => x.id === String(id));
      return m ? {
        id: m.id, vestigioId: m.vestigioId, situacao: m.situacao, lacreConfere: m.lacreConfere, motivoRecusa: m.motivoRecusa,
        aprovadoPorId: m.aprovadoPorId, estadoAnterior: m.estadoAnterior, remessaOperationId: m.remessaOperationId,
      } : null;
    },
    async inserirDestinacao({
      vestigioId, tipo, autorizacaoAnexoId, solicitadoPorId, observacao, solicitacaoOperationId, numeroDocumentoEncerramento = null, localDestinacao = null,
    }) {
      if (descartes.some((d) => d.solicitacaoOperationId === solicitacaoOperationId)) {
        throw duplicado("Duplicate entry for key 'descarte.uq_descarte_solicitacao_operation'");
      }
      const id = String(proximo.descarte++);
      descartes.push({
        id, vestigioId: String(vestigioId), fluxo: 'SOLICITACAO', tipo, didMagistrado: null, autorizacaoAnexoId: String(autorizacaoAnexoId),
        solicitadoPorId: String(solicitadoPorId), aprovadoPorId: null, observacao, situacao: 'PENDENTE',
        solicitacaoOperationId, motivoRecusa: null, executadoEm: null, numeroDocumentoEncerramento, localDestinacao,
      });
      return id;
    },
    async inserirDeterminacao({
      vestigioId, tipo, decisaoAnexoId, determinadoPorId, didDeterminante, numeroDocumentoDecisao = null, observacao = null, determinacaoOperationId,
    }) {
      if (descartes.some((d) => d.determinacaoOperationId === determinacaoOperationId)) {
        throw duplicado("Duplicate entry for key 'descarte.uq_descarte_determinacao_operation'");
      }
      const id = String(proximo.descarte++);
      descartes.push({
        id, vestigioId: String(vestigioId), fluxo: 'DETERMINACAO', tipo, didMagistrado: didDeterminante, autorizacaoAnexoId: String(decisaoAnexoId),
        solicitadoPorId: null, determinadoPorId: String(determinadoPorId), aprovadoPorId: null, observacao, situacao: 'PENDENTE',
        determinacaoOperationId, numeroDocumentoDecisao, determinadaEm: null, motivoRecusa: null, executadoEm: null,
        numeroDocumentoEncerramento: null, localDestinacao: null, executadoPorId: null, execucaoOperationId: null, executorMatricula: null,
        dataHoraEncerramento: null, reciboAnexoId: null, encerramentoHash: null, revogadoPorId: null, motivoRevogacao: null,
      });
      return id;
    },
    async projetarDeterminacaoConfirmada({ id, em }) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao === 'PENDENTE') Object.assign(d, { situacao: 'DETERMINADA', determinadaEm: em });
    },
    async projetarDestinacaoExecutada({
      id, executadoPorId, execucaoOperationId, executorMatricula, dataHoraEncerramento, numeroDocumentoEncerramento, localDestinacao,
      reciboAnexoId, encerramentoHash,
    }) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao !== 'DETERMINADA') return;
      // Mesmo CHECK do banco (ck_descarte_rn16_execucao): quem determinou não executa.
      if (String(executadoPorId) === d.determinadoPorId) throw new Error('ck_descarte_rn16_execucao');
      Object.assign(d, {
        situacao: 'EXECUTADA', executadoPorId: String(executadoPorId), execucaoOperationId, executorMatricula, dataHoraEncerramento: new Date(dataHoraEncerramento),
        numeroDocumentoEncerramento, localDestinacao, reciboAnexoId: reciboAnexoId === null ? null : String(reciboAnexoId), encerramentoHash,
      });
    },
    async projetarDeterminacaoRevogada({ id, revogadoPorId, motivo }) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao === 'DETERMINADA') Object.assign(d, { situacao: 'REVOGADA', revogadoPorId: String(revogadoPorId), motivoRevogacao: motivo });
    },
    async projetarDestinacaoSolicitada(id) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao === 'PENDENTE') d.situacao = 'SOLICITADA';
    },
    async projetarDestinacaoAprovada({ id, aprovadoPorId, didMagistrado, em }) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao !== 'SOLICITADA') return;
      // Mesmo CHECK do banco (ck_descarte_rn16): quem solicitou não aprova.
      if (String(aprovadoPorId) === d.solicitadoPorId) throw new Error('ck_descarte_rn16');
      Object.assign(d, { situacao: 'APROVADA', aprovadoPorId: String(aprovadoPorId), didMagistrado, executadoEm: em });
    },
    async projetarDestinacaoRecusada({ id, recusadaPorId, motivo }) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao !== 'SOLICITADA') return;
      if (String(recusadaPorId) === d.solicitadoPorId) throw new Error('ck_descarte_rn16');
      Object.assign(d, { situacao: 'RECUSADA', aprovadoPorId: String(recusadaPorId), motivoRecusa: motivo });
    },
    async marcarDestinacaoFalha(id) {
      const d = descartes.find((x) => x.id === String(id));
      if (d?.situacao === 'PENDENTE') d.situacao = 'FALHA';
    },
    async buscarDestinacao(id) {
      const d = descartes.find((x) => x.id === String(id));
      return d ? {
        id: d.id, vestigioId: d.vestigioId, tipo: d.tipo, situacao: d.situacao, fluxo: d.fluxo, aprovadoPorId: d.aprovadoPorId,
        didMagistrado: d.didMagistrado, motivoRecusa: d.motivoRecusa, executadoEm: d.executadoEm, solicitacaoOperationId: d.solicitacaoOperationId ?? null,
        determinadoPorId: d.determinadoPorId ?? null, determinacaoOperationId: d.determinacaoOperationId ?? null,
        executadoPorId: d.executadoPorId ?? null, execucaoOperationId: d.execucaoOperationId ?? null, reciboAnexoId: d.reciboAnexoId ?? null,
        encerramentoHash: d.encerramentoHash ?? null, motivoRevogacao: d.motivoRevogacao ?? null, revogadoPorId: d.revogadoPorId ?? null,
      } : null;
    },
    async inserirPericiaEmExecucao({ vestigioId, processoId, peritoId, em }) {
      const id = String(proximo.pericia++);
      pericias.push({ id, vestigioId: String(vestigioId), processoId: String(processoId), peritoId: String(peritoId), situacao: 'EM_EXECUCAO', recebidaEm: em, concluidaEm: null });
      return id;
    },
    async buscarUltimaPericia(vestigioId) {
      const p = pericias.filter((x) => x.vestigioId === String(vestigioId)).at(-1);
      return p ? { id: p.id, situacao: p.situacao } : null;
    },
    async concluirPericia({ id, em }) {
      const p = pericias.find((x) => x.id === String(id));
      if (p?.situacao === 'EM_EXECUCAO') Object.assign(p, { situacao: 'CONCLUIDA', concluidaEm: em });
    },
    async maiorVersaoDoLaudo(vestigioId) {
      return Math.max(0, ...laudos.filter((l) => pericias.find((p) => p.id === l.periciaId).vestigioId === String(vestigioId)).map((l) => l.versao));
    },
    async buscarLaudoVigente(vestigioId) {
      const confirmados = await custodia.listarLaudosConfirmados(vestigioId);
      return confirmados.at(-1) ?? null;
    },
    async listarLaudosConfirmados(vestigioId) {
      return laudos
        .filter((l) => l.assinadoEm && pericias.find((p) => p.id === l.periciaId).vestigioId === String(vestigioId))
        .sort((a, b) => a.versao - b.versao)
        .map((l) => ({
          id: l.id, numero: l.numero, versao: l.versao, conteudo: l.conteudo, hashLaudo: l.hashLaudo, hashVestigios: l.hashVestigios,
          assinadoEm: l.assinadoEm, arquivo: arquivoDoLaudo(l),
        }));
    },
    async inserirLaudo({ periciaId, numero, versao, laudoAnteriorId, conteudo = null, anexoPdfId = null, hashLaudo, hashVestigios }) {
      if (laudos.some((l) => l.numero === numero && l.versao === versao)) throw duplicado("Duplicate entry for key 'laudo.uq_laudo_numero_versao'");
      const id = String(proximo.laudo++);
      laudos.push({ id, periciaId: String(periciaId), numero, versao, laudoAnteriorId, conteudo, anexoPdfId: anexoPdfId === null ? null : String(anexoPdfId), hashLaudo, hashVestigios, assinadoPorId: null, assinadoEm: null });
      return id;
    },
    async confirmarLaudo({ id, assinadoPorId, em }) {
      const l = laudos.find((x) => x.id === String(id));
      if (l && !l.assinadoEm) Object.assign(l, { assinadoPorId: String(assinadoPorId), assinadoEm: em });
    },
    async inserirArmazenamento({ vestigioId, recebidoPorId, em }) {
      const id = String(proximo.armazenamento++);
      armazenamentos.push({ id, vestigioId: String(vestigioId), situacao: 'GUARDADO', recebidoPorId: String(recebidoPorId), entradaEm: em });
      return id;
    },
    async buscarArmazenamentoAtual(vestigioId) {
      const a = armazenamentos.filter((x) => x.vestigioId === String(vestigioId) && x.situacao === 'GUARDADO').at(-1);
      return a ? { id: a.id, recebidoPorId: a.recebidoPorId } : null;
    },
  };

  const auditoria = {
    eventos: eventosDeAuditoria,
    registrar: async (evento) => {
      if (falhas.auditoria?.(evento)) throw new Error('banco fora do ar');
      eventosDeAuditoria.push(evento);
    },
  };

  const instantaneo = () => ({
    usuarios: [...usuarios].map(([id, u]) => [id, copiaDaLinha(u)]),
    credenciais: credenciais.map(copiaDaLinha),
    linhas: linhasDoLedger.map(copiaDaLinha),
    eventos: eventosDeAuditoria.map(copiaDaLinha),
    vestigios: structuredClone(linhasDeVestigio),
    movimentacoes: structuredClone(movimentacoes),
    pericias: structuredClone(pericias),
    laudos: structuredClone(laudos),
    armazenamentos: structuredClone(armazenamentos),
    descartes: structuredClone(descartes),
    vinculos: structuredClone(vinculos),
    processos: structuredClone(processos),
    proximo: { ...proximo },
  });
  function restaurar(foto) {
    usuarios.clear();
    for (const [id, u] of foto.usuarios) usuarios.set(id, u);
    restaurarLista(credenciais, foto.credenciais);
    restaurarLista(linhasDoLedger, foto.linhas);
    restaurarLista(eventosDeAuditoria, foto.eventos);
    linhasDeVestigio.splice(0, linhasDeVestigio.length, ...structuredClone(foto.vestigios));
    movimentacoes.splice(0, movimentacoes.length, ...structuredClone(foto.movimentacoes));
    pericias.splice(0, pericias.length, ...structuredClone(foto.pericias));
    laudos.splice(0, laudos.length, ...structuredClone(foto.laudos));
    armazenamentos.splice(0, armazenamentos.length, ...structuredClone(foto.armazenamentos));
    descartes.splice(0, descartes.length, ...structuredClone(foto.descartes));
    vinculos.splice(0, vinculos.length, ...structuredClone(foto.vinculos));
    processos.splice(0, processos.length, ...structuredClone(foto.processos));
    Object.assign(proximo, foto.proximo);
  }

  let fila = Promise.resolve();
  const unidade = {
    intervenientes, ledger, vestigios, custodia, auditoria, vinculos: vinculosRepositorio,
    /** Transação serializada com rollback; as chamadas concorrentes esperam a vez, como no banco real. */
    executar(trabalho) {
      const execucao = fila.then(async () => {
        const foto = instantaneo();
        try {
          return await trabalho({ intervenientes, ledger, vestigios, custodia, auditoria, vinculos: vinculosRepositorio });
        } catch (erro) {
          restaurar(foto);
          throw erro;
        }
      });
      fila = execucao.catch(() => {});
      return execucao;
    },
  };

  return { ...unidade, unidade, falhas, METODO_DID_POR_PERFIL };
}

module.exports = { criarBancoEmMemoria, METODO_DID_POR_PERFIL };
