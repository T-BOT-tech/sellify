import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../backend/lib/store-sqlite.js', import.meta.url), 'utf8');
const migration59 = source.indexOf('if (!applied.includes(59))');
const migration103 = source.indexOf('if (!applied.includes(103))');
const uniqueIndex = source.indexOf('uq_payment_verifications_provider_transaction');
const ownershipTable = source.indexOf('CREATE TABLE IF NOT EXISTS payment_provider_transaction_ownership');
const backfill = source.indexOf('payment_transaction_ownership_backfill');
const verifiedPopulation = source.indexOf('if (populatedOwners < expectedOwners)');
const dropEvidenceIndex = source.indexOf('DROP INDEX IF EXISTS idx_payment_evidence_org_provider_transaction', migration103);
const dropVerificationIndex = source.indexOf('DROP INDEX IF EXISTS uq_payment_verifications_provider_transaction', migration103);
const insertEvidence = source.indexOf('export async function insertPaymentEvidence');
const insertVerification = source.indexOf('export async function insertPaymentVerification');
const ownershipHelper = source.indexOf('function claimPaymentProviderTransactionOwnership');

assert.ok(migration59 > 0, 'GAP-1.18M migration 59 must remain explicit');
assert.ok(uniqueIndex > migration59, 'migration 59 must retain the original verification uniqueness gate until migration 103');
assert.ok(migration103 > uniqueIndex, 'account-scoped ownership migration 103 must follow migration 59');
assert.ok(ownershipTable > migration103, 'migration 103 must create the canonical ownership registry');
assert.ok(backfill > ownershipTable, 'migration 103 must backfill evidence and verification history');
assert.ok(verifiedPopulation > backfill, 'migration 103 must verify registry population before dropping legacy indexes');
assert.ok(dropEvidenceIndex > verifiedPopulation, 'evidence transaction index must be dropped only after ownership verification');
assert.ok(dropVerificationIndex > verifiedPopulation, 'verification transaction index must be dropped only after ownership verification');
assert.ok(ownershipHelper > migration103, 'runtime must enforce canonical ownership');
assert.ok(insertEvidence > ownershipHelper, 'evidence persistence must use canonical ownership helper');
assert.ok(insertVerification > insertEvidence, 'verification persistence must follow evidence ownership support');
assert.match(source, /UNIQUE \\(organization_id, provider_id, account_scope_key, provider_transaction_id\\)/);
assert.match(source, /payment_account_id TEXT REFERENCES payment_accounts\\(id\\) ON DELETE SET NULL/);
assert.match(source, /code: 'PROVIDER_TRANSACTION_DUPLICATE'/);
assert.match(source, /GAP-1\\.18M — durable provider transaction identity binding/);
assert.match(source, /claimPaymentProviderTransactionOwnership/);

console.log('GAP-1.18M account-scoped provider transaction ownership regression passed');
