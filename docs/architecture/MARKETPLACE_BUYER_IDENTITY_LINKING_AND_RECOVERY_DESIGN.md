# Marketplace Buyer Identity Linking and Recovery

## Status

**Architecture proposal — not implemented and not an authorization to change production identity behavior.**

This document follows the channel-neutral guest buyer principal in PR #441 and cross-tab session coordination in PR #443. It defines a safe direction for verified buyer account continuity while leaving authentication-provider selection and the final account model as explicit review decisions.

## 1. Source-backed current state (Wave 0)

Reviewed source baseline: PR #441 head `724b57beb25b1412e2428291c8f1eda763c17172`.

| Area | Current source | Finding |
|---|---|---|
| Buyer schema | `backend/lib/store-sqlite.js`, migration 105, around lines 4205–4230 | `marketplace_buyer_principals` and `marketplace_buyer_sessions`; principal lifecycle only; nullable `marketplace_orders.buyer_principal_id`. |
| Buyer session lifecycle | `backend/lib/store-sqlite.js`, `createMarketplaceBuyerSession`, `authenticateMarketplaceBuyerSession`, `revokeMarketplaceBuyerSession` (around lines 15981–16022) | Random opaque token; SHA-256 token hash persisted; expiry and revocation checked. No buyer-account link is represented. |
| Buyer order activity | `backend/lib/store-sqlite.js`, `listMarketplaceBuyerOrders` (around line 16023) | Orders are selected by the guest buyer principal reference and projected with seller organization names. |
| Public buyer API | `backend/server.js`, `handleMarketplaceBuyerSession`, `handleMarketplaceBuyerSessionRevoke`, `handleMarketplaceBuyerOrders` (around lines 3129–3166) | Session endpoints authenticate the guest token only; My Activity accepts no client-supplied buyer ID. |
| Checkout identity | `backend/server.js`, `handleMarketplaceCheckout` (around line 3167) | Distinguishes tenant bearer session, Marketplace guest session and verified Telegram context; conflicting guest/Telegram contexts are rejected. |
| Existing users | `backend/lib/store-sqlite.js`, migrations 2 and `getOrCreateUserByTelegram` (around lines 482–510 and 16049+) | Existing `users` include a Telegram identifier; memberships and device sessions are tenant-scoped. This is not a general public buyer-account contract. |
| Tenant session | `backend/lib/store-sqlite.js`, `createSession` and `authenticateSessionToken` (around lines 16444–16479+) | Requires active user membership in a tenant; authorization context is organization/tenant-scoped. It must not be treated as proof of a public buyer account. |
| Buyer UI boundary | `app/index.html`, Marketplace buyer activity panel; `docs/architecture/MARKETPLACE_CHANNEL_NEUTRAL_BUYER_PRINCIPAL.md` | Explicitly states verified account linking and cross-device recovery are not available; tracking tokens remain independent. |

No buyer-person account, guest-to-account relationship, generic verified-contact ownership record or Sellify `identity_links` table was found in the reviewed schema/source slice. This is a bounded source finding, not a claim that no identity-related capability exists anywhere in the repository or connected services.

### Current authority boundaries

- Marketplace guest principal is the authority for the current guest session and its attached order references.
- Tenant user/device session is an authority for a user acting within a tenant; it is not automatically a Marketplace buyer identity.
- Telegram identity is a channel adapter identity, not the canonical buyer-person identity.
- MarketplaceOrder remains the order authority; Payment, Settlement, Fulfillment and tracking retain their existing authorities.
- A verified email/phone check proves control of a contact at a point in time; it does not prove ownership of every guest principal that happens to use the same contact.

## 2. Proposed target model

The following is a proposed model for review, not a schema commitment.

### 2.1 Stable buyer-person account

Introduce a stable internal Sellify buyer-person/account identifier (name to be finalized, e.g. `marketplace_buyer_accounts.id`). It represents a person or explicitly governed buyer account in the public Marketplace/Buyer Workspace.

Keep this identifier separate from:
- tenant `users` and `memberships`;
- seller, supplier and partner organizations;
- Telegram IDs and other channel identifiers;
- email addresses, phone numbers and other mutable contact data;
- external authentication-provider subjects.

