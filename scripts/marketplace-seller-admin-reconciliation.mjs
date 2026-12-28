#!/usr/bin/env node
// Read-only POL-02 prerequisite: reconcile active Marketplace seller-admin
// assignments against append-only assignment and membership-role history.
// This tool never runs migrations and opens the supplied database read-only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROLE = 'marketplace_seller_admin';
const ASSIGN = 'membership.contextual_role.assigned';
const REVOKE = 'membership.contextual_role.revoked';
const CREATED = 'membership.created';
const ROLE_CHANGED = 'membership.role_changed';

function parseMetadata(value) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function same(a, b) {
  return String(a ?? '') === String(b ?? '');
}

function verifyAuditChainThrough(db, organizationId, eventId) {
  const events = db.prepare(
    'SELECT id, chat_id, organization_id, location_id, actor_id, device_id, action, entity_type, entity_id, reason, result, metadata_json, created_at, previous_hash, event_hash, lineage_type, lineage_id ' +
    'FROM audit_events WHERE organization_id = ? AND id <= ? ORDER BY id'
  ).all(organizationId, eventId);
  let previousHash = null;
  let sawHashedEvent = false;
  for (const event of events) {
    if (!event.event_hash) {
      if (Number(event.id) === Number(eventId)) {
        return { classification: 'UNKNOWN', reason: 'ASSIGNMENT_EVENT_HASH_MISSING' };
      }
      if (sawHashedEvent) {
        return { classification: 'UNKNOWN', reason: 'AUDIT_CHAIN_HASH_GAP' };
      }
      continue;
    }
    if (!sawHashedEvent && event.previous_hash) {
      return { classification: 'UNKNOWN', reason: 'AUDIT_CHAIN_PREFIX_NOT_AVAILABLE' };
    }
    if (!same(event.previous_hash, previousHash)) {
      return { classification: 'INCONSISTENT', reason: 'AUDIT_HASH_CHAIN_LINK_MISMATCH' };
    }
    const canonical = [
      previousHash || '', event.organization_id || '', String(event.chat_id ?? ''),
      String(event.location_id ?? ''), String(event.actor_id ?? ''), String(event.device_id ?? ''),
      String(event.action || ''), String(event.entity_type || ''), event.entity_id || '', String(event.reason || ''),
      String(event.result || 'success'), event.metadata_json || '{}', String(event.created_at || ''),
      event.lineage_type || '', event.lineage_id || '',
    ].join('|');
    const expectedHash = createHash('sha256').update(canonical).digest('hex');
    if (expectedHash !== event.event_hash) {
      return { classification: 'INCONSISTENT', reason: 'AUDIT_EVENT_HASH_MISMATCH' };
    }
    previousHash = event.event_hash;
    sawHashedEvent = true;
  }
  const target = events.find(event => Number(event.id) === Number(eventId));
  if (!target || !target.event_hash) return { classification: 'UNKNOWN', reason: 'ASSIGNMENT_EVENT_HASH_MISSING' };
  return { classification: 'VERIFIED', reason: 'AUDIT_CHAIN_VERIFIED_THROUGH_ASSIGNMENT' };
}

