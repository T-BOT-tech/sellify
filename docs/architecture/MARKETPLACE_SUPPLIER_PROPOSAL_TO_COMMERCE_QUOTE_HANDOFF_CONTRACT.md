# Marketplace Supplier Proposal → Commerce Quote Handoff Contract

Status: architecture contract for staged implementation; no runtime behavior changed.

## 1. Purpose

Define how a supplier response originating from the public Marketplace can, after explicit supplier action and buyer review, enter Sellify's existing canonical Commerce Quote lifecycle without creating a parallel quote engine or pretending that a buyer's manually recorded response is a supplier-issued offer.

This contract builds on:
- Marketplace-owned Requirement, Invitation and Proposal lifecycle.
- Supplier Network as authority for supplier participation, public profile, capability, qualification, trust and capacity evidence.
- Existing B2B Quote authority and its accepted commercial snapshots.
- Existing seller-side Commerce Order conversion from an already accepted B2B Quote.
- Existing buyer-side Purchase Order as a separate document.
- Shared Pricing evaluator and Catalog / Offering identities where applicable.

## 2. Non-negotiable authority boundaries

1. Marketplace Proposal is a supplier-authored response to a Marketplace Requirement. It is not a Commerce Quote, accepted offer, Procurement Award, Purchase Order or Commerce Order.
2. A buyer-entered local response note or downloaded comparison report is not a supplier-authored Proposal and cannot be converted automatically.
3. Commerce Quote remains the canonical commercial proposal and accepted-terms snapshot authority.
4. Pricing evaluates; Commerce preserves what was accepted. Never recalculate an accepted Quote from current Catalog, Offering or Pricing state.
5. Supplier Network capability, qualification, declared capacity and trust evidence do not imply availability, feasibility, reservation or commitment.
6. Procurement Demand → RFQ → Award → PO remains separate from public Marketplace Requirement → Invitation → Proposal → Commerce Quote.
7. Buyer-side Purchase Order remains distinct from seller-side Commerce Order.
8. Payment, Inventory, Booking, Fulfillment and Logistics remain separate authorities.

## 3. Preconditions for a canonical Quote handoff

A Proposal may be offered for Quote handoff only when all of the following are true:

- The Proposal is persisted by Marketplace and authored by an authenticated supplier-side actor authorized to act for the relevant seller participation.
- The Proposal has an immutable, versioned snapshot of the supplier's submitted commercial terms and provenance.
- The seller has an established canonical organization/tenant context. Independent sellers are not forced to create a Workspace merely to appear in Marketplace; however, a seller-side Quote cannot be created until a valid seller commercial authority exists.
- The seller-side actor explicitly initiates Quote creation. Marketplace cannot silently manufacture a Quote on the seller's behalf.
- The buyer is represented by a valid customer record in the seller's organization, or a separately approved, explicit customer-claim/provisioning workflow establishes that relationship. Never auto-link by email, phone, name, device, Telegram or matching text.
- Each Proposal line can be mapped to a canonical Catalog Product/Service or an explicitly supported external-offer snapshot contract. Do not fabricate Catalog records for independent sellers or force external offers into a tenant Catalog.
- Currency, quantity, unit precision, taxes, fees, included costs, validity and other required commercial terms are explicit or explicitly marked unknown.
- Pricing is evaluated by the existing trusted server-side Pricing evaluator where applicable. Buyer-entered prices or browser calculations are never authoritative.
- The seller confirms the final Quote snapshot before it is sent to the buyer.

If any precondition is absent, retain the Marketplace Proposal and its status; do not create a partial or misleading Commerce Quote.

## 4. Handoff lifecycle

1. Supplier submits a versioned Marketplace Proposal.
2. Buyer reviews and compares proposals. Comparison is descriptive and evidence-aware; it does not accept, award or commit.
3. Buyer selects a Proposal for further negotiation. Selection is not acceptance and does not create a Quote or Order.
4. Marketplace requests a seller-controlled Quote handoff. It supplies the immutable Proposal version and source lineage to the seller's authorized workflow.
5. Seller reviews mappings, customer relationship, price provenance and terms, then explicitly creates a canonical Commerce Quote through the existing Quote service.
6. The Quote stores source lineage: Marketplace Requirement ID, Invitation ID, Proposal ID and Proposal version, without making Marketplace the Quote authority.
7. Seller sends the Quote through existing Quote lifecycle. Buyer acceptance follows the existing authorized Quote transition and acceptance-evidence contract.
8. Only after Quote acceptance may the existing accepted-Quote-to-seller-Commerce-Order conversion be invoked, with its idempotency, audit, immutable snapshot and unpaid-payment-shell semantics.
9. Buyer-side Purchase Order, Payment, Inventory, Booking, Fulfillment and Logistics are not created implicitly by Proposal selection or Quote acceptance.

