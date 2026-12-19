import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-gap1-15-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = path.join(tempDir, 'sellify.sqlite');

const store = await import('../backend/lib/store-sqlite.js');
const { PaymentCore } = await import('../backend/lib/payments/payment-core.js');

function core() {
  return new PaymentCore({
    store: {
      getPayment: store.getPayment,
      getPaymentSettlementByIdempotencyKey: store.getPaymentSettlementByIdempotencyKey,
      createPaymentSettlement: store.createPaymentSettlement,
      finalizePaymentSettlement: store.finalizePaymentSettlement,
      listPaymentSettlements: store.listPaymentSettlements,
    },
  });
}

async function setup() {
  const user = await store.getOrCreateUserByTelegram(`gap1-15-user-${crypto.randomUUID()}`, 'GAP1.15 Test User');
  const tenant = await store.createTenantForUser({
    userId: user.id, sellerName: 'GAP1.15 Test Store', businessType: 'retail',
    country: 'ET', currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });
  const account = await store.createPaymentAccount(tenant.chatId, {
    providerId: 'manual', accountIdentifier: `GAP1.15-${crypto.randomUUID()}`,
  });
  const result = await store.createPaymentWithIntent(tenant.chatId, {
    paymentAccountId: account.id, providerId: 'manual', channel: 'api',
    amountMinor: 10000, currency: 'ETB',
    externalReference: `GAP1.15-${crypto.randomUUID()}`,
    idempotencyKey: `gap1-15-create-${crypto.randomUUID()}`,
  });
  const intent = await store.getPaymentIntent(tenant.chatId, result.payment.paymentIntentId);
  const reference = `GAP1.15-REF-${result.payment.id}`;
  const transactionId = `GAP1.15-TX-${result.payment.id}`;
  const evidenceResult = await store.insertPaymentEvidence(tenant.chatId, {
    paymentId: result.payment.id,
    paymentIntentId: intent.id,
    providerId: 'manual',
    channel: 'api',
    evidenceType: 'PROVIDER_STATUS',
    externalReference: reference,
    providerTransactionId: transactionId,
    rawPayload: { status: 'COMPLETED', amountMinor: result.payment.amountMinor, currency: result.payment.currency, receiverAccount: account.accountIdentifier, reference, transactionId },
    normalizedPayload: { result: 'MATCH', observedAmountMinor: result.payment.amountMinor, observedCurrency: result.payment.currency, observedReceiverAccount: account.accountIdentifier, observedReference: reference, observedTransactionId: transactionId },
    source: 'gap1-15-test',
  });
  const evidence = evidenceResult.evidence;
  const verificationResult = await store.insertPaymentVerification(tenant.chatId, {
    paymentId: result.payment.id,
    paymentIntentId: intent.id,
    evidenceId: evidence.id,
    providerId: 'manual',
    result: 'MATCH',
    observedAmountMinor: result.payment.amountMinor,
    observedCurrency: result.payment.currency,
    observedReceiverAccount: account.accountIdentifier,
    observedReference: reference,
    observedTransactionId: transactionId,
    observedAt: new Date().toISOString(),
    reasonCodes: [],
    rawResult: { status: 'COMPLETED' },
    verifier: 'payment-core.gap-1.15-test',
    verifierVersion: '1',
  });
  await store.commitPaymentDecision(tenant.chatId, {
    paymentId: result.payment.id,
    expectedState: 'UNPAID',
    targetState: 'VERIFIED',
    idempotencyKey: `gap1-15-verify-${crypto.randomUUID()}`,
    verification: {
      ...verificationResult.verification,
      evidenceId: evidence.id,
      paymentIntentId: intent.id,
      providerId: 'manual',
      result: 'MATCH',
    },
    decision: { decision: 'ACCEPT', targetState: 'VERIFIED', reasonCodes: [], invariantResults: { passed: true },
      decisionSource: 'PAYMENT_CORE', entryType: 'VERIFIED' },
  });
  return { chatId: tenant.chatId, paymentId: result.payment.id };
}

