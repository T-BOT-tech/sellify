# Platform Operator Access — Identity, Session and Authorization Design

**Status:** Architecture proposal for review  
**Issue:** #452  
**Scope:** Network Operations identity and authorization prerequisite for Marketplace participation review and Listing moderation  
**Baseline:** Current `main` at `a50af24f057047a0fdc3a9e5e507fd708d39b7da`, plus source verification recorded in Issue #452  
**Runtime status:** No runtime, schema, authentication-provider, or production changes are made by this document.

## 1. Executive decision

Sellify needs a platform-scoped operator access boundary. The existing tenant session and authorization model must not be stretched into a global administrator shortcut.

This proposal recommends:

1. Retain `users` as the canonical internal person identity.
2. Authenticate platform operators through an explicitly selected, trusted OIDC identity authority. Do not choose an issuer implicitly from another project or environment.
3. Resolve the verified OIDC `(issuer, subject)` pair to an internal Sellify user through a dedicated identity-link record. Email is an attribute, never a stable identity key.
4. Issue a short-lived, revocable platform session that has no tenant `chat_id`, organization, location, or inherited tenant role.
5. Store platform grants separately from `memberships` and `membership_roles`, with narrow permission keys and explicit grant/revocation provenance.
6. Extend the existing central authorization decision boundary to evaluate a platform scope. Do not add a parallel authorization engine or grant platform power through tenant roles.
7. Deny all review/moderation actions until a verified operator identity, active platform session, active grant and separation-of-duties checks all pass.

This is a proposal, not an implementation approval. Identity-provider selection, operator provisioning, recovery and step-up requirements require explicit architecture approval before runtime work.

## 2. Verified current-state facts

The following facts were checked against current source, not inferred from the target architecture:

- `backend/lib/store-sqlite.js` migration 2 creates canonical `users`, tenant `memberships`, `devices` and `sessions`. A device is tenant-bound and references both a user and a tenant; a session references a device.
- `createSession({ userId, chatId, ... })` requires an active membership for that exact user and tenant before creating a device and session.
- `authenticateSessionToken(token)` resolves session identity and tenant context through session → device → membership. This is a tenant session, not a platform session.
- `membership_roles` are attached to tenant memberships; they are not a platform-global grant authority.
- `backend/lib/authorization.js` exposes the central `authorize(actor, organization, location, resource, action)` policy. It is organization-contextual and rejects mismatched or missing organization context for organization-scoped decisions.
- The existing `owner` role has wildcard permissions inside the tenant policy. It must not be interpreted as a platform-wide role.
- `backend/server.js` session guards use `authenticateSessionToken`. The inspected current authentication path does not establish a general OIDC/JWKS bearer-validation implementation.
- The current backend package describes a zero-external-dependency backend and Node >=24. Adding an OIDC verifier is an explicit dependency and maintenance decision.

These facts mean a platform operator cannot safely be represented by a seller-tenant owner, manager, contextual role, or a client-supplied user identifier.

## 3. Goals and non-goals

### Goals

- Permit a platform reviewer to operate without membership in any seller tenant.
- Reuse canonical internal user identity when a verified mapping exists.
- Separate platform grants from tenant memberships and buyer/seller participation.
- Make grants narrow, revocable, auditable and independently testable.
- Keep the central authorization module as the policy decision point.
- Prevent a seller organization from reviewing its own participation or Listings.
- Provide a reusable foundation for future platform governance: onboarding, evidence/trust moderation, disputes, channel participation, quality operations and risk escalation.

### Non-goals

- Do not replace tenant authentication or tenant authorization.
- Do not create a second user/account directory.
- Do not treat Supplier Network qualification roles as Marketplace reviewer roles.
- Do not let an environment variable, request header, request body, Telegram identity or email address assert platform privilege.
- Do not implement Marketplace moderation or publication in this design-only change.
- Do not make an OIDC provider decision on the basis of another product's test configuration.
- Do not add a broad `platform_admin` wildcard role.

## 4. Identity and trust model

### 4.1 Canonical internal user

The existing Sellify `users.id` remains the internal actor identifier for audit and authorization. Platform access must not create a second user identity.

An external identity mapping, if OIDC is selected, should be unique on normalized issuer plus subject:

