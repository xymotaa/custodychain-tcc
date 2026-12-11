// Autoria: Lucas Barros Mota (2026)
// Semeador da demonstração: leva uma instalação NOVA ao estado do plano (planoDeDemonstracao.js) usando SÓ a API HTTP real
// (a mesma que o frontend usa), de modo que tudo passe pelas regras de negócio, pela wallet, pelo gateway e pelo ledger. O
// único acesso direto ao banco é o cadastro de procedimentos, que a API não oferece (fora do escopo); ele entra por uma porta
// injetada. É idempotente: usuário, procedimento, vínculo e vestígio são reconhecidos pelas marcas da demonstração (login
// `demo.*`, número do procedimento, lacre `DEMO-*`) e cada roteiro retoma do último evento confirmado no ledger.
// As senhas vivem só no arquivo de credenciais (credenciais.js): nada que passe por `registrar` as contém.
'use strict';

const crypto = require('node:crypto');
const { calcularHashDoVestigio } = require('../domain/hashVestigio');
const { gerarPdfMinimo } = require('./pdfMinimo');
const { gerarSenhaAleatoria } = require('./credenciais');
const { ErroDaApi } = require('./clienteHttp');
const {
  LOGIN_DO_ADMIN, MARCA, LACRE_ORIGINAL, LACRE_NOVO, MINUTOS_ENTRE_COLETA_E_SAIDA, MINUTOS_ENTRE_COLETA_E_CHEGADA, MS_POR_MINUTO,
} = require('./planoDeDemonstracao');

const STATUS_CREDENCIAL_RECUSADA = 401;
const CODIGO_SESSAO_INVALIDA = 'SESSAO_INVALIDA';
const LOCAL_DA_DESTINACAO = 'Central de Custódia de Demonstração, Belém';
const ANO_DO_DOCUMENTO = 2026;
const ESPERAS_PELA_LINHA_DO_TEMPO = 240;
const ITENS_POR_PAGINA = 100; // as listas da API são paginadas (máximo de 100 por página)

/** Falha do roteiro que o operador precisa ler (a mensagem nunca contém senha). */
class ErroDeSemeadura extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroDeSemeadura';
  }
}

const descreverErro = (erro) => (erro instanceof ErroDaApi ? `${erro.status} ${erro.codigo ?? ''}`.trim() : erro.message);

function arquivoSintetico({ nome, linhas }) {
  const buffer = gerarPdfMinimo([`${linhas[0]} [${MARCA}]`, ...linhas.slice(1)]);
  return { nome, tamanho: buffer.length, sha256: crypto.createHash('sha256').update(buffer).digest('hex'), buffer };
}
const descricaoDoArquivo = ({ nome, tamanho, sha256 }) => ({ nome, tamanho, sha256 });

function criarContadores() {
  const grupo = () => ({ criados: 0, existentes: 0, retomados: 0 });
  return {
    usuarios: grupo(), contasReais: grupo(), procedimentos: grupo(), vinculos: grupo(), vestigios: grupo(), operacoes: { confirmadas: 0 }, falhas: [],
  };
}

/**
 * Junta as páginas de uma lista paginada: `buscarPagina(n)` devolve `{ corpo }` com `corpo[chave]` (os itens) e `corpo.total`; para quando já
 * juntou o total ou quando uma página vem vazia.
 */
async function coletarPaginas(buscarPagina, chave) {
  const itens = [];
  for (let pagina = 1; ; pagina += 1) {
    const { corpo } = await buscarPagina(pagina);
    itens.push(...corpo[chave]);
    if (corpo[chave].length === 0 || itens.length >= corpo.total) return itens;
  }
}

/**
 * @param {object} dependencias
 * @param {object} dependencias.cliente cliente HTTP (clienteHttp.js)
 * @param {{ garantir(def: object): Promise<{ id: string, criado: boolean }> }} dependencias.procedimentos porta de cadastro de procedimentos
 * @param {object} dependencias.credenciais arquivo de credenciais (credenciais.js)
 * @param {(dados: { login: string, nome: string, senha: string }) => Promise<void>} [dependencias.criarAdministrador]
 *   cria o administrador (seed-admin); sem ele o administrador já precisa estar no arquivo de credenciais
 * @param {(linha: string) => void} [dependencias.registrar] progresso para o operador (nunca recebe senha)
 * @param {() => string} [dependencias.gerarSenha]
 */
