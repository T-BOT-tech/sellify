import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = [
  ['Catalog migration 97 backfill and partial retry', 'phase0/catalog-identity-migration-regression.mjs'],
  ['Order-line migrations 99/100, immutable Order JSON and partial retry', 'phase0/order-line-identity-migration-regression.mjs'],
  ['Fulfillment batch migrations 101/102, rollback, retry and Inventory SALE idempotency', 'phase0/fulfillment-batch-allocation-regression.mjs'],
  ['Authenticated batch HTTP delivery and lost-response replay', 'phase0/fulfillment-batch-http-regression.mjs'],
  ['SQLite backup/restore integrity and core idempotency regression', 'phase0/golden-regression.mjs'],
];

function runCheck(label, relativePath) {
  const childEnv = { ...process.env, NODE_ENV: 'test' };
  delete childEnv.SELLIFY_DATA_DIR;
  delete childEnv.SELLIFY_DB_PATH;
  delete childEnv.SELLIFY_BACKUP_DIR;
  const result = spawnSync(process.execPath, [path.join(root, relativePath)], {
    cwd: root,
    env: childEnv,
    encoding: 'utf8',
    timeout: 300000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
  if (output) process.stdout.write(output + '\n');
  if (result.error) throw new Error(label + ': ' + result.error.message);
  if (result.signal) throw new Error(label + ': terminated by ' + result.signal);
  if (result.status !== 0) throw new Error(label + ': exited with status ' + result.status);
  console.log('PASS — ' + label);
}

async function verifyFreshMigrationMarkers() {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'sellify-track-b-migrations-'));
  let db;
  const previousDataDir = process.env.SELLIFY_DATA_DIR;
  const previousDbPath = process.env.SELLIFY_DB_PATH;
  try {
    process.env.SELLIFY_DATA_DIR = dataDir;
    process.env.SELLIFY_DB_PATH = path.join(dataDir, 'sellify.sqlite');
    const store = await import('../backend/lib/store-sqlite.js?track-b-marker-audit');
    db = store.getDatabaseForTests();
    const markers = db.prepare(
      'SELECT version, COUNT(*) AS count FROM schema_migrations WHERE version BETWEEN 97 AND 102 GROUP BY version ORDER BY version'
    ).all();
    assert.deepEqual(markers.map(row => Number(row.version)), [97, 98, 99, 100, 101, 102],
      'fresh isolated initialization must record every migration marker 97–102');
    assert.ok(markers.every(row => Number(row.count) === 1),
      'each migration marker 97–102 must exist exactly once');
    assert.deepEqual(db.prepare('PRAGMA integrity_check').all(), [{ integrity_check: 'ok' }],
      'fresh synthetic database must pass SQLite integrity_check');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [],
      'fresh synthetic database must pass foreign_key_check');
    console.log('PASS — fresh migration markers 97–102, SQLite integrity and foreign keys');
  } finally {
    if (db) db.close();
    if (previousDataDir === undefined) delete process.env.SELLIFY_DATA_DIR;
    else process.env.SELLIFY_DATA_DIR = previousDataDir;
    if (previousDbPath === undefined) delete process.env.SELLIFY_DB_PATH;
    else process.env.SELLIFY_DB_PATH = previousDbPath;
    await rm(dataDir, { recursive: true, force: true });
  }
}

try {
  console.log('Sellify Track B — synthetic migration rehearsal (disposable fixtures only)');
  for (const [label, file] of checks) runCheck(label, file);
  await verifyFreshMigrationMarkers();
  console.log('TRACK B SYNTHETIC REHEARSAL: PASS');
  console.log('This is synthetic CI evidence only; it does not replace the sanitized real-database copy/restore rehearsal or production sign-off.');
} catch (error) {
  console.error('TRACK B SYNTHETIC REHEARSAL: FAIL');
  console.error(error?.stack || error);
  process.exitCode = 1;
}