test('GAP-1.15 settlement captures gross, provider fee, Sellify fee and net without changing payment confirmation', async () => {
  const base = await setup();
  const pc = core();

  const settlementActor = { userId: 'gap1-15-settlement-actor', deviceId: 'gap1-15-settlement-device' };
  const created = await pc.createSettlement({
    ...base,
    idempotencyKey: 'settlement-1',
    grossAmountMinor: 10000,
    providerFeeMinor: 250,
    sellifyFeeMinor: 350,
    currency: 'ETB',
    reason: 'Provider settlement batch',
    actor: settlementActor,
  });
  assert.equal(created.settlement.status, 'PENDING');
  assert.equal(created.settlement.grossAmountMinor, 10000);
  assert.equal(created.settlement.providerFeeMinor, 250);
  assert.equal(created.settlement.sellifyFeeMinor, 350);
  assert.equal(created.settlement.netAmountMinor, 9400);
  assert.equal((await store.getPayment(base.chatId, base.paymentId)).state, 'VERIFIED');

  const db = store.getDatabaseForTests();
  const settlementRequestedAudit = db.prepare(`
    SELECT action, entity_type, entity_id, actor_id, device_id, organization_id, metadata_json, lineage_type, lineage_id
    FROM audit_events WHERE action = 'payment.settlement.requested' AND entity_id = ?
    ORDER BY id DESC LIMIT 1
  `).get(created.settlement.id);
  assert.ok(settlementRequestedAudit, 'settlement request must emit an audit event');
  assert.equal(settlementRequestedAudit.entity_type, 'payment_settlement',
    'settlement request audit must use the canonical settlement entity type');
  assert.equal(settlementRequestedAudit.entity_id, created.settlement.id);
  assert.equal(settlementRequestedAudit.lineage_type, 'payment_settlement');
  assert.equal(settlementRequestedAudit.lineage_id, created.settlement.id);
  assert.equal(settlementRequestedAudit.actor_id, settlementActor.userId);
  assert.equal(settlementRequestedAudit.device_id, settlementActor.deviceId);
  assert.equal(JSON.parse(settlementRequestedAudit.metadata_json).settlementId, created.settlement.id);

  const duplicate = await pc.createSettlement({
    ...base, idempotencyKey: 'settlement-1',
    grossAmountMinor: 10000, providerFeeMinor: 250, sellifyFeeMinor: 350, currency: 'ETB',
  });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.settlement.id, created.settlement.id);

  const settled = await pc.finalizeSettlement({
    ...base,
    settlementId: created.settlement.id,
    status: 'SETTLED',
    settlementReference: 'SETTLEMENT-BATCH-001',
    providerSettlementReference: 'PROVIDER-BATCH-001',
    reason: 'Settlement confirmed',
    actor: settlementActor,
  });
  assert.equal(settled.settlement.status, 'SETTLED');
  assert.equal(settled.financialEffect, false);
  assert.equal(settled.paymentStateMutated, false);
  const settlementFinalizedAudit = db.prepare(`
    SELECT action, entity_type, entity_id, actor_id, device_id, metadata_json, lineage_type, lineage_id
    FROM audit_events WHERE action = 'payment.settlement.settled' AND entity_id = ?
    ORDER BY id DESC LIMIT 1
  `).get(created.settlement.id);
  assert.ok(settlementFinalizedAudit, 'settlement finalization must emit an audit event');
  assert.equal(settlementFinalizedAudit.entity_type, 'payment_settlement');
  assert.equal(settlementFinalizedAudit.entity_id, created.settlement.id);
  assert.equal(settlementFinalizedAudit.lineage_type, 'payment_settlement');
  assert.equal(settlementFinalizedAudit.lineage_id, created.settlement.id);
  assert.equal(settlementFinalizedAudit.actor_id, settlementActor.userId);
  assert.equal(settlementFinalizedAudit.device_id, settlementActor.deviceId);
  assert.equal(JSON.parse(settlementFinalizedAudit.metadata_json).settlementId, created.settlement.id);

  const history = await pc.listSettlements({ ...base });
  assert.equal(history.settlements.length, 1);

  const ledger = await store.listPaymentLedger(base.chatId, base.paymentId);
  assert.deepEqual(ledger.map(x => x.entryType), ['CREATED', 'VERIFIED']);
});

test('GAP-1.15 settlement request and audit event commit atomically', async () => {
  const base = await setup();
  const db = store.getDatabaseForTests();
  const idempotencyKey = 'settlement-audit-atomicity';
  db.exec(`
    CREATE TRIGGER fail_payment_settlement_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'payment.settlement.requested'
    BEGIN
      SELECT RAISE(ABORT, 'forced payment settlement audit failure');
    END;
  `);
  try {
    await assert.rejects(
      () => store.createPaymentSettlement(base.chatId, {
        paymentId: base.paymentId,
        idempotencyKey,
        grossAmountMinor: 10000,
        providerFeeMinor: 0,
        sellifyFeeMinor: 0,
        currency: 'ETB',
        reason: 'Atomicity regression',
      }, { userId: 'settlement-atomic-actor' }),
      /forced payment settlement audit failure/
    );
    const persisted = await store.getPaymentSettlementByIdempotencyKey(base.chatId, idempotencyKey);
    assert.equal(persisted, null,
      'a failed settlement audit must roll back the payment_settlements insert');
  } finally {
    db.exec('DROP TRIGGER IF EXISTS fail_payment_settlement_audit');
  }
});

