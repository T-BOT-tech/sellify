import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [requirements, listings, storage] = await Promise.all([
  readFile(new URL('../app/src/marketplace/requirements.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/listings.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/storage/json.js', import.meta.url), 'utf8'),
]);

const normalizeSource = requirements.match(
  /export function normalizeRequirementDraft\(raw, now = new Date\(\)\.toISOString\(\)\) \{[\s\S]*?\n\}/,
)?.[0];
assert.ok(normalizeSource, 'local requirement drafts must expose a testable normalizer');
const context = { uid: () => 'generated-draft-id', Date, MAX_SHORTLIST_SUPPLIERS: 5 };
vm.runInNewContext(
  normalizeSource.replace(/^export /, '') + '\nglobalThis.normalizeRequirementDraft = normalizeRequirementDraft;',
  context,
);
const normalize = context.normalizeRequirementDraft;

assert.equal(normalize(null), null);
assert.equal(normalize({ need: '   ' }), null);

const draft = normalize({
  id: 'draft-1',
  need: '  200 kg of washed coffee, grade 1  ',
  quantity: ' 200 kg ',
  location: '  Shakiso, Ethiopia ',
  neededBy: '2027-01-15',
  details: 'Moisture and quality specification required.',
  createdAt: '2026-12-24T12:00:00.000Z',
  updatedAt: '2026-12-24T12:30:00.000Z',
});
assert.equal(draft.need, '200 kg of washed coffee, grade 1');
assert.equal(draft.quantity, '200 kg');
assert.equal(draft.location, 'Shakiso, Ethiopia');
assert.equal(draft.neededBy, '2027-01-15');
assert.equal(draft.details, 'Moisture and quality specification required.');
assert.equal(normalize({ need: 'x'.repeat(700) }).need.length, 500);
assert.equal(normalize({ need: 'Need', details: 'x'.repeat(1500) }).details.length, 1200);
assert.equal(normalize({ need: 'Need', neededBy: 'not-a-date' }).neededBy, '');

assert.match(requirements, /Didn’t find what you need/);
assert.match(requirements, /Describe what you need/);
assert.match(requirements, /Not sent to Sellify or any supplier/);
assert.match(requirements, /Not an RFQ, quote or order/);

assert.match(listings, /renderMarketplaceRequirementRecovery\(marketSearchQuery, true\)/,
  'the no-results state must offer requirement capture');
assert.match(listings, /renderMarketplaceRequirementRecovery\(marketSearchQuery, false\)/,
  'buyers must be able to describe unmet needs even when listings are present');
assert.equal((listings.match(/bindMarketplaceRequirementRecovery\(container, renderMarketplace, discoverPublicSuppliersForRequirement\)/g) || []).length, 2,
  'both empty and populated Marketplace states must wire local drafts to the read-only public discovery adapter');
assert.match(requirements, /loadJSONAsync\(STORAGE_KEY, \[\]\)/);
assert.match(requirements, /saveJSONAsync\(STORAGE_KEY, next\)/);
assert.match(requirements, /if \(!loaded\)/, 'saving must wait for existing drafts to hydrate');
assert.match(requirements, /drafts\.length >= MAX_DRAFTS/, 'the draft cap must not silently discard older drafts');
assert.match(storage, /export async function saveJSONAsync/);
assert.match(storage, /export async function loadJSONAsync/);
assert.doesNotMatch(requirements, /\bfetch\s*\(/,
  'local requirement drafts must not be submitted over the network');
assert.doesNotMatch(requirements, /\/api\/marketplace|\/api\/discovery/,
  'local draft capture must not create a server-side RFQ or requirement');
assert.doesNotMatch(requirements, /customer_phone|email|telegram/i,
  'the local draft must not request contact details or bind to a channel identity');

console.log('Marketplace local requirement draft regression: PASS');
