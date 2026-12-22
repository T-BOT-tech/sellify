# Agriculture and Restaurant Capability Activation and Reuse Audit

**Document type:** Product-first vertical capability activation and cross-domain conformance audit  
**Version:** 1.0  
**Status:** Proposed; source-derived; no runtime changes authorized by this document  
**Repository baseline:** `main` at `ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9`  
**Scope:** Agriculture, Restaurant, Core Commerce, Core Inventory, Procurement, Warehouse, Logistics and Payment boundaries

---

## 1. Purpose and evidence standard

This audit distinguishes domain vocabulary/contracts, actual product surfaces, connected backend execution, test-only composition, and operational evidence. A vertical pack is not an app, a contract is not a connected journey, and a passing fixture is not production certification.

Repository dispositions: **KEEP, ADAPT, REPLACE, REMOVE, QUARANTINE, BUILD**. No whole vertical receives an automatic disposition.

Evidence labels:
- **Connected UI source path:** a user-facing screen/action is connected to the relevant state or backend.
- **Canonical backend path:** an owning server route/store mutation is present.
- **Contract/bridge only:** a typed boundary or injected callback exists, but no non-test production caller was established.
- **Regression source:** tests assert behavior; whether they were executed in this audit is stated separately.
- **Operationally unverified:** no live deployment, customer journey or production operation was established.

No runtime tests were executed in this audit. Regression sources were inspected only.

## 2. Agriculture findings

### 2.1 Domain foundation is valuable, but an independent Agriculture product experience is not established

The Agriculture vertical foundation declares distinct agricultural vocabulary:
- Farmer, Farm, Plot, Season and Crop;
- Harvest, Supply and Commodity;
- CollectionCenter and Buyer.

The source contracts validate organization-scoped farm/plot/season/crop relationships and bridge farmer/buyer/collection-center references to existing Core Customer and Locations identities. This is the right domain separation: Agriculture semantics remain distinct while shared identity and location authorities are reused.

The inspected frontend source tree contains Agriculture vertical contracts and bridges, plus an Agriculture cross-border productization module, but no dedicated Agriculture workspace/field-operations UI module or production route was established in this source audit.

**Classification:** Domain foundation and contracts exist; a complete user-facing Agriculture journey is not established.

**Disposition:** **KEEP** the Agriculture domain vocabulary and shared identity/location boundaries. **BUILD** the missing Agriculture experience and executable journeys without narrowing the sector capability destination.

### 2.2 Harvest-to-Inventory bridge is a legacy execution seam

`app/src/verticals/agriculture/inventory-bridge.js#receiveHarvestIntoInventory()`:
- maps an Agriculture Harvest to an Inventory movement;
- checks local `inventoryMovements` for an existing event/reference;
- calls synchronous `applyStockChange()`;
- uses local Inventory state/projection for duplicate handling.

This does not use the newer canonical online Inventory command/outbox path established in the shared Inventory contract. A repository source search did not establish a non-test production import/call or user-facing route for this bridge.

**Classification:** Exported bridge with legacy mutation seam; active production reachability not established. Do not call this a confirmed production defect.

**Disposition: ADAPT** the bridge when the Agriculture harvest receiving journey is activated:
- preserve the Agriculture Harvest and collection-center business context;
- route physical stock consequences through the canonical Inventory command and backend authority;
- use stable event identity and exact replay/conflict behavior;
- enforce server-side organization/location and Inventory permission;
- retain pending/accepted/rejected/unknown states and audit lineage;
- do not add AgricultureInventory or a second stock ledger.

### 2.3 Agriculture-to-Commerce and Procurement bridges are contract compositions, not connected journeys

The Agriculture Commerce contract maps Commodity/Offer/BuyerDemand context to existing Core Product, Customer and Commerce Order concepts. The Procurement bridge maps Agriculture Supply to canonical B2B Quote and Purchase Order callbacks.

These bridges validate organization and product references and preserve the correct authority direction. Their execution functions accept injected `createOrder`, `createQuote` and `createPurchaseOrder` callbacks. Source search did not establish non-test production callers for these bridge execution functions.

The cross-pack Agriculture↔Warehouse/Logistics contract composes harvest receiving and fulfillment handoffs, but it explicitly declares route implementation false and delegates execution through injected callbacks. It does not itself create a Warehouse Receiving record or execute a canonical Logistics route.

**Disposition:**
- **KEEP** the semantic mappings and explicit authority boundaries.
- **ADAPT** stale Inventory authority references as described above.
- **BUILD** connected harvest intake, commodity/offer publication, buyer demand, sourcing, quote acceptance, purchase order, receiving and fulfillment journeys.
- Do not treat a callback-injected contract as a production integration.

### 2.4 Agriculture product scope must remain complete

The target should not be reduced to a Farmer/Plot registry. The intended commercial/operational scope includes:
- organization/farmer/customer relationship and identity;
- farms, plots, geospatial boundaries, seasons, crops and field observations;
- harvest planning, evidence and receiving;
- collection centers and aggregation;
- commodity/product mapping and quality/grade/specification;
- supply declarations and buyer demand;
- procurement, sourcing, RFQs, proposals and commercial commitments;
- traceability/origin and provenance evidence;
- warehouse, inventory, logistics and fulfillment handoffs;
- integrations with external agricultural, regulatory and market systems.

Each record and authority must be explicit. Farmer identity is not automatically a customer account; harvest evidence is not automatically accepted Inventory stock; declared supply is not confirmed capacity; and a commodity is not a Core Catalog product merely because the labels look similar.

## 3. Restaurant findings

### 3.1 Legacy Tables and Kitchen UI are real product surfaces, but local-state based

The app imports and exposes `app/src/restaurant/tables.js` and `app/src/restaurant/kitchen.js` through the existing main/window bridge. These are real UI modules:
- Tables supports table create/edit/remove, status changes and transfer of occupied tables.
- Kitchen renders order tickets, sort/priority, preparation timers, status changes and an optimistic mark-served/undo flow.
- UI role checks exist for structural table changes, table status and kitchen management.

However, the inspected modules store tables, kitchen sorting and kitchen status updates through local app state and `saveJSON()`/local storage. The kitchen bridge's Core Order mapping is a separate contract; the UI source inspected does not show these UI actions invoking that canonical Core Commerce/Core Fulfillment boundary.

**Classification:** Connected legacy local UI; canonical backend journey for table/kitchen lifecycle not established by these modules.

**Disposition: ADAPT** the existing experience rather than discard it:
- preserve useful restaurant-specific table and kitchen interactions;
- make table/location scope explicit;
- derive KitchenTicket views from canonical Core Commerce Orders;
- route lifecycle-changing operations through authorized backend Core Order/Fulfillment contracts as appropriate;
- keep optimistic local state provisional until canonical reconciliation;
- preserve undo/recovery without locally declaring a server transition accepted.

### 3.2 Restaurant recipes and preparation have backend/contract foundations but incomplete UI wiring

The Restaurant pack declares Table, KitchenTicket, Recipe and Preparation. The inspected app source has tables and kitchen modules, but no dedicated `app/src/restaurant/recipes.js` or `preparation.js` UI module was identified.

Backend server routes exist for Restaurant recipes, and the vertical contracts define recipe-to-Core Product references and preparation-to-Inventory consumption plans. The existence of backend routes and contracts does not prove that restaurant operators can manage recipes, plan preparation, scale yield, capture waste or complete an end-to-end preparation journey through the product UI.

**Disposition:**
- **KEEP** existing recipe/ingredient identity and Restaurant domain semantics.
- **BUILD** complete recipe and preparation experiences, including ingredient mapping, yield/scaling, preparation batches, kitchen execution, waste/variance and traceable stock consequences.
- Reuse Core Product identity and Inventory stock authority; do not create RestaurantProduct or RestaurantInventory duplicates.

### 3.3 Restaurant Inventory consumption is sequential legacy execution and not proven connected

`app/src/verticals/restaurant/inventory-consumption.js#consumeThroughCoreInventory()` validates the complete recipe/preparation plan and preflights stock, then invokes injected `applyStockChange()` sequentially for each ingredient.

This is better than blindly consuming the first ingredient before validating the rest, but sequential mutations do not provide a single atomic multi-line command. The existing canonical Inventory batch endpoint is the stronger reusable primitive for a recipe/preparation batch.

