import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('app/index.html', 'utf8');
const styles = fs.readFileSync('app/styles.css', 'utf8');
const activity = fs.readFileSync('app/src/marketplace/buyer-activity.js', 'utf8');
const tabs = fs.readFileSync('app/src/ui/tabs.js', 'utf8');
const session = fs.readFileSync('app/src/marketplace/buyer-session.js', 'utf8');

const marketplaceStart = html.indexOf('<section id="tab-marketplace"');
const marketplaceEnd = html.indexOf('</section>', marketplaceStart);
assert.ok(marketplaceStart >= 0 && marketplaceEnd > marketplaceStart,
  'Public Marketplace tab must exist');
const marketplaceMarkup = html.slice(marketplaceStart, marketplaceEnd);

for (const id of ['marketBuyerActivity', 'marketBuyerActivityLoad', 'marketBuyerActivityResults', 'marketBuyerActivityForget']) {
  assert.match(marketplaceMarkup, new RegExp('id="' + id + '"'),
    'Public Marketplace buyer activity must expose ' + id);
}
assert.match(marketplaceMarkup, /Guest activity is tied to this browser’s stored guest credential/,
  'Guest-only continuity limits must be explicit in the buyer experience');
assert.match(marketplaceMarkup, /Order tracking links remain independent/,
  'Buyer activity must not imply that it replaces public tracking credentials');

assert.match(tabs, /bindMarketplaceBuyerActivity/,
  'Marketplace tab must bind the buyer activity controls');
assert.match(activity, /getMarketplaceBuyerOrders/,
  'Buyer activity must read from the channel-neutral buyer API');
assert.match(activity, /revokeMarketplaceBuyerSession/,
  'Buyer activity must expose explicit session revocation');
assert.match(activity, /escapeHtml\(/,
  'Server-provided buyer activity values must be escaped before rendering');
assert.match(activity, /window\.confirm/,
  'Session revocation must require an explicit confirmation');
assert.match(styles, /\.market-buyer-order-card/,
  'Buyer order cards must have responsive shared styling');
assert.match(session, /STORAGE_KEYS\.marketplaceCheckoutIntents/,\n  'Session revocation must not abandon an unresolved offline checkout');\nassert.match(session, /X-Marketplace-Buyer-Session/,
  'Buyer activity must use the channel-neutral session contract');

console.log('Marketplace buyer activity UI contract regression: PASS');
console.log('Public Marketplace guest activity, explicit limits, safe rendering and revocation controls: PASS');