function reconstructActorRole(db, actorUserId, chatId, organizationId, beforeEventId) {
  const actor = db.prepare(
    'SELECT id, user_id, role, status FROM memberships WHERE user_id = ? AND chat_id = ?'
  ).get(actorUserId, chatId);
  if (!actor) return { classification: 'UNKNOWN', reason: 'ACTOR_MEMBERSHIP_NOT_FOUND' };

  const events = db.prepare(
    "SELECT id, action, entity_id, metadata_json, organization_id, event_hash, result FROM audit_events " +
    "WHERE chat_id = ? AND entity_type = 'membership' AND entity_id = ? AND id < ? " +
    "AND action IN (?, ?) ORDER BY id"
  ).all(chatId, actor.id, beforeEventId, CREATED, ROLE_CHANGED);

  let role = null;
  let sawHistory = false;
  for (const event of events) {
    if (String(event.result || 'success') !== 'success') continue;
    if (!event.organization_id) {
      return { classification: 'UNKNOWN', reason: 'ACTOR_HISTORY_ORGANIZATION_PROVENANCE_MISSING' };
    }
    if (organizationId && !same(event.organization_id, organizationId)) {
      return { classification: 'INCONSISTENT', reason: 'ACTOR_HISTORY_ORGANIZATION_MISMATCH' };
    }
    if (!event.event_hash) {
      return { classification: 'UNKNOWN', reason: 'ACTOR_ROLE_HISTORY_HASH_MISSING' };
    }
    const meta = parseMetadata(event.metadata_json);
    if (!meta || !same(meta.userId, actorUserId)) {
      return { classification: 'INCONSISTENT', reason: 'ACTOR_HISTORY_METADATA_MISMATCH' };
    }
    if (event.action === CREATED) {
      const createdRole = String(meta.role || '').trim().toLowerCase();
      if (!createdRole) return { classification: 'UNKNOWN', reason: 'MEMBERSHIP_CREATION_ROLE_MISSING' };
      if (role !== null && role !== createdRole) {
        return { classification: 'INCONSISTENT', reason: 'CONFLICTING_MEMBERSHIP_CREATION_HISTORY' };
      }
      role = createdRole;
      sawHistory = true;
      continue;
    }
    const from = String(meta.from || '').trim().toLowerCase();
    const to = String(meta.to || '').trim().toLowerCase();
    if (!from || !to) return { classification: 'INCONSISTENT', reason: 'ROLE_TRANSITION_METADATA_INCOMPLETE' };
    if (role === null) {
      role = from;
      sawHistory = true;
    }
    if (role !== from) return { classification: 'INCONSISTENT', reason: 'ROLE_TRANSITION_CHAIN_MISMATCH' };
    role = to;
  }
  if (!sawHistory || !role) return { classification: 'UNKNOWN', reason: 'ACTOR_ROLE_HISTORY_MISSING' };
  return {
    classification: role === 'owner' ? 'OWNER_CONFIRMED' : 'NON_OWNER_CONFIRMED',
    reason: role === 'owner' ? 'OWNER_AT_ASSIGNMENT_EVENT' : 'NON_OWNER_AT_ASSIGNMENT_EVENT',
    roleAtAssignment: role,
    actorMembershipStatusAtReport: actor.status,
  };
}

