// Autoria: Lucas Barros Mota (2026)
// Casos de uso de sessão: login, sessão atual (com revalidação do usuário) e logout.
//
// Login, em ordem: (1) confere a senha contra o hash do MySQL, gastando o mesmo custo para usuário
// inexistente, bloqueado ou inativo; (2) abre a sessão na wallet, que destrava a chave com a mesma
// senha; (3) exige que a chave que a wallet devolveu seja a registrada na projeção do MySQL (a mesma
// que o ledger conhece). Se divergir, o login falha e o evento é auditado: foi assim que o laboratório
// anterior quebrou, com a chave da wallet diferente da do DID no ledger.
'use strict';

const {
  requisicaoInvalida, credenciaisInvalidas, sessaoInvalida, servicoIndisponivel, identidadeInconsistente, ErroAplicacao,
} = require('../domain/erros');
const { perfilParaFrontend } = require('../domain/perfis');
const { ErroDeServico } = require('../infra/clienteDeServico');
const { LimitadorPorIp, AgregadorDeFalhasDeLogin } = require('../domain/limitadoresDeLogin');

const LIMITE_LOGIN = 60;
const LIMITE_SENHA = 200;

const normalizarLogin = (login) => login.trim().toLowerCase();

const usuarioPodeEntrar = (usuario) => Boolean(
  usuario && usuario.situacao === 'ATIVO' && usuario.identidadeEstado === 'ATIVA'
  && usuario.did && usuario.keyId && usuario.publicKeyMultibase,
);

function paraUsuarioPublico(usuario) {
  return {
    id: usuario.id,
    login: usuario.login,
    nome: usuario.nome,
    perfil: perfilParaFrontend(usuario.perfilCodigo),
    ...(usuario.cargo ? { cargo: usuario.cargo } : {}),
    ...(usuario.instituicao ? { instituicao: usuario.instituicao } : {}),
    ...(usuario.matricula ? { matricula: usuario.matricula } : {}),
    deveTrocarSenha: usuario.deveTrocarSenha,
  };
}