- `issuer`: exact trusted issuer identifier after strict normalization.
- `subject`: exact case-sensitive OIDC subject.
- `user_id`: foreign key to canonical `users.id`.
- `created_at`, `created_by`, `verified_at`, `revoked_at`, and mapping provenance.

Do not key identity by email, phone, display name, Telegram ID or organization. Do not automatically merge existing users based on matching contact details. Identity linking must require an authenticated, explicit, audited process.

### 4.2 OIDC provider decision gate

Before implementation, approve one provider/issuer for Sellify platform operators. Record:

- issuer URL and ownership/governance;
- expected audience/client ID and permitted signing algorithms;
- JWKS retrieval, cache and key-rotation behavior;
- operator enrollment, deprovisioning and recovery;
- MFA/step-up support and required assurance for sensitive actions;
- logout/session revocation semantics;
- availability, incident response and lockout recovery;
- data processing, retention and operational cost.

No provider is selected by this proposal. Existing Logto, Zitadel or Agro-Link work in another project is not evidence that Sellify has adopted that provider as its identity authority. Agro-Link OTP delivery, if ever integrated, is a verification/delivery adapter only; it does not become the identity authority.

### 4.3 Token validation requirements

If OIDC is approved, the server must validate the token using a maintained verifier and a pinned trust configuration:

- cryptographic signature against keys from the configured issuer's JWKS;
- exact issuer;
- expected audience and, where applicable, authorized party/client;
- allowed algorithm from a strict allowlist;
- expiry and not-before;
- nonce/state for interactive authorization-code flows;
- PKCE for public clients;
- key rotation and bounded JWKS caching;
- replay protections and appropriate token-type checks.

Reject unsigned tokens, arbitrary issuer/JWKS URLs supplied by callers, unsupported algorithms, wrong audience, expired tokens and untrusted claims. Never accept client-provided roles or permissions.

### 4.4 Provisioning and recovery

Platform operator provisioning must be explicit and controlled. Initial bootstrap should be a one-time, audited administrative operation with documented custody and recovery; it must not become a permanent environment allowlist.

Grant assignment and identity-link creation should be separate actions. Removing a user from the external identity provider must not be the only way to revoke Sellify access: Sellify must be able to revoke identity links, platform sessions and platform grants locally.

Recovery must not rely on email-only account matching. A lost identity-provider account requires a controlled proofing and approval process with audit evidence.

## 5. Platform session model

Create a distinct platform session authority or a carefully generalized session abstraction only after proving backward compatibility. The preferred first implementation is a separate platform session record because current tenant sessions are structurally tenant-bound.

A platform session should contain:

- opaque random bearer token returned once to the client;
- only a cryptographic hash of the token at rest;
- canonical `user_id`;
- authenticated identity-link reference and issuer/subject provenance;
- created, last-used, expires and revoked timestamps;
- authentication time and assurance/step-up metadata;
- optional device/session label and security metadata, minimized for privacy.

It must not contain a seller `chat_id`, tenant role, organization, location or implied seller access. Every request resolves the session server-side and rechecks revocation and relevant grant state. Use short session TTLs, idle limits, rotation after authentication/step-up, explicit logout/revocation and global per-user revocation capability.

A platform session must never be accepted by a tenant route as a tenant session, and a tenant session must never be accepted as a platform session. Token namespaces, lookup paths and middleware must be unambiguous.

## 6. Platform grants and permissions

Keep platform grants separate from `memberships` and `membership_roles`. A grant record should capture:

- canonical `user_id`;
- exact permission key;
- optional constrained scope (for example marketplace, region or queue), only where a real enforcement requirement exists;
- status and validity window;
- grantor and revoker canonical user IDs;
- mandatory reason/evidence reference for grant and revocation;
- created, effective, expires and revoked timestamps;
- immutable audit event correlation.

Proposed narrow permission vocabulary:

| Permission | Capability |
|---|---|
| `marketplace.queue.read` | Read the Network Operations Marketplace review queues |
| `marketplace.participation.review` | Review and decide Seller Participation applications |
| `marketplace.listing.review` | Review submitted Listing versions and approve/reject publication |
| `marketplace.listing.moderate` | Suspend, restore where policy permits, or retire a published Listing |