function analyzeDatabase(db) {
  const required = {
    membership_roles: ['id', 'membership_id', 'role_id', 'status', 'scope_type', 'scope_id'],
    memberships: ['id', 'user_id', 'chat_id', 'role', 'status'],
    tenants: ['chat_id', 'organization_id'],
    audit_events: ['id', 'chat_id', 'organization_id', 'location_id', 'actor_id', 'device_id', 'action', 'entity_type', 'entity_id', 'reason', 'metadata_json', 'created_at', 'previous_hash', 'event_hash', 'lineage_type', 'lineage_id', 'result'],
  };
  for (const [table, columns] of Object.entries(required)) {
    const actual = new Set(db.prepare('PRAGMA table_info(' + table + ')').all().map(row => row.name));
    for (const column of columns) {
      if (!actual.has(column)) throw new Error('Unsupported database schema: ' + table + '.' + column + ' is missing');
    }
  }

  const active = db.prepare(
    "SELECT mr.id AS assignment_id, mr.membership_id, mr.role_id, mr.status AS assignment_status, " +
    "mr.scope_type, mr.scope_id, m.user_id AS target_user_id, m.chat_id, m.status AS target_membership_status, " +
    "t.organization_id " +
    "FROM membership_roles mr JOIN memberships m ON m.id = mr.membership_id " +
    "LEFT JOIN tenants t ON t.chat_id = m.chat_id " +
    "WHERE lower(mr.role_id) = ? AND mr.status = 'active' ORDER BY m.chat_id, mr.id"
  ).all(ROLE);

  const rows = active.map(row => {
    const events = db.prepare(
      "SELECT id, chat_id, organization_id, actor_id, action, entity_type, entity_id, metadata_json, result " +
      "FROM audit_events WHERE entity_type = 'membership_role' AND entity_id = ? AND chat_id = ? " +
      "AND action IN (?, ?) ORDER BY id"
    ).all(row.assignment_id, row.chat_id, ASSIGN, REVOKE);
    const latest = events.at(-1) || null;
    const result = {
      assignmentId: row.assignment_id,
      membershipId: row.membership_id,
      targetUserId: row.target_user_id,
      chatId: row.chat_id,
      organizationId: row.organization_id || null,
      targetMembershipStatus: row.target_membership_status,
      scopeType: row.scope_type,
      scopeId: row.scope_id,
      scopeClassification: row.scope_type === 'ORGANIZATION' && row.scope_id == null
        ? 'VALID_ORGANIZATION_SCOPE' : 'INVALID_SCOPE',
      authorityClassification: 'UNKNOWN',
      reasonCodes: [],
      latestAuditEventId: latest?.id ?? null,
      latestAuditAction: latest?.action ?? null,
      actorUserId: null,
      actorRoleAtAssignment: null,
      proposalPermissionCandidate: false,
      proposalPermissionCandidateReason: 'AUTHORITY_OR_AUDIT_NOT_CONFIRMED',
    };

    if (!row.organization_id) {
      result.reasonCodes.push('CANONICAL_ORGANIZATION_ID_MISSING');
      return result;
    }
    if (!latest) {
      result.reasonCodes.push('ASSIGNMENT_AUDIT_HISTORY_MISSING');
      return result;
    }
    if (!latest.organization_id || !same(latest.organization_id, row.organization_id)) {
      result.reasonCodes.push('ASSIGNMENT_EVENT_ORGANIZATION_PROVENANCE_MISSING_OR_MISMATCHED');
      return result;
    }
    if (latest.result !== 'success') {
      result.authorityClassification = 'INCONSISTENT';
      result.reasonCodes.push('LATEST_ASSIGNMENT_AUDIT_NOT_SUCCESSFUL');
      return result;
    }
    if (latest.action !== ASSIGN) {
      result.authorityClassification = 'INCONSISTENT';
      result.reasonCodes.push('ACTIVE_ROW_CONFLICTS_WITH_LATEST_REVOCATION');
      return result;
    }
    const chain = verifyAuditChainThrough(db, row.organization_id, latest.id);
    result.auditChainClassification = chain.classification;
    if (chain.classification !== 'VERIFIED') {
      result.authorityClassification = chain.classification === 'INCONSISTENT' ? 'INCONSISTENT' : 'UNKNOWN';
      result.reasonCodes.push(chain.reason);
      return result;
    }
    const meta = parseMetadata(latest.metadata_json);
    if (!meta) {
      result.authorityClassification = 'INCONSISTENT';
      result.reasonCodes.push('ASSIGNMENT_METADATA_INVALID');
      return result;
    }
    const metadataMatches = same(meta.membershipId, row.membership_id)
      && same(meta.userId, row.target_user_id)
      && String(meta.role || '').toLowerCase() === ROLE
      && same(meta.scopeType, row.scope_type)
      && same(meta.scopeId, row.scope_id);
    if (!metadataMatches || !same(latest.chat_id, row.chat_id)
      || (latest.organization_id && row.organization_id && !same(latest.organization_id, row.organization_id))) {
      result.authorityClassification = 'INCONSISTENT';
      result.reasonCodes.push('ASSIGNMENT_EVENT_TARGET_OR_SCOPE_MISMATCH');
      return result;
    }

    const metadataActor = meta.changedByUserId == null ? null : String(meta.changedByUserId);
    const columnActor = latest.actor_id == null ? null : String(latest.actor_id);
    if (metadataActor && columnActor && metadataActor !== columnActor) {
      result.authorityClassification = 'INCONSISTENT';
      result.reasonCodes.push('ASSIGNMENT_ACTOR_FIELDS_DISAGREE');
      return result;
    }
    const actorUserId = metadataActor || columnActor;
    if (!actorUserId) {
      result.reasonCodes.push('ASSIGNMENT_ACTOR_MISSING');
      return result;
    }
    result.actorUserId = actorUserId;
    const actorRole = reconstructActorRole(db, actorUserId, row.chat_id, row.organization_id, latest.id);
    result.authorityClassification = actorRole.classification;
    result.actorRoleAtAssignment = actorRole.roleAtAssignment || null;
    result.reasonCodes.push(actorRole.reason);
    if (result.authorityClassification !== 'OWNER_CONFIRMED') {
      result.proposalPermissionCandidateReason = 'ASSIGNING_OWNER_NOT_CONFIRMED';
    } else if (result.scopeClassification !== 'VALID_ORGANIZATION_SCOPE') {
      result.proposalPermissionCandidateReason = 'SELLER_ADMIN_SCOPE_NOT_ORGANIZATION';
    } else if (row.target_membership_status !== 'active') {
      result.proposalPermissionCandidateReason = 'TARGET_MEMBERSHIP_NOT_ACTIVE';
    } else {
      result.proposalPermissionCandidate = true;
      result.proposalPermissionCandidateReason = 'CANDIDATE_PENDING_GLOBAL_REVIEW_AND_EXPLICIT_ENABLEMENT';
    }
    return result;
  });

  const counts = {
    activeAssignments: rows.length,
    ownerConfirmed: rows.filter(r => r.authorityClassification === 'OWNER_CONFIRMED').length,
    nonOwnerConfirmed: rows.filter(r => r.authorityClassification === 'NON_OWNER_CONFIRMED').length,
    unknown: rows.filter(r => r.authorityClassification === 'UNKNOWN').length,
    inconsistent: rows.filter(r => r.authorityClassification === 'INCONSISTENT').length,
    validOrganizationScope: rows.filter(r => r.scopeClassification === 'VALID_ORGANIZATION_SCOPE').length,
    auditChainUnverified: rows.filter(r => r.auditChainClassification !== 'VERIFIED').length,
    invalidScope: rows.filter(r => r.scopeClassification === 'INVALID_SCOPE').length,
    proposalPermissionCandidatesPendingReview: rows.filter(r => r.proposalPermissionCandidate).length,
    blockedInactiveTargetMembership: rows.filter(r => r.proposalPermissionCandidateReason === 'TARGET_MEMBERSHIP_NOT_ACTIVE').length,
  };
  return {
    reportType: 'SELLIFY_MARKETPLACE_SELLER_ADMIN_LEGACY_RECONCILIATION',
    mode: 'READ_ONLY',
    generatedAt: new Date().toISOString(),
    counts,
    rows,
    policy: {
      proposalPermissionCandidateOnlyWhen: 'OWNER_CONFIRMED, VERIFIED audit chain, VALID_ORGANIZATION_SCOPE and active target membership',
      candidateMeaning: 'A candidate is not an authorization grant; global reconciliation review and explicit enablement remain separate gates',
      unknownOrInconsistent: 'Do not enable Proposal permission; require evidence review and explicit owner ratification',
      mutationsPerformed: false,
    },
  };
}