function criarSemeador({
  cliente, procedimentos, credenciais, criarAdministrador, registrar = () => {}, gerarSenha = gerarSenhaAleatoria,
}) {
  const sessoes = new Map();
  const contadores = criarContadores();

  // ------------------------------------------------------------------------------------------------------- sessões

  /** Entra com a senha guardada (ou a anterior, se uma troca ficou pela metade). Guarda também a senha que funcionou, só em memória. */
  async function sessaoDe(login) {
    if (sessoes.has(login)) return sessoes.get(login);
    const entrada = credenciais.obter(login);
    if (!entrada) throw new ErroDeSemeadura(`Não há senha de ${login} no arquivo de credenciais (${credenciais.caminho}).`);
    for (const senha of [entrada.senha, entrada.anterior].filter(Boolean)) {
      try {
        const sessao = { ...(await cliente.entrar(login, senha)), senha };
        sessoes.set(login, sessao);
        return sessao;
      } catch (erro) {
        if (!(erro instanceof ErroDaApi) || erro.status !== STATUS_CREDENCIAL_RECUSADA) throw erro;
      }
    }
    throw new ErroDeSemeadura(`O login de ${login} foi recusado com as senhas do arquivo de credenciais.`);
  }

  /** Chamada autenticada como `login`; renova a sessão uma vez se a API a tiver encerrado. */
  async function como(login, metodo, caminho, opcoes) {
    for (let tentativa = 1; ; tentativa += 1) {
      try {
        return await cliente.chamar(await sessaoDe(login), metodo, caminho, opcoes);
      } catch (erro) {
        if (tentativa > 1 || !(erro instanceof ErroDaApi) || erro.codigo !== CODIGO_SESSAO_INVALIDA) throw erro;
        sessoes.delete(login);
      }
    }
  }

  /** Todas as páginas de uma lista paginada da API, como `login`. */
  const listarTodas = (login, caminho, chave) => coletarPaginas(
    (pagina) => como(login, 'GET', `${caminho}?limite=${ITENS_POR_PAGINA}&pagina=${pagina}`), chave,
  );

  async function confirmar(login, operationId) {
    await cliente.aguardarOperacao(await sessaoDe(login), operationId);
    contadores.operacoes.confirmadas += 1;
  }

  async function enviarArquivo(login, arquivo) {
    await como(login, 'PUT', `/api/anexos/${arquivo.sha256}`, { bruto: arquivo.buffer, contexto: `envio de ${arquivo.nome}` });
    return descricaoDoArquivo(arquivo);
  }

  // ----------------------------------------------------------------------------------------------------- administrador

  async function garantirAdministrador(definicao) {
    let entrada = credenciais.obter(LOGIN_DO_ADMIN);
    if (!entrada && !criarAdministrador) {
      throw new ErroDeSemeadura(`O administrador ${LOGIN_DO_ADMIN} não está no arquivo de credenciais (${credenciais.caminho}). Rode com --criar-admin ou registre-o ali.`);
    }
    const nova = !entrada;
    if (nova) {
      // Grava ANTES de criar: se o processo morrer no meio do seed-admin, a senha usada não se perde.
      entrada = { papel: definicao.papel, senha: gerarSenha() };
      credenciais.definir(LOGIN_DO_ADMIN, entrada);
    }
    try {
      await sessaoDe(LOGIN_DO_ADMIN);
      registrar(`administrador ${LOGIN_DO_ADMIN}: já existia`);
      return;
    } catch (erro) {
      if (!criarAdministrador || !(erro instanceof ErroDeSemeadura || (erro instanceof ErroDaApi && erro.status === STATUS_CREDENCIAL_RECUSADA))) throw erro;
    }
    try {
      await criarAdministrador({ login: LOGIN_DO_ADMIN, nome: definicao.nome, senha: entrada.senha });
      await sessaoDe(LOGIN_DO_ADMIN);
    } catch (erro) {
      if (nova) credenciais.remover(LOGIN_DO_ADMIN);
      throw erro;
    }
    registrar(`administrador ${LOGIN_DO_ADMIN}: criado pelo seed-admin`);
  }

  // ------------------------------------------------------------------------------------------------------------ usuários

  /** Primeiro acesso: o usuário criado pelo admin entra com a senha provisória e troca por uma final aleatória (D1). */
  async function concluirPrimeiroAcesso(definicao) {
    const { login, papel } = definicao;
    const sessao = await sessaoDe(login);
    if (!sessao.usuario.deveTrocarSenha) {
      if (credenciais.obter(login).anterior) credenciais.definir(login, { papel, senha: credenciais.obter(login).senha });
      return;
    }
    const nova = gerarSenha();
    // A senha anterior fica no arquivo até a troca ser confirmada pelo ledger: se algo falhar no meio, nenhuma credencial se perde.
    credenciais.definir(login, { papel, senha: nova, anterior: sessao.senha });
    const resposta = await cliente.chamar(sessao, 'POST', '/api/sessao/senha', { corpo: { senhaAtual: sessao.senha, novaSenha: nova }, contexto: `troca de senha de ${login}` });
    await confirmar(login, resposta.corpo.operationId);
    // A troca rotaciona a chave da wallet: a sessão anterior fica obsoleta, então entra de novo com a senha nova.
    sessoes.delete(login);
    credenciais.definir(login, { papel, senha: nova });
    await sessaoDe(login);
  }

  async function garantirUsuario(definicao, listados) {
    const { login } = definicao;
    const existente = listados.find((usuario) => usuario.login === login);
    if (existente?.situacao === 'ATIVO') {
      if (!credenciais.obter(login)) {
        throw new ErroDeSemeadura(`O usuário ${login} já existe, mas o arquivo de credenciais não tem a senha dele.`);
      }
      contadores.usuarios.existentes += 1;
      registrar(`usuário ${login} (${definicao.papel}): já existia`);
    } else {
      const retomada = Boolean(existente);
      let entrada = credenciais.obter(login);
      if (!entrada) {
        entrada = { papel: definicao.papel, senha: gerarSenha() };
        credenciais.definir(login, entrada); // antes de criar: a senha provisória não se perde se o processo morrer
      }
      const { cargo, instituicao, matricula, nome, perfil } = definicao;
      const criado = await como(LOGIN_DO_ADMIN, 'POST', '/api/usuarios', {
        corpo: { login, nome, perfil, cargo, instituicao, matricula, senha: entrada.senha }, contexto: `criação de ${login}`,
      });
      for (const { operationId } of criado.corpo.operacoes) await confirmar(LOGIN_DO_ADMIN, operationId);
      contadores.usuarios[retomada ? 'retomados' : 'criados'] += 1;
      registrar(`usuário ${login} (${definicao.papel}): ${retomada ? 'ativação retomada' : 'criado'}`);
    }
    await concluirPrimeiroAcesso(definicao);
    const { corpo } = await como(LOGIN_DO_ADMIN, 'GET', `/api/usuarios?limite=${ITENS_POR_PAGINA}&texto=${encodeURIComponent(login)}`);
    return corpo.usuarios.find((usuario) => usuario.login === login).id;
  }

  // ------------------------------------------------------------------------------------------------------ contas reais

  const rotuloDaConta = (conta) => `conta real ${conta.login} (${conta.perfilDoArquivo}${conta.cargo ? `/${conta.cargo}` : ''})`;

  /**
   * Conta de pessoa real (opção --reais): criada pelo admin com senha PROVISÓRIA aleatória, guardada só no arquivo de credenciais.
   * Este método NUNCA entra com a conta nem conclui a troca de senha: a pessoa define a senha definitiva no primeiro acesso.
   * Conta que já existe não é tocada (nem a senha provisória, se houver). Devolve 'criada' | 'retomada' | 'existente'.
   */
  async function garantirContaReal(conta, listados) {
    const existente = listados.find((usuario) => usuario.login === conta.login);
    if (existente && (existente.perfil !== conta.perfil || (existente.cargo ?? null) !== conta.cargo)) {
      throw new ErroDeSemeadura(`${rotuloDaConta(conta)}: o login já existe com outro perfil ou cargo; nada foi alterado.`);
    }
    const provisoria = credenciais.obterProvisoria(conta.login);
    const ativacaoPendente = existente?.situacao === 'GERADO' && Boolean(provisoria);
    if (existente && !ativacaoPendente) {
      contadores.contasReais.existentes += 1;
      registrar(`${rotuloDaConta(conta)}: já existia`);
      return 'existente';
    }
    const entrada = provisoria ?? { perfil: conta.perfilDoArquivo, nome: conta.nome, senha: gerarSenha() };
    if (!provisoria) credenciais.definirProvisoria(conta.login, entrada); // antes de criar: a senha provisória não se perde se o processo morrer
    const criado = await como(LOGIN_DO_ADMIN, 'POST', '/api/usuarios', {
      corpo: { login: conta.login, nome: conta.nome, perfil: conta.perfil, ...(conta.cargo ? { cargo: conta.cargo } : {}), senha: entrada.senha },
      contexto: `criação de ${conta.login}`,
    });
    for (const { operationId } of criado.corpo.operacoes) await confirmar(LOGIN_DO_ADMIN, operationId);
    const situacao = ativacaoPendente ? 'retomada' : 'criada';
    contadores.contasReais[ativacaoPendente ? 'retomados' : 'criados'] += 1;
    registrar(`${rotuloDaConta(conta)}: ${situacao === 'criada' ? 'criada' : 'ativação retomada'} com senha provisória (ver arquivo de credenciais)`);
    return situacao;
  }

  // -------------------------------------------------------------------------------------------------------- vínculos

  async function garantirVinculos(plano, idsDeUsuario, idsDeProcedimento) {
    const porLogin = Map.groupBy(plano.vinculos, (vinculo) => vinculo.login);
    for (const [login, desejados] of porLogin) {
      const usuarioId = idsDeUsuario.get(login);
      const atuais = (await como(LOGIN_DO_ADMIN, 'GET', `/api/usuarios/${usuarioId}/vinculos`)).corpo.vinculos;
      for (const desejado of desejados) {
        const processoId = idsDeProcedimento.get(desejado.procedimento);
        if (atuais.some((vinculo) => vinculo.processoId === processoId)) {
          contadores.vinculos.existentes += 1;
          continue;
        }
        const procedimento = plano.procedimentos.find((p) => p.chave === desejado.procedimento);
        const arquivo = arquivoSintetico({
          nome: `vinculo-${login}-${desejado.procedimento}.pdf`,
          linhas: [`Documento de vínculo ${desejado.documento.tipo}`, `Número: ${desejado.documento.numero}`, `Procedimento: ${procedimento.nomeOperacao}`, `Usuário: ${login}`],
        });
        const documento = { ...(await enviarArquivo(LOGIN_DO_ADMIN, arquivo)), ...desejado.documento };
        await como(LOGIN_DO_ADMIN, 'POST', `/api/usuarios/${usuarioId}/vinculos`, {
          corpo: { processoId, documento, validaAte: desejado.validaAte }, contexto: `vínculo de ${login} a ${desejado.procedimento}`,
        });
        contadores.vinculos.criados += 1;
      }
      registrar(`vínculos de ${login}: ${desejados.length} procedimento(s)`);
    }
  }

  // ------------------------------------------------------------------------------------------------------------ vestígios

  const instanteMaisMinutos = (iso, minutos) => new Date(new Date(iso).getTime() + minutos * MS_POR_MINUTO).toISOString();

  async function cadastrar(vestigio, processoId) {
    const anexo = vestigio.anexo
      ? await enviarArquivo(vestigio.cadastrante, arquivoSintetico({ nome: vestigio.anexo.nome, linhas: [vestigio.anexo.titulo, `Vestígio ${vestigio.chave.toUpperCase()}`, `Lacre ${vestigio.lacre}`] }))
      : null;
    const entrada = {
      processoId, tipo: vestigio.tipo, descricao: vestigio.descricao, lacre: vestigio.lacre, localColeta: vestigio.local,
      dataHoraColeta: vestigio.dataHoraColeta, anexo, ...(vestigio.atributos ? { atributos: vestigio.atributos } : {}),
    };
    const hashVestigio = calcularHashDoVestigio({ ...entrada, anexoSha256: anexo?.sha256 });
    const resposta = await como(vestigio.cadastrante, 'POST', '/api/vestigios', { corpo: { ...entrada, hashVestigio }, contexto: `cadastro de ${vestigio.chave}` });
    await confirmar(vestigio.cadastrante, resposta.corpo.operationId);
    return resposta.corpo.vestigio.id;
  }

  const resolverLacre = (vestigio, lacre) => ({ [LACRE_ORIGINAL]: vestigio.lacre, [LACRE_NOVO]: vestigio.lacreNovo })[lacre] ?? lacre;

  function transporteDeSaida(vestigio, passo) {
    return { ...passo.transporte, ...(passo.primeiraPerna ? { saidaEm: instanteMaisMinutos(vestigio.dataHoraColeta, MINUTOS_ENTRE_COLETA_E_SAIDA) } : {}) };
  }

  function transporteDeChegada(vestigio, passo) {
    const { emRelacaoAColetaMin, ...chegada } = passo.chegada;
    return { ...chegada, ...(emRelacaoAColetaMin ? { chegadaEm: instanteMaisMinutos(vestigio.dataHoraColeta, emRelacaoAColetaMin) } : {}) };
  }

  /** Conferências somente de leitura antes do passo: o aviso de lacre (T-04) e, na entrada inicial, a barragem do recebimento (409). */
  async function conferirAntes(vestigio, vestigioId, passo) {
    if (!passo.conferencia) return;
    const { lacreErrado, esperado } = passo.conferencia;
    const { corpo } = await como(passo.ator, 'POST', `/api/vestigios/${vestigioId}/conferir-lacre`, { corpo: { lacreInformado: lacreErrado }, contexto: `conferência de lacre de ${vestigio.chave}` });
    if (corpo.confere !== esperado.confere || corpo.podeProsseguir !== esperado.podeProsseguir) {
      throw new ErroDeSemeadura(`${vestigio.chave}: a conferência de lacre respondeu ${JSON.stringify(corpo)}, esperado ${JSON.stringify(esperado)}.`);
    }
    if (passo.recebimentoBarrado) {
      const tentativa = await cliente.requisitar('POST', `/api/vestigios/${vestigioId}/eventos`, {
        corpo: { tipo: 'receber', lacreInformado: passo.recebimentoBarrado }, cookie: (await sessaoDe(passo.ator)).cookie,
      });
      if (tentativa.status !== 409 || tentativa.corpo?.codigo !== 'LACRE_DIVERGENTE_NA_ENTRADA') {
        throw new ErroDeSemeadura(`${vestigio.chave}: o recebimento com lacre divergente na entrada devia ser barrado (409), mas respondeu ${tentativa.status}.`);
      }
    }
  }

  /** Monta o corpo do evento e envia os arquivos que ele exige (laudo, decisão, recibo). */
  async function corpoDoPasso(vestigio, passo, idsDeUsuario) {
    switch (passo.tipo) {
      case 'transferir':
        return { tipo: 'transferir', destinoId: idsDeUsuario.get(passo.destino), transporte: transporteDeSaida(vestigio, passo) };
      case 'receber':
        return { tipo: 'receber', lacreInformado: resolverLacre(vestigio, passo.lacre), transporte: transporteDeChegada(vestigio, passo) };
      case 'recusar':
        return { tipo: 'recusar', motivos: passo.motivos, detalhamento: passo.detalhamento };
      case 'iniciarPericia':
        return { tipo: 'iniciarPericia', justificativa: passo.justificativa };
      case 'emitirLaudo': {
        const laudo = await enviarArquivo(passo.ator, arquivoSintetico({
          nome: `laudo-${vestigio.chave}-v${passo.versao}.pdf`,
          linhas: [`Laudo pericial, versão ${passo.versao}`, `Vestígio ${vestigio.chave.toUpperCase()} (${vestigio.tipo})`, passo.resumo, 'Documento sintético, sem valor pericial.'],
        }));
        return { tipo: 'emitirLaudo', laudo };
      }
      case 'resselar':
        return { tipo: 'resselar', novoLacre: vestigio.lacreNovo };
      case 'armazenar':
        return { tipo: 'armazenar' };
      case 'determinarDestinacao': {
        const anexo = await enviarArquivo(passo.ator, arquivoSintetico({
          nome: `decisao-${vestigio.chave}.pdf`, linhas: [`Decisão que determina: ${passo.tipoDestinacao}`, `Vestígio ${vestigio.chave.toUpperCase()}`, 'Documento sintético.'],
        }));
        return {
          tipo: 'determinarDestinacao', tipoDestinacao: passo.tipoDestinacao, anexo, observacao: passo.observacao,
          numeroDocumentoDecisao: `DECISAO-DEMO-${vestigio.chave.toUpperCase()}/${ANO_DO_DOCUMENTO}`,
        };
      }
      case 'executarDestinacao': {
        const recibo = await enviarArquivo(passo.ator, arquivoSintetico({
          nome: `recibo-${vestigio.chave}.pdf`, linhas: ['Recibo de encerramento da destinação', `Vestígio ${vestigio.chave.toUpperCase()}`, 'Documento sintético.'],
        }));
        return {
          tipo: 'executarDestinacao', recibo, localDestinacao: LOCAL_DA_DESTINACAO,
          numeroDocumentoEncerramento: `TERMO-DEMO-${vestigio.chave.toUpperCase()}/${ANO_DO_DOCUMENTO}`,
        };
      }
      case 'revogarDeterminacao':
        return { tipo: 'revogarDeterminacao', justificativa: passo.justificativa };
      default:
        throw new ErroDeSemeadura(`Passo desconhecido no plano: ${passo.tipo}`);
    }
  }

  /** Espera todas as operações do vestígio estarem confirmadas e devolve quantas são (cadastro incluso). */
  async function eventosConfirmados(vestigioId) {
    const sessao = await sessaoDe(LOGIN_DO_ADMIN);
    for (let tentativa = 1; ; tentativa += 1) {
      const { corpo } = await cliente.chamar(sessao, 'GET', `/api/vestigios/${vestigioId}/linha-do-tempo`);
      if (corpo.eventos.every((evento) => evento.confirmado)) return corpo.eventos.length;
      if (tentativa > ESPERAS_PELA_LINHA_DO_TEMPO) throw new ErroDeSemeadura(`O vestígio ${vestigioId} tem operação pendente que não foi confirmada.`);
      await cliente.aguardarProgresso();
    }
  }

  async function executarRoteiro(vestigio, idsDeUsuario, idsDeProcedimento, existentes) {
    let vestigioId = existentes.find((e) => e.lacre === vestigio.lacre || e.lacre === vestigio.lacreNovo)?.id;
    const existia = Boolean(vestigioId);
    if (!existia) vestigioId = await cadastrar(vestigio, idsDeProcedimento.get(vestigio.procedimento));
    const feitos = (await eventosConfirmados(vestigioId)) - 1;
    if (feitos < 0) {
      throw new ErroDeSemeadura(`${vestigio.chave}: o vestígio de lacre ${vestigio.lacre} existe, mas o cadastro dele nunca foi confirmado no ledger (operação falhou ou expirou); trate-o à mão ou use uma instalação nova.`);
    }
    for (let indice = feitos; indice < vestigio.passos.length; indice += 1) {
      const passo = vestigio.passos[indice];
      await conferirAntes(vestigio, vestigioId, passo);
      const corpo = await corpoDoPasso(vestigio, passo, idsDeUsuario);
      const resposta = await como(passo.ator, 'POST', `/api/vestigios/${vestigioId}/eventos`, { corpo, contexto: `${vestigio.chave}: ${passo.tipo}` });
      await confirmar(passo.ator, resposta.corpo.operationId);
    }
    const lido = (await como(LOGIN_DO_ADMIN, 'GET', `/api/vestigios/${vestigioId}`)).corpo.vestigio;
    if (lido.estado !== vestigio.estadoFinal) throw new ErroDeSemeadura(`${vestigio.chave}: estado final ${lido.estado}, esperado ${vestigio.estadoFinal}.`);
    const grupo = !existia ? 'criados' : feitos < vestigio.passos.length ? 'retomados' : 'existentes';
    contadores.vestigios[grupo] += 1;
    registrar(`vestígio ${vestigio.chave.toUpperCase()} (${vestigio.tipo}): ${grupo === 'existentes' ? 'já estava completo' : `${grupo === 'criados' ? 'criado' : 'retomado'} até ${vestigio.estadoFinal}`}`);
    return { estado: lido.estado };
  }

  // --------------------------------------------------------------------------------------------------------- orquestração

  /** Uma falha de roteiro não derruba os demais: vai para o relatório e a próxima execução retoma dali. */
  async function tentar(rotulo, acao) {
    try {
      return await acao();
    } catch (erro) {
      contadores.falhas.push({ rotulo, motivo: descreverErro(erro) });
      registrar(`FALHA em ${rotulo}: ${descreverErro(erro)}`);
      return null;
    }
  }

  /** @param {object[]} [contasReais] contas já validadas (contasReais.js); nenhum vínculo é concedido a elas. */
  async function semear(plano, contasReais = []) {
    const [definicaoDoAdmin, ...demais] = plano.usuarios;
    await garantirAdministrador(definicaoDoAdmin);

    const listados = await listarTodas(LOGIN_DO_ADMIN, '/api/usuarios', 'usuarios');
    const idsDeUsuario = new Map([[LOGIN_DO_ADMIN, listados.find((u) => u.login === LOGIN_DO_ADMIN)?.id]]);
    for (const definicao of demais) {
      const id = await tentar(`usuário ${definicao.login}`, () => garantirUsuario(definicao, listados));
      if (id) idsDeUsuario.set(definicao.login, id);
    }

    const situacaoDasContasReais = new Map();
    for (const conta of contasReais) {
      const situacao = await tentar(rotuloDaConta(conta), () => garantirContaReal(conta, listados));
      if (situacao) situacaoDasContasReais.set(conta.login, situacao);
    }

    const idsDeProcedimento = new Map();
    for (const definicao of plano.procedimentos) {
      const { id, criado } = await procedimentos.garantir(definicao);
      idsDeProcedimento.set(definicao.chave, id);
      contadores.procedimentos[criado ? 'criados' : 'existentes'] += 1;
    }
    registrar(`procedimentos: ${contadores.procedimentos.criados} criado(s), ${contadores.procedimentos.existentes} já existia(m)`);

    await tentar('vínculos', () => garantirVinculos(plano, idsDeUsuario, idsDeProcedimento));

    const existentes = await listarTodas(LOGIN_DO_ADMIN, '/api/vestigios', 'vestigios');
    for (const vestigio of plano.vestigios) {
      await tentar(`vestígio ${vestigio.chave}`, () => executarRoteiro(vestigio, idsDeUsuario, idsDeProcedimento, existentes));
    }
    return relatorio(plano, contasReais, situacaoDasContasReais);
  }

  /** Contagens do que está no sistema agora (lido da API, não do que esta execução fez). Sem senhas. */
  async function relatorio(plano, contasReais, situacaoDasContasReais) {
    const lidos = (await listarTodas(LOGIN_DO_ADMIN, '/api/vestigios', 'vestigios'))
      .filter((vestigio) => plano.vestigios.some((p) => p.lacre === vestigio.lacre || p.lacreNovo === vestigio.lacre));
    const contar = (chave) => lidos.reduce((total, vestigio) => ({ ...total, [vestigio[chave]]: (total[vestigio[chave]] ?? 0) + 1 }), {});
    const usuarios = (await listarTodas(LOGIN_DO_ADMIN, '/api/usuarios', 'usuarios')).filter((u) => u.login.startsWith('demo.'));
    return {
      planejado: { usuarios: plano.usuarios.length, contasReais: contasReais.length, procedimentos: plano.procedimentos.length, vinculos: plano.vinculos.length, vestigios: plano.vestigios.length },
      usuariosAtivos: usuarios.filter((u) => u.situacao === 'ATIVO').length,
      // Só logins, perfis e situação: nunca nome nem senha.
      contasReais: contasReais.filter((conta) => situacaoDasContasReais.has(conta.login)).map((conta) => ({
        login: conta.login, perfil: conta.perfilDoArquivo, ...(conta.cargo ? { cargo: conta.cargo } : {}),
        situacao: situacaoDasContasReais.get(conta.login), precisaDeVinculo: conta.precisaDeVinculo,
      })),
      vestigiosPorTipo: contar('tipo'),
      vestigiosPorEstado: contar('estado'),
      estaExecucao: contadores,
    };
  }

  return { semear };
}

module.exports = { criarSemeador, ErroDeSemeadura, arquivoSintetico, coletarPaginas };