test('GAP-1.15 prevents invalid fees and settlement gross above payment', async () => {
  const base = await setup();
  const pc = core();

  await assert.rejects(() => pc.createSettlement({
    ...base, idempotencyKey: 'bad-fee', grossAmountMinor: 10000,
    providerFeeMinor: 6000, sellifyFeeMinor: 5000, currency: 'ETB',
  }), /Invalid settlement amount or fee model/);

  await assert.rejects(() => pc.createSettlement({
    ...base, idempotencyKey: 'bad-gross', grossAmountMinor: 10001,
    providerFeeMinor: 0, sellifyFeeMinor: 0, currency: 'ETB',
  }), /Settlement gross cannot exceed payment amount/);
});


test('GAP-1.15 settlement money remains integer minor units with exact fee reconciliation', async () => {
  const base = await setup();
  const pc = core();
  const created = await pc.createSettlement({
    ...base,
    idempotencyKey: 'settlement-minor-unit-exact',
    grossAmountMinor: 10001,
    providerFeeMinor: 251,
    sellifyFeeMinor: 351,
    currency: 'ETB',
  });
  const settlement = created.settlement;
  assert.equal(settlement.grossAmountMinor, 10001);
  assert.equal(settlement.providerFeeMinor, 251);
  assert.equal(settlement.sellifyFeeMinor, 351);
  assert.equal(settlement.netAmountMinor, 9399);
  assert.ok([
    settlement.grossAmountMinor,
    settlement.providerFeeMinor,
    settlement.sellifyFeeMinor,
    settlement.netAmountMinor,
  ].every(Number.isInteger));
  assert.equal(
    settlement.grossAmountMinor,
    settlement.providerFeeMinor + settlement.sellifyFeeMinor + settlement.netAmountMinor,
  );

  await assert.rejects(() => pc.createSettlement({
    ...base,
    idempotencyKey: 'settlement-fractional-minor-unit',
    grossAmountMinor: 10000.5,
    providerFeeMinor: 250,
    sellifyFeeMinor: 350,
    currency: 'ETB',
  }), error => error?.code === 'INVALID_SETTLEMENT_AMOUNTS');
});

test('GAP-1.15 dispute hold and reversal retain append-only audit lineage without financial effects', async () => {
  const base = await setup();
  const pc = core();
  const db = store.getDatabaseForTests();
  const beforePayment = await store.getPayment(base.chatId, base.paymentId);
  const beforeLedger = await store.listPaymentLedger(base.chatId, base.paymentId);
  const created = await pc.createSettlement({
    ...base,
    idempotencyKey: 'settlement-dispute-reversal-lineage',
    grossAmountMinor: 10000,
    providerFeeMinor: 250,
    sellifyFeeMinor: 350,
    currency: 'ETB',
    reason: 'Settlement awaiting operational review',
  });

  const held = await pc.finalizeSettlement({
    ...base,
    settlementId: created.settlement.id,
    status: 'HELD',
    reason: 'Dispute hold: beneficiary amount requires review',
    actor: { userId: 'gap1-15-dispute-reviewer' },
  });
  assert.equal(held.settlement.status, 'HELD');
  assert.equal(held.financialEffect, false);
  assert.equal(held.paymentStateMutated, false);

  await assert.rejects(() => pc.finalizeSettlement({
    ...base,
    settlementId: created.settlement.id,
    status: 'DISPUTED',
    reason: 'Dispute is an evidence/review condition, not a persisted settlement status',
  }), error => error?.code === 'INVALID_SETTLEMENT_STATUS');

  const reversed = await pc.finalizeSettlement({
    ...base,
    settlementId: created.settlement.id,
    status: 'REVERSED',
    reason: 'Internal settlement allocation reversed after review',
    actor: { userId: 'gap1-15-reversal-reviewer' },
  });
  assert.equal(reversed.settlement.status, 'REVERSED');
  assert.equal(reversed.financialEffect, false);
  assert.equal(reversed.paymentStateMutated, false);

  const events = db.prepare(`
    SELECT id, action, entity_type, entity_id, metadata_json
    FROM audit_events
    WHERE entity_type = 'payment_settlement' AND entity_id = ?
    ORDER BY id ASC
  `).all(created.settlement.id);
  assert.deepEqual(events.map(event => event.action), [
    'payment.settlement.requested',
    'payment.settlement.held',
    'payment.settlement.reversed',
  ]);
  assert.ok(events.every(event => event.entity_id === created.settlement.id));
  assert.ok(events.every(event => event.entity_type === 'payment_settlement'));

  assert.throws(() => db.prepare('UPDATE audit_events SET action = ? WHERE id = ?')
    .run('payment.settlement.dispute.rewritten', events[1].id), /append-only/);
  assert.throws(() => db.prepare('DELETE FROM audit_events WHERE id = ?')
    .run(events[1].id), /append-only/);

  const afterPayment = await store.getPayment(base.chatId, base.paymentId);
  const afterLedger = await store.listPaymentLedger(base.chatId, base.paymentId);
  assert.equal(afterPayment.state, beforePayment.state);
  assert.deepEqual(afterLedger, beforeLedger);
  assert.equal((await store.listPaymentSettlements(base.chatId, base.paymentId)).length, 1);
});

test.after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});
