// Autoria: Lucas Barros Mota (2026)
// Portado do projeto anterior do autor (2026): armazenamento SQLite (node:sqlite) das chaves cifradas
// e do signing_log. wallet.db fica fora do git, o arquivo é 0600 e o diretório 0700.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { conflitoOperacao } = require('./erros');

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

  inserirChaveAtiva({ did, keyId, publicKeyMultibase, cifrada, criadaEm }) {
    this.banco.prepare(`
      INSERT INTO identity_keys (did, key_id, public_key_multibase, encrypted_private_key, salt, iv, auth_tag,
        scrypt_n, scrypt_r, scrypt_p, key_sequence, status, created_at, retired_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'ACTIVE', ?, NULL)
    `).run(did, keyId, publicKeyMultibase, cifrada.cifrada, cifrada.salt, cifrada.iv, cifrada.authTag,
      cifrada.n, cifrada.r, cifrada.p, criadaEm);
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
