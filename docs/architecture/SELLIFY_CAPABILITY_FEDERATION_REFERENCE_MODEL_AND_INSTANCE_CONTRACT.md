# Sellify — Capability Federation Reference Model and Instance Contract

**Document type:** Architecture companion and implementation-design reference  
**Version:** 0.1  
**Status:** Proposed design for review; not an implementation specification or certification  
**Parent architecture:** `SELLIFY_2033_EXPANDED_ARCHITECTURE_AND_CAPABILITY_FEDERATION_BLUEPRINT.md`  
**Applies to:** Native Sellify capabilities, coordinated multi-party outcomes, external systems/providers and enabled ecosystem capabilities

---

## 1. Purpose

The 2033 blueprint establishes that Sellify may OWN, COORDINATE, INTEGRATE or ENABLE capabilities at the capability-instance and business-context level. This companion makes that principle operational.

It defines:
- a minimum capability-instance declaration;
- rules for record authority, commands, events and lifecycle;
- repeatable federation patterns;
- worked examples for Inventory, Logistics/Fulfillment, Procurement and Payment boundaries;
- a reuse portfolio and a practical decision procedure;
- staged adoption that does not require a universal registry, microservices or a new runtime.

This is a reference model. It does not assert that the current repository implements these contracts. It does not authorize production migrations, provider activation or changes to existing canonical records.

## 2. Foundational rules

1. **Authority is declared per record type and scope.** A capability name or provider connection does not establish authority by itself.
2. **One authoritative writer per record scope.** Multiple systems may hold replicas, observations or projections, but only the declared authority may make authoritative transitions for that record and scope.
3. **Responsibility modes are composable.** OWN, COORDINATE, INTEGRATE and ENABLE may coexist within one domain, but each instance and operation must have an unambiguous responsibility.
4. **Coordination is not ownership.** A coordinator can request, sequence, monitor and reconcile work without silently taking ownership of a participant's records or obligations.
5. **External events are evidence, not automatic truth.** Validate source, identity, scope, contract, freshness, sequence and permitted transition before changing Sellify-owned state.
6. **No implicit lifecycle coupling.** A successful event in one domain must not imply completion in another domain.
7. **Offline intent is provisional.** Local preparation, queued commands and locally observed state do not become confirmed commitments until the responsible authority accepts them.
8. **Reuse preserves semantics.** Share primitives and stable patterns; retain separate domain records and policies where meanings differ.
9. **Fail visibly and recoverably.** Unknown, delayed, duplicated, partial and contradictory outcomes must remain distinguishable.
10. **Do not build a platform ahead of evidence.** Implement the smallest explicit contract needed by a real capability instance; generalize after repeated use demonstrates stable common requirements.

## 3. Capability-instance model

A capability instance is a configured realization of a business capability for a defined participant, resource and context. It is not necessarily a separately deployed service.

Examples:
- Sellify Inventory for Organization A at Location 1;
- ERP Inventory for Organization A at Location 2;
- Carrier X delivery execution for Order B;
- Sellify coordination of a multi-carrier delivery for Shipment C;
- a partner's booking capability enabled for a defined service territory.

### 3.1 Minimum declaration

Every material instance should be describable using the following fields. The first implementation may store these across existing configuration, integration and domain records rather than introduce one universal table.

