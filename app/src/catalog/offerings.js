import { config, currentStaff } from '../state.js';
import { hasPermission } from '../auth/permissions.js';
import { escapeHtml, escapeAttr, uid } from '../utils/index.js';

let offeringCache = [];
let catalogItems = [];
let editingOfferingId = null;
let editingVersionNumber = null;
let editingRecordVersion = null;

function baseUrl() {
  return (config.syncUrl || window.location.origin).replace(/\/$/, '');
}

function headers() {
  return {
    'Content-Type': 'application/json',
    ...(config.sessionToken ? { Authorization: 'Bearer ' + config.sessionToken } : {}),
  };
}

async function request(path, options = {}) {
  const response = await fetch(baseUrl() + path, {
    ...options,
    headers: { ...headers(), ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'Request failed (' + response.status + ')');
    error.code = body?.error?.code;
    error.status = response.status;
    error.details = body?.error?.details;
    throw error;
  }
  return body;
}

function canView() {
  return Boolean(config.chatId && config.sessionToken
    && hasPermission(currentStaff?.role || 'owner', 'b2b:offerings:view'));
}

function canManage() {
  return Boolean(config.chatId && config.sessionToken
    && hasPermission(currentStaff?.role || 'owner', 'b2b:offerings:manage'));
}

function canPublish() {
  return Boolean(config.chatId && config.sessionToken
    && hasPermission(currentStaff?.role || 'owner', 'b2b:offerings:publish'));
}

function setMessage(message, isError = false) {
  const target = document.getElementById('offeringMessage');
  if (!target) return;
  target.textContent = message || '';
  target.style.color = isError ? 'var(--danger, #b42318)' : '';
}

function offeringPath(offeringId = '') {
  const base = '/tenants/' + encodeURIComponent(config.chatId) + '/offerings';
  return offeringId ? base + '/' + encodeURIComponent(offeringId) : base;
}

function currentDraft(offering) {
  return offering?.versions?.find(version => version.versionNumber === offering.currentDraftVersion) || null;
}

function currentPublished(offering) {
  return offering?.versions?.find(version => version.versionNumber === offering.currentPublishedVersion) || null;
}

function catalogOptions(selectedId) {
  return '<option value="">Select Catalog product or service…</option>' + catalogItems.map(item => {
    const itemType = String(item.item_type || item.itemType || 'product').toLowerCase();
    const unit = item.unit ? ' · ' + item.unit : '';
    const precision = Number(item.quantity_precision ?? item.quantityPrecision ?? 0);
    const label = (item.name || item.id) + ' · ' + itemType + unit + ' · precision ' + precision;
    return '<option value="' + escapeAttr(item.id) + '"' + (String(item.id) === String(selectedId || '') ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
  }).join('');
}

function toggleComponentFields(row) {
  const quantityMode = row.querySelector('[data-field="quantityMode"]')?.value || 'FIXED';
  const selectionMode = row.querySelector('[data-field="selectionMode"]')?.value || 'REQUIRED';
  const quantityFields = row.querySelector('.selectable-quantity-fields');
  const groupFields = row.querySelector('.alternative-group-fields');
  if (quantityFields) quantityFields.style.display = quantityMode === 'SELECTABLE' ? 'grid' : 'none';
  if (groupFields) groupFields.style.display = selectionMode === 'ALTERNATIVE' ? 'grid' : 'none';
}

function updateCatalogHint(row) {
  const select = row.querySelector('[data-field="catalogItemId"]');
  const hint = row.querySelector('[data-catalog-hint]');
  if (!select || !hint) return;
  const item = catalogItems.find(candidate => String(candidate.id) === String(select.value));
  if (!item) {
    hint.textContent = 'Unit and precision are inherited from Catalog.';
    return;
  }
  const type = String(item.item_type || item.itemType || 'product').toLowerCase();
  const unit = item.unit || 'no unit';
  const precision = Number(item.quantity_precision ?? item.quantityPrecision ?? 0);
  hint.textContent = type + ' · ' + unit + ' · ' + precision + ' decimal places (Catalog-owned)';
}

function addComponentRow(component = {}, group = {}) {
  const container = document.getElementById('offeringComponents');
  if (!container) return;
  const key = component.componentKey || ('component-' + uid().slice(0, 8));
  const selectionMode = component.selectionMode || 'REQUIRED';
  const quantityMode = component.quantityMode || 'FIXED';
  const row = document.createElement('div');
  row.className = 'table-card offering-component-row';
  row.setAttribute('data-component-row', '');
  row.style.cssText = 'padding:12px;margin:10px 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px;align-items:end;';
  row.innerHTML = `
    <label>Component key
      <input data-field="componentKey" type="text" maxlength="80" value="${escapeAttr(key)}" placeholder="e.g. main-item">
    </label>
    <label>Catalog item
      <select data-field="catalogItemId">${catalogOptions(component.catalogItemId)}</select>
    </label>
    <label>Selection
      <select data-field="selectionMode">
        <option value="REQUIRED" ${selectionMode === 'REQUIRED' ? 'selected' : ''}>Required</option>
        <option value="OPTIONAL" ${selectionMode === 'OPTIONAL' ? 'selected' : ''}>Optional</option>
        <option value="ALTERNATIVE" ${selectionMode === 'ALTERNATIVE' ? 'selected' : ''}>Alternative group</option>
      </select>
    </label>
    <label>Quantity mode
      <select data-field="quantityMode">
        <option value="FIXED" ${quantityMode === 'FIXED' ? 'selected' : ''}>Fixed</option>
        <option value="SELECTABLE" ${quantityMode === 'SELECTABLE' ? 'selected' : ''}>Selectable</option>
      </select>
    </label>
    <label>Default quantity
      <input data-field="defaultQuantity" type="number" min="0" step="any" value="${escapeAttr(component.defaultQuantity ?? '1')}">
    </label>
    <div class="selectable-quantity-fields" style="display:none;grid-column:1/-1;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;">
      <label>Minimum
        <input data-field="minQuantity" type="number" min="0" step="any" value="${escapeAttr(component.minQuantity ?? '1')}">
      </label>
      <label>Maximum
        <input data-field="maxQuantity" type="number" min="0" step="any" value="${escapeAttr(component.maxQuantity ?? '1')}">
      </label>
      <label>Step
        <input data-field="quantityStep" type="number" min="0" step="any" value="${escapeAttr(component.quantityStep ?? '1')}">
      </label>
    </div>
    <div class="alternative-group-fields" style="display:none;grid-column:1/-1;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;">
      <label>Group key
        <input data-field="selectionGroupKey" type="text" maxlength="80" value="${escapeAttr(component.selectionGroupKey || '')}" placeholder="e.g. warranty">
      </label>
      <label>Group label
        <input data-field="groupLabel" type="text" maxlength="200" value="${escapeAttr(group.label || '')}" placeholder="e.g. Warranty">
      </label>
      <label>Minimum selections
        <input data-field="groupMinSelect" type="number" min="1" step="1" value="${escapeAttr(group.minSelect ?? 1)}">
      </label>
      <label>Maximum selections
        <input data-field="groupMaxSelect" type="number" min="1" step="1" value="${escapeAttr(group.maxSelect ?? 1)}">
      </label>
    </div>
    <label>Price treatment
      <select data-field="priceTreatment">
        <option value="CHARGEABLE" ${(component.priceTreatment || 'CHARGEABLE') === 'CHARGEABLE' ? 'selected' : ''}>Chargeable</option>
        <option value="INCLUDED" ${component.priceTreatment === 'INCLUDED' ? 'selected' : ''}>Included</option>
        <option value="DISPLAY_ONLY" ${component.priceTreatment === 'DISPLAY_ONLY' ? 'selected' : ''}>Display only</option>
      </select>
    </label>
    <label>Depends on component key
      <input data-field="dependsOnComponentKey" type="text" maxlength="80" value="${escapeAttr(component.dependsOnComponentKey || '')}" placeholder="Optional">
    </label>
    <div style="grid-column:1/-1;display:flex;justify-content:space-between;gap:8px;align-items:center;">
      <small data-catalog-hint style="opacity:.75;">Unit and precision are inherited from Catalog.</small>
      <button type="button" class="table-remove" data-remove-component>Remove component</button>
    </div>
  `;
  container.appendChild(row);
  const catalogSelect = row.querySelector('[data-field="catalogItemId"]');
  if (catalogSelect) catalogSelect.value = component.catalogItemId || '';
  toggleComponentFields(row);
  updateCatalogHint(row);
}

function updatePricingModeFields() {
  const mode = document.getElementById('offeringPricingMode')?.value || 'COMPONENT_SUM';
  const fixedFields = document.getElementById('offeringFixedBundlePriceFields');
  const componentSumFields = document.getElementById('offeringComponentSumPolicyFields');
  const help = document.getElementById('offeringPricingModeHelp');
  if (fixedFields) fixedFields.style.display = mode === 'FIXED_BUNDLE' ? '' : 'none';
  if (componentSumFields) componentSumFields.style.display = mode === 'COMPONENT_SUM' ? '' : 'none';
  if (mode === 'COMPONENT_SUM') {
    const fixedBundlePrice = document.getElementById('offeringFixedBundlePrice');
    if (fixedBundlePrice) fixedBundlePrice.value = '';
  } else {
    const includedPolicy = document.getElementById('offeringIncludedComponentPolicy');
    if (includedPolicy) includedPolicy.value = '';
  }
  if (help) help.textContent = mode === 'FIXED_BUNDLE'
    ? 'The fixed base price is charged once per Offering selection. INCLUDED components are covered by it; CHARGEABLE components are separately priced add-ons; DISPLAY_ONLY components are informational. Optional and alternative choices do not change the base price. INCLUDED component quantities must be fixed.'
    : 'Component-sum pricing evaluates CHARGEABLE components individually. INCLUDED components require an explicit zero-incremental policy.';

}

function collectDraftDefinition() {
  const rows = [...(document.getElementById('offeringComponents')?.querySelectorAll('[data-component-row]') || [])];
  if (!rows.length) throw new Error('Add at least one Product or Service component.');
  const groupMap = new Map();
  const components = rows.map((row, index) => {
    const value = field => row.querySelector('[data-field="' + field + '"]')?.value ?? '';
    const selectionMode = value('selectionMode') || 'REQUIRED';
    const quantityMode = value('quantityMode') || 'FIXED';
    const component = {
      componentKey: value('componentKey').trim(),
      catalogItemId: value('catalogItemId'),
      selectionMode,
      quantityMode,
      defaultQuantity: value('defaultQuantity'),
      priceTreatment: value('priceTreatment') || 'CHARGEABLE',
      displayOrder: index,
    };
    if (!component.componentKey || !component.catalogItemId) {
      throw new Error('Every component needs a unique key and a Catalog item.');
    }
    const dependency = value('dependsOnComponentKey').trim();
    if (dependency) component.dependsOnComponentKey = dependency;
    if (quantityMode === 'SELECTABLE') {
      component.minQuantity = value('minQuantity');
      component.maxQuantity = value('maxQuantity');
      component.quantityStep = value('quantityStep');
    }
    if (selectionMode === 'ALTERNATIVE') {
      const groupKey = value('selectionGroupKey').trim();
      if (!groupKey) throw new Error('Every alternative component needs a group key.');
      component.selectionGroupKey = groupKey;
      const group = {
        groupKey,
        label: value('groupLabel').trim(),
        minSelect: Number(value('groupMinSelect') || 1),
        maxSelect: Number(value('groupMaxSelect') || 1),
      };
      const previous = groupMap.get(groupKey);
      if (previous && (previous.minSelect !== group.minSelect
        || previous.maxSelect !== group.maxSelect || previous.label !== group.label)) {
        throw new Error('All components in the same alternative group must use identical group settings.');
      }
      groupMap.set(groupKey, group);
    }
    return component;
  });
  const pricingMode = document.getElementById('offeringPricingMode')?.value || 'COMPONENT_SUM';
  const fixedBundlePrice = document.getElementById('offeringFixedBundlePrice')?.value.trim() || '';
  const includedComponentPolicy = pricingMode === 'COMPONENT_SUM'
    ? (document.getElementById('offeringIncludedComponentPolicy')?.value || null)
    : null;
  if (pricingMode === 'FIXED_BUNDLE' && !fixedBundlePrice) {
    throw new Error('Enter the fixed bundle base price in the organization currency.');
  }
  return { components, groups: [...groupMap.values()], includedComponentPolicy, pricingMode, fixedBundlePrice };
}

function renderOfferingList() {
  const list = document.getElementById('offeringsList');
  if (!list) return;
  if (!offeringCache.length) {
    list.innerHTML = '<div class="empty">No Offerings yet. Create a reusable Product and Service proposition above.</div>';
    return;
  }
  list.innerHTML = offeringCache.map(offering => {
    const draft = currentDraft(offering);
    const published = currentPublished(offering);
    const stale = Boolean((draft && !draft.catalogValidation?.isFresh)
      || (published && !published.catalogValidation?.isFresh));
    const versionText = [
      published ? 'Published v' + published.versionNumber : '',
      draft ? 'Draft v' + draft.versionNumber : '',
    ].filter(Boolean).join(' · ') || 'No version';
    const activeVersion = draft || published;
    const componentCount = activeVersion?.components?.length || 0;
    const pricingSummary = activeVersion?.pricingMode === 'FIXED_BUNDLE'
      ? 'Fixed bundle · ' + (activeVersion.fixedBundleCurrency || '') + ' ' + (activeVersion.fixedBundlePrice || '')
      : 'Component-sum pricing';
    const actions = [];
    if (canManage() && draft) {
      actions.push('<button type="button" data-offering-action="edit" data-offering-id="' + escapeAttr(offering.id) + '">Edit draft</button>');
    }
    if (canPublish() && draft) {
      actions.push('<button type="button" data-offering-action="publish" data-offering-id="' + escapeAttr(offering.id) + '">Publish draft</button>');
    }
    if (canManage() && published && !draft && offering.status !== 'RETIRED') {
      actions.push('<button type="button" data-offering-action="revision" data-offering-id="' + escapeAttr(offering.id) + '">New revision</button>');
    }
    if (canPublish() && offering.status === 'PUBLISHED') {
      actions.push('<button type="button" data-offering-action="suspend" data-offering-id="' + escapeAttr(offering.id) + '">Suspend</button>');
    }
    if (canPublish() && offering.status !== 'RETIRED') {
      actions.push('<button type="button" class="table-remove" data-offering-action="retire" data-offering-id="' + escapeAttr(offering.id) + '">Retire</button>');
    }
    const warning = stale
      ? '<div class="account-notes" style="color:var(--danger,#b42318);">Catalog references changed. Revalidate a draft before publishing or using this composition.</div>'
      : '';
    return `
      <div class="table-card account-card">
        <div class="account-name">${escapeHtml(draft?.name || published?.name || 'Untitled Offering')} · ${escapeHtml(offering.status)}</div>
        <div class="account-contact">${escapeHtml(versionText)} · ${componentCount} components · ${escapeHtml(pricingSummary)}</div>
        ${(draft?.description || published?.description) ? '<div class="account-notes">' + escapeHtml(draft?.description || published?.description) + '</div>' : ''}
        ${warning}
        ${actions.length ? '<div class="table-actions">' + actions.join('') + '</div>' : ''}
      </div>
    `;
  }).join('');
}

async function loadOfferingCache() {
  const [offeringData, catalogData] = await Promise.all([
    request(offeringPath() + '?limit=100'),
    request('/catalog/' + encodeURIComponent(config.chatId)),
  ]);
  offeringCache = offeringData.offerings || [];
  catalogItems = catalogData.products || [];
}

export async function renderOfferings() {
  const panel = document.getElementById('offeringManagementPanel');
  if (!panel) return;
  const list = document.getElementById('offeringsList');
  const notice = document.getElementById('offeringAccessNotice');
  const newButton = document.getElementById('offeringNew');
  if (!config.chatId || !config.sessionToken) {
    if (notice) notice.textContent = 'Sign in to manage commercial Offerings.';
    if (list) list.innerHTML = '';
    if (newButton) newButton.style.display = 'none';
    return;
  }
  if (!canView()) {
    if (notice) notice.textContent = 'Offering access is not available for this role.';
    if (list) list.innerHTML = '';
    if (newButton) newButton.style.display = 'none';
    const builder = document.getElementById('offeringBuilder');
    if (builder) builder.style.display = 'none';
    return;
  }
  if (notice) notice.textContent = '';
  if (newButton) {
    newButton.style.display = canManage() ? '' : 'none';
    newButton.disabled = true;
  }
  if (list) list.innerHTML = '<div class="empty">Loading Offerings…</div>';
  try {
    await loadOfferingCache();
    renderOfferingList();
    if (newButton) newButton.disabled = false;
  } catch (error) {
    if (list) list.innerHTML = '<div class="empty">' + escapeHtml(error.message || 'Could not load Offerings.') + '</div>';
  }
}

function resetBuilder() {
  editingOfferingId = null;
  editingVersionNumber = null;
  editingRecordVersion = null;
  const builder = document.getElementById('offeringBuilder');
  if (builder) builder.style.display = 'none';
  const id = document.getElementById('offeringId');
  const version = document.getElementById('offeringVersionNumber');
  const recordVersion = document.getElementById('offeringRecordVersion');
  if (id) id.value = '';
  if (version) version.value = '';
  if (recordVersion) recordVersion.value = '';
  const name = document.getElementById('offeringName');
  const description = document.getElementById('offeringDescription');
  if (name) name.value = '';
  if (description) description.value = '';
  const components = document.getElementById('offeringComponents');
  if (components) components.innerHTML = '';
  const includedPolicy = document.getElementById('offeringIncludedComponentPolicy');
  if (includedPolicy) includedPolicy.value = '';
  const pricingMode = document.getElementById('offeringPricingMode');
  if (pricingMode) pricingMode.value = 'COMPONENT_SUM';
  const fixedBundlePrice = document.getElementById('offeringFixedBundlePrice');
  if (fixedBundlePrice) fixedBundlePrice.value = '';
  updatePricingModeFields();
  setMessage('');
}

function openNewBuilder() {
  if (!canManage()) return;
  if (!catalogItems.length) {
    setMessage('Load at least one Product or Service in Catalog before creating an Offering.', true);
    return;
  }
  resetBuilder();
  const builder = document.getElementById('offeringBuilder');
  if (builder) builder.style.display = 'block';
  const save = document.getElementById('offeringSaveDraft');
  if (save) save.textContent = 'Create draft';
  addComponentRow();
}

function openDraftEditor(offeringId) {
  if (!canManage()) return;
  const offering = offeringCache.find(item => item.id === offeringId);
  const draft = currentDraft(offering);
  if (!offering || !draft) {
    setMessage('There is no editable draft for this Offering.', true);
    return;
  }
  resetBuilder();
  editingOfferingId = offering.id;
  editingVersionNumber = draft.versionNumber;
  editingRecordVersion = draft.recordVersion;
  document.getElementById('offeringId').value = offering.id;
  document.getElementById('offeringVersionNumber').value = String(draft.versionNumber);
  document.getElementById('offeringRecordVersion').value = String(draft.recordVersion);
  document.getElementById('offeringName').value = draft.name || '';
  document.getElementById('offeringDescription').value = draft.description || '';
  const includedPolicy = document.getElementById('offeringIncludedComponentPolicy');
  if (includedPolicy) includedPolicy.value = draft.includedComponentPolicy || '';
  const pricingMode = document.getElementById('offeringPricingMode');
  if (pricingMode) pricingMode.value = draft.pricingMode || 'COMPONENT_SUM';
  const fixedBundlePrice = document.getElementById('offeringFixedBundlePrice');
  if (fixedBundlePrice) fixedBundlePrice.value = draft.fixedBundlePrice || '';
  updatePricingModeFields();
  const groups = new Map((draft.groups || []).map(group => [group.groupKey, group]));
  const container = document.getElementById('offeringComponents');
  container.innerHTML = '';
  draft.components.forEach(component => addComponentRow(component, groups.get(component.selectionGroupKey) || {}));
  document.getElementById('offeringBuilder').style.display = 'block';
  document.getElementById('offeringSaveDraft').textContent = 'Save draft changes';
}

async function saveDraft() {
  if (!canManage()) return;
  const wasEditing = Boolean(editingOfferingId);
  const name = document.getElementById('offeringName')?.value.trim() || '';
  const description = document.getElementById('offeringDescription')?.value.trim() || '';
  if (!name) throw new Error('Enter an Offering name.');
  const definition = collectDraftDefinition();
  const body = {
    idempotencyKey: uid(),
    name,
    description,
    includedComponentPolicy: definition.includedComponentPolicy,
    pricingMode: definition.pricingMode,
    fixedBundlePrice: definition.fixedBundlePrice,
    components: definition.components,
    groups: definition.groups,
  };
  let path = offeringPath();
  let method = 'POST';
  if (editingOfferingId) {
    path = offeringPath(editingOfferingId);
    method = 'PATCH';
    body.expectedRecordVersion = editingRecordVersion;
  }
  await request(path, { method, body: JSON.stringify(body) });
  resetBuilder();
  await renderOfferings();
  setMessage(wasEditing ? 'Draft updated.' : 'Offering draft created.');
}

async function publishDraft(offeringId) {
  if (!canPublish()) return;
  const offering = offeringCache.find(item => item.id === offeringId);
  const draft = currentDraft(offering);
  if (!offering || !draft) throw new Error('No draft version is available to publish.');
  await request(offeringPath(offeringId) + '/publish', {
    method: 'POST',
    body: JSON.stringify({ idempotencyKey: uid(), expectedRecordVersion: draft.recordVersion }),
  });
  await renderOfferings();
  setMessage('Offering version published.');
}

async function createRevision(offeringId) {
  if (!canManage()) return;
  const offering = offeringCache.find(item => item.id === offeringId);
  if (!offering || !offering.currentPublishedVersion) throw new Error('Publish an initial version before creating a revision.');
  await request(offeringPath(offeringId) + '/versions', {
    method: 'POST',
    body: JSON.stringify({ idempotencyKey: uid(), expectedPublishedVersion: offering.currentPublishedVersion }),
  });
  await renderOfferings();
  openDraftEditor(offeringId);
}

async function suspendOffering(offeringId) {
  if (!canPublish()) return;
  const offering = offeringCache.find(item => item.id === offeringId);
  if (!offering) return;
  await request(offeringPath(offeringId) + '/suspend', {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: uid(),
      expectedOfferingVersion: offering.rowVersion,
      reason: 'Paused by merchant',
    }),
  });
  await renderOfferings();
  setMessage('Offering suspended.');
}

