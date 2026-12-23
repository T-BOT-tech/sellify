import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const origin = 'http://localhost:4173';
const dataDirectory = await mkdtemp(path.join(tmpdir(), 'sellify-webauthn-browser-'));
const server = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('.', import.meta.url),
  env: {
    ...process.env,
    WEBAUTHN_POC: '1',
    NODE_ENV: 'test',
    WEBAUTHN_DB_PATH: path.join(dataDirectory, 'lab.sqlite'),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput += chunk.toString(); });
server.stderr.on('data', chunk => { serverOutput += chunk.toString(); });

async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    if (server.exitCode !== null) throw new Error(`POC server exited early: ${serverOutput}`);
    try {
      const response = await fetch(origin, { cache: 'no-store' });
      if (response.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error(`POC server did not start: ${serverOutput}`);
}

let browser;
try {
  await waitForServer();
  const malformed = await fetch('http://localhost:4173/api/register/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) });
  assert.equal(malformed.status, 400, 'malformed client data must be rejected before challenge lookup');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });

  await page.goto(origin, { waitUntil: 'networkidle' });
  const headers = await page.evaluate(async () => {
    const response = await fetch('/');
    return {
      csp: response.headers.get('content-security-policy'),
      cache: response.headers.get('cache-control'),
      nosniff: response.headers.get('x-content-type-options'),
    };
  });
  assert.match(headers.csp || '', /default-src 'self'/);
  assert.equal(headers.cache, 'no-store');
  assert.equal(headers.nosniff, 'nosniff');

  await page.getByRole('button', { name: 'Register passkey' }).click();
  await page.locator('#status').filter({ hasText: 'Passkey registered successfully' }).waitFor({ timeout: 15_000 });

  let authenticationResponseHeaders;
  page.on('response', async response => {
    if (new URL(response.url()).pathname === '/api/auth/verify') {
      authenticationResponseHeaders = await response.allHeaders();
    }
  });
  await page.getByRole('button', { name: 'Verify passkey' }).click();
  await page.locator('#status').filter({ hasText: 'No Sellify session or access was created' }).waitFor({ timeout: 15_000 });
  const authenticationResult = await page.evaluate(() => window.__lastAuthenticationResult);
  assert.deepEqual(authenticationResult, { verified: true, sessionCreated: false });
  assert.equal(authenticationResponseHeaders?.['set-cookie'], undefined, 'the POC must not create an application session cookie');

  const replay = await page.evaluate(async () => {
    const response = await fetch('/api/register/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(window.__lastRegistrationResponse),
    });
    return { status: response.status, body: await response.json() };
  });
  assert.equal(replay.status, 400, 'A consumed registration challenge must not be replayable');
  assert.match(replay.body.error, /already-consumed|expired|Missing/);

  console.log('PASS: virtual-authenticator registration and authentication proof');
  console.log('PASS: authentication proof does not create a Sellify session or cookie');
  console.log('PASS: same-origin security headers and no-store responses');
  console.log('PASS: malformed WebAuthn client data rejected');
  console.log('PASS: consumed registration challenge replay rejected');
} catch (error) {
  console.error(error);
  console.error(serverOutput);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) {
    await new Promise(resolve => {
      server.once('exit', resolve);
      server.kill('SIGTERM');
    });
  }
  await rm(dataDirectory, { recursive: true, force: true });
}
