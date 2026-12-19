import assert from 'node:assert/strict';
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const ci = fs.readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const store = fs.readFileSync(new URL('../backend/lib/store-sqlite.js', import.meta.url), 'utf8');
const backup = fs.readFileSync(new URL('../backend/backup.js', import.meta.url), 'utf8');
const lifecycle = fs.readFileSync(new URL('../phase0/gap-2-delivery-assignment-lifecycle-regression.mjs', import.meta.url), 'utf8');

assert.equal(pkg.engines?.node, '>=24', 'Node 24 runtime floor required');
const requiredScripts = [
  'test:gap-2-logistics-authz','test:gap-2-delivery-assignment','test:gap-2-delivery-lifecycle',
  'test:gap-2-delivery-exception','test:gap-2-dispatch-workload','test:gap-2-delivery-frontend',
  'test:gap-2-delivery-certification','test:gap-2-route-dispatch-scope',
  'test:gap-2-cross-feature-consistency','test:gap-2-adversarial-delivery',
  'test:offering-fixed-bundle-pricing'
];
for (const script of requiredScripts) assert.equal(typeof pkg.scripts?.[script], 'string', 'missing ' + script);
assert.match(ci, /node-version: \[24\]/);
const deliveryLifecycleCiAliases = ['test:gap-2-delivery-lifecycle', 'test:gap-2-delivery-exception'];
for (const script of requiredScripts.filter(script =>
  !deliveryLifecycleCiAliases.includes(script) && script !== 'test:gap-2-delivery-assignment')) {
  assert.ok(ci.includes('npm run ' + script), 'CI missing ' + script);
}
const logisticsStart = ci.indexOf('  logistics_l18:');
const logisticsEnd = ci.indexOf('  logistics_exit_certification:', logisticsStart);
assert.ok(logisticsStart >= 0 && logisticsEnd > logisticsStart, 'Dedicated logistics_l18 CI job missing');
const logisticsL18Job = ci.slice(logisticsStart, logisticsEnd);
assert.ok(logisticsL18Job.includes('run: node phase0/gap-2-delivery-assignment-authority-regression.mjs'),
  'The dedicated logistics_l18 job must execute delivery-assignment authority regression directly');
assert.ok(deliveryLifecycleCiAliases.some(script => ci.includes('npm run ' + script)),
  'CI must execute the shared delivery lifecycle/exception regression through one supported alias');

