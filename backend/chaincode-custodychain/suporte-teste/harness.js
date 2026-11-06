// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): stub mínimo do ChaincodeStub e fábricas de identidade,
// comando e VC. O `seconds` do timestamp imita o Long do protobuf (toNumber), como no Fabric real.
'use strict';

const crypto = require('node:crypto');
const { multikeyDeChavePublica, assinarCanonico } = require('../lib/compartilhado/ed25519.cjs');

const HORARIO_INICIAL = '2027-01-15T08:00:00.000Z';
const DID_ADMIN = 'did:legal:admin:teste-001';
const KEY_ID_ADMIN = `${DID_ADMIN}#auth-1`;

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
      getTxID: () => `tx${String(transacoes += 1).padStart(62, '0')}`,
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

/** Registra (prova de posse) e ativa (assinatura do admin) um titular. */
async function registrarEAtivar(contrato, ctx, admin, titular, metodoDid) {
  const registro = comandoRegistro(titular, metodoDid);
  await contrato.RegistrarDidV2Pendente(ctx, JSON.stringify(registro), assinar(titular.privateKey, registro));
  const ativacao = comandoAtivacao(admin, titular.did);
  await contrato.AtivarDidV2(ctx, JSON.stringify(ativacao), admin.keyId, assinar(admin.privateKey, ativacao));
}

function criarVcPermissao(admin, { subjectDid, perfil, authorization, credentialId } = {}) {
  const id = credentialId || 'urn:uuid:55555555-5555-5555-5555-555555555555';
  const credencial = {
    '@context': ['https://www.w3.org/2018/credentials/v1'],
    id,
    type: ['VerifiableCredential', 'CustodyChainPermissionCredential'],
    issuer: admin.did,
    issuanceDate: '2027-01-15T08:00:00.000Z',
    expirationDate: '2027-01-16T08:00:00.000Z',
    credentialSubject: { id: subjectDid, perfil, ...(authorization ? { authorization } : {}) },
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
    operation: 'LAUDO_EMITIR',
    payload: { assetId: '42', processoId: '10' },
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
  registrarEAtivar, criarVcPermissao, operacaoBase, operacaoAssinada, DID_ADMIN, KEY_ID_ADMIN,
};
