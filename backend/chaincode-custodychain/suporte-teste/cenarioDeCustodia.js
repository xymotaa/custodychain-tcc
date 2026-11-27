// Autoria: Lucas Barros Mota (2026)
// Cenário compartilhado dos testes de custódia do chaincode: contrato real sobre o stub em memória, admin, uma pessoa
// de cada perfil (com DID ativo e VC de permissão) e atalhos para chegar a cada estado do ciclo.
'use strict';

const assert = require('node:assert/strict');
const CustodyChainContract = require('../lib/custodyChainContract');
const {
  contexto, gerarIdentidade, iniciarComAdmin, registrarEAtivar, criarVcPermissao, operacaoAssinada,
} = require('./harness');

const ASSET_REF = '3f1c2b7a-8d4e-4a61-9b0c-5e2d7a9f1c44';
const HASH_VESTIGIO = 'a'.repeat(64);

const rejeitaCom = (promessa, codigo) => assert.rejects(promessa, (erro) => {
  assert.match(erro.message, new RegExp(`^${codigo}: `), `esperava ${codigo}, veio: ${erro.message}`);
  return true;
});

/**
 * Pessoas do cenário: DID, perfil da VC e cargo da VC (claim assinada pelo admin). O `coletor` é o Agente coletor (sem cargo) e o
 * `externo` é o Juiz; todo EXTERNO usa o método de DID did:legal:judge (um método por perfil, não por cargo).
 */
const PESSOAS = [
  { nome: 'coletor', metodoDid: 'did:legal:delegate', perfil: 'COLETOR' },
  { nome: 'central', metodoDid: 'did:legal:custodian', perfil: 'CUSTODIA' },
  { nome: 'outraCentral', metodoDid: 'did:legal:custodian', perfil: 'CUSTODIA' },
  { nome: 'perito', metodoDid: 'did:legal:expert', perfil: 'PERITO' },
  { nome: 'externo', metodoDid: 'did:legal:judge', perfil: 'EXTERNO', cargo: 'JUIZ' },
  { nome: 'delegado', metodoDid: 'did:legal:delegate', perfil: 'COLETOR', cargo: 'DELEGADO' },
  { nome: 'outroDelegado', metodoDid: 'did:legal:delegate', perfil: 'COLETOR', cargo: 'DELEGADO' },
  { nome: 'mp', metodoDid: 'did:legal:judge', perfil: 'EXTERNO', cargo: 'MINISTERIO_PUBLICO' },
  { nome: 'defesa', metodoDid: 'did:legal:judge', perfil: 'EXTERNO', cargo: 'ADVOGADO' },
];

async function cenario() {
  const contrato = new CustodyChainContract();
  const ctx = contexto();
  const admin = await iniciarComAdmin(contrato, ctx);
  const pessoas = {};
  for (const [indice, { nome, metodoDid, perfil, cargo }] of PESSOAS.entries()) {
    const metodo = metodoDid.split(':')[2];
    const identidade = gerarIdentidade(`${metodoDid}:${nome.toLowerCase()}-0001`, `${metodoDid}:${nome.toLowerCase()}-0001#key-1`);
    await registrarEAtivar(contrato, ctx, admin, identidade, metodoDid, indice + 1);
    const credencialId = `urn:uuid:aaaaaaaa-0000-4000-8000-${String(indice + 1).padStart(12, '0')}`;
    await contrato.EmitirCredencialPermissaoV2(ctx, JSON.stringify(criarVcPermissao(admin, { subjectDid: identidade.did, perfil, cargo, credentialId: credencialId })));
    pessoas[nome] = { ...identidade, credencialId, perfil, cargo: cargo ?? null, metodo };
  }
  let contador = 0;
  const novoId = () => `urn:uuid:bbbbbbbb-0000-4000-8000-${String(contador += 1).padStart(12, '0')}`;

  const enviar = async (pessoa, operation, campos, extras = {}) => {
    const operacao = operacaoAssinada(pessoa, {
      operationId: novoId(), operation, payload: { assetRef: ASSET_REF, ...campos, credencialId: pessoa.credencialId }, ...extras,
    });
    await contrato.RegistrarOperacaoAssinadaV1(ctx, JSON.stringify(operacao));
    return operacao;
  };
  const ativo = async () => JSON.parse(await contrato.LerAtivo(ctx, ASSET_REF));
  return { contrato, ctx, admin, pessoas, enviar, ativo, novoId };
}

const coletar = (c) => c.enviar(c.pessoas.coletor, 'COLETA_REGISTRAR', { hashVestigio: HASH_VESTIGIO });
const remeter = (c, de, para) => c.enviar(de, 'REMESSA_CRIAR', { destinoDid: para.did, destinoCredencialId: para.credencialId });
const receber = (c, quem, remessa, lacreConfere = true) =>
  c.enviar(quem, 'REMESSA_RECEBER', { remessaOperationId: remessa.operationId, lacreConfere });

/** Coletado -> EmTransporte -> Recebido (na Central). */
async function chegarARecebido(c) {
  await coletar(c);
  const remessa = await remeter(c, c.pessoas.coletor, c.pessoas.central);
  await receber(c, c.pessoas.central, remessa);
}

module.exports = {
  ASSET_REF, HASH_VESTIGIO, rejeitaCom, cenario, coletar, remeter, receber, chegarARecebido,
};
