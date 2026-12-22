import crypto from 'node:crypto';

export function createMarketplaceListingStore(dependencies) {
  const { getDb, ensureDatabase, tenantOrganizationId, assertProcurementActor, audit, nowIso, parseJSON, json } = dependencies;

  function fail(message, statusCode, code) {
    throw Object.assign(new Error(message), { statusCode, code });
  }

  function listingFromRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      organizationId: row.organization_id,
      sellerChatId: row.seller_chat_id,
      targetType: row.target_type,
      targetId: row.target_id,
      status: row.status,
      version: Number(row.version),
      submittedAt: row.submitted_at,
      reviewedAt: row.reviewed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function participationFromRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      organizationId: row.organization_id,
      sellerChatId: row.seller_chat_id,
      status: row.status,
      version: Number(row.version),
      requestedAt: row.requested_at,
      reviewedAt: row.reviewed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function actorIdFor(orgId, actor) {
    return assertProcurementActor(orgId, actor);
  }

  async function getParticipation(chatId) {
    ensureDatabase();
    const orgId = await tenantOrganizationId(chatId);
    const row = getDb().prepare('SELECT * FROM marketplace_seller_participations WHERE organization_id = ?').get(orgId);
    return participationFromRow(row);
  }

  async function requestParticipation(chatId, actor) {
    ensureDatabase();
    const db = getDb();
    const orgId = await tenantOrganizationId(chatId);
    const actorId = actorIdFor(orgId, actor);
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare('SELECT * FROM marketplace_seller_participations WHERE organization_id = ?').get(orgId);
      if (existing) {
        if (existing.status === 'REJECTED' || existing.status === 'SUSPENDED') {
          const now = nowIso();
          db.prepare(`UPDATE marketplace_seller_participations
            SET status = 'PENDING_REVIEW', version = version + 1, requested_by = ?, requested_at = ?, reviewed_by = NULL,
                reviewed_at = NULL, updated_at = ?
            WHERE organization_id = ? AND version = ?`).run(actorId, now, now, orgId, Number(existing.version));
          audit(String(chatId), 'marketplace.seller_participation.resubmitted', 'marketplace_seller_participation', existing.id,
            { previousStatus: existing.status, version: Number(existing.version) + 1 },
            { organizationId: orgId, actorId });
          const row = db.prepare('SELECT * FROM marketplace_seller_participations WHERE organization_id = ?').get(orgId);
          db.exec('COMMIT');
          return { participation: participationFromRow(row), duplicate: false };
        }
        db.exec('COMMIT');
        return { participation: participationFromRow(existing), duplicate: true };
      }
      const id = crypto.randomUUID();
      const now = nowIso();
      db.prepare(`INSERT INTO marketplace_seller_participations
        (id, organization_id, seller_chat_id, status, version, requested_by, requested_at, created_at, updated_at)
        VALUES (?, ?, ?, 'PENDING_REVIEW', 1, ?, ?, ?, ?)`).run(id, orgId, String(chatId), actorId, now, now, now);
      audit(String(chatId), 'marketplace.seller_participation.requested', 'marketplace_seller_participation', id,
        { status: 'PENDING_REVIEW', version: 1 }, { organizationId: orgId, actorId });
      const row = db.prepare('SELECT * FROM marketplace_seller_participations WHERE id = ?').get(id);
      db.exec('COMMIT');
      return { participation: participationFromRow(row), duplicate: false };
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }

  async function listListings(chatId, { status = 'all', limit = 100 } = {}) {
    ensureDatabase();
    const orgId = await tenantOrganizationId(chatId);
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 100));
    const normalizedStatus = String(status || 'all').trim().toUpperCase();
    const rows = normalizedStatus === 'ALL'
      ? getDb().prepare('SELECT * FROM marketplace_listings WHERE organization_id = ? ORDER BY updated_at DESC LIMIT ?').all(orgId, safeLimit)
      : getDb().prepare('SELECT * FROM marketplace_listings WHERE organization_id = ? AND status = ? ORDER BY updated_at DESC LIMIT ?').all(orgId, normalizedStatus, safeLimit);
    return rows.map(listingFromRow);
  }

  async function createDraft(chatId, input = {}, actor) {
    ensureDatabase();
    const db = getDb();
    const orgId = await tenantOrganizationId(chatId);
    const actorId = actorIdFor(orgId, actor);
    const targetType = String(input.targetType ?? input.target_type ?? '').trim().toUpperCase();
    const targetId = String(input.targetId ?? input.target_id ?? '').trim();
    const idempotencyKey = String(input.idempotencyKey ?? input.idempotency_key ?? '').trim();
    if (!['CATALOG_PRODUCT', 'CATALOG_SERVICE'].includes(targetType) || !targetId || targetId.length > 128) {
      fail('A valid Catalog Product or Service target is required', 400, 'MARKETPLACE_LISTING_TARGET_INVALID');
    }
    if (!idempotencyKey || idempotencyKey.length > 128) fail('idempotencyKey is required', 400, 'MARKETPLACE_LISTING_IDEMPOTENCY_REQUIRED');

    const payloadHash = crypto.createHash('sha256').update(JSON.stringify({ targetType, targetId })).digest('hex');
    db.exec('BEGIN IMMEDIATE');
    try {
      const command = db.prepare('SELECT * FROM marketplace_listing_commands WHERE organization_id = ? AND idempotency_key = ?').get(orgId, idempotencyKey);
      if (command) {
        if (command.payload_hash !== payloadHash) fail('Idempotency key was already used for a different Listing command', 409, 'MARKETPLACE_LISTING_IDEMPOTENCY_CONFLICT');
        const existing = db.prepare('SELECT * FROM marketplace_listings WHERE id = ? AND organization_id = ?').get(command.listing_id, orgId);
        if (!existing) fail('Idempotent Listing result is unavailable', 409, 'MARKETPLACE_LISTING_IDEMPOTENCY_RESULT_MISSING');
        db.exec('COMMIT');
        return { listing: listingFromRow(existing), duplicate: true };
      }
      const participation = db.prepare('SELECT * FROM marketplace_seller_participations WHERE organization_id = ? AND seller_chat_id = ?').get(orgId, String(chatId));
      if (!participation) fail('Seller participation must be requested before creating Listings', 409, 'MARKETPLACE_SELLER_PARTICIPATION_REQUIRED');
      if (!['PENDING_REVIEW','APPROVED'].includes(participation.status)) {
        fail('Seller participation is not eligible to create Listings', 409, 'MARKETPLACE_SELLER_PARTICIPATION_NOT_ELIGIBLE');
      }
      const productRow = db.prepare('SELECT product_json FROM catalog_products WHERE chat_id = ? AND product_id = ?').get(String(chatId), targetId);
      if (!productRow) fail('Catalog target was not found in this seller organization', 404, 'MARKETPLACE_LISTING_TARGET_NOT_FOUND');
      const product = parseJSON(productRow.product_json, {});
      const itemType = String(product.item_type || product.type || 'product').trim().toLowerCase() === 'service' ? 'CATALOG_SERVICE' : 'CATALOG_PRODUCT';
      if (itemType !== targetType) fail('Listing target type does not match the canonical Catalog item', 409, 'MARKETPLACE_LISTING_TARGET_TYPE_MISMATCH');

      const activeListing = db.prepare(`SELECT id FROM marketplace_listings
        WHERE seller_chat_id = ? AND target_type = ? AND target_id = ?
          AND status IN ('DRAFT','PENDING_REVIEW','PUBLISHED','SUSPENDED')
        LIMIT 1`).get(String(chatId), targetType, targetId);
      if (activeListing) fail('A non-retired Marketplace Listing already exists for this Catalog target', 409, 'MARKETPLACE_LISTING_ALREADY_EXISTS');
      const id = crypto.randomUUID();
      const now = nowIso();
      db.prepare(`INSERT INTO marketplace_listings
        (id, organization_id, seller_chat_id, target_type, target_id, status, version, created_by, updated_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'DRAFT', 1, ?, ?, ?, ?)`).run(id, orgId, String(chatId), targetType, targetId, actorId, actorId, now, now);
      db.prepare(`INSERT INTO marketplace_listing_commands
        (id, organization_id, idempotency_key, payload_hash, listing_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), orgId, idempotencyKey, payloadHash, id, now);
      audit(String(chatId), 'marketplace.listing.draft_created', 'marketplace_listing', id,
        { targetType, targetId, version: 1 }, { organizationId: orgId, actorId });
      const row = db.prepare('SELECT * FROM marketplace_listings WHERE id = ?').get(id);
      db.exec('COMMIT');
      return { listing: listingFromRow(row), duplicate: false };
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }

  async function submitDraft(chatId, listingId, input = {}, actor) {
    ensureDatabase();
    const db = getDb();
    const orgId = await tenantOrganizationId(chatId);
    const actorId = actorIdFor(orgId, actor);
    const expectedVersion = Number(input.expectedVersion ?? input.expected_version);
    const rawIdempotencyKey = String(input.idempotencyKey ?? input.idempotency_key ?? '').trim();
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) fail('expectedVersion is required', 400, 'MARKETPLACE_LISTING_VERSION_REQUIRED');
    if (!rawIdempotencyKey || rawIdempotencyKey.length > 128) fail('idempotencyKey is required', 400, 'MARKETPLACE_LISTING_IDEMPOTENCY_REQUIRED');
    const idempotencyKey = `submit:${String(listingId)}:${rawIdempotencyKey}`;
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify({
      action: 'SUBMIT', listingId: String(listingId), expectedVersion,
    })).digest('hex');
    db.exec('BEGIN IMMEDIATE');
    try {
      const command = db.prepare('SELECT * FROM marketplace_listing_commands WHERE organization_id = ? AND idempotency_key = ?').get(orgId, idempotencyKey);
      if (command) {
        if (command.payload_hash !== payloadHash || command.listing_id !== String(listingId)) {
          fail('Idempotency key was already used for a different Listing command', 409, 'MARKETPLACE_LISTING_IDEMPOTENCY_CONFLICT');
        }
        const replayed = db.prepare('SELECT * FROM marketplace_listings WHERE id = ? AND organization_id = ?').get(String(listingId), orgId);
        if (!replayed) fail('Idempotent Listing result is unavailable', 409, 'MARKETPLACE_LISTING_IDEMPOTENCY_RESULT_MISSING');
        db.exec('COMMIT');
        return { listing: listingFromRow(replayed), duplicate: true };
      }

      const row = db.prepare('SELECT * FROM marketplace_listings WHERE id = ? AND organization_id = ? AND seller_chat_id = ?')
        .get(String(listingId), orgId, String(chatId));
      if (!row) fail('Marketplace Listing not found', 404, 'MARKETPLACE_LISTING_NOT_FOUND');
      if (Number(row.version) !== expectedVersion) fail('Marketplace Listing changed since it was loaded', 409, 'MARKETPLACE_LISTING_VERSION_CONFLICT');
      if (row.status !== 'DRAFT') fail('Only a draft Listing can be submitted for review', 409, 'MARKETPLACE_LISTING_STATE_CONFLICT');
      const catalogRow = db.prepare('SELECT product_json FROM catalog_products WHERE chat_id = ? AND product_id = ?')
        .get(String(chatId), String(row.target_id));
      if (!catalogRow) fail('Catalog target no longer exists; refresh the Listing draft', 409, 'MARKETPLACE_LISTING_TARGET_STALE');
      const catalogItem = parseJSON(catalogRow.product_json, {});
      const currentTargetType = String(catalogItem.item_type || catalogItem.type || 'product').trim().toLowerCase() === 'service' ? 'CATALOG_SERVICE' : 'CATALOG_PRODUCT';
      if (currentTargetType !== row.target_type) fail('Catalog target type changed; refresh the Listing draft', 409, 'MARKETPLACE_LISTING_TARGET_STALE');
      const participation = db.prepare('SELECT status FROM marketplace_seller_participations WHERE organization_id = ? AND seller_chat_id = ?')
        .get(orgId, String(chatId));
      if (!participation || !['PENDING_REVIEW','APPROVED'].includes(participation.status)) {
        fail('Seller participation is not eligible to submit Listings', 409, 'MARKETPLACE_SELLER_PARTICIPATION_NOT_ELIGIBLE');
      }
      const now = nowIso();
      db.prepare(`UPDATE marketplace_listings SET status = 'PENDING_REVIEW', version = version + 1,
        submitted_at = ?, updated_by = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND version = ? AND status = 'DRAFT'`)
        .run(now, actorId, now, String(listingId), orgId, expectedVersion);
      db.prepare(`INSERT INTO marketplace_listing_commands
        (id, organization_id, idempotency_key, payload_hash, listing_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), orgId, idempotencyKey, payloadHash, String(listingId), now);
      audit(String(chatId), 'marketplace.listing.submitted', 'marketplace_listing', String(listingId),
        { previousVersion: expectedVersion, version: expectedVersion + 1, status: 'PENDING_REVIEW' },
        { organizationId: orgId, actorId });
      const updated = db.prepare('SELECT * FROM marketplace_listings WHERE id = ?').get(String(listingId));
      db.exec('COMMIT');
      return { listing: listingFromRow(updated), duplicate: false };
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }

  return { getParticipation, requestParticipation, listListings, createDraft, submitDraft };
}
