import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
const challenges = new Map();
const credentials = new Map();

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

function saveChallenge(kind, challenge) {
  challenges.set(kind, { challenge, expiresAt: Date.now() + CHALLENGE_TTL_MS });
}

function findChallenge(kind) {
  const item = challenges.get(kind);
  if (!item || item.expiresAt <= Date.now()) {
    throw Object.assign(new Error('Missing or expired challenge'), { status: 400 });
  }
  return item.challenge;
}

// Called only after cryptographic verification. The synchronous compare-and-delete
// is atomic within this single-process reference adapter: one concurrent request wins.
function consumeVerifiedChallenge(kind, expectedChallenge) {
  const item = challenges.get(kind);
  if (!item || item.expiresAt <= Date.now() || item.challenge !== expectedChallenge) {
    return false;
  }
  challenges.delete(kind);
  return true;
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
      excludeCredentials: [...credentials.values()].map(item => ({
        id: item.id,
        transports: item.transports,
      })),
    });
    saveChallenge('registration', options.challenge);
    return send(res, 200, options);
  }

  if (req.method === 'POST' && url.pathname === '/api/register/verify') {
    const response = await readJSON(req);
    const expectedChallenge = findChallenge('registration');
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
      requireUserVerification: true,
    });
    if (!verification.verified || !verification.registrationInfo?.credential) {
      return send(res, 400, { error: 'Registration could not be verified' });
    }
    if (!consumeVerifiedChallenge('registration', expectedChallenge)) {
      return send(res, 409, { error: 'Challenge expired, changed, or was already consumed' });
    }
    const credential = verification.registrationInfo.credential;
    credentials.set(credential.id, {
      id: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports || [],
      userId: USER.id,
      deviceType: verification.registrationInfo.credentialDeviceType,
      backedUp: verification.registrationInfo.credentialBackedUp,
    });
    return send(res, 200, { verified: true, credentialCount: credentials.size });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/options') {
    if (credentials.size === 0) return send(res, 409, { error: 'Register the synthetic test passkey first' });
    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      allowCredentials: [...credentials.values()].map(item => ({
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
    const expectedChallenge = findChallenge('authentication');
    const credential = credentials.get(response.id);
    if (!credential || credential.userId !== USER.id) {
      return send(res, 401, { error: 'Unknown credential' });
    }
    const verification = await verifyAuthenticationResponse({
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
    if (!verification.verified) return send(res, 401, { error: 'Authentication could not be verified' });
    if (!consumeVerifiedChallenge('authentication', expectedChallenge)) {
      return send(res, 409, { error: 'Challenge expired, changed, or was already consumed' });
    }
    credential.counter = verification.authenticationInfo.newCounter;
    return send(res, 200, { authenticated: true });
  }

  return send(res, 404, { error: 'Not found' });
}

const server = createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : Number.isInteger(error.statusCode) ? error.statusCode : 400;
    send(res, status, { error: error.message || 'POC request failed' });
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`Isolated WebAuthn POC listening on http://localhost:${PORT}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