const MUITAS_TENTATIVAS = () => new ErroAplicacao(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde alguns minutos.');

function criarCasosDeUsoDeSessao({
  repositorio, conferirSenha, conferirSenhaFalsa, carteira, limitador, sessoes, auditoria, registrarErro = () => {},
  limitadorPorIp = new LimitadorPorIp(), agregadorDeFalhas = new AgregadorDeFalhasDeLogin(),
}) {
  /** Falha de auditoria de um evento NEGATIVO não pode mudar a resposta nem derrubar a API. */
  async function auditarFalha(evento) {
    try {
      await auditoria.registrar(evento);
    } catch (erro) {
      registrarErro(`auditoria: falha ao registrar ${evento.acao} (${erro?.code ?? erro?.name})`);
    }
  }

  async function encerrarHandleDaWallet(handle) {
    try {
      await carteira.encerrarSessao(handle);
    } catch {
      // A wallet expira o handle sozinha (ociosidade/teto); nada a fazer se ela estiver fora do ar.
    }
  }

  async function abrirSessaoNaWallet(usuario, senha, origem) {
    try {
      return await carteira.abrirSessao({ did: usuario.did, senha });
    } catch (erro) {
      if (erro instanceof ErroDeServico && erro.status === 401 && erro.codigo === 'WALLET_CREDENCIAIS_INVALIDAS') {
        // A senha confere no MySQL mas não destrava a chave: os dois lados divergem. Um 401 de outro
        // código (token de serviço errado) é falha de infraestrutura e cai no 503 abaixo.
        await auditarFalha({ ...origem, intervenienteId: usuario.id, acao: 'LOGIN_FALHA_WALLET', registroId: usuario.id });
        throw identidadeInconsistente();
      }
      registrarErro(`wallet: indisponível no login (${erro?.status})`);
      throw servicoIndisponivel();
    }
  }

  /**
   * Falha de usuário INEXISTENTE: só a primeira da janela por IP vira linha (as demais são contadas) e a janela anterior
   * deixa um resumo. Usuário real continua com uma linha por falha, que o bloqueio por login já limita.
   */
  async function auditarFalhaDeUsuarioInexistente(origem, acao) {
    const { registrar, resumo } = agregadorDeFalhas.avaliar(origem.ip);
    if (resumo) await auditarResumoDeFalhas(resumo);
    if (registrar) await auditarFalha({ ...origem, intervenienteId: null, acao, registroId: null });
  }

  const auditarResumoDeFalhas = ({ ip, quantidade }) => auditarFalha({
    ip, intervenienteId: null, acao: 'LOGIN_FALHA_AGREGADA', entidade: 'sessao', registroId: quantidade,
  });

  /** Grava os resumos das janelas encerradas (chamado periodicamente pela API). */
  async function descarregarAuditoriaAgregada() {
    for (const resumo of agregadorDeFalhas.descarregarEncerrados()) await auditarResumoDeFalhas(resumo);
  }

  async function autenticar({ login, senha, ip, userAgent }) {
    if (!limitadorPorIp.permitir(ip)) throw MUITAS_TENTATIVAS();
    if (typeof login !== 'string' || typeof senha !== 'string'
        || login.trim().length === 0 || login.length > LIMITE_LOGIN || senha.length === 0 || senha.length > LIMITE_SENHA) {
      throw requisicaoInvalida('Informe usuário e senha.');
    }
    const origem = { ip, userAgent };
    const chave = normalizarLogin(login);
    const bloqueado = limitador.estaBloqueado(chave);
    const usuario = await repositorio.buscarPorLogin(login.trim());

    const senhaConfere = usuario && !bloqueado
      ? await conferirSenha(senha, usuario.senhaHash)
      : await conferirSenhaFalsa(senha);

    if (!senhaConfere) {
      const iniciouBloqueio = !bloqueado && limitador.registrarFalha(chave);
      const acao = iniciouBloqueio ? 'LOGIN_BLOQUEADO' : 'LOGIN_FALHA';
      if (usuario) await auditarFalha({ ...origem, intervenienteId: usuario.id, acao, registroId: usuario.id });
      else await auditarFalhaDeUsuarioInexistente(origem, acao);
      throw credenciaisInvalidas();
    }
    if (!usuarioPodeEntrar(usuario)) {
      await auditarFalha({ ...origem, intervenienteId: usuario.id, acao: 'LOGIN_NEGADO_INATIVO', registroId: usuario.id });
      throw credenciaisInvalidas();
    }

    const { handle, keyId, publicKeyMultibase } = await abrirSessaoNaWallet(usuario, senha, origem);
    if (keyId !== usuario.keyId || publicKeyMultibase !== usuario.publicKeyMultibase) {
      await encerrarHandleDaWallet(handle);
      await auditarFalha({ ...origem, intervenienteId: usuario.id, acao: 'LOGIN_CHAVE_DIVERGENTE', registroId: usuario.id });
      throw identidadeInconsistente();
    }

    try {
      await auditoria.registrar({ ...origem, intervenienteId: usuario.id, acao: 'LOGIN_OK', registroId: usuario.id });
    } catch (erro) {
      // Sem trilha não há login: o evento de sucesso é o que a auditoria existe para provar.
      await encerrarHandleDaWallet(handle);
      registrarErro(`auditoria: falha ao registrar LOGIN_OK (${erro?.code ?? erro?.name})`);
      throw servicoIndisponivel();
    }
    limitador.limpar(chave);
    const sessao = sessoes.criar({ intervenienteId: usuario.id, handleDaWallet: handle });
    return { sessaoId: sessao.id, usuario: paraUsuarioPublico(usuario) };
  }

  /** Sessão viva + usuário ainda ativo; caso contrário encerra tudo e lança 401. `registro` é a linha interna do usuário (não vai ao cliente). */
  async function obterSessaoAtual(sessaoId) {
    const sessao = sessoes.obter(sessaoId);
    if (!sessao) throw sessaoInvalida();
    const usuario = await repositorio.buscarPorId(sessao.intervenienteId);
    if (!usuarioPodeEntrar(usuario)) {
      sessoes.destruir(sessao.id);
      await encerrarHandleDaWallet(sessao.handleDaWallet);
      throw sessaoInvalida();
    }
    return { sessao, usuario: paraUsuarioPublico(usuario), registro: usuario };
  }

  async function encerrar({ sessaoId, ip, userAgent }) {
    const sessao = typeof sessaoId === 'string' ? sessoes.destruir(sessaoId) : null;
    if (!sessao) return;
    await encerrarHandleDaWallet(sessao.handleDaWallet);
    await auditarFalha({ ip, userAgent, intervenienteId: sessao.intervenienteId, acao: 'LOGOUT', registroId: sessao.intervenienteId });
  }

  return { autenticar, obterSessaoAtual, encerrar, descarregarAuditoriaAgregada };
}

module.exports = { criarCasosDeUsoDeSessao, usuarioPodeEntrar, paraUsuarioPublico };
