import assert from 'node:assert/strict';
import { reconcileCatalogSnapshots, applyCatalogConflictResolutions } from '../app/src/products/catalog-reconciliation.js';

const base = [{ id: 'p1', name: 'Coffee', category: 'Beans', price: 100, stock: 10, stock_revision: 1 }];
const local = [{ id: 'p1', name: 'Coffee — washed', category: 'Beans', price: 100, stock: 10, stock_revision: 1 }, { id: 'p2', name: 'Tea', price: 80 }];
const remote = [{ id: 'p1', name: 'Coffee', category: 'Specialty', price: 120, stock: 8, stock_revision: 2 }];
const merged = reconcileCatalogSnapshots({ base, local, remote });
assert.equal(merged.canSubmit, false);
assert.equal(merged.products.find(p => p.id === 'p1').name, 'Coffee — washed');
assert.equal(merged.products.find(p => p.id === 'p1').category, 'Specialty');
assert.equal(merged.products.find(p => p.id === 'p1').price, 120);
assert.equal(merged.products.find(p => p.id === 'p1').stock, 8);
assert.equal(merged.products.some(p => p.id === 'p2'), true);
assert.ok(merged.conflicts.some(c => c.kind === 'inventory-authority-required' && c.field === 'stock'));
const inventoryConflicts = merged.conflicts.filter(c => c.kind === 'inventory-authority-required');
assert.ok(inventoryConflicts.some(c => c.field === 'stock'));
assert.ok(inventoryConflicts.some(c => c.field === 'stock_revision'));
const inventoryAccepted = applyCatalogConflictResolutions(merged,
  Object.fromEntries(inventoryConflicts.map(c => [c.conflictId, 'refresh-inventory'])));
assert.equal(inventoryAccepted.canSubmit, true, 'a confirmed Inventory refresh can accept the current server Catalog stock revision');
assert.equal(inventoryAccepted.products.find(p => p.id === 'p1').stock, 8,
  'the reconciliation retains the server Catalog compatibility projection rather than copying a balance into Catalog');

const fieldConflict = reconcileCatalogSnapshots({ base: [{ id: 'p1', name: 'Coffee', price: 100 }], local: [{ id: 'p1', name: 'Local name', price: 100 }], remote: [{ id: 'p1', name: 'Remote name', price: 100 }] });
assert.equal(fieldConflict.conflicts.length, 1);
assert.equal(fieldConflict.conflicts[0].field, 'name');
const chosen = applyCatalogConflictResolutions(fieldConflict, { [fieldConflict.conflicts[0].conflictId]: 'local' });
assert.equal(chosen.canSubmit, true);
assert.equal(chosen.products[0].name, 'Local name');

const addConflict = reconcileCatalogSnapshots({ base: [], local: [{ id: 'same-id', name: 'Local' }], remote: [{ id: 'same-id', name: 'Remote' }] });
assert.equal(addConflict.conflicts[0].kind, 'concurrent-add');
assert.equal(applyCatalogConflictResolutions(addConflict, { [addConflict.conflicts[0].conflictId]: 'remote' }).products[0].name, 'Remote');

const deleteEdit = reconcileCatalogSnapshots({ base: [{ id: 'p1', name: 'Original' }], local: [], remote: [{ id: 'p1', name: 'Edited remotely' }] });
assert.equal(deleteEdit.conflicts[0].kind, 'delete-versus-edit');
assert.equal(applyCatalogConflictResolutions(deleteEdit, { [deleteEdit.conflicts[0].conflictId]: 'delete' }).products.length, 0);

const remoteDeleteEdit = reconcileCatalogSnapshots({ base: [{ id: 'p1', name: 'Original' }], local: [{ id: 'p1', name: 'Edited locally' }], remote: [] });
assert.equal(remoteDeleteEdit.conflicts[0].kind, 'delete-versus-edit');
assert.equal(applyCatalogConflictResolutions(remoteDeleteEdit, { [remoteDeleteEdit.conflicts[0].conflictId]: 'remote' }).products.length, 0, 'choosing the remotely deleted state must remove the product');

assert.throws(() => reconcileCatalogSnapshots({ base: [], local: [{ id: 'x' }, { id: 'x' }], remote: [] }), /duplicate product ID/);
assert.throws(() => reconcileCatalogSnapshots({ base: null, local: [], remote: [] }), /snapshot must be an array/);
console.log('PASS: Catalog three-way merge, conflict choices, add/delete races and Inventory authority guard');