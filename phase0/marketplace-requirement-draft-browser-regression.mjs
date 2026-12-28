import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const HOST = '127.0.0.1';
const requirementKey = 'ledger_marketplace_requirement_drafts_v1';
const server = createServer();
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, HOST, resolve);
});
const port = server.address().port;
await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
const baseUrl = `http://${HOST}:${port}`;
const child = spawn(process.execPath, ['app/dev-server.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, HOST, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', chunk => { output += chunk.toString(); });
child.stderr.on('data', chunk => { output += chunk.toString(); });
let browser;

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Frontend server exited: ' + output);
    try {
      if ((await fetch(baseUrl)).status === 200) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Frontend server did not become ready: ' + output);
}

async function readDrafts(page) {
  return page.evaluate(key => new Promise((resolve, reject) => {
    const request = indexedDB.open('ledger_db');
    request.onerror = () => reject(request.error || new Error('Could not open Sellify IndexedDB'));
    request.onupgradeneeded = () => {
      try { request.transaction.abort(); } catch {}
      reject(new Error('Sellify IndexedDB was not initialized by the application'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('kv')) {
        db.close();
        reject(new Error('Sellify IndexedDB key/value store is missing'));
        return;
      }
      const tx = db.transaction('kv', 'readonly');
      const get = tx.objectStore('kv').get(key);
      get.onsuccess = () => {
        const value = get.result;
        db.close();
        resolve(Array.isArray(value) ? value : []);
      };
      get.onerror = () => {
        const error = get.error || new Error('Could not read local requirement drafts');
        db.close();
        reject(error);
      };
    };
  }), requirementKey);
}

async function enterMarketplace(page) {
  const onboarding = page.locator('#onboardingModal');
  if (await onboarding.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Browse marketplace' }).click();
  } else {
    await page.evaluate(() => window.switchTab('marketplace'));
  }
  await page.locator('#tab-marketplace').waitFor({ state: 'visible', timeout: 15000 });
  // Guest-mode boot may open Settings to prompt for optional workspace setup.
  // Close that unrelated modal so it cannot block the public Marketplace journey.
  await page.getByRole('button', { name: 'Describe what you need' }).waitFor({ state: 'visible', timeout: 15000 });
  const openSettings = page.locator('#settingsModal.open');
  if (await openSettings.count()) {
    const closeSettings = openSettings.locator('button[aria-label="Close Settings"]');
    await closeSettings.waitFor({ state: 'visible', timeout: 5000 });
    // A floating mobile navigation control can overlap the modal in the
    // emulated viewport. Invoke the actual close button's DOM click handler
    // rather than letting Playwright's pointer hit-testing click the nav.
    await closeSettings.evaluate(button => button.click());
    await openSettings.waitFor({ state: 'detached', timeout: 5000 });
  }
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const pageErrors = [];
  const requirementWrites = [];
  page.on('pageerror', error => pageErrors.push(error.stack || error.message));
  page.on('request', request => {
    if (/requirement|rfq|supplier-invitation/i.test(new URL(request.url()).pathname)
      && !['GET', 'HEAD'].includes(request.method())) {
      requirementWrites.push(request.method() + ' ' + request.url());
    }
  });
  await page.addInitScript(() => {
    window.Telegram = { WebApp: {
      initData: 'marketplace-local-draft-browser-fixture',
      initDataUnsafe: { user: { id: 991177, first_name: 'Marketplace', last_name: 'Browser Test' } },
      themeParams: {}, colorScheme: 'light',
      ready() {}, expand() {}, setBackgroundColor() {}, setHeaderColor() {},
    } };
  });
  await page.route(baseUrl + '/auth/telegram', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      user: { id: 'marketplace-browser-user', displayName: 'Marketplace Browser Test' },
      memberships: [],
      challenge: { token: 'local-draft-browser-challenge' },
    }),
  }));
  await page.route(baseUrl + '/api/**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ results: [], listings: [], candidates: [] }),
  }));

  const response = await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
  assert.equal(response?.status(), 200, 'real Sellify PWA must load in the mobile-sized browser');
  await enterMarketplace(page);

  await page.getByRole('button', { name: 'Describe what you need' }).click();
  const form = page.locator('[data-requirement-form]');
  await form.waitFor({ state: 'visible' });
  await form.locator('[name="need"]').fill('200 kg washed coffee, grade 1');
  await form.locator('[name="quantity"]').fill('200 kg');
  await form.locator('[name="location"]').fill('Shakiso, Ethiopia');
  await form.locator('[name="neededBy"]').fill('2027-02-15');
  await form.locator('[name="details"]').fill('Moisture specification and export documents required.');
  await form.locator('[data-requirement-save]').click();

  await page.getByText('200 kg washed coffee, grade 1', { exact: true }).waitFor();
  let drafts = await readDrafts(page);
  assert.equal(drafts.length, 1, 'saving must commit one local draft to the actual IndexedDB store');
  assert.equal(drafts[0].quantity, '200 kg');
  assert.equal(drafts[0].location, 'Shakiso, Ethiopia');
  assert.equal(drafts[0].neededBy, '2027-02-15');
  assert.equal(drafts[0].details, 'Moisture specification and export documents required.');

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
  await enterMarketplace(page);
  await page.getByText('200 kg washed coffee, grade 1', { exact: true }).waitFor();
  drafts = await readDrafts(page);
  assert.equal(drafts.length, 1, 'draft must survive a full browser reload in IndexedDB');

  const draftCard = page.locator('.market-requirement-draft').filter({
    hasText: '200 kg washed coffee, grade 1',
  });
  await draftCard.getByRole('button', { name: 'Edit' }).click();
  await form.waitFor({ state: 'visible' });
  assert.equal(await form.locator('[name="need"]').inputValue(), '200 kg washed coffee, grade 1');
  assert.equal(await form.locator('[name="quantity"]').inputValue(), '200 kg');
  assert.equal(await form.locator('[name="location"]').inputValue(), 'Shakiso, Ethiopia');
  assert.equal(await form.locator('[name="neededBy"]').inputValue(), '2027-02-15');
  assert.equal(await form.locator('[name="details"]').inputValue(), 'Moisture specification and export documents required.');

  await form.locator('[name="details"]').fill('Updated grade and moisture specification.');
  await form.locator('[data-requirement-save]').click();
  await page.getByText('Updated grade and moisture specification.', { exact: true }).waitFor();
  drafts = await readDrafts(page);
  assert.equal(drafts.length, 1, 'editing must update rather than duplicate the local draft');
  assert.equal(drafts[0].details, 'Updated grade and moisture specification.');

  const updatedCard = page.locator('.market-requirement-draft').filter({
    hasText: '200 kg washed coffee, grade 1',
  });
  page.once('dialog', dialog => dialog.accept());
  await updatedCard.getByRole('button', { name: 'Delete' }).click();
  await page.getByText('Draft deleted from this device.').waitFor();
  drafts = await readDrafts(page);
  assert.equal(drafts.length, 0, 'deletion must commit to IndexedDB, not only remove the rendered card');

  assert.deepEqual(requirementWrites, [],
    'local requirement save/resume/delete must not submit a Requirement, RFQ or supplier invitation');
  assert.deepEqual(pageErrors, [], 'mobile-sized local draft journey must not throw uncaught browser errors');
  console.log('Marketplace local Requirement save → IndexedDB → reload → resume/edit → delete: PASS');
  console.log('Mobile viewport 390×844; no Requirement/RFQ/invitation write requests: PASS');
} catch (error) {
  console.error(error);
  if (output) console.error('Frontend server output:\n' + output);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 3000)),
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}
