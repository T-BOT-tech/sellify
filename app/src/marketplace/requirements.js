// Marketplace buyer requirement recovery — local draft only.
// These drafts are deliberately not server submissions, supplier invitations,
// quotes, orders, or buyer identity records. They stay on this browser/device.
import { loadJSONAsync, saveJSONAsync } from '../storage/json.js';
import { uid, escapeHtml, escapeAttr } from '../utils/index.js';
import { projectCapacityEvidenceDisplay } from '../procurement/capacity-evidence-display.js';

const STORAGE_KEY = 'ledger_marketplace_requirement_drafts_v1';
const MAX_DRAFTS = 50;

function formatIndicativePrice(minor, currency) {
  if (!Number.isSafeInteger(minor) || minor < 0 || !/^[A-Z]{3}$/.test(String(currency || ''))) return null;
  try {
    const formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency });
    const fractionDigits = formatter.resolvedOptions().maximumFractionDigits;
    return formatter.format(minor / (10 ** fractionDigits));
  } catch {
    return String(minor) + ' minor units (' + currency + ')';
  }
}
let drafts = [];
let loaded = false;
let loadPromise = null;
let composerOpen = false;
let editingDraftId = null;
let statusMessage = '';
let supplierDiscoveryRequest = 0;
let supplierDiscoveryState = { draftId: null, status: '', candidates: [] };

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

// Compare only literal, published supplier terms. Never convert units or infer
// geographic coverage from free text; unknown remains unknown.
export function parseRequirementQuantity(value) {
  const match = String(value || '').trim().match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z][a-zA-Z0-9/_-]{0,19})$/);
  if (!match) return null;
  const quantity = Number(match[1]);
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  return { quantity, unit: match[2].toLowerCase() };
}

// Describe only which evidence categories are published; absence never proves non-existence or unavailability.
export function projectPublicSupplierEvidenceCoverage(candidate = {}) {
  const catalog = Array.isArray(candidate.catalog) ? candidate.catalog : [];
  const capabilities = Array.isArray(candidate.capabilities) ? candidate.capabilities : [];
  const capacity = Array.isArray(candidate.capacitySignals) ? candidate.capacitySignals : [];
  const qualifications = Array.isArray(candidate.qualificationEvidence) ? candidate.qualificationEvidence : [];
  const areas = Array.isArray(candidate.serviceAreas) ? candidate.serviceAreas : [];
  const commercialTerms = Array.isArray(candidate.commercialTerms) ? candidate.commercialTerms : [];
  const commercialSubjectTypes = ['NETWORK', 'PRODUCT', 'CAPABILITY'];
  const commercialTermCount = subjectType => commercialTerms.filter(item =>
    String(item?.subjectType || '').toUpperCase() === subjectType
  ).length;
  const unclassifiedCommercialTermCount = commercialTerms.filter(item =>
    !commercialSubjectTypes.includes(String(item?.subjectType || '').toUpperCase())
  ).length;
  const catalogTerms = catalog.filter(item => {
    const minimum = item?.minimumOrderQuantity;
    const price = item?.indicativePriceMinor;
    const leadTime = item?.leadTimeDays;
    return (minimum != null && Number.isFinite(Number(minimum)) && Number(minimum) >= 0)
      || (price != null && Number.isSafeInteger(Number(price)) && Number(price) >= 0 && /^[A-Z]{3}$/.test(String(item?.currency || '').toUpperCase()))
      || (leadTime != null && Number.isInteger(Number(leadTime)) && Number(leadTime) >= 0);
  });
  return [
    { key: 'catalog', label: 'Public catalog items', count: catalog.length },
    { key: 'capabilities', label: 'Public capabilities', count: capabilities.length },
    { key: 'catalogTerms', label: 'Catalog items with published item-level terms', count: catalogTerms.length },
    { key: 'networkCommercialTerms', label: 'Supplier-wide commercial terms', count: commercialTermCount('NETWORK') },
    { key: 'productCommercialTerms', label: 'Product-specific commercial terms', count: commercialTermCount('PRODUCT') },
    { key: 'capabilityCommercialTerms', label: 'Capability-specific commercial terms', count: commercialTermCount('CAPABILITY') },
    { key: 'unclassifiedCommercialTerms', label: 'Commercial-term scope not classified', count: unclassifiedCommercialTermCount },
    { key: 'capacity', label: 'Public capacity declarations', count: capacity.length },
    { key: 'qualifications', label: 'Public qualification records', count: qualifications.length },
    { key: 'serviceAreas', label: 'Public service-area labels', count: areas.length },
  ].map(item => ({
    ...item,
    status: item.count > 0 ? 'PUBLISHED' : 'NOT_PUBLISHED',
    message: item.count > 0
      ? item.count + (item.count === 1 ? ' record published' : ' records published')
      : 'Not published in this public profile; status remains unknown',
  }));
}