function summarizeReport(report) {
  return {
    reportType: report.reportType,
    mode: report.mode,
    generatedAt: report.generatedAt,
    counts: report.counts,
    policy: report.policy,
    detailRowsOmitted: true,
  };
}

function createFixture(location = ':memory:') {
  const db = new DatabaseSync(location);
  db.exec(
    'CREATE TABLE memberships (id TEXT PRIMARY KEY, user_id TEXT, chat_id TEXT, role TEXT, status TEXT);' +
    'CREATE TABLE tenants (chat_id TEXT PRIMARY KEY, organization_id TEXT);' +
    'CREATE TABLE membership_roles (id TEXT PRIMARY KEY, membership_id TEXT, role_id TEXT, status TEXT, scope_type TEXT, scope_id TEXT);' +
    'CREATE TABLE audit_events (id INTEGER PRIMARY KEY, chat_id TEXT, organization_id TEXT, location_id TEXT, actor_id TEXT, device_id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, reason TEXT, metadata_json TEXT, created_at TEXT, previous_hash TEXT, event_hash TEXT, lineage_type TEXT, lineage_id TEXT, result TEXT);'
  );
  return db;
}

let fixtureAuditTime = 0;
function insertFixtureAudit(db, { actorId = null, action, entityType, entityId, metadata, result = 'success' }) {
  const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, fixtureAuditTime++)).toISOString();
  const previousHash = db.prepare(
    'SELECT event_hash FROM audit_events WHERE organization_id = ? AND event_hash IS NOT NULL ORDER BY id DESC LIMIT 1'
  ).get('org-1')?.event_hash || null;
  const metadataJson = JSON.stringify(metadata);
  const canonical = [
    previousHash || '', 'org-1', 'chat-1', '', String(actorId ?? ''), '',
    action, entityType, entityId || '', '', result, metadataJson, createdAt, '', '',
  ].join('|');
  const eventHash = createHash('sha256').update(canonical).digest('hex');
  db.prepare(
    'INSERT INTO audit_events (chat_id, organization_id, location_id, actor_id, device_id, action, entity_type, entity_id, reason, metadata_json, created_at, previous_hash, event_hash, lineage_type, lineage_id, result) ' +
    'VALUES (?, ?, NULL, ?, NULL, ?, ?, ?, \'\', ?, ?, ?, ?, NULL, NULL, ?)'
  ).run('chat-1', 'org-1', actorId, action, entityType, entityId, metadataJson, createdAt, previousHash, eventHash, result);
}

