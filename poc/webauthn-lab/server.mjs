import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWebAuthnStore } from './storage-sqlite.mjs';
import { assertWebAuthnStore } from './storage-contract.mjs';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';

if (process.env.WEBAUTHN_POC !== '1' || process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to start: this server is restricted to the isolated WebAuthn POC.');
}

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const HOST = 'localhost';
const PORT = 4173;
const RP_ID = 'localhost';
const RP_NAME = 'Sellify isolated POC';
const ORIGIN = `http://localhost:${PORT}`;
const USER = Object.freeze({
  id: 'synthetic-user-001',
  handle: Buffer.from('sellify-webauthn-poc-user-001').toString('base64url'),
  name: 'Synthetic Sellify POC User',
});
const CHALLENGE_TTL_MS = 120_000;
const store = assertWebAuthnStore(createWebAuthnStore(process.env.WEBAUTHN_DB_PATH));

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

async function readJSON(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

function extractClientChallenge(response) {
  const encoded = response?.response?.clientDataJSON;
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > 32_768 || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
    throw Object.assign(new Error('Missing or malformed WebAuthn client data'), { status: 400 });
  }
  let clientData;
  try { clientData = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid WebAuthn client data'), { status: 400 }); }
  if (!clientData || typeof clientData.challenge !== 'string' || clientData.challenge.length === 0 || clientData.challenge.length > 512) {
    throw Object.assign(new Error('Missing WebAuthn challenge'), { status: 400 });
  }
  return clientData.challenge;
}

function saveChallenge(kind, challenge) {
  store.saveChallenge(kind, challenge, Date.now() + CHALLENGE_TTL_MS);
}

function findChallenge(kind, clientChallenge) {
  const challenge = store.findChallenge(kind, clientChallenge);
  if (!challenge) {
    throw Object.assign(new Error('Missing or expired challenge'), { status: 400 });
  }
  return challenge;
}

async function route(req, res) {
  const url = new URL(req.url, ORIGIN);
  if (req.method === 'GET' && url.pathname === '/') {
    return send(res, 200, await readFile(join(ROOT, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/style.css') {
    return send(res, 200, await readFile(join(ROOT, 'style.css'), 'utf8'), 'text/css; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/client.bundle.js') {
    return send(res, 200, await readFile(join(ROOT, '.build', 'client.bundle.js'), 'utf8'), 'text/javascript; charset=utf-8');
  }

  if (req.method === 'POST' && url.pathname === '/api/register/options') {
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: RP_ID,
      userID: Buffer.from(USER.handle, 'base64url'),
      userName: USER.id,
      userDisplayName: USER.name,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'required',
      },
      excludeCredentials: store.listCredentials(USER.id).map(item => ({
        id: item.id,
        transports: item.transports,
      })),
    });
    saveChallenge('registration', options.challenge);
    return send(res, 200, options);
  }

  if (req.method === 'POST' && url.pathname === '/api/register/verify') {
    const response = await readJSON(req);
    const expectedChallenge = findChallenge('registration', extractClientChallenge(response));
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: true,
      });
    } catch {
      return send(res, 400, { error: 'Registration could not be verified' });
    }
    if (!verification.verified || !verification.registrationInfo?.credential) {
      return send(res, 400, { error: 'Registration could not be verified' });
    }
    const credential = verification.registrationInfo.credential;
    const completed = store.completeRegistration('registration', expectedChallenge, {
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports || [],
      userId: USER.id,
      deviceType: verification.registrationInfo.credentialDeviceType,
      backedUp: verification.registrationInfo.credentialBackedUp,
    });
    if (!completed) {
      return send(res, 409, { error: 'Challenge expired, changed, or was already consumed' });
    }
    return send(res, 200, { verified: true, credentialCount: store.listCredentials(USER.id).length });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/options') {
    const userCredentials = store.listCredentials(USER.id);
    if (userCredentials.length === 0) return send(res, 409, { error: 'Register the synthetic test passkey first' });
    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      allowCredentials: userCredentials.map(item => ({
        id: item.id,
        transports: item.transports,
      })),
      userVerification: 'required',
    });
    saveChallenge('authentication', options.challenge);
    return send(res, 200, options);
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/verify') {
    const response = await readJSON(req);
    const expectedChallenge = findChallenge('authentication', extractClientChallenge(response));
    const credential = store.findCredential(response.id);
    if (!credential || credential.userId !== USER.id) {
      return send(res, 401, { error: 'Unknown credential' });
    }
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        credential: {
          id: credential.id,
          publicKey: credential.publicKey,
          counter: credential.counter,
          transports: credential.transports,
        },
        requireUserVerification: true,
      });
    } catch {
      return send(res, 401, { error: 'Authentication could not be verified' });
    }
    if (!verification.verified) return send(res, 401, { error: 'Authentication could not be verified' });
    const completed = store.completeAuthentication(
      'authentication',
      expectedChallenge,
      credential.id,
      USER.id,
      credential.counter,
      verification.authenticationInfo.newCounter,
    );
    if (!completed) {
      return send(res, 409, { error: 'Challenge expired, changed, or credential state was updated concurrently' });
    }
    return send(res, 200, { verified: true, sessionCreated: false });
  }

  return send(res, 404, { error: 'Not found' });
}

const server = createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : Number.isInteger(error.statusCode) ? error.statusCode : 500;
    send(res, status, { error: status >= 500 ? 'Internal server error' : (error.message || 'POC request failed') });
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`Isolated WebAuthn POC listening on http://localhost:${PORT}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => {
    store.close();
    process.exit(0);
  }));
}