Do not add wildcard platform grants. Do not infer permission from job title, tenant role, seller status or UI visibility. Separate read, participation review, Listing review and post-publication moderation. High-impact actions may require step-up authentication and/or dual control after risk review.

Grant assignment should be restricted to a separately governed grant-management capability. A reviewer must not be able to grant themselves additional permissions. Grantor/reviewer separation should be explicit.

## 7. Central authorization integration

Keep `backend/lib/authorization.js` as the central policy decision boundary. Add a clearly typed platform context rather than overloading organization or location parameters.

Conceptual decision contract:

```js
authorizePlatform({
  actor: resolvedPlatformSession,
  permission: 'marketplace.listing.review',
  resource: listingOrParticipation,
  operation: 'approve',
  evidence: requestEvidence
})
```

This is illustrative, not a proposed second policy engine. The implementation should route the platform scope through the central authorization policy and return the existing deterministic decision vocabulary (ALLOW/DENY/REQUIRES_APPROVAL).

The decision must require all of the following:

1. Authenticated, active platform session.
2. Canonical user resolved from a trusted identity link.
3. Active, unexpired grant for the exact permission and applicable scope.
4. Resource is in the platform governance domain.
5. No seller self-review conflict.
6. Required step-up/dual-control policy satisfied.
7. Action-specific invariants and expected version satisfied.

Tenant authorization remains organization-scoped and unchanged. A tenant owner wildcard must never satisfy a platform permission. A platform grant must never grant tenant access.

## 8. Separation of duties and seller conflict prevention

For connected sellers, resolve the seller's canonical Organization from the Seller Participation record. Before review, compare the operator's complete relevant organization relationships and any declared conflict constraints against that seller organization.

A user who is an owner, manager, member, seller administrator, beneficial controller or otherwise conflicted for the seller organization must not approve or moderate that seller's participation or Listings. The check must use server-side canonical relationships, not client declarations.

For independent sellers, use the verified external seller identity/ownership evidence captured during onboarding. Do not invent an Organization or Catalog record merely to make the conflict check fit. If beneficial ownership or control cannot be established sufficiently, route the case to a second independent reviewer or hold it for manual governance rather than silently allowing self-review.

Record the conflict decision and policy version in the audit trail. The review handler must fail closed if required conflict evidence is unavailable.

## 9. Audit and evidence

Every security-sensitive event must be append-only and attributed to the server-resolved canonical actor:

- identity link created, verified, suspended or revoked;
- platform session issued, rotated, revoked or expired;
- platform grant created, changed, expired or revoked;
- authorization allow/deny for sensitive review operations where policy requires it;
- step-up satisfied/failed;
- reviewer conflict detected;
- participation or Listing decision and moderation action.

Capture actor, permission, resource type/ID, seller identity/organization, decision, reason, expected/resulting version, timestamp, correlation/idempotency key, relevant identity issuer/subject reference, and policy version. Avoid storing bearer tokens, raw OIDC tokens, secrets or unnecessary PII. Audit records must not be editable through ordinary application routes.

## 10. Marketplace review lifecycle integration

Once platform operator access is implemented and tested, the Marketplace review workflow should be layered onto the existing seller-side Listing runtime:

1. Network Operations queue/read, protected by `marketplace.queue.read`.
2. Participation review, protected by `marketplace.participation.review`.
3. Listing review, protected by `marketplace.listing.review`.
4. Moderation of published Listings, protected by `marketplace.listing.moderate`.

Require mandatory reason for rejection, suspension and retirement. Use idempotency keys and expected-version concurrency for all state-changing commands. Persist immutable reviewer provenance and separate Seller Participation status from Listing status.

Only an approved, eligible, current Listing may be projected into the existing `commerce.marketplace` discovery provider. Reuse its provider registry and matching/ranking pipeline; do not create another index or search engine.

Publication is not availability, stock reservation, booking, Quote acceptance, Order creation, payment, settlement, fulfillment or logistics commitment. Availability remains explicitly UNASSESSED unless validated evidence is supplied by the canonical Inventory, Booking or capacity authority. Preserve stale-target and withdrawal behavior.

## 11. Threat model and controls