If authentication is delegated to OIDC, map an external identity using the immutable pair `(issuer, subject)` to the internal buyer-account ID. Never use email as the identity key. The account and authorization model remains Sellify-owned even if authentication is delegated.

### 2.2 Guest principal remains immutable

Keep each existing `marketplace_buyer_principals.id` stable. Do not merge guest principal rows when a buyer links an account.

A future relationship table could associate multiple independently proven guest principals with one buyer account, while enforcing that a guest principal cannot be actively linked to multiple accounts. Exact cardinality, unlink semantics and account-closure behavior require review.

Historical `marketplace_orders.buyer_principal_id` values should remain unchanged. Buyer Activity can project orders through an authorized account-to-principal relationship without rewriting order history or creating a second order store.

### 2.3 Verified contact ownership

Use a distinct contact-ownership record with:
- normalized contact value protected at rest and in logs;
- purpose and channel (e.g. email verification, phone verification, recovery);
- verification state and timestamp;
- challenge ID, expiry, bounded attempts and single-use consumption;
- abuse/rate-limit metadata that avoids unnecessary raw PII;
- audit references and revocation/change history.

A contact may be shared, recycled or controlled by an organization/family. Therefore, contact verification alone must not auto-link guest principals or authorize transfer of existing orders.

### 2.4 Explicit guest-to-account linking

Require both proofs in one controlled linking ceremony:
1. a currently valid guest buyer session proving control of the guest principal;
2. an authenticated buyer account session proving control of the target account, with recent authentication/step-up when risk requires it;
3. clear user consent describing which guest order activity becomes visible to the account;
4. a transactional, idempotent link operation with an audit event.

The server derives both identities from credentials. It must not accept a buyer principal ID or account ID from the browser as proof. Conflicting or already-linked states fail closed and require an explicit recovery/support path; never silently reassign.

### 2.5 Recovery and session lifecycle

Recovery authenticates the buyer account through its configured identity authority and verified recovery factors. It must not recover a lost guest principal solely by matching a contact string. Once a guest principal has been explicitly linked, the buyer account may regain access to that linked activity on another device.

After linking or recovery:
- issue fresh device/browser sessions;
- provide explicit session listing/revocation;
- rotate or revoke the guest session according to reviewed policy;
- preserve outstanding checkout intents and resolve ambiguous outcomes before credential destruction;
- retain per-order tracking credentials as an independent order-level access mechanism.

## 3. Authentication and OTP authority decision

**Open decision:** choose the buyer-account authentication authority before implementation.

Options to evaluate:
1. Sellify-managed buyer accounts and sessions;
2. delegated OIDC authentication with a Sellify internal buyer-account mapping by `issuer + subject`;
3. staged approach: guest continuity now, external OIDC buyer-account capability later.

Do not reuse tenant membership sessions as a shortcut.

An external OTP/delivery engine may be considered as a transport or challenge-verification adapter only after its API contract, threat model, data handling, failure behavior and service authorization are reviewed. It must not become a second Sellify buyer-account authority. Sellify must own the mapping from verified contact proof to its internal buyer account and the authorization decision to link a guest principal.

## 4. State transitions

### Guest principal linking

`UNLINKED_GUEST → LINK_REQUESTED → PROOF_VALIDATED → LINKED`

Failure/expiry returns to `UNLINKED_GUEST`; it does not mutate ownership. An already-linked guest principal cannot be silently linked to another account.

### Contact ownership

`UNVERIFIED → CHALLENGE_ISSUED → VERIFIED`

Expired, exhausted, replayed or revoked challenges cannot transition to VERIFIED. Changing a contact creates a new verification lifecycle; it does not retroactively establish ownership of historical orders.

### Account recovery

`RECOVERY_REQUESTED → FACTOR_CHALLENGE → ACCOUNT_SESSION_ISSUED`

Responses must not reveal whether an account/contact exists. Recovery must not reveal or transfer guest order history unless the account already has an authorized link to the relevant principal.

## 5. Threat model and required controls

