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
  const managerMembership = store.getDatabaseForTests().prepare(
    "SELECT id FROM memberships WHERE user_id = ? AND chat_id = ? AND status = 'active'",
  ).get(manager.id, tenant.chatId);
  assert.ok(managerMembership, 'manager membership fixture must exist');
  const membershipId = managerMembership.id;
  const countAudit = action => Number(db.prepare(
    'SELECT COUNT(*) AS count FROM audit_events WHERE chat_id = ? AND action = ?',
  ).get(tenant.chatId, action).count);
  const latestAuditHash = () => db.prepare(
    'SELECT event_hash FROM audit_events WHERE organization_id = ? AND event_hash IS NOT NULL ORDER BY id DESC LIMIT 1',
  ).get(db.prepare('SELECT organization_id FROM tenants WHERE chat_id = ?').get(tenant.chatId).organization_id)?.event_hash || null;
  const assignmentRow = () => db.prepare(`
    SELECT id, status, revoked_at
      FROM membership_roles
     WHERE membership_id = ? AND role_id = ?
       AND scope_type = 'ORGANIZATION' AND scope_id IS NULL
  `).get(membershipId, roleId);

  // POL-01: managers cannot grant or revoke Marketplace seller-admin.
  const assignedAuditBeforePolicy = countAudit('membership.contextual_role.assigned');
  await assert.rejects(
    store.assignMembershipContextualRole({
      actorUserId: manager.id, chatId: tenant.chatId, membershipId, role: roleId,
    }),
    error => error?.statusCode === 403 && error?.code === 'MARKETPLACE_SELLER_ADMIN_OWNER_REQUIRED',
    'manager seller-admin assignment must be denied at the store boundary',
  );
  assert.equal(assignmentRow(), undefined);
  assert.equal(countAudit('membership.contextual_role.assigned'), assignedAuditBeforePolicy);
  await assert.rejects(
    store.assignMembershipContextualRole({
      actorUserId: owner.id, chatId: tenant.chatId, membershipId, role: roleId,
      scopeType: 'LOCATION', scopeId: 'location-fixture',
    }),
    error => error?.statusCode === 400 && error?.code === 'MARKETPLACE_SELLER_ADMIN_ORGANIZATION_SCOPE_REQUIRED',
    'seller-admin must not be assigned at LOCATION scope',
  );
  await assert.rejects(
    store.assignMembershipContextualRole({
      actorUserId: owner.id, chatId: tenant.chatId, membershipId, role: roleId,
      scopeType: 'RESOURCE', scopeId: 'resource-fixture',
    }),
    error => error?.statusCode === 400 && error?.code === 'MARKETPLACE_SELLER_ADMIN_ORGANIZATION_SCOPE_REQUIRED',
    'seller-admin must not be assigned at RESOURCE scope',
  );

  // Audit failures must roll back owner-authorized seller-admin mutations.
  db.exec(`
    CREATE TRIGGER fail_contextual_role_assignment_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'membership.contextual_role.assigned'
    BEGIN
      SELECT RAISE(ABORT, 'forced contextual role assignment audit failure');
    END;
  `);
  const assignedAuditBefore = countAudit('membership.contextual_role.assigned');
  const assignmentHashBefore = latestAuditHash();
  await assert.rejects(
    store.assignMembershipContextualRole({
      actorUserId: owner.id,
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
  assert.equal(latestAuditHash(), assignmentHashBefore,
    'failed assignment must not advance the organization audit hash chain');
  db.exec('DROP TRIGGER fail_contextual_role_assignment_audit');

  const assigned = await store.assignMembershipContextualRole({
    actorUserId: owner.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(assigned.status, 'active');
  assert.equal(assigned.changed, true);
  assert.equal(assignmentRow()?.status, 'active');
  assert.equal(countAudit('membership.contextual_role.assigned'), assignedAuditBefore + 1);

  const assignmentReplay = await store.assignMembershipContextualRole({
    actorUserId: owner.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(assignmentReplay.changed, false,
    'reassigning an active contextual role remains idempotent');
  assert.equal(countAudit('membership.contextual_role.assigned'), assignedAuditBefore + 1,
    'idempotent assignment must not append a duplicate audit event');

  const revokedAuditBeforePolicy = countAudit('membership.contextual_role.revoked');
  await assert.rejects(
    store.revokeMembershipContextualRole({
      actorUserId: manager.id, chatId: tenant.chatId, membershipId, role: roleId,
    }),
    error => error?.statusCode === 403 && error?.code === 'MARKETPLACE_SELLER_ADMIN_OWNER_REQUIRED',
    'manager seller-admin revocation must be denied at the store boundary',
  );
  assert.equal(assignmentRow()?.status, 'active');
  assert.equal(countAudit('membership.contextual_role.revoked'), revokedAuditBeforePolicy);

  db.exec(`
    CREATE TRIGGER fail_contextual_role_revocation_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'membership.contextual_role.revoked'
    BEGIN
      SELECT RAISE(ABORT, 'forced contextual role revocation audit failure');
    END;
  `);
  const revokedAuditBefore = countAudit('membership.contextual_role.revoked');
  const revocationHashBefore = latestAuditHash();
  await assert.rejects(
    store.revokeMembershipContextualRole({
      actorUserId: owner.id,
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
  assert.equal(latestAuditHash(), revocationHashBefore,
    'failed revocation must not advance the organization audit hash chain');
  db.exec('DROP TRIGGER fail_contextual_role_revocation_audit');

  const revoked = await store.revokeMembershipContextualRole({
    actorUserId: owner.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(revoked.revoked, true);
  assert.equal(assignmentRow()?.status, 'revoked');
  assert.ok(assignmentRow()?.revoked_at);
  assert.equal(countAudit('membership.contextual_role.revoked'), revokedAuditBefore + 1);

  const revocationReplay = await store.revokeMembershipContextualRole({
    actorUserId: owner.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(revocationReplay.revoked, false,
    'repeated revocation remains an idempotent no-op');
  assert.equal(countAudit('membership.contextual_role.revoked'), revokedAuditBefore + 1,
    'idempotent revocation must not append a duplicate audit event');

  // POL-01 is deliberately narrow: manager administration of the unrelated
  // Marketplace seller-staff role remains unchanged.
  const staffRole = 'marketplace_seller_staff';
  const managerStaffGrant = await store.assignMembershipContextualRole({
    actorUserId: manager.id, chatId: tenant.chatId, membershipId: tenant.membership.id,
    role: staffRole,
  });
  assert.equal(managerStaffGrant.status, 'active');
  const managerStaffRevoke = await store.revokeMembershipContextualRole({
    actorUserId: manager.id, chatId: tenant.chatId, membershipId: tenant.membership.id,
    role: staffRole,
  });
  assert.equal(managerStaffRevoke.revoked, true);

  // Reactivating an existing revoked row is an UPDATE through the UPSERT
  // path. Its status and revoked_at must also roll back if audit append fails.
  const revokedRow = assignmentRow();
  const reactivationAuditBefore = countAudit('membership.contextual_role.assigned');
  const reactivationHashBefore = latestAuditHash();
  db.exec(`
    CREATE TRIGGER fail_contextual_role_reactivation_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'membership.contextual_role.assigned'
    BEGIN
      SELECT RAISE(ABORT, 'forced contextual role reactivation audit failure');
    END;
  `);
  await assert.rejects(
    store.assignMembershipContextualRole({
      actorUserId: owner.id,
      chatId: tenant.chatId,
      membershipId,
      role: roleId,
    }),
    error => String(error?.message || '').includes('forced contextual role reactivation audit failure'),
    'an audit failure must roll back reactivation of a revoked role',
  );
  assert.equal(assignmentRow()?.id, revokedRow.id);
  assert.equal(assignmentRow()?.status, 'revoked');
  assert.equal(assignmentRow()?.revoked_at, revokedRow.revoked_at);
  assert.equal(countAudit('membership.contextual_role.assigned'), reactivationAuditBefore);
  assert.equal(latestAuditHash(), reactivationHashBefore,
    'failed reactivation must not advance the organization audit hash chain');
  db.exec('DROP TRIGGER fail_contextual_role_reactivation_audit');

  const reactivated = await store.assignMembershipContextualRole({
    actorUserId: owner.id,
    chatId: tenant.chatId,
    membershipId,
    role: roleId,
  });
  assert.equal(reactivated.id, revokedRow.id,
    'reactivation must preserve the canonical membership_roles row');
  assert.equal(reactivated.changed, true);
  assert.equal(assignmentRow()?.status, 'active');
  assert.equal(assignmentRow()?.revoked_at, null);
  assert.equal(countAudit('membership.contextual_role.assigned'), reactivationAuditBefore + 1);

  console.log('Contextual role assignment audit rollback: PASS');
  console.log('Contextual role revocation audit rollback: PASS');
  console.log('POL-01 owner-only seller-admin grant/revoke: PASS');
  console.log('Assignment/revocation idempotency: PASS');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
