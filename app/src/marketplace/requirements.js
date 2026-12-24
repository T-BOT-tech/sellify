// Marketplace buyer requirement recovery — local draft only.
// These drafts are deliberately not server submissions, supplier invitations,
// quotes, orders, or buyer identity records. They stay on this browser/device.
import { loadJSONAsync, saveJSONAsync } from '../storage/json.js';
import { uid, escapeHtml, escapeAttr } from '../utils/index.js';

const STORAGE_KEY = 'ledger_marketplace_requirement_drafts_v1';
const MAX_DRAFTS = 50;
const MAX_SHORTLIST_SUPPLIERS = 5;
let drafts = [];
let loaded = false;
let loadPromise = null;
let composerOpen = false;
let editingDraftId = null;
let statusMessage = '';
let supplierBriefPreviewDraftId = null;
let supplierMessagePreview = { draftId: null, supplierFingerprint: null };
let supplierResponseConfirmationPreview = { draftId: null, supplierFingerprint: null, responseId: null };
let supplierDiscoveryRequest = 0;
let supplierDiscoveryState = { draftId: null, status: '', candidates: [] };

// Persist only a buyer-safe snapshot of fields explicitly exposed by the
// public Supplier Network projection. Never persist organization IDs, source
// IDs, contact references, relationship data, or private evidence.
export function normalizePublicSupplierSnapshot(candidate, now = new Date().toISOString()) {
  if (!candidate || candidate.source !== 'supplier-network.public' || candidate.entityType !== 'supplier') return null;
  const rawProfile = candidate.profile || {};
  const displayName = String(rawProfile.displayName || candidate.organization?.name || 'Public supplier').trim().slice(0, 160);
  const businessCategories = [...new Set((Array.isArray(rawProfile.businessCategories) ? rawProfile.businessCategories : [])
    .map(value => String(value || '').trim().slice(0, 80)).filter(Boolean))].slice(0, 8);
  const catalog = (Array.isArray(candidate.catalog) ? candidate.catalog : []).slice(0, 8).map(item => ({
    productName: String(item?.productName || 'Published catalog item').trim().slice(0, 160),
    unit: String(item?.unit || '').trim().slice(0, 40) || null,
    minimumOrderQuantity: item?.minimumOrderQuantity != null && Number.isFinite(Number(item.minimumOrderQuantity)) && Number(item.minimumOrderQuantity) >= 0
      ? Number(item.minimumOrderQuantity) : null,
    currency: String(item?.currency || '').trim().toUpperCase().slice(0, 3) || null,
    leadTimeDays: item?.leadTimeDays != null && Number.isFinite(Number(item.leadTimeDays)) && Number(item.leadTimeDays) >= 0
      ? Number(item.leadTimeDays) : null,
  }));
  const capabilities = (Array.isArray(candidate.capabilities) ? candidate.capabilities : []).slice(0, 8).map(item => ({
    name: String(item?.name || '').trim().slice(0, 120),
    category: String(item?.category || '').trim().slice(0, 80) || null,
  })).filter(item => item.name);
  const serviceAreas = (Array.isArray(candidate.serviceAreas) ? candidate.serviceAreas : []).slice(0, 8).map(item => ({
    displayName: String(item?.displayName || '').trim().slice(0, 120) || null,
    geoCode: String(item?.geoCode || '').trim().slice(0, 80) || null,
    countryCode: String(item?.countryCode || '').trim().toUpperCase().slice(0, 3) || null,
  })).filter(item => item.displayName || item.geoCode || item.countryCode);
  const description = String(rawProfile.description || '').trim().slice(0, 600);
  const serviceSummary = String(rawProfile.serviceSummary || '').trim().slice(0, 300);
  const fingerprintParts = [
    displayName.toLowerCase(),
    ...businessCategories.map(value => value.toLowerCase()).sort(),
    ...catalog.map(item => item.productName.toLowerCase()).sort(),
    ...serviceAreas.map(item => [item.displayName, item.geoCode, item.countryCode].filter(Boolean).join(':').toLowerCase()).sort(),
  ];
  const fingerprint = fingerprintParts.join('|').slice(0, 900);
  if (!fingerprint) return null;
  return {
    fingerprint,
    savedAt: String(candidate.savedAt || now).slice(0, 40),
    profile: { displayName, description, businessCategories, serviceSummary },
    catalog,
    capabilities,
    serviceAreas,
  };
}

export function addPublicSupplierToShortlist(draft, candidate, now = new Date().toISOString()) {
  const snapshot = normalizePublicSupplierSnapshot(candidate, now);
  if (!snapshot) return { status: 'invalid', shortlist: Array.isArray(draft?.shortlist) ? draft.shortlist : [] };
  const shortlist = (Array.isArray(draft?.shortlist) ? draft.shortlist : [])
    .map(item => normalizeShortlistEntry(item, item?.savedAt || now))
    .filter(Boolean);
  if (shortlist.some(item => item.fingerprint === snapshot.fingerprint)) return { status: 'duplicate', shortlist };
  if (shortlist.length >= MAX_SHORTLIST_SUPPLIERS) return { status: 'full', shortlist };
  return { status: 'added', shortlist: [...shortlist, snapshot] };
}


function parseOptionalDecimal(value, { allowZero = false } = {}) {
  const text = String(value ?? '').trim();
  if (!text) return { valid: true, value: null };
  if (!/^\d+(?:\.\d+)?$/.test(text)) return { valid: false, value: null };
  const number = Number(text);
  if (!Number.isFinite(number) || (allowZero ? number < 0 : number <= 0)) return { valid: false, value: null };
  return { valid: true, value: number };
}
function normalizeSupplierResponseFields(raw, now = new Date().toISOString()) {
  const price = parseOptionalDecimal(raw?.priceAmount);
  const minimum = parseOptionalDecimal(raw?.minimumOrderQuantity);
  const lead = parseOptionalDecimal(raw?.leadTimeDays, { allowZero: true });
  const validUntil = String(raw?.validUntil || '').trim();
  const parsedValidUntil = validUntil ? new Date(validUntil + 'T00:00:00Z') : null;
  const validDate = !validUntil || (/^\d{4}-\d{2}-\d{2}$/.test(validUntil) && !Number.isNaN(parsedValidUntil.getTime()) && parsedValidUntil.toISOString().slice(0, 10) === validUntil);
  return {
    id: String(raw?.id || uid()).slice(0, 80),
    source: 'BUYER_RECORDED_EXTERNAL_REPLY',
    receivedVia: ['IN_PERSON', 'PHONE', 'WRITTEN_MESSAGE', 'MESSAGING', 'DOCUMENT', 'OTHER'].includes(String(raw?.receivedVia || '')) ? String(raw.receivedVia) : '',
    receivedOn: (() => { const value = String(raw?.receivedOn || '').trim(); const parsed = value ? new Date(value + 'T00:00:00Z') : null; return !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) ? value : ''; })(),
    sourceReference: String(raw?.sourceReference || '').trim().slice(0, 120),
    responseSummary: String(raw?.responseSummary || '').trim().slice(0, 500),
    priceAmount: price.valid ? price.value : null,
    currency: /^[A-Z]{3}$/.test(String(raw?.currency || '').trim().toUpperCase()) ? String(raw.currency).trim().toUpperCase() : '',
    priceUnit: String(raw?.priceUnit || '').trim().slice(0, 40),
    quantityBasis: String(raw?.quantityBasis || '').trim().slice(0, 80),
    minimumOrderQuantity: minimum.valid ? minimum.value : null,
    minimumOrderUnit: String(raw?.minimumOrderUnit || '').trim().slice(0, 40),
    leadTimeDays: lead.valid ? lead.value : null,
    validUntil: validDate ? validUntil : '',
    includedCosts: String(raw?.includedCosts || '').trim().slice(0, 240),
    taxTreatment: String(raw?.taxTreatment || '').trim().slice(0, 120),
    conditions: String(raw?.conditions || '').trim().slice(0, 600),
    notes: String(raw?.notes || '').trim().slice(0, 600),
    recordedAt: String(raw?.recordedAt || now).slice(0, 40),
  };
}
function normalizeSupplierResponseRevision(raw) {
  return {
    ...normalizeSupplierResponseFields(raw),
    supersededAt: String(raw?.supersededAt || '').slice(0, 40),
    correctionNote: String(raw?.correctionNote || '').trim().slice(0, 240),
  };
}
// These states describe the buyer's own follow-up record; none represents independent supplier verification.
function normalizeSupplierResponseReview(raw) {
  const allowed = new Set([
    'NOT_REVIEWED',
    'CONFIRMATION_REQUESTED',
    'BUYER_RECORDED_CONFIRMATION',
    'CORRECTION_RECORDED',
    'DISPUTED',
    'OUTDATED',
  ]);
  const status = allowed.has(String(raw?.status || '')) ? String(raw.status) : 'NOT_REVIEWED';
  return {
    status,
    note: String(raw?.note || '').trim().slice(0, 500),
    recordedAt: String(raw?.recordedAt || '').slice(0, 40),
    history: (Array.isArray(raw?.history) ? raw.history : []).slice(0, 10).map(item => ({
      status: allowed.has(String(item?.status || '')) ? String(item.status) : 'NOT_REVIEWED',
      note: String(item?.note || '').trim().slice(0, 500),
      recordedAt: String(item?.recordedAt || '').slice(0, 40),
    })),
  };
}
function normalizeSupplierResponse(raw, now = new Date().toISOString()) {
  return {
    ...normalizeSupplierResponseFields(raw, now),
    updatedAt: String(raw?.updatedAt || '').slice(0, 40),
    lastCorrectionNote: String(raw?.lastCorrectionNote || '').trim().slice(0, 240),
    verificationReview: normalizeSupplierResponseReview(raw?.verificationReview),
    revisionHistory: (Array.isArray(raw?.revisionHistory) ? raw.revisionHistory : [])
      .slice(0, 10).map(normalizeSupplierResponseRevision).filter(item => item.responseSummary),
  };
}
export function deriveLocalSupplierResponseComparison(draft) {
  const shortlist = Array.isArray(draft?.shortlist) ? draft.shortlist.slice(0, MAX_SHORTLIST_SUPPLIERS) : [];
  const entries = [];
  for (const supplier of shortlist) {
    const responses = normalizePrivateSupplierReview(supplier?.privateReview).supplierResponses;
    for (const response of responses) {
      const completeBasis = response.priceAmount != null && response.currency && response.priceUnit &&
        response.quantityBasis && response.includedCosts && response.taxTreatment;
      const basis = completeBasis ? JSON.stringify([
        response.currency, response.priceUnit.toLowerCase(), response.quantityBasis.toLowerCase(),
        response.includedCosts.toLowerCase(), response.taxTreatment.toLowerCase(),
      ]) : null;
      entries.push({ supplierFingerprint: supplier.fingerprint, supplierName: String(supplier?.profile?.displayName || 'Public supplier').slice(0, 160), response, basis });
    }
  }
  const groups = new Map();
  for (const entry of entries) {
    if (!entry.basis) continue;
    if (!groups.has(entry.basis)) groups.set(entry.basis, []);
    groups.get(entry.basis).push(entry);
  }
  const comparable = new Set();
  for (const group of groups.values()) if (group.length > 1) group.forEach(entry => comparable.add(entry));
  return {
    entries: entries.map(entry => ({
      ...entry,
      directlyComparable: comparable.has(entry),
      comparisonCount: entry.basis && groups.has(entry.basis) ? groups.get(entry.basis).length : 1,
    })),
    groups: [...groups.entries()].filter(([, group]) => group.length > 1).map(([basis, group]) => ({
      basis, currency: group[0].response.currency, priceUnit: group[0].response.priceUnit,
      quantityBasis: group[0].response.quantityBasis, includedCosts: group[0].response.includedCosts,
      taxTreatment: group[0].response.taxTreatment,
      entries: group.map(entry => ({ supplierFingerprint: entry.supplierFingerprint, supplierName: entry.supplierName, amount: entry.response.priceAmount, recordedAt: entry.response.recordedAt })),
    })),
  };
}