| Field | Required meaning |
|---|---|
| `instance_id` | Stable identifier for this configured capability instance. |
| `capability_type` | Stable domain capability identifier, not a UI label. |
| `contract_id` / `contract_version` | Commands, queries, events, schemas and compatibility rules supported. |
| `responsibility_modes` | One or more of OWN, COORDINATE, INTEGRATE, ENABLE, with operation-level boundaries. |
| `participant_scope` | Organization, legal entity, business relationship and delegated actor scope. |
| `resource_scope` | Applicable locations, catalog items, stock pools, service territories, orders, assets or other resources. |
| `business_context` | The transaction, project, channel, market or operating context in which the instance applies. |
| `authority_map` | Authoritative system and record owner for each record type and scope. |
| `permitted_operations` | Allowed commands, queries, event subscriptions and data-sharing purposes. |
| `authorization_policy` | Actor, role, delegation, consent and policy checks required for each operation. |
| `lifecycle_contract` | Valid states, transitions, preconditions and responsible decision-maker. |
| `consistency_policy` | Freshness, ordering, concurrency, idempotency and confirmation requirements. |
| `evidence_policy` | Required provenance, source identity, timestamps, evidence types and retention. |
| `failure_policy` | Timeout, retry, duplicate, partial result, compensation, escalation and reconciliation behavior. |
| `dependency_set` | Required providers, capabilities, credentials, agreements and versions. |
| `status` | Proposed, configured, enabled, ready, degraded, suspended or retired; these states must not imply authorization. |
| `portability_policy` | Export, mapping, replacement and historical traceability expectations. |

Not every field needs a standalone database column. The declaration is a logical contract. Avoid duplicating facts already authoritatively held by Organization, Membership, Agreement, Integration or domain records.

### 3.2 Scope resolution

An operation must resolve to exactly one applicable authority for every authoritative record it intends to change.

A practical resolution order is:

1. identify the actor and verified business identity;
2. resolve organization/legal-entity and delegated authority;
3. identify the transaction, resource and operation;
4. resolve the capability instance whose declared scope covers that context;
5. resolve the authority for each affected record type;
6. verify contract version, readiness, authorization and policy;
7. execute or route the command;
8. record the outcome and evidence;
9. reconcile any asynchronous or external result.

If zero instances match, fail closed or route to an explicitly supported manual path. If multiple instances match with conflicting write authority, do not guess: reject as ambiguous and require configuration correction.

### 3.3 Authority map

Authority must be specific enough to answer:

- Which system may create this record?
- Which system may change its authoritative state?
- Which system may cancel, reverse or close it?
- Which system supplies observations or projections only?
- Which actor may authorize the action?
- What evidence is required to accept an external result?
- How are disagreements detected and resolved?

A system can be authoritative for one record type and merely an observer for another. Authority is not inherited automatically across a domain or provider connection.

### 3.4 Instance readiness is not business authorization

Keep these concepts separate:

- **Discovered:** the capability/provider is known.
- **Configured:** required settings and contract mapping exist.
- **Enabled:** an administrator permits its use in a defined scope.
- **Ready:** dependencies and health checks satisfy operational criteria.
- **Authorized:** this actor may perform this operation in this context.
- **Accepted:** the responsible authority accepted a particular command or result.
- **Operational:** the capability is currently functioning within measured service expectations.

A provider may be ready but not authorized for a given organization. A user may be authorized but a provider may be degraded. Neither condition alone proves a business commitment.

## 4. Contract surface

Use explicit, versioned contracts. The following are logical interaction categories, not a mandate to expose every category as a public API.

### 4.1 Commands

A command expresses intent to an authority or coordinator. It should include:
- command identifier and idempotency key;
- actor and delegated authority context;
- organization and resource scope;
- target record or business context;
- expected version or precondition where concurrency matters;
- requested operation and typed payload;
- correlation and causation identifiers.

A command response should distinguish:
- rejected before acceptance;
- accepted for processing;
- completed synchronously;
- pending external confirmation;
- partially completed;
- outcome unknown and requiring reconciliation.

Do not return a generic success when the result is merely queued or acknowledged by an adapter.

### 4.2 Queries

Queries must declare whether data is:
- authoritative and current as of a stated point;
- a projection or cached view;
- an external observation with source and observed time;
- unavailable or stale beyond the allowed freshness window.

A query result must not make a projection look like an authoritative commitment.

### 4.3 Events

Events should carry:
- event identity and type/version;
- source capability instance and authoritative system;
- source record identity and scope;
- occurred-at and received-at timestamps;
- sequence/version where the source supports it;
- correlation/causation identifiers;
- provenance and verification status;
- payload and schema version.

