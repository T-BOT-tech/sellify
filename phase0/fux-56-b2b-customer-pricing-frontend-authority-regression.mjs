import assert from 'node:assert/strict';
import fs from 'node:fs';

const ui = fs.readFileSync('app/src/b2b/customer-pricing.js', 'utf8');
const html = fs.readFileSync('app/index.html', 'utf8');
const server = fs.readFileSync('backend/server.js', 'utf8');
const store = fs.readFileSync('backend/lib/store-sqlite.js', 'utf8');

assert(ui.includes('/b2b/pricing'), 'customer pricing must use the canonical B2B pricing API');
assert(ui.includes("method: 'POST'"), 'customer pricing mutations must use the canonical API');
assert(ui.includes('b2b:pricing:manage'), 'customer pricing mutations must be permission-gated');
assert(!/localStorage|saveJSON/.test(ui), 'the UI must not persist a local pricing ledger');

// Customer pricing references canonical customers.id, not legacy local B2B
// account IDs. The selector must load tenant-scoped canonical customers and
// include only active business customers.
assert(!ui.includes('b2bAccounts'), 'legacy local B2B account IDs must not be sent as canonical customer IDs');
assert(ui.includes('/customers?status=active&limit=200'), 'selector must load active canonical tenant customers');
assert(ui.includes('customerType') && ui.includes("'business'"), 'selector must restrict options to business customers');
assert(ui.includes('Could not load business customers'), 'selector must expose canonical customer loading failures');
assert(ui.includes("if (String(config.chatId || '') !== chatId || String(config.sessionToken || '') !== sessionToken) return;"), 'asynchronous customer and pricing reads must be tenant/session scoped');

assert(html.includes('b2bCustomerPricingPanel'), 'Accounts workspace must expose the canonical customer pricing panel');
assert(server.includes('handleCustomerPricing'), 'backend must expose the canonical customer pricing handler');
assert(server.includes('handleCustomersList') && server.includes('customers:view'), 'canonical customer selection must use the authenticated customer API');
assert(server.includes('b2b:pricing:view') && server.includes('b2b:pricing:manage'), 'backend must enforce B2B pricing permissions');
assert(store.includes('customer_pricing_rules') && store.includes('upsertCustomerPricing'), 'backend store must own customer pricing records');
assert(store.includes('assertBusinessCustomer'), 'backend must validate canonical business customer identity');

console.log('FUX-56 canonical B2B customer pricing frontend authority regression: PASS');


// Legacy B2B account mapping is explicit and distinct from customer-pricing IDs.
const b2bUi = fs.readFileSync('app/src/b2b/ui.js', 'utf8');
assert(b2bUi.includes('accountEditCanonicalCustomer'), 'B2B account editor must expose an explicit canonical Customer link');
assert(b2bUi.includes('/customers?status=active&limit=200'), 'B2B account mapping must load active tenant-scoped customers');
assert(b2bUi.includes("customerType || customer?.customer_type"), 'B2B account mapping must restrict choices to business Customers');
assert(b2bUi.includes('customer_id: canonicalCustomerId'), 'B2B account mapping must persist canonical customer IDs on local accounts');
assert(b2bUi.includes('accountCustomerOptionsReady'), 'failed customer loading must preserve an existing link rather than silently clear it');
assert(b2bUi.includes("String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token"), 'customer lookup must reject stale tenant/session responses');
assert(html.includes('accountEditCanonicalCustomer'), 'account editor HTML must include the canonical customer selector');

// Initial server tier bootstrap is deliberately one-way and concurrency-safe:
// it seeds only an empty server configuration, carries explicit canonical
// customer links, and does not migrate unit-agnostic legacy quantity breaks.
assert(b2bUi.includes('initializeServerB2BPricingTiers'), 'B2B settings must expose the server tier initialization workflow');
assert(b2bUi.includes("remote.rowVersion !== 0"), 'initialization must refuse to overwrite an existing server pricing configuration');
assert(b2bUi.includes('remoteHasData'), 'initialization must refuse to overwrite server data even if the version is unexpectedly zero');
assert(b2bUi.includes('assignmentCustomerIds.has(customerId)'), 'duplicate canonical customer mappings must fail closed before initialization');
assert(b2bUi.includes('expectedVersion: remote.rowVersion'), 'initialization must use optimistic row-version concurrency');
assert(b2bUi.includes('customerTierAssignments: assignments'), 'initialization must carry only explicit canonical customer assignments');
assert(b2bUi.includes('volumeDiscountRules: []'), 'legacy unit-agnostic quantity breaks must not be activated on the server');
assert(b2bUi.includes('Product/unit scope'), 'the UI must explain why legacy quantity breaks are retained for a later unit-aware migration');
