import crypto from 'node:crypto';
import { parseQuantityUnits as parseScaledQuantityUnits, formatQuantityUnits } from './quantity.js';
import { currencyMinorDigits as sharedCurrencyMinorDigits } from '../../shared/money.js';

export function createOfferingStore(dependencies) {
  const {
    getDb,
    ensureDatabase,
    tenantOrganizationId,
    tenantCurrency,
    assertProcurementActor,
    normaliseProduct,
    parseJSON,
    json,
    nowIso,
    audit,
  } = dependencies;

  function offeringError(message, statusCode, code, details = undefined) {
    return Object.assign(new Error(message), {
      statusCode,
      code,
      ...(details === undefined ? {} : { details }),
    });
  }

  function requiredText(value, label, maxLength = 200) {
    const result = String(value ?? '').trim();
    if (!result || result.length > maxLength) {
      throw offeringError(label + ' is required and must be at most ' + maxLength + ' characters', 400, 'OFFERING_INVALID_INPUT');
    }
    return result;
  }

  function optionalText(value, maxLength = 4000) {
    const result = String(value ?? '').trim();
    if (result.length > maxLength) {
      throw offeringError('Text field exceeds ' + maxLength + ' characters', 400, 'OFFERING_INVALID_INPUT');
    }
    return result;
  }

  function currencyMinorDigits(currency) {
    const code = String(currency || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      throw offeringError('Offering bundle currency is invalid', 400, 'OFFERING_BUNDLE_CURRENCY_INVALID');
    }
    return sharedCurrencyMinorDigits(code);
  }

  function parseCurrencyAmountMinor(value, currency) {
    const raw = String(value ?? '').trim();
    if (raw.length > 24) {
      throw offeringError('Fixed bundle price exceeds the supported input length', 400, 'OFFERING_FIXED_BUNDLE_PRICE_OUT_OF_RANGE');
    }
    const match = raw.match(/^([0-9]+)(?:\.([0-9]+))?$/);
    if (!match) throw offeringError('Fixed bundle price must be a non-negative decimal amount', 400, 'OFFERING_FIXED_BUNDLE_PRICE_INVALID');
    const digits = currencyMinorDigits(currency);
    const fraction = match[2] || '';
    if (fraction.length > digits) {
      throw offeringError('Fixed bundle price exceeds the currency precision', 400, 'OFFERING_FIXED_BUNDLE_PRICE_PRECISION');
    }
    const scale = 10n ** BigInt(digits);
    const minor = BigInt(match[1]) * scale + BigInt(fraction.padEnd(digits, '0') || '0');
    if (minor > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw offeringError('Fixed bundle price exceeds the supported money range', 400, 'OFFERING_FIXED_BUNDLE_PRICE_OUT_OF_RANGE');
    }
    return Number(minor);
  }

  function formatCurrencyAmountMinor(value, currency) {
    if (value == null) return '';
    const digits = currencyMinorDigits(currency);
    const amount = BigInt(value);
    const scale = 10n ** BigInt(digits);
    const whole = String(amount / scale);
    if (digits === 0) return whole;
    return whole + '.' + String(amount % scale).padStart(digits, '0');
  }

  function commandKey(value) {
    const result = String(value ?? '').trim();
    if (!result || result.length > 128) {
      throw offeringError('idempotencyKey is required and must be at most 128 characters', 400, 'OFFERING_IDEMPOTENCY_KEY_REQUIRED');
    }
    return result;
  }

  function parseQuantityUnits(value, precision, label) {
    try {
      return parseScaledQuantityUnits(value, precision, { label });
    } catch (error) {
      throw offeringError(error.message || (label + ' is invalid'), 400, 'OFFERING_COMPONENT_QUANTITY_INVALID');
    }
  }

  function normalizeOfferingDefinition(chatId, input) {
    const name = requiredText(input.name, 'Offering name', 200);
    const description = optionalText(input.description, 4000);
    const pricingMode = String(input.pricingMode ?? 'COMPONENT_SUM').trim().toUpperCase();
    if (!['COMPONENT_SUM', 'FIXED_BUNDLE'].includes(pricingMode)) {
      throw offeringError('Unsupported Offering pricing mode', 400, 'OFFERING_PRICING_MODE_INVALID');
    }
    const includedComponentPolicy = input.includedComponentPolicy == null || input.includedComponentPolicy === ''
      ? null : String(input.includedComponentPolicy).trim().toUpperCase();
    if (includedComponentPolicy != null && includedComponentPolicy !== 'ZERO_INCREMENTAL') {
      throw offeringError('Unsupported included-component pricing policy', 400, 'OFFERING_INCLUDED_POLICY_INVALID');
    }
    const fixedBundleCurrency = String(tenantCurrency(chatId) || 'ETB').trim().toUpperCase();
    const fixedBundlePriceMinor = pricingMode === 'FIXED_BUNDLE'
      ? parseCurrencyAmountMinor(input.fixedBundlePrice, fixedBundleCurrency)
      : null;
    if (pricingMode === 'COMPONENT_SUM' && input.fixedBundlePrice != null && String(input.fixedBundlePrice).trim() !== '') {
      throw offeringError('A fixed bundle price is only valid in FIXED_BUNDLE mode', 400, 'OFFERING_FIXED_BUNDLE_MODE_REQUIRED');
    }
    if (pricingMode === 'FIXED_BUNDLE' && includedComponentPolicy != null) {
      throw offeringError('ZERO_INCREMENTAL is a component-sum policy; fixed bundles use their versioned base price', 400, 'OFFERING_INCLUDED_POLICY_MODE_CONFLICT');
    }
    const componentInputs = Array.isArray(input.components) ? input.components : null;
    if (!componentInputs || componentInputs.length < 1 || componentInputs.length > 100) {
      throw offeringError('Offering must contain between 1 and 100 components', 400, 'OFFERING_COMPONENTS_REQUIRED');
    }
    const groupInputs = Array.isArray(input.groups) ? input.groups : [];
    if (groupInputs.length > 50) {
      throw offeringError('Offering may contain at most 50 alternative groups', 400, 'OFFERING_GROUP_LIMIT_EXCEEDED');
    }

    const groups = [];
    const groupMap = new Map();
    for (let index = 0; index < groupInputs.length; index += 1) {
      const item = groupInputs[index] || {};
      const groupKey = requiredText(item.groupKey ?? item.key, 'Alternative group key', 80);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(groupKey) || groupMap.has(groupKey)) {
        throw offeringError('Alternative group keys must be unique and use letters, numbers, dot, underscore or hyphen', 400, 'OFFERING_GROUP_KEY_INVALID');
      }
      const minSelect = Number(item.minSelect ?? 1);
      const maxSelect = Number(item.maxSelect ?? 1);
      const displayOrder = Number(item.displayOrder ?? index);
      if (!Number.isInteger(minSelect) || minSelect < 1
        || !Number.isInteger(maxSelect) || maxSelect < minSelect
        || !Number.isInteger(displayOrder) || displayOrder < 0) {
        throw offeringError('Alternative group selection limits are invalid', 400, 'OFFERING_GROUP_CARDINALITY_INVALID');
      }
      const group = {
        groupKey,
        label: optionalText(item.label, 200),
        minSelect,
        maxSelect,
        displayOrder,
      };
      groups.push(group);
      groupMap.set(groupKey, group);
    }

    const componentKeys = new Set();
    const components = [];
    for (let index = 0; index < componentInputs.length; index += 1) {
      const item = componentInputs[index] || {};
      const componentKey = requiredText(item.componentKey ?? item.key, 'Component key', 80);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(componentKey) || componentKeys.has(componentKey)) {
        throw offeringError('Component keys must be unique and use letters, numbers, dot, underscore or hyphen', 400, 'OFFERING_COMPONENT_KEY_INVALID');
      }
      componentKeys.add(componentKey);

      const catalogItemId = requiredText(item.catalogItemId ?? item.catalog_item_id, 'Catalog item id', 128);
      const catalogRow = getDb().prepare(
        `SELECT cp.product_json FROM catalog_products cp
         LEFT JOIN catalog_product_identities cpi
           ON cpi.chat_id = cp.chat_id AND cpi.legacy_product_id = cp.product_id
         WHERE cp.chat_id = ? AND cp.product_id = ? AND (cpi.id IS NULL OR cpi.status = 'ACTIVE')`
      ).get(String(chatId), catalogItemId);
      if (!catalogRow) {
        throw offeringError('Offering component Catalog item was not found in this tenant', 404, 'CATALOG_COMPONENT_NOT_FOUND', { componentKey, catalogItemId });
      }
      const catalogItem = normaliseProduct(parseJSON(catalogRow.product_json, {}));
      const catalogItemType = String(catalogItem.item_type || 'product').toLowerCase();
      if (!['product', 'service'].includes(catalogItemType)) {
        throw offeringError('Catalog component has an unsupported item type', 409, 'CATALOG_COMPONENT_TYPE_INVALID', { componentKey, catalogItemId });
      }
      const catalogUnit = String(catalogItem.unit || '').trim();
      const catalogQuantityPrecision = Number(catalogItem.quantity_precision || 0);
      if (!Number.isInteger(catalogQuantityPrecision) || catalogQuantityPrecision < 0 || catalogQuantityPrecision > 6) {
        throw offeringError('Catalog component quantity precision is invalid', 409, 'CATALOG_COMPONENT_PRECISION_INVALID', { componentKey, catalogItemId });
      }
      if (catalogQuantityPrecision > 0 && !catalogUnit) {
        throw offeringError('Fractional Catalog components require a canonical unit', 409, 'CATALOG_COMPONENT_UNIT_REQUIRED', { componentKey, catalogItemId });
      }
      if (item.unit != null && String(item.unit).trim() !== catalogUnit) {
        throw offeringError('Component unit must match the canonical Catalog unit', 409, 'CATALOG_COMPONENT_UNIT_MISMATCH', { componentKey, catalogItemId });
      }
      if (item.quantityPrecision != null && Number(item.quantityPrecision) !== catalogQuantityPrecision) {
        throw offeringError('Component quantity precision must match the canonical Catalog precision', 409, 'CATALOG_COMPONENT_PRECISION_MISMATCH', { componentKey, catalogItemId });
      }

      const selectionMode = String(item.selectionMode ?? 'REQUIRED').trim().toUpperCase();
      if (!['REQUIRED', 'OPTIONAL', 'ALTERNATIVE'].includes(selectionMode)) {
        throw offeringError('Unsupported component selection mode', 400, 'OFFERING_COMPONENT_SELECTION_MODE_INVALID');
      }
      const quantityMode = String(item.quantityMode ?? 'FIXED').trim().toUpperCase();
      if (!['FIXED', 'SELECTABLE'].includes(quantityMode)) {
        throw offeringError('Unsupported component quantity mode', 400, 'OFFERING_COMPONENT_QUANTITY_MODE_INVALID');
      }
      const priceTreatment = String(item.priceTreatment ?? 'CHARGEABLE').trim().toUpperCase();
      if (!['CHARGEABLE', 'INCLUDED', 'DISPLAY_ONLY'].includes(priceTreatment)) {
        throw offeringError('Unsupported component price treatment', 400, 'OFFERING_COMPONENT_PRICE_TREATMENT_INVALID');
      }
      const selectionGroupKey = item.selectionGroupKey == null || item.selectionGroupKey === ''
        ? null : String(item.selectionGroupKey).trim();
      if (selectionMode === 'ALTERNATIVE') {
        if (!selectionGroupKey || !groupMap.has(selectionGroupKey)) {
          throw offeringError('Alternative components must reference a declared selection group', 400, 'OFFERING_COMPONENT_GROUP_REQUIRED');
        }
      } else if (selectionGroupKey) {
        throw offeringError('Only alternative components may reference a selection group', 400, 'OFFERING_COMPONENT_GROUP_NOT_ALLOWED');
      }

      const defaultQuantityUnits = parseQuantityUnits(item.defaultQuantity ?? '1', catalogQuantityPrecision, 'defaultQuantity');
      let minQuantityUnits = null;
      let maxQuantityUnits = null;
      let quantityStepUnits = null;
      if (quantityMode === 'SELECTABLE') {
        minQuantityUnits = parseQuantityUnits(item.minQuantity, catalogQuantityPrecision, 'minQuantity');
        maxQuantityUnits = parseQuantityUnits(item.maxQuantity, catalogQuantityPrecision, 'maxQuantity');
        quantityStepUnits = parseQuantityUnits(item.quantityStep, catalogQuantityPrecision, 'quantityStep');
        if (maxQuantityUnits < minQuantityUnits
          || defaultQuantityUnits < minQuantityUnits
          || defaultQuantityUnits > maxQuantityUnits
          || (maxQuantityUnits - minQuantityUnits) % quantityStepUnits !== 0
          || (defaultQuantityUnits - minQuantityUnits) % quantityStepUnits !== 0) {
          throw offeringError('Selectable quantity bounds, default and step are inconsistent', 400, 'OFFERING_COMPONENT_QUANTITY_RANGE_INVALID');
        }
      } else if (item.minQuantity != null || item.maxQuantity != null || item.quantityStep != null) {
        throw offeringError('Fixed-quantity components cannot define selectable quantity bounds', 400, 'OFFERING_COMPONENT_QUANTITY_RANGE_NOT_ALLOWED');
      }

      const dependsOnComponentKey = item.dependsOnComponentKey == null || item.dependsOnComponentKey === ''
        ? null : String(item.dependsOnComponentKey).trim();
      const displayOrder = Number(item.displayOrder ?? index);
      if (!Number.isInteger(displayOrder) || displayOrder < 0) {
        throw offeringError('Component displayOrder must be a non-negative integer', 400, 'OFFERING_COMPONENT_DISPLAY_ORDER_INVALID');
      }

      components.push({
        componentKey,
        catalogItemId,
        catalogItemName: String(catalogItem.name || catalogItemId).trim(),
        catalogItemType,
        catalogUnit,
        catalogQuantityPrecision,
        selectionMode,
        quantityMode,
        defaultQuantityUnits,
        minQuantityUnits,
        maxQuantityUnits,
        quantityStepUnits,
        selectionGroupKey,
        dependsOnComponentKey,
        priceTreatment,
        displayOrder,
      });
    }

    const groupCounts = new Map();
    for (const component of components) {
      if (component.selectionMode !== 'ALTERNATIVE') continue;
      groupCounts.set(component.selectionGroupKey, (groupCounts.get(component.selectionGroupKey) || 0) + 1);
    }
    for (const group of groups) {
      const count = groupCounts.get(group.groupKey) || 0;
      if (count < 2 || group.maxSelect > count) {
        throw offeringError('Alternative group must contain at least two components and valid selection limits', 400, 'OFFERING_GROUP_CARDINALITY_INVALID', { groupKey: group.groupKey, componentCount: count });
      }
    }
    for (const key of groupCounts.keys()) {
      if (!groupMap.has(key)) {
        throw offeringError('Alternative component references an unknown group', 400, 'OFFERING_COMPONENT_GROUP_REQUIRED');
      }
    }

    const componentByKey = new Map(components.map(component => [component.componentKey, component]));
    for (const component of components) {
      if (component.dependsOnComponentKey && !componentByKey.has(component.dependsOnComponentKey)) {
        throw offeringError('Component dependency must reference a component in the same Offering version', 400, 'OFFERING_COMPONENT_DEPENDENCY_INVALID', { componentKey: component.componentKey });
      }
      if (component.dependsOnComponentKey === component.componentKey) {
        throw offeringError('A component cannot depend on itself', 400, 'OFFERING_COMPONENT_DEPENDENCY_CYCLE');
      }
    }
    if (pricingMode === 'FIXED_BUNDLE') {
      const includedComponents = components.filter(component => component.priceTreatment === 'INCLUDED');
      if (!includedComponents.length) {
        throw offeringError('A fixed bundle must define at least one INCLUDED component', 400, 'OFFERING_FIXED_BUNDLE_INCLUDED_COMPONENT_REQUIRED');
      }
      if (includedComponents.some(component => component.quantityMode === 'SELECTABLE')) {
        throw offeringError('INCLUDED component quantities must be fixed for a fixed-price bundle; use CHARGEABLE for quantity-priced add-ons', 400, 'OFFERING_FIXED_BUNDLE_SELECTABLE_INCLUDED_QUANTITY');
      }
    }

    for (const component of components) {
      const visited = new Set([component.componentKey]);
      let next = component.dependsOnComponentKey;
      while (next) {
        if (visited.has(next)) {
          throw offeringError('Component dependencies cannot contain a cycle', 400, 'OFFERING_COMPONENT_DEPENDENCY_CYCLE');
        }
        visited.add(next);
        next = componentByKey.get(next)?.dependsOnComponentKey || null;
      }
    }

    return { name, description, groups, components, includedComponentPolicy, pricingMode, fixedBundlePriceMinor, fixedBundleCurrency };
  }

  function insertOfferingDefinition(versionId, definition) {
    const db = getDb();
    const now = nowIso();
    const insertGroup = db.prepare(`
      INSERT INTO offering_component_groups
        (id, offering_version_id, group_key, label, min_select, max_select, display_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const group of definition.groups) {
      insertGroup.run(
        crypto.randomUUID(), versionId, group.groupKey, group.label,
        group.minSelect, group.maxSelect, group.displayOrder, now,
      );
    }
    const insertComponent = db.prepare(`
      INSERT INTO offering_components
        (id, offering_version_id, component_key, catalog_item_id,
         catalog_item_name_snapshot, catalog_item_type_snapshot,
         catalog_unit_snapshot, catalog_quantity_precision_snapshot,
         selection_mode, quantity_mode, default_quantity_units,
         min_quantity_units, max_quantity_units, quantity_step_units,
         selection_group_key, depends_on_component_key, price_treatment,
         display_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const component of definition.components) {
      insertComponent.run(
        crypto.randomUUID(), versionId, component.componentKey, component.catalogItemId,
        component.catalogItemName, component.catalogItemType,
        component.catalogUnit, component.catalogQuantityPrecision,
        component.selectionMode, component.quantityMode, component.defaultQuantityUnits,
        component.minQuantityUnits, component.maxQuantityUnits, component.quantityStepUnits,
        component.selectionGroupKey, component.dependsOnComponentKey, component.priceTreatment,
        component.displayOrder, now,
      );
    }
  }

  function commandFingerprint(commandType, payload) {
    return crypto.createHash('sha256').update(JSON.stringify({ commandType, payload })).digest('hex');
  }

  function findCommandReplay(organizationId, chatId, key, commandType, fingerprint) {
    const row = getDb().prepare(
      'SELECT * FROM offering_commands WHERE organization_id = ? AND chat_id = ? AND command_key = ?'
    ).get(String(organizationId), String(chatId), key);
    if (!row) return null;
    if (row.command_type !== commandType || row.command_fingerprint !== fingerprint) {
      throw offeringError('Idempotency key was already used for a different Offering command', 409, 'OFFERING_IDEMPOTENCY_CONFLICT');
    }
    const response = parseJSON(row.response_json, {});
    return { offeringId: response.offeringId, replayed: true };
  }

  function recordCommand(organizationId, chatId, offeringId, key, commandType, fingerprint) {
    getDb().prepare(`
      INSERT INTO offering_commands
        (id, organization_id, chat_id, offering_id, command_key, command_type, command_fingerprint, response_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(), String(organizationId), String(chatId), String(offeringId),
      key, commandType, fingerprint, json({ offeringId: String(offeringId) }), nowIso(),
    );
  }

  function offeringVersionFreshness(chatId, componentRows) {
    const reasonCodes = [];
    for (const component of componentRows) {
      const row = getDb().prepare(
        `SELECT cp.product_json FROM catalog_products cp
         LEFT JOIN catalog_product_identities cpi
           ON cpi.chat_id = cp.chat_id AND cpi.legacy_product_id = cp.product_id
         WHERE cp.chat_id = ? AND cp.product_id = ? AND (cpi.id IS NULL OR cpi.status = 'ACTIVE')`
      ).get(String(chatId), String(component.catalog_item_id));
      if (!row) {
        reasonCodes.push({ componentKey: component.component_key, code: 'CATALOG_COMPONENT_NOT_FOUND' });
        continue;
      }
      const current = normaliseProduct(parseJSON(row.product_json, {}));
      if (String(current.item_type || 'product').toLowerCase() !== component.catalog_item_type_snapshot) {
        reasonCodes.push({ componentKey: component.component_key, code: 'CATALOG_COMPONENT_TYPE_CHANGED' });
      }
      if (String(current.unit || '').trim() !== component.catalog_unit_snapshot) {
        reasonCodes.push({ componentKey: component.component_key, code: 'CATALOG_COMPONENT_UNIT_CHANGED' });
      }
      if (Number(current.quantity_precision || 0) !== Number(component.catalog_quantity_precision_snapshot)) {
        reasonCodes.push({ componentKey: component.component_key, code: 'CATALOG_COMPONENT_PRECISION_CHANGED' });
      }
    }
    return { isFresh: reasonCodes.length === 0, reasonCodes };
  }

  function mapComponentRow(row) {
    const precision = Number(row.catalog_quantity_precision_snapshot || 0);
    return {
      id: row.id,
      componentKey: row.component_key,
      catalogItemId: row.catalog_item_id,
      catalogItemName: row.catalog_item_name_snapshot,
      itemType: row.catalog_item_type_snapshot,
      unit: row.catalog_unit_snapshot,
      quantityPrecision: precision,
      selectionMode: row.selection_mode,
      quantityMode: row.quantity_mode,
      defaultQuantity: formatQuantityUnits(row.default_quantity_units, precision),
      minQuantity: row.min_quantity_units == null ? null : formatQuantityUnits(row.min_quantity_units, precision),
      maxQuantity: row.max_quantity_units == null ? null : formatQuantityUnits(row.max_quantity_units, precision),
      quantityStep: row.quantity_step_units == null ? null : formatQuantityUnits(row.quantity_step_units, precision),
      selectionGroupKey: row.selection_group_key,
      dependsOnComponentKey: row.depends_on_component_key,
      priceTreatment: row.price_treatment,
      displayOrder: Number(row.display_order || 0),
    };
  }

  function getOfferingSync(chatId, organizationId, offeringId) {
    const db = getDb();
    const row = db.prepare(
      'SELECT * FROM offerings WHERE id = ? AND chat_id = ? AND organization_id = ?'
    ).get(String(offeringId), String(chatId), String(organizationId));
    if (!row) return null;
    const versions = db.prepare(
      'SELECT * FROM offering_versions WHERE offering_id = ? ORDER BY version_number DESC'
    ).all(row.id).map(versionRow => {
      const componentRows = db.prepare(
        'SELECT * FROM offering_components WHERE offering_version_id = ? ORDER BY display_order ASC, component_key ASC'
      ).all(versionRow.id);
      const groupRows = db.prepare(
        'SELECT * FROM offering_component_groups WHERE offering_version_id = ? ORDER BY display_order ASC, group_key ASC'
      ).all(versionRow.id);
      const freshness = offeringVersionFreshness(chatId, componentRows);
      return {
        id: versionRow.id,
        versionNumber: Number(versionRow.version_number),
        status: versionRow.status,
        name: versionRow.name,
        description: versionRow.description,
        includedComponentPolicy: versionRow.included_component_policy || null,
        pricingMode: versionRow.pricing_mode || 'COMPONENT_SUM',
        fixedBundlePriceMinor: versionRow.fixed_bundle_price_minor == null ? null : Number(versionRow.fixed_bundle_price_minor),
        fixedBundlePrice: versionRow.fixed_bundle_price_minor == null ? '' : formatCurrencyAmountMinor(versionRow.fixed_bundle_price_minor, versionRow.fixed_bundle_currency || tenantCurrency(chatId)),
        fixedBundleCurrency: versionRow.fixed_bundle_currency || null,
        recordVersion: Number(versionRow.record_version || 1),
        publishedAt: versionRow.published_at,
        createdAt: versionRow.created_at,
        updatedAt: versionRow.updated_at,
        components: componentRows.map(mapComponentRow),
        groups: groupRows.map(group => ({
          groupKey: group.group_key,
          label: group.label,
          minSelect: Number(group.min_select),
          maxSelect: Number(group.max_select),
          displayOrder: Number(group.display_order || 0),
        })),
        catalogValidation: freshness,
        isCurrentPublished: Number(row.current_published_version || 0) === Number(versionRow.version_number),
        isCurrentDraft: Number(row.current_draft_version || 0) === Number(versionRow.version_number),
      };
    });
    return {
      id: row.id,
      organizationId: row.organization_id,
      chatId: row.chat_id,
      status: row.status,
      currentPublishedVersion: row.current_published_version == null ? null : Number(row.current_published_version),
      currentDraftVersion: row.current_draft_version == null ? null : Number(row.current_draft_version),
      rowVersion: Number(row.row_version || 1),
      createdByUserId: row.created_by_user_id,
      updatedByUserId: row.updated_by_user_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      versions,
    };
  }

  async function getOffering(chatId, offeringId) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    return getOfferingSync(chatId, organizationId, offeringId);
  }

  async function listOfferings(chatId, options = {}) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    const status = String(options.status || 'all').toUpperCase();
    const limit = Math.max(1, Math.min(200, Number(options.limit || 100)));
    const rows = getDb().prepare(
      'SELECT id FROM offerings WHERE chat_id = ? AND organization_id = ? AND (? = ? OR status = ?) ORDER BY updated_at DESC LIMIT ?'
    ).all(String(chatId), String(organizationId), status, 'ALL', status, limit);
    return rows.map(row => getOfferingSync(chatId, organizationId, row.id));
  }

  async function createOffering(chatId, input, actor = null) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    const actorId = assertProcurementActor(organizationId, actor);
    const key = commandKey(input.idempotencyKey);
    const payload = {
      name: input.name,
      description: input.description,
      includedComponentPolicy: input.includedComponentPolicy ?? null,
      pricingMode: input.pricingMode ?? 'COMPONENT_SUM',
      fixedBundlePrice: input.fixedBundlePrice ?? '',
      components: input.components,
      groups: input.groups || [],
    };
    const fingerprint = commandFingerprint('CREATE', payload);
    const db = getDb();
    let offeringId = null;
    let replayed = false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const replay = findCommandReplay(organizationId, chatId, key, 'CREATE', fingerprint);
      if (replay) {
        offeringId = replay.offeringId;
        replayed = true;
      } else {
        const definition = normalizeOfferingDefinition(chatId, payload);
        offeringId = crypto.randomUUID();
        const versionId = crypto.randomUUID();
        const now = nowIso();
        db.prepare(`
          INSERT INTO offerings
            (id, organization_id, chat_id, status, current_published_version,
             current_draft_version, created_by_user_id, updated_by_user_id,
             created_at, updated_at, row_version)
          VALUES (?, ?, ?, 'DRAFT', NULL, 1, ?, ?, ?, ?, 1)
        `).run(offeringId, organizationId, String(chatId), String(actorId), String(actorId), now, now);
        db.prepare(`
          INSERT INTO offering_versions
            (id, offering_id, organization_id, chat_id, version_number, status,
             name, description, included_component_policy, pricing_mode, fixed_bundle_price_minor, fixed_bundle_currency,
             record_version, created_by_user_id, updated_by_user_id, published_by_user_id, published_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 1, 'DRAFT', ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL, ?, ?)
        `).run(versionId, offeringId, organizationId, String(chatId), definition.name, definition.description,
          definition.includedComponentPolicy, definition.pricingMode, definition.fixedBundlePriceMinor,
          definition.fixedBundlePriceMinor == null ? null : definition.fixedBundleCurrency,
          String(actorId), String(actorId), now, now);
        insertOfferingDefinition(versionId, definition);
        audit(String(chatId), 'offering.created', 'offering', offeringId, {
          versionNumber: 1,
          componentCount: definition.components.length,
          groupCount: definition.groups.length,
          includedComponentPolicy: definition.includedComponentPolicy,
          pricingMode: definition.pricingMode,
          fixedBundlePriceMinor: definition.fixedBundlePriceMinor,
        }, { organizationId, actorId: String(actorId) });
        recordCommand(organizationId, chatId, offeringId, key, 'CREATE', fingerprint);
      }
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
    const result = await getOffering(chatId, offeringId);
    return replayed ? { ...result, replayed: true } : result;
  }

  async function updateOfferingDraft(chatId, offeringId, input, actor = null) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    const actorId = assertProcurementActor(organizationId, actor);
    const key = commandKey(input.idempotencyKey);
    const expectedRecordVersion = Number(input.expectedRecordVersion);
    if (!Number.isInteger(expectedRecordVersion) || expectedRecordVersion < 1) {
      throw offeringError('expectedRecordVersion must be a positive integer', 400, 'OFFERING_EXPECTED_VERSION_REQUIRED');
    }
    const payload = {
      offeringId: String(offeringId),
      expectedRecordVersion,
      name: input.name,
      description: input.description,
      includedComponentPolicy: Object.prototype.hasOwnProperty.call(input, 'includedComponentPolicy')
        ? input.includedComponentPolicy : '__PRESERVE_EXISTING__',
      pricingMode: Object.prototype.hasOwnProperty.call(input, 'pricingMode') ? input.pricingMode : '__PRESERVE_EXISTING__',
      fixedBundlePrice: Object.prototype.hasOwnProperty.call(input, 'fixedBundlePrice') ? input.fixedBundlePrice : '__PRESERVE_EXISTING__',
      components: input.components,
      groups: input.groups || [],
    };
    const fingerprint = commandFingerprint('UPDATE_DRAFT', payload);
    const db = getDb();
    let replayed = false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const replay = findCommandReplay(organizationId, chatId, key, 'UPDATE_DRAFT', fingerprint);
      if (replay) {
        replayed = true;
      } else {
        const offering = db.prepare(
          'SELECT * FROM offerings WHERE id = ? AND chat_id = ? AND organization_id = ?'
        ).get(String(offeringId), String(chatId), String(organizationId));
        if (!offering) throw offeringError('Offering not found', 404, 'OFFERING_NOT_FOUND');
        if (offering.status === 'RETIRED') throw offeringError('Retired Offerings cannot be edited', 409, 'OFFERING_RETIRED');
        if (offering.current_draft_version == null) throw offeringError('Create a new draft version before editing a published Offering', 409, 'OFFERING_DRAFT_REQUIRED');
        const version = db.prepare(
          'SELECT * FROM offering_versions WHERE offering_id = ? AND version_number = ? AND status = ?'
        ).get(String(offeringId), Number(offering.current_draft_version), 'DRAFT');
        if (!version) throw offeringError('Offering draft version not found', 409, 'OFFERING_DRAFT_NOT_FOUND');
        if (Number(version.record_version) !== expectedRecordVersion) {
          throw offeringError('Offering draft changed; reload and retry', 409, 'OFFERING_VERSION_CONFLICT');
        }
        const definition = normalizeOfferingDefinition(chatId, {
          name: input.name ?? version.name,
          description: input.description ?? version.description,
          includedComponentPolicy: Object.prototype.hasOwnProperty.call(input, 'includedComponentPolicy')
            ? input.includedComponentPolicy : version.included_component_policy,
          pricingMode: Object.prototype.hasOwnProperty.call(input, 'pricingMode') ? input.pricingMode : (version.pricing_mode || 'COMPONENT_SUM'),
          fixedBundlePrice: Object.prototype.hasOwnProperty.call(input, 'fixedBundlePrice')
            ? input.fixedBundlePrice
            : formatCurrencyAmountMinor(version.fixed_bundle_price_minor, version.fixed_bundle_currency || tenantCurrency(chatId)),
          components: input.components,
          groups: input.groups || [],
        });
        db.prepare('DELETE FROM offering_components WHERE offering_version_id = ?').run(version.id);
        db.prepare('DELETE FROM offering_component_groups WHERE offering_version_id = ?').run(version.id);
        insertOfferingDefinition(version.id, definition);
        const now = nowIso();
        db.prepare(`
          UPDATE offering_versions
          SET name = ?, description = ?, included_component_policy = ?, pricing_mode = ?,
              fixed_bundle_price_minor = ?, fixed_bundle_currency = ?, record_version = record_version + 1,
              updated_by_user_id = ?, updated_at = ?
          WHERE id = ? AND status = 'DRAFT' AND record_version = ?
        `).run(definition.name, definition.description, definition.includedComponentPolicy, definition.pricingMode,
          definition.fixedBundlePriceMinor, definition.fixedBundlePriceMinor == null ? null : definition.fixedBundleCurrency,
          String(actorId), now, version.id, expectedRecordVersion);
        db.prepare(`
          UPDATE offerings
          SET updated_by_user_id = ?, updated_at = ?, row_version = row_version + 1
          WHERE id = ? AND organization_id = ? AND chat_id = ?
        `).run(String(actorId), now, String(offeringId), String(organizationId), String(chatId));
        audit(String(chatId), 'offering.draft_updated', 'offering', String(offeringId), {
          versionNumber: Number(version.version_number),
          recordVersion: expectedRecordVersion + 1,
          componentCount: definition.components.length,
          includedComponentPolicy: definition.includedComponentPolicy,
          pricingMode: definition.pricingMode,
          fixedBundlePriceMinor: definition.fixedBundlePriceMinor,
        }, { organizationId, actorId: String(actorId) });
        recordCommand(organizationId, chatId, offeringId, key, 'UPDATE_DRAFT', fingerprint);
      }
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
    const result = await getOffering(chatId, offeringId);
    return replayed ? { ...result, replayed: true } : result;
  }

  async function createOfferingDraftVersion(chatId, offeringId, input = {}, actor = null) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    const actorId = assertProcurementActor(organizationId, actor);
    const key = commandKey(input.idempotencyKey);
    const payload = { offeringId: String(offeringId), expectedPublishedVersion: input.expectedPublishedVersion ?? null };
    const fingerprint = commandFingerprint('CREATE_DRAFT_VERSION', payload);
    const db = getDb();
    let replayed = false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const replay = findCommandReplay(organizationId, chatId, key, 'CREATE_DRAFT_VERSION', fingerprint);
      if (replay) {
        replayed = true;
      } else {
        const offering = db.prepare(
          'SELECT * FROM offerings WHERE id = ? AND chat_id = ? AND organization_id = ?'
        ).get(String(offeringId), String(chatId), String(organizationId));
        if (!offering) throw offeringError('Offering not found', 404, 'OFFERING_NOT_FOUND');
        if (offering.status === 'RETIRED') throw offeringError('Retired Offerings cannot be revised', 409, 'OFFERING_RETIRED');
        if (offering.current_draft_version != null) throw offeringError('An Offering draft already exists', 409, 'OFFERING_DRAFT_EXISTS');
        if (offering.current_published_version == null) throw offeringError('An Offering must be published before creating a revision', 409, 'OFFERING_PUBLISHED_VERSION_REQUIRED');
        if (input.expectedPublishedVersion != null
          && Number(input.expectedPublishedVersion) !== Number(offering.current_published_version)) {
          throw offeringError('Published Offering version changed; reload and retry', 409, 'OFFERING_VERSION_CONFLICT');
        }
        const source = db.prepare(
          'SELECT * FROM offering_versions WHERE offering_id = ? AND version_number = ?'
        ).get(String(offeringId), Number(offering.current_published_version));
        if (!source) throw offeringError('Published Offering version not found', 409, 'OFFERING_PUBLISHED_VERSION_NOT_FOUND');
        const versionNumber = Number(db.prepare(
          'SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version FROM offering_versions WHERE offering_id = ?'
        ).get(String(offeringId)).next_version);
        const versionId = crypto.randomUUID();
        const now = nowIso();
        db.prepare(`
          INSERT INTO offering_versions
            (id, offering_id, organization_id, chat_id, version_number, status,
             name, description, included_component_policy, pricing_mode, fixed_bundle_price_minor, fixed_bundle_currency,
             record_version, created_by_user_id, updated_by_user_id, published_by_user_id, published_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL, ?, ?)
        `).run(versionId, String(offeringId), String(organizationId), String(chatId), versionNumber,
          source.name, source.description, source.included_component_policy || null, source.pricing_mode || 'COMPONENT_SUM',
          source.fixed_bundle_price_minor ?? null, source.fixed_bundle_currency || null,
          String(actorId), String(actorId), now, now);

        const groups = db.prepare(
          'SELECT * FROM offering_component_groups WHERE offering_version_id = ?'
        ).all(source.id);
        const insertGroup = db.prepare(`
          INSERT INTO offering_component_groups
            (id, offering_version_id, group_key, label, min_select, max_select, display_order, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const group of groups) {
          insertGroup.run(crypto.randomUUID(), versionId, group.group_key, group.label, group.min_select, group.max_select, group.display_order, now);
        }
        const components = db.prepare(
          'SELECT * FROM offering_components WHERE offering_version_id = ?'
        ).all(source.id);
        const insertComponent = db.prepare(`
          INSERT INTO offering_components
            (id, offering_version_id, component_key, catalog_item_id,
             catalog_item_name_snapshot, catalog_item_type_snapshot,
             catalog_unit_snapshot, catalog_quantity_precision_snapshot,
             selection_mode, quantity_mode, default_quantity_units,
             min_quantity_units, max_quantity_units, quantity_step_units,
             selection_group_key, depends_on_component_key, price_treatment,
             display_order, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const component of components) {
          insertComponent.run(
            crypto.randomUUID(), versionId, component.component_key, component.catalog_item_id,
            component.catalog_item_name_snapshot, component.catalog_item_type_snapshot,
            component.catalog_unit_snapshot, component.catalog_quantity_precision_snapshot,
            component.selection_mode, component.quantity_mode, component.default_quantity_units,
            component.min_quantity_units, component.max_quantity_units, component.quantity_step_units,
            component.selection_group_key, component.depends_on_component_key, component.price_treatment,
            component.display_order, now,
          );
        }
        db.prepare(`
          UPDATE offerings
          SET current_draft_version = ?, updated_by_user_id = ?, updated_at = ?, row_version = row_version + 1
          WHERE id = ? AND organization_id = ? AND chat_id = ?
        `).run(versionNumber, String(actorId), now, String(offeringId), String(organizationId), String(chatId));
        audit(String(chatId), 'offering.draft_version_created', 'offering', String(offeringId), {
          sourceVersion: Number(source.version_number),
          draftVersion: versionNumber,
        }, { organizationId, actorId: String(actorId) });
        recordCommand(organizationId, chatId, offeringId, key, 'CREATE_DRAFT_VERSION', fingerprint);
      }
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
    const result = await getOffering(chatId, offeringId);
    return replayed ? { ...result, replayed: true } : result;
  }

  async function publishOffering(chatId, offeringId, input = {}, actor = null) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    const actorId = assertProcurementActor(organizationId, actor);
    const key = commandKey(input.idempotencyKey);
    const expectedRecordVersion = Number(input.expectedRecordVersion);
    if (!Number.isInteger(expectedRecordVersion) || expectedRecordVersion < 1) {
      throw offeringError('expectedRecordVersion must be a positive integer', 400, 'OFFERING_EXPECTED_VERSION_REQUIRED');
    }
    const payload = { offeringId: String(offeringId), expectedRecordVersion };
    const fingerprint = commandFingerprint('PUBLISH', payload);
    const db = getDb();
    let replayed = false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const replay = findCommandReplay(organizationId, chatId, key, 'PUBLISH', fingerprint);
      if (replay) {
        replayed = true;
      } else {
        const offering = db.prepare(
          'SELECT * FROM offerings WHERE id = ? AND chat_id = ? AND organization_id = ?'
        ).get(String(offeringId), String(chatId), String(organizationId));
        if (!offering) throw offeringError('Offering not found', 404, 'OFFERING_NOT_FOUND');
        if (offering.status === 'RETIRED') throw offeringError('Retired Offerings cannot be published', 409, 'OFFERING_RETIRED');
        if (offering.current_draft_version == null) throw offeringError('No draft Offering version is available to publish', 409, 'OFFERING_DRAFT_REQUIRED');
        const version = db.prepare(
          'SELECT * FROM offering_versions WHERE offering_id = ? AND version_number = ? AND status = ?'
        ).get(String(offeringId), Number(offering.current_draft_version), 'DRAFT');
        if (!version) throw offeringError('Offering draft version not found', 409, 'OFFERING_DRAFT_NOT_FOUND');
        if (Number(version.record_version) !== expectedRecordVersion) {
          throw offeringError('Offering draft changed; reload and retry', 409, 'OFFERING_VERSION_CONFLICT');
        }
        const components = db.prepare(
          'SELECT * FROM offering_components WHERE offering_version_id = ?'
        ).all(version.id);
        const freshness = offeringVersionFreshness(chatId, components);
        if (!freshness.isFresh) {
          throw offeringError('Offering references Catalog items that changed or no longer exist', 409, 'OFFERING_CATALOG_STALE', freshness.reasonCodes);
        }
        if (offering.current_published_version != null) {
          db.prepare(
            'UPDATE offering_versions SET status = ? WHERE offering_id = ? AND version_number = ? AND status = ?'
          ).run('SUPERSEDED', String(offeringId), Number(offering.current_published_version), 'PUBLISHED');
        }
        const now = nowIso();
        db.prepare(`
          UPDATE offering_versions
          SET status = 'PUBLISHED', published_by_user_id = ?, published_at = ?, updated_by_user_id = ?, updated_at = ?
          WHERE id = ? AND status = 'DRAFT' AND record_version = ?
        `).run(String(actorId), now, String(actorId), now, version.id, expectedRecordVersion);
        db.prepare(`
          UPDATE offerings
          SET status = 'PUBLISHED', current_published_version = ?, current_draft_version = NULL,
              updated_by_user_id = ?, updated_at = ?, row_version = row_version + 1
          WHERE id = ? AND organization_id = ? AND chat_id = ?
        `).run(Number(version.version_number), String(actorId), now, String(offeringId), String(organizationId), String(chatId));
        audit(String(chatId), 'offering.published', 'offering', String(offeringId), {
          versionNumber: Number(version.version_number),
          componentCount: components.length,
        }, { organizationId, actorId: String(actorId) });
        recordCommand(organizationId, chatId, offeringId, key, 'PUBLISH', fingerprint);
      }
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
    const result = await getOffering(chatId, offeringId);
    return replayed ? { ...result, replayed: true } : result;
  }

  async function changeOfferingStatus(chatId, offeringId, input, actor, targetStatus) {
    ensureDatabase();
    const organizationId = await tenantOrganizationId(chatId);
    const actorId = assertProcurementActor(organizationId, actor);
    const key = commandKey(input.idempotencyKey);
    const expectedOfferingVersion = Number(input.expectedOfferingVersion);
    if (!Number.isInteger(expectedOfferingVersion) || expectedOfferingVersion < 1) {
      throw offeringError('expectedOfferingVersion must be a positive integer', 400, 'OFFERING_EXPECTED_VERSION_REQUIRED');
    }
    const commandType = targetStatus === 'SUSPENDED' ? 'SUSPEND' : 'RETIRE';
    const payload = { offeringId: String(offeringId), expectedOfferingVersion, reason: optionalText(input.reason, 1000) };
    const fingerprint = commandFingerprint(commandType, payload);
    const db = getDb();
    let replayed = false;
    db.exec('BEGIN IMMEDIATE');
    try {
      const replay = findCommandReplay(organizationId, chatId, key, commandType, fingerprint);
      if (replay) {
        replayed = true;
      } else {
        const offering = db.prepare(
          'SELECT * FROM offerings WHERE id = ? AND chat_id = ? AND organization_id = ?'
        ).get(String(offeringId), String(chatId), String(organizationId));
        if (!offering) throw offeringError('Offering not found', 404, 'OFFERING_NOT_FOUND');
        if (Number(offering.row_version) !== expectedOfferingVersion) {
          throw offeringError('Offering changed; reload and retry', 409, 'OFFERING_VERSION_CONFLICT');
        }
        if (targetStatus === 'SUSPENDED') {
          if (offering.status !== 'PUBLISHED') throw offeringError('Only a published Offering can be suspended', 409, 'OFFERING_NOT_PUBLISHED');
        } else if (offering.status === 'RETIRED') {
          throw offeringError('Offering is already retired', 409, 'OFFERING_RETIRED');
        }
        const now = nowIso();
        db.prepare(`
          UPDATE offerings
          SET status = ?, updated_by_user_id = ?, updated_at = ?, row_version = row_version + 1
          WHERE id = ? AND organization_id = ? AND chat_id = ? AND row_version = ?
        `).run(targetStatus, String(actorId), now, String(offeringId), String(organizationId), String(chatId), expectedOfferingVersion);
        audit(String(chatId), targetStatus === 'SUSPENDED' ? 'offering.suspended' : 'offering.retired',
          'offering', String(offeringId), { reason: payload.reason }, { organizationId, actorId: String(actorId), reason: payload.reason });
        recordCommand(organizationId, chatId, offeringId, key, commandType, fingerprint);
      }
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
    const result = await getOffering(chatId, offeringId);
    return replayed ? { ...result, replayed: true } : result;
  }

  async function suspendOffering(chatId, offeringId, input = {}, actor = null) {
    return changeOfferingStatus(chatId, offeringId, input, actor, 'SUSPENDED');
  }

  async function retireOffering(chatId, offeringId, input = {}, actor = null) {
    return changeOfferingStatus(chatId, offeringId, input, actor, 'RETIRED');
  }

  return {
    listOfferings,
    getOffering,
    createOffering,
    updateOfferingDraft,
    createOfferingDraftVersion,
    publishOffering,
    suspendOffering,
    retireOffering,
  };
}
