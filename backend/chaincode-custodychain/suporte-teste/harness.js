// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): stub mínimo do ChaincodeStub e fábricas de identidade,
// comando e VC. O `seconds` do timestamp imita o Long do protobuf (toNumber), como no Fabric real.
'use strict';

const crypto = require('node:crypto');
const { multikeyDeChavePublica, assinarCanonico } = require('../lib/compartilhado/ed25519.cjs');

const HORARIO_INICIAL = '2027-01-15T08:00:00.000Z';
const DID_ADMIN = 'did:legal:admin:teste-001';
const KEY_ID_ADMIN = `${DID_ADMIN}#auth-1`;
const ASSET_REF_PADRAO = '3f1c2b7a-8d4e-4a61-9b0c-5e2d7a9f1c44';
// Mesmo id que criarVcPermissao usa por padrão: a operação padrão referencia a VC padrão do titular.
const CREDENCIAL_PADRAO = 'urn:uuid:55555555-5555-5555-5555-555555555555';

function longDoProtobuf(segundos) {
  // Long armazena 64 bits em low/high (32 cada); `.low` sozinho perde tudo acima de 2^32.
  const low = Number(BigInt.asIntN(32, BigInt(segundos)));
  const high = Number(BigInt.asIntN(32, BigInt(segundos) >> 32n));
  return { low, high, unsigned: false, toNumber: () => segundos };
}

function contexto(mspId = 'Org1MSP', horarioInicial = HORARIO_INICIAL) {
  const estado = new Map();
  let mspAtual = mspId;
  let horario = new Date(horarioInicial);
  let transacoes = 0;
  const novoTxId = () => `tx${String(transacoes += 1).padStart(62, '0')}`;
  let ultimoTxId = null;
  return {
    estado,
    clientIdentity: { getMSPID: () => mspAtual },
    definirMsp: (novoMsp) => { mspAtual = novoMsp; },
    definirHorario: (iso) => { horario = new Date(iso); },
    stub: {
      createCompositeKey: (prefixo, valores) => `${prefixo}:${valores.join(':')}`,
      getState: async (chave) => estado.get(chave) || Buffer.alloc(0),
      putState: async (chave, valor) => { estado.set(chave, valor); },
      getStateByPartialCompositeKey: async (prefixo, valores) => {
        const inicio = `${prefixo}:${valores.join(':')}`;
        const entradas = [...estado.entries()]
          .filter(([chave]) => chave.startsWith(inicio))
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([key, value]) => ({ key, value }));
        let indice = 0;
        return {
          next: async () => (indice < entradas.length
            ? { value: entradas[indice++], done: false }
            : { value: undefined, done: true }),
          close: async () => undefined,
        };
      },
      // Cada chamada do contrato num teste é uma "transação" nova, como no peer (id opaco de 64 hex).
      getTxID: () => { ultimoTxId = novoTxId(); return ultimoTxId; },
      // Só para os falsos de teste (o recibo do gateway): o id gerado pela última chamada de getTxID.
      ultimoTxID: () => ultimoTxId,
      getTxTimestamp: () => ({
        seconds: longDoProtobuf(Math.floor(horario.getTime() / 1000)),
        nanos: (horario.getTime() % 1000) * 1_000_000,
      }),
    },
  };
}

function gerarIdentidade(did, keyId) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { did, keyId, privateKey, publicKeyMultibase: multikeyDeChavePublica(publicKey) };
}

const assinar = (privateKey, valor) => assinarCanonico(valor, privateKey);

async function lerDocumento(ctx, did) {
  return JSON.parse((await ctx.stub.getState(ctx.stub.createCompositeKey('DID', [did]))).toString());
}

/** Bootstrap do admin padrão do teste; devolve a identidade gerada. */
async function iniciarComAdmin(contrato, ctx) {
  const admin = gerarIdentidade(DID_ADMIN, KEY_ID_ADMIN);
  await contrato.BootstrapAdminDid(ctx, admin.did, admin.keyId, admin.publicKeyMultibase);
  return admin;
}

