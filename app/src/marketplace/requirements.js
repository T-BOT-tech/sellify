// Marketplace buyer requirement recovery — local draft only.
// These drafts are deliberately not server submissions, supplier invitations,
// quotes, orders, or buyer identity records. They stay on this browser/device.
import { loadJSONAsync, saveJSONAsync } from '../storage/json.js';
import { uid, escapeHtml, escapeAttr } from '../utils/index.js';

const STORAGE_KEY = 'ledger_marketplace_requirement_drafts_v1';
const MAX_DRAFTS = 50;
let drafts = [];
let loaded = false;
let loadPromise = null;
let composerOpen = false;
let editingDraftId = null;
let statusMessage = '';

export function normalizeRequirementDraft(raw, now = new Date().toISOString()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const need = String(raw.need || '').trim().slice(0, 500);
  if (!need) return null;
  return {
    id: String(raw.id || uid()).slice(0, 80),
    need,
    quantity: String(raw.quantity || '').trim().slice(0, 80),
    location: String(raw.location || '').trim().slice(0, 160),
    neededBy: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.neededBy || '')) ? String(raw.neededBy) : '',
    details: String(raw.details || '').trim().slice(0, 1200),
    createdAt: String(raw.createdAt || now).slice(0, 40),
    updatedAt: String(raw.updatedAt || now).slice(0, 40),
  };
}

function loadDrafts(onChange) {
  if (loadPromise) return loadPromise;
  loadPromise = loadJSONAsync(STORAGE_KEY, [])
    .then(rows => {
      drafts = (Array.isArray(rows) ? rows : [])
        .map(row => normalizeRequirementDraft(row))
        .filter(Boolean)
        .slice(0, MAX_DRAFTS);
      loaded = true;
      onChange?.();
      return drafts;
    })
    .catch(error => {
      console.warn('[Marketplace] Local requirement drafts unavailable:', error);
      drafts = [];
      loaded = true;
      onChange?.();
      return drafts;
    });
  return loadPromise;
}

function draftListMarkup() {
  if (!drafts.length) return '';
  return '<div class="market-requirement-drafts"><h4>Saved on this device</h4>' +
    drafts.map(draft => (
      '<article class="market-requirement-draft">' +
        '<div><strong>' + escapeHtml(draft.need) + '</strong>' +
        (draft.location ? '<small>' + escapeHtml(draft.location) + '</small>' : '') +
        '<small>Updated ' + escapeHtml(new Date(draft.updatedAt).toLocaleString()) + '</small></div>' +
        '<div class="market-requirement-draft-actions">' +
          '<button type="button" data-requirement-action="resume" data-draft-id="' + escapeAttr(draft.id) + '">Edit</button>' +
          '<button type="button" data-requirement-action="delete" data-draft-id="' + escapeAttr(draft.id) + '">Delete</button>' +
        '</div>' +
      '</article>'
    )).join('') +
  '</div>';
}

export function renderMarketplaceRequirementRecovery(query = '', empty = false) {
  const searchTerm = String(query || '').trim();
  const heading = empty
    ? 'Didn’t find what you need?'
    : 'Looking for something more specific?';
  const explanation = empty
    ? 'Describe the product, service or sourcing need. You can save a draft now and continue later.'
    : 'Tell us what is missing or what would make an offer suitable.';
  return '<section class="market-requirement-recovery" aria-labelledby="marketRequirementHeading">' +
    '<div class="market-requirement-intro">' +
      '<div><h3 id="marketRequirementHeading">' + heading + '</h3>' +
      '<p>' + explanation + '</p>' +
      (searchTerm ? '<small>Search: “' + escapeHtml(searchTerm) + '”</small>' : '') +
      '</div>' +
      '<button type="button" data-requirement-action="open">Describe what you need</button>' +
    '</div>' +
    '<div class="market-requirement-status" role="status" aria-live="polite">' + escapeHtml(statusMessage) + '</div>' +
    '<form class="market-requirement-form" data-requirement-form ' + (composerOpen ? '' : 'hidden') + '>' +
      '<label>What are you looking for? <span aria-hidden="true">*</span>' +
        '<textarea name="need" rows="3" maxlength="500" required placeholder="Describe the product, service, specification or outcome you need"></textarea>' +
      '</label>' +
      '<div class="market-requirement-fields">' +
        '<label>Quantity or scale<input name="quantity" maxlength="80" placeholder="e.g. 200 kg, 3 locations"></label>' +
        '<label>Delivery or service location<input name="location" maxlength="160" placeholder="Town, region or delivery area"></label>' +
        '<label>Needed by<input name="neededBy" type="date"></label>' +
      '</div>' +
      '<label>Additional details (optional)<textarea name="details" rows="2" maxlength="1200" placeholder="Quality, specifications, timing or other constraints"></textarea></label>' +
      '<div class="market-requirement-form-actions">' +
        '<button type="submit" data-requirement-save ' + (!loaded ? 'disabled' : '') + '>Save on this device</button>' +
        '<button type="button" data-requirement-action="close">Close</button>' +
      '</div>' +
      '<small class="market-requirement-disclaimer">Private to this browser’s local storage. Not sent to Sellify or any supplier. Not an RFQ, quote or order.</small>' +
    '</form>' +
    draftListMarkup() +
    (!loaded ? '<small class="market-requirement-loading">Checking saved drafts on this device…</small>' : '') +
  '</section>';
}

