# Sellify Identity Model and Provider Validation Contract

**Status:** Architecture proposal; provider-neutral contract with a preferred provider candidate, not an implementation authorization  
**Related:** PR #453 (platform operator access), Issue #452, PRs #441/#443/#445/#451  
**Source baseline:** Sellify Marketplace Product & Technical Architecture v1.0 (22 December 2026), Commercial Architecture Refinement v1.1, and verified repository behavior described in the related pull requests  
**Release boundary:** Documentation only. No schema, runtime, provider configuration, migration, deployment or production behavior changes.

## 1. Executive decision

Sellify should adopt **progressive, relationship-based identity**, not mandatory universal account creation.

The platform must distinguish:

1. a person (a human being);
2. an authentication identity (a way that person proves control of a login);
3. a commercial party (a person, sole proprietor, company, cooperative, partnership, public body or other entity that may transact);
4. a Sellify organization/workspace (a collaboration and authorization boundary);
5. a membership or delegated relationship (a person's authority to act for a party or workspace);
6. a Marketplace participation/profile (a buyer, seller, supplier or service-provider relationship);
7. a platform operator (a person separately trusted to govern Sellify);
8. a machine principal (an integration, partner application or service).

These are related concepts, not interchangeable account types. A provider may authenticate a person; it must not become the source of truth for Sellify commercial parties, seller verification, organization membership, Orders, Payments or platform permissions.

**Preferred provider candidate for managed human authentication: WorkOS AuthKit.** This is a candidate recommendation for controlled evaluation, not a claim that it has been integrated or proven in Sellify. ZITADEL and Logto remain alternatives. No issuer, tenant, domain or production client is selected by this document.

## 2. Product principle: ask for identity only when the task needs it

The experience should minimize bureaucracy and maximize task completion.

| User intent | Default identity requirement | Additional proof only when needed |
|---|---|---|
| Browse public Marketplace | None | Abuse controls, not an account by default |
| Search, compare, view sellers and offers | None | Publicly display only approved trust information |
| Prepare a local shortlist/cart/draft | Local anonymous state where practical | No server account merely to save a transient draft |
| Submit an RFQ, request a quote or begin a consequential transaction | Durable buyer principal / contact context appropriate to the command | Verify contact or legal authority when the action or risk requires it |
| Recover activity across devices | Optional authenticated person account | Explicit linking proof and consent |
| Act for a business | Authenticated person plus verified authority/relationship for that action | Party, mandate, delegation or membership evidence |
| Operate a seller through Seller Center | Authenticated person plus Marketplace seller participation | Seller/legal business verification according to policy |
| Use Business Workspace | Authenticated person plus active Sellify organization membership | Scoped permissions and optional step-up |
| Perform Network Operations review | Authenticated person plus platform session and narrow active grant | MFA/step-up, conflict-of-interest and dual-control checks where required |
| Call partner/API capabilities | Machine principal with scoped credentials | Client ownership, scope, rotation and audit |

A sign-in prompt should explain the user benefit (for example, recover orders on another device), not merely demand registration. Do not block public discovery to collect leads or force a Workspace account on independent sellers.

## 3. Identity and relationship vocabulary

### 3.1 Person

A canonical internal Sellify person record represents a human actor. It is not the external login account and not a business.

A person may use multiple verified authentication identities over time, and may participate in multiple parties, organizations and Marketplace roles. One person may be a buyer personally, an employee in one business, a manager in another, and an independent seller.

### 3.2 Authentication identity

An external login is identified by a trusted provider namespace and its stable subject:

`(issuer, subject)`

Email, phone, display name, device ID, Telegram ID and organization name are attributes or contact channels, never stable identity keys. Matching contact data does not authorize automatic account merging.

Authentication proves control of an identity credential. It does not by itself prove legal identity, business ownership, beneficial control, authority to sign, or permission to access a resource.

### 3.3 Commercial party

A commercial party is the real-world person or entity that may be a buyer, seller of record, supplier, service provider, payee, contracting party or other commercial counterparty.

Party types may include an individual, sole proprietor, registered company, partnership, cooperative, association, NGO, public body or other jurisdiction-specific form. The legal and commercial model must not assume every party is a Sellify tenant.

A party's legal profile, verification evidence, representatives, beneficial-control evidence and transaction responsibilities are separate from its login identities.

### 3.4 Sellify organization/workspace

A Sellify organization is a collaboration and authorization boundary for Workspace capabilities. It is not automatically created for every Marketplace party and is not a synonym for a legal entity.

An organization may be linked to a commercial party only through an explicit, verified and audited relationship. Independent sellers may use Seller Center or a governed API without migrating their business into Workspace.

### 3.5 Membership and delegation

Membership represents a person's relationship to a Sellify organization. Delegation/representation records the authority of a person to act for a commercial party. These are not the same relationship and must not be conflated.

A person can have multiple memberships and party mandates. Permissions must be evaluated for the exact resource, action, scope and current relationship. Membership in one organization does not imply authority for another party.

### 3.6 Marketplace participation

Buyer, seller, supplier and service-provider participation are optional domain relationships, each with its own lifecycle and evidence. A person may participate in more than one capacity. A seller's participation does not automatically confer Workspace membership, Catalog access or Payment authority.

### 3.7 Machine principal

Partners, integrations and backend services use machine identities and scoped service credentials. They must not be represented as human users or inherit human memberships. Apply least privilege, owner provenance, credential rotation, revocation and audit.

## 4. Canonical authority boundaries

| Concern | Authority |
|---|---|
| Human authentication, credential lifecycle, MFA and login sessions | Selected identity provider |
| Mapping external login to canonical Sellify person | Sellify identity-link authority |
| Commercial party, legal profile and party relationships | Sellify commercial/party domain |
| Sellify organization and membership | Existing Sellify organization/membership authority |
| Party representative/delegation and evidence | Sellify governed party/verification domain |
| Buyer principal and guest activity | Marketplace buyer-principal authority |
| Seller participation and Listing lifecycle | Marketplace |
| Tenant and resource authorization | Existing central Sellify authorization policy |
| Platform operator grants and platform sessions | Separate platform access authority integrated with central authorization |
| Product/service identity | Catalog or governed external mapping |
| Quote and Order facts | Commerce |
| Payment and settlement | Payment Core |
| Stock, booking, fulfillment and logistics | Their respective canonical domains |
| Partner/service machine credentials | Machine-principal authority |

Provider claims, including provider-side organization membership or roles, may be useful input to a controlled provisioning workflow, but must not silently become Sellify authorization.

## 5. Provider evaluation and recommendation

### 5.1 Candidate decision

WorkOS AuthKit is the preferred managed candidate for initial controlled evaluation because its product direction is aligned with managed human authentication and B2B organization use cases, and it can reduce the burden of operating an identity service.

This recommendation is conditional. It does not prove:
- that every required feature is included in the free tier;
- that the current plan/pricing meets Sellify's long-term economics;
- that the exact mobile/PWA callback and session lifecycle works in this repository;
- that operator provisioning, recovery, MFA/step-up and revocation meet Sellify's threat model;
- that the provider's data processing, availability and regional/legal terms are acceptable.

ZITADEL is the strongest alternative to test if provider control, self-hosting or its OIDC model becomes more important. Logto remains a viable alternative, but plan-level availability of B2B organization/RBAC and MFA capabilities must be verified before treating the cloud free tier as sufficient. Clerk is a credible developer-experience/mobile alternative, but B2B member and custom-role economics must be tested against Sellify's largest expected organizations. Supabase Auth and Cognito remain possible authentication components, but do not remove Sellify's responsibility for its own organization, party and authorization model. Keycloak is technically capable but transfers infrastructure, patching, backup, monitoring and availability operations to Sellify.

No provider should be selected solely because it is open source, has an SDK, has a large free MAU headline or is already configured in a different project.

### 5.2 Required evidence before final provider approval

For each shortlisted provider, record a dated evidence packet:
- official current pricing/plan feature matrix and relevant overage/add-on charges;
- official OIDC discovery metadata and issuer ownership;
- documented authorization-code + PKCE support for browser/PWA and supported mobile entry paths;
- supported signing algorithms, JWKS rotation behavior, token/session revocation semantics;
- MFA/passkey/passwordless options and availability by plan;
- account recovery, invitation and multi-organization behavior;
- service availability, support, incident communications and data-processing terms;
- data location/retention and subprocessors relevant to Sellify's operating markets;
- export/deprovisioning and migration path;
- a running isolated integration with captured test results.

Do not treat marketing statements as implementation evidence. Link every claim to current official documentation or an observed test artifact. Record unknowns rather than filling them with assumptions.

## 6. Authentication protocol contract

If an OIDC provider is approved:
- use Authorization Code Flow with PKCE for public browser/mobile clients;
- validate tokens server-side using a maintained verifier and a pinned trusted issuer configuration;
- validate signature, exact issuer, audience, expiry, not-before, allowed algorithm and token type;
- validate state and nonce for interactive login;
- retrieve JWKS only from the configured issuer's trusted discovery/JWKS endpoints and handle key rotation with bounded caching;
- never accept a caller-supplied issuer, JWKS URL, role, permission or user ID as authority;
- map the verified `(issuer, subject)` pair to an internal Sellify user;
- keep access tokens short-lived and avoid storing raw provider tokens unless a documented need exists;
- define logout, local session revocation and provider revocation behavior explicitly;
- fail closed for privileged actions when identity, session or grant state cannot be established.

A provider adapter should isolate provider-specific login, discovery, token verification and logout mechanics. The domain model and authorization policy must not depend on provider-specific user IDs or organization IDs.

## 7. Account linking and recovery

Linking another authentication identity to an existing Sellify person is a security-sensitive command:
1. the user is authenticated to the existing account;
2. the new identity is independently authenticated;
3. the user explicitly consents to the link and sees the accounts/identity being linked;
4. the server verifies the exact issuer+subject and uniqueness constraints;
5. the link is recorded with provenance, time and actor;
6. conflicting mappings are rejected and sent to a controlled recovery process.

Never merge accounts because email, phone, name, business name, device or social identity matches. Recovery must not allow a claimant to take over an existing person or commercial party by knowing a contact address alone.

## 8. Authorization: relationships before roles

Authorization should answer: **who is acting, on whose behalf, against which resource, to perform which action, under what proof and current policy?**

A decision should consider:
- authenticated person and active session;
- actor type (person, delegated representative, organization member, platform operator or machine);
- target party/organization and verified relationship;
- resource ownership and tenant/party scope;
- exact action and permission;
- status, expiry, revocation and relevant evidence;
- conflict-of-interest/separation-of-duties rules;
- policy version and any required step-up/dual approval.

Do not create one global role system that tries to represent all these relationships. Preserve the existing central authorization policy as the decision point and add explicitly typed scopes where required. Tenant owner permissions never imply platform operator powers; platform grants never imply tenant access.

## 9. Platform Operations special boundary

Network Operations is privileged platform governance, not another seller tenant.

- A platform operator is a canonical Sellify person with a separate platform session and explicit narrow grant.
- The operator does not need seller-tenant membership merely to review platform queues.
- Seller tenant owners and seller staff do not inherit review rights.
- Reviewers must be checked for seller conflicts using server-side canonical relationships and verified evidence.
- Grant creation/revocation must be separate from the reviewer permission being granted.
- Sensitive actions require mandatory reason, idempotency, expected-version concurrency, immutable provenance and step-up/dual control where policy demands it.

The detailed platform session/grant and reviewer-conflict proposal remains in PR #453.

## 10. Proof plan: isolated validation, not trial-and-error production

No provider integration should be merged or deployed until the following test pack is complete in an isolated environment using synthetic users and non-production data.

| Gate | Test | Pass evidence |
|---|---|---|
| Protocol | Authorization Code + PKCE | Captured successful callback and server token verification |
| Trust | Wrong issuer/audience/signature/algorithm/token type | Every invalid case rejected |
| Time | Expired and not-yet-valid token | Rejected with deterministic error |
| Key rotation | Rotate signing key | New valid key accepted; retired/unknown key behavior bounded and safe |
| Identity mapping | Same issuer+subject on repeat login | Same internal person |
| Collision | Same email, different issuer+subject | No automatic merge |
| Multi-identity | Link second identity with proof/consent | One person, two distinct identity links |
| Account takeover | Attempt unconsented or conflicting link | Rejected and audited |
| Multiple parties | One person participates in two businesses | Separate relationships and scopes |
| Workspace | Membership in Organization A, no membership in B | A allowed; B denied |
| Independent seller | Seller uses Seller Center without Workspace | Seller operations only; no tenant Workspace access |
| Guest buyer | Anonymous visitor begins a supported action | Guest principal preserved; no forced account |
| Recovery | Revoke identity/session/grant | Protected actions denied within defined revocation bound |
| Platform isolation | Tenant owner attempts Network Operations | Denied |
| Platform reviewer | Granted reviewer without seller membership | Only explicitly granted platform operations allowed |
| Separation of duties | Seller member attempts own Listing review | Denied or held for independent review |
| Machine principal | Service credential attempts human-only operation | Denied |
| Provider outage | Login/JWKS unavailable | No fail-open; documented bounded behavior |
| Regression | Existing buyer/seller/commerce tests | Baseline tests remain green |

Every test result must record provider/version/plan, configuration fingerprint (never secrets), timestamp, expected result, observed result, logs with tokens/PII redacted, and artifact location. Do not claim a gate passed until the evidence exists.

## 11. Economics and operational decision

Evaluate total cost, not only MAU:
- monthly active users and authentication volume;
- enterprise SSO / directory-sync connections and add-ons;
- MFA/SMS/email delivery charges;
- support tier and incident-response expectations;
- data export and migration cost;
- internal engineering and operational burden;
- self-hosting compute, monitoring, patching, backup, recovery and on-call cost.

A free self-hosted provider is not automatically cheaper than a managed service. A generous MAU allowance is not proof that enterprise features are included. Model at least low, expected and high adoption scenarios and a migration/exit cost.

## 12. Delivery sequence

**Wave 0 — architecture contract (this document):** agree on person, party, organization, membership, delegation, Marketplace participation and machine principal boundaries.

**Wave 1 — provider evidence:** verify WorkOS and the strongest alternative against the evidence packet and isolated test pack. No production binding.

**Wave 2 — platform operator access:** only after provider approval, implement identity links, strict OIDC verification, platform sessions, grants and central authorization integration in a separately reviewable PR.

**Wave 3 — Marketplace governance:** add Network Operations queue/review and Listing publication projection only after platform access tests pass.

**Wave 4 — broader experiences:** reuse the same person identity across buyer, Seller Center, Workspace and partner experiences without making account creation mandatory where it is not needed.

Progressive delivery must not reduce the target product scope. The identity layer is a shared foundation, not a reason to defer or narrow commerce capabilities.

## 13. Decisions deliberately left open

1. Final OIDC provider and issuer for Sellify.
2. Whether general Marketplace buyer accounts use the same provider at launch or remain optional until cross-device recovery is valuable.
3. The legal-party and representative verification workflow by market and commercial category.
4. Platform operator invitation, bootstrap custody, recovery and grant-management authority.
5. MFA/step-up and dual-control policy by action risk.
6. Session TTL, idle timeout and revocation service-level target.
7. Data processing, residency, retention and jurisdictional review.
8. Whether provider-side organizations are used only as an invitation/provisioning signal or ignored entirely for Sellify organization creation.

## 14. Explicit non-goals and release boundary

- No forced login for public discovery.
- No universal account for every business.
- No automatic person/account merge by contact data.
- No provider-managed Sellify organization or commercial party authority.
- No provider role accepted as Sellify permission without server-side policy.
- No reuse of Agri Field Logto/ZITADEL configuration as proof of Sellify adoption.
- No human account for machine integrations.
- No identity-provider integration, schema migration, runtime change, production migration, deployment or PR merge in this documentation change.