| Threat | Required control |
|---|---|
| Tenant owner escalates to platform reviewer | Separate platform grants; tenant wildcard never crosses scope |
| Client spoofs reviewer user ID or role | Derive actor only from verified server-side session; ignore/reject supplied identity fields |
| Forged or confused-deputy OIDC token | Strict issuer, audience, signature, algorithm, expiry and token-type validation |
| Identity collision by matching email | Unique issuer+subject mapping; explicit proofed linking; no auto-merge |
| Stolen/replayed platform token | Opaque high-entropy token, hash at rest, short TTL, revocation, rotation and rate limits |
| Revoked grant remains usable | Recheck grant/session revocation on each sensitive command; bounded cache or no cache |
| Seller reviews own Listing | Server-side organization/ownership conflict checks; fail closed |
| Reviewer self-assigns permissions | Separate grant-management authority and immutable grant audit |
| Compromised reviewer account | MFA/step-up, least privilege, short sessions, rapid revocation and audit alerts |
| Duplicate or stale decision | Idempotency, expected version and transactional state transition |
| Audit tampering | Append-only audit authority, restricted writes and integrity checks |
| Identity provider outage | Existing sessions follow bounded TTL policy; no insecure fallback or fail-open path |

## 12. Proposed delivery sequence

### Wave A — approve decisions

- Select the trusted OIDC issuer and client topology.
- Approve operator provisioning, identity linking, recovery and MFA/step-up.
- Approve the grant-management custody model and initial permissions.
- Approve session TTL, revocation and outage policy.
- Approve separation-of-duties evidence requirements for connected and independent sellers.

### Wave B — identity and access foundation

- Add identity-link persistence and strict server-side OIDC verification.
- Add platform session issuance, authentication, rotation and revocation.
- Add platform grants, grant/revoke commands and immutable audit.
- Extend central authorization with explicit platform scope.
- Add threat-focused tests before enabling any review route.

### Wave C — Network Operations review

- Add queue/read APIs and usable Network Operations UI.
- Add participation and Listing approve/reject with mandatory reason.
- Add suspend/restore/retire with expected version, idempotency and provenance.
- Enforce separation of duties and permission separation.
- Add discovery projection only after approved review.

### Wave D — broader reusable governance

Apply the same control plane to trust/evidence moderation, disputes, seller onboarding, channel participation and cross-marketplace operations without broadening permissions unnecessarily.

## 13. Required regression gates

- Tenant seller cannot read the platform queue or call review endpoints.
- Platform reviewer without seller-tenant membership can act when properly granted.
- Invalid signature, issuer, audience, algorithm, expiry, not-before, nonce/state or revoked identity link fails closed.
- Expired/revoked platform session and expired/revoked/ungranted permission fail closed.
- Spoofed body/header user ID, role, issuer, subject or grant is ignored/rejected.
- Tenant owner wildcard cannot authorize platform action.
- Platform grant cannot authorize tenant action.
- Seller organization cannot review its own participation or Listings across any of its users/memberships.
- Independent seller conflict policy fails closed when ownership evidence is insufficient.
- Permission separation is enforced for queue read, participation review, Listing review and moderation.
- Grant creation/revocation is permissioned, audited and not self-escalatable.
- Step-up and dual-control requirements are enforced for designated high-impact actions.
- Idempotency, expected-version conflicts, mandatory reasons and audit immutability are tested.
- Published discovery projection includes only approved, eligible, current Listings.
- Existing buyer principal, seller Listing, checkout, Pricing, Payment Core, Inventory, Booking, Fulfillment, Logistics and full baseline regressions remain green.

## 14. Open decisions requiring approval

1. Which OIDC issuer is the authoritative Sellify platform-operator identity provider?
2. Is operator identity provisioned only by invitation, or can a governed external organization provision operators?
3. Which initial people/roles may grant and revoke platform permissions, and how is bootstrap custody protected?
4. Which actions require MFA/step-up and which require dual approval?
5. What ownership/control evidence is required to prevent connected and independent seller self-review?
6. What are the platform-session TTL, idle timeout and emergency revocation targets?
7. What is the outage policy for the identity provider and grant store?

## 15. Safety and release boundary

This proposal does not authorize a runtime shortcut. Do not add a global admin environment variable, trust client claims, reuse seller owner roles, or expose reviewer endpoints before the full authentication and authorization chain is verified.

No production migration, deployment, PR merge or destructive operation is included. Implementation should be a separately reviewable PR after the open decisions are approved.