Consumers must tolerate duplicate delivery, delayed delivery and out-of-order events. An event is not trusted merely because it arrived through an authenticated webhook.

### 4.4 Idempotency, concurrency and replay

- Idempotency keys are scoped to actor/tenant, operation and relevant business context.
- Repeating a command with the same key and same intent returns the same logical outcome.
- Reusing a key with materially different intent is rejected.
- Use optimistic version checks or domain-specific concurrency controls for contested records.
- Event replay must not repeat external side effects.
- Preserve the original command and evidence trail when a correction or compensation is needed; do not rewrite history to make a failed attempt disappear.

### 4.5 Failure and reconciliation

Represent at least:
- rejected;
- timed out before known acceptance;
- accepted but pending;
- completed;
- partially completed;
- failed;
- outcome unknown;
- compensation pending;
- reconciled;
- manually resolved.

A timeout does not prove that an external operation failed. Before retrying a non-idempotent external operation, query or reconcile its status using the provider's stable reference. Escalate contradictions rather than silently selecting whichever system responded last.

## 5. Federation patterns

### Pattern A — Native capability (OWN)

Sellify owns the capability's canonical records and lifecycle within a declared scope.

Use when:
- Sellify can provide the required business behavior and operational quality;
- the domain belongs within Sellify's Commerce OS boundary;
- record ownership and support responsibilities are clear.

Requirements:
- canonical domain model and invariants;
- explicit actor authorization;
- auditable lifecycle transitions;
- data export and recovery;
- no second internal module independently writing the same canonical record.

### Pattern B — External authority (INTEGRATE)

An external system remains authoritative for specified records or execution.

Use when:
- the participant already relies on a specialist or enterprise system;
- the external provider has the legal, operational or technical authority;
- replacing it would create unnecessary risk or friction.

Requirements:
- stable external identity mapping;
- explicit source-of-truth declaration per record type;
- versioned adapter contract;
- freshness and outage semantics;
- reconciliation and provider replacement path;
- no shadow write that pretends to update the external authority.

Sellify may retain its own related records (for example, an order or coordination record) without claiming ownership of the external system's stock, shipment or accounting record.

### Pattern C — Multi-party outcome (COORDINATE)

Sellify coordinates several participants or capabilities toward an outcome.

Use when:
- the outcome crosses organization or domain boundaries;
- no single participant owns the entire process;
- Sellify adds value through sequencing, visibility, handoffs, policy and exception handling.

Requirements:
- one coordinator for the declared coordination scope;
- each participant retains its own authoritative records and obligations;
- explicit acceptance and handoff boundaries;
- separate state for requested, accepted, executing, completed and disputed work;
- compensation and escalation paths for partial completion.

Coordination records are not substitutes for each participant's source records.

### Pattern D — Ecosystem participation (ENABLE)

Sellify makes a capability available to other apps, providers or partners through controlled contracts and distribution.

Use when:
- third parties need to publish, expose or consume a capability;
- Sellify can provide identity federation, discovery, contracts, policy, distribution or governance;
- the capability may be supplied by different providers.

Requirements:
- provider identity and accountable organization;
- declared capability and supported scope;
- explicit permissions and data-sharing purposes;
- conformance and compatibility checks;
- versioning, revocation, incident handling and portability;
- no implied business authority from listing, discovery or installation.

### Pattern E — Hybrid by scope

Different instances of the same capability use different patterns in different contexts.

Example: native Sellify Inventory at one location, an ERP as authority at another, and Sellify coordinating reservations across both. This is valid only when stock pools, location scopes, item identity, freshness and reservation authority are explicit. Never sum or merge balances without a defined reconciliation and allocation model.

## 6. Worked domain examples

### 6.1 Inventory: observation, reservation and movement remain distinct

