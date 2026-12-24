import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeRequirementDraft, renderMarketplaceRequirementRecovery } from '../app/src/marketplace/requirements.js';

const [requirements, listings, storage] = await Promise.all([
  readFile(new URL('../app/src/marketplace/requirements.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/listings.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/storage/json.js', import.meta.url), 'utf8'),
]);

assert.equal(normalizeRequirementDraft(null), null);
assert.equal(normalizeRequirementDraft({ need: '   ' }), null);

const draft = normalizeRequirementDraft({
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
assert.equal(normalizeRequirementDraft({ need: 'x'.repeat(700) }).need.length, 500);
assert.equal(normalizeRequirementDraft({ need: 'Need', details: 'x'.repeat(1500) }).details.length, 1200);
assert.equal(normalizeRequirementDraft({ need: 'Need', neededBy: 'not-a-date' }).neededBy, '');

const emptyMarkup = renderMarketplaceRequirementRecovery('', true);
assert.match(emptyMarkup, /Didn’t find what you need/);
assert.match(emptyMarkup, /Describe what you need/);
assert.match(emptyMarkup, /Not sent to Sellify or any supplier/);
assert.match(emptyMarkup, /Not an RFQ, quote or order/);

assert.match(listings, /renderMarketplaceRequirementRecovery\(marketSearchQuery, true\)/,
  'the no-results state must offer requirement capture');
assert.match(listings, /renderMarketplaceRequirementRecovery\(marketSearchQuery, false\)/,
  'buyers must be able to describe unmet needs even when listings are present');
assert.match(listings, /bindMarketplaceRequirementRecovery\(container, renderMarketplace\)/,
  'the composer must be wired into the existing Marketplace surface');
assert.match(requirements, /loadJSONAsync\(STORAGE_KEY, \[\]\)/);
assert.match(requirements, /saveJSONAsync\(STORAGE_KEY, next\)/);
assert.match(storage, /export async function saveJSONAsync/);
assert.match(storage, /export async function loadJSONAsync/);
assert.doesNotMatch(requirements, /\bfetch\s*\(/,
  'local requirement drafts must not be submitted over the network');
assert.doesNotMatch(requirements, /\/api\/marketplace|\/api\/discovery/,
  'local draft capture must not create a server-side RFQ or requirement');
assert.doesNotMatch(requirements, /customer_phone|email|telegram/i,
  'the local draft must not request contact details or bind to a channel identity');

console.log('Marketplace local requirement draft regression: PASS');
