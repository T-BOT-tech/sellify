# Sellify Provider-Minimized Identity and First-Party Authentication Architecture

**Status:** Proposed architecture and evidence plan; documentation only  
**Related:** PR #454 (identity model), PR #453 (platform operator access), Issue #452, PRs #441/#443/#445/#451  
**Baseline commit reviewed:** `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Release boundary:** No runtime, schema, credential, provider configuration, migration, deployment or production behavior changes.

## 1. Decision summary

Sellify should minimize dependence on any external identity provider by making its own backend the authority for:
- canonical internal person IDs;
- first-party authentication credentials, if/when enabled;
- application sessions and revocation;
- organization memberships and delegation;
- buyer/seller/partner participation;
- platform operator grants;
- authorization decisions and audit provenance.

External identity providers should become **optional authentication federation adapters**, not the center of Sellify's account model.

This is not a recommendation to write cryptography or password authentication from scratch. The strongest provider-minimized candidate is first-party **passkey authentication using the WebAuthn standard**, implemented through a maintained relying-party library and rigorously verified by Sellify's backend. Sellify stores public credential material and credential metadata, never passkey private keys or biometric data.

The preferred product experience is:
1. anonymous public discovery;
2. guest buyer principal for supported low-friction commerce actions;
3. optional first-party passkey account when durable cross-device identity and recovery add value;
4. optional external OIDC for customers who require enterprise federation;
5. separate machine credentials for integrations.

A passkey-based approach reduces dependence on WorkOS/Clerk/Logto/ZITADEL, but it transfers security operations to Sellify. It is therefore a candidate architecture, not authorization to implement immediately.

## 2. What the current repository already gives us

The source baseline is not starting from zero:
- Sellify already has canonical `users`, `memberships`, `devices`, `sessions`, authentication challenges, pairing challenges and invitations in its SQLite authority.
- Existing first-party Telegram Mini App authentication verifies Telegram `initData` server-side and resolves the actor into Sellify users/memberships.
- Tenant sessions are issued and revoked by Sellify; protected tenant APIs are authorized server-side.
- Public storefront/catalog discovery is intentionally available without a seller session.
- The app is offline-first and the backend has an existing central authorization policy.
- The backend is intentionally a zero-runtime-dependency Node 24+ deployment today.

These are valuable assets. We should extend canonical authorities rather than create a parallel user/session/organization system.

Important limitation: Telegram authentication proves control of a Telegram account in the context of that channel. It must not become the universal Sellify person identity, and Telegram must remain an adapter rather than a required account provider.

## 3. The key architecture distinction

**Identity provider independence does not mean identity-provider prohibition.** It means the product and its durable business records do not depend on one provider's user IDs, organizations, roles, sessions, APIs or uptime.

Sellify should own the durable identity and relationship model. An authentication method proves control of a credential; it does not define the person's business relationships or authorize commerce.

| Layer | Sellify-owned authority | Optional external contribution |
|---|---|---|
| Person | Internal user ID and lifecycle | Verified external identity subject |
| Authentication credential | WebAuthn public credential, credential status and lifecycle | OIDC identity assertion or channel proof |
| Session | Opaque Sellify session, hashed token, expiry, revocation | Provider login session as upstream proof only |
| Organization | Canonical Sellify organization | External directory/organization claim as invitation hint only |
| Membership/delegation | Sellify membership and mandate records | External group claim as controlled provisioning signal only |
| Authorization | Existing central Sellify policy | No provider role is authoritative |
| Marketplace participation | Sellify buyer/seller/supplier/partner domains | Verification evidence may originate from third parties |
| Platform operations | Sellify platform sessions and narrow grants | Optional enterprise federation |
| Machine access | Sellify-issued scoped machine credentials | External workload identity as an optional trust adapter |

## 4. Authentication options evaluated

### Option A — Anonymous/guest-first participation

**Use for:** public discovery, browsing, comparing, shortlisting, cart preparation and supported low-risk buyer initiation.

Advantages:
- zero identity-provider dependency;
- no sign-up wall;
- fastest time-to-value;
- supports external/independent sellers;
- avoids creating accounts for casual visitors.

Limits:
- browser/device continuity only unless a guest principal is issued;
- recovery across devices needs a later proofed identity link;
- high-risk or legally consequential actions may require verified identity, contact or party authority.

Decision: **default for public discovery and wherever durable person identity is not actually required.** Continue the buyer-principal work already underway.

### Option B — First-party passkeys (WebAuthn)

**Use for:** optional durable human accounts, Seller Center, Workspace and platform operators where the user benefits from account continuity.

How it works:
- Sellify creates a random, one-time WebAuthn challenge.
- The browser or supported platform authenticator creates or uses a relying-party-scoped key pair.
- The authenticator keeps the private key; Sellify stores the public key, credential ID, user handle and lifecycle metadata.
- Sellify verifies the challenge response, origin, RP ID, signature, user-presence/user-verification flags and replay constraints.
- On success, Sellify issues its own opaque session and applies its own authorization policy.

Advantages:
- no WorkOS/Clerk/Logto/ZITADEL dependency for ordinary sign-in;
- phishing resistance through origin/RP ID binding when correctly implemented;
- no password database or SMS OTP as the primary authentication secret;
- can support platform authenticators, synced passkeys and security keys;
- provider-neutral internal user/session model;
- no provider MAU or organization-member pricing.

Costs and risks:
- Sellify becomes the WebAuthn relying party and owns implementation, patching, monitoring, recovery, abuse controls, incident response and credential lifecycle.
- Lost-device recovery and credential enrollment are difficult product/security problems, not optional edge cases.
- Passkey sync is controlled by the user's platform credential manager, not Sellify; users still need alternate credentials/recovery paths.
- Browser support does not prove the exact embedded PWA, Android WebView, Telegram WebView or native-app path works.
- RP ID and production domain changes require careful migration planning.
- Passkeys prove control of a credential, not legal identity or business authority.

Decision: **preferred first-party authentication candidate**, but only after a maintained library and target-client compatibility are validated. Do not write WebAuthn verification or cryptographic primitives from scratch.

### Option C — Existing channel authentication adapters

**Use for:** Telegram Mini App, partner-hosted channels, and future platform-specific entry points.

Advantages:
- reuse verified channel identity where the user is already present;
- avoids duplicate sign-up in a channel-specific journey;
- can be very convenient for supported cohorts.

Limits:
- channel account is not a universal identity;
- provider/channel outage, policy changes or account loss affect that path;
- does not prove legal party ownership or transaction authority;
- channel-specific IDs must be namespaced and mapped to internal users.

Decision: **retain as optional adapters.** Do not require Telegram or auto-link a Telegram identity to an existing person by phone/email/name.

### Option D — External OIDC federation

**Use for:** enterprise customers who need corporate SSO, identity lifecycle federation or existing organizational controls; optional fallback/recovery path where appropriate.

Advantages:
- delegates enterprise authentication policy to the customer's trusted identity authority;
- standard protocol and broad interoperability;
- avoids Sellify operating every customer's corporate login.

Limits:
- upstream provider availability and configuration;
- provider-specific subject/issuer lifecycle and tenant migration;
- enterprise SSO and directory sync may be paid;
- external claims do not prove Sellify membership or party authority.

Decision: **optional federation, not a mandatory core dependency.** WorkOS, ZITADEL, Logto, Clerk or a customer's OIDC provider can be evaluated as adapters when a real use case justifies them.

### Option E — Password + email/SMS OTP/magic link as first-party login

Advantages:
- familiar for users without passkey support;
- easier cross-device bootstrap in some contexts.

Risks:
- password reset and credential stuffing if passwords are supported;
- email inbox takeover, forwarding and phishing;
- SMS SIM swap, recycled numbers, delivery cost and coverage gaps;
- OTP delivery is a dependency on mail/SMS gateways;
- magic links can be exposed through shared devices and link-handling mistakes.

Decision: **do not make SMS/email OTP the primary durable authenticator.** Contact verification and transaction notifications are separate capabilities. If used as a fallback, require risk limits, short expiry, single-use, purpose binding, replay prevention, and explicit recovery policy.

### Option F — Self-hosted general identity server

Examples include Keycloak, self-hosted Logto or ZITADEL.

Advantages:
- control over hosting and deployment;
- less dependency on a hosted SaaS identity vendor;
- mature capabilities if operated correctly.

Costs:
- Sellify still depends on an identity server, just one it operates;
- upgrades, vulnerabilities, database, availability, backups, monitoring, incident response and recovery become Sellify's responsibility;
- operational burden is likely disproportionate before enterprise SSO demand is proven.

Decision: **not the default.** Keep as an exit/enterprise option if regulatory, procurement or sovereignty requirements justify the operating cost.

## 5. Recommended target: a provider-minimized, multi-method identity boundary

```
Visitor
  |
  +-- Public discovery (no identity)
  |
  +-- Guest buyer principal (Sellify-issued, scoped, revocable)
  |
  +-- First-party passkey (WebAuthn)
  |
  +-- Optional external OIDC / channel adapters
             |
             v
       Sellify identity boundary
       - canonical internal user
       - credential/identity links
       - Sellify session and revocation
       - recovery and consent
             |
             v
       Sellify relationship authorities
       - parties and representation
       - organizations and memberships
       - Marketplace participation
       - platform operator grants
             |
             v
       Existing central authorization + canonical commerce domains
