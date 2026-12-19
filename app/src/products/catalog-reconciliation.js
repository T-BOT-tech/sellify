// Catalog three-way reconciliation primitives.
// Pure domain logic: no storage, network, UI, or inventory writes.
// The caller must persist the base/local/remote snapshots and obtain an
// explicit resolution for every returned conflict before retrying a write.

const INVENTORY_FIELDS = new Set(['stock', 'stock_revision', 'inventory_quantity', 'available_quantity', 'reserved_quantity', 'committed_quantity']);

function clone(value) { return value === undefined ? undefined : structuredClone(value); }

function equal(a, b) {
  if (Object.is(a, b)) return true;
  if (a === undefined || b === undefined || a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  const ak = Object.keys(a).sort(); const bk = Object.keys(b).sort();
  return ak.length === bk.length && ak.every((key, i) => key === bk[i] && equal(a[key], b[key]));
}

function byId(snapshot, label) {
  if (!Array.isArray(snapshot)) throw new TypeError(label + ' catalog snapshot must be an array');
  const result = new Map();
  for (const product of snapshot) {
    if (!product || typeof product.id !== 'string' || !product.id.trim()) throw new TypeError(label + ' catalog products must have non-empty string IDs');
    if (result.has(product.id)) throw new Error(label + ' catalog contains duplicate product ID: ' + product.id);
    result.set(product.id, product);
  }
  return result;
}

function conflict(id, field, kind, base, local, remote, allowedResolutions) {
  return { conflictId: encodeURIComponent(id) + '::' + encodeURIComponent(field) + '::' + kind, productId: id, field, kind, base: clone(base), local: clone(local), remote: clone(remote), allowedResolutions };
}

/** Merge non-overlapping descriptive edits and surface all unsafe races. */
export function reconcileCatalogSnapshots({ base, local, remote }) {
  const baseById = byId(base, 'base'); const localById = byId(local, 'local'); const remoteById = byId(remote, 'remote');
  const ids = new Set([...baseById.keys(), ...localById.keys(), ...remoteById.keys()]);
  const merged = []; const conflicts = [];
  for (const id of [...ids].sort()) {
    const b = baseById.get(id); const l = localById.get(id); const r = remoteById.get(id);
    if (!b) {
      if (l && r) {
        if (equal(l, r)) merged.push(clone(r));
        else { conflicts.push(conflict(id, '$product', 'concurrent-add', undefined, l, r, ['local', 'remote'])); merged.push(clone(r)); }
      } else if (l || r) merged.push(clone(l || r));
      continue;
    }
    if (!l && !r) continue;
    if (!l || !r) {
      const survivor = l || r;
      if (equal(survivor, b)) continue;
      conflicts.push(conflict(id, '$product', 'delete-versus-edit', b, l, r, ['local', 'remote', 'delete']));
      if (r) merged.push(clone(r));
      continue;
    }
    const result = {}; const fields = new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
    for (const field of [...fields].sort()) {
      const bv = b[field]; const lv = l[field]; const rv = r[field];
      const localChanged = !equal(lv, bv); const remoteChanged = !equal(rv, bv);
      if (INVENTORY_FIELDS.has(field)) {
        if (localChanged || remoteChanged) {
          if (!equal(lv, rv)) conflicts.push(conflict(id, field, 'inventory-authority-required', bv, lv, rv, ['refresh-inventory']));
          if (rv !== undefined) result[field] = clone(rv);
        } else if (rv !== undefined) result[field] = clone(rv);
        continue;
      }
      if (localChanged && remoteChanged && !equal(lv, rv)) {
        conflicts.push(conflict(id, field, 'field-edit', bv, lv, rv, ['local', 'remote']));
        if (rv !== undefined) result[field] = clone(rv);
      } else { const chosen = localChanged ? lv : rv; if (chosen !== undefined) result[field] = clone(chosen); }
    }
    merged.push(result);
  }
  return { products: merged, conflicts, canSubmit: conflicts.length === 0, summary: { baseCount: baseById.size, localCount: localById.size, remoteCount: remoteById.size, mergedCount: merged.length, conflictCount: conflicts.length } };
}

/** Apply explicit choices. Inventory conflicts require a separate authority refresh. */
export function applyCatalogConflictResolutions(result, resolutions = {}) {
  if (!result || !Array.isArray(result.products) || !Array.isArray(result.conflicts)) throw new TypeError('A reconciliation result is required');
  const products = new Map(result.products.map(product => [product.id, clone(product)])); const unresolved = [];
  for (const item of result.conflicts) {
    const choice = resolutions[item.conflictId];
    if (!choice || !item.allowedResolutions.includes(choice) || choice === 'refresh-inventory') { unresolved.push(item); continue; }
    if (item.field === '$product') {
      if (choice === 'local' && item.local) products.set(item.productId, clone(item.local));
      else if (choice === 'remote' && item.remote) products.set(item.productId, clone(item.remote));
      else if (choice === 'delete') products.delete(item.productId);
      continue;
    }
    const product = products.get(item.productId);
    if (!product) { unresolved.push(item); continue; }
    const value = choice === 'local' ? item.local : item.remote;
    if (value === undefined) delete product[item.field]; else product[item.field] = clone(value);
  }
  return { products: [...products.values()], conflicts: unresolved, canSubmit: unresolved.length === 0, summary: { ...result.summary, mergedCount: products.size, conflictCount: unresolved.length } };
}