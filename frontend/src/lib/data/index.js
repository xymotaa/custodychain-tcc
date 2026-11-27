// Autoria: Lucas Barros Mota (2026)
// Única fronteira de dados das telas. VITE_DATA_MODE=mock|api (padrão: mock).
//
// Contrato (todas assíncronas):
//   login({ login, senha })            -> usuário (sem senha); define a sessão
//   logout()
//   listarVestigios() / obterVestigio(id)
//   cadastrarVestigio({ processoId, tipo, descricao, lacre, anexo, arquivoAnexo, hashVestigio, atributos })
//                                      `atributos`: campos do tipo (lib/domain/atributos.js, catálogo em backend/contracts); o vestígio devolvido traz `atributos` (ou null)
//                                      (`arquivoAnexo` é o File: só o modo api o envia ao servidor; o mock o ignora)
//   registrarEvento({ vestigioId, tipo, ...parametros })   (ver TIPOS_EVENTO) -> { para: <estado novo>, ... }
//                                      emitirLaudo { laudo: { nome, tamanho, sha256 }, arquivoLaudo }: o laudo é um PDF (`arquivoLaudo` é o File: só o modo api o envia;
//                                      o hash do laudo é o SHA-256 dos bytes; o mesmo arquivo do laudo vigente é recusado)
//                                      destinação (três atos): determinarDestinacao { tipoDestinacao, anexo, arquivoAnexo, numeroDocumentoDecisao?, observacao? },
//                                      executarDestinacao { numeroDocumentoEncerramento, localDestinacao, dataHoraEncerramento?, recibo?, arquivoRecibo? },
//                                      revogarDeterminacao { justificativa }
//   consultarArquivo({ hash, processo, responsavel, categoria, pagina, limite })
//                                      -> { itens, total, pagina, limite, categorias }: inventário do Armazenado (T-06)
//   listarDestinatarios()              -> [{ id, nome, perfil }]: quem pode receber uma remessa (sem o usuário logado)
//   linhaDoTempo(vestigioId)           -> eventos em ordem
//   verificarIntegridade(vestigioId)   -> { integro, hashRegistrado, hashRecalculado, eventos, ancoradoEm, txId, ... }
//                                      no modo api, também `situacao` (VERIFICADO | PENDENTE | FALHA) e `divergencias`
//   listarLaudos(vestigioId)           -> { laudos: [{ versao, hashLaudo, arquivo: { nome, tamanho } | null, conteudo (só nos laudos antigos, em texto), emitidoEm, vigente }], geradoEm, simulado }
//   relatorioDoProcesso(processoId)    -> { processo, itens, resumo, geradoEm, simulado }   (T-08; só pseudônimo, laudo só versão e hash)
//   comprovanteDoVestigio(vestigioId)  -> { vestigio, verificacao, eventos (txId e bloco), laudoVigente, geradoEm, simulado }
//   conferirLacre({ vestigioId, lacreInformado }) -> { confere, podeProsseguir }: consulta de leitura antes de `receber` (T-04); o número registrado nunca sai do servidor
//   transferir aceita `transporte` { saidaEm, motorista, placa, codigoRastreamento }; receber aceita `transporte` { chegadaEm, condicoesAdequadas, houveIntercorrencia, descricaoIntercorrencia } (RF13/RF14)
//   listarUsuarios() / criarUsuario({ nome, login, senha, perfil, cargo, instituicao, matricula })
//                                      `cargo`: Órgão externo = JUIZ | MINISTERIO_PUBLICO | ADVOGADO (obrigatório); Agente coletor = DELEGADO (opcional);
//                                      `instituicao` (OAB | DPE) só para ADVOGADO; `matricula` opcional
//   listarVinculos(usuarioId) / concederVinculo({ usuarioId, processoId, documento, arquivoDocumento, validaAte }) /
//   revogarVinculo({ usuarioId, vinculoId })   (só o administrador; quem é sujeito a vínculo só vê os procedimentos vinculados)
//   listarProcessos()                  -> [{ id, pseudonimo, tipo }]  (tipo: INQUERITO | PROCESSO | PIC | NOTICIA_DE_FATO); o vestígio traz `procedimentoTipo`
//   recusar (T-04)                     { motivos: [...], detalhamento? }; a execução da destinação (T-07) leva o encerramento (documento, local, data e hora, recibo)
// Extras só do modo api: trocarSenha({ senhaAtual, novaSenha }) (troca obrigatória no primeiro acesso), para o
// administrador na T-10, revogarPermissao(usuarioId) e resetarSenha(usuarioId, senhaProvisoria), e baixarArquivoDoLaudo(vestigioId, versao)
// -> { blob, nome } (o PDF do laudo; no mock o arquivo não é guardado, por isso `suportaDownloadDeLaudo`).
// Extras só do mock (ausentes no modo api): simularAdulteracao, reiniciarDemonstracao. No modo api a adulteração
// é feita fora do navegador (`./custody.sh simular-adulteracao <RE>`), por isso `suportaSimularAdulteracao`.
import * as mock from './mockAdapter.js';
import * as http from './httpAdapter.js';

export const MODO_DADOS = import.meta.env?.VITE_DATA_MODE === 'api' ? 'api' : 'mock';

const CONTRATO = ['login', 'logout', 'listarProcessos', 'listarVestigios', 'obterVestigio', 'cadastrarVestigio',
  'registrarEvento', 'listarDestinatarios', 'consultarArquivo', 'linhaDoTempo', 'verificarIntegridade', 'listarUsuarios', 'criarUsuario',
  'listarLaudos', 'relatorioDoProcesso', 'comprovanteDoVestigio', 'conferirLacre', 'listarVinculos', 'concederVinculo', 'revogarVinculo'];

const adaptador = MODO_DADOS === 'api' ? http : mock;

for (const operacao of CONTRATO) {
  if (typeof adaptador[operacao] !== 'function') {
    throw new Error(`Adaptador de dados "${MODO_DADOS}" não implementa ${operacao}.`);
  }
}

export const ehSimulado = MODO_DADOS === 'mock';

export const {
  login, logout, listarProcessos, listarVestigios, obterVestigio, cadastrarVestigio,
  registrarEvento, listarDestinatarios, consultarArquivo, linhaDoTempo, verificarIntegridade, listarUsuarios, criarUsuario, listarLaudos,
  relatorioDoProcesso, comprovanteDoVestigio, conferirLacre, listarVinculos, concederVinculo, revogarVinculo,
} = adaptador;

export const trocarSenha = adaptador.trocarSenha;
export const sessaoAtual = adaptador.sessaoAtual;
export const revogarPermissao = adaptador.revogarPermissao;
export const resetarSenha = adaptador.resetarSenha;
export const suportaAdministracaoDeUsuarios = typeof adaptador.revogarPermissao === 'function';
export const baixarArquivoDoLaudo = adaptador.baixarArquivoDoLaudo;
export const suportaDownloadDeLaudo = typeof adaptador.baixarArquivoDoLaudo === 'function';
export const simularAdulteracao = adaptador.simularAdulteracao;
export const reiniciarDemonstracao = adaptador.reiniciarDemonstracao;
export const suportaSimularAdulteracao = typeof adaptador.simularAdulteracao === 'function';
