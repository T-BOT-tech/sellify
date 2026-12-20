import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-offering-composition-'));
const dbPath = path.join(tempDir, 'sellify.sqlite');
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = dbPath;

let child = null;
let childOutput = '';

async function freePort() {
  const server = createNetServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(baseUrl) {
  let lastError;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error('Backend exited before becoming healthy (exit ' + child.exitCode + ')\n' + childOutput);
    }
    try {
      const response = await fetch(baseUrl + '/health');
      if (response.ok) return;
      lastError = new Error('Health endpoint returned ' + response.status);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Backend did not become healthy: ' + (lastError?.message || 'unknown error') + '\n' + childOutput);
}

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const owner = await store.getOrCreateUserByTelegram('offering-owner-' + Date.now(), 'Offering Owner');
  const tenant = await store.createTenantForUser({
    userId: owner.id,
    sellerName: 'Offering Composition Test',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const otherOwner = await store.getOrCreateUserByTelegram('offering-other-' + Date.now(), 'Other Offering Owner');
  const otherTenant = await store.createTenantForUser({
    userId: otherOwner.id,
    sellerName: 'Other Offering Tenant',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });

  const manager = await store.getOrCreateUserByTelegram('offering-manager-' + Date.now(), 'Offering Manager');
  await store.ensureMembership(manager.id, tenant.chatId, 'manager');
  const staff = await store.getOrCreateUserByTelegram('offering-staff-' + Date.now(), 'Offering Staff');
  await store.ensureMembership(staff.id, tenant.chatId, 'staff');

  const ownerSession = await store.createSession({
    userId: owner.id, chatId: tenant.chatId, deviceName: 'Offering owner regression',
  });
  const managerSession = await store.createSession({
    userId: manager.id, chatId: tenant.chatId, deviceName: 'Offering manager regression',
  });
  const staffSession = await store.createSession({
    userId: staff.id, chatId: tenant.chatId, deviceName: 'Offering staff regression',
  });
  const otherSession = await store.createSession({
    userId: otherOwner.id, chatId: otherTenant.chatId, deviceName: 'Other tenant offering regression',
  });

  const catalogSeed = [
    { id: 'coffee-beans', name: 'Coffee beans', item_type: 'product', price: 250, stock: 0, unit: 'kg', quantity_precision: 2 },
    { id: 'installation', name: 'Installation service', item_type: 'service', price: 500, stock: 0, unit: 'visit', quantity_precision: 0 },
    { id: 'warranty-basic', name: 'Basic warranty', item_type: 'service', price: 100, stock: 0, unit: 'plan', quantity_precision: 0 },
    { id: 'warranty-plus', name: 'Extended warranty', item_type: 'service', price: 200, stock: 0, unit: 'plan', quantity_precision: 0 },
  ];
  await store.saveCatalog(tenant.chatId, catalogSeed);
  await store.saveCatalog(otherTenant.chatId, [
    { id: 'foreign-only-item', name: 'Foreign tenant item', item_type: 'product', price: 100, stock: 0, unit: 'piece', quantity_precision: 0 },
  ]);

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, ['backend/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      SELLIFY_DATA_DIR: tempDir,
      SELLIFY_DB_PATH: dbPath,
      NODE_ENV: 'test',
      RATE_LIMIT_MAX_WRITES: '500',
      SERVE_STATIC: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => { childOutput += chunk.toString(); });
  child.stderr.on('data', chunk => { childOutput += chunk.toString(); });
  await waitForHealth(baseUrl);

  const before = {
    inventory: store.getDatabaseForTests().prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n,
    bookings: store.getDatabaseForTests().prepare('SELECT COUNT(*) AS n FROM service_bookings').get().n,
    payments: store.getDatabaseForTests().prepare('SELECT COUNT(*) AS n FROM payments').get().n,
  };


  const pathFor = chatId => '/tenants/' + encodeURIComponent(chatId) + '/offerings';
  const ownerHeaders = { Authorization: 'Bearer ' + ownerSession.token, 'Content-Type': 'application/json' };
  const managerHeaders = { Authorization: 'Bearer ' + managerSession.token, 'Content-Type': 'application/json' };
  const staffHeaders = { Authorization: 'Bearer ' + staffSession.token, 'Content-Type': 'application/json' };
  const otherHeaders = { Authorization: 'Bearer ' + otherSession.token, 'Content-Type': 'application/json' };

  const unauthenticated = await fetch(baseUrl + pathFor(tenant.chatId));
  assert.equal(unauthenticated.status, 401, 'Offering reads must require a tenant session');

  const baseComponents = [
    {
      componentKey: 'coffee',
      catalogItemId: 'coffee-beans',
      selectionMode: 'REQUIRED',
      quantityMode: 'SELECTABLE',
      defaultQuantity: '1.25',
      minQuantity: '0.25',
      maxQuantity: '5.00',
      quantityStep: '0.25',
      priceTreatment: 'CHARGEABLE',
      displayOrder: 0,
    },
    {
      componentKey: 'installation',
      catalogItemId: 'installation',
      selectionMode: 'OPTIONAL',
      quantityMode: 'FIXED',
      defaultQuantity: '1',
      priceTreatment: 'INCLUDED',
      dependsOnComponentKey: 'coffee',
      displayOrder: 1,
    },
    {
      componentKey: 'warranty-basic',
      catalogItemId: 'warranty-basic',
      selectionMode: 'ALTERNATIVE',
      selectionGroupKey: 'warranty',
      quantityMode: 'FIXED',
      defaultQuantity: '1',
      priceTreatment: 'CHARGEABLE',
      displayOrder: 2,
    },
    {
      componentKey: 'warranty-plus',
      catalogItemId: 'warranty-plus',
      selectionMode: 'ALTERNATIVE',
      selectionGroupKey: 'warranty',
      quantityMode: 'FIXED',
      defaultQuantity: '1',
      priceTreatment: 'CHARGEABLE',
      displayOrder: 3,
    },
  ];
  const groups = [{ groupKey: 'warranty', label: 'Warranty choice', minSelect: 1, maxSelect: 1 }];

  const createBody = {
    idempotencyKey: 'offering-create-001',
    name: 'Coffee and installation proposition',
    description: 'A required physical product with optional service and a warranty choice.',
    components: baseComponents,
    groups,
  };
  const createdResponse = await fetch(baseUrl + pathFor(tenant.chatId), {
    method: 'POST', headers: ownerHeaders, body: JSON.stringify(createBody),
  });
  assert.equal(createdResponse.status, 201, 'owner can create an Offering draft');
  const createdBody = await createdResponse.json();
  const offeringId = createdBody.offering.id;
  assert.ok(offeringId);
  assert.equal(createdBody.offering.status, 'DRAFT');
  assert.equal(createdBody.offering.currentDraftVersion, 1);
  const draftV1 = createdBody.offering.versions.find(version => version.versionNumber === 1);
  assert.equal(draftV1.status, 'DRAFT');
  assert.equal(draftV1.components.length, 4);
  assert.equal(draftV1.components.find(component => component.componentKey === 'coffee').itemType, 'product');
  assert.equal(draftV1.components.find(component => component.componentKey === 'installation').itemType, 'service');
  assert.equal(draftV1.components.find(component => component.componentKey === 'coffee').defaultQuantity, '1.25');
  assert.equal(draftV1.components.find(component => component.componentKey === 'coffee').quantityPrecision, 2);
  assert.equal(draftV1.groups[0].maxSelect, 1);

  const replayCreate = await fetch(baseUrl + pathFor(tenant.chatId), {
    method: 'POST', headers: ownerHeaders, body: JSON.stringify(createBody),
  });
  assert.equal(replayCreate.status, 200, 'same create idempotency key must replay');
  const replayCreateBody = await replayCreate.json();
  assert.equal(replayCreateBody.offering.id, offeringId);
  assert.equal(replayCreateBody.offering.replayed, true);

  const managerList = await fetch(baseUrl + pathFor(tenant.chatId), { headers: managerHeaders });
  assert.equal(managerList.status, 200, 'manager can view tenant Offerings');
  assert.equal((await managerList.json()).offerings.length, 1);

  const staffWrite = await fetch(baseUrl + pathFor(tenant.chatId), {
    method: 'POST', headers: staffHeaders,
    body: JSON.stringify({ ...createBody, idempotencyKey: 'staff-must-not-create' }),
  });
  assert.equal(staffWrite.status, 403, 'staff without Offering management permission cannot create Offerings');

  const crossTenantRead = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId), {
    headers: otherHeaders,
  });
  assert.ok([401, 403].includes(crossTenantRead.status), 'a session for another tenant cannot read this Offering');

  const invalidQuantity = await fetch(baseUrl + pathFor(tenant.chatId), {
    method: 'POST', headers: ownerHeaders,
    body: JSON.stringify({
      ...createBody,
      idempotencyKey: 'invalid-quantity',
      components: [{ componentKey: 'bad-quantity', catalogItemId: 'coffee-beans', defaultQuantity: '1.251' }],
      groups: [],
    }),
  });
  assert.equal(invalidQuantity.status, 400);
  assert.equal((await invalidQuantity.json()).error.code, 'OFFERING_COMPONENT_QUANTITY_INVALID');

  const foreignComponent = await fetch(baseUrl + pathFor(tenant.chatId), {
    method: 'POST', headers: ownerHeaders,
    body: JSON.stringify({
      ...createBody,
      idempotencyKey: 'foreign-component',
      components: [{ componentKey: 'foreign', catalogItemId: 'foreign-only-item', defaultQuantity: '1' }],
      groups: [],
    }),
  });
  assert.equal(foreignComponent.status, 404);
  assert.equal((await foreignComponent.json()).error.code, 'CATALOG_COMPONENT_NOT_FOUND');

  const invalidGroup = await fetch(baseUrl + pathFor(tenant.chatId), {
    method: 'POST', headers: ownerHeaders,
    body: JSON.stringify({
      ...createBody,
      idempotencyKey: 'invalid-group',
      components: baseComponents,
      groups: [{ groupKey: 'warranty', minSelect: 2, maxSelect: 1 }],
    }),
  });
  assert.equal(invalidGroup.status, 400);
  assert.equal((await invalidGroup.json()).error.code, 'OFFERING_GROUP_CARDINALITY_INVALID');

  const updateV1 = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId), {
    method: 'PATCH', headers: ownerHeaders,
    body: JSON.stringify({
      idempotencyKey: 'offering-update-v1',
      expectedRecordVersion: 1,
      name: 'Coffee and installation proposition',
      description: 'Validated draft before first publication.',
      components: baseComponents,
      groups,
    }),
  });
  assert.equal(updateV1.status, 200, 'draft can be updated with optimistic version');
  const updatedV1 = (await updateV1.json()).offering.versions.find(version => version.versionNumber === 1);
  assert.equal(updatedV1.recordVersion, 2);

  const publishV1Body = { idempotencyKey: 'offering-publish-v1', expectedRecordVersion: 2 };
  const publishV1 = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/publish', {
    method: 'POST', headers: managerHeaders, body: JSON.stringify(publishV1Body),
  });
  assert.equal(publishV1.status, 200, 'manager can publish a validated Offering version');
  const publishedV1 = (await publishV1.json()).offering;
  assert.equal(publishedV1.status, 'PUBLISHED');
  assert.equal(publishedV1.currentPublishedVersion, 1);

  const publishReplay = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/publish', {
    method: 'POST', headers: managerHeaders, body: JSON.stringify(publishV1Body),
  });
  assert.equal(publishReplay.status, 200);
  assert.equal((await publishReplay.json()).offering.replayed, true);

  const publishedEdit = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId), {
    method: 'PATCH', headers: ownerHeaders,
    body: JSON.stringify({
      idempotencyKey: 'published-edit-denied',
      expectedRecordVersion: 2,
      components: baseComponents,
      groups,
    }),
  });
  assert.equal(publishedEdit.status, 409, 'published Offering versions are immutable');

  const newDraft = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/versions', {
    method: 'POST', headers: ownerHeaders,
    body: JSON.stringify({ idempotencyKey: 'offering-draft-v2', expectedPublishedVersion: 1 }),
  });
  assert.equal(newDraft.status, 201);
  let current = (await newDraft.json()).offering;
  assert.equal(current.currentDraftVersion, 2);

  const revisedCatalog = catalogSeed.map(item => item.id === 'coffee-beans'
    ? { ...item, unit: 'g', quantity_precision: 3 }
    : item);
  await store.saveCatalog(tenant.chatId, revisedCatalog);
  current = await store.getOffering(tenant.chatId, offeringId);
  const staleV2 = current.versions.find(version => version.versionNumber === 2);
  assert.equal(staleV2.catalogValidation.isFresh, false, 'Catalog unit/precision changes make the draft stale');
  assert.ok(staleV2.catalogValidation.reasonCodes.some(reason => reason.code === 'CATALOG_COMPONENT_UNIT_CHANGED'));

  const stalePublish = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/publish', {
    method: 'POST', headers: ownerHeaders,
    body: JSON.stringify({ idempotencyKey: 'stale-publish', expectedRecordVersion: 1 }),
  });
  assert.equal(stalePublish.status, 409, 'stale Catalog snapshots cannot be published');
  assert.equal((await stalePublish.json()).error.code, 'OFFERING_CATALOG_STALE');

  const revisedComponents = baseComponents.map(component => component.componentKey === 'coffee'
    ? { ...component, defaultQuantity: '1.250', minQuantity: '0.250', maxQuantity: '5.000', quantityStep: '0.250' }
    : component);
  const updateV2 = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId), {
    method: 'PATCH', headers: ownerHeaders,
    body: JSON.stringify({
      idempotencyKey: 'offering-update-v2',
      expectedRecordVersion: 1,
      name: 'Coffee and installation proposition',
      description: 'Revalidated against the current Catalog unit and precision.',
      components: revisedComponents,
      groups,
    }),
  });
  assert.equal(updateV2.status, 200);
  const updatedV2 = (await updateV2.json()).offering.versions.find(version => version.versionNumber === 2);
  assert.equal(updatedV2.recordVersion, 2);
  assert.equal(updatedV2.catalogValidation.isFresh, true);

  const publishV2 = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/publish', {
    method: 'POST', headers: managerHeaders,
    body: JSON.stringify({ idempotencyKey: 'offering-publish-v2', expectedRecordVersion: 2 }),
  });
  assert.equal(publishV2.status, 200);
  current = (await publishV2.json()).offering;
  assert.equal(current.currentPublishedVersion, 2);
  assert.equal(current.versions.find(version => version.versionNumber === 1).status, 'SUPERSEDED');
  assert.equal(current.versions.find(version => version.versionNumber === 2).status, 'PUBLISHED');

  // Retiring a Catalog item preserves the identity/history row but makes
  // every Offering version that depends on it stale for future publication.
  await store.saveCatalog(tenant.chatId, revisedCatalog.filter(item => item.id !== 'coffee-beans'));
  current = await store.getOffering(tenant.chatId, offeringId);
  const retiredCatalogV2 = current.versions.find(version => version.versionNumber === 2);
  assert.equal(retiredCatalogV2.catalogValidation.isFresh, false);
  assert.ok(retiredCatalogV2.catalogValidation.reasonCodes.some(reason => reason.code === 'CATALOG_COMPONENT_NOT_FOUND'));

  const suspended = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/suspend', {
    method: 'POST', headers: managerHeaders,
    body: JSON.stringify({
      idempotencyKey: 'offering-suspend',
      expectedOfferingVersion: current.rowVersion,
      reason: 'Temporary commercial pause',
    }),
  });
  assert.equal(suspended.status, 200);
  current = (await suspended.json()).offering;
  assert.equal(current.status, 'SUSPENDED');

  const retired = await fetch(baseUrl + pathFor(tenant.chatId) + '/' + encodeURIComponent(offeringId) + '/retire', {
    method: 'POST', headers: managerHeaders,
    body: JSON.stringify({
      idempotencyKey: 'offering-retire',
      expectedOfferingVersion: current.rowVersion,
      reason: 'Retired after regression scenario',
    }),
  });
  assert.equal(retired.status, 200);
  current = (await retired.json()).offering;
  assert.equal(current.status, 'RETIRED');

  const after = {
    inventory: store.getDatabaseForTests().prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n,
    bookings: store.getDatabaseForTests().prepare('SELECT COUNT(*) AS n FROM service_bookings').get().n,
    payments: store.getDatabaseForTests().prepare('SELECT COUNT(*) AS n FROM payments').get().n,
  };
  assert.deepEqual(after, before, 'Offering creation, publication and retirement must not create Inventory, Booking or Payment records');

  const offeringAudit = await store.listAuditEvents(tenant.chatId, 100, { entityType: 'offering' });
  assert.ok(offeringAudit.some(event => event.action === 'offering.published'));
  assert.ok(offeringAudit.some(event => event.action === 'offering.suspended'));
  assert.ok(offeringAudit.some(event => event.action === 'offering.retired'));

  console.log('Offering Composition API, tenancy, versioning, Catalog freshness and authority-boundary regression: PASS');
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  }
  await rm(tempDir, { recursive: true, force: true });
}
