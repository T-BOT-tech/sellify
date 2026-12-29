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
  await page.getByRole('button', { name: 'Describe what you need' }).waitFor({ state: 'visible', timeout: 15000 });
  // The app may schedule its first-run Settings prompt after the initial
  // Marketplace render. Observe that delayed startup outcome before trying
  // to click through the public buyer journey.
  const settingsModal = page.locator('#settingsModal.open');
  await settingsModal.waitFor({ state: 'visible', timeout: 750 }).catch(() => {});
  if (await settingsModal.count()) {
    const closeSettings = settingsModal.locator('button[aria-label="Close Settings"]');
    await closeSettings.evaluate(button => button.click());
    await settingsModal.waitFor({ state: 'detached', timeout: 5000 });
  }
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    // Keep the 390×844 touch viewport, but avoid Chromium's mobile-emulation
    // visualViewport offset that makes Playwright's pointer coordinates diverge
    // from the page layout viewport after scrolling.
    isMobile: false,
    hasTouch: true,
    // The app registers a service worker; block it so Playwright route fixtures
    // can intercept API fetches instead of receiving the dev server's API-disabled 404.
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const pageErrors = [];
  const requirementWrites = [];
  const discoveryRequests = [];
  const apiTraffic = [];
  page.on('pageerror', error => pageErrors.push(error.stack || error.message));
  page.on('request', request => {
    if (new URL(request.url()).pathname.includes('/api/')) {
      apiTraffic.push({ event: 'request', method: request.method(), url: request.url() });
    }
    if (/requirement|rfq|supplier-invitation/i.test(new URL(request.url()).pathname)
      && !['GET', 'HEAD'].includes(request.method())) {
      requirementWrites.push(request.method() + ' ' + request.url());
    }
  });
  // Exercise the public browser/web experience, not Telegram's silent-auth
  // branch. A public Marketplace visitor must be able to browse and prepare
  // a local Requirement without a Telegram identity or tenant session.
  // The app may use a configured sync origin rather than the local dev-server origin.
  // Intercept API paths across origins so this browser test remains hermetic.
  await page.route('**/api/**', route => {
    const requestUrl = new URL(route.request().url());
    const normalizedPath = requestUrl.pathname.replace(/\/+$/, '');
    if (normalizedPath.endsWith('/api/discovery')) {
      discoveryRequests.push({
        method: route.request().method(),
        providers: requestUrl.searchParams.get('providers'),
        search: requestUrl.searchParams.get('search'),
        limit: requestUrl.searchParams.get('limit'),
      });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          candidates: [{
            entityType: 'supplier',
            source: 'supplier-network.public',
            profile: {
              displayName: 'Public Coffee Supplier Test',
              description: 'Published supplier profile for browser journey verification.',
            },
            catalog: [{ productName: 'Washed Coffee Grade 1', indicativePriceMinor: 12500, currency: 'ETB', leadTimeDays: 10 }],
            capabilities: [{ name: 'Bulk coffee supply' }],
            serviceAreas: [{ displayName: 'Shakiso, Ethiopia', scopeType: 'CITY' }],
            capacitySignals: [{
              subjectType: 'PRODUCT',
              subjectName: 'Washed Coffee Grade 1',
              quantity: 500,
              unit: 'kg',
              periodType: 'RANGE',
              periodStart: '2027-01-01',
              periodEnd: '2027-03-31',
              availability: 'AVAILABLE',
              quality: 'SELF_REPORTED',
              commitment: false,
            }],
            qualificationEvidence: [{
              qualificationType: 'FOOD_SAFETY',
              title: 'Food safety certificate',
              issuer: 'Regional Standards Authority',
              status: 'VERIFIED',
              validFrom: '2026-01-01',
              validUntil: '2027-12-31',
              verifiedAt: '2026-12-01T10:00:00.000Z',
            }],
          }],
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ results: [], listings: [], candidates: [] }),
    });
  });

  const response = await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
  assert.equal(response?.status(), 200, 'real Sellify PWA must load in the mobile-sized browser');
  await enterMarketplace(page);

  const openRequirement = page.getByRole('button', { name: 'Describe what you need' });
  await openRequirement.evaluate(button => button.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const tapGeometry = await page.evaluate(() => {
    const target = document.querySelector('[data-requirement-action="open"]');
    const nav = document.querySelector('#navAdd');
    const rect = element => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, top: r.top, bottom: r.bottom };
    };
    const t = rect(target);
    const hit = t ? document.elementFromPoint(t.x + t.width / 2, t.y + t.height / 2) : null;
    return { viewport: { width: innerWidth, height: innerHeight }, target: t, navAdd: rect(nav), tabbar: rect(document.querySelector('nav.tabbar')), hitTarget: hit?.outerHTML?.slice(0, 240) || null };
  });
  const playwrightBox = await openRequirement.boundingBox();
  const extendedHitTest = await page.evaluate(box => {
    const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
    const describe = element => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        tag: element.tagName,
        id: element.id || null,
        className: typeof element.className === 'string' ? element.className : null,
        rect: { x: r.x, y: r.y, width: r.width, height: r.height, top: r.top, bottom: r.bottom },
        position: style.position,
        zIndex: style.zIndex,
        display: style.display,
        visibility: style.visibility,
        pointerEvents: style.pointerEvents,
        transform: style.transform,
      };
    };
    const backdrops = [...document.querySelectorAll('.modal-backdrop, .img-modal-backdrop')]
      .map(describe);
    const topAtPlaywrightPoint = point
      ? document.elementsFromPoint(point.x, point.y).slice(0, 8).map(describe)
      : [];
    return {
      inner: { width: innerWidth, height: innerHeight, scrollX, scrollY },
      visualViewport: window.visualViewport ? {
        width: visualViewport.width, height: visualViewport.height,
        offsetLeft: visualViewport.offsetLeft, offsetTop: visualViewport.offsetTop,
        pageLeft: visualViewport.pageLeft, pageTop: visualViewport.pageTop,
        scale: visualViewport.scale,
      } : null,
      playwrightPoint: point,
      topAtPlaywrightPoint,
      backdrops,
      scrollingElement: {
        tag: document.scrollingElement?.tagName,
        scrollTop: document.scrollingElement?.scrollTop,
        clientHeight: document.scrollingElement?.clientHeight,
        scrollHeight: document.scrollingElement?.scrollHeight,
      },
    };
  }, playwrightBox);
  console.log('Requirement CTA mobile hit-test geometry:', JSON.stringify(tapGeometry));
  console.log('Requirement CTA Playwright-coordinate diagnostics:', JSON.stringify({
    playwrightBox,
    extendedHitTest,
  }));
  await page.screenshot({ path: 'marketplace-requirement-before-click.png', fullPage: true });
  await openRequirement.click();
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
  const discoveryResponsePromise = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname.replace(/\/+$/, '').endsWith('/api/discovery');
  }, { timeout: 10000 });
  await draftCard.getByRole('button', { name: 'Find public suppliers' }).click();
  let discoveryResponse;
  try {
    discoveryResponse = await discoveryResponsePromise;
    apiTraffic.push({ event: 'response', status: discoveryResponse.status(), url: discoveryResponse.url() });
    console.log('Requirement discovery HTTP response:', JSON.stringify({ status: discoveryResponse.status(), url: discoveryResponse.url(), body: await discoveryResponse.json().catch(() => null) }));
  } catch (error) {
    console.error('Requirement discovery request diagnostics:', JSON.stringify({ discoveryRequests, apiTraffic, pageErrors, currentUrl: page.url() }));
    throw error;
  }
  assert.equal(discoveryResponse.status(), 200, 'public discovery request must receive the test fixture response');
  const supplierResults = page.locator('.market-requirement-supplier-results');
  await supplierResults.getByText('Public Coffee Supplier Test', { exact: true }).waitFor();
  const productNameMatches = supplierResults.getByText('Washed Coffee Grade 1', { exact: true });
  await productNameMatches.first().waitFor();
  assert.equal(await productNameMatches.count(), 2,
    'the public product name should appear in both catalog and linked capacity evidence');
  await supplierResults.getByText('Bulk coffee supply', { exact: false }).waitFor();
  await supplierResults.getByText('Supplier-published service-area descriptors: Shakiso, Ethiopia · CITY', { exact: true }).waitFor();
  await supplierResults.getByText('Scope and any radius are supplier-declared; geographic boundaries and delivery coverage are not independently verified.', { exact: true }).waitFor();
  await supplierResults.getByText('Published catalog terms', { exact: true }).waitFor();
  await supplierResults.getByText('Indicative price:', { exact: false }).waitFor();
  await supplierResults.getByText('Lead time: 10 days', { exact: false }).waitFor();
  await supplierResults.getByText('Published capacity declarations', { exact: true }).waitFor();
  await supplierResults.getByText('500 kg', { exact: false }).waitFor();
  await supplierResults.getByText('Supplier-declared available', { exact: false }).waitFor();
  await supplierResults.getByText('not verified availability or a supply commitment', { exact: false }).waitFor();
  await supplierResults.getByText('Public qualification evidence', { exact: true }).waitFor();
  await supplierResults.getByText('Regional Standards Authority', { exact: false }).waitFor();
  await supplierResults.getByText('Network/relationship trust evidence is not exposed in this public view.', { exact: true }).waitFor();
  await supplierResults.getByText('This is not a quote, availability check or supply commitment.', { exact: false }).waitFor();
  const requirementDiscoveryRequests = discoveryRequests.filter(request =>
    request.search === '200 kg washed coffee, grade 1'
  );
  assert.deepEqual(requirementDiscoveryRequests, [{
    method: 'GET',
    providers: 'commerce.marketplace,commerce.organization,supplier-network.public',
    search: '200 kg washed coffee, grade 1',
    limit: '30',
  }], 'Find public suppliers must issue exactly one explicit public-only discovery GET with the saved requirement description');
  assert.ok(discoveryRequests.every(request =>
    request.providers === 'commerce.marketplace,commerce.organization,supplier-network.public'
  ), 'all discovery requests in the public browser journey must use the public-only provider allowlist');
  await draftCard.getByRole('button', { name: 'Edit' }).click();
  await form.waitFor({ state: 'visible' });
  assert.equal(await form.locator('[name="need"]').inputValue(), '200 kg washed coffee, grade 1');
  assert.equal(await form.locator('[name="quantity"]').inputValue(), '200 kg');
  assert.equal(await form.locator('[name="location"]').inputValue(), 'Shakiso, Ethiopia');
  assert.equal(await form.locator('[name="neededBy"]').inputValue(), '2027-02-15');
  assert.equal(await form.locator('[name="details"]').inputValue(), 'Moisture specification and export documents required.');

  await form.locator('[name="details"]').fill('Updated grade and moisture specification.');
  await form.locator('[data-requirement-save]').click();
  await page.getByText('Draft saved on this device. It has not been sent to anyone.', { exact: true }).waitFor();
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
  console.log('Marketplace local Requirement save → IndexedDB → reload → public supplier discovery → resume/edit → delete: PASS');
  console.log('Public supplier browser results; explicit public-only GET; no Requirement/RFQ/invitation writes; mobile viewport 390×844: PASS');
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