**Possible instance arrangement**
- Location A: Sellify Inventory is authoritative for stock records and movements (OWN).
- Location B: an ERP is authoritative for stock records; Sellify integrates for read/command operations permitted by the ERP (INTEGRATE).
- Across a buyer order: Sellify coordinates availability checks and reservations across the two scopes (COORDINATE).

**Do not collapse these records**
- stock observation/balance;
- available-to-promise projection;
- reservation;
- allocation;
- stock movement;
- adjustment;
- fulfillment pick/pack evidence.

A balance is not a reservation. A reservation is not a stock movement. A provider's availability response is not a commitment unless the declared authority accepts the reservation.

**Critical rules**
- Every quantity has item identity, unit, location/stock-pool scope, measurement time and authority.
- Prevent double reservation with authority-side atomicity or a clearly bounded allocation protocol.
- If the external ERP is unavailable, show stale/unknown availability; do not silently fall back to an unverified local balance.
- Cross-location allocation requires an explicit policy and authority for each reservation.
- Corrections preserve movement history and provenance.

### 6.2 Logistics and Fulfillment: coordinate without inventing delivery truth

**Possible instance arrangement**
- Sellify owns the commercial order and its accepted snapshot.
- Sellify creates a fulfillment/coordination record for the declared order scope.
- A warehouse system owns pick/pack execution records.
- A carrier owns shipment tracking and delivery evidence.
- Sellify coordinates dispatch, handoffs, exceptions and buyer/seller visibility.

**Keep distinct**
- order acceptance;
- fulfillment obligation;
- pick/pack;
- dispatch;
- carrier shipment;
- delivery observation/proof;
- buyer receipt or acceptance;
- dispute/exception resolution.

A carrier event may prove a carrier-reported delivery observation. It does not automatically prove buyer acceptance, order completion, payment settlement or dispute closure.

**Critical rules**
- Preserve each provider's shipment reference and event provenance.
- Map provider statuses through a versioned adapter; never assume status names have identical semantics.
- Delayed or contradictory scans remain visible as uncertainty.
- A failed carrier handoff must not erase the accepted order or silently release unrelated inventory reservations.
- Completion of one fulfillment leg does not complete all legs of a multi-leg order.

### 6.3 Procurement and sourcing: preserve participant authority

**Possible instance arrangement**
- Sellify owns RFQ, supplier discovery, proposal exchange and the Sellify-side sourcing workflow where those capabilities are enabled.
- A buyer's ERP remains authoritative for internal requisitions, budget approval or purchase orders when configured as such.
- A supplier's system remains authoritative for its own acceptance and execution records.
- Sellify coordinates the cross-party sourcing and commitment journey.

**Keep distinct**
- request for sourcing;
- RFQ;
- supplier proposal;
- negotiated terms;
- buyer approval;
- accepted purchase order;
- supplier acknowledgement;
- delivery/receipt;
- invoice and payment.

A supplier proposal is not a purchase order. A buyer's internal approval is not a supplier commitment. A purchase order sent to a provider is not accepted until the required authority acknowledges it.

### 6.4 Payment and settlement: never infer financial completion

**Possible instance arrangement**
- Sellify owns its commercial order and payment-intent/coordination references.
- A licensed or contracted payment provider owns payment execution records such as authorization, capture, refund or payout where the provider is authoritative.
- Sellify records verified provider outcomes and coordinates the relationship to orders and settlement reporting.

**Keep distinct**
- payment intent;
- authorization;
- capture;
- refund;
- payout;
- settlement;
- reconciliation;
- accounting ledger entry.

A payment authorization is not capture. Capture is not payout. Payout is not settlement reconciliation. A webhook is evidence to verify, not permission to skip amount, currency, reference, status and signature checks.

Financial operations require provider-specific legal, regulatory, security and reconciliation validation before activation. This document does not authorize payment execution or custody.

## 7. Reuse and leverage portfolio

Reuse should be evaluated across layers. A shared asset is valuable when it reduces repeated work or improves consistency without creating false sameness.

