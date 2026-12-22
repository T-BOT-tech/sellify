import assert from 'node:assert/strict';
import { getOrCreateMarketplaceBuyerSession, MARKETPLACE_BUYER_SESSION_LOCK } from '../app/src/marketplace/buyer-session-lock.js';

function createSharedLockManager() {
  let tail = Promise.resolve();
  const requests = [];
  return {
    requests,
    async request(name, options, callback) {
      requests.push({ name, options });
      const previous = tail;
      let release;
      tail = new Promise(resolve => { release = resolve; });
      await previous;
      try { return await callback({ name, mode: options.mode }); }
      finally { release(); }
    },
  };
}

function createSharedStorage() {
  const values = new Map();
  return {
    async read() { await Promise.resolve(); return values.get('token') || null; },
    async write(token) { await Promise.resolve(); values.set('token', token); },
    values,
  };
}

const locks = createSharedLockManager();
const storage = createSharedStorage();
let issueCount = 0;
async function issueToken() {
  issueCount += 1;
  await new Promise(resolve => setTimeout(resolve, 10));
  const token = 'opaque-session-' + issueCount;
  await storage.write(token);
  return token;
}
const tab = () => getOrCreateMarketplaceBuyerSession({
  readToken: () => storage.read(),
  issueToken,
  locks,
});

const [tabA, tabB] = await Promise.all([tab(), tab()]);
assert.equal(tabA, tabB, 'concurrent tabs must converge on the token persisted by the lock winner');
assert.equal(issueCount, 1, 'only one guest principal/session issuance should occur');
assert.equal(locks.requests.length, 2);
assert.ok(locks.requests.every(item => item.name === MARKETPLACE_BUYER_SESSION_LOCK && item.options.mode === 'exclusive'));

const tabC = await tab();
assert.equal(tabC, tabA, 'a later tab must re-read and reuse the token after acquiring the lock');
assert.equal(issueCount, 1, 'a later tab must not issue another guest principal');

let rejectNext = true;
const rejectingLocks = {
  async request(name, options, callback) {
    if (rejectNext) {
      rejectNext = false;
      throw new Error('simulated Web Locks failure');
    }
    return callback();
  },
};
await assert.rejects(
  getOrCreateMarketplaceBuyerSession({
    readToken: async () => null,
    issueToken: async () => 'unused',
    locks: rejectingLocks,
  }),
  /simulated Web Locks failure/,
  'lock acquisition/callback failures must reject instead of leaving issuance pending',
);
const recovered = await getOrCreateMarketplaceBuyerSession({
  readToken: async () => null,
  issueToken: async () => 'recovered-token',
  locks: rejectingLocks,
});
assert.equal(recovered, 'recovered-token', 'a later attempt must work after a lock failure');

const fallbackStorage = createSharedStorage();
let fallbackIssueCount = 0;
const fallback = () => getOrCreateMarketplaceBuyerSession({
  readToken: () => fallbackStorage.read(),
  issueToken: async () => {
    fallbackIssueCount += 1;
    await fallbackStorage.write('fallback-token');
    return 'fallback-token';
  },
  locks: null,
});
assert.equal(await fallback(), 'fallback-token', 'clients without Web Locks must retain functional issuance');
assert.equal(await fallback(), 'fallback-token', 'sequential fallback calls must reuse the stored token');
assert.equal(fallbackIssueCount, 1, 'sequential fallback must not issue duplicates');

console.log('Marketplace buyer-session cross-tab Web Locks regression: PASS');
console.log('Concurrent tabs converge; later tabs reuse; lock failures recover; no-Web-Locks fallback remains functional: PASS');
