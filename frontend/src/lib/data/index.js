// Autoria: Lucas Barros Mota (2026)
// Única fronteira de dados das telas. VITE_DATA_MODE=mock|api (padrão: mock).
//
// Contrato (todas assíncronas):
//   login({ login, senha })            -> usuário (sem senha); define a sessão
//   logout()
//   listarProcessos()                  -> [{ id, pseudonimo }]
//   listarVestigios() / obterVestigio(id)
//   cadastrarVestigio({ processoId, tipo, descricao, lacre, anexo, arquivoAnexo, hashVestigio })
//                                      (`arquivoAnexo` é o File: só o modo api o envia ao servidor; o mock o ignora)
//   registrarEvento({ vestigioId, tipo, ...parametros })   (ver TIPOS_EVENTO) -> { para: <estado novo>, ... }
//   listarDestinatarios()              -> [{ id, nome, perfil }]: quem pode receber uma remessa (sem o usuário logado)
//   linhaDoTempo(vestigioId)           -> eventos em ordem
//   verificarIntegridade(vestigioId)   -> { integro, hashRegistrado, hashRecalculado, eventos, ancoradoEm, txId, ... }
//                                      no modo api, também `situacao` (VERIFICADO | PENDENTE | FALHA) e `divergencias`
//   listarUsuarios() / criarUsuario({ nome, login, senha, perfil })
// Extra só do modo api: trocarSenha({ senhaAtual, novaSenha }) (troca obrigatória no primeiro acesso).
// Extras só do mock (ausentes no modo api): simularAdulteracao, reiniciarDemonstracao. No modo api a adulteração
// é feita fora do navegador (`./custody.sh simular-adulteracao <RE>`), por isso `suportaSimularAdulteracao`.
import * as mock from './mockAdapter.js';
import * as http from './httpAdapter.js';

export const MODO_DADOS = import.meta.env?.VITE_DATA_MODE === 'api' ? 'api' : 'mock';

const CONTRATO = ['login', 'logout', 'listarProcessos', 'listarVestigios', 'obterVestigio', 'cadastrarVestigio',
  'registrarEvento', 'listarDestinatarios', 'linhaDoTempo', 'verificarIntegridade', 'listarUsuarios', 'criarUsuario'];

const adaptador = MODO_DADOS === 'api' ? http : mock;

for (const operacao of CONTRATO) {
  if (typeof adaptador[operacao] !== 'function') {
    throw new Error(`Adaptador de dados "${MODO_DADOS}" não implementa ${operacao}.`);
  }
}

export const ehSimulado = MODO_DADOS === 'mock';

export const {
  login, logout, listarProcessos, listarVestigios, obterVestigio, cadastrarVestigio,
  registrarEvento, listarDestinatarios, linhaDoTempo, verificarIntegridade, listarUsuarios, criarUsuario,
} = adaptador;

export const trocarSenha = adaptador.trocarSenha;
export const simularAdulteracao = adaptador.simularAdulteracao;
export const reiniciarDemonstracao = adaptador.reiniciarDemonstracao;
export const suportaSimularAdulteracao = typeof adaptador.simularAdulteracao === 'function';
