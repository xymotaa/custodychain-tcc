// Autoria: Lucas Barros Mota (2026)
// Gateway + ledger FALSOS: aplica as regras do chaincode `custodychain` que importam para a outbox
// (idempotência por commandId, estado do DID, versão do documento, janela temporal) e devolve os mesmos
// códigos CC_* do contrato. Não verifica assinaturas (isso é coberto pelos testes do gateway/chaincode).
'use strict';

const { hashCanonico } = require('../../shared/c14n.cjs');
const { ErroDeServico } = require('../src/infra/clienteDeServico');
const { TIPOS_DE_OPERACAO } = require('../src/domain/tiposDeOperacao');

const erro = (status, codigo, mensagem = codigo) => new ErroDeServico('gateway', status, codigo, mensagem);
const indisponivel = () => erro(502, 'GW_LEDGER_INDISPONIVEL', 'Falha ao comunicar com a rede Fabric.');
const semResposta = () => erro(0, 'INDISPONIVEL', 'gateway: sem resposta.');

function criarGatewayFalso({ agora = () => new Date() } = {}) {
  const dids = new Map();
  const credenciais = new Map();
  const comandos = new Map();
  const publicacoes = [];
  const antes = [];
  const depois = [];

  const doc = (did) => dids.get(did);
  const exigirDoc = (did) => {
    if (!doc(did)) throw erro(404, 'CC_DID_NAO_ENCONTRADO');
    return doc(did);
  };
  const exigirJanela = (comando) => {
    if (Date.parse(comando.expiresAt) < agora().getTime()) throw erro(400, 'CC_JANELA_TEMPORAL');
  };
  /** true se é reenvio idempotente do mesmo comando; lança conflito se o commandId vem com outro conteúdo. */
  const reenvio = (comando) => {
    const hash = hashCanonico(comando);
    if (!comandos.has(comando.commandId)) return false;
    if (comandos.get(comando.commandId) !== hash) throw erro(409, 'CC_CONFLITO_IDEMPOTENCIA');
    return true;
  };

  const aplicar = {
    [TIPOS_DE_OPERACAO.DID_REGISTRO]({ command }) {
      exigirJanela(command);
      if (reenvio(command)) return doc(command.did);
      if (doc(command.did)) throw erro(409, 'CC_DID_JA_EXISTE');
      comandos.set(command.commandId, hashCanonico(command));
      dids.set(command.did, {
        did: command.did, status: 'PENDENTE', documentVersion: 1,
        verificationMethod: [{ id: command.verificationMethodId, publicKeyMultibase: command.publicKeyMultibase, status: 'PENDING' }],
      });
      return doc(command.did);
    },
    [TIPOS_DE_OPERACAO.DID_ATIVACAO]({ command }) {
      exigirJanela(command);
      const administrador = exigirDoc(command.actorDid);
      if (administrador.status !== 'ATIVO') throw erro(403, 'CC_NAO_AUTORIZADO');
      if (reenvio(command)) return doc(command.subjectDid);
      const alvo = exigirDoc(command.subjectDid);
      if (alvo.status !== 'PENDENTE' || alvo.documentVersion !== command.expectedDocumentVersion) throw erro(409, 'CC_ESTADO_INVALIDO');
      comandos.set(command.commandId, hashCanonico(command));
      alvo.status = 'ATIVO';
      alvo.documentVersion += 1;
      alvo.verificationMethod[0].status = 'ACTIVE';
      return alvo;
    },
    [TIPOS_DE_OPERACAO.VC_PERMISSAO]({ credential }) {
      if (credenciais.has(credential.id)) return credential.id;
      if (exigirDoc(credential.issuer).status !== 'ATIVO') throw erro(409, 'CC_ESTADO_INVALIDO');
      if (exigirDoc(credential.credentialSubject.id).status !== 'ATIVO') throw erro(409, 'CC_ESTADO_INVALIDO');
      credenciais.set(credential.id, credential);
      return { credencialId: credential.id };
    },
    [TIPOS_DE_OPERACAO.DID_RECUPERACAO]({ command, adminSignature, candidateSignature }) {
      if (reenvio(command)) return doc(command.subjectDid);
      exigirJanela(command);
      if (!adminSignature || !candidateSignature) throw erro(400, 'CC_ASSINATURA_INVALIDA');
      if (exigirDoc(command.actorDid).status !== 'ATIVO') throw erro(403, 'CC_NAO_AUTORIZADO');
      const alvo = exigirDoc(command.subjectDid);
      if (alvo.status !== 'ATIVO') throw erro(409, 'CC_ESTADO_INVALIDO');
      if (alvo.documentVersion !== command.recoveryRequest.expectedDocumentVersion) throw erro(400, 'CC_COMANDO_INVALIDO');
      comandos.set(command.commandId, hashCanonico(command));
      for (const metodo of alvo.verificationMethod) if (metodo.status === 'ACTIVE') metodo.status = 'COMPROMISED';
      const novo = command.recoveryRequest.newVerificationMethod;
      alvo.verificationMethod.push({ id: novo.id, publicKeyMultibase: novo.publicKeyMultibase, status: 'ACTIVE' });
      alvo.documentVersion += 1;
      return alvo;
    },
    [TIPOS_DE_OPERACAO.VC_REVOGACAO]({ command }) {
      exigirJanela(command);
      if (!credenciais.has(command.credentialId)) throw erro(404, 'CC_CREDENCIAL_NAO_ENCONTRADA');
      credenciais.get(command.credentialId).revogada = true;
      return { revogada: true };
    },
    [TIPOS_DE_OPERACAO.DID_ROTACAO]({ command, currentKeyProof, newKeyProof }) {
      if (reenvio(command)) return doc(command.subjectDid);
      exigirJanela(command);
      if (!currentKeyProof?.signature || !newKeyProof?.signature) throw erro(400, 'CC_ASSINATURA_INVALIDA');
      const alvo = exigirDoc(command.subjectDid);
      if (alvo.status !== 'ATIVO') throw erro(409, 'CC_ESTADO_INVALIDO');
      if (alvo.documentVersion !== command.expectedDocumentVersion) throw erro(409, 'CC_VERSAO_CONFLITANTE');
      const atual = alvo.verificationMethod.find((metodo) => metodo.id === command.currentKeyId);
      if (!atual || atual.status !== 'ACTIVE') throw erro(403, 'CC_NAO_AUTORIZADO');
      comandos.set(command.commandId, hashCanonico(command));
      atual.status = 'RETIRED';
      alvo.verificationMethod.push({
        id: command.newVerificationMethod.id, publicKeyMultibase: command.newVerificationMethod.publicKeyMultibase, status: 'ACTIVE',
      });
      alvo.documentVersion += 1;
      return alvo;
    },
  };

  return {
    dids, credenciais, publicacoes,
    semearDidAtivo: ({ did, keyId, publicKeyMultibase }) => {
      dids.set(did, { did, status: 'ATIVO', documentVersion: 1, verificationMethod: [{ id: keyId, publicKeyMultibase, status: 'ACTIVE' }] });
    },
    /** Falhas a lançar nas próximas publicações, ANTES de o ledger aplicar (rede/endosso). */
    falharAntes: (...erros) => antes.push(...erros),
    /** O ledger aplica e a resposta se perde: o Fabric confirmou, mas a API não soube. */
    falharDepoisDeAplicar: (...erros) => depois.push(...erros),
    transitoria: indisponivel,
    semResposta,
    definitiva: (codigo = 'CC_ESTADO_INVALIDO', status = 409) => erro(status, codigo),

    async resolverDid(did) {
      return structuredClone(exigirDoc(did));
    },
    async verificarCredencial(id) {
      return { valido: credenciais.has(id) };
    },
    async publicar({ tipoEnvelope, agregadoId, envelopeJson }) {
      publicacoes.push({ tipoEnvelope, agregadoId, envelopeJson });
      if (antes.length) throw antes.shift();
      const resposta = structuredClone(aplicar[tipoEnvelope](JSON.parse(envelopeJson)));
      if (depois.length) throw depois.shift();
      return resposta;
    },
  };
}

module.exports = { criarGatewayFalso };
