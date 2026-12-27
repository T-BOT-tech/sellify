import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'sellify-migration-97-collision-'));
const previousDataDir = process.env.SELLIFY_DATA_DIR;
const previousDbPath = process.env.SELLIFY_DB_PATH;

async function runScenario(name, { catalogIdentityTable }) {
  const dataDir = path.join(root, name);
  const dbPath = path.join(dataDir, 'sellify.sqlite');
  mkdirSync(dataDir, { recursive: true });

  const seed = new DatabaseSync(dbPath);
  seed.exec(`
    CREATE TABLE schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
    INSERT INTO schema_migrations (version, applied_at)
    VALUES (97, 'legacy-marketplace-marker');
  `);
  if (catalogIdentityTable) {
    // The protected Batch 2 Catalog identity migration owns version 97.
    seed.exec('CREATE TABLE catalog_product_identities (id TEXT PRIMARY KEY)');
  }
  seed.close();

  process.env.SELLIFY_DATA_DIR = dataDir;
  process.env.SELLIFY_DB_PATH = dbPath;
  const moduleUrl = new URL('../backend/lib/store-sqlite.js', import.meta.url);
  moduleUrl.searchParams.set('migration97-collision-case', name);
  const store = await import(moduleUrl.href);
  await store.listTenants();

  const verify = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const versions = new Set(verify.prepare('SELECT version FROM schema_migrations').all().map(row => Number(row.version)));
    const columns = new Set(verify.prepare('PRAGMA table_info(marketplace_inventory_reservations)').all().map(row => String(row.name)));
    assert.ok(versions.has(104), 'Marketplace reservation metadata must be recorded under migration 104');
    assert.ok(versions.has(105), 'channel-neutral Marketplace buyer principals must be recorded under migration 105');
    const buyerPrincipalTables = new Set(verify.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('marketplace_buyer_principals','marketplace_buyer_sessions')").all().map(row => String(row.name)));
    assert.ok(buyerPrincipalTables.has('marketplace_buyer_principals'));
    assert.ok(buyerPrincipalTables.has('marketplace_buyer_sessions'));
    assert.ok(new Set(verify.prepare('PRAGMA table_info(marketplace_orders)').all().map(row => String(row.name))).has('buyer_principal_id'));
    assert.ok(columns.has('quantity_units'));
    assert.ok(columns.has('quantity_precision'));
    assert.ok(columns.has('unit'));
    assert.equal(
      versions.has(97),
      catalogIdentityTable,
      catalogIdentityTable
        ? 'a real Catalog identity migration 97 marker must be preserved'
        : 'the legacy Marketplace-only migration 97 marker must be reclaimed',
    );
  } finally {
    verify.close();
  }
}

try {
  await runScenario('legacy-marketplace-marker', { catalogIdentityTable: false });
  await runScenario('catalog-identity-marker', { catalogIdentityTable: true });
  console.log('Marketplace migration 97 collision regression: PASS');
} finally {
  if (previousDataDir === undefined) delete process.env.SELLIFY_DATA_DIR;
  else process.env.SELLIFY_DATA_DIR = previousDataDir;
  if (previousDbPath === undefined) delete process.env.SELLIFY_DB_PATH;
  else process.env.SELLIFY_DB_PATH = previousDbPath;
  rmSync(root, { recursive: true, force: true });
}