async function retireOffering(offeringId) {
  if (!canPublish()) return;
  if (!window.confirm('Retire this Offering? It cannot be published again.')) return;
  const offering = offeringCache.find(item => item.id === offeringId);
  if (!offering) return;
  await request(offeringPath(offeringId) + '/retire', {
    method: 'POST',
    body: JSON.stringify({
      idempotencyKey: uid(),
      expectedOfferingVersion: offering.rowVersion,
      reason: 'Retired by merchant',
    }),
  });
  await renderOfferings();
  setMessage('Offering retired.');
}

function handleOfferingListClick(event) {
  const button = event.target.closest('[data-offering-action]');
  if (!button) return;
  const id = button.dataset.offeringId;
  const action = button.dataset.offeringAction;
  const handlers = {
    edit: () => openDraftEditor(id),
    publish: () => publishDraft(id),
    revision: () => createRevision(id),
    suspend: () => suspendOffering(id),
    retire: () => retireOffering(id),
  };
  const handler = handlers[action];
  if (handler) handler().catch(error => setMessage(error.message || 'Offering action failed.', true));
}

export function bindOfferingUI() {
  const newButton = document.getElementById('offeringNew');
  const refreshButton = document.getElementById('offeringRefresh');
  const addComponentButton = document.getElementById('offeringAddComponent');
  const saveButton = document.getElementById('offeringSaveDraft');
  const cancelButton = document.getElementById('offeringCancelEdit');
  const list = document.getElementById('offeringsList');
  const components = document.getElementById('offeringComponents');
  const pricingMode = document.getElementById('offeringPricingMode');
  if (newButton) newButton.addEventListener('click', openNewBuilder);
  if (pricingMode) pricingMode.addEventListener('change', updatePricingModeFields);
  updatePricingModeFields();
  if (refreshButton) refreshButton.addEventListener('click', () => renderOfferings());
  if (addComponentButton) addComponentButton.addEventListener('click', () => addComponentRow());
  if (saveButton) saveButton.addEventListener('click', () => saveDraft().catch(error => setMessage(error.message || 'Could not save Offering draft.', true)));
  if (cancelButton) cancelButton.addEventListener('click', resetBuilder);
  if (list) list.addEventListener('click', handleOfferingListClick);
  if (components) {
    components.addEventListener('click', event => {
      if (!event.target.closest('[data-remove-component]')) return;
      event.target.closest('[data-component-row]')?.remove();
    });
    components.addEventListener('change', event => {
      const row = event.target.closest('[data-component-row]');
      if (!row) return;
      if (event.target.matches('[data-field="quantityMode"], [data-field="selectionMode"]')) toggleComponentFields(row);
      if (event.target.matches('[data-field="catalogItemId"]')) updateCatalogHint(row);
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindOfferingUI, { once: true });
} else {
  bindOfferingUI();
}