function comandoRegistro(titular, metodoDid, extras = {}) {
  return {
    type: 'CustodyChainDidRegistration', version: 1,
    commandId: 'urn:uuid:11111111-1111-1111-1111-111111111111',
    enrollmentId: 'urn:uuid:22222222-2222-2222-2222-222222222222',
    did: titular.did, metodoDid,
    verificationMethodId: titular.keyId, publicKeyMultibase: titular.publicKeyMultibase,
    audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    ...extras,
  };
}

function comandoAtivacao(admin, subjectDid, extras = {}) {
  return {
    type: 'CustodyChainDidActivation', version: 1,
    commandId: 'urn:uuid:33333333-3333-3333-3333-333333333333',
    actorDid: admin.did, subjectDid, expectedDocumentVersion: 1,
    audience: 'custodychain-ledger',
    issuedAt: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    ...extras,
  };
}

/**
 * Registra (prova de posse) e ativa (assinatura do admin) um titular. `numero` (2 dígitos hex, a partir de 1)
 * diferencia os commandId quando o mesmo cenário registra vários titulares.
 */
async function registrarEAtivar(contrato, ctx, admin, titular, metodoDid, numero = null) {
  const comParaNumero = (id) => (numero === null ? id : `${id.slice(0, -2)}${String(numero).padStart(2, '0')}`);
  const registro = comandoRegistro(titular, metodoDid, numero === null ? {} : { commandId: comParaNumero('urn:uuid:11111111-1111-1111-1111-111111111111') });
  await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(titular.privateKey, registro));
  const ativacao = comandoAtivacao(admin, titular.did, numero === null ? {} : { commandId: comParaNumero('urn:uuid:33333333-3333-3333-3333-333333333333') });
  await contrato.AtivarDidV2(ctx, JSON.stringify(ativacao), admin.keyId, assinar(admin.privateKey, ativacao));
}

function criarVcPermissao(admin, { subjectDid, perfil, cargo, authorization, credentialId } = {}) {
  const id = credentialId || CREDENCIAL_PADRAO;
  const credencial = {
    '@context': ['https://www.w3.org/2018/credentials/v1'],
    id,
    type: ['VerifiableCredential', 'CustodyChainPermissionCredential'],
    issuer: admin.did,
    issuanceDate: '2027-01-15T08:00:00.000Z',
    expirationDate: '2027-01-16T08:00:00.000Z',
    credentialSubject: { id: subjectDid, perfil, ...(cargo ? { cargo } : {}), ...(authorization ? { authorization } : {}) },
    credentialStatus: { id: `${id}#status`, type: 'CustodyChainLedgerStatusV1' },
  };
  return {
    ...credencial,
    proof: {
      type: 'CustodyChainEd25519Signature2026',
      created: credencial.issuanceDate,
      proofPurpose: 'assertionMethod',
      verificationMethod: admin.keyId,
      canonicalization: 'custodychain-json-c14n-v1',
      proofValue: assinar(admin.privateKey, credencial),
    },
  };
}

function operacaoBase(signatario, extras = {}) {
  return {
    type: 'CustodyChainSignedOperation', version: 1,
    operationId: 'urn:uuid:77777777-7777-7777-7777-777777777777',
    operation: 'COLETA_REGISTRAR',
    payload: { assetRef: ASSET_REF_PADRAO, hashVestigio: 'a'.repeat(64), credencialId: CREDENCIAL_PADRAO },
    signerDid: signatario.did, keyId: signatario.keyId, algorithm: 'Ed25519',
    canonicalization: 'custodychain-json-c14n-v1', audience: 'custodychain-ledger',
    timestamp: '2027-01-15T08:00:00.000Z', expiresAt: '2027-01-15T08:05:00.000Z',
    nonce: '0123456789abcdefghijkl',
    ...extras,
  };
}

const operacaoAssinada = (signatario, extras) => {
  const operacao = operacaoBase(signatario, extras);
  return { ...operacao, signature: assinar(signatario.privateKey, operacao) };
};

module.exports = {
  contexto, gerarIdentidade, assinar, lerDocumento, iniciarComAdmin, comandoRegistro, comandoAtivacao,
  registrarEAtivar, criarVcPermissao, operacaoBase, operacaoAssinada, DID_ADMIN, KEY_ID_ADMIN, ASSET_REF_PADRAO, CREDENCIAL_PADRAO,
};