| Reusable asset | Reuse across | Preserve as distinct |
|---|---|---|
| Party and organization identity references | Marketplace, Workspace, Seller, Supplier, Partner, embedded apps | Person identity, organization identity, legal entity and external provider identity |
| Membership, delegation and authorization primitives | All experiences and capability instances | Roles, scopes, legal authority and operation-specific policies |
| Catalog identity and classification | Product/service discovery, sourcing, orders and integrations | Catalog item vs SKU/variant/lot/serial; product vs service semantics |
| Offering composition primitives | Bundles, packages, service lines, subscriptions and composed propositions | Component identity, obligation and operational owner |
| Pricing evaluation infrastructure | Direct sale, quote, RFQ, wholesale and recurring commerce | Price result vs negotiated terms vs accepted commercial snapshot |
| Commercial acceptance and snapshot pattern | Orders, accepted quotes, purchase commitments and bookings where semantics fit | Quote, order, purchase order, booking and contract remain distinct records |
| Evidence envelope and provenance | Verification, delivery evidence, disputes, quality and compliance | Evidence type, claim, issuer, scope, legal meaning and retention |
| Idempotency and command envelope | APIs, adapters, offline sync and background jobs | Domain-specific command semantics and authorization |
| Event envelope and delivery infrastructure | Cross-domain and provider integrations | Event meaning, authority and lifecycle transition rules |
| Adapter/conformance test harness | ERP, payment, carrier, identity and partner integrations | Provider-specific semantics, credentials, limits and failure behavior |
| Localization primitives | All experiences and commercial domains | Jurisdiction-specific tax, legal and trade rules |
| Observability and recovery patterns | All critical capabilities | Domain-specific service objectives and escalation owners |
| Journey composition patterns | Buyer, seller, supplier and partner journeys | Participant-specific information architecture and permissions |
| Notification delivery infrastructure | All journeys and channels | Purpose, recipient, consent, content and urgency policy |

### 7.1 High-leverage shared foundations

Prioritize shared foundations when multiple real journeys depend on them:
- identity context and organization/party references;
- authorization and scoped delegation;
- audit, provenance and evidence envelopes;
- stable identifiers and external reference mapping;
- command idempotency and concurrency primitives;
- event delivery, correlation and replay safety;
- integration adapters and conformance tests;
- localization and measurement/unit primitives;
- observability, exception handling and reconciliation;
- accessibility, design tokens and reusable interaction components.

These are candidate shared foundations, not a requirement to create a separate service for each. Reuse existing suitable implementations where they meet the contract.

### 7.2 Reuse anti-patterns

Do not:
- create one universal `status` field for unrelated lifecycles;
- use one generic `transaction` record for quote, order, booking, payment and settlement;
- combine stock balance, reservation and movement into one quantity record;
- use a provider's external ID as Sellify's canonical identity;
- make every experience share the same screen or workflow;
- treat all evidence as interchangeable attachments;
- allow an adapter to become a second authority;
- use one global permission where scoped delegation is required;
- create a universal workflow engine before concrete workflows prove the common contract;
- duplicate a shared capability in a channel-specific backend for convenience.

## 8. Decision procedure: reuse, compose, configure, extend or separate

For each candidate:

1. **Name the business outcome.** What user or participant outcome is required?
2. **Compare semantics.** Are the records, obligations and lifecycle genuinely the same?
3. **Identify authority.** Who owns each record and transition in each context?
4. **Map variation.** Can legitimate differences be expressed safely through configuration?
5. **Test isolation.** Can permissions, tenant boundaries, data sharing and evidence scope remain correct?
6. **Assess economics.** Does sharing reduce total implementation and operating cost without coupling releases or teams?
7. **Check evolution.** Can the contract evolve with compatibility and a retirement path?
8. **Choose deliberately:**
   - **REUSE** an existing asset unchanged when fit is demonstrated;
   - **COMPOSE** multiple stable capabilities into a new journey;
   - **CONFIGURE** a shared capability for bounded variation;
   - **EXTEND** through a versioned contract when new behavior is a real extension;
   - **SEPARATE** models or implementations when semantics, authority, lifecycle or risk differ;
   - **REPLACE / REMOVE** when the existing asset is unfit or harmful;
   - **BUILD** when the required capability is absent.
