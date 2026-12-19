import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-gap1-25-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = path.join(tempDir, 'sellify.sqlite');

const store = await import('../backend/lib/store-sqlite.js');
const { registerPaymentProvider, getPaymentProvider } = await import('../backend/lib/payments/provider-registry.js');
const { PaymentCore } = await import('../backend/lib/payments/payment-core.js');
const { InvariantGate } = await import('../backend/lib/payments/invariant-gate.js');
const { PaymentDecisionEngine } = await import('../backend/lib/payments/decision-engine.js');

const providerId = 'gap1-25-contract';
const observations = [];
let statusCalls = 0;
let reconciliationCalls = 0;

registerPaymentProvider({
  id: providerId,
  name: 'GAP-1.25 local contract provider',
  capabilities: { getStatus: true, reconcile: true },
  getStatus: async ({ payment, paymentAccount }) => {
    statusCalls += 1;
    const observation = observations.shift();
    if (!observation) throw new Error('Unexpected local test adapter call');
    if (observation.throw) throw observation.throw;
    return {
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      reference: payment.externalReference,
      transactionId: 'GAP1-25-TX-' + payment.id,
      receiverAccount: paymentAccount.accountIdentifier,
      ...observation,
    };
  },
  reconcile: async ({ payment }) => {
    reconciliationCalls += 1;
    return {
      status: 'UNAVAILABLE',
      matched: null,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      externalReference: payment.externalReference,
      providerTransactionId: 'GAP1-25-REC-' + payment.id,
      observedAt: new Date().toISOString(),
    };
  },
}, { replace: true });

function core() {
  return new PaymentCore({
    store: {
      getPayment: store.getPayment,
      getPaymentIntent: store.getPaymentIntent,
      listPaymentAccounts: store.listPaymentAccounts,
      insertPaymentEvidence: store.insertPaymentEvidence,
      insertPaymentVerification: store.insertPaymentVerification,
      insertPaymentDecision: store.insertPaymentDecision,
      commitPaymentDecision: store.commitPaymentDecision,
      recordPaymentReconciliation: store.recordPaymentReconciliation,
      listPaymentReconciliations: store.listPaymentReconciliations,
      beginPaymentStatusQuery: store.beginPaymentStatusQuery,
      markPaymentStatusQueryProviderStarted: store.markPaymentStatusQueryProviderStarted,
      completePaymentStatusQuery: store.completePaymentStatusQuery,
      getPaymentIdempotency: store.getPaymentIdempotency,
      listPaymentEvidence: store.listPaymentEvidence,
      listPaymentVerifications: store.listPaymentVerifications,
      listPaymentDecisions: store.listPaymentDecisions,
    },
    providerRegistry: { getPaymentProvider },
    invariantGate: new InvariantGate(),
    decisionEngine: new PaymentDecisionEngine(),
  });
}