function normalizePrivateSupplierReview(raw) {
  const allowed = new Set(['CONSIDERING', 'KEEP', 'NOT_SUITABLE']);
  const status = allowed.has(String(raw?.status || '')) ? String(raw.status) : 'CONSIDERING';
  return {
    status,
    note: String(raw?.note || '').trim().slice(0, 500),
    clarificationQuestions: [...new Set((Array.isArray(raw?.clarificationQuestions) ? raw.clarificationQuestions : [])
      .map(question => String(question || '').trim().slice(0, 240)).filter(Boolean))].slice(0, 8),
    supplierResponses: (Array.isArray(raw?.supplierResponses) ? raw.supplierResponses : []).slice(0, 10).map(item => normalizeSupplierResponse(item)).filter(item => item.responseSummary),
    communicationLog: (Array.isArray(raw?.communicationLog) ? raw.communicationLog : []).slice(0, 20).map(item => ({
      kind: ['SENT_EXTERNALLY', 'REPLY_RECEIVED', 'FOLLOW_UP_NOTE'].includes(String(item?.kind || '')) ? String(item.kind) : 'FOLLOW_UP_NOTE',
      note: String(item?.note || '').trim().slice(0, 1000),
      recordedAt: String(item?.recordedAt || '').slice(0, 40),
    })).filter(item => item.note),
    shareApprovedQuestions: [...new Set((Array.isArray(raw?.shareApprovedQuestions) ? raw.shareApprovedQuestions : [])
      .map(question => String(question || '').trim().slice(0, 240)).filter(Boolean))]
      .filter(question => (Array.isArray(raw?.clarificationQuestions) ? raw.clarificationQuestions : [])
        .some(existing => String(existing || '').trim().slice(0, 240) === question)).slice(0, 8),
    updatedAt: String(raw?.updatedAt || '').slice(0, 40),
  };
}

function normalizeShortlistEntry(raw, now = new Date().toISOString()) {
  const snapshot = normalizePublicSupplierSnapshot({
    source: 'supplier-network.public',
    entityType: 'supplier',
    ...raw,
  }, raw?.savedAt || now);
  if (!snapshot) return null;
  return { ...snapshot, privateReview: normalizePrivateSupplierReview(raw?.privateReview) };
}

export function normalizeRequirementDraft(raw, now = new Date().toISOString()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const need = String(raw.need || '').trim().slice(0, 500);
  if (!need) return null;
  const shortlist = (Array.isArray(raw.shortlist) ? raw.shortlist : [])
    .map(item => normalizeShortlistEntry(item, item?.savedAt || now))
    .filter(Boolean)
    .slice(0, MAX_SHORTLIST_SUPPLIERS);
  return {
    id: String(raw.id || uid()).slice(0, 80),
    need,
    quantity: String(raw.quantity || '').trim().slice(0, 80),
    location: String(raw.location || '').trim().slice(0, 160),
    neededBy: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.neededBy || '')) ? String(raw.neededBy) : '',
    details: String(raw.details || '').trim().slice(0, 1200),
    shortlist,
    createdAt: String(raw.createdAt || now).slice(0, 40),
    updatedAt: String(raw.updatedAt || now).slice(0, 40),
  };
}



// Deterministic prompts derived only from absent fields in the saved public
// snapshot and the buyer's own requirement. These are suggestions, not facts.
export function deriveClarificationQuestionSuggestions(draft, snapshot) {
  const questions = [];
  const catalog = Array.isArray(snapshot?.catalog) ? snapshot.catalog : [];
  if (!catalog.length) questions.push('Could you share the product or service items you currently offer that may match this requirement?');
  if (catalog.some(item => !item?.unit)) questions.push('What unit of measure do you use for the relevant item?');
  if (catalog.some(item => item?.minimumOrderQuantity == null)) questions.push('What is the current minimum order quantity for the relevant item?');
  if (catalog.some(item => item?.leadTimeDays == null)) questions.push('What is the typical lead time from confirmed order to readiness for delivery?');
  if (!(Array.isArray(snapshot?.serviceAreas) && snapshot.serviceAreas.length)) questions.push('Which delivery or service areas can you currently support?');
  if (!(Array.isArray(snapshot?.capabilities) && snapshot.capabilities.length)) questions.push('Could you describe the relevant capabilities and the scope of services you currently provide?');
  if (!(Array.isArray(snapshot?.profile?.businessCategories) && snapshot.profile.businessCategories.length)) questions.push('Which business categories best describe your current offerings?');
  if (String(draft?.quantity || '').trim()) questions.push('Can you confirm whether you can accommodate the requested quantity and unit: ' + String(draft.quantity).trim().slice(0, 80) + '?');
  if (String(draft?.location || '').trim()) questions.push('Can you confirm whether delivery or service is available in ' + String(draft.location).trim().slice(0, 120) + '?');
  const existing = new Set(normalizePrivateSupplierReview(snapshot?.privateReview).clarificationQuestions);
  return [...new Set(questions)].filter(question => !existing.has(question)).slice(0, 8);
}



// Derive a local decision view from saved public evidence and buyer-private
// review fields. Missing fields remain explicit gaps, never inferred facts.
export function deriveLocalSupplierDecisionWorkspace(draft) {
  const shortlist = Array.isArray(draft?.shortlist) ? draft.shortlist.slice(0, MAX_SHORTLIST_SUPPLIERS) : [];
  const rows = shortlist.map(snapshot => {
    const review = normalizePrivateSupplierReview(snapshot?.privateReview);
    const catalog = Array.isArray(snapshot?.catalog) ? snapshot.catalog : [];
    const gaps = [];
    if (!catalog.length) gaps.push('No public catalog items saved');
    if (catalog.some(item => !item?.unit)) gaps.push('Unit missing for one or more catalog items');
    if (catalog.some(item => item?.minimumOrderQuantity == null)) gaps.push('Minimum order quantity not published for one or more items');
    if (catalog.some(item => item?.leadTimeDays == null)) gaps.push('Lead time not published for one or more items');
    if (!(Array.isArray(snapshot?.serviceAreas) && snapshot.serviceAreas.length)) gaps.push('No public service area saved');
    if (!(Array.isArray(snapshot?.capabilities) && snapshot.capabilities.length)) gaps.push('No public capability evidence saved');
    if (!(Array.isArray(snapshot?.profile?.businessCategories) && snapshot.profile.businessCategories.length)) gaps.push('No public business category saved');
    return {
      fingerprint: snapshot?.fingerprint || '',
      name: String(snapshot?.profile?.displayName || 'Public supplier').slice(0, 160),
      status: review.status,
      notePresent: Boolean(review.note),
      gaps,
      reviewComplete: review.status !== 'CONSIDERING' && gaps.length === 0,
    };
  });
  const counts = {
    total: rows.length,
    considering: rows.filter(row => row.status === 'CONSIDERING').length,
    keep: rows.filter(row => row.status === 'KEEP').length,
    notSuitable: rows.filter(row => row.status === 'NOT_SUITABLE').length,
    withEvidenceGaps: rows.filter(row => row.gaps.length > 0).length,
    reviewComplete: rows.filter(row => row.reviewComplete).length,
  };
  return { counts, rows };
}


// Build a buyer-controlled Markdown brief from the local requirement and the
// explicitly public supplier snapshots. Private review fields are included
// only in the separately requested buyer-working copy.
export function buildLocalSourcingBrief(draft, { includePrivateReview = false } = {}) {
  if (!draft || typeof draft !== 'object') return '';
  const value = input => String(input || '').replace(/\s+/g, ' ').trim();
  const lines = [
    '# Sellify sourcing brief',
    '',
    includePrivateReview ? '> BUYER-PRIVATE WORKING COPY — contains private assessments and notes.' : '> SUPPLIER-SHAREABLE DRAFT — excludes buyer-private assessments and notes. Review buyer-entered details before sharing.',
    '',
    '## Requirement',
    '',
    '- Need: ' + (value(draft.need) || 'Not specified'),
    '- Quantity / scale: ' + (value(draft.quantity) || 'Not specified'),
    '- Delivery / service location: ' + (value(draft.location) || 'Not specified'),
    '- Needed by: ' + (value(draft.neededBy) || 'Not specified'),
    '- Additional details: ' + (value(draft.details) || 'None supplied'),
    '',
    '## Public supplier shortlist',
    '',
  ];
  const shortlist = Array.isArray(draft.shortlist) ? draft.shortlist.slice(0, MAX_SHORTLIST_SUPPLIERS) : [];
  if (!shortlist.length) lines.push('No suppliers have been saved to this shortlist.');
  shortlist.forEach((snapshot, index) => {
    const profile = snapshot?.profile || {};
    lines.push('### ' + (index + 1) + '. ' + (value(profile.displayName) || 'Public supplier'));
    lines.push('');
    lines.push('- Snapshot saved: ' + (value(snapshot.savedAt) || 'Unknown'));
    lines.push('- Snapshot status: May be out of date; recheck the current public profile and terms.');
    if (value(profile.description)) lines.push('- Public description: ' + value(profile.description));
    if (profile.businessCategories?.length) lines.push('- Public categories: ' + profile.businessCategories.map(value).filter(Boolean).join(', '));
    if (value(profile.serviceSummary)) lines.push('- Public service summary: ' + value(profile.serviceSummary));
    const areas = (Array.isArray(snapshot.serviceAreas) ? snapshot.serviceAreas : [])
      .map(area => value(area.displayName || area.geoCode || area.countryCode)).filter(Boolean);
    if (areas.length) lines.push('- Published service areas: ' + areas.join(', '));
    const capabilities = (Array.isArray(snapshot.capabilities) ? snapshot.capabilities : [])
      .map(item => value(item.name)).filter(Boolean);
    if (capabilities.length) lines.push('- Public capabilities: ' + capabilities.join(', '));
    const catalog = Array.isArray(snapshot.catalog) ? snapshot.catalog : [];
    if (catalog.length) {
      lines.push('- Published catalog terms:');
      catalog.forEach(item => {
        const terms = [
          item.minimumOrderQuantity == null ? 'minimum not stated' : 'minimum ' + item.minimumOrderQuantity + (item.unit ? ' ' + value(item.unit) : ''),
          item.currency ? 'currency ' + value(item.currency) : '',
          item.leadTimeDays == null ? 'lead time not stated' : item.leadTimeDays + ' days lead time',
        ].filter(Boolean);
        lines.push('  - ' + (value(item.productName) || 'Published item') + ': ' + terms.join('; '));
      });
    } else {
      lines.push('- Published catalog terms: None saved.');
    }
    const approvedQuestions = normalizePrivateSupplierReview(snapshot.privateReview).shareApprovedQuestions;
    if (!includePrivateReview && approvedQuestions.length) {
      lines.push('- Buyer-selected questions for supplier review (included in this draft only; not sent):');
      approvedQuestions.forEach(question => lines.push('  - ' + value(question)));
    }
    if (includePrivateReview) {
      const review = normalizePrivateSupplierReview(snapshot.privateReview);
      const labels = { CONSIDERING: 'Considering', KEEP: 'Keep on shortlist', NOT_SUITABLE: 'Not suitable' };
      lines.push('- BUYER-PRIVATE assessment: ' + labels[review.status]);
      lines.push('- BUYER-PRIVATE note: ' + (value(review.note) || 'No private note'));
      if (review.clarificationQuestions.length) {
        lines.push('- BUYER-PRIVATE unsent clarification questions:');
        review.clarificationQuestions.forEach(question => lines.push('  - ' + value(question)));
      }
    }
    lines.push('');
  });
  lines.push('## Important limitations', '');
  lines.push('- Supplier information is a saved public-profile snapshot and may be stale.');
  lines.push('- Published catalog terms and service-area labels are not independently verified here.');
  lines.push('- This brief is not a quote, accepted offer, availability confirmation, capacity commitment, order, payment or fulfillment instruction.');
  lines.push('- No supplier has been contacted and no requirement, invitation or RFQ has been submitted.');
  return lines.join('\n');
}


export function buildSupplierBriefPreviewMarkup(draft) {
  if (!draft || typeof draft !== 'object') return '';
  const content = buildLocalSourcingBrief(draft, { includePrivateReview: false });
  const shortlist = Array.isArray(draft.shortlist) ? draft.shortlist.slice(0, MAX_SHORTLIST_SUPPLIERS) : [];
  const approvedQuestionCount = shortlist.reduce((total, snapshot) =>
    total + normalizePrivateSupplierReview(snapshot?.privateReview).shareApprovedQuestions.length, 0);
  return '<section class="market-requirement-brief-preview" aria-label="Supplier-safe brief preview">' +
    '<div><strong>Review supplier-safe brief</strong><small>Exact Markdown content prepared for the local download · not sent</small></div>' +
    '<div class="market-requirement-brief-preview-summary">' +
      '<span>' + approvedQuestionCount + ' buyer-approved question' + (approvedQuestionCount === 1 ? '' : 's') + ' included</span>' +
      '<span>Private assessments excluded</span>' +
      '<span>Private notes excluded</span>' +
      '<span>Unapproved questions excluded</span>' +
    '</div>' +
    '<p>Check buyer-entered requirement details and the saved public supplier snapshots. Remove any question approval or edit the requirement before downloading if needed.</p>' +
    '<pre class="market-requirement-brief-preview-content">' + escapeHtml(content) + '</pre>' +
    '<small>This is a document preview only. No supplier contact, invitation, message or submission occurs.</small>' +
    '</section>';
}