export function formatPublicSupplierServiceArea(area = {}) {
  const label = String(area.displayName || area.geoCode || area.countryCode || 'Service area').trim();
  const scope = String(area.scopeType || '').trim().toUpperCase();
  const parts = [label];
  if (scope) parts.push(scope);
  for (const value of [area.countryCode, area.geoCode]) {
    const clean = String(value || '').trim();
    if (clean && !parts.some(part => part.toLowerCase() === clean.toLowerCase())) parts.push(clean);
  }
  if (scope === 'RADIUS') {
    const radius = Number(area.radiusKm);
    parts.push(Number.isFinite(radius) && radius > 0 ? String(radius) + ' km declared radius' : 'radius not stated');
  }
  return parts.join(' · ');
}

export function evaluatePublicSupplierFit(draft, candidate) {
  const requested = parseRequirementQuantity(draft?.quantity);
  const catalog = Array.isArray(candidate?.catalog) ? candidate.catalog : [];
  const listings = catalog.slice(0, 8).map(item => {
    const unit = String(item?.unit || '').trim();
    const minimum = item?.minimumOrderQuantity;
    let quantityStatus = 'UNKNOWN';
    let quantityMessage = requested ? 'Published unit or minimum not stated' : 'Add a simple quantity and unit (for example, 200 kg) to compare';
    if (requested && !unit) {
      quantityMessage = 'Published unit not stated; comparison unavailable';
    } else if (requested && unit.toLowerCase() !== requested.unit) {
      quantityMessage = 'Unit differs; no conversion applied';
    } else if (requested && minimum == null) {
      quantityMessage = 'Published minimum not stated';
    } else if (requested && unit && Number.isFinite(Number(minimum)) && Number(minimum) >= 0) {
      if (requested.quantity >= Number(minimum)) {
        quantityStatus = 'MEETS_PUBLISHED_MINIMUM';
        quantityMessage = 'At or above published minimum';
      } else {
        quantityStatus = 'BELOW_PUBLISHED_MINIMUM';
        quantityMessage = 'Below published minimum';
      }
    }
    return {
      productName: String(item?.productName || 'Published catalog item'),
      unit: unit || null,
      minimumOrderQuantity: minimum == null ? null : Number(minimum),
      indicativePriceMinor: item?.indicativePriceMinor != null && Number.isSafeInteger(Number(item.indicativePriceMinor)) && Number(item.indicativePriceMinor) >= 0
        ? Number(item.indicativePriceMinor) : null,
      currency: /^[A-Z]{3}$/.test(String(item?.currency || '').toUpperCase()) ? String(item.currency).toUpperCase() : null,
      leadTimeDays: item?.leadTimeDays != null && Number.isInteger(Number(item.leadTimeDays)) && Number(item.leadTimeDays) >= 0
        ? Number(item.leadTimeDays) : null,
      quantityStatus,
      quantityMessage,
    };
  });

  const capacitySignals = (Array.isArray(candidate?.capacitySignals) ? candidate.capacitySignals : [])
    .slice(0, 8)
    .map(signal => ({
      subjectLabel: String(signal?.subjectName || signal?.subjectCode || (signal?.subjectType === 'PRODUCT' ? 'Published product' : 'Published capability')),
      quantity: Number(signal?.quantity),
      unit: String(signal?.unit || '').trim(),
      period: signal?.periodStart && signal?.periodEnd
        ? String(signal.periodStart) + ' to ' + String(signal.periodEnd)
        : String(signal?.periodType || 'Period not stated'),
      availability: ({
        AVAILABLE: 'Supplier-declared available',
        LIMITED: 'Supplier-declared limited',
        UNAVAILABLE: 'Supplier-declared unavailable',
        ON_REQUEST: 'Supplier-declared on request',
      })[String(signal?.availability || '').toUpperCase()] || 'Supplier-declared status not stated',
      quality: signal?.quality === 'SELF_REPORTED' ? 'Self-reported' : 'Verification status unknown',
      evidenceDisplay: projectCapacityEvidenceDisplay(signal),
    }))
    .filter(signal => Number.isFinite(signal.quantity) && signal.quantity > 0 && signal.unit);
  const location = String(draft?.location || '').trim();
  const areas = Array.isArray(candidate?.serviceAreas) ? candidate.serviceAreas : [];
  const normalizedLocation = location.toLowerCase();
  const exactAreaLabels = areas.map(area => [
    area?.displayName, area?.geoCode, area?.countryCode,
  ].filter(Boolean).map(value => String(value).trim().toLowerCase()))
    .flat();
  const locationStatus = location && exactAreaLabels.includes(normalizedLocation)
    ? 'EXACT_PUBLIC_LABEL'
    : 'UNVERIFIED';
  return {
    quantity: {
      requested: requested ? { quantity: requested.quantity, unit: requested.unit } : null,
      listings,
    },
    capacitySignals,
    location: {
      requested: location || null,
      status: locationStatus,
      message: locationStatus === 'EXACT_PUBLIC_LABEL'
        ? 'Exact text matches a published service-area label; geographic coverage is not independently verified'
        : location ? 'No exact public area-label match; location coverage remains unverified' : 'No location supplied',
    },
  };
}

