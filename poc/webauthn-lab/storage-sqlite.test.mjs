import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createWebAuthnStore } from './storage-sqlite.mjs';
import { assertWebAuthnStore, WEBAUTHN_STORAGE_METHODS } from './storage-contract.mjs';

const directory = await mkdtemp(path.join(tmpdir(), 'sellify-webauthn-sqlite-'));
const databasePath = path.join(directory, 'lab.sqlite');
const credential = {
  id: 'synthetic-credential-001',
  publicKey: Buffer.from('synthetic-public-key'),
  counter: 4,
  transports: ['internal'],
  userId: 'synthetic-user-001',
  deviceType: 'multiDevice',
  backedUp: true,
};

let first;
let second;
try {
  first = assertWebAuthnStore(createWebAuthnStore(databasePath));
  assert.equal(WEBAUTHN_STORAGE_METHODS.length, 8);
  assert.throws(
    () => assertWebAuthnStore({ saveChallenge() {} }),
    /missing methods/,
    'incomplete adapters must fail at the composition boundary',
  );
  first.saveChallenge('registration', 'registration-challenge-A', Date.now() + 60_000);
  first.saveChallenge('registration', 'registration-challenge-B', Date.now() + 60_000);
  first.close();
  first = null;

  // Reopening proves challenge state is persisted rather than process memory.
  first = createWebAuthnStore(databasePath);
  second = createWebAuthnStore(databasePath);
  const databaseMode = (await stat(databasePath)).mode & 0o777;
  assert.equal(databaseMode, 0o600, 'the SQLite file must not be readable by group or other users');
  assert.equal((await stat(directory)).mode & 0o077, 0, 'the database directory must be private');
  for (const suffix of ['-wal', '-shm']) {
    const sidecarPath = databasePath + suffix;
    const sidecarMode = (await stat(sidecarPath)).mode & 0o777;
    assert.equal(sidecarMode, 0o600, 'SQLite ' + suffix + ' sidecar must be owner-only');
  }
  const unsafeDirectory = path.join(directory, 'unsafe');
  await import('node:fs/promises').then(({ mkdir, chmod }) => mkdir(unsafeDirectory).then(() => chmod(unsafeDirectory, 0o755)));
  assert.throws(() => createWebAuthnStore(path.join(unsafeDirectory, 'unsafe.sqlite')), /directory must be private/);
  assert.equal(first.findChallenge('registration', 'registration-challenge-A'), 'registration-challenge-A');
  assert.equal(first.findChallenge('registration', 'registration-challenge-B'), 'registration-challenge-B');

  assert.equal(
    first.completeRegistration('registration', 'wrong-challenge', credential),
    false,
    'a mismatched challenge must not be consumed',
  );
  assert.equal(first.findChallenge('registration', 'registration-challenge-A'), 'registration-challenge-A');

  assert.equal(
    first.completeRegistration('registration', 'registration-challenge-A', credential),
    true,
    'the verified registration must atomically consume and persist',
  );
  assert.equal(
    second.completeRegistration('registration', 'registration-challenge-A', credential),
    false,
    'a second connection must not consume the same challenge twice',
  );

  assert.equal(second.findChallenge('registration', 'registration-challenge-B'), 'registration-challenge-B');
  assert.equal(first.completeRegistration('registration', 'registration-challenge-B', { ...credential, id: 'synthetic-credential-002' }), true);

  const stored = second.findCredential(credential.id);
  assert.equal(stored.userId, credential.userId);
  assert.equal(stored.counter, 4);
  assert.deepEqual(stored.transports, ['internal']);
  assert.deepEqual(stored.publicKey, credential.publicKey);

  // A credential uniqueness failure must roll back the preceding challenge deletion.
  first.saveChallenge('registration', 'duplicate-registration-challenge', Date.now() + 60_000);
  assert.throws(
    () => first.completeRegistration('registration', 'duplicate-registration-challenge', credential),
    /UNIQUE constraint failed/,
    'a duplicate credential must be rejected by the database',
  );
  assert.equal(
    first.findChallenge('registration', 'duplicate-registration-challenge'),
    'duplicate-registration-challenge',
    'a failed credential insert must leave its challenge usable',
  );

  first.saveChallenge('authentication', 'authentication-challenge', Date.now() + 60_000);
  assert.equal(
    second.completeAuthentication(
      'authentication',
      'authentication-challenge',
      credential.id,
      credential.userId,
      999,
      5,
    ),
    false,
    'a stale credential counter must not consume the challenge',
  );
  assert.equal(second.findChallenge('authentication', 'authentication-challenge'), 'authentication-challenge');

  assert.equal(
    first.completeAuthentication(
      'authentication',
      'authentication-challenge',
      credential.id,
      credential.userId,
      4,
      5,
    ),
    true,
    'the valid challenge and credential counter must commit together',
  );
  assert.equal(second.findChallenge('authentication', 'authentication-challenge'), null);
  assert.equal(second.findCredential(credential.id).counter, 5);

  first.saveChallenge('expired', 'expired-challenge', Date.now() - 1);
  assert.equal(first.findChallenge('expired', 'expired-challenge'), null);
  first.saveChallenge('expired', 'fresh-challenge', Date.now() + 60_000);
  assert.equal(first.findChallenge('expired', 'expired-challenge'), null, 'expired rows must be pruned during challenge issuance');
  assert.equal(first.findChallenge('expired', 'fresh-challenge'), 'fresh-challenge');
  assert.equal(
    first.completeRegistration('expired', 'expired-challenge', {
      ...credential,
      id: 'expired-credential',
    }),
    false,
    'expired challenges must not be accepted',
  );

  // Synced authenticators may legitimately report a zero signature counter.
  const zeroCounterCredential = { ...credential, id: 'syncable-credential-zero', counter: 0 };
  first.saveChallenge('registration', 'zero-counter-registration', Date.now() + 60_000);
  assert.equal(first.completeRegistration('registration', 'zero-counter-registration', zeroCounterCredential), true);
  first.saveChallenge('authentication', 'zero-counter-authentication', Date.now() + 60_000);
  assert.equal(
    first.completeAuthentication('authentication', 'zero-counter-authentication', zeroCounterCredential.id, credential.userId, 0, 0),
    true,
    'a legitimate zero-to-zero authenticator counter must remain valid',
  );
  assert.equal(second.findCredential(zeroCounterCredential.id).counter, 0);

  // Revocation is owner-scoped, idempotent, and leaves other credentials intact.
  assert.equal(first.revokeCredential(credential.id, 'another-user'), false, 'a different user must not revoke the credential');
  assert.equal(first.revokeCredential(credential.id, credential.userId, 123456789), true, 'the owning user scope can revoke a credential');
  assert.equal(first.findCredential(credential.id), null, 'revoked credentials must no longer be returned for authentication');
  assert.equal(first.revokeCredential(credential.id, credential.userId), false, 'revocation is one-way and idempotent');
  assert.equal(first.listCredentials(credential.userId).some(item => item.id === credential.id), false, 'revoked credentials must be excluded from active credential lists');
  assert.equal(first.findCredential('synthetic-credential-002')?.id, 'synthetic-credential-002', 'revoking one credential must not affect another device');

  // A credential read before revocation must not complete authentication afterwards.
  const staleCredentialRead = first.findCredential('synthetic-credential-002');
  first.saveChallenge('authentication', 'revoked-during-authentication', Date.now() + 60_000);
  assert.equal(first.revokeCredential('synthetic-credential-002', credential.userId), true);
  assert.equal(first.completeAuthentication('authentication', 'revoked-during-authentication', staleCredentialRead.id, credential.userId, staleCredentialRead.counter, staleCredentialRead.counter + 1), false, 'a concurrent revocation must win over a stale authentication read');
  assert.equal(first.findChallenge('authentication', 'revoked-during-authentication'), 'revoked-during-authentication', 'failed authentication must roll back challenge consumption');
  assert.equal(first.findCredential('synthetic-credential-002'), null);

  const legacyPath = path.join(directory, 'legacy.sqlite');
  const legacy = new DatabaseSync(legacyPath);
  legacy.exec(`CREATE TABLE webauthn_challenges (kind TEXT PRIMARY KEY, challenge TEXT NOT NULL, expires_at INTEGER NOT NULL); CREATE TABLE webauthn_credentials (credential_id TEXT PRIMARY KEY, public_key BLOB NOT NULL, counter INTEGER NOT NULL CHECK (counter >= 0), transports_json TEXT NOT NULL, user_id TEXT NOT NULL, device_type TEXT, backed_up INTEGER NOT NULL DEFAULT 0 CHECK (backed_up IN (0, 1))); CREATE INDEX webauthn_credentials_user_id ON webauthn_credentials(user_id); INSERT INTO webauthn_challenges VALUES ('registration', 'legacy-live-challenge', 1999999999999); PRAGMA user_version = 1;`);
  legacy.close();
  const migrated = createWebAuthnStore(legacyPath);
  assert.equal(migrated.findChallenge('registration', 'legacy-live-challenge'), 'legacy-live-challenge');
  migrated.saveChallenge('registration', 'parallel-after-migration', Date.now() + 60_000);
  assert.equal(migrated.findChallenge('registration', 'legacy-live-challenge'), 'legacy-live-challenge');
  assert.equal(migrated.findChallenge('registration', 'parallel-after-migration'), 'parallel-after-migration');
  migrated.close();

  console.log('PASS: SQLite database, WAL and SHM permissions are owner-only');
  console.log('PASS: insecure database directories are rejected');
  console.log('PASS: SQLite challenge and credential persistence across reopen');
  console.log('PASS: parallel challenges survive independently');
  console.log('PASS: v1-to-v2 migration preserves active challenges');
  console.log('PASS: conditional challenge consumption across independent connections');
  console.log('PASS: failed operations roll back without burning challenges');
  console.log('PASS: authentication counter update is atomic with challenge consumption');
  console.log('PASS: zero-counter synced authenticator remains supported');
  console.log('PASS: owner-scoped credential revocation and active-credential filtering');
  console.log('PASS: concurrent revocation prevents stale authentication completion');
  console.log('PASS: expired challenge rejection');
} finally {
  first?.close();
  second?.close();
  await rm(directory, { recursive: true, force: true });
}