export function buildSupplierSpecificMessageDraft(draft, supplierFingerprint) {
  if (!draft || typeof draft !== 'object') return null;
  const shortlist = Array.isArray(draft.shortlist) ? draft.shortlist.slice(0, MAX_SHORTLIST_SUPPLIERS) : [];
  const supplier = shortlist.find(item => item?.fingerprint === supplierFingerprint);
  if (!supplier) return null;
  const profile = supplier.profile || {};
  const supplierName = String(profile.displayName || 'Supplier').trim().slice(0, 160);
  const value = input => String(input || '').replace(/\s+/g, ' ').trim();
  const subject = 'Sourcing inquiry: ' + (value(draft.need) || 'product or service requirement');
  const lines = [
    'Hello ' + supplierName + ',',
    '',
    'We are exploring sourcing options for the following requirement and would like to understand whether it may fit your current offering.',
    '',
    'Requirement:',
    '- Need: ' + (value(draft.need) || 'Not specified'),
  ];
  if (value(draft.quantity)) lines.push('- Quantity / scale: ' + value(draft.quantity));
  if (value(draft.location)) lines.push('- Delivery / service location: ' + value(draft.location));
  if (value(draft.neededBy)) lines.push('- Needed by: ' + value(draft.neededBy));
  if (value(draft.details)) lines.push('- Additional details: ' + value(draft.details));
  const approved = normalizePrivateSupplierReview(supplier.privateReview).shareApprovedQuestions;
  if (approved.length) {
    lines.push('', 'Questions for your review:');
    approved.forEach(question => lines.push('- ' + value(question)));
  }
  lines.push(
    '',
    'If this requirement may be suitable, please share the relevant current product or service details, indicative terms, lead time and any constraints for us to review.',
    '',
    'This is an inquiry only, not an order, accepted offer, availability confirmation or commitment.',
    '',
    'Thank you.',
  );
  return { supplierName, subject, body: lines.join('\n') };
}


export function buildSupplierResponseConfirmationMessageDraft(draft, supplierFingerprint, responseId) {
  if (!draft || typeof draft !== 'object' || !supplierFingerprint || !responseId) return null;
  const shortlist = Array.isArray(draft.shortlist) ? draft.shortlist.slice(0, MAX_SHORTLIST_SUPPLIERS) : [];
  const supplier = shortlist.find(item => item?.fingerprint === supplierFingerprint);
  if (!supplier) return null;
  const response = normalizePrivateSupplierReview(supplier.privateReview).supplierResponses
    .find(item => item.id === responseId);
  if (!response) return null;
  const supplierName = String(supplier.profile?.displayName || 'Supplier').trim().slice(0, 160);
  const value = input => String(input ?? '').replace(/\s+/g, ' ').trim();
  const subject = 'Please confirm sourcing terms: ' + (value(draft.need) || 'product or service requirement');
  const terms = [];
  if (response.priceAmount != null) {
    const price = [value(response.currency), String(response.priceAmount), value(response.priceUnit) ? '/ ' + value(response.priceUnit) : ''].filter(Boolean).join(' ');
    terms.push('- Price recorded: ' + price);
  }
  if (value(response.quantityBasis)) terms.push('- Quantity / price basis recorded: ' + value(response.quantityBasis));
  if (response.minimumOrderQuantity != null || value(response.minimumOrderUnit)) {
    terms.push('- Minimum order recorded: ' + (response.minimumOrderQuantity == null ? 'not stated' : String(response.minimumOrderQuantity)) + (value(response.minimumOrderUnit) ? ' ' + value(response.minimumOrderUnit) : ''));
  }
  if (response.leadTimeDays != null) terms.push('- Lead time recorded: ' + String(response.leadTimeDays) + ' days');
  if (value(response.validUntil)) terms.push('- Validity date recorded: ' + value(response.validUntil));
  if (value(response.includedCosts)) terms.push('- Included costs recorded: ' + value(response.includedCosts));
  if (value(response.taxTreatment)) terms.push('- Tax treatment recorded: ' + value(response.taxTreatment));
  if (value(response.conditions)) terms.push('- Conditions recorded: ' + value(response.conditions));
  const lines = [
    'Hello ' + supplierName + ',',
    '',
    'We recorded the following terms from an earlier conversation about this sourcing requirement. These are buyer-entered notes and may contain transcription or interpretation errors.',
    '',
    'Requirement:',
    '- Need: ' + (value(draft.need) || 'Not specified'),
  ];
  if (value(draft.quantity)) lines.push('- Quantity / scale: ' + value(draft.quantity));
  if (value(draft.location)) lines.push('- Delivery / service location: ' + value(draft.location));
  if (value(draft.neededBy)) lines.push('- Needed by: ' + value(draft.neededBy));
  lines.push('', 'Terms for your confirmation (buyer-entered; not verified):');
  if (terms.length) lines.push(...terms);
  else lines.push('- No structured commercial terms were recorded.');
  lines.push(
    '',
    'Please confirm which items are accurate, correct any errors, and identify any missing or changed terms. If appropriate, please issue your own current formal proposal with its validity period and applicable conditions.',
    '',
    'This request is for confirmation only. It is not an order, accepted offer, Commerce Quote, availability confirmation or commitment.',
    '',
    'Thank you.',
  );
  return { supplierName, subject, body: lines.join('\n') };
}

export function buildSupplierResponseConfirmationPreviewMarkup(draft, supplierFingerprint, responseId) {
  const message = buildSupplierResponseConfirmationMessageDraft(draft, supplierFingerprint, responseId);
  if (!message) return '';
  return '<section class="market-requirement-message-preview" aria-label="Supplier term confirmation inquiry">' +
    '<div><strong>Supplier term-confirmation inquiry</strong><small>Prepared for ' + escapeHtml(message.supplierName) + ' only · local draft · not sent</small></div>' +
    '<div class="market-requirement-message-field"><strong>Subject</strong><pre>' + escapeHtml(message.subject) + '</pre></div>' +
    '<div class="market-requirement-message-field"><strong>Exact message</strong><pre>' + escapeHtml(message.body) + '</pre></div>' +
    '<small>Only this supplier and this selected response are included. Private buyer notes, correction history, assessments and other suppliers are excluded. No recipient is inferred and nothing is sent.</small>' +
    '</section>';
}

