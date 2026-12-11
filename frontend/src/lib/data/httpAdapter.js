// Autoria: Lucas Barros Mota (2026)
// Adaptador REAL (API Node). Implementa login/logout/sessão, usuários (T-10, com revogação de permissão e reset de
// senha), a troca de senha obrigatória, vestígios (T-03), o ciclo de custódia e a destinação final em três atos (T-04, T-05, T-07), o
// arquivo (T-06) e o verificador (T-11). Nada finge sucesso: o que o servidor recusa chega como erro legível.
// As escritas da API são ASSÍNCRONAS (202 + operationId, outbox no servidor). Este adaptador acompanha
// GET /api/operacoes/:id por até ~15 s e só então resolve, então as telas nunca veem o 202.
// Fala apenas com /api na mesma origem (proxy do Vite em desenvolvimento). A sessão é um cookie httpOnly
// que o navegador envia sozinho; o JavaScript nunca vê token, wallet ou gateway.
import { definirSessao, limparSessao } from '../stores/session.js';
import { CONSULTAS, normalizarFiltros } from '../domain/consultas.js';
import { montarComprovante, montarRelatorioDoProcesso } from './relatorios.js';
import { lerTodasAsPaginas, mapearComLimite } from './paginas.js';

const BASE_API = '/api';
const MENSAGEM_CREDENCIAIS = 'Usuário ou senha inválidos.';
const INTERVALO_DA_CONSULTA_MS = 500;
const LIMITE_DA_ESPERA_MS = 15_000;
const COMPROVANTES_EM_PARALELO = 4; // relatório de um procedimento: nunca dezenas de requisições de uma vez

let chamarFetch = (...argumentos) => fetch(...argumentos);
let esperar = (ms) => new Promise((resolver) => { setTimeout(resolver, ms); });

/** Substitui o fetch (testes). */
export const configurarFetch = (implementacao) => {
  chamarFetch = implementacao;
};

/** Substitui a espera entre consultas (testes). */
export const configurarEspera = (implementacao) => {
  esperar = implementacao;
};

