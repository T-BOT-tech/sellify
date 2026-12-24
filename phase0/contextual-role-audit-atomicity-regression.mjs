import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-contextual-role-audit-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = path.join(tempDir, 'sellify.sqlite');

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const suffix = String(Date.now());
  const owner = await store.getOrCreateUserByTelegram(
    `contextual-role-owner-${suffix}`, 'Contextual Role Owner',
  );
  const tenant = await store.createTenantForUser({
    userId: owner.id,
    sellerName: 'Contextual Role Audit Test',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const manager = await store.getOrCreateUserByTelegram(
    `contextual-role-manager-${suffix}`, 'Contextual Role Manager',
  );
  await store.ensureMembership(manager.id, tenant.chatId, 'manager');

  const db = store.getDatabaseForTests();
  const roleId = 'marketplace_seller_admin';
  const membershipId = tenant.membership.id;
  const countAudit = action => Number(db.prepare(
    'SELECT COUNT(*) AS count FROM audit_events WHERE chat_id = ? AND action = ?',
  ).get(tenant.chatId, action).count);
  const assignmentRow = () => db.prepare(`
    SELECT id, status, revoked_at
      FROM membership_roles
     WHERE membership_id = ? AND role_id = ?
       AND scope_type = 'ORGANIZATION' AND scope_id IS NULL
  `).get(membershipId, roleId);

  // Keep the current owner/manager delegation behavior unchanged in this
  // atomicity-only change: a manager can still use the existing command.
  db.exec(`
    CREATE TRIGGER fail_contextual_role_assignment_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'membership.contextual_role.assigned'
    BEGIN
      SELECT RAISE(ABORT, 'forced contextual role assignment audit failure');
    END;
  `);
  const assignedAuditBefore = countAudit('membership.contextual_role.assigned');
  await assert.rejects(
    store.assignMembershipContextualRole({
      actorUserId: manager.id,
      chatId: tenant.chatId,
      membershipId,
      role: roleId,
    }),
    error => String(error?.message || '').includes('forced contextual role assignment audit failure'),
    'an audit insert failure must reject the assignment command',
  );
  assert.equal(assignmentRow(), undefined,
    'failed assignment audit must roll back the membership_roles insert');
  assert.equal(countAudit('membership.contextual_role.assigned'), assignedAuditBefore,
    'failed assignment must not append an audit event');
  db.exec('DROP TRIGGER fail_contextual_role_assignment_audit');

  const assigned = await store.assignMembershipContextualRole({
    actorUserId: manager.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(assigned.status, 'active');
  assert.equal(assigned.changed, true);
  assert.equal(assignmentRow()?.status, 'active');
  assert.equal(countAudit('membership.contextual_role.assigned'), assignedAuditBefore + 1);

  const assignmentReplay = await store.assignMembershipContextualRole({
    actorUserId: manager.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(assignmentReplay.changed, false,
    'reassigning an active contextual role remains idempotent');
  assert.equal(countAudit('membership.contextual_role.assigned'), assignedAuditBefore + 1,
    'idempotent assignment must not append a duplicate audit event');

  db.exec(`
    CREATE TRIGGER fail_contextual_role_revocation_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'membership.contextual_role.revoked'
    BEGIN
      SELECT RAISE(ABORT, 'forced contextual role revocation audit failure');
    END;
  `);
  const revokedAuditBefore = countAudit('membership.contextual_role.revoked');
  await assert.rejects(
    store.revokeMembershipContextualRole({
      actorUserId: manager.id,
      chatId: tenant.chatId,
      membershipId,
      role: roleId,
    }),
    error => String(error?.message || '').includes('forced contextual role revocation audit failure'),
    'an audit insert failure must reject the revocation command',
  );
  assert.equal(assignmentRow()?.status, 'active',
    'failed revocation audit must roll back the membership_roles status change');
  assert.equal(assignmentRow()?.revoked_at, null,
    'failed revocation audit must roll back revoked_at');
  assert.equal(countAudit('membership.contextual_role.revoked'), revokedAuditBefore,
    'failed revocation must not append an audit event');
  db.exec('DROP TRIGGER fail_contextual_role_revocation_audit');

  const revoked = await store.revokeMembershipContextualRole({
    actorUserId: manager.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(revoked.revoked, true);
  assert.equal(assignmentRow()?.status, 'revoked');
  assert.ok(assignmentRow()?.revoked_at);
  assert.equal(countAudit('membership.contextual_role.revoked'), revokedAuditBefore + 1);

  const revocationReplay = await store.revokeMembershipContextualRole({
    actorUserId: manager.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(revocationReplay.revoked, false,
    'repeated revocation remains an idempotent no-op');
  assert.equal(countAudit('membership.contextual_role.revoked'), revokedAuditBefore + 1,
    'idempotent revocation must not append a duplicate audit event');

  console.log('Contextual role assignment audit rollback: PASS');
  console.log('Contextual role revocation audit rollback: PASS');
  console.log('Existing manager command behavior preserved: PASS');
  console.log('Assignment/revocation idempotency: PASS');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