function downloadSupplierResponseConfirmationDraft(draft, supplierFingerprint, responseId) {
  const message = buildSupplierResponseConfirmationMessageDraft(draft, supplierFingerprint, responseId);
  if (!message || typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const slug = message.supplierName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'supplier';
  const content = 'Subject: ' + message.subject + '\n\n' + message.body;
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  anchor.href = url;
  anchor.download = 'sellify-term-confirmation-' + slug + '.txt';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function supplierResponseConfirmationPreviewMarkup() {
  const { draftId, supplierFingerprint, responseId } = supplierResponseConfirmationPreview;
  if (!draftId || !supplierFingerprint || !responseId) return '';
  const draft = drafts.find(item => item.id === draftId);
  if (!draft) return '';
  return buildSupplierResponseConfirmationPreviewMarkup(draft, supplierFingerprint, responseId) +
    '<div class="market-requirement-message-preview-actions">' +
      '<button type="button" data-requirement-action="download-response-confirmation" data-draft-id="' + escapeAttr(draftId) + '" data-supplier-key="' + escapeAttr(supplierFingerprint) + '" data-response-id="' + escapeAttr(responseId) + '">Download confirmation inquiry</button>' +
      '<button type="button" data-requirement-action="close-response-confirmation-preview">Close preview</button>' +
    '</div>';
}

export function buildSupplierSpecificMessagePreviewMarkup(draft, supplierFingerprint) {
  const message = buildSupplierSpecificMessageDraft(draft, supplierFingerprint);
  if (!message) return '';
  return '<section class="market-requirement-message-preview" aria-label="Supplier-specific message draft">' +
    '<div><strong>Supplier-specific communication draft</strong><small>Prepared for ' + escapeHtml(message.supplierName) + ' only · local draft · not sent</small></div>' +
    '<div class="market-requirement-message-field"><strong>Subject</strong><pre>' + escapeHtml(message.subject) + '</pre></div>' +
    '<div class="market-requirement-message-field"><strong>Message</strong><pre>' + escapeHtml(message.body) + '</pre></div>' +
    '<small>No recipient or contact details are included. Use a supplier contact channel you have independently verified and are authorized to use. This draft contains no information about other shortlisted suppliers or your private assessment.</small>' +
    '</section>';
}

function downloadSupplierMessageDraft(draft, supplierFingerprint) {
  const message = buildSupplierSpecificMessageDraft(draft, supplierFingerprint);
  if (!message || typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const slug = message.supplierName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'supplier';
  const content = 'Subject: ' + message.subject + '\n\n' + message.body;
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  anchor.href = url;
  anchor.download = 'sellify-message-draft-' + slug + '.txt';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function supplierMessagePreviewMarkup() {
  const { draftId, supplierFingerprint } = supplierMessagePreview;
  if (!draftId || !supplierFingerprint) return '';
  const draft = drafts.find(item => item.id === draftId);
  if (!draft || !(draft.shortlist || []).some(item => item.fingerprint === supplierFingerprint)) return '';
  return buildSupplierSpecificMessagePreviewMarkup(draft, supplierFingerprint) +
    '<div class="market-requirement-message-preview-actions">' +
      '<button type="button" data-requirement-action="download-supplier-message" data-draft-id="' + escapeAttr(draftId) + '" data-supplier-key="' + escapeAttr(supplierFingerprint) + '">Download message draft</button>' +
      '<button type="button" data-requirement-action="close-supplier-message-preview">Close message preview</button>' +
    '</div>';
}

function supplierBriefPreviewMarkup() {
  if (!supplierBriefPreviewDraftId) return '';
  const draft = drafts.find(item => item.id === supplierBriefPreviewDraftId);
  if (!draft) return '';
  return buildSupplierBriefPreviewMarkup(draft) +
    '<div class="market-requirement-brief-preview-actions">' +
      '<button type="button" data-requirement-action="download-supplier-brief" data-draft-id="' + escapeAttr(draft.id) + '">Download reviewed supplier-safe brief</button>' +
      '<button type="button" data-requirement-action="close-supplier-brief-preview">Close preview</button>' +
    '</div>';
}

function downloadLocalSourcingBrief(draft, includePrivateReview) {
  const content = buildLocalSourcingBrief(draft, { includePrivateReview });
  if (!content || typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const slug = String(draft.need || 'requirement').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'requirement';
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  anchor.href = url;
  anchor.download = 'sellify-' + (includePrivateReview ? 'private-review-' : 'supplier-brief-') + slug + '.md';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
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
      quantityStatus,
      quantityMessage,
    };
  });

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
    location: {
      requested: location || null,
      status: locationStatus,
      message: locationStatus === 'EXACT_PUBLIC_LABEL'
        ? 'Exact text matches a published service-area label; geographic coverage is not independently verified'
        : location ? 'No exact public area-label match; location coverage remains unverified' : 'No location supplied',
    },
  };
}



export function evaluateLocalSupplierResponseTerms(draft, response) {
  const requested = parseRequirementQuantity(draft?.quantity);
  const minimum = response?.minimumOrderQuantity;
  const minimumUnit = String(response?.minimumOrderUnit || '').trim().toLowerCase();
  let minimumOrderStatus = 'REQUIREMENT_QUANTITY_UNCLEAR';
  let minimumOrderMessage = 'Enter a simple requested quantity and unit (for example, 200 kg) before comparing the recorded minimum.';
  if (requested) {
    if (minimum == null || !minimumUnit) {
      minimumOrderStatus = 'MINIMUM_NOT_STATED';
      minimumOrderMessage = 'Minimum order was not recorded; confirm it with the supplier.';
    } else if (minimumUnit !== requested.unit) {
      minimumOrderStatus = 'UNIT_DIFFERS';
      minimumOrderMessage = 'Requested unit and recorded minimum unit differ; no conversion is applied.';
    } else if (requested.quantity < Number(minimum)) {
      minimumOrderStatus = 'BELOW_REPORTED_MINIMUM';
      minimumOrderMessage = 'Buyer-entered quantity is below the manually recorded minimum; reconfirm before proceeding.';
    } else {
      minimumOrderStatus = 'AT_OR_ABOVE_REPORTED_MINIMUM';
      minimumOrderMessage = 'Buyer-entered quantity is at or above the manually recorded minimum; this is not a supply or acceptance confirmation.';
    }
  }
  const fields = [
    ['Price amount', response?.priceAmount != null],
    ['Currency', Boolean(response?.currency)],
    ['Price unit', Boolean(response?.priceUnit)],
    ['Quantity basis', Boolean(response?.quantityBasis)],
    ['Minimum order quantity and unit', response?.minimumOrderQuantity != null && Boolean(response?.minimumOrderUnit)],
    ['Lead time', response?.leadTimeDays != null],
    ['Validity date', Boolean(response?.validUntil)],
    ['Included costs', Boolean(response?.includedCosts)],
    ['Tax treatment', Boolean(response?.taxTreatment)],
    ['Conditions', Boolean(response?.conditions)],
  ];
  const recordedCount = fields.filter(([, present]) => present).length;
  return {
    minimumOrderStatus,
    minimumOrderMessage,
    recordedCount,
    totalFields: fields.length,
    missingFields: fields.filter(([, present]) => !present).map(([label]) => label),
  };
}


export function buildLocalSupplierCommercialComparisonReport(draft) {
  if (!draft || typeof draft !== 'object') return '';
  const comparison = deriveLocalSupplierResponseComparison(draft);
  const lines = [
    '# Sellify — private supplier commercial comparison',
    '',
    '> BUYER-PRIVATE LOCAL REPORT — based on buyer-entered response notes saved on this device. Not supplier-authored or independently verified.',
    '',
    '## Requirement',
    '',
    '- Need: ' + String(draft.need || 'Not specified').replace(/\s+/g, ' ').trim(),
    '- Quantity / scale: ' + String(draft.quantity || 'Not specified').replace(/\s+/g, ' ').trim(),
    '- Location: ' + String(draft.location || 'Not specified').replace(/\s+/g, ' ').trim(),
    '',
    '## Directly comparable recorded price groups',
    '',
  ];
  if (!comparison.groups.length) lines.push('No group contains at least two responses with a complete matching stated basis.');
  comparison.groups.forEach((group, index) => {
    lines.push('### Group ' + (index + 1) + ': ' + group.currency + ' / ' + group.priceUnit);
    lines.push('');
    lines.push('- Quantity basis: ' + group.quantityBasis);
    lines.push('- Included costs (entered): ' + group.includedCosts);
    lines.push('- Tax treatment (entered): ' + group.taxTreatment);
    lines.push('- Entries:');
    group.entries.forEach(entry => lines.push('  - ' + entry.supplierName + ': ' + group.currency + ' ' + entry.amount + ' (recorded ' + (entry.recordedAt || 'time not recorded') + ')'));
    lines.push('');
  });
  lines.push('## Responses not directly comparable', '');
  const notComparable = comparison.entries.filter(entry => !entry.directlyComparable);
  if (!notComparable.length) lines.push('None.');
  notComparable.forEach(entry => {
    const response = entry.response;
    const missing = [];
    if (response.priceAmount == null) missing.push('price amount');
    if (!response.currency) missing.push('currency');
    if (!response.priceUnit) missing.push('price unit');
    if (!response.quantityBasis) missing.push('quantity basis');
    if (!response.includedCosts) missing.push('included-cost description');
    if (!response.taxTreatment) missing.push('tax treatment');
    lines.push('- ' + entry.supplierName + ' — ' + response.responseSummary);
    lines.push('  - Recorded price: ' + (response.priceAmount == null ? 'not stated' : response.priceAmount + ' ' + (response.currency || 'currency unknown') + (response.priceUnit ? ' / ' + response.priceUnit : '')));
    lines.push('  - Comparison gaps: ' + (missing.length ? missing.join(', ') : 'No matching second response with the same complete basis'));
    lines.push('  - Correction versions preserved: ' + (response.revisionHistory?.length || 0));
  });
  lines.push('', '## All recorded response terms and correction history', '');
  comparison.entries.forEach(entry => {
    const response = entry.response;
    lines.push('### ' + entry.supplierName + ' — ' + response.responseSummary);
    lines.push('');
    lines.push('- Price: ' + (response.priceAmount == null ? 'not stated' : response.priceAmount + ' ' + (response.currency || 'currency unknown') + (response.priceUnit ? ' / ' + response.priceUnit : '')));
    lines.push('- Quantity basis: ' + (response.quantityBasis || 'not stated'));
    lines.push('- Minimum order: ' + (response.minimumOrderQuantity == null ? 'not stated' : response.minimumOrderQuantity + ' ' + (response.minimumOrderUnit || 'unit not stated')));
    lines.push('- Lead time: ' + (response.leadTimeDays == null ? 'not stated' : response.leadTimeDays + ' days'));
    lines.push('- Validity date: ' + (response.validUntil || 'not stated'));
    lines.push('- Included costs: ' + (response.includedCosts || 'not stated'));
    lines.push('- Tax treatment: ' + (response.taxTreatment || 'not stated'));
    lines.push('- Conditions: ' + (response.conditions || 'not stated'));
    lines.push('- Private buyer notes: ' + (response.notes || 'none recorded'));
    lines.push('- First recorded in Sellify: ' + (response.recordedAt || 'time not recorded'));
    lines.push('- Receipt channel (buyer-entered): ' + (response.receivedVia || 'not recorded'));
    lines.push('- Receipt date (buyer-entered): ' + (response.receivedOn || 'not recorded'));
    lines.push('- Private source reference: ' + (response.sourceReference || 'not recorded'));
    if (response.revisionHistory?.length) {
      lines.push('- Preserved correction history:');
      response.revisionHistory.forEach(revision => lines.push('  - ' + (revision.supersededAt || 'time not recorded') + ' — ' + revision.responseSummary +
        (revision.priceAmount == null ? '' : ' — ' + revision.priceAmount + ' ' + (revision.currency || '') + (revision.priceUnit ? ' / ' + revision.priceUnit : '')) +
        (revision.correctionNote ? ' — correction note: ' + revision.correctionNote : '')));
    } else {
      lines.push('- Preserved correction history: none');
    }
    lines.push('');
  });
  lines.push('', '## Interpretation limits', '');
  lines.push('- Comparability is based only on exact entered currency, case-insensitive price unit, quantity basis, included-cost description and tax treatment.');
  lines.push('- No currency conversion, unit conversion, tax calculation, transport normalization, landed-cost calculation or supplier ranking is performed.');
  lines.push('- Validity, lead time, minimum quantity and conditions remain buyer-entered terms and are not verified.');
  lines.push('- Correction history records prior buyer-entered versions; timestamps indicate when notes were recorded in Sellify, not when a supplier made a statement.');
  lines.push('- This report is not a Commerce Quote, accepted offer, Order, Payment, Procurement award, inventory reservation, booking, fulfillment instruction or commitment.');
  lines.push('- No supplier is contacted and no information is submitted or sent.');
  return lines.join('\n');
}

export function buildPrivateSourcingDecisionDossier(draft) {
  if (!draft || typeof draft !== 'object') return '';
  const normalized = normalizeRequirementDraft(draft, draft.updatedAt || new Date().toISOString());
  if (!normalized) return '';
  const value = input => String(input ?? '').replace(/\s+/g, ' ').trim();
  const decision = deriveLocalSupplierDecisionWorkspace(normalized);
  const lines = [
    '# Sellify — private sourcing decision dossier',
    '',
    '> BUYER-PRIVATE DEVICE-LOCAL RECORD. Contains private assessments, notes, interaction history and buyer-entered commercial response records. Do not share this file with suppliers.',
    '',
    '- Generated in Sellify: ' + new Date().toISOString(),
    '- Requirement last updated locally: ' + (normalized.updatedAt || 'not recorded'),
    '- Supplier snapshots and manually recorded responses may be stale or incomplete.',
    '',
    '## Decision overview',
    '',
    '- Saved suppliers: ' + decision.counts.total,
    '- Considering: ' + decision.counts.considering,
    '- Keep on shortlist: ' + decision.counts.keep,
    '- Marked not suitable: ' + decision.counts.notSuitable,
    '- Suppliers with public evidence gaps: ' + decision.counts.withEvidenceGaps,
    '- Reviews with no detected gaps and a non-default status: ' + decision.counts.reviewComplete,
    '',
    'These are buyer-controlled review states and field-presence summaries, not verified supplier eligibility, capability, availability, quality or suitability.',
    '',
    '## Supplier follow-up register',
    '',
  ];
  if (!normalized.shortlist.length) lines.push('No suppliers are saved to this requirement yet.');
  normalized.shortlist.forEach((snapshot, index) => {
    const review = normalizePrivateSupplierReview(snapshot.privateReview);
    const row = decision.rows[index];
    const name = value(snapshot.profile?.displayName) || 'Public supplier';
    lines.push('### ' + name);
    lines.push('');
    lines.push('- Buyer assessment: ' + review.status);
    lines.push('- Public snapshot saved: ' + (value(snapshot.savedAt) || 'date not recorded') + ' — recheck because it may be out of date.');
    if (row?.gaps.length) {
      lines.push('- Public information gaps to verify:');
      row.gaps.forEach(gap => lines.push('  - ' + gap));
    } else {
      lines.push('- No gaps detected in the saved public fields; this is not independent verification.');
    }
    if (review.clarificationQuestions.length) {
      lines.push('- Buyer-authored clarification questions:');
      review.clarificationQuestions.forEach(question => lines.push('  - ' + question +
        (review.shareApprovedQuestions.includes(question) ? ' [selected for supplier-safe draft only; not sent]' : ' [private / not approved for sharing]')));
    } else {
      lines.push('- No clarification questions recorded.');
    }
    if (review.supplierResponses.length) {
      lines.push('- Manually recorded response entries: ' + review.supplierResponses.length + ' — see commercial comparison section.');
      lines.push('- Verify with the supplier that the terms are current and accurately recorded before relying on them.');
    } else {
      lines.push('- No supplier response has been recorded locally.');
    }
    lines.push('');
  });
  lines.push('## Private supplier interaction history', '');
  let interactionCount = 0;
  normalized.shortlist.forEach(snapshot => {
    const review = normalizePrivateSupplierReview(snapshot.privateReview);
    if (!review.communicationLog.length) return;
    interactionCount += review.communicationLog.length;
    lines.push('### ' + (value(snapshot.profile?.displayName) || 'Public supplier'));
    lines.push('');
    review.communicationLog.forEach(item => {
      const label = item.kind === 'SENT_EXTERNALLY' ? 'Buyer marked message sent externally' :
        item.kind === 'REPLY_RECEIVED' ? 'Buyer recorded a supplier reply' : 'Buyer private follow-up note';
      lines.push('- ' + label + ' (' + (item.recordedAt || 'record time not recorded') + '): ' + value(item.note));
    });
    lines.push('');
  });
  if (!interactionCount) lines.push('No interaction history recorded.');
  lines.push('', '## Private response evidence follow-up', '');
  let evidenceReviewCount = 0;
  normalized.shortlist.forEach(snapshot => {
    const privateReview = normalizePrivateSupplierReview(snapshot.privateReview);
    privateReview.supplierResponses.forEach(response => {
      const evidence = normalizeSupplierResponseReview(response.verificationReview);
      evidenceReviewCount += 1;
      lines.push('### ' + (value(snapshot.profile?.displayName) || 'Public supplier') + ' — ' + value(response.responseSummary));
      lines.push('');
      lines.push('- Buyer-maintained status: ' + evidence.status);
      lines.push('- Review recorded: ' + (evidence.recordedAt || 'not recorded'));
      if (evidence.note) lines.push('- Private follow-up note: ' + value(evidence.note));
      if (evidence.history.length) {
        lines.push('- Prior follow-up states:');
        evidence.history.forEach(item => lines.push('  - ' + item.status + ' (' + (item.recordedAt || 'time not recorded') + ')' + (item.note ? ': ' + value(item.note) : '')));
      }
      lines.push('');
    });
  });
  if (!evidenceReviewCount) lines.push('No response evidence follow-up reviews recorded.');
  lines.push('', '## Buyer-private sourcing working brief', '');
  lines.push(buildLocalSourcingBrief(normalized, { includePrivateReview: true }));
  lines.push('', '## Buyer-private commercial response comparison', '');
  lines.push(buildLocalSupplierCommercialComparisonReport(normalized));
  lines.push('', '## Required interpretation and handling limits', '');
  lines.push('- Supplier profile and catalog information is a saved public snapshot; refresh and verify it before decisions.');
  lines.push('- Assessments, questions, interaction logs, receipt provenance and response terms are buyer-entered private records.');
  lines.push('- Sellify does not verify external message delivery, supplier authorship, sender identity, document authenticity or the truth/currentness of manually recorded terms.');
  lines.push('- Comparable price groups use the exact stated basis only; no currency conversion, unit conversion, tax, freight or landed-cost calculation is performed.');
  lines.push('- This dossier is not a supplier-authored Proposal, Commerce Quote, Procurement Award, purchase order, accepted offer, Order, Payment, inventory reservation, booking, fulfillment instruction or commitment.');
  lines.push('- It remains on this device unless the buyer explicitly exports or shares the downloaded file. No supplier is contacted and no data is submitted by generating it.');
  return lines.join('\n');
}

function downloadPrivateSourcingDecisionDossier(draft) {
  const content = buildPrivateSourcingDecisionDossier(draft);
  if (!content || typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const slug = String(draft.need || 'requirement').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'requirement';
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  anchor.href = url;
  anchor.download = 'sellify-private-sourcing-decision-dossier-' + slug + '.md';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function downloadLocalSupplierCommercialComparisonReport(draft) {
  const content = buildLocalSupplierCommercialComparisonReport(draft);
  if (!content || typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  const slug = String(draft.need || 'requirement').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'requirement';
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  anchor.href = url;
  anchor.download = 'sellify-private-commercial-comparison-' + slug + '.md';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function supplierResponseComparisonMarkup(draft) {
  const comparison = deriveLocalSupplierResponseComparison(draft);
  if (!comparison.entries.length) return '';
  const groups = comparison.groups.map(group =>
    '<li><strong>' + escapeHtml(group.currency + ' ' + group.priceUnit + ' · ' + group.quantityBasis) + '</strong>' +
    '<small>Same entered basis only · costs: ' + escapeHtml(group.includedCosts) + ' · tax: ' + escapeHtml(group.taxTreatment) + '</small>' +
    '<ul>' + group.entries.map(entry => '<li>' + escapeHtml(entry.supplierName) + ': <strong>' + escapeHtml(group.currency + ' ' + String(entry.amount)) + '</strong></li>').join('') + '</ul></li>'
  ).join('');
  return '<section class="market-requirement-response-comparison" aria-label="Supplier response comparison">' +
    '<strong>Response comparison · buyer-entered records</strong>' +
    (groups ? '<p>Only prices with the same currency, price unit, quantity basis, included-cost description and tax treatment are grouped below. Values are not normalized totals and are not independently verified.</p><ul>' + groups + '</ul>' :
      '<p>No directly comparable price group yet. Add at least two responses with matching currency, price unit, quantity basis, included-cost description and tax treatment.</p>') +
    '<small>Comparison is descriptive only. It does not rank supplier suitability, verify an offer, calculate landed cost, accept a Quote or create a commitment.</small>' +
    '<button type="button" data-requirement-action="download-commercial-comparison" data-draft-id="' + escapeAttr(draft.id) + '">Download private commercial comparison</button>' +
    '<small>The report stays on this device until you choose to share it. Review it carefully; it contains buyer-entered private notes and is not supplier-safe.</small>' +
  '</section>';
}

function supplierShortlistMarkup(draft) {
  const shortlist = Array.isArray(draft?.shortlist) ? draft.shortlist : [];
  if (!shortlist.length) return '';
  const decision = deriveLocalSupplierDecisionWorkspace(draft);
  const counts = decision.counts;
  const decisionRows = decision.rows.map(row =>
    '<li><strong>' + escapeHtml(row.name) + '</strong><span>' +
      (row.status === 'KEEP' ? 'Keep on shortlist' : row.status === 'NOT_SUITABLE' ? 'Not suitable' : 'Considering') +
      '</span>' +
      (row.gaps.length ? '<small>Information to verify: ' + escapeHtml(row.gaps.join(' · ')) + '</small>' : '<small>No gaps detected in the saved public fields; this is not independent verification.</small>') +
    '</li>'
  ).join('');
  return '<section class="market-requirement-shortlist" aria-label="Private supplier shortlist">' +
    '<div class="market-requirement-shortlist-heading"><strong>Saved supplier shortlist</strong><small>' + shortlist.length + ' of ' + MAX_SHORTLIST_SUPPLIERS + ' · private to this device</small></div>' +
    '<section class="market-requirement-decision" aria-label="Buyer decision workspace">' +
      '<div><strong>Decision workspace</strong><small>Private review summary · no supplier is contacted</small></div>' +
      '<div class="market-requirement-decision-metrics">' +
        '<span><strong>' + counts.considering + '</strong>Considering</span>' +
        '<span><strong>' + counts.keep + '</strong>Keep</span>' +
        '<span><strong>' + counts.notSuitable + '</strong>Not suitable</span>' +
        '<span><strong>' + counts.withEvidenceGaps + '</strong>With information gaps</span>' +
      '</div>' +
      '<ul class="market-requirement-decision-list">' + decisionRows + '</ul>' +
      '<button type="button" data-requirement-action="download-private-sourcing-dossier" data-draft-id="' + escapeAttr(draft.id) + '">Download private sourcing decision dossier</button>' +
      '<small>Consolidates your local requirement, supplier snapshots, private review, follow-ups, interaction history and recorded terms. Buyer-private; not supplier-safe. No data is sent.</small>' +
      '<small>Information gaps are based only on fields in saved public snapshots. They are prompts for buyer follow-up, not proof that a supplier lacks the capability.</small>' +
      supplierResponseComparisonMarkup(draft) +
    '</section>' +
    '<div class="market-requirement-shortlist-grid">' +
    shortlist.map(snapshot => {
      const profile = snapshot.profile || {};
      const products = (Array.isArray(snapshot.catalog) ? snapshot.catalog : []).map(item => {
        const terms = [
          item.minimumOrderQuantity == null ? 'Minimum not stated' : 'Minimum ' + item.minimumOrderQuantity + (item.unit ? ' ' + item.unit : ''),
          item.currency ? 'Currency ' + item.currency : '',
          item.leadTimeDays == null ? 'Lead time not stated' : item.leadTimeDays + ' days lead time',
        ].filter(Boolean).join(' · ');
        return '<li><strong>' + escapeHtml(item.productName) + '</strong><small>' + escapeHtml(terms) + '</small></li>';
      }).join('');
      const capabilities = (Array.isArray(snapshot.capabilities) ? snapshot.capabilities : []).map(item => item.name).filter(Boolean);
      const areas = (Array.isArray(snapshot.serviceAreas) ? snapshot.serviceAreas : [])
        .map(item => item.displayName || item.geoCode || item.countryCode).filter(Boolean);
      return '<article class="market-requirement-shortlist-card">' +
        '<div><strong>' + escapeHtml(profile.displayName || 'Public supplier') + '</strong><small>Saved snapshot · may be out of date</small></div>' +
        (profile.description ? '<p>' + escapeHtml(profile.description) + '</p>' : '') +
        (products ? '<div><small>Published catalog terms</small><ul>' + products + '</ul></div>' : '<small>No public catalog terms saved</small>') +
        (capabilities.length ? '<small>Capabilities: ' + escapeHtml(capabilities.join(' · ')) + '</small>' : '') +
        (areas.length ? '<small>Public service areas: ' + escapeHtml(areas.join(' · ')) + '</small>' : '') +
        (profile.businessCategories?.length ? '<small>Categories: ' + escapeHtml(profile.businessCategories.join(' · ')) + '</small>' : '') +
        (profile.serviceSummary ? '<small>Services: ' + escapeHtml(profile.serviceSummary) + '</small>' : '') +
        '<label class="market-requirement-private-review">Your private assessment' +
          '<select data-supplier-review data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">' +
            '<option value="CONSIDERING"' + (snapshot.privateReview?.status === 'CONSIDERING' ? ' selected' : '') + '>Considering</option>' +
            '<option value="KEEP"' + (snapshot.privateReview?.status === 'KEEP' ? ' selected' : '') + '>Keep on shortlist</option>' +
            '<option value="NOT_SUITABLE"' + (snapshot.privateReview?.status === 'NOT_SUITABLE' ? ' selected' : '') + '>Not suitable</option>' +
          '</select>' +
        '</label>' +
        '<label class="market-requirement-private-review">Private note (up to 500 characters)' +
          '<textarea data-supplier-note data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="500" rows="2" placeholder="Your own comparison notes">' + escapeHtml(snapshot.privateReview?.note || '') + '</textarea>' +
        '</label>' +
        '<div class="market-requirement-clarifications">' +
          '<strong>Private clarification questions (unsent)</strong>' +
          (deriveClarificationQuestionSuggestions(draft, snapshot).length
            ? '<div class="market-requirement-clarification-suggestions"><small>Suggested from information not present in this saved snapshot</small>' +
              deriveClarificationQuestionSuggestions(draft, snapshot).map((question, index) =>
                '<button type="button" data-requirement-action="add-suggested-clarification-question" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-suggestion-index="' + index + '">+ ' + escapeHtml(question) + '</button>'
              ).join('') + '</div>'
            : '') +
          '<ul>' + (snapshot.privateReview?.clarificationQuestions || []).map((question, index) => {
            const approved = (snapshot.privateReview?.shareApprovedQuestions || []).includes(question);
            return '<li><span>' + escapeHtml(question) + '</span>' +
              '<button type="button" data-requirement-action="toggle-share-clarification-question" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-question-index="' + index + '">' +
              (approved ? 'Remove from shareable brief' : 'Include in shareable brief') + '</button>' +
              '<button type="button" data-requirement-action="remove-clarification-question" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-question-index="' + index + '" aria-label="Remove clarification question">Remove</button></li>';
          }).join('') + '</ul>' +
          '<small>Only questions explicitly included above appear in the supplier-shareable download. This does not send anything.</small>' +
          '<label>Add a question for your own review' +
            '<textarea data-supplier-question-input data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="240" rows="2" placeholder="e.g. Can you confirm the current harvest period and quality specifications?"></textarea>' +
          '</label>' +
          '<button type="button" data-requirement-action="add-clarification-question" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">Save question privately</button>' +
          '<small>Questions remain on this device. They are not sent to suppliers.</small>' +
        '</div>' +
        '<section class="market-requirement-interaction-log" aria-label="Private supplier interaction log">' +
          '<strong>Private interaction log · this device only · up to 20 records</strong>' +
          ((snapshot.privateReview?.communicationLog || []).map(item =>
            '<article><small>' + escapeHtml(item.kind === 'SENT_EXTERNALLY' ? 'Marked sent outside Sellify' : item.kind === 'REPLY_RECEIVED' ? 'Supplier reply recorded' : 'Private follow-up note') +
            (item.recordedAt ? ' · ' + escapeHtml(new Date(item.recordedAt).toLocaleString()) : '') + '</small><p>' + escapeHtml(item.note) + '</p></article>'
          ).join('') || '<small>No interactions recorded yet.</small>') +
          '<label>Record an interaction after it occurs' +
            '<select data-supplier-log-kind data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">' +
              '<option value="SENT_EXTERNALLY">I sent a message outside Sellify</option>' +
              '<option value="REPLY_RECEIVED">I received a supplier reply</option>' +
              '<option value="FOLLOW_UP_NOTE">Private follow-up note</option>' +
            '</select>' +
          '</label>' +
          '<label>Interaction details (up to 1,000 characters)' +
            '<textarea data-supplier-log-note data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="1000" rows="3" placeholder="Record a manually observed event or summarize the reply. Avoid unnecessary personal/contact information."></textarea>' +
          '</label>' +
          '<button type="button" data-requirement-action="record-supplier-interaction" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">Save interaction privately</button>' +
          '<small>The log preserves its first 20 records and will not silently discard older entries. Sellify does not verify that a message was sent or a reply received. Timestamps are when the buyer recorded the note, not independently verified event times. These are buyer-entered notes, not supplier-authored messages or verified delivery records.</small>' +
        '</section>' +

        '<section class="market-requirement-response-entry" data-supplier-response-form data-editing-response-id="" aria-label="Record supplier response">' +
          '<strong>Record a supplier response manually</strong>' +
          '<small>Use details you personally received outside Sellify. This is a private buyer-entered summary, not a verified supplier message or Commerce Quote.</small>' +
          ((snapshot.privateReview?.supplierResponses || []).map(response => {
            const comparable = deriveLocalSupplierResponseComparison(draft).entries.find(entry => entry.supplierFingerprint === snapshot.fingerprint && entry.response.id === response.id);
            return '<article><strong>' + escapeHtml(response.responseSummary) + '</strong>' +
              '<small>First recorded ' + escapeHtml(new Date(response.recordedAt).toLocaleString()) + ' · buyer-entered · not verified' +
                (response.receivedVia ? ' · channel: ' + escapeHtml(({ IN_PERSON: 'In person', PHONE: 'Phone', WRITTEN_MESSAGE: 'Written message', MESSAGING: 'Messaging', DOCUMENT: 'Document', OTHER: 'Other' })[response.receivedVia]) : '') +
                (response.receivedOn ? ' · received date (buyer-entered): ' + escapeHtml(response.receivedOn) : '') +
                (response.sourceReference ? ' · reference (private): ' + escapeHtml(response.sourceReference) : '') +
                (response.updatedAt ? ' · corrected ' + escapeHtml(new Date(response.updatedAt).toLocaleString()) : '') + '</small>' +
              (response.priceAmount == null ? '' : '<p>Price: ' + escapeHtml(String(response.priceAmount) + ' ' + response.currency + (response.priceUnit ? ' / ' + response.priceUnit : '') + (response.quantityBasis ? ' · basis: ' + response.quantityBasis : '')) + '</p>') +
              (response.minimumOrderQuantity == null ? '' : '<small>Minimum: ' + escapeHtml(String(response.minimumOrderQuantity) + ' ' + response.minimumOrderUnit) + '</small>') +
              (response.leadTimeDays == null ? '' : '<small>Lead time: ' + escapeHtml(String(response.leadTimeDays) + ' days') + '</small>') +
              (response.validUntil ? '<small>Validity date (as entered): ' + escapeHtml(response.validUntil) + '</small>' : '') +
              (response.includedCosts ? '<small>Included costs: ' + escapeHtml(response.includedCosts) + '</small>' : '') +
              (response.taxTreatment ? '<small>Tax treatment: ' + escapeHtml(response.taxTreatment) + '</small>' : '') +
              (response.conditions ? '<small>Conditions: ' + escapeHtml(response.conditions) + '</small>' : '') +
              (response.notes ? '<small>Private notes: ' + escapeHtml(response.notes) + '</small>' : '') +
              '<small>' + (comparable?.directlyComparable ? 'Price can be compared with ' + (comparable.comparisonCount - 1) + ' other buyer-entered response(s) on the same stated basis.' : 'Price is not directly comparable with another saved response on the same stated basis.') + '</small>' +
              (() => {
                const termReview = evaluateLocalSupplierResponseTerms(draft, response);
                return '<div class="market-requirement-response-term-review"><strong>Recorded terms review · ' + termReview.recordedCount + '/' + termReview.totalFields + ' fields recorded</strong>' +
                  '<small>Requested quantity check: ' + escapeHtml(termReview.minimumOrderMessage) + '</small>' +
                  (termReview.missingFields.length ? '<small>Not recorded: ' + escapeHtml(termReview.missingFields.join(' · ')) + '</small>' : '<small>All listed term fields have buyer-entered values; this is not independent verification.</small>') +
                '</div>';
              })() +
              (response.revisionHistory?.length ? '<details><summary>Correction history (' + response.revisionHistory.length + ')</summary>' +
                '<small>Earlier buyer-entered versions; timestamps show when corrections were recorded in Sellify.</small>' +
                '<ol>' + response.revisionHistory.map(revision => '<li><small>' + escapeHtml(revision.supersededAt || revision.recordedAt || 'Time not recorded') +
                  ' · ' + escapeHtml(revision.responseSummary) +
                  (revision.priceAmount == null ? '' : ' · ' + escapeHtml(String(revision.priceAmount) + ' ' + revision.currency + (revision.priceUnit ? ' / ' + revision.priceUnit : ''))) +
                  (revision.correctionNote ? ' · Correction: ' + escapeHtml(revision.correctionNote) : '') + '</small></li>').join('') + '</ol></details>' : '') +
              (() => {
                const review = normalizeSupplierResponseReview(response.verificationReview);
                const labels = {
                  NOT_REVIEWED: 'Not reviewed',
                  CONFIRMATION_REQUESTED: 'Confirmation requested (buyer-recorded)',
                  BUYER_RECORDED_CONFIRMATION: 'Buyer recorded confirmation',
                  CORRECTION_RECORDED: 'Correction recorded',
                  DISPUTED: 'Disputed',
                  OUTDATED: 'Outdated / recheck required',
                };
                return '<section class="market-requirement-response-review" aria-label="Private response evidence review">' +
                  '<strong>Private evidence follow-up · ' + escapeHtml(labels[review.status]) + '</strong>' +
                  '<label>Buyer-recorded follow-up status<select data-response-review-field="status" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-response-id="' + escapeAttr(response.id) + '">' +
                    Object.entries(labels).map(([value, label]) => '<option value="' + value + '"' + (review.status === value ? ' selected' : '') + '>' + escapeHtml(label) + '</option>').join('') +
                  '</select></label>' +
                  '<label>Private follow-up note (up to 500 characters)<textarea data-response-review-field="note" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-response-id="' + escapeAttr(response.id) + '" maxlength="500" rows="2">' + escapeHtml(review.note) + '</textarea></label>' +
                  '<button type="button" data-requirement-action="save-response-evidence-review" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-response-id="' + escapeAttr(response.id) + '">Save evidence review privately</button>' +
                  (review.history.length ? '<details><summary>Follow-up history (' + review.history.length + ')</summary><ol>' + review.history.map(item => '<li><small>' + escapeHtml(labels[item.status]) + ' · ' + escapeHtml(item.recordedAt || 'time not recorded') + (item.note ? ' · ' + escapeHtml(item.note) : '') + '</small></li>').join('') + '</ol></details>' : '') +
                  '<small>These are buyer-maintained follow-up states. “Buyer recorded confirmation” means you recorded receiving a confirmation; Sellify has not verified the sender, message, document, authenticity or terms. This status is not a supplier-authored Proposal or Commerce Quote.</small>' +
                '</section>';
              })() +
              '<button type="button" data-requirement-action="prepare-response-confirmation" data-draft-id="' + escapeAttr(supplierDiscoveryState.draftId || '') + '" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-response-id="' + escapeAttr(response.id) + '">Prepare term-confirmation inquiry</button>' +
              '<button type="button" data-requirement-action="edit-supplier-response" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" data-response-id="' + escapeAttr(response.id) + '"' +
                (response.revisionHistory?.length >= 10 ? ' disabled' : '') + '>Correct recorded response</button>' +
              '</article>';
          }).join('') || '<small>No supplier responses recorded.</small>') +
          '<div class="market-requirement-response-grid">' +
            '<label>How received (buyer-entered)<select data-supplier-response-field="receivedVia" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '"><option value="">Not recorded</option><option value="IN_PERSON">In person</option><option value="PHONE">Phone</option><option value="WRITTEN_MESSAGE">Written message</option><option value="MESSAGING">Messaging</option><option value="DOCUMENT">Document</option><option value="OTHER">Other</option></select></label>' +
            '<label>Date received (as recorded)<input data-supplier-response-field="receivedOn" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" type="date"></label>' +
            '<label>Private source reference (up to 120 characters)<input data-supplier-response-field="sourceReference" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="120" placeholder="e.g. proposal ref / document title"></label>' +
          '</div>' +
          '<small>These fields record your own account of how you received the information. They do not verify sender identity, authenticity, delivery or terms. Do not enter private contact details.</small>' +
          '<label>Response summary (required, up to 500 characters)<textarea data-supplier-response-field="responseSummary" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="500" rows="2" placeholder="Summarize what the supplier communicated"></textarea></label>' +
          '<div class="market-requirement-response-grid">' +
            '<label>Price amount<input data-supplier-response-field="priceAmount" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" inputmode="decimal" type="number" min="0.000001" step="any" placeholder="e.g. 125"></label>' +
            '<label>Currency (3 letters)<input data-supplier-response-field="currency" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="3" placeholder="ETB"></label>' +
            '<label>Price unit<input data-supplier-response-field="priceUnit" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="40" placeholder="kg, litre, item"></label>' +
            '<label>Quantity basis<input data-supplier-response-field="quantityBasis" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="80" placeholder="per 1 kg / per 100 kg"></label>' +
            '<label>Minimum order quantity<input data-supplier-response-field="minimumOrderQuantity" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" inputmode="decimal" type="number" min="0.000001" step="any"></label>' +
            '<label>Minimum order unit<input data-supplier-response-field="minimumOrderUnit" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="40" placeholder="kg"></label>' +
            '<label>Lead time (days)<input data-supplier-response-field="leadTimeDays" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" type="number" min="0" step="1"></label>' +
            '<label>Validity date<input data-supplier-response-field="validUntil" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" type="date"></label>' +
            '<label>Included costs<input data-supplier-response-field="includedCosts" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="240" placeholder="e.g. transport included to Bishoftu"></label>' +
            '<label>Tax treatment<input data-supplier-response-field="taxTreatment" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="120" placeholder="e.g. VAT excluded / not stated"></label>' +
          '</div>' +
          '<label>Conditions (up to 600 characters)<textarea data-supplier-response-field="conditions" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="600" rows="2"></textarea></label>' +
          '<label>Private notes (up to 600 characters)<textarea data-supplier-response-field="notes" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="600" rows="2"></textarea></label>' +
          '<label>Correction note (optional, up to 240 characters)<input data-supplier-response-field="correctionNote" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '" maxlength="240" placeholder="What was corrected? (private)"></label>' +
          '<button type="button" data-requirement-action="record-supplier-response" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">Save response privately</button>' +
          '<small>Up to 10 response records and 10 preserved corrections per response. Corrections remain private on this device. Sellify does not verify the source, sender, delivery, terms or validity.</small>' +
        '</section>' +
        '<small>Snapshot saved ' + escapeHtml(new Date(snapshot.savedAt).toLocaleString()) + '</small>' +
        '<button type="button" data-requirement-action="prepare-supplier-message" data-draft-id="' + escapeAttr(supplierDiscoveryState.draftId || '') + '" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">Prepare supplier-specific message</button>' +
        '<button type="button" data-requirement-action="remove-shortlist" data-supplier-key="' + escapeAttr(snapshot.fingerprint) + '">Remove from shortlist</button>' +
      '</article>';
    }).join('') +
    '</div>' +
    '<small class="market-requirement-supplier-note">Comparison uses saved public profile snapshots, not current availability, verified coverage, a quote or a commitment. To replace a saved snapshot, remove it and save the refreshed public result.</small>' +
  '</section>';
}

function supplierDiscoveryMarkup() {
  if (!supplierDiscoveryState.draftId) return '';
  const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
  if (!draft) return '';
  if (supplierDiscoveryState.status === 'loading') {
    return '<section class="market-requirement-supplier-results" aria-live="polite"><strong>Finding public suppliers…</strong><small>Searching published public profiles only.</small></section>' + supplierShortlistMarkup(draft);
  }
  if (supplierDiscoveryState.status === 'error') {
    return '<section class="market-requirement-supplier-results" role="status"><strong>Supplier discovery is temporarily unavailable.</strong><small>' + escapeHtml(supplierDiscoveryState.message || 'Try again later.') + '</small></section>' + supplierShortlistMarkup(draft);
  }
  const candidates = supplierDiscoveryState.candidates || [];
  if (!candidates.length) {
    return '<section class="market-requirement-supplier-results" aria-live="polite"><strong>No public supplier matches found.</strong><small>Try refining the requirement description. Only explicitly public supplier information is searched.</small></section>' + supplierShortlistMarkup(draft);
  }
  return '<section class="market-requirement-supplier-results" aria-label="Public suppliers matching saved requirement">' +
    '<div><strong>Public suppliers matching: ' + escapeHtml(draft.need) + '</strong><small>' + candidates.length + ' result' + (candidates.length === 1 ? '' : 's') + '</small></div>' +
    '<div class="market-requirement-supplier-list">' +
      candidates.slice(0, 8).map(candidate => {
        const profile = candidate.profile || {};
        const name = profile.displayName || candidate.organization?.name || 'Public supplier';
        const products = Array.isArray(candidate.catalog) ? candidate.catalog.map(item => item.productName).filter(Boolean).slice(0, 4) : [];
        const capabilities = Array.isArray(candidate.capabilities) ? candidate.capabilities.map(item => item.name).filter(Boolean).slice(0, 4) : [];
        const areas = Array.isArray(candidate.serviceAreas) ? candidate.serviceAreas.map(item => item.displayName || item.geoCode || item.countryCode).filter(Boolean).slice(0, 3) : [];
        const signals = [...new Set([...products, ...capabilities])];
        const fit = evaluatePublicSupplierFit(draft, candidate);
        const listingTerms = fit.quantity.listings.map(item =>
          '<li><strong>' + escapeHtml(item.productName) + '</strong><small>' +
          (item.minimumOrderQuantity == null ? 'Published minimum: not stated' : 'Published minimum: ' + escapeHtml(String(item.minimumOrderQuantity)) + ' ' + escapeHtml(item.unit || '')) +
          ' · ' + escapeHtml(item.quantityMessage) + '</small></li>'
        ).join('');
        return '<article class="market-requirement-supplier-card">' +
          '<strong>' + escapeHtml(name) + '</strong>' +
          (profile.description ? '<p>' + escapeHtml(profile.description) + '</p>' : '') +
          (signals.length ? '<small>Products / capabilities: ' + escapeHtml(signals.join(' · ')) + '</small>' : '') +
          (areas.length ? '<small>Public service areas: ' + escapeHtml(areas.join(' · ')) + '</small>' : '') +
          (listingTerms ? '<div class="market-requirement-fit"><strong>Published catalog terms</strong><ul>' + listingTerms + '</ul></div>' : '') +
          '<small class="market-requirement-fit-location">' + escapeHtml(fit.location.message) + '</small>' +
          '<small class="market-requirement-supplier-note">Public profile only. This is not a quote, availability check or supply commitment.</small>' +
          '<button type="button" data-requirement-action="save-supplier" data-supplier-index="' + candidates.indexOf(candidate) + '"' +
            (draft.shortlist?.some(item => item.fingerprint === normalizePublicSupplierSnapshot(candidate)?.fingerprint) ? ' disabled' : '') + '>' +
            (draft.shortlist?.some(item => item.fingerprint === normalizePublicSupplierSnapshot(candidate)?.fingerprint) ? 'Saved locally' : 'Save to shortlist') + '</button>' +
        '</article>';
      }).join('') +
    '</div>' +
    '<small class="market-requirement-supplier-note">Supplier terms are compared only when published values and exact units are available. No unit conversion, geographic inference, availability check or commitment is made.</small>' +
  '</section>' + supplierShortlistMarkup(draft);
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
          '<button type="button" data-requirement-action="download-private-brief" data-draft-id="' + escapeAttr(draft.id) + '">Download private review brief</button>' +
          '<button type="button" data-requirement-action="preview-supplier-brief" data-draft-id="' + escapeAttr(draft.id) + '">Preview supplier-safe brief</button>' +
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
    supplierBriefPreviewMarkup() +
    supplierMessagePreviewMarkup() +
    supplierResponseConfirmationPreviewMarkup() +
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
    if (action === 'preview-supplier-brief') {
      const draft = drafts.find(item => item.id === id);
      if (!draft) return;
      supplierBriefPreviewDraftId = draft.id;
      statusMessage = 'Supplier-safe preview opened. Review the exact content before downloading; nothing has been sent.';
      onChange();
      return;
    }
    if (action === 'close-supplier-brief-preview') {
      supplierBriefPreviewDraftId = null;
      onChange();
      return;
    }
    if (action === 'prepare-supplier-message') {
      const draft = drafts.find(item => item.id === id);
      const supplierFingerprint = String(button.dataset.supplierKey || '');
      if (!draft || !supplierFingerprint || !(draft.shortlist || []).some(item => item.fingerprint === supplierFingerprint)) return;
      supplierMessagePreview = { draftId: draft.id, supplierFingerprint };
      statusMessage = 'Supplier-specific message draft prepared locally. Verify the recipient independently; nothing has been sent.';
      onChange();
      return;
    }
    if (action === 'close-supplier-message-preview') {
      supplierMessagePreview = { draftId: null, supplierFingerprint: null };
      onChange();
      return;
    }
    if (action === 'prepare-response-confirmation') {
      const draft = drafts.find(item => item.id === id);
      const supplierFingerprint = String(button.dataset.supplierKey || '');
      const responseId = String(button.dataset.responseId || '');
      if (!draft || !buildSupplierResponseConfirmationMessageDraft(draft, supplierFingerprint, responseId)) return;
      supplierResponseConfirmationPreview = { draftId: draft.id, supplierFingerprint, responseId };
      statusMessage = 'Term-confirmation inquiry prepared locally for one supplier. Review the exact text and independently verify any recipient; nothing has been sent.';
      onChange();
      return;
    }
    if (action === 'close-response-confirmation-preview') {
      supplierResponseConfirmationPreview = { draftId: null, supplierFingerprint: null, responseId: null };
      onChange();
      return;
    }
    if (action === 'download-response-confirmation') {
      const supplierFingerprint = String(button.dataset.supplierKey || '');
      const responseId = String(button.dataset.responseId || '');
      const draft = drafts.find(item => item.id === id);
      if (!draft || supplierResponseConfirmationPreview.draftId !== id ||
          supplierResponseConfirmationPreview.supplierFingerprint !== supplierFingerprint ||
          supplierResponseConfirmationPreview.responseId !== responseId) {
        statusMessage = 'Open the selected supplier response confirmation preview before downloading.';
        onChange();
        return;
      }
      const downloaded = downloadSupplierResponseConfirmationDraft(draft, supplierFingerprint, responseId);
      statusMessage = downloaded
        ? 'Supplier term-confirmation inquiry downloaded locally. It has not been sent and is not a Quote.'
        : 'The term-confirmation inquiry could not be downloaded in this browser.';
      onChange();
      return;
    }
    if (action === 'download-supplier-message') {
      const supplierFingerprint = String(button.dataset.supplierKey || '');
      const draft = drafts.find(item => item.id === id);
      if (!draft || supplierMessagePreview.draftId !== id || supplierMessagePreview.supplierFingerprint !== supplierFingerprint) {
        statusMessage = 'Open the supplier-specific message preview before downloading.';
        onChange();
        return;
      }
      const downloaded = downloadSupplierMessageDraft(draft, supplierFingerprint);
      statusMessage = downloaded
        ? 'Supplier-specific message draft downloaded locally. It has not been sent.'
        : 'The message draft could not be downloaded in this browser.';
      onChange();
      return;
    }
    if (action === 'download-private-sourcing-dossier') {
      const draft = drafts.find(item => item.id === id);
      if (!draft) return;
      const downloaded = downloadPrivateSourcingDecisionDossier(draft);
      statusMessage = downloaded
        ? 'Private sourcing decision dossier downloaded locally. It contains buyer-private assessments and unverified records.'
        : 'The private sourcing decision dossier could not be downloaded in this browser.';
      onChange();
      return;
    }
    if (action === 'download-commercial-comparison') {
      const draft = drafts.find(item => item.id === id);
      if (!draft) return;
      const downloaded = downloadLocalSupplierCommercialComparisonReport(draft);
      statusMessage = downloaded
        ? 'Private commercial comparison downloaded locally. It contains buyer-entered, unverified response notes.'
        : 'The commercial comparison report could not be downloaded in this browser.';
      onChange();
      return;
    }
    if (action === 'download-private-brief' || action === 'download-supplier-brief') {
      const draft = drafts.find(item => item.id === id);
      if (!draft) return;
      if (action === 'download-supplier-brief' && supplierBriefPreviewDraftId !== id) {
        statusMessage = 'Open and review the supplier-safe preview before downloading.';
        onChange();
        return;
      }
      const includePrivateReview = action === 'download-private-brief';
      const downloaded = downloadLocalSourcingBrief(draft, includePrivateReview);
      statusMessage = downloaded
        ? (includePrivateReview
          ? 'Private working brief downloaded. Keep this file private; it contains your assessments and notes.'
          : 'Supplier-safe brief downloaded. It excludes private assessments and notes; review buyer-entered details before sharing.')
        : 'The brief could not be downloaded in this browser.';
      onChange();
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
    if (action === 'save-supplier') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const candidateIndex = Number(button.dataset.supplierIndex);
      const candidate = Number.isInteger(candidateIndex) ? supplierDiscoveryState.candidates?.[candidateIndex] : null;
      if (!draft || !candidate) return;
      const result = addPublicSupplierToShortlist(draft, candidate);
      if (result.status === 'duplicate') {
        statusMessage = 'This public supplier is already saved for this requirement.';
        onChange();
        return;
      }
      if (result.status === 'full') {
        statusMessage = 'This requirement shortlist is full. Remove a saved supplier before adding another.';
        onChange();
        return;
      }
      if (result.status !== 'added') {
        statusMessage = 'This supplier result cannot be saved as a public profile snapshot.';
        onChange();
        return;
      }
      const next = drafts.map(item => item.id === draft.id ? normalizeRequirementDraft({ ...item, shortlist: result.shortlist, updatedAt: new Date().toISOString() }) : item);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not save the shortlist on this device. Check available storage and try again.';
        onChange();
        return;
      }
      drafts = next;
      statusMessage = 'Public supplier snapshot saved privately on this device.';
      onChange();
      return;
    }
    if (action === 'add-clarification-question' || action === 'add-suggested-clarification-question' || action === 'remove-clarification-question' || action === 'toggle-share-clarification-question') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const supplierKey = String(button.dataset.supplierKey || '');
      if (!draft || !supplierKey) return;
      const shortlist = (draft.shortlist || []).map(entry => {
        if (entry.fingerprint !== supplierKey) return entry;
        const review = normalizePrivateSupplierReview(entry.privateReview);
        if (action === 'add-clarification-question' || action === 'add-suggested-clarification-question') {
          let question = '';
          if (action === 'add-suggested-clarification-question') {
            const suggestions = deriveClarificationQuestionSuggestions(draft, entry);
            const suggestionIndex = Number(button.dataset.suggestionIndex);
            question = Number.isInteger(suggestionIndex) ? String(suggestions[suggestionIndex] || '') : '';
          } else {
            const input = [...container.querySelectorAll('[data-supplier-question-input]')]
              .find(control => control.dataset.supplierKey === supplierKey);
            question = String(input?.value || '').trim().slice(0, 240);
          }
          if (!question) return entry;
          if (review.clarificationQuestions.length >= 8) {
            statusMessage = 'You can save up to eight private clarification questions per supplier.';
            return entry;
          }
          if (!review.clarificationQuestions.includes(question)) review.clarificationQuestions.push(question);
        } else {
          const index = Number(button.dataset.questionIndex);
          if (Number.isInteger(index) && index >= 0 && index < review.clarificationQuestions.length) {
            const question = review.clarificationQuestions[index];
            if (action === 'toggle-share-clarification-question') {
              if (review.shareApprovedQuestions.includes(question)) {
                review.shareApprovedQuestions = review.shareApprovedQuestions.filter(value => value !== question);
              } else if (review.shareApprovedQuestions.length < 8) {
                review.shareApprovedQuestions.push(question);
              }
            } else {
              review.clarificationQuestions.splice(index, 1);
              review.shareApprovedQuestions = review.shareApprovedQuestions.filter(value => value !== question);
            }
          }
        }
        review.updatedAt = new Date().toISOString();
        return { ...entry, privateReview: review };
      });
      const next = drafts.map(item => item.id === draft.id
        ? normalizeRequirementDraft({ ...item, shortlist, updatedAt: new Date().toISOString() })
        : item);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not save your private clarification question on this device.';
        onChange();
        return;
      }
      drafts = next;
      statusMessage = action === 'remove-clarification-question'
        ? 'Private clarification question removed.'
        : action === 'toggle-share-clarification-question'
          ? 'Shareable brief selection updated. Nothing has been sent.'
          : 'Clarification question saved privately. It has not been sent to the supplier.';
      onChange();
      return;
    }
    if (action === 'record-supplier-interaction') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const supplierKey = String(button.dataset.supplierKey || '');
      const kindControl = [...container.querySelectorAll('[data-supplier-log-kind]')].find(control => control.dataset.supplierKey === supplierKey);
      const noteControl = [...container.querySelectorAll('[data-supplier-log-note]')].find(control => control.dataset.supplierKey === supplierKey);
      const note = String(noteControl?.value || '').trim().slice(0, 1000);
      if (!draft || !supplierKey || !note) {
        statusMessage = 'Enter interaction details before saving.';
        onChange();
        return;
      }
      const recordedAt = new Date().toISOString();
      const kind = ['SENT_EXTERNALLY', 'REPLY_RECEIVED', 'FOLLOW_UP_NOTE'].includes(String(kindControl?.value || ''))
        ? String(kindControl.value) : 'FOLLOW_UP_NOTE';
      const shortlist = (draft.shortlist || []).map(entry => {
        if (entry.fingerprint !== supplierKey) return entry;
        const review = normalizePrivateSupplierReview(entry.privateReview);
        if (review.communicationLog.length >= 20) {
          statusMessage = 'This supplier log has reached its 20-record limit. Existing entries are preserved; this version does not automatically discard history.';
          onChange();
          return;
        }
        review.communicationLog = [...review.communicationLog, { kind, note, recordedAt }];
        review.updatedAt = recordedAt;
        return { ...entry, privateReview: review };
      });
      const next = drafts.map(item => item.id === draft.id
        ? normalizeRequirementDraft({ ...item, shortlist, updatedAt: recordedAt }) : item);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not save this interaction on the device.';
        onChange();
        return;
      }
      drafts = next;
      statusMessage = kind === 'SENT_EXTERNALLY'
        ? 'Buyer-recorded external send saved locally. Sellify has not verified delivery.'
        : kind === 'REPLY_RECEIVED'
          ? 'Buyer-recorded supplier reply saved locally. It is not a verified supplier message.'
          : 'Private follow-up note saved locally.';
      onChange();
      return;
    }

    if (action === 'edit-supplier-response') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const supplierKey = String(button.dataset.supplierKey || '');
      const responseId = String(button.dataset.responseId || '');
      const supplier = draft?.shortlist?.find(item => item.fingerprint === supplierKey);
      const response = normalizePrivateSupplierReview(supplier?.privateReview).supplierResponses.find(item => item.id === responseId);
      const section = [...container.querySelectorAll('[data-supplier-response-form]')]
        .find(item => [...item.querySelectorAll('[data-supplier-response-field]')].some(control => control.dataset.supplierKey === supplierKey));
      if (!draft || !response || !section) return;
      for (const control of section.querySelectorAll('[data-supplier-response-field]')) {
        if (control.dataset.supplierKey !== supplierKey) continue;
        control.value = response[control.dataset.supplierResponseField] ?? '';
      }
      section.dataset.editingResponseId = response.id;
      const saveButton = section.querySelector('[data-requirement-action="record-supplier-response"]');
      if (saveButton) saveButton.textContent = 'Save correction';
      statusMessage = 'Correct the buyer-entered details. The previous version will be preserved locally; nothing is sent.';
      const status = container.querySelector('.market-requirement-status');
      if (status) status.textContent = statusMessage;
      return;
    }

    if (action === 'save-response-evidence-review') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const supplierKey = String(button.dataset.supplierKey || '');
      const responseId = String(button.dataset.responseId || '');
      const fields = [...container.querySelectorAll('[data-response-review-field]')]
        .filter(control => control.dataset.supplierKey === supplierKey && control.dataset.responseId === responseId);
      const values = Object.fromEntries(fields.map(control => [control.dataset.responseReviewField, control.value]));
      const reviewStatus = normalizeSupplierResponseReview({ status: values.status, note: values.note });
      if (!draft || !supplierKey || !responseId) return;
      const recordedAt = new Date().toISOString();
      let mutationError = '';
      const shortlist = (draft.shortlist || []).map(entry => {
        if (entry.fingerprint !== supplierKey) return entry;
        const privateReview = normalizePrivateSupplierReview(entry.privateReview);
        const index = privateReview.supplierResponses.findIndex(item => item.id === responseId);
        if (index < 0) {
          mutationError = 'The response is no longer available. Reload the requirement and try again.';
          return entry;
        }
        const response = privateReview.supplierResponses[index];
        const previous = normalizeSupplierResponseReview(response.verificationReview);
        if (previous.history.length >= 10) {
          mutationError = 'This response has reached its 10-entry evidence-review history limit. Existing history is preserved.';
          return entry;
        }
        privateReview.supplierResponses[index] = normalizeSupplierResponse({
          ...response,
          verificationReview: {
            status: reviewStatus.status,
            note: reviewStatus.note,
            recordedAt,
            history: [...previous.history, {
              status: previous.status,
              note: previous.note,
              recordedAt: previous.recordedAt,
            }],
          },
        });
        privateReview.updatedAt = recordedAt;
        return { ...entry, privateReview };
      });
      if (mutationError) {
        statusMessage = mutationError;
        onChange();
        return;
      }
      const next = drafts.map(item => item.id === draft.id
        ? normalizeRequirementDraft({ ...item, shortlist, updatedAt: recordedAt }) : item);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not save the private evidence review on this device.';
        onChange();
        return;
      }
      drafts = next;
      statusMessage = 'Buyer-maintained response follow-up saved locally. This does not independently verify supplier identity, message authenticity or commercial terms.';
      onChange();
      return;
    }

    if (action === 'record-supplier-response') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const supplierKey = String(button.dataset.supplierKey || '');
      const controls = [...container.querySelectorAll('[data-supplier-response-field]')].filter(control => control.dataset.supplierKey === supplierKey);
      const values = Object.fromEntries(controls.map(control => [control.dataset.supplierResponseField, control.value]));
      const price = parseOptionalDecimal(values.priceAmount);
      const minimum = parseOptionalDecimal(values.minimumOrderQuantity);
      const lead = parseOptionalDecimal(values.leadTimeDays, { allowZero: true });
      if (!draft || !supplierKey || !String(values.responseSummary || '').trim()) {
        statusMessage = 'Enter a response summary before saving.';
        onChange();
        return;
      }
      if (!price.valid || !minimum.valid || !lead.valid) {
        statusMessage = 'Enter a valid positive price and minimum quantity, and a non-negative lead time, or leave those fields blank.';
        onChange();
        return;
      }
      if (String(values.currency || '').trim() && !/^[A-Za-z]{3}$/.test(String(values.currency).trim())) {
        statusMessage = 'Currency must be a three-letter code such as ETB or USD.';
        onChange();
        return;
      }
      if (String(values.validUntil || '').trim() && !/^\d{4}-\d{2}-\d{2}$/.test(String(values.validUntil).trim())) {
        statusMessage = 'Enter a valid response validity date or leave it blank.';
        onChange();
        return;
      }
      const recordedAt = new Date().toISOString();
      const responseForm = [...container.querySelectorAll('[data-supplier-response-form]')]
        .find(section => [...section.querySelectorAll('[data-supplier-response-field]')].some(control => control.dataset.supplierKey === supplierKey));
      const editingResponseId = String(responseForm?.dataset.editingResponseId || '');
      let mutationError = '';
      const shortlist = (draft.shortlist || []).map(entry => {
        if (entry.fingerprint !== supplierKey) return entry;
        const review = normalizePrivateSupplierReview(entry.privateReview);
        if (editingResponseId) {
          const index = review.supplierResponses.findIndex(item => item.id === editingResponseId);
          if (index < 0) {
            mutationError = 'The response being corrected is no longer available. Reload the draft and try again.';
            return entry;
          }
          const existing = review.supplierResponses[index];
          if (existing.revisionHistory.length >= 10) {
            mutationError = 'This response has reached its 10-correction limit. Its existing history is preserved; create a separate response record for further information.';
            return entry;
          }
          const previousVersion = {
            ...normalizeSupplierResponseFields(existing),
            supersededAt: recordedAt,
            correctionNote: String(values.correctionNote || '').trim().slice(0, 240),
          };
          review.supplierResponses[index] = normalizeSupplierResponse({
            ...values,
            id: existing.id,
            recordedAt: existing.recordedAt,
            updatedAt: recordedAt,
            lastCorrectionNote: String(values.correctionNote || '').trim().slice(0, 240),
            verificationReview: existing.verificationReview,
            revisionHistory: [...existing.revisionHistory, previousVersion],
          });
        } else {
          if (review.supplierResponses.length >= 10) {
            mutationError = 'This supplier has reached the 10-response limit. Existing records are preserved.';
            return entry;
          }
          review.supplierResponses.push(normalizeSupplierResponse({ ...values, recordedAt }));
        }
        review.updatedAt = recordedAt;
        return { ...entry, privateReview: review };
      });
      if (mutationError) {
        statusMessage = mutationError;
        onChange();
        return;
      }
      const next = drafts.map(item => item.id === draft.id ? normalizeRequirementDraft({ ...item, shortlist, updatedAt: recordedAt }) : item);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not save this supplier response on the device.';
        onChange();
        return;
      }
      drafts = next;
      if (responseForm) {
        responseForm.dataset.editingResponseId = '';
        const saveButton = responseForm.querySelector('[data-requirement-action="record-supplier-response"]');
        if (saveButton) saveButton.textContent = 'Save response privately';
      }
      statusMessage = editingResponseId
        ? 'Correction saved privately. The previous buyer-entered version remains in local correction history; no Quote or Order was created.'
        : 'Buyer-entered supplier response saved privately. Sellify has not verified it and no Quote or Order was created.';
      onChange();
      return;
    }
    if (action === 'remove-shortlist') {
      const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
      const supplierKey = String(button.dataset.supplierKey || '');
      if (!draft || !supplierKey) return;
      const shortlist = (draft.shortlist || []).filter(item => item.fingerprint !== supplierKey);
      const next = drafts.map(item => item.id === draft.id ? normalizeRequirementDraft({ ...item, shortlist, updatedAt: new Date().toISOString() }) : item);
      const saved = await saveJSONAsync(STORAGE_KEY, next);
      if (!saved) {
        statusMessage = 'Could not update the shortlist. Check available device storage and try again.';
        onChange();
        return;
      }
      drafts = next;
      if (supplierMessagePreview.draftId === draft.id && supplierMessagePreview.supplierFingerprint === supplierKey) supplierMessagePreview = { draftId: null, supplierFingerprint: null };
      statusMessage = 'Supplier removed from this device’s shortlist.';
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
      if (supplierMessagePreview.draftId === id) supplierMessagePreview = { draftId: null, supplierFingerprint: null };
      if (supplierDiscoveryState.draftId === id) {
        supplierDiscoveryRequest += 1;
        supplierDiscoveryState = { draftId: null, status: '', candidates: [] };
      }
      statusMessage = 'Draft deleted from this device.';
      onChange();
    }
  });

  container.addEventListener('change', async event => {
    const control = event.target.closest('[data-supplier-review], [data-supplier-note]');
    if (!control || !container.contains(control)) return;
    const supplierKey = String(control.dataset.supplierKey || '');
    const draft = drafts.find(item => item.id === supplierDiscoveryState.draftId);
    if (!draft || !supplierKey) return;
    const shortlist = (draft.shortlist || []).map(entry => {
      if (entry.fingerprint !== supplierKey) return entry;
      const current = normalizePrivateSupplierReview(entry.privateReview);
      if (control.hasAttribute('data-supplier-review')) current.status = control.value;
      else current.note = String(control.value || '').trim().slice(0, 500);
      current.updatedAt = new Date().toISOString();
      return { ...entry, privateReview: current };
    });
    const next = drafts.map(item => item.id === draft.id
      ? normalizeRequirementDraft({ ...item, shortlist, updatedAt: new Date().toISOString() })
      : item);
    const saved = await saveJSONAsync(STORAGE_KEY, next);
    if (!saved) {
      statusMessage = 'Could not save your private supplier assessment on this device.';
      const status = container.querySelector('.market-requirement-status');
      if (status) status.textContent = statusMessage;
      return;
    }
    drafts = next;
    statusMessage = 'Your private supplier assessment was saved on this device only.';
    const status = container.querySelector('.market-requirement-status');
    if (status) status.textContent = statusMessage;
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
      ...(existing || {}),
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