The `executeRestaurantInventoryHandoff()` bridge composes this function, but source search did not establish a non-test production import/call or connected preparation UI route.

**Disposition: ADAPT** when the preparation journey is activated:
- retain recipe/preparation semantics and product/location validation;
- construct a canonical Inventory batch command with stable command and line identity;
- execute all ingredient movements atomically through the existing batch authority;
- preserve idempotent replay and full rollback on any invalid line;
- model waste, substitutions, yield variance and reversals explicitly rather than silently changing recipe consumption;
- use server-side Core Inventory authorization and location scope.

Do not introduce a Restaurant stock ledger or separate vertical authorization evaluator.

### 3.4 Restaurant order/payment/fulfillment boundaries

The Restaurant contracts correctly model KitchenTicket as a Restaurant view of a Core Commerce Order, not a second order. Payment intent remains a Payment Core responsibility, and fulfillment remains a Core Fulfillment responsibility.

These contracts should be retained. The gap is not a need for a second Restaurant order/payment engine; it is the need to connect the actual restaurant table/order/kitchen experience to the canonical order and fulfillment lifecycles with the correct restaurant-specific state and user experience.

## 4. Cross-domain capability matrix

| Capability / journey | Current evidence | Authority | Classification | Disposition |
|---|---|---|---|---|
| Agriculture Farmer/Farm/Plot/Season/Crop models | Domain contracts and hierarchy validation | Agriculture + Core Identity/Locations | Contract foundation | KEEP |
| Agriculture Harvest | Harvest contract and bridge | Agriculture | Contract foundation | KEEP |
| Harvest receiving | Legacy bridge calls synchronous `applyStockChange()`; no production caller established | Core Inventory | Dormant/unproven execution seam | ADAPT |
| Agriculture Supply → B2B Quote/PO | Injected canonical callbacks | Agriculture + Procurement/B2B | Contract-only composition | KEEP / BUILD wiring |
| Agriculture Offer/BuyerDemand → Commerce Order | Injected Core Order callback | Agriculture + Commerce | Contract-only composition | KEEP / BUILD wiring |
| Agriculture ↔ Warehouse/Logistics | Persistence-neutral handoff; route flag false | Warehouse, Inventory, Commerce, Fulfillment, Logistics | Contract-only composition | KEEP / BUILD journeys |
| Agriculture field operations UI | No dedicated vertical UI module/route established in inspected tree | Agriculture | Missing product experience | BUILD |
| Restaurant Tables UI | Main/window bridge to local tables module | Restaurant | Connected local UI | ADAPT |
| Restaurant Kitchen UI | Main/window bridge to local kitchen module; local state updates | Restaurant + Core Order boundary | Connected local UI; canonical lifecycle wiring unproven | ADAPT |
| Restaurant Recipes | Backend routes and recipe contract; no dedicated recipe UI module identified | Restaurant + Core Catalog | Partial foundation | BUILD UI/wiring |
| Restaurant Preparation | Preparation and consumption contracts; no connected UI journey identified | Restaurant | Contract/bridge foundation | BUILD |
| Restaurant recipe stock consumption | Sequential injected `applyStockChange()`; no production caller established | Core Inventory | Legacy/dormant execution seam | ADAPT to atomic batch |
| Restaurant order/payment/fulfillment | Explicit authority contracts | Commerce, Payment, Fulfillment | Correct boundary; UI integration incomplete | KEEP / ADAPT |
| Shared Inventory command/outbox/batch | Canonical backend primitive | Core Inventory | Reusable foundation | KEEP |

## 5. Reusability-by-design decisions