async function setup() {
  const user = await store.getOrCreateUserByTelegram(
    'gap1-25-user-' + crypto.randomUUID(),
    'GAP-1.25 contract test',
  );
  const tenant = await store.createTenantForUser({
    userId: user.id,
    sellerName: 'GAP-1.25 Contract Store',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const account = await store.createPaymentAccount(tenant.chatId, {
    providerId,
    accountIdentifier: 'GAP1-25-ACCOUNT',
  });
  const created = await store.createPaymentWithIntent(tenant.chatId, {
    paymentAccountId: account.id,
    providerId,
    channel: 'api',
    amountMinor: 12500,
    currency: 'ETB',
    externalReference: 'GAP1-25-REF-' + crypto.randomUUID(),
    idempotencyKey: 'GAP1-25-CREATE-' + crypto.randomUUID(),
  });
  return { chatId: tenant.chatId, payment: created.payment };
}

test('GAP-1.25 exact status-query replay reuses the persisted observation without another adapter call', async () => {
  const base = await setup();
  observations.push({
    status: 'COMPLETED',
    observedAt: new Date().toISOString(),
  });
  const command = {
    chatId: base.chatId,
    paymentId: base.payment.id,
    idempotencyKey: 'GAP1-25-EXACT-REPLAY-' + base.payment.id,
  };
  const paymentCore = core();
  const first = await paymentCore.queryStatus(command);
  const callsAfterFirst = statusCalls;
  const replay = await paymentCore.queryStatus({ ...command });

  assert.equal(first.status, 'MATCH');
  assert.equal(replay.status, first.status);
  assert.equal(replay.payment.state, first.payment.state);
  assert.equal(statusCalls, callsAfterFirst, 'exact replay must not re-contact the provider');
  assert.equal((await store.listPaymentLedger(base.chatId, base.payment.id)).length, 2);
});

test('GAP-1.25 older duplicate success observation cannot add a second financial transition', async () => {
  const base = await setup();
  const now = Date.now();
  observations.push(
    { status: 'COMPLETED', observedAt: new Date(now).toISOString() },
    { status: 'COMPLETED', observedAt: new Date(now - 30_000).toISOString() },
  );
  const paymentCore = core();
  const first = await paymentCore.queryStatus({
    chatId: base.chatId,
    paymentId: base.payment.id,
    idempotencyKey: 'GAP1-25-ORDER-FIRST-' + base.payment.id,
  });
  const ledgerAfterFirst = await store.listPaymentLedger(base.chatId, base.payment.id);
  const older = await paymentCore.queryStatus({
    chatId: base.chatId,
    paymentId: base.payment.id,
    idempotencyKey: 'GAP1-25-ORDER-OLDER-' + base.payment.id,
  });
  const ledgerAfterOlder = await store.listPaymentLedger(base.chatId, base.payment.id);

  assert.equal(first.status, 'MATCH');
  assert.equal(older.status, 'MATCH');
  assert.equal(older.payment.state, 'VERIFIED');
  assert.equal(ledgerAfterFirst.length, 2);
  assert.equal(ledgerAfterOlder.length, 2,
    'an older duplicate observation must not append another financial transition');
});

test('GAP-1.25 UNKNOWN and UNAVAILABLE status observations preserve Payment state and ledger', async () => {
  const base = await setup();
  observations.push(
    { status: 'PENDING', observedAt: new Date().toISOString() },
    { status: 'UNAVAILABLE', transactionId: 'GAP1-25-TX-UNKNOWN-' + base.payment.id, observedAt: new Date().toISOString() },
  );
  const paymentCore = core();

  for (const label of ['UNKNOWN', 'UNAVAILABLE']) {
    const result = await paymentCore.queryStatus({
      chatId: base.chatId,
      paymentId: base.payment.id,
      idempotencyKey: 'GAP1-25-' + label + '-' + base.payment.id,
    });
    assert.equal(result.status, 'UNKNOWN');
    assert.equal(result.payment.state, 'UNPAID');
    assert.equal((await store.getPayment(base.chatId, base.payment.id)).state, 'UNPAID');
    assert.equal((await store.listPaymentLedger(base.chatId, base.payment.id)).length, 1);
  }
  assert.equal(statusCalls >= 2, true);
});

test('GAP-1.25 UNKNOWN/UNAVAILABLE after verified success cannot regress Payment or ledger', async () => {
  const base = await setup();
  observations.push(
    { status: 'COMPLETED', observedAt: new Date().toISOString() },
    { status: 'UNAVAILABLE', observedAt: new Date().toISOString() },
  );
  const paymentCore = core();
  const verified = await paymentCore.queryStatus({
    chatId: base.chatId,
    paymentId: base.payment.id,
    idempotencyKey: 'GAP1-25-VERIFY-' + base.payment.id,
  });
  const unknown = await paymentCore.queryStatus({
    chatId: base.chatId,
    paymentId: base.payment.id,
    idempotencyKey: 'GAP1-25-UNAVAILABLE-AFTER-VERIFY-' + base.payment.id,
  });

  assert.equal(verified.payment.state, 'VERIFIED');
  assert.equal(unknown.status, 'UNKNOWN');
  assert.equal(unknown.payment.state, 'VERIFIED');
  assert.equal((await store.getPayment(base.chatId, base.payment.id)).state, 'VERIFIED');
  assert.equal((await store.listPaymentLedger(base.chatId, base.payment.id)).length, 2);
});

test('GAP-1.25 UNAVAILABLE reconciliation remains pending evidence and never mutates Payment or ledger', async () => {
  const base = await setup();
  const result = await core().reconcile({
    chatId: base.chatId,
    paymentId: base.payment.id,
  });

  assert.equal(result.supported, true);
  assert.equal(result.status, 'pending');
  assert.equal(result.ledgerMutated, false);
  assert.equal(result.payment.state, 'UNPAID');
  assert.equal((await store.getPayment(base.chatId, base.payment.id)).state, 'UNPAID');
  assert.equal((await store.listPaymentLedger(base.chatId, base.payment.id)).length, 1);
  assert.equal((await store.listPaymentReconciliations(base.chatId, base.payment.id)).length, 1);
  assert.equal(reconciliationCalls, 1);
});

test.after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});