/** `binario`: o corpo vai como está (anexo), em vez de JSON. */
async function chamar(metodo, caminho, corpo, { binario = false } = {}) {
  let resposta;
  try {
    resposta = await chamarFetch(BASE_API + caminho, {
      method: metodo,
      credentials: 'same-origin',
      headers: corpo === undefined ? {} : { 'Content-Type': binario ? 'application/octet-stream' : 'application/json' },
      body: corpo === undefined || binario ? corpo : JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor. Tente novamente.');
  }
  const texto = await resposta.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    // Corpo não-JSON (ex.: página de erro do proxy): trata como resposta sem detalhes.
  }
  if (!resposta.ok) throw erroDaResposta(resposta, json);
  return json;
}

function erroDaResposta(resposta, json) {
  const erro = new Error(resposta.status === 401 && json?.codigo === 'CREDENCIAIS_INVALIDAS'
    ? MENSAGEM_CREDENCIAIS
    : json?.mensagem ?? 'Falha ao processar a solicitação.');
  erro.status = resposta.status;
  erro.codigo = json?.codigo;
  // Sessão perdida no servidor (reinício da API, expiração, handle da wallet): volta ao login.
  if (resposta.status === 401 && json?.codigo === 'SESSAO_INVALIDA') limparSessao();
  return erro;
}

export async function login({ login: nomeLogin, senha }) {
  const { usuario } = await chamar('POST', '/sessao', { login: nomeLogin?.trim(), senha });
  definirSessao(usuario);
  return usuario;
}

export async function logout() {
  try {
    await chamar('DELETE', '/sessao');
  } finally {
    limparSessao();
  }
}

/** Usuário da sessão do servidor, ou null se não houver sessão válida (limpa o estado local). */
export async function sessaoAtual() {
  try {
    const { usuario } = await chamar('GET', '/sessao');
    definirSessao(usuario);
    return usuario;
  } catch (erro) {
    if (erro.status === 401) {
      limparSessao();
      return null;
    }
    throw erro;
  }
}

function erroDeOperacao(operacao) {
  const { codigo, mensagem } = operacao.erro ?? {};
  const texto = codigo === 'EXPIRADA'
    ? 'O tempo para concluir a operação expirou. Tente novamente.'
    : `A operação não foi concluída${codigo ? ` (${codigo})` : ''}. ${mensagem ?? ''}`.trim();
  const erro = new Error(texto);
  erro.codigo = codigo;
  return erro;
}

/** Consulta a operação até ela terminar. Lança se falhar ou se passar de ~15 s (EM_ANDAMENTO: segue no servidor). */
async function aguardarOperacao(operationId) {
  for (let decorrido = 0; decorrido <= LIMITE_DA_ESPERA_MS; decorrido += INTERVALO_DA_CONSULTA_MS) {
    const operacao = await chamar('GET', `/operacoes/${encodeURIComponent(operationId)}`);
    if (operacao.estado === 'PUBLICADO') return operacao;
    if (operacao.estado === 'FALHA') throw erroDeOperacao(operacao);
    await esperar(INTERVALO_DA_CONSULTA_MS);
  }
  const erro = new Error('A operação continua em andamento no servidor. Aguarde alguns instantes e atualize a página.');
  erro.codigo = 'EM_ANDAMENTO';
  throw erro;
}

/** GET com os filtros preenchidos na URL; um nome fora do contrato do endpoint falha na hora (`normalizarFiltros`). */
async function consultar(caminho, permitidos, filtros) {
  const consulta = new URLSearchParams(normalizarFiltros(permitidos, filtros)).toString();
  return chamar('GET', consulta ? `${caminho}?${consulta}` : caminho);
}

/** Só o administrador: nome ou login, perfil, cargo, instituição e situação, paginado no servidor. -> { usuarios, total, pagina, limite } */
export const pesquisarUsuarios = (filtros) => consultar('/usuarios', CONSULTAS.usuarios.parametros, filtros);

/** Cria o usuário (RN07: só o administrador) e espera o ledger confirmar DID, ativação e VC de permissão. */
export async function criarUsuario({ nome, login: nomeLogin, senha, perfil, cargo, instituicao, matricula }) {
  const { usuario, operacoes } = await chamar('POST', '/usuarios', {
    nome: nome?.trim(), login: nomeLogin?.trim(), senha, perfil, ...(cargo ? { cargo } : {}),
    ...(instituicao ? { instituicao } : {}), ...(matricula?.trim() ? { matricula: matricula.trim() } : {}),
  });
  for (const { operationId } of operacoes) await aguardarOperacao(operationId);
  return { ...usuario, situacao: 'ATIVO' };
}

/** Vínculos não revogados do usuário (vigentes e vencidos); só o administrador (T-10). */
export async function listarVinculos(usuarioId) {
  return (await chamar('GET', `/usuarios/${encodeURIComponent(usuarioId)}/vinculos`)).vinculos;
}

/**
 * Concede o vínculo do usuário a um procedimento (só o administrador). O documento (portaria, ofício, procuração...) é
 * enviado antes, pelo sha256, como o anexo da destinação; o servidor recalcula o hash. `validaAte` é opcional (UTC, futuro).
 */
export async function concederVinculo({ usuarioId, processoId, documento, arquivoDocumento, validaAte }) {
  if (!arquivoDocumento) throw new Error('O arquivo do documento não está disponível para envio. Selecione-o novamente.');
  await chamar('PUT', `/anexos/${encodeURIComponent(documento.sha256)}`, await arquivoDocumento.arrayBuffer(), { binario: true });
  const { vinculo } = await chamar('POST', `/usuarios/${encodeURIComponent(usuarioId)}/vinculos`, {
    processoId, documento, ...(validaAte ? { validaAte } : {}),
  });
  return vinculo;
}

/** Revoga o vínculo (nada é apagado: o histórico fica na trilha de auditoria). */
export async function revogarVinculo({ usuarioId, vinculoId }) {
  return (await chamar('POST', `/usuarios/${encodeURIComponent(usuarioId)}/vinculos/${encodeURIComponent(vinculoId)}/revogar`, {})).vinculo;
}

/** RN17: revoga a VC de permissão do usuário (só o administrador). O usuário continua autenticado, mas não assina mais. */
export async function revogarPermissao(usuarioId) {
  const { operationId } = await chamar('POST', `/usuarios/${encodeURIComponent(usuarioId)}/revogar-permissao`, {});
  await aguardarOperacao(operationId);
}

/** Reset de senha pelo administrador (D1): o usuário entra com a senha provisória e precisa trocá-la. */
export async function resetarSenha(usuarioId, senhaProvisoria) {
  const { operationId } = await chamar('POST', `/usuarios/${encodeURIComponent(usuarioId)}/resetar-senha`, { senhaProvisoria });
  await aguardarOperacao(operationId);
}

/** Troca de senha com rotação de chave (obrigatória no primeiro acesso). Resolve com o usuário da sessão já liberado. */
export async function trocarSenha({ senhaAtual, novaSenha }) {
  const { operationId } = await chamar('POST', '/sessao/senha', { senhaAtual, novaSenha });
  await aguardarOperacao(operationId);
  return sessaoAtual();
}

// ------------------------------------------------------------------ vestígios e verificador

const doVestigio = (id) => `/vestigios/${encodeURIComponent(id)}`;

/** Procedimentos no escopo do usuário, por número ou nome da operação. -> { processos: [{ id, numero, tipo, nomeOperacao }], total, pagina, limite } */
export const pesquisarProcessos = (filtros) => consultar('/processos', CONSULTAS.processos.parametros, filtros);

/**
 * R-08: cria ou reaproveita o procedimento pelo número (só no envio da T-03). 201 criado, 200 reaproveitado; os erros (403
 * PROCEDIMENTO_SEM_VINCULO, 409 PROCEDIMENTO_TIPO_DIVERGENTE/PROCEDIMENTO_INATIVO) chegam com o código. -> { processo, criado, avisos }
 */
export const garantirProcedimento = ({ numero, tipo, nomeOperacao }) => chamar('POST', '/processos', {
  numero, tipo, ...(nomeOperacao?.trim() ? { nomeOperacao: nomeOperacao.trim() } : {}),
});

/** Página de vestígios (filtros e ordenação no servidor). -> { vestigios, total, pagina, limite } */
export const pesquisarVestigios = (filtros) => consultar('/vestigios', CONSULTAS.vestigios.parametros, filtros);

/** Agregados do Painel e pendências do perfil, contados no servidor. -> { porEstado, comprometidos, pendencias, procedimentosVisiveis } */
export const obterPainel = () => chamar('GET', '/painel');

/** Remessas criadas, recebidas e recusadas, da mais recente à mais antiga. -> { movimentacoes, total, pagina, limite } */
export const listarMovimentacoes = (filtros) => consultar('/movimentacoes', CONSULTAS.movimentacoes.parametros, filtros);

/** R-07: os vínculos do próprio usuário. -> { sujeitoAVinculo, vinculos: [{ processo, validaAte, situacao, vestigios }] } */
export const listarMeusVinculos = () => chamar('GET', '/meus-vinculos');

export async function obterVestigio(id) {
  return (await chamar('GET', doVestigio(id))).vestigio;
}

/** Eventos do MySQL; cada um traz `confirmado` (o ledger já confirmou?). */
export async function linhaDoTempo(vestigioId) {
  return (await chamar('GET', `${doVestigio(vestigioId)}/linha-do-tempo`)).eventos;
}

/** C4: versões do laudo (arquivo e hash; texto só nos laudos antigos), da mais antiga à mais nova; a vigente vem marcada. */
export async function listarLaudos(vestigioId) {
  const { laudos } = await chamar('GET', `${doVestigio(vestigioId)}/laudos`);
  return { laudos, geradoEm: new Date().toISOString(), simulado: false };
}

/**
 * Download do PDF de uma versão do laudo. O servidor recalcula o hash antes de servir (409 se o arquivo guardado foi alterado) e
 * registra o download na trilha. Devolve o Blob e o nome sugerido para salvar.
 */
export async function baixarArquivoDoLaudo(vestigioId, versao) {
  let resposta;
  try {
    resposta = await chamarFetch(`${BASE_API}${doVestigio(vestigioId)}/laudos/${encodeURIComponent(versao)}/arquivo`, {
      method: 'GET', credentials: 'same-origin',
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor. Tente novamente.');
  }
  if (!resposta.ok) {
    let json = null;
    try {
      json = JSON.parse(await resposta.text());
    } catch {
      // Corpo não-JSON: erro sem detalhes.
    }
    throw erroDaResposta(resposta, json);
  }
  const nome = /filename="([^"]+)"/.exec(resposta.headers?.get('content-disposition') ?? '')?.[1] ?? `laudo-v${versao}.pdf`;
  return { blob: await resposta.blob(), nome };
}

/** O procedimento do vestígio como `{ id, numero, tipo, nomeOperacao }` (o servidor já o traz no vestígio). */
const procedimentoDoVestigioDaApi = (vestigio) => ({
  id: vestigio.processoId, numero: vestigio.procedimentoNumero, tipo: vestigio.procedimentoTipo, nomeOperacao: vestigio.procedimentoNome,
});

/** As partes de um comprovante, lidas da API (a composição é de relatorios.js, igual à do mock). */
async function reunirPartesDoComprovante(vestigioId) {
  const [vestigio, eventos, integridade, { laudos }] = await Promise.all([
    obterVestigio(vestigioId), linhaDoTempo(vestigioId), verificarIntegridade(vestigioId), listarLaudos(vestigioId),
  ]);
  return { vestigio, processo: procedimentoDoVestigioDaApi(vestigio), eventos, integridade, laudos };
}

/** C4/T-08: comprovante do vestígio (txId e bloco vêm do ledger e do recibo do gateway). */
export async function comprovanteDoVestigio(vestigioId) {
  return montarComprovante({ ...(await reunirPartesDoComprovante(vestigioId)), geradoEm: new Date().toISOString(), simulado: false });
}

/** Procedimento sem vestígios: só a lista de procedimentos o conhece. Falha se ele não está no escopo do usuário. */
async function localizarProcedimento(processoId) {
  const processos = await lerTodasAsPaginas(pesquisarProcessos, 'processos');
  const processo = processos.find((p) => p.id === processoId);
  if (!processo) throw new Error('Processo não encontrado.');
  return processo;
}

/**
 * C4/T-08: relatório de um procedimento, com um resumo por vestígio (cada um verificado agora contra o ledger). Os vestígios vêm
 * paginados por `processoId`, e os comprovantes são montados com no máximo COMPROVANTES_EM_PARALELO em andamento.
 */
export async function relatorioDoProcesso(processoId) {
  const vestigios = await lerTodasAsPaginas((paginacao) => pesquisarVestigios({ ...paginacao, processoId }), 'vestigios');
  const processo = vestigios.length > 0 ? procedimentoDoVestigioDaApi(vestigios[0]) : await localizarProcedimento(processoId);
  const geradoEm = new Date().toISOString();
  const comprovantes = await mapearComLimite(vestigios, COMPROVANTES_EM_PARALELO, async (v) => (
    montarComprovante({ ...(await reunirPartesDoComprovante(v.id)), geradoEm, simulado: false })));
  return montarRelatorioDoProcesso({ processo, comprovantes, geradoEm, simulado: false });
}

/** O servidor compara o MySQL com o LEDGER; erro (não "Íntegro") se o ledger estiver indisponível. */
export const verificarIntegridade = (vestigioId) => chamar('GET', `${doVestigio(vestigioId)}/integridade`);

/**
 * Envia o anexo (o servidor recalcula o SHA-256 e recusa se divergir), cadastra o vestígio (o servidor
 * recalcula o hashVestigio) e espera o ledger confirmar. Resolve com o vestígio já Coletado/ANCORADO.
 */
export async function cadastrarVestigio({
  processoId, tipo, descricao, lacre, localColeta, dataHoraColeta, anexo, arquivoAnexo, hashVestigio, atributos,
}) {
  if (anexo) {
    if (!arquivoAnexo) throw new Error('O arquivo do anexo não está disponível para envio. Selecione-o novamente.');
    await chamar('PUT', `/anexos/${encodeURIComponent(anexo.sha256)}`, await arquivoAnexo.arrayBuffer(), { binario: true });
  }
  const { operationId, vestigio } = await chamar('POST', '/vestigios', {
    processoId, tipo, descricao, lacre, localColeta, dataHoraColeta, hashVestigio, atributos: atributos ?? null,
    anexo: anexo ? { nome: anexo.nome, tamanho: anexo.tamanho, sha256: anexo.sha256 } : null,
  });
  await aguardarOperacao(operationId);
  return obterVestigio(vestigio.id);
}

/** Candidatos a destinatário de uma remessa (só quem pode transferir os recebe da API). */
export async function listarDestinatarios() {
  return (await chamar('GET', '/destinatarios')).destinatarios;
}

/**
 * Transferir, receber, recusar, iniciar perícia, emitir laudo, armazenar e a destinação final (em três atos: determinar,
 * executar, revogar). A API responde 202 e o servidor publica no ledger; aqui esperamos a confirmação (o 202 não aparece para as
 * telas) e devolvemos o estado novo em `para`, como o mock. Envia só o que a tela informou: o servidor recusa parâmetros que não
 * conhece. Ao determinar, `arquivoAnexo` (a decisão) é enviado antes; ao executar, `arquivoRecibo` (opcional), se houver recibo; ao emitir o
 * laudo, `arquivoLaudo` (o PDF).
 * O servidor recalcula o SHA-256 de cada arquivo.
 */
export async function registrarEvento({ vestigioId, tipo, arquivoAnexo, arquivoRecibo, arquivoLaudo, ...parametros }) {
  if (tipo === 'determinarDestinacao') {
    if (!arquivoAnexo || !parametros.anexo) throw new Error('A decisão não está disponível para envio. Selecione-a novamente.');
    await enviarAnexo(parametros.anexo.sha256, arquivoAnexo);
  }
  if (tipo === 'executarDestinacao' && parametros.recibo) {
    if (!arquivoRecibo) throw new Error('O recibo não está disponível para envio. Selecione-o novamente.');
    await enviarAnexo(parametros.recibo.sha256, arquivoRecibo);
  }
  if (tipo === 'emitirLaudo') {
    if (!arquivoLaudo || !parametros.laudo) throw new Error('O PDF do laudo não está disponível para envio. Selecione-o novamente.');
    await enviarAnexo(parametros.laudo.sha256, arquivoLaudo);
  }
  const { operationId } = await chamar('POST', `${doVestigio(vestigioId)}/eventos`, { tipo, ...parametros });
  await aguardarOperacao(operationId);
  const vestigio = await obterVestigio(vestigioId);
  return { vestigioId, tipo, para: vestigio.estado, simulado: false };
}

async function enviarAnexo(sha256, arquivo) {
  await chamar('PUT', `/anexos/${encodeURIComponent(sha256)}`, await arquivo.arrayBuffer(), { binario: true });
}

/** T-04: confere o lacre antes de registrar o recebimento (consulta somente de leitura; devolve `{ confere }`). */
export async function conferirLacre({ vestigioId, lacreInformado }) {
  return chamar('POST', `${doVestigio(vestigioId)}/conferir-lacre`, { lacreInformado });
}

/** Inventário do Armazenado (T-06): rótulo, procedimento, hash, responsável, categoria, lacre, coleta de/até, ordenação e página, no servidor. */
export const consultarArquivo = (filtros) => consultar('/arquivo', CONSULTAS.arquivo.parametros, filtros);