const migrations = [...store.matchAll(/if \(!applied\.includes\((\d+)\)\)/g)].map(m => Number(m[1]));
assert.equal(Math.max(...migrations), 102, 'latest schema migration must remain explicit');
for (const version of [45, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102]) {
  assert.ok(migrations.includes(version), 'missing explicit migration ' + version);
}
const migrationPosition = version => store.indexOf(`if (!applied.includes(${version}))`);
assert.ok(migrationPosition(45) >= 0, 'payment_evidence creation migration must remain explicit');
for (const version of [61, 62, 63, 64, 65, 66]) {
  assert.ok(migrationPosition(version) > migrationPosition(45),
    'payment evidence dependent migration ' + version + ' must follow payment_evidence creation');
}
for (const version of [69, 70, 71, 72, 73, 74, 75]) {
  assert.ok(migrationPosition(version) >= 0, 'missing explicit logistics lifecycle migration ' + version);
}
assert.ok(migrationPosition(69) > migrationPosition(68), 'fulfillment command fingerprint migration must follow migration 68');
assert.ok(migrationPosition(70) > migrationPosition(69), 'durable fulfillment command migration must follow migration 69');
assert.ok(migrationPosition(71) > migrationPosition(70), 'durable delivery assignment command migration must follow migration 70');
assert.ok(migrationPosition(72) > migrationPosition(71), 'durable service assessment command migration must follow migration 71');
assert.ok(migrationPosition(73) > migrationPosition(72), 'service booking persistence migration must follow migration 72');
assert.ok(migrationPosition(74) > migrationPosition(73), 'service execution evidence migration must follow migration 73');
assert.ok(migrationPosition(75) > migrationPosition(74), 'service booking status-reason migration must follow migration 74');
assert.ok(migrationPosition(76) > migrationPosition(75), 'tenant business-template persistence migration must follow migration 75');
assert.ok(migrationPosition(77) > migrationPosition(76), 'tenant creation replay persistence migration must follow business-template persistence');
assert.ok(migrationPosition(78) > migrationPosition(77), 'service resource foundation migration must follow tenant creation replay persistence');
assert.ok(migrationPosition(79) > migrationPosition(78), 'service availability migration must follow service resource foundation migration');
assert.ok(migrationPosition(80) > migrationPosition(79), 'service resource commitment migration must follow service availability migration');
assert.ok(migrationPosition(81) > migrationPosition(80), 'service resource compatibility bridge must follow migration 80');
assert.ok(migrationPosition(82) > migrationPosition(81), 'location timezone migration must follow service resource compatibility bridge');
assert.ok(migrationPosition(83) > migrationPosition(82), 'Restaurant Recipe persistence migration must follow location timezone migration');
assert.ok(migrationPosition(84) > migrationPosition(83), 'capacity observation metadata migration must follow Restaurant Recipe persistence migration');
assert.ok(migrationPosition(85) > migrationPosition(84), 'Procurement RFQ capacity evidence snapshot migration must follow capacity observation metadata migration');
assert.ok(migrationPosition(86) > migrationPosition(85), 'migration 86 must follow Procurement RFQ capacity evidence snapshot migration');
assert.ok(migrationPosition(87) > migrationPosition(86), 'B2B pricing configuration migration must follow migration 86');
assert.ok(migrationPosition(88) > migrationPosition(87), 'Product/unit-scoped B2B volume pricing migration must follow B2B pricing configuration');
assert.ok(migrationPosition(89) > migrationPosition(88), 'typed exact-quantity volume pricing migration must follow Product/unit scope');
assert.ok(migrationPosition(90) > migrationPosition(89), 'Quote pricing evidence snapshot migration must follow typed exact-quantity volume pricing');
assert.ok(migrationPosition(97) > migrationPosition(96), 'Catalog identity and versioned snapshot migration must follow the established schema sequence');
assert.ok(migrationPosition(98) > migrationPosition(97), 'Service Booking Order-line reference migration must follow Catalog identity migration');
assert.ok(migrationPosition(99) > migrationPosition(98), 'legacy Order-line identity sidecar must follow Service Booking line references');
assert.ok(migrationPosition(100) > migrationPosition(99), 'legacy Order-line identity backfill must follow sidecar table creation');
assert.ok(migrationPosition(101) > migrationPosition(99), 'Fulfillment batch allocation schema must follow canonical Order-line identity support');
assert.ok(migrationPosition(102) > migrationPosition(101), 'batch-scoped Logistics assignment migration must follow Fulfillment batch allocation schema');
assert.match(store, /export function applyDeliveryAssignmentBatchMigration\(db,[\s\S]*?ADD COLUMN batch_id TEXT REFERENCES fulfillment_batches\(id\) ON DELETE CASCADE[\s\S]*?ADD COLUMN proof_json TEXT[\s\S]*?DROP INDEX IF EXISTS idx_delivery_assignments_active_fulfillment[\s\S]*?idx_delivery_assignments_active_parent[\s\S]*?idx_delivery_assignments_active_batch/,
  'migration 102 must extend the canonical Logistics assignment authority with parent/batch scopes and batch proof');
assert.match(store, /if \(!applied\.includes\(102\)\)[\s\S]*?applyDeliveryAssignmentBatchMigration\(db, nowIso\(\)\)/,
  'migration 102 must be invoked transactionally by the ordered schema migration runner');
assert.match(store, /if \(!applied\.includes\(98\)\)[\s\S]*?ALTER TABLE service_bookings ADD COLUMN order_line_id TEXT[\s\S]*?idx_service_bookings_order_line/,
  'migration 98 must preserve exact Order-line identity for Service Booking requests');
assert.match(store, /if \(!applied\.includes\(99\)\)[\s\S]*?CREATE TABLE IF NOT EXISTS order_line_identity_map[\s\S]*?item_signature TEXT NOT NULL/,
  'migration 99 must create the tenant-scoped legacy Order-line identity sidecar');
assert.match(store, /if \(!applied\.includes\(100\)\)[\s\S]*?INSERT OR IGNORE INTO order_line_identity_map[\s\S]*?orderLineIdentitySignature\(item\)[\s\S]*?INSERT OR IGNORE INTO schema_migrations[\s\S]*?run\(100,/,
  'migration 100 must idempotently backfill stable legacy Order-line IDs');
assert.match(store, /if \(!applied\.includes\(101\)\)[\s\S]*?CREATE TABLE IF NOT EXISTS fulfillment_batches[\s\S]*?CREATE TABLE IF NOT EXISTS fulfillment_batch_lines[\s\S]*?CREATE TABLE IF NOT EXISTS fulfillment_batch_commands/,
  'migration 101 must establish canonical parent-child Fulfillment batch and allocation persistence');
assert.match(store, /function orderFromRow\(row\)[\s\S]*?order_line_identity_map[\s\S]*?mapping\.item_signature === orderLineIdentitySignature\(item\)/,
  'legacy Order-line IDs must attach at read time only after item-signature validation');
assert.match(store, /if \(!applied\.includes\(97\)\)[\s\S]*?CREATE TABLE IF NOT EXISTS catalog_product_identities[\s\S]*?CREATE TABLE IF NOT EXISTS catalog_sync_state/,
  'migration 97 must establish stable Catalog identities and tenant-scoped sync versions');
assert.match(store, /if \(!applied\.includes\(90\)\)[\s\S]*?ALTER TABLE quote_items ADD COLUMN pricing_evaluation_json[\s\S]*?ALTER TABLE purchase_order_items ADD COLUMN pricing_evaluation_json/, 'migration 90 must preserve Quote and Purchase Order line pricing evidence');
assert.ok(migrationPosition(92) > migrationPosition(91), 'Offering included-component policy migration must follow Offering-aware Quote snapshots');
assert.match(store, /if \(!applied\.includes\(92\)\)[\s\S]*?ALTER TABLE offering_versions ADD COLUMN included_component_policy[\s\S]*?offering_versions_included_policy_immutable_after_publish/, 'migration 92 must add the versioned included-component policy and publication immutability');
assert.ok(migrationPosition(93) > migrationPosition(92), 'fixed-bundle pricing and Quote/PO snapshots must follow included-component policy');
assert.match(store, /if \(!applied\.includes\(93\)\)[\s\S]*?ADD COLUMN pricing_mode TEXT[\s\S]*?ADD COLUMN fixed_bundle_price_minor INTEGER[\s\S]*?CREATE TABLE IF NOT EXISTS quote_offering_pricing[\s\S]*?CREATE TABLE IF NOT EXISTS purchase_order_offering_pricing/, 'migration 93 must add versioned Offering pricing mode and immutable Quote/PO bundle snapshots');
assert.match(store, /if \(!applied\.includes\(89\)\)[\s\S]*?ADD COLUMN min_qty_units INTEGER[\s\S]*?ADD COLUMN quantity_precision INTEGER[\s\S]*?ADD COLUMN rule_type TEXT[\s\S]*?ADD COLUMN fixed_unit_price_minor INTEGER/,
  'migration 89 must add exact threshold units, precision, rule type, and fixed unit price');
assert.match(store, /if \(!applied\.includes\(88\)\)[\s\S]*?ALTER TABLE volume_discount_rules ADD COLUMN product_id TEXT[\s\S]*?ALTER TABLE volume_discount_rules ADD COLUMN unit_code TEXT[\s\S]*?idx_volume_discount_rules_product_unit/, 'migration 88 must add Product/unit scope and its lookup index');
assert.match(store, /if \(!applied\.includes\(85\)\)[\s\S]*?ALTER TABLE procurement_rfq_suppliers ADD COLUMN capacity_evidence_snapshot_json[\s\S]*?ALTER TABLE procurement_rfq_suppliers ADD COLUMN capacity_evidence_captured_at/,
  'migration 85 must remain scoped to Procurement RFQ supplier evidence, not Logistics authority');
assert.match(store, /if \(!applied\.includes\(77\)\)[\s\S]*?CREATE TABLE IF NOT EXISTS tenant_creation_requests[\s\S]*?challenge_token_hash TEXT PRIMARY KEY REFERENCES auth_challenges\(token_hash\)[\s\S]*?request_fingerprint TEXT NOT NULL[\s\S]*?result_json TEXT NOT NULL/,
  'tenant creation idempotency must durably bind a one-time challenge to its original request and result');
assert.match(store, /CREATE TABLE IF NOT EXISTS tenant_business_templates/);
assert.match(store, /PRAGMA foreign_keys = ON/);
assert.match(store, /PRAGMA journal_mode = WAL/);
assert.match(store, /CREATE TABLE IF NOT EXISTS schema_migrations/);
assert.match(store, /INSERT INTO schema_migrations/);
assert.match(store, /export async function createDatabaseBackup/);
assert.match(store, /VACUUM INTO/);
assert.match(store, /SELLIFY_BACKUP_RETENTION/);
assert.match(backup, /createDatabaseBackup/);
assert.match(store, /BEGIN IMMEDIATE/);
assert.match(store, /ROLLBACK/);

console.log('GAP-2.12 Production Readiness Regression: PASS');
console.log('Node 24 runtime floor and GAP-2 CI coverage: PASS');
console.log('Schema migration authority and latest migration continuity: PASS');
console.log('SQLite foreign-key and WAL runtime configuration: PASS');
console.log('Live backup/VACUUM INTO and retention contract: PASS');
console.log('Transactional rollback boundary: PASS');
