// Autoria: Lucas Barros Mota (2026)
// Banco FALSO em memória com a mesma interface de unidadeDeTrabalho.js (intervenientes, ledger, auditoria,
// executar): transação com rollback de verdade (snapshot) e execução serializada, como o MySQL. A semântica
// do ledger (claim com lease, ordem por agregado, cascata de falha) é a mesma do repositorioDeLedger.js; o
// contrato em contratoDoLedger.js roda contra este fake E contra o MySQL real para impedir que divirjam.
'use strict';

const crypto = require('node:crypto');

const METODO_DID_POR_PERFIL = Object.freeze({
  ADMIN: 'did:legal:admin', CUSTODIA: 'did:legal:custodian', COLETOR: 'did:legal:delegate',
  PERITO: 'did:legal:expert', EXTERNO: 'did:legal:judge',
});

const duplicado = (mensagem) => Object.assign(new Error(mensagem), { code: 'ER_DUP_ENTRY' });
const copiaDaLinha = (linha) => ({ ...linha });
const estaAberta = (linha) => linha.estado === 'PENDENTE' || linha.estado === 'PROCESSANDO';

function restaurarLista(lista, copia) {
  lista.splice(0, lista.length, ...copia.map(copiaDaLinha));
}

function criarBancoEmMemoria({ agora = () => new Date() } = {}) {
  const usuarios = new Map();
  const credenciais = [];
  const linhasDoLedger = [];
  const eventosDeAuditoria = [];
  const proximo = { usuario: 2, ledger: 1 };
  const falhas = { auditoria: null };

  const intervenientes = {
    usuarios, credenciais,
    adicionar: (usuario) => { usuarios.set(usuario.id, usuario); },
    buscarPorLogin: async (login) => [...usuarios.values()].find((u) => u.login.toLowerCase() === login.toLowerCase()) ?? null,
    buscarPorId: async (id) => usuarios.get(String(id)) ?? null,
    listar: async () => [...usuarios.values()],
    buscarMetodoDid: async (perfilCodigo) => METODO_DID_POR_PERFIL[perfilCodigo] ?? null,
    travarPorId: async (id) => usuarios.get(String(id)) ?? null,
    async criarGerado({ perfilCodigo, login, nome, did, senhaHash }) {
      if ([...usuarios.values()].some((u) => u.login === login || u.did === did)) throw duplicado('login ou did já existe');
      const id = String(proximo.usuario++);
      usuarios.set(id, {
        id, login, nome, did, senhaHash, deveTrocarSenha: true, keyId: null, publicKeyMultibase: null,
        identidadeEstado: 'DESCONHECIDA', situacao: 'GERADO', perfilCodigo, metodoDid: METODO_DID_POR_PERFIL[perfilCodigo],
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
      return credenciais.filter((c) => c.titularId === String(titularId)).at(-1) ?? null;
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
    proximo: { ...proximo },
  });
  function restaurar(foto) {
    usuarios.clear();
    for (const [id, u] of foto.usuarios) usuarios.set(id, u);
    restaurarLista(credenciais, foto.credenciais);
    restaurarLista(linhasDoLedger, foto.linhas);
    restaurarLista(eventosDeAuditoria, foto.eventos);
    Object.assign(proximo, foto.proximo);
  }

  let fila = Promise.resolve();
  const unidade = {
    intervenientes, ledger, auditoria,
    /** Transação serializada com rollback; as chamadas concorrentes esperam a vez, como no banco real. */
    executar(trabalho) {
      const execucao = fila.then(async () => {
        const foto = instantaneo();
        try {
          return await trabalho({ intervenientes, ledger, auditoria });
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