function displayLimitNotice(label, shown, returned) {
  if (returned <= shown) return '';
  return '<small>Showing ' + shown + ' of ' + returned + ' returned ' + label + '; remaining returned records are not displayed.</small>';
}

function supplierDiscoveryMarkup() {
  if (!supplierDiscoveryState.draftId) return '';
  const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
  if (!draft) return '';
  if (supplierDiscoveryState.status === 'loading') {
    return '<section class="market-requirement-supplier-results" aria-live="polite"><strong>Finding public suppliers…</strong><small>Searching published public profiles only.</small></section>';
  }
  if (supplierDiscoveryState.status === 'error') {
    return '<section class="market-requirement-supplier-results" role="status"><strong>Supplier discovery is temporarily unavailable.</strong><small>' + escapeHtml(supplierDiscoveryState.message || 'Try again later.') + '</small></section>';
  }
  const candidates = supplierDiscoveryState.candidates || [];
  if (!candidates.length) {
    return '<section class="market-requirement-supplier-results" aria-live="polite"><strong>No public supplier matches found.</strong><small>Try refining the requirement description. Only explicitly public supplier information is searched.</small></section>';
  }
  return '<section class="market-requirement-supplier-results" aria-label="Public suppliers matching saved requirement">' +
    '<div><strong>Public suppliers matching: ' + escapeHtml(draft.need) + '</strong><small>' + candidates.length + ' result' + (candidates.length === 1 ? '' : 's') + '</small>' + (candidates.length > 8 ? '<small>Showing 8 of ' + candidates.length + ' returned public supplier matches.</small>' : '') + '</div>' +
    '<div class="market-requirement-supplier-list">' +
      candidates.slice(0, 8).map(candidate => {
        const profile = candidate.profile || {};
        const name = profile.displayName || candidate.organization?.name || 'Public supplier';
        const products = Array.isArray(candidate.catalog) ? candidate.catalog.map(item => item.productName).filter(Boolean).slice(0, 4) : [];
        const capabilities = Array.isArray(candidate.capabilities) ? candidate.capabilities.map(item => item.name).filter(Boolean).slice(0, 4) : [];
        const areas = Array.isArray(candidate.serviceAreas) ? candidate.serviceAreas.map(formatPublicSupplierServiceArea).filter(Boolean).slice(0, 3) : [];
        const signals = [...new Set([...products, ...capabilities])];
        const fit = evaluatePublicSupplierFit(draft, candidate);
        const coverage = projectPublicSupplierEvidenceCoverage(candidate);
        const coverageTerms = coverage.map(item =>
          '<li><strong>' + escapeHtml(item.label) + '</strong><small>' + escapeHtml(item.message) + '</small></li>'
        ).join('');
        const capacityTerms = fit.capacitySignals.map(item =>
          '<li><strong>' + escapeHtml(item.subjectLabel) + '</strong><small>' +
          escapeHtml(String(item.quantity) + ' ' + item.unit + ' · ' + item.period + ' · ' + item.availability + ' · ' + item.quality + ' · Freshness ' + item.evidenceDisplay.freshness + ' · ' + item.evidenceDisplay.recordedLabel + ' · ' + item.evidenceDisplay.validityLabel) + '</small></li>'
        ).join('');
        const qualifications = (Array.isArray(candidate.qualificationEvidence) ? candidate.qualificationEvidence : [])
          .slice(0, 6).map(item => {
            const label = item.title || item.qualificationType || 'Supplier qualification';
            const status = item.status === 'VERIFIED' ? 'Supplier Network status: verified' : 'Documented; not verified';
            const issuer = item.issuer ? 'Issuer stated: ' + item.issuer : 'Issuer not stated';
            const period = item.validFrom || item.validUntil
              ? 'Validity: ' + (item.validFrom || 'start not stated') + ' to ' + (item.validUntil || 'end not stated')
              : 'Validity dates not stated';
            const verified = item.verifiedAt ? 'Recorded as verified: ' + item.verifiedAt : '';
            return { label, status, issuer, period, verified };
          });
        const qualificationTerms = qualifications.map(item =>
          '<li><strong>' + escapeHtml(item.label) + '</strong><small>' +
          escapeHtml([item.status, item.issuer, item.period, item.verified].filter(Boolean).join(' · ')) + '</small></li>'
        ).join('');
        const listingTerms = fit.quantity.listings.map(item => {
          const price = item.indicativePriceMinor == null || !item.currency
            ? 'Indicative price: not stated'
            : 'Indicative price: ' + formatIndicativePrice(item.indicativePriceMinor, item.currency);
          const leadTime = item.leadTimeDays == null ? 'Lead time: not stated' : 'Lead time: ' + item.leadTimeDays + ' days';
          return '<li><strong>' + escapeHtml(item.productName) + '</strong><small>' +
            (item.minimumOrderQuantity == null ? 'Published minimum: not stated' : 'Published minimum: ' + escapeHtml(String(item.minimumOrderQuantity)) + ' ' + escapeHtml(item.unit || '')) +
            ' · ' + escapeHtml(item.quantityMessage) + ' · ' + escapeHtml(price) + ' · ' + escapeHtml(leadTime) + '</small></li>';
        }).join('');
        const commercialTermRecords = Array.isArray(candidate.commercialTerms) ? candidate.commercialTerms : [];
        const commercialTerms = commercialTermRecords
          .slice(0, 8).map(item => {
            const scope = item.subjectType === 'NETWORK' ? 'Supplier-wide'
              : item.subjectType === 'PRODUCT' ? 'Product: ' + (item.subjectName || 'public catalog item not identified')
                : item.subjectType === 'CAPABILITY' ? 'Capability: ' + (item.subjectName || 'public capability not identified')
                  : 'Commercial scope not classified';
            const details = [];
            const minimum = Number(item.minimumOrderQuantity);
            if (item.minimumOrderQuantity != null && Number.isFinite(minimum) && minimum >= 0) {
              details.push('Minimum order: ' + minimum + (item.unit ? ' ' + item.unit : ' (unit not stated)'));
            }
            const currencies = Array.isArray(item.supportedCurrencies)
              ? [...new Set(item.supportedCurrencies.map(value => String(value).toUpperCase()).filter(value => /^[A-Z]{3}$/.test(value)))]
              : [];
            if (currencies.length) details.push('Supported currencies: ' + currencies.join(', '));
            const leadMin = Number(item.leadTimeMinDays), leadMax = Number(item.leadTimeMaxDays);
            const hasLeadMin = item.leadTimeMinDays != null && Number.isInteger(leadMin) && leadMin >= 0;
            const hasLeadMax = item.leadTimeMaxDays != null && Number.isInteger(leadMax) && leadMax >= 0;
            if (hasLeadMin && hasLeadMax && leadMin > leadMax) {
              details.push('Lead time: supplier-published range is inconsistent; confirm directly');
            } else if (hasLeadMin || hasLeadMax) {
              details.push('Lead time: ' + (hasLeadMin ? leadMin : 'not stated') + '–' + (hasLeadMax ? leadMax : 'not stated') + ' days');
            }
            if (item.wholesaleCapable) details.push('Wholesale-capable');
            if (item.bulkOrderCapable) details.push('Bulk-order-capable');
            return '<li><strong>' + escapeHtml(scope) + '</strong><small>' +
              escapeHtml(details.length ? details.join(' · ') : 'No additional public commercial values stated') + '</small></li>';
          }).join('');
        return '<article class="market-requirement-supplier-card">' +
          '<strong>' + escapeHtml(name) + '</strong>' +
          (profile.description ? '<p>' + escapeHtml(profile.description) + '</p>' : '') +
          (products.length ? '<small>Supplier-published products: ' + escapeHtml(products.join(' · ')) + '</small>' + displayLimitNotice('product labels', products.length, Array.isArray(candidate.catalog) ? candidate.catalog.filter(item => item?.productName).length : 0) : '') +
          (capabilities.length ? '<small>Supplier-published capabilities: ' + escapeHtml(capabilities.join(' · ')) + '</small>' + displayLimitNotice('capability labels', capabilities.length, Array.isArray(candidate.capabilities) ? candidate.capabilities.filter(item => item?.name).length : 0) : '') +
          (areas.length ? '<small>Supplier-published service-area descriptors: ' + escapeHtml(areas.join(' · ')) + '</small>' + displayLimitNotice('service-area descriptors', areas.length, Array.isArray(candidate.serviceAreas) ? candidate.serviceAreas.length : 0) + '<small>Scope and any radius are supplier-declared; geographic boundaries and delivery coverage are not independently verified.</small>' : '') +
          (coverageTerms ? '<div class="market-requirement-fit"><strong>Public information published</strong><ul>' + coverageTerms + '</ul><small>This is a publication inventory, not a completeness, quality or availability score. Missing records mean unknown; they do not show that a supplier lacks a capability or service.</small></div>' : '') +
          (listingTerms ? '<div class="market-requirement-fit"><strong>Published catalog terms</strong><ul>' + listingTerms + '</ul>' + displayLimitNotice('catalog records', fit.quantity.listings.length, Array.isArray(candidate.catalog) ? candidate.catalog.length : 0) + '</div>' : '') +
          (commercialTerms ? '<div class="market-requirement-fit"><strong>Published commercial terms</strong><ul>' + commercialTerms + '</ul>' + (commercialTermRecords.length > 8 ? '<small>Showing 8 of ' + commercialTermRecords.length + ' returned records; additional supplier-published records may exist.</small>' : '') + '<small>Scope and values are supplier-published. They are indicative declarations, not a quote or transaction commitment; unlisted payment and delivery conditions are not inferred.</small></div>' : '') +
          (capacityTerms ? '<div class="market-requirement-fit"><strong>Published capacity declarations</strong><ul>' + capacityTerms + '</ul>' + displayLimitNotice('capacity declarations', fit.capacitySignals.length, Array.isArray(candidate.capacitySignals) ? candidate.capacitySignals.length : 0) + '<small>Supplier-declared information only; not verified availability or a supply commitment.</small></div>' : '') +
          (qualificationTerms ? '<div class="market-requirement-fit"><strong>Public qualification evidence</strong><ul>' + qualificationTerms + '</ul>' + displayLimitNotice('qualification records', qualifications.length, Array.isArray(candidate.qualificationEvidence) ? candidate.qualificationEvidence.length : 0) + '<small>Issuer and dates are displayed as recorded. “Verified” is the Supplier Network record status, not a guarantee of current external validity.</small></div>' : '') +
          '<small class="market-requirement-fit-location">Network/relationship trust evidence is not exposed in this public view.</small>' +
          '<small class="market-requirement-fit-location">' + escapeHtml(fit.location.message) + '</small>' +
          '<small class="market-requirement-supplier-note">Public profile only. This is not a quote, availability check or supply commitment.</small>' +
        '</article>';
      }).join('') +
    '</div>' +
    '<small class="market-requirement-supplier-note">Supplier terms are compared only when published values and exact units are available. No unit conversion, geographic inference, availability check or commitment is made.</small>' +
  '</section>';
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
          '<button type="button" data-requirement-action="find-suppliers" data-draft-id="' + escapeAttr(draft.id) + '">Find public suppliers</button>' +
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
    supplierDiscoveryMarkup() +
    (!loaded ? '<small class="market-requirement-loading">Checking saved drafts on this device…</small>' : '') +
  '</section>';
}

