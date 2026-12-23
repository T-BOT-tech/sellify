import { chmodSync, closeSync, mkdirSync, openSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createWebAuthnStore(databasePath) {
  if (typeof databasePath !== 'string' || databasePath.trim() === '') throw new TypeError('A non-empty SQLite database path is required');
  if (databasePath !== ':memory:') {
    const directory = dirname(databasePath);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const directoryMode = statSync(directory).mode & 0o777;
    if ((directoryMode & 0o077) !== 0) {
      throw new Error('WebAuthn database directory must be private (owner-only permissions)');
    }
  }
  if (databasePath !== ':memory:') {
    const fd = openSync(databasePath, 'a', 0o600);
    closeSync(fd);
    chmodSync(databasePath, 0o600);
  }

  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  if (databasePath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');

  let version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > 3) {
    db.close();
    throw new Error('Unsupported WebAuthn lab database schema version: ' + version);
  }
  if (version === 0) {
    db.exec("CREATE TABLE webauthn_challenges (kind TEXT NOT NULL, challenge TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (kind, challenge)); CREATE TABLE webauthn_credentials (credential_id TEXT PRIMARY KEY, public_key BLOB NOT NULL, counter INTEGER NOT NULL CHECK (counter >= 0), transports_json TEXT NOT NULL, user_id TEXT NOT NULL, device_type TEXT, backed_up INTEGER NOT NULL DEFAULT 0 CHECK (backed_up IN (0, 1))); CREATE INDEX webauthn_credentials_user_id ON webauthn_credentials(user_id); PRAGMA user_version = 2;");
    version = 2;
  } else if (version === 1) {
    db.exec("BEGIN IMMEDIATE; CREATE TABLE webauthn_challenges_v2 (kind TEXT NOT NULL, challenge TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (kind, challenge)); INSERT INTO webauthn_challenges_v2 (kind, challenge, expires_at) SELECT kind, challenge, expires_at FROM webauthn_challenges; DROP TABLE webauthn_challenges; ALTER TABLE webauthn_challenges_v2 RENAME TO webauthn_challenges; PRAGMA user_version = 2; COMMIT;");
    version = 2;
  }
  if (version === 2) {
    db.exec("BEGIN IMMEDIATE; ALTER TABLE webauthn_credentials ADD COLUMN revoked_at INTEGER; PRAGMA user_version = 3; COMMIT;");
  }

  const pruneExpired = db.prepare('DELETE FROM webauthn_challenges WHERE expires_at <= ?');
  const save = db.prepare('INSERT INTO webauthn_challenges (kind, challenge, expires_at) VALUES (?, ?, ?)');
  const find = db.prepare('SELECT challenge FROM webauthn_challenges WHERE kind = ? AND challenge = ? AND expires_at > ?');
  const consume = db.prepare('DELETE FROM webauthn_challenges WHERE kind = ? AND challenge = ? AND expires_at > ?');
  const findCredential = db.prepare('SELECT credential_id, public_key, counter, transports_json, user_id, device_type, backed_up FROM webauthn_credentials WHERE credential_id = ? AND revoked_at IS NULL');
  const listCredentials = db.prepare('SELECT credential_id, public_key, counter, transports_json, user_id, device_type, backed_up FROM webauthn_credentials WHERE user_id = ? AND revoked_at IS NULL');
  const revoke = db.prepare('UPDATE webauthn_credentials SET revoked_at = ? WHERE credential_id = ? AND user_id = ? AND revoked_at IS NULL');

  function mapCredential(row) {
    if (!row) return null;
    return {
      id: row.credential_id, publicKey: Buffer.from(row.public_key), counter: row.counter,
      transports: JSON.parse(row.transports_json), userId: row.user_id,
      deviceType: row.device_type, backedUp: Boolean(row.backed_up),
    };
  }
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      if (result === false) { db.exec('ROLLBACK'); return false; }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return Object.freeze({
    saveChallenge(kind, challenge, expiresAt) {
      pruneExpired.run(Date.now());
      save.run(kind, challenge, expiresAt);
    },
    findChallenge(kind, challenge, now = Date.now()) { return find.get(kind, challenge, now)?.challenge ?? null; },
    listCredentials(userId) { return listCredentials.all(userId).map(mapCredential); },
    findCredential(credentialId) { return mapCredential(findCredential.get(credentialId)); },
    completeRegistration(kind, expectedChallenge, credential, now = Date.now()) {
      return transaction(() => {
        if (consume.run(kind, expectedChallenge, now).changes !== 1) return false;
        db.prepare('INSERT INTO webauthn_credentials (credential_id, public_key, counter, transports_json, user_id, device_type, backed_up) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(credential.id, Buffer.from(credential.publicKey), credential.counter,
            JSON.stringify(credential.transports ?? []), credential.userId,
            credential.deviceType ?? null, credential.backedUp ? 1 : 0);
        return true;
      });
    },
    completeAuthentication(kind, expectedChallenge, credentialId, userId, previousCounter, nextCounter, now = Date.now()) {
      return transaction(() => {
        if (consume.run(kind, expectedChallenge, now).changes !== 1) return false;
        const updated = db.prepare('UPDATE webauthn_credentials SET counter = ? WHERE credential_id = ? AND user_id = ? AND counter = ? AND revoked_at IS NULL')
          .run(nextCounter, credentialId, userId, previousCounter);
        return updated.changes === 1;
      });
    },
    revokeCredential(credentialId, userId, revokedAt = Date.now()) {
      return revoke.run(revokedAt, credentialId, userId).changes === 1;
    },
    close() { db.close(); },
  });
}