export function bindMarketplaceRequirementRecovery(container, onChange) {
  if (!container || container.dataset.requirementRecoveryBound === 'true') return;
  container.dataset.requirementRecoveryBound = 'true';

  container.addEventListener('click', async event => {
    const button = event.target.closest('[data-requirement-action]');
    if (!button || !container.contains(button)) return;
    const action = button.dataset.requirementAction;
    const id = button.dataset.draftId;

    if (action === 'open') {
      composerOpen = true;
      editingDraftId = null;
      statusMessage = '';
      onChange();
      return;
    }
    if (action === 'close') {
      composerOpen = false;
      editingDraftId = null;
      onChange();
      return;
    }
    if (action === 'resume') {
      const draft = drafts.find(item => item.id === id);
      if (!draft) return;
      composerOpen = true;
      editingDraftId = draft.id;
      statusMessage = '';
      onChange();
      const form = container.querySelector('[data-requirement-form]');
      if (!form) return;
      for (const field of ['need', 'quantity', 'location', 'neededBy', 'details']) {
        form.elements.namedItem(field).value = draft[field] || '';
      }
      return;
    }
    if (action === 'delete') {
      const next = drafts.filter(item => item.id !== id);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not delete this draft. Check available device storage and try again.';
        onChange();
        return;
      }
      drafts = next;
      statusMessage = 'Draft deleted from this device.';
      onChange();
    }
  });

  container.addEventListener('submit', async event => {
    const form = event.target.closest('[data-requirement-form]');
    if (!form || !container.contains(form)) return;
    event.preventDefault();
    if (!loaded) {
      statusMessage = 'Wait until saved drafts finish loading before saving a new draft.';
      onChange();
      return;
    }
    const submit = form.querySelector('[data-requirement-save]');
    if (submit) submit.disabled = true;
    const values = Object.fromEntries(new FormData(form).entries());
    const now = new Date().toISOString();
    const existing = drafts.find(item => item.id === editingDraftId);
    const draft = normalizeRequirementDraft({
      ...values,
      id: existing?.id || uid(),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    }, now);
    if (!draft) {
      statusMessage = 'Describe what you need before saving.';
      onChange();
      return;
    }
    if (!existing && drafts.length >= MAX_DRAFTS) {
      statusMessage = 'You have reached the 50-draft limit. Delete an old draft before creating another.';
      if (submit) submit.disabled = false;
      const status = container.querySelector('.market-requirement-status');
      if (status) status.textContent = statusMessage;
      return;
    }
    const next = existing
      ? drafts.map(item => item.id === existing.id ? draft : item)
      : [draft, ...drafts];
    const saved = await saveJSONAsync(STORAGE_KEY, next);
    if (!saved) {
      statusMessage = 'Could not save this draft. Check available device storage and try again.';
      if (submit) submit.disabled = false;
      const status = container.querySelector('.market-requirement-status');
      if (status) status.textContent = statusMessage;
      return;
    }
    drafts = next;
    composerOpen = false;
    editingDraftId = null;
    statusMessage = 'Draft saved on this device. It has not been sent to anyone.';
    onChange();
  });

  void loadDrafts(onChange);
}
