// Autoria: Lucas Barros Mota (2026)
// Peças comuns dos workloads do Caliper: identidades sintéticas do canal de benchmark e envio de uma operação assinada.
// A montagem e a assinatura acontecem ANTES de o Caliper marcar o início da transação, então não entram na latência.
'use strict';

const crypto = require('node:crypto');
const { carregarIdentidades } = require('../lib/identidades');
const { lerConfiguracao } = require('../lib/rede');

const configuracao = lerConfiguracao();
const IDENTIDADE_DO_CALIPER = 'User1';

/** Identidades do canal de benchmark; lança com instrução clara se `npm run preparar` ainda não rodou. */
function carregarOuFalhar() {
  const estado = carregarIdentidades(configuracao.pastaGerada, configuracao.canal);
  if (!estado?.preparadoEm) throw new Error('Canal de benchmark não preparado: rode `npm run preparar` antes (gerado/identidades.json ausente ou incompleto).');
  return estado;
}

const hashAleatorio = () => crypto.randomBytes(32).toString('hex');

/** UUID minúsculo válido para assetRef, derivado de uma semente (mesma semente, mesmo ativo em todos os workers). */
function assetRefDeterministico(semente) {
  const h = crypto.createHash('sha256').update(semente).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function enviarOperacaoAssinada(adaptador, operacao) {
  return adaptador.sendRequests({
    contractId: configuracao.chaincode,
    contractFunction: 'RegistrarOperacaoAssinadaV1',
    contractArguments: [JSON.stringify(operacao)],
    invokerIdentity: IDENTIDADE_DO_CALIPER,
    readOnly: false,
  });
}

function lerAtivoPeloCaliper(adaptador, assetRef) {
  return adaptador.sendRequests({
    contractId: configuracao.chaincode,
    contractFunction: 'LerAtivo',
    contractArguments: [assetRef],
    invokerIdentity: IDENTIDADE_DO_CALIPER,
    readOnly: true,
  });
}

module.exports = {
  configuracao, carregarOuFalhar, hashAleatorio, assetRefDeterministico, enviarOperacaoAssinada, lerAtivoPeloCaliper,
};