9. Record evidence, trade-offs, owner, supported scope and verification criteria.

A separate implementation can still reuse shared primitives, contracts and conformance tests. Separation does not require duplication of every layer.

## 9. Adoption sequence

### Step 1 — Declare before generalizing
For new or materially changed integrations/capabilities, document the authority map, scope, operations, lifecycle and failure behavior in the smallest useful form.

### Step 2 — Apply to high-risk boundaries
Prioritize Inventory reservations, external fulfillment/carrier events, purchase commitments and payment-provider outcomes. These boundaries can create costly false commitments if authority is unclear.

### Step 3 — Reassess existing assets
Compare current repository modules and records with the reference model. Assign KEEP, ADAPT, REPLACE, REMOVE, QUARANTINE or BUILD only after inspecting current main, migrations, callers, tests, active PRs and runtime evidence.

### Step 4 — Reuse proven primitives
Identify actual duplicated identity, authorization, idempotency, evidence, adapter and recovery behavior. Consolidate only where semantic and authority fit are demonstrated.

### Step 5 — Generalize from repeated use
When multiple capability instances demonstrate stable common requirements, extract a versioned contract and conformance suite. Avoid a generic registry or orchestration runtime until multiple real use cases justify it.

### Step 6 — Validate end-to-end outcomes
Test not only component behavior but cross-domain invariants: no duplicate authority, no false commitment, correct participant isolation, recoverable partial failure, traceable evidence and consistent channel outcomes.

## 10. Minimum conformance checklist

A capability instance is not ready for production use until the applicable checks are answered:

- [ ] Business purpose and participant value are explicit.
- [ ] Instance scope is unambiguous.
- [ ] Responsibility mode is declared per operation where needed.
- [ ] Authority is declared per record type and scope.
- [ ] No conflicting authoritative writers exist.
- [ ] Actor identity, delegation and authorization are enforced.
- [ ] Contract and schema versions are known.
- [ ] Lifecycle transitions and preconditions are explicit.
- [ ] Idempotency, concurrency and replay behavior are tested.
- [ ] External observations have provenance and freshness rules.
- [ ] Timeout, partial outcome and unknown outcome are represented honestly.
- [ ] Reconciliation, escalation and manual recovery are defined.
- [ ] Data sharing and tenant/participant isolation are tested.
- [ ] Export, provider replacement and retirement are considered.
- [ ] Operational ownership and service expectations are assigned.
- [ ] Tests cover negative, duplicate, delayed and contradictory scenarios.
- [ ] Deployment and production operation are verified separately from source correctness.

A checklist result is evidence only for the exact scope and version tested. It does not certify unrelated capability instances.

## 11. Open decisions requiring evidence

1. Which existing Sellify records already provide a trustworthy capability-instance or integration configuration?
2. What current Inventory authority boundaries exist by organization, location, item and reservation?
3. Which fulfillment/carrier events are currently accepted, and what evidence validates them?
4. Where do existing sourcing and purchase-order records end and external ERP authority begin?
5. Which payment records are Sellify coordination records versus provider-authoritative execution records?
6. Which shared primitives already exist and are safe to reuse?
7. Which current integrations need a conformance suite first?
8. What is the smallest viable declaration format using current architecture without creating a new universal registry?

These questions must be answered from current source, migration, tests, active work and runtime evidence. Historical plans and passing tests alone are insufficient.

---

**Governing summary:** A capability is federated safely when its instance, context, authority, permitted operations, lifecycle, evidence and recovery behavior are explicit. Sellify can own some capabilities, coordinate others, integrate with external authorities and enable ecosystem providers—sometimes within the same domain—without pretending those responsibilities are interchangeable. Reuse shared foundations and stable contracts; preserve distinct business truths.
