// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): armazenamento SQLite (node:sqlite) das chaves cifradas
// e do signing_log. wallet.db fica fora do git, o arquivo é 0600 e o diretório 0700.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { ErroWallet, conflitoOperacao } = require('./erros');

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS identity_keys (
    did TEXT NOT NULL,
    key_id TEXT NOT NULL,
    public_key_multibase TEXT NOT NULL,
    encrypted_private_key BLOB NOT NULL,
    salt BLOB NOT NULL,
    iv BLOB NOT NULL,
    auth_tag BLOB NOT NULL,
    scrypt_n INTEGER NOT NULL,
    scrypt_r INTEGER NOT NULL,
    scrypt_p INTEGER NOT NULL,
    key_sequence INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'RETIRED', 'COMPROMISED')),
    created_at TEXT NOT NULL,
    retired_at TEXT,
    PRIMARY KEY (did, key_id)
  ) STRICT;

  CREATE UNIQUE INDEX IF NOT EXISTS ux_identity_keys_active_did
    ON identity_keys (did) WHERE status = 'ACTIVE';

  -- Chave candidata de uma rotação em curso (no máximo uma por DID), já cifrada pela NOVA senha. Só vira
  -- ativa em promoverCandidata, depois que o ledger confirmou a rotação; até lá a chave antiga segue valendo.
  CREATE TABLE IF NOT EXISTS pending_key_rotations (
    did TEXT PRIMARY KEY,
    key_id TEXT NOT NULL,
    public_key_multibase TEXT NOT NULL,
    encrypted_private_key BLOB NOT NULL,
    salt BLOB NOT NULL,
    iv BLOB NOT NULL,
    auth_tag BLOB NOT NULL,
    scrypt_n INTEGER NOT NULL,
    scrypt_r INTEGER NOT NULL,
    scrypt_p INTEGER NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  -- Uma linha por operationId assinado: o mesmo id com outro conteúdo nunca é assinado de novo.
  CREATE TABLE IF NOT EXISTS signing_log (
    operation_id TEXT PRIMARY KEY,
    operation_hash TEXT NOT NULL,
    did TEXT NOT NULL,
    key_id TEXT NOT NULL,
    signed_at TEXT NOT NULL
  ) STRICT;
`;

const paraBuffer = (valor) => Buffer.from(valor);

const ehViolacaoDeUnicidade = (erro) => /UNIQUE constraint failed/.test(erro?.message ?? '');

class Armazenamento {
  constructor(caminhoBanco) {
    if (caminhoBanco !== ':memory:') {
      fs.mkdirSync(path.dirname(caminhoBanco), { recursive: true, mode: 0o700 });
    }
    this.banco = new DatabaseSync(caminhoBanco);
    if (caminhoBanco !== ':memory:') fs.chmodSync(caminhoBanco, 0o600);
    this.banco.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.banco.exec(ESQUEMA);
  }

  existeIdentidade(did) {
    return this.banco.prepare('SELECT 1 FROM identity_keys WHERE did = ?').get(did) !== undefined;
  }

  /** Dados públicos da chave ativa (sem material secreto), ou null. */
  buscarChaveAtivaPublica(did) {
    const linha = this.banco.prepare(
      "SELECT did, key_id, public_key_multibase, created_at FROM identity_keys WHERE did = ? AND status = 'ACTIVE'",
    ).get(did);
    return linha ? { did: linha.did, keyId: linha.key_id, publicKeyMultibase: linha.public_key_multibase, criadaEm: linha.created_at } : null;
  }

  /** Registro completo (inclui a chave cifrada) para decifrar; uso interno da wallet. */
  buscarChaveAtivaCifrada(did) {
    const linha = this.banco.prepare("SELECT * FROM identity_keys WHERE did = ? AND status = 'ACTIVE'").get(did);
    if (!linha) return null;
    return {
      did: linha.did, keyId: linha.key_id, publicKeyMultibase: linha.public_key_multibase,
      cifrada: paraBuffer(linha.encrypted_private_key), salt: paraBuffer(linha.salt), iv: paraBuffer(linha.iv),
      authTag: paraBuffer(linha.auth_tag), n: linha.scrypt_n, r: linha.scrypt_r, p: linha.scrypt_p,
    };
  }

  /** A checagem prévia de existência não basta: o scrypt entre ela e este INSERT dá tempo a uma criação concorrente. */
  inserirChaveAtiva({ did, keyId, publicKeyMultibase, cifrada, criadaEm }) {
    try {
      this.banco.prepare(`
        INSERT INTO identity_keys (did, key_id, public_key_multibase, encrypted_private_key, salt, iv, auth_tag,
          scrypt_n, scrypt_r, scrypt_p, key_sequence, status, created_at, retired_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'ACTIVE', ?, NULL)
      `).run(did, keyId, publicKeyMultibase, cifrada.cifrada, cifrada.salt, cifrada.iv, cifrada.authTag,
        cifrada.n, cifrada.r, cifrada.p, criadaEm);
    } catch (erro) {
      if (ehViolacaoDeUnicidade(erro)) {
        throw new ErroWallet(409, 'WALLET_IDENTIDADE_JA_EXISTE', 'A identidade já existe nesta wallet.');
      }
      throw erro;
    }
  }

  /** Guarda (substituindo qualquer candidata anterior do mesmo DID) a chave candidata da rotação. */
  guardarCandidata({ did, keyId, publicKeyMultibase, cifrada, criadaEm }) {
    this.banco.prepare(`
      INSERT OR REPLACE INTO pending_key_rotations (did, key_id, public_key_multibase, encrypted_private_key, salt, iv,
        auth_tag, scrypt_n, scrypt_r, scrypt_p, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(did, keyId, publicKeyMultibase, cifrada.cifrada, cifrada.salt, cifrada.iv, cifrada.authTag,
      cifrada.n, cifrada.r, cifrada.p, criadaEm);
  }

  /**
   * Troca a chave ativa pela candidata de forma atômica (a antiga vira RETIRED). Idempotente: devolve
   * 'JA_ATIVA' se a chave já foi promovida, 'PROMOVIDA' se promoveu agora e null se não há candidata com esse keyId.
   */
  promoverCandidata({ did, keyId, publicKeyMultibase, promovidaEm }) {
    const divergente = () => new ErroWallet(409, 'WALLET_ROTACAO_DIVERGENTE',
      'A chave candidata da wallet não é a que o ledger confirmou. Procure o administrador.');
    const ativa = this.banco.prepare(
      "SELECT key_id, public_key_multibase, key_sequence FROM identity_keys WHERE did = ? AND status = 'ACTIVE'",
    ).get(did);
    if (ativa?.key_id === keyId) {
      if (ativa.public_key_multibase !== publicKeyMultibase) throw divergente();
      return 'JA_ATIVA';
    }
    const candidata = this.banco.prepare('SELECT * FROM pending_key_rotations WHERE did = ? AND key_id = ?').get(did, keyId);
    if (!candidata || !ativa) return null;
    // Uma preparação concorrente pode ter substituído a candidata (mesmo keyId, outra chave) depois de o comando
    // ser assinado: promover essa chave deixaria a wallet com uma chave que o ledger não conhece.
    if (candidata.public_key_multibase !== publicKeyMultibase) throw divergente();
    this.#emTransacao(() => {
      this.banco.prepare("UPDATE identity_keys SET status = 'RETIRED', retired_at = ? WHERE did = ? AND status = 'ACTIVE'")
        .run(promovidaEm, did);
      this.banco.prepare(`
        INSERT INTO identity_keys (did, key_id, public_key_multibase, encrypted_private_key, salt, iv, auth_tag,
          scrypt_n, scrypt_r, scrypt_p, key_sequence, status, created_at, retired_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, NULL)
      `).run(did, keyId, candidata.public_key_multibase, candidata.encrypted_private_key, candidata.salt, candidata.iv,
        candidata.auth_tag, candidata.scrypt_n, candidata.scrypt_r, candidata.scrypt_p, ativa.key_sequence + 1, promovidaEm);
      this.banco.prepare('DELETE FROM pending_key_rotations WHERE did = ?').run(did);
    });
    return 'PROMOVIDA';
  }

  #emTransacao(operacao) {
    this.banco.exec('BEGIN IMMEDIATE');
    try {
      operacao();
      this.banco.exec('COMMIT');
    } catch (erro) {
      this.banco.exec('ROLLBACK');
      throw erro;
    }
  }

  /**
   * Reserva o operationId. Devolve 'NOVA' ou 'REPETIDA' (mesmo hash: assinar de novo é inofensivo,
   * Ed25519 é determinístico) e lança 409 se o id já existe com hash diferente.
   */
  registrarAssinaturaDeOperacao({ operationId, hash, did, keyId, assinadaEm }) {
    const existente = this.banco.prepare('SELECT operation_hash FROM signing_log WHERE operation_id = ?').get(operationId);
    if (existente) {
      if (existente.operation_hash !== hash) throw conflitoOperacao(operationId);
      return 'REPETIDA';
    }
    this.banco.prepare(
      'INSERT INTO signing_log (operation_id, operation_hash, did, key_id, signed_at) VALUES (?, ?, ?, ?, ?)',
    ).run(operationId, hash, did, keyId, assinadaEm);
    return 'NOVA';
  }

  fechar() {
    this.banco.close();
  }
}

module.exports = { Armazenamento };