## 5. Source lineage and correction

- Proposal versions are immutable. Corrections create a new Proposal version with actor and timestamp.
- Quote source lineage points to the exact Proposal version used.
- If the supplier revises the Proposal before Quote creation, the seller must review the newer version explicitly.
- Once the Quote is created, its accepted commercial snapshot must not change when the Proposal is edited or superseded.
- A Quote revision, if supported by the existing Quote lifecycle, is a new Quote version/document under the existing rules—not a mutation of an accepted snapshot.
- Buyer-local response correction history remains private device-local evidence and must never be represented as Marketplace Proposal revision history.

## 6. Idempotency, concurrency and audit

- Seller-side Quote creation must use the existing Quote command idempotency and transaction patterns.
- Bind any handoff request to seller organization, Marketplace Proposal ID, exact Proposal version and canonical request hash.
- Same-key/same-payload replay returns the same Quote; same key with changed payload conflicts.
- Prevent duplicate active handoff/Quote creation for the same Proposal version unless an explicit new commercial revision is allowed by Quote lifecycle.
- Recheck seller participation, actor authorization, Proposal version and buyer-customer relationship inside the transaction.
- Audit supplier actor, seller organization, buyer customer, source Requirement/Invitation/Proposal/version, resulting Quote ID, price evaluation provenance and outcome.
- Do not log private buyer notes, device-local shortlist data, private comparison reports or unrelated supplier responses.

## 7. Public Marketplace and independent seller behavior

- Public browsing and supplier discovery remain account-free by default.
- Public supplier projection remains limited to explicitly PUBLIC fields.
- Public capacity remains declared evidence, never confirmed supply.
- Independent sellers can continue to receive a buyer-controlled inquiry/Proposal request without a Sellify tenant. They may respond through an approved external channel; such responses remain external/unverified until an explicit verified supplier participation workflow exists.
- No email/phone/name/device/Telegram auto-linking or silent account creation.
- Do not bypass Supplier Network tenant authorization to make private supplier data public.

## 8. Offline and failure semantics

- Offline Proposal drafts are provisional and device-local until server acceptance is confirmed.
- Unknown network outcomes remain unknown until idempotent reconciliation.
- Never display a locally queued or buyer-entered response as a persisted supplier Proposal or Quote.
- If seller authorization, customer mapping, Catalog mapping, Pricing evaluation or Quote persistence fails, retain the Proposal and show the precise unresolved handoff condition. Do not create an Order or operational side effect.

## 9. Required regression coverage

- Buyer local response cannot invoke canonical Quote creation.
- Only supplier-authored, persisted, authorized Proposal versions can request seller Quote handoff.
- Seller actor and organization authorization, buyer customer mapping and tenant isolation.
- Independent seller without tenant remains discoverable/respondable without fabricated Workspace/Catalog identity.
- No auto-link by email, phone, name, device or Telegram.
- Proposal version immutability and exact Quote source lineage.
- Changed Proposal version requires explicit seller review.
- Shared Pricing evaluator is used; client-entered totals are not trusted.
- Quote idempotency replay/conflict and concurrent duplicate prevention.
- Existing Quote acceptance and accepted-Quote-to-Commerce-Order behavior remain unchanged.
- No Proposal selection side effects on Procurement Award/PO, Commerce Order, Payment, Inventory, Booking, Fulfillment or Logistics.
- No leakage of buyer-private local notes, shortlists, comparison reports or correction history.
- Public Supplier Network visibility filters remain exact PUBLIC allowlists.

## 10. Explicitly out of scope

- New Quote engine, pricing engine, Catalog authority, supplier identity provider or workflow orchestrator.
- Automatic buyer/seller identity linking or authentication changes.
- Forced Workspace onboarding for independent sellers.
- Automatic Proposal acceptance, Procurement award, PO creation, Order creation, payment capture, stock reservation, booking or fulfillment.
- AI/agent runtime.
- Production migration, deployment or live provider integration.