```

The provider adapter should return a narrowly typed authentication result (trusted internal subject mapping, authentication time, assurance context and provenance). The adapter must never return a provider role as a Sellify permission.

## 6. First-party passkey security contract

Before implementation, the threat model and implementation must cover at least:

### Registration
- authenticated existing session or tightly scoped invitation/bootstrap proof;
- single-use, cryptographically random challenge with short expiry;
- exact expected origin and RP ID;
- user handle generated as random opaque value, not email or phone;
- credential ID uniqueness and account ownership checks;
- supported algorithm allowlist and maintained WebAuthn verifier;
- user verification requirements by risk level;
- challenge consumption and credential persistence atomically;
- registration audit without storing private material or raw secrets.

### Authentication
- single-use challenge, expiry and replay prevention;
- exact origin, RP ID, type and challenge validation;
- signature verification against stored public key;
- credential status, counter/backup-state policy and user-verification checks;
- rate limits and generic error messages to reduce account enumeration;
- session creation only after successful verification;
- security event audit with no raw assertion/token leakage.

### Session
- high-entropy opaque random bearer token;
- store only a cryptographic hash of the token;
- rotate on authentication/privilege changes where appropriate;
- bounded lifetime, idle expiry and server-side revocation;
- secure, HttpOnly, SameSite cookies for browser sessions where compatible;
- CSRF protection for cookie-authenticated state changes;
- no long-lived secrets in localStorage;
- explicit handling for PWA offline access; offline access is not server authorization.

### Recovery and credential lifecycle
- encourage two or more passkeys or a passkey plus a separately held recovery method;
- user-visible credential list, rename and revoke;
- re-authentication/step-up before adding or removing credentials;
- lost-all-credentials recovery requires a high-assurance, audited process;
- no recovery based solely on matching email/phone/name;
- support-assisted recovery must have separation of duties, delay/notification and immutable audit;
- account suspension/revocation must invalidate protected sessions according to a defined bound.

### Platform operator hardening
- invite-only bootstrap; no public operator self-registration;
- at least one hardware-backed or platform passkey with user verification;
- step-up for grant changes, seller review, suspension and sensitive exports;
- independent grant authority and reviewer authority;
- dual control for designated high-impact actions;
- break-glass access sealed, time-bound, alerted and audited;
- seller conflict checks use Sellify's own party/membership data.

## 7. Android and PWA compatibility: evidence required

The current repository deploys a static PWA and has a Node 24 backend. WebAuthn is a web platform API available in secure contexts; Android native applications can use the Android Credential Manager. These are related but not interchangeable integration paths.

Before choosing the user-facing method, run a compatibility spike on:
- supported desktop browsers;
- Chrome on Android;
- Samsung Internet on Android;
- PWA installed and non-installed modes;
- Telegram Mini App WebView;
- any future native Android app via Credential Manager.

Record browser/OS/device versions and pass/fail for create, get, cancel, timeout, cross-device authentication, passkey sync, second credential, credential revocation and account recovery.

Do not claim native or embedded WebView support merely because ordinary Chrome supports WebAuthn. Do not build a native wrapper until there is a proven product need.

## 8. Avoiding unnecessary authentication work

The following should not require a durable human account unless a specific risk, legal obligation or cross-device recovery requirement justifies it:
- public Marketplace discovery;
- public Listing and seller profile viewing;
- browsing and comparison;
- local-only shortlist/cart preparation;
- viewing public trust badges;
- receiving a public quote preview.

The following should use scoped guest or one-time capabilities where appropriate:
- initial RFQ/request draft;
- low-risk quote request;
- guest checkout initiation;
- order tracking link with high-entropy scoped token, expiry and revocation.

The following need stronger authenticated and/or verified authority:
- accepting a binding Quote or Order on behalf of a business;
- changing payout destination or payment instructions;
- managing seller team members;
- viewing private business orders or financial data;
- changing commercial terms or price policies;
- platform moderation/review;
- high-risk refunds, settlement or account recovery.

A guest token must never silently become a person identity. If the user later creates an account, linking the guest principal requires proof of possession plus explicit consent and must preserve provenance.

## 9. Cost and leverage

Provider-minimized identity can eliminate per-MAU and organization-member pricing for first-party authentication, but it is not free. Model total cost as:

`TotalCost = engineering + security_operations + hosting + support + delivery_channels + incident_risk + vendor_fees`

The highest-leverage choices are:
1. do not authenticate visitors who do not need it;
2. use Sellify's existing users/sessions/memberships/audit and central authorization;
3. adopt a standard protocol (WebAuthn) with a maintained library, not bespoke cryptography;
4. support multiple credentials per internal person;
5. keep OIDC federation optional and standards-based;
6. use the same internal person and session across Marketplace, Seller Center, Workspace and Network Operations;
7. keep machine credentials separate;
8. avoid storing provider organization/role data as canonical business truth;
9. make export and credential revocation first-class from day one.

A self-hosted IdP may still be more expensive than a hosted provider once on-call and security operations are counted. Do not equate "no SaaS invoice" with "free."

## 10. Provider-dependence scorecard

| Capability | Preferred authority | External provider dependence |
|---|---|---|
| Public discovery | None | None |
| Guest buyer activity | Sellify | None |
| Canonical person | Sellify | None |
| First-party passkey | Sellify WebAuthn RP | Browser/authenticator platform only |
| Sessions/revocation | Sellify | None for first-party path |
| Organization/membership | Sellify | None |
| Party/delegation | Sellify | Verification evidence may be external |
| Authorization | Sellify central policy | None |
| Enterprise SSO | Sellify federation adapter | Customer IdP |
| Telegram Mini App login | Sellify adapter + Telegram proof | Telegram for that channel only |
| Machine identity | Sellify scoped credentials | Optional workload federation |

## 11. Validation gates before implementation

### Gate 0 — source and scope audit
- confirm current `users`, `sessions`, `devices`, `auth_challenges`, invitations, pairing and revocation semantics;
- verify which routes use Telegram proof and which use Sellify sessions;
- inventory all client storage and cookie behavior;
- confirm existing CSRF/CORS/rate-limit/audit controls;
- identify existing password/PIN flows and prove they are not misrepresented as authentication;
- document session expiry, rotation, logout and revocation behavior.

### Gate 1 — library and protocol selection
- evaluate maintained Node WebAuthn relying-party libraries for Node 24 and current backend deployment;
- inspect release activity, security advisories, maintenance, license, algorithm support and API stability;
- do not add an unmaintained package or implement cryptographic verification manually;
- check if any library requires dependencies or native binaries that break the zero-dependency deployment principle;
- make an explicit trade-off decision if a small dependency is justified for security.

### Gate 2 — client compatibility proof
- create/get ceremony on each supported PWA/browser path;
- separately prove Android Credential Manager if native Android is in scope;
- do not treat Telegram WebView or an installed PWA as equivalent without testing.

### Gate 3 — security and recovery proof
- run all invalid-origin/RP ID/challenge/signature/replay/expiry/credential-status cases;
- test credential duplication, lost credential, second passkey, revocation and account linking;
- test CSRF, session fixation, token theft assumptions, brute force, enumeration and rate limits;
- verify no biometric/private key material reaches Sellify;
- red-team platform operator bootstrap and recovery.

### Gate 4 — isolated Sellify regression
- synthetic users only;
- no production identity migration;
- no changes to existing Telegram login until compatibility is proven;
- all existing Marketplace, tenant, membership, audit, payment and commerce regression suites green;
- compare operational cost and recovery UX against managed OIDC.

No gate is passed by this document. Attach reproducible artifacts before making a production decision.

## 12. Delivery plan

**Wave 0 — identity-minimization architecture (this proposal):** approve the principle that Sellify owns canonical person, relationships, sessions and authorization; external providers are optional adapters.

**Wave 1 — source audit:** produce exact route/schema/session/revocation inventory against current main and open PRs; do not create duplicate identity tables.

**Wave 2 — WebAuthn feasibility spike:** select a maintained Node library and prove PWA/Android support in isolated test harness. No production routes or schema migration.

**Wave 3 — first-party passkey implementation:** only after review and explicit approval; add credentials to the existing canonical user/session authority, with migration-safe optionality.

**Wave 4 — optional enterprise federation:** add OIDC only for customers whose SSO requirements justify it. Keep issuer+subject mappings and provider adapter boundary.

**Wave 5 — privileged Network Operations:** implement platform operator bootstrap and grants using the approved first-party or federated authentication path, with step-up and separation of duties.

## 13. Non-goals

- No custom cryptographic primitives.
- No password storage implementation in this proposal.
- No SMS OTP as universal login.
- No mandatory WorkOS, Clerk, Logto, ZITADEL or other hosted identity service.
- No Telegram as universal person identity.
- No provider organization/role as Sellify authorization.
- No forced accounts for visitors or independent sellers.
- No identity schema duplication.
- No production migration, deployment, provider configuration, runtime code or PR merge.
