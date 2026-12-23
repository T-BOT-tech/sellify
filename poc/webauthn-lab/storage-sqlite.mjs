import { chmodSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Track A storage contract for the isolated WebAuthn lab.
 *
 * The caller supplies a durable SQLite file path. There is deliberately no
 * implicit in-memory or repository-relative fallback: deployment must make
 * its persistence choice explicit through WEBAUTHN_DB_PATH.
 */
export function createWebAuthnStore(databasePath) {
  if (typeof databasePath !== 'string' || databasePath.trim() === '') {
    throw new TypeError('A non-empty SQLite database path is required');
  }

  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });

  if (databasePath !== ':memory:') {
    // Create the file with restrictive mode before SQLite opens it, avoiding a
    // brief world-readable window on first creation. Also tighten existing files.
    const fileDescriptor = openSync(databasePath, 'a', 0o600);
    closeSync(fileDescriptor);
    chmodSync(databasePath, 0o600);
  }

  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  if (databasePath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');

  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > 1) {
    db.close();
    throw new Error(`Unsupported WebAuthn lab database schema version: ${version}`);
  }

  if (version === 0) {
    db.exec(`
      CREATE TABLE webauthn_challenges (
        kind TEXT PRIMARY KEY,
        challenge TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE webauthn_credentials (
        credential_id TEXT PRIMARY KEY,
        public_key BLOB NOT NULL,
        counter INTEGER NOT NULL CHECK (counter >= 0),
        transports_json TEXT NOT NULL,
        user_id TEXT NOT NULL,
        device_type TEXT,
        backed_up INTEGER NOT NULL DEFAULT 0 CHECK (backed_up IN (0, 1))
      );

      CREATE INDEX webauthn_credentials_user_id
        ON webauthn_credentials(user_id);

      PRAGMA user_version = 1;
    `);
  }

  const saveChallengeStatement = db.prepare(`
    INSERT INTO webauthn_challenges (kind, challenge, expires_at)
    VALUES (?, ?, ?)
    ON CONFLICT(kind) DO UPDATE SET
      challenge = excluded.challenge,
      expires_at = excluded.expires_at
  `);

  const findChallengeStatement = db.prepare(`
    SELECT challenge FROM webauthn_challenges
    WHERE kind = ? AND expires_at > ?
  `);

  const consumeChallengeStatement = db.prepare(`
    DELETE FROM webauthn_challenges
    WHERE kind = ? AND challenge = ? AND expires_at > ?
  `);

  const findCredentialStatement = db.prepare(`
    SELECT credential_id, public_key, counter, transports_json, user_id,
           device_type, backed_up
    FROM webauthn_credentials WHERE credential_id = ?
  `);

  const listCredentialsStatement = db.prepare(`
    SELECT credential_id, public_key, counter, transports_json, user_id,
           device_type, backed_up
    FROM webauthn_credentials WHERE user_id = ?
  `);

  function mapCredential(row) {
    if (!row) return null;
    return {
      id: row.credential_id,
      publicKey: Buffer.from(row.public_key),
      counter: row.counter,
      transports: JSON.parse(row.transports_json),
      userId: row.user_id,
      deviceType: row.device_type,
      backedUp: Boolean(row.backed_up),
    };
  }

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      if (result === false) {
        db.exec('ROLLBACK');
        return false;
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return Object.freeze({
    saveChallenge(kind, challenge, expiresAt) {
      saveChallengeStatement.run(kind, challenge, expiresAt);
    },

    findChallenge(kind, now = Date.now()) {
      return findChallengeStatement.get(kind, now)?.challenge ?? null;
    },

    listCredentials(userId) {
      return listCredentialsStatement.all(userId).map(mapCredential);
    },

    findCredential(credentialId) {
      return mapCredential(findCredentialStatement.get(credentialId));
    },

    /**
     * Atomically consumes the exact unexpired challenge and stores its
     * verified credential. A failed insert rolls the challenge deletion back.
     */
    completeRegistration(kind, expectedChallenge, credential, now = Date.now()) {
      return transaction(() => {
        const consumed = consumeChallengeStatement.run(kind, expectedChallenge, now);
        if (consumed.changes !== 1) return false;

        db.prepare(`
          INSERT INTO webauthn_credentials
            (credential_id, public_key, counter, transports_json, user_id, device_type, backed_up)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          credential.id,
          Buffer.from(credential.publicKey),
          credential.counter,
          JSON.stringify(credential.transports ?? []),
          credential.userId,
          credential.deviceType ?? null,
          credential.backedUp ? 1 : 0,
        );
        return true;
      });
    },

    /**
     * Atomically consumes the challenge and advances the known credential's
     * counter only if its previously read counter still matches.
     */
    completeAuthentication(kind, expectedChallenge, credentialId, userId, previousCounter, nextCounter, now = Date.now()) {
      return transaction(() => {
        const consumed = consumeChallengeStatement.run(kind, expectedChallenge, now);
        if (consumed.changes !== 1) return false;

        const updated = db.prepare(`
          UPDATE webauthn_credentials
          SET counter = ?
          WHERE credential_id = ? AND user_id = ? AND counter = ?
        `).run(nextCounter, credentialId, userId, previousCounter);
        if (updated.changes !== 1) return false;
        return true;
      });
    },

    close() {
      db.close();
    },
  });
}