export function bindMarketplaceRequirementRecovery(container, onChange, onDiscoverPublicSuppliers) {
  if (!container || container.dataset.requirementRecoveryBound === 'true') return;
  container.dataset.requirementRecoveryBound = 'true';

  container.addEventListener('click', async event => {
    const button = event.target.closest('[data-requirement-action]');
    if (!button || !container.contains(button)) return;
    const action = button.dataset.requirementAction;
    const id = button.dataset.draftId;

    if (action === 'open') {
      supplierDiscoveryRequest += 1;
      supplierDiscoveryState = { draftId: null, status: '', candidates: [] };
      composerOpen = true;
      editingDraftId = null;
      statusMessage = '';
      onChange();
      return;
    }
    if (action === 'close') {
      supplierDiscoveryRequest += 1;
      composerOpen = false;
      editingDraftId = null;
      onChange();
      return;
    }
    if (action === 'resume') {
      supplierDiscoveryRequest += 1;
      supplierDiscoveryState = { draftId: null, status: '', candidates: [] };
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
    if (action === 'find-suppliers') {
      const draft = drafts.find(item => item.id === id);
      if (!draft) return;
      if (typeof onDiscoverPublicSuppliers !== 'function') {
        supplierDiscoveryState = { draftId: id, status: 'error', candidates: [], message: 'Discovery is not available in this view.' };
        onChange();
        return;
      }
      const requestId = ++supplierDiscoveryRequest;
      supplierDiscoveryState = { draftId: id, status: 'loading', candidates: [] };
      onChange();
      try {
        const candidates = await onDiscoverPublicSuppliers(draft);
        if (requestId !== supplierDiscoveryRequest) return;
        supplierDiscoveryState = {
          draftId: id,
          status: 'success',
          candidates: Array.isArray(candidates) ? candidates : [],
        };
      } catch (error) {
        if (requestId !== supplierDiscoveryRequest) return;
        console.warn('[Marketplace] Requirement supplier discovery unavailable:', error);
        supplierDiscoveryState = {
          draftId: id,
          status: 'error',
          candidates: [],
          message: 'Your local draft is unchanged. Please retry when discovery is available.',
        };
      }
      onChange();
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
      if (supplierDiscoveryState.draftId === id) {
        supplierDiscoveryRequest += 1;
        supplierDiscoveryState = { draftId: null, status: '', candidates: [] };
      }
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
