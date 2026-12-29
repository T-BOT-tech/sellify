// Public Supplier Network discovery projection.
// This provider is deliberately separate from tenant-scoped supplier-network.
// It reads only supplier records whose own visibility is exactly PUBLIC and
// exposes a narrow buyer-safe field allowlist. It does not expose relationships,
// private evidence, contact references, internal IDs for evidence, or actions.
import { discoverPublicSupplierNetwork } from '../store-sqlite.js';
import { normalizeDiscoveryMarketContext } from './market-context.js';

const PUBLIC_COMMERCIAL_SUBJECT_TYPES = new Set(['NETWORK', 'PRODUCT', 'CAPABILITY']);

function publicCapacitySignal(signal) {
  return {
    subjectType: signal.subjectType,
    subjectName: signal.subjectName || null,
    subjectCode: signal.subjectCode || null,
    quantity: signal.quantity,
    unit: signal.unit,
    periodType: signal.periodType,
    periodStart: signal.periodStart,
    periodEnd: signal.periodEnd,
    availability: signal.availability,
    status: signal.status,
    source: 'DECLARED',
    observedAt: signal.observedAt || null,
    validUntil: signal.validUntil || null,
    quality: signal.observedAt ? 'SELF_REPORTED' : 'UNKNOWN',
    commitment: false,
  };
}

export const publicSupplierNetworkDiscoveryProvider = Object.freeze({
  providerId: 'supplier-network.public',
  version: '1.0',
  entityTypes: ['supplier'],
  capabilities: ['public-supplier-discovery'],
  filters: ['search', 'productId', 'capabilityCode', 'countryCode', 'geoCode', 'currency', 'minimumQuantity', 'unit', 'availabilityFrom', 'availabilityTo', 'wholesale', 'bulkOrder', 'qualificationType', 'limit'],
  async search(intent = {}) {
    const context = normalizeDiscoveryMarketContext(intent);
    return discoverPublicSupplierNetwork(context);
  },
  normalize(row) {
    const profile = row.profile || {};
    const catalog = (Array.isArray(row.catalog) ? row.catalog : []).map(item => ({
      productName: item.productName || null,
      unit: item.unit || null,
      minimumOrderQuantity: item.minimumOrderQuantity ?? null,
      indicativePriceMinor: item.indicativePriceMinor ?? null,
      currency: item.currency || null,
      leadTimeDays: item.leadTimeDays ?? null,
    }));
    const capabilities = (Array.isArray(row.capabilities) ? row.capabilities : []).map(item => ({
      code: item.code,
      name: item.name,
      category: item.category,
    }));
    const serviceAreas = (Array.isArray(row.serviceAreas) ? row.serviceAreas : []).map(item => ({
      scopeType: item.scopeType,
      countryCode: item.countryCode,
      geoCode: item.geoCode,
      displayName: item.displayName,
      radiusKm: item.radiusKm ?? null,
    }));
    const capacitySignals = (Array.isArray(row.capacitySignals) ? row.capacitySignals : []).map(publicCapacitySignal);
    const sourceCatalog = Array.isArray(row.catalog) ? row.catalog : [];
    const sourceCapabilities = Array.isArray(row.capabilities) ? row.capabilities : [];
    const commercialTerms = (Array.isArray(row.commercialTerms) ? row.commercialTerms : []).map(item => {
      const subjectType = PUBLIC_COMMERCIAL_SUBJECT_TYPES.has(String(item.subjectType || '').toUpperCase())
        ? String(item.subjectType).toUpperCase() : null;
      const product = subjectType === 'PRODUCT'
        ? sourceCatalog.find(entry => String(entry.productId || '') === String(item.subjectId || ''))
        : null;
      const capability = subjectType === 'CAPABILITY'
        ? sourceCapabilities.find(entry => String(entry.id || '') === String(item.subjectId || ''))
        : null;
      return {
        // Public names identify scope; internal subject and commercial-record IDs stay private.
        subjectType,
        subjectName: subjectType === 'NETWORK' ? 'Supplier-wide'
          : subjectType === 'PRODUCT' ? (product?.productName || null)
            : subjectType === 'CAPABILITY' ? (capability?.name || null) : null,
        subjectCode: subjectType === 'CAPABILITY' ? (capability?.code || null) : null,
        minimumOrderQuantity: item.minimumOrderQuantity ?? null,
        unit: item.unit || '',
        supportedCurrencies: Array.isArray(item.supportedCurrencies) ? item.supportedCurrencies : [],
        leadTimeMinDays: item.leadTimeMinDays ?? null,
        leadTimeMaxDays: item.leadTimeMaxDays ?? null,
        wholesaleCapable: Boolean(item.wholesaleCapable),
        bulkOrderCapable: Boolean(item.bulkOrderCapable),
      };
    });
    const qualifications = (Array.isArray(row.qualifications) ? row.qualifications : []).map(item => ({
      qualificationType: item.qualificationType,
      title: item.title,
      issuer: item.issuer,
      status: item.status,
      validFrom: item.validFrom || null,
      validUntil: item.validUntil || null,
      verifiedAt: item.verifiedAt || null,
    }));
    const currencies = [...new Set(commercialTerms.flatMap(item => item.supportedCurrencies).map(value => String(value).toUpperCase()))];
    return {
      source: 'supplier-network.public',
      sourceAuthority: 'supplier_network',
      discoveryIdentity: row.organizationId,
      entityType: 'supplier',
      organization: { name: profile.displayName || 'Public supplier' },
      profile: {
        displayName: profile.displayName || 'Public supplier',
        description: profile.description || '',
        businessCategories: Array.isArray(profile.businessCategories) ? profile.businessCategories : [],
        serviceSummary: profile.serviceSummary || '',
        visibility: 'PUBLIC',
      },
      catalog,
      capabilities,
      serviceAreas,
      capacitySignals,
      availability: {
        state: capacitySignals.length ? 'DECLARED' : 'UNKNOWN',
        capacitySignals,
        operationalAvailability: 'UNASSESSED',
        commitment: false,
      },
      commercialTerms,
      commercialSignals: {
        supportedCurrencies: currencies,
        wholesaleCapable: commercialTerms.some(item => item.wholesaleCapable),
        bulkOrderCapable: commercialTerms.some(item => item.bulkOrderCapable),
      },
      qualifications,
      qualificationEvidence: qualifications,
      relationshipActive: false,
      trustScore: null,
      matchFactors: {},
      evidence: [],
      actions: [],
    };
  },
  evidence(row) {
    return [{
      type: 'PUBLIC_SUPPLIER_PROFILE',
      sourceAuthority: 'supplier_network',
      visibility: 'PUBLIC',
      publishedAt: row.profile?.publishedAt || null,
    }];
  },
  actions() {
    return [];
  },
});