| Threat | Required control |
|---|---|
| Account/contact enumeration | Uniform public response shape, timing-aware handling and rate limits; no “account exists” disclosure. |
| OTP brute force/replay | Purpose-bound challenge, expiry, bounded attempts, one-time atomic consume, contact/IP/principal/device throttles. |
| Guest principal theft | Require valid guest credential at link time; explicit consent; session rotation/revocation; XSS/storage threat mitigations. |
| Account takeover | Strong authentication, recent-auth/step-up for linking and recovery, session revocation and notification. |
| Email/phone collision or recycling | Never auto-merge on contact equality; explicit dual proof. |
| Concurrent linking | Transactional uniqueness constraints, idempotency keys and compare-and-set state transitions. |
| Lost response/unknown outcome | Idempotent replay returns the original result; never create duplicate links or silently clear pending state. |
| Cross-tenant privilege escalation | Buyer-account capabilities remain separate from tenant membership/roles; authorize each domain action independently. |
| Historical order leakage | Resolve buyer activity through server-authorized principal links; never accept client-supplied account/principal filters as authority. |
| Support/social-engineering takeover | Defined evidence threshold, audit trail, delay/notification for sensitive recovery, and escalation policy. |

## 6. API and data design gates

Before migrations or endpoint code, decide:
- buyer-account lifecycle and uniqueness;
- external identity-link schema and issuer allow-list/validation;
- contact normalization, encryption/HMAC indexing and retention;
- guest-principal/account link cardinality and unlink behavior;
- link ceremony, account session and step-up contract;
- contact challenge provider interface and provider outage semantics;
- idempotency, concurrency, replay and transactional order projection;
- privacy, consent, audit and account deletion/retention requirements.

Potential API shapes (illustrative only; not contracts):
- `POST /api/marketplace/buyer/link-intents`
- `POST /api/marketplace/buyer/link-intents/:id/confirm`
- `POST /api/marketplace/buyer/recovery`
- `POST /api/marketplace/buyer/recovery/confirm`
- `GET /api/marketplace/buyer/account`
- `GET /api/marketplace/buyer/sessions`
- `POST /api/marketplace/buyer/sessions/:id/revoke`

Every operation must resolve identity from authenticated server-side sessions, never request-body identity IDs.

## 7. Regression and release gates

Required automated and integration tests:
- one guest principal can link once; second concurrent link attempt cannot transfer it;
- two independently controlled guest principals can be linked to the same account only through separate explicit ceremonies;
- matching email/phone without guest-session proof never links;
- guest-session proof without target-account authentication never links;
- invalid, expired, replayed and exhausted contact challenges fail closed;
- account/contact existence cannot be enumerated;
- challenge and linking throttles work across IP/contact/principal dimensions;
- replayed idempotency key returns the original link outcome;
- cross-account My Activity isolation remains enforced;
- guest and linked orders remain visible only to authorized identities;
- seller, supplier, partner and tenant privileges are not granted by buyer linking;
- order, payment, settlement, fulfillment and tracking records remain unchanged;
- session revocation, account closure and recovery preserve pending checkout safety;
- existing buyer-principal, checkout, payment/fulfillment, channel adapter and full baseline regressions remain green.

Release only after architecture review, migration rollback/recovery plan, threat-model sign-off, exact-head CI and staging verification. No production migration or deployment is included in this design stage.

## 8. Open decisions for review

1. Should the first buyer-account release use Sellify-managed auth or a delegated OIDC provider?
2. Is the buyer account strictly an individual person, or must the model also support shared/family and delegated business buying while retaining individual accountability?
3. Which recovery factors are acceptable in the first market(s), and what proof/notification is required for account takeover recovery?
4. Should linked guest principals remain separately visible/revocable to the buyer, and what are the rules for unlinking after orders, disputes or payment obligations exist?
5. Can the existing Agro-Link delivery engine serve as an OTP adapter under a strict Sellify-owned verification and buyer-account boundary?

Until these decisions are approved, keep the current guest principal/session contract stable and continue building other independent Marketplace and Buyer Workspace capabilities without pretending cross-device identity recovery exists.
