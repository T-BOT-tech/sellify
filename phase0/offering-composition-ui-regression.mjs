import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [index, tabs, permissions, offerings] = await Promise.all([
  readFile('app/index.html', 'utf8'),
  readFile('app/src/ui/tabs.js', 'utf8'),
  readFile('app/src/auth/permissions.js', 'utf8'),
  readFile('app/src/catalog/offerings.js', 'utf8'),
]);

assert.match(index, /id="offeringManagementPanel"/, 'Catalog tab exposes the Offering management panel');
assert.match(index, /id="offeringComponents"/, 'Offering builder exposes its component editor');
assert.match(index, /id="offeringSaveDraft"/, 'Offering builder exposes draft persistence');
assert.match(tabs, /if \(tab === 'catalog'\) renderOfferings\(\);/, 'Catalog tab loads Offering data');
assert.match(permissions, /'b2b:offerings:view'.*'b2b:offerings:manage'.*'b2b:offerings:publish'/, 'manager client permissions include Offering operations');
assert.match(offerings, /REQUIRED[\s\S]*OPTIONAL[\s\S]*ALTERNATIVE/, 'builder supports all component selection modes');
assert.match(offerings, /FIXED[\s\S]*SELECTABLE/, 'builder supports fixed and selectable quantities');
assert.match(offerings, /CHARGEABLE[\s\S]*INCLUDED[\s\S]*DISPLAY_ONLY/, 'builder supports all price treatment modes');
assert.match(offerings, /\/publish/);
assert.match(offerings, /\/versions/);
assert.match(offerings, /\/suspend/);
assert.match(offerings, /\/retire/);

console.log('Offering Composition management UI contract regression: PASS');