function addMember(db, id, userId, role, status = 'active') {
  db.prepare('INSERT INTO memberships VALUES (?, ?, ?, ?, ?)').run(id, userId, 'chat-1', role, status);
  insertFixtureAudit(db, { action: CREATED, entityType: 'membership', entityId: id, metadata: { userId, role } });
}

function changeFixtureMemberRole(db, membershipId, userId, from, to) {
  db.prepare('UPDATE memberships SET role = ? WHERE id = ?').run(to, membershipId);
  insertFixtureAudit(db, {
    action: ROLE_CHANGED,
    entityType: 'membership',
    entityId: membershipId,
    metadata: { userId, changedByUserId: 'owner-user', from, to },
  });
}

function addMemberWithUnhashedCreation(db, id, userId, role) {
  db.prepare('INSERT INTO memberships VALUES (?, ?, ?, ?, ?)').run(id, userId, 'chat-1', role, 'active');
  db.prepare(
    'INSERT INTO audit_events (chat_id, organization_id, action, entity_type, entity_id, metadata_json, created_at, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run('chat-1', 'org-1', CREATED, 'membership', id, JSON.stringify({ userId, role }), new Date(Date.UTC(2026, 0, 3)).toISOString(), 'success');
}

function addLegacyUnhashedAuditGap(db) {
  db.prepare(
    'INSERT INTO audit_events (chat_id, organization_id, action, entity_type, entity_id, metadata_json, created_at, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    'chat-1', 'org-1', 'legacy.unhashed_event', 'legacy_marker', 'hash-gap-marker',
    '{}', new Date(Date.UTC(2026, 0, 4)).toISOString(), 'success',
  );
}

function testAuditChainEdgeCases() {
  const missingHashDb = createFixture();
  insertFixtureAudit(missingHashDb, {
    action: 'fixture.seed',
    entityType: 'fixture',
    entityId: 'seed',
    metadata: {},
  });
  addLegacyUnhashedAssignment(missingHashDb, 'legacy-unhashed-assignment', 'target-membership', 'target-user', 'owner-user');
  const missingHashId = missingHashDb.prepare(
    "SELECT id FROM audit_events WHERE entity_type = 'membership_role' AND entity_id = ?"
  ).get('legacy-unhashed-assignment').id;
  const missingHash = verifyAuditChainThrough(missingHashDb, 'org-1', missingHashId);
  assert.equal(missingHash.classification, 'UNKNOWN');
  assert.equal(missingHash.reason, 'ASSIGNMENT_EVENT_HASH_MISSING');
  missingHashDb.close();

  const gapDb = createFixture();
  insertFixtureAudit(gapDb, {
    action: 'fixture.seed',
    entityType: 'fixture',
    entityId: 'before-gap',
    metadata: {},
  });
  addLegacyUnhashedAuditGap(gapDb);
  insertFixtureAudit(gapDb, {
    action: 'fixture.after_gap',
    entityType: 'fixture',
    entityId: 'after-gap',
    metadata: {},
  });
  const afterGapId = gapDb.prepare(
    "SELECT id FROM audit_events WHERE entity_type = 'fixture' AND entity_id = ?"
  ).get('after-gap').id;
  const gap = verifyAuditChainThrough(gapDb, 'org-1', afterGapId);
  assert.equal(gap.classification, 'UNKNOWN');
  assert.equal(gap.reason, 'AUDIT_CHAIN_HASH_GAP');
  gapDb.close();
}

function addLegacyUnhashedAssignment(db, id, targetMembershipId, targetUserId, actorUserId) {
  db.prepare('INSERT INTO membership_roles VALUES (?, ?, ?, ?, ?, ?)').run(id, targetMembershipId, ROLE, 'active', 'ORGANIZATION', null);
  db.prepare(
    'INSERT INTO audit_events (chat_id, organization_id, action, entity_type, entity_id, metadata_json, created_at, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    'chat-1', 'org-1', ASSIGN, 'membership_role', id,
    JSON.stringify({ membershipId: targetMembershipId, userId: targetUserId, role: ROLE, scopeType: 'ORGANIZATION', scopeId: null, changedByUserId: actorUserId }),
    new Date(Date.UTC(2026, 0, 2)).toISOString(), 'success',
  );
}

function addAssignment(db, id, targetMembershipId, targetUserId, actorUserId, actorColumn = null, scopeType = 'ORGANIZATION', scopeId = null) {
  db.prepare('INSERT INTO membership_roles VALUES (?, ?, ?, ?, ?, ?)').run(id, targetMembershipId, ROLE, 'active', scopeType, scopeId);
  insertFixtureAudit(db, {
    actorId: actorColumn,
    action: ASSIGN,
    entityType: 'membership_role',
    entityId: id,
    metadata: { membershipId: targetMembershipId, userId: targetUserId, role: ROLE, scopeType, scopeId, changedByUserId: actorUserId },
  });
}

function selfTest() {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sellify-seller-admin-reconciliation-'));
  const databasePath = path.join(directory, 'fixture.sqlite');
  const seed = createFixture(databasePath);
  seed.prepare('INSERT INTO tenants VALUES (?, ?)').run('chat-1', 'org-1');
  // Legacy unhashed prefix predates the hash-chain epoch; it is allowed as
  // a prefix, but actor-role reconstruction must still classify it UNKNOWN.
  addMemberWithUnhashedCreation(seed, 'unhashed-history-membership', 'unhashed-history-user', 'owner');
  addMember(seed, 'target', 'target-user', 'staff');
  addMember(seed, 'inactive-target', 'inactive-target-user', 'staff', 'inactive');
  addMember(seed, 'owner-membership', 'owner-user', 'owner');
  addMember(seed, 'manager-membership', 'manager-user', 'manager');
  addMember(seed, 'demoted-membership', 'demoted-user', 'owner');
  addMember(seed, 'promoted-membership', 'promoted-user', 'manager');
  addMember(seed, 'failed-transition-membership', 'failed-transition-user', 'owner');
  changeFixtureMemberRole(seed, 'demoted-membership', 'demoted-user', 'owner', 'manager');
  changeFixtureMemberRole(seed, 'promoted-membership', 'promoted-user', 'manager', 'owner');
  insertFixtureAudit(seed, {
    action: ROLE_CHANGED,
    entityType: 'membership',
    entityId: 'failed-transition-membership',
    metadata: { userId: 'failed-transition-user', changedByUserId: 'manager-user', from: 'owner', to: 'manager' },
    result: 'failure',
  });
  addAssignment(seed, 'owner-grant', 'target', 'target-user', 'owner-user');
  addAssignment(seed, 'inactive-target-grant', 'inactive-target', 'inactive-target-user', 'owner-user');
  addAssignment(seed, 'manager-grant', 'target', 'target-user', 'manager-user');
  addAssignment(seed, 'unknown-grant', 'target', 'target-user', 'missing-history-user');
  addAssignment(seed, 'conflict-grant', 'target', 'target-user', 'owner-user', 'different-actor');
  addAssignment(seed, 'location-grant', 'target', 'target-user', 'owner-user', null, 'LOCATION', 'loc-1');
  addAssignment(seed, 'demoted-grant', 'target', 'target-user', 'demoted-user');
  addAssignment(seed, 'promoted-grant', 'target', 'target-user', 'promoted-user');
  addAssignment(seed, 'unhashed-history-grant', 'target', 'target-user', 'unhashed-history-user');
  addAssignment(seed, 'failed-transition-grant', 'target', 'target-user', 'failed-transition-user');
  addAssignment(seed, 'tampered-grant', 'target', 'target-user', 'owner-user');
  seed.prepare("UPDATE audit_events SET metadata_json = '{}' WHERE entity_type = 'membership_role' AND entity_id = 'tampered-grant'").run();
  seed.close();

  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON;');
    const report = analyzeDatabase(db);
    const rows = report.rows;
    const byId = Object.fromEntries(rows.map(row => [row.assignmentId, row]));
    const summary = summarizeReport(report);
    assert.equal(summary.detailRowsOmitted, true);
    assert.equal(Object.hasOwn(summary, 'rows'), false);
    assert.equal(byId['owner-grant'].authorityClassification, 'OWNER_CONFIRMED');
    assert.equal(byId['owner-grant'].auditChainClassification, 'VERIFIED');
    assert.equal(byId['owner-grant'].proposalPermissionCandidate, true);
    assert.equal(summary.counts.proposalPermissionCandidatesPendingReview, rows.filter(row => row.proposalPermissionCandidate).length);
    assert.equal(byId['owner-grant'].proposalPermissionCandidateReason, 'CANDIDATE_PENDING_GLOBAL_REVIEW_AND_EXPLICIT_ENABLEMENT');
    assert.equal(byId['inactive-target-grant'].authorityClassification, 'OWNER_CONFIRMED');
    assert.equal(byId['inactive-target-grant'].proposalPermissionCandidate, false);
    assert.equal(byId['inactive-target-grant'].proposalPermissionCandidateReason, 'TARGET_MEMBERSHIP_NOT_ACTIVE');
    assert.equal(byId['manager-grant'].authorityClassification, 'NON_OWNER_CONFIRMED');
    assert.equal(byId['unknown-grant'].authorityClassification, 'UNKNOWN');
    assert.equal(byId['conflict-grant'].authorityClassification, 'INCONSISTENT');
    assert.equal(byId['location-grant'].scopeClassification, 'INVALID_SCOPE');
    assert.equal(byId['demoted-grant'].authorityClassification, 'NON_OWNER_CONFIRMED');
    assert.equal(byId['promoted-grant'].authorityClassification, 'OWNER_CONFIRMED');
    assert.equal(byId['promoted-grant'].proposalPermissionCandidate, true);
    assert.equal(byId['tampered-grant'].authorityClassification, 'INCONSISTENT');
    assert.equal(byId['tampered-grant'].reasonCodes[0], 'AUDIT_EVENT_HASH_MISMATCH');
    assert.equal(byId['unhashed-history-grant'].authorityClassification, 'UNKNOWN');
    assert.equal(byId['unhashed-history-grant'].reasonCodes[0], 'ACTOR_ROLE_HISTORY_HASH_MISSING');
    assert.equal(byId['failed-transition-grant'].authorityClassification, 'OWNER_CONFIRMED', JSON.stringify(byId['failed-transition-grant']));
    assert.equal(byId['failed-transition-grant'].actorRoleAtAssignment, 'owner');
    assert.equal(byId['failed-transition-grant'].proposalPermissionCandidate, true);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM audit_events').get().count, 22);
    assert.throws(
      () => db.prepare('DELETE FROM audit_events').run(),
      /readonly|read-only/i,
      'read-only database handle must reject attempted writes',
    );
    console.log('Seller-admin reconciliation classification fixtures: PASS');
    console.log('Missing, non-owner, conflicting actor, invalid scope safeguards: PASS');
    console.log('Inactive target memberships cannot become Proposal permission candidates: PASS');
    console.log('Candidate classification remains separate from permission enablement: PASS');
    console.log('SQLite read-only open and write rejection: PASS');
    console.log('Historical owner promotion/demotion reconstruction: PASS');
    console.log('Failed role-transition events do not change reconstructed authority: PASS');
    console.log('Legacy unhashed assignment and actor-history evidence remains UNKNOWN: PASS');
    console.log('Append-only audit hash-chain verification and tamper detection: PASS');
    testAuditChainEdgeCases();
    console.log('Unhashed assignment hashes and internal audit-chain gaps remain UNKNOWN: PASS');
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

function main() {
  if (process.argv.includes('--self-test')) return selfTest();
  if (process.argv.includes('--help')) {
    process.stdout.write(
      'Usage: node scripts/marketplace-seller-admin-reconciliation.mjs [--summary] <sqlite-db-path>\n' +
      '       node scripts/marketplace-seller-admin-reconciliation.mjs --self-test\n' +
      'Default output includes assignment and user identifiers; keep it confidential.\n' +
      '--summary emits aggregate counts only and omits per-assignment identifiers.\n'
    );
    return;
  }
  const summaryOnly = process.argv.includes('--summary');
  const dbArgument = process.argv.slice(2).find(value => !value.startsWith('--'));
  const dbPath = path.resolve(dbArgument || process.env.SELLIFY_DB_PATH || 'backend/data/sellify.sqlite');
  if (!existsSync(dbPath)) throw new Error('Database file not found: ' + dbPath);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON;');
    const report = analyzeDatabase(db);
    process.stdout.write(JSON.stringify(summaryOnly ? summarizeReport(report) : report, null, 2) + '\n');
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  console.error('[seller-admin-reconciliation] ' + (error?.stack || error));
  process.exitCode = 1;
}