1. Reuse Core Identity and Organizations for people/organization identity. Keep Farmer and Buyer as Agriculture roles/references rather than duplicate identity records.
2. Reuse Locations Core for business/collection-center/location identity and scope. Preserve farm, plot and geospatial semantics as Agriculture-owned records.
3. Reuse Core Catalog/Product identity for physical product references. Keep Commodity, crop, grade and agricultural lot/harvest semantics explicit; do not collapse them into a generic product string.
4. Reuse the canonical Inventory movement API, durable outbox and atomic batch command for all vertical physical stock consequences.
5. Reuse Procurement/B2B Quote, RFQ, Award and Purchase Order authorities for Agriculture supply and Restaurant purchasing; keep supplier declarations separate from accepted procurement commitments.
6. Reuse Commerce Orders and Payment Core; Restaurant and Agriculture views must not create competing order or payment ledgers.
7. Reuse Core Fulfillment and Logistics for physical lifecycle and delivery coordination while preserving Agriculture collection/quality and Restaurant preparation/service meanings.
8. Preserve vertical-specific lifecycle, evidence and policies. Reuse should compose capabilities, not erase differences between harvest receiving, recipe consumption, kitchen preparation and table service.
9. Use offline-first commands only as provisional intent until canonical server reconciliation.

## 6. Controlled next steps

### Priority A — Agriculture user journey and authority map
Specify the first complete Agriculture commercial journey (for example, harvest/collection → quality/grade → supply → buyer demand/RFQ → accepted commercial record → receiving → fulfillment). Identify actors, evidence, canonical records and offline behavior. Then map the farm/plot/season/crop UI and data lifecycle.

### Priority B — Modernize Agriculture Inventory bridge
Trace all callers and stale architecture/lint anchors. Replace the legacy synchronous execution seam only as part of a coordinated, tested migration to the canonical Inventory command/outbox. Do not edit the authority string alone.

### Priority C — Restaurant canonical order/kitchen integration
Trace existing order creation, local table/kitchen state and backend order/fulfillment transitions. Define the mapping from canonical order to KitchenTicket and the permitted state transitions. Preserve restaurant operations and offline recovery.

### Priority D — Recipe/preparation atomic consumption
Connect recipe and preparation UI to the existing atomic Inventory batch command. Define ingredient substitutions, waste, yield, partial preparation and cancellation/reversal semantics before implementation.

### Priority E — Cross-pack conformance
Run the targeted Agriculture, Restaurant and Inventory regressions on the exact candidate commit before runtime changes. Add actual UI-to-backend integration coverage where current tests assert only contract composition. Validate authorization, tenant/location isolation, duplicate/replay, partial failure, restart/offline recovery and audit lineage.

No migration, production data operation, destructive cleanup, runtime change or protected integrity-control modification is proposed by this audit.

## 7. Evidence record and limitations

Source files inspected at the stated baseline include:
- Agriculture: `pack.js`, `identity-bridge.js`, `farm-plot.js`, `inventory-contract.js`, `inventory-bridge.js`, `commerce-contract.js`, `procurement-bridge.js`, `warehouse-logistics-contract.js`;
- Restaurant: `pack.js`, `restaurant/tables.js`, `restaurant/kitchen.js`, `recipe-ingredient-bridge.js`, `inventory-consumption.js`, `kitchen-integration.js`, `commerce-inventory-contract.js`, and related order/payment contracts;
- `app/src/main.js` import/re-export paths;
- backend Restaurant recipe routes and Core Inventory/Commerce authorities;
- Agriculture and Restaurant Phase 13.2–13.8 and 13.11 regression sources.

Regression sources inspected (not executed in this audit) include Agriculture identity/farm-plot/inventory/commerce/procurement bridges, Agriculture↔Warehouse↔Logistics composition, Restaurant tables/kitchen/recipe/consumption/order-payment and cross-pack Inventory integration.

This audit does not claim:
- a complete Agriculture field-operations product or live harvest-to-commerce journey;
- a connected canonical Restaurant table/kitchen lifecycle;
- a live recipe/preparation/ingredient consumption journey;
- atomic runtime stock consumption through the batch API from a Restaurant UI;
- production operation or device verification.

---

**Governing conclusion:** Agriculture and Restaurant both contain valuable domain foundations and legacy/contract assets, but their current product activation differs. Agriculture's reviewed work is primarily domain and bridge foundation; Restaurant has real legacy Tables/Kitchen UI but incomplete canonical lifecycle wiring. Preserve their distinct domain semantics, reuse shared identity/catalog/inventory/commerce/payment/fulfillment authorities, and build the missing complete journeys rather than treating contracts or local UI state as finished product capability.
