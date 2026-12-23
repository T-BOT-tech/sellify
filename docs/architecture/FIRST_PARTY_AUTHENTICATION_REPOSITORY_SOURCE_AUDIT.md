# Sellify First-Party Authentication: Repository Source Audit

**Status:** Verified source audit; design input only  
**Audit baseline:** `main` at `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Scope:** Existing identity, authentication, session, credential storage, and authorization implementation  
**Non-goals:** No runtime changes, schema changes, migrations, provider selection, or production authentication changes

## 1. Executive finding

Sellify already owns substantial parts of its identity and authorization model. It has canonical internal user records, tenant memberships, tenant-bound devices and sessions, server-side session verification, revocation, onboarding challenges, pairing and invitations, plus a central tenant-context authorization policy.

The repository does **not** currently demonstrate a general-purpose first-party human sign-in method independent of Telegram. Telegram Mini App `initData` is the implemented identity proof for the primary onboarding/login path. Standalone device pairing is a separate owner-approved bootstrap mechanism, not an independent proof of a person's identity. No WebAuthn/passkey implementation or OIDC/JWKS bearer-token verification path was found in the audited backend source or runtime dependency manifest.

Therefore, the best next move is not to introduce a hosted identity provider or immediately add passkeys. First preserve and strengthen the existing Sellify-owned identity/session authorities, then run an isolated first-party credential proof-of-concept behind explicit security gates.

## 2. Verified current-state inventory

### 2.1 Canonical person and tenant relationship

The SQLite store contains canonical `users`, `memberships`, `devices`, and `sessions` authorities. Session creation requires an active membership for the exact `(user_id, chat_id)` pair. It creates a device row, generates a random bearer token, stores only its token hash, and returns the raw token once to the client.

The authenticated session is reconstructed by joining the session to its device, active membership, and tenant. Authentication rejects missing, revoked, expired, inactive-device, and inactive-membership sessions. The returned context includes internal user ID, tenant ID, device ID, role and contextual roles, organization/location context, and expiry.

**Implication:** Sellify already owns session issuance and tenant authorization. A provider should not become the authority for tenant membership or commercial permissions.

### 2.2 Existing identity proof and onboarding

- `POST /auth/telegram` verifies Telegram Mini App `initData` on the server using the configured bot credential, validates freshness and signature, and resolves the Telegram user to a canonical Sellify user.
- A user with one membership receives a tenant-scoped session. A user with zero or multiple memberships receives a short-lived, one-time onboarding/tenant-selection challenge.
- `POST /auth/select-tenant` exchanges a valid membership selection or challenge for a tenant-scoped session.
- `POST /auth/accept-invite` uses the recipient's own Telegram identity proof to redeem a role-scoped invitation.
- `POST /auth/pair` redeems an owner-approved, one-time pairing code. The current implementation creates a new internal user with a null Telegram ID and a generic “Paired device” identity, then issues a tenant-scoped session.
- Pairing therefore proves possession of an owner-issued pairing code and approval, not the real-world identity of the person holding the device.

**Implication:** Telegram is currently a channel-specific proof adapter. It must not be treated as Sellify's universal person identity. Pairing must not be represented as verified human identity.

### 2.3 Session and device lifecycle

- Default session lifetime is seven days, configurable through `SELLIFY_SESSION_TTL_MS` with a five-minute lower bound.
- Session bearer tokens are 32 random bytes encoded as base64url; only a token hash is stored in SQLite.
- `POST /auth/logout` revokes the current session.
- Device revocation marks the device revoked and revokes its sessions; the authentication query checks device status on each request.
- The browser client stores the session token in its persisted application config and sends it as a Bearer token in the Authorization header.
- The app's configuration persistence uses the existing IndexedDB-backed storage layer, with local-storage compatibility/migration paths.

**Implication:** The token-hash and server-side revocation foundations are useful. However, a long-lived bearer token persisted in browser-accessible storage is exposed to successful same-origin script execution (including XSS). A passkey does not by itself solve this post-authentication session-token exposure.

### 2.4 Authorization

- `backend/lib/authorization.js` is the central tenant-context policy.
- `requireSession` and `requireTenantAuth` authenticate Sellify-issued tenant sessions.
- The central `authorize(actor, organization, location, resource, action)` policy evaluates tenant/resource context.
- Existing tenant roles and memberships are not platform-global operator grants.
- No verified platform-global reviewer/operator identity authority is present in this audit baseline.

**Implication:** First-party identity work must preserve the separation between person authentication, tenant membership, and platform-scoped operator grants. Do not reuse tenant owner roles as platform administration.

### 2.5 Rate limiting and deployment boundary

The server has a per-IP, in-memory fixed-window limiter applied before route dispatch. It distinguishes writes from reads, but it is process-local and resets on restart. The source explicitly notes that horizontally scaled deployments require a shared store.

**Implication:** Authentication and credential lifecycle endpoints need explicit abuse-case budgets and durable/distributed enforcement before production rollout. The existing general limiter is not evidence of robust per-account, per-credential, or per-challenge protection.

### 2.6 Runtime dependencies

`backend/package.json` declares zero external runtime dependencies and Node.js `>=24`. No WebAuthn or OIDC verification library is declared.

**Implication:** Avoid adding a dependency casually, but do not preserve zero dependencies at the expense of implementing cryptographic protocols by hand. If WebAuthn is selected, use a maintained relying-party implementation and review its Node 24 support, maintenance, advisories, transitive dependency footprint, and license.

## 3. Material gaps before first-party human sign-in

1. **No general first-party credential proof:** No passkey, password, email OTP, or phone OTP human sign-in flow was verified in the audited code.
2. **No credential registry/lifecycle:** No verified WebAuthn credential storage, multiple-credential support, credential rotation, or credential removal flow.
3. **Recovery is not solved:** No high-assurance lost-all-credentials recovery protocol was verified. Email/phone possession alone must not silently merge identities or grant privileged access.
4. **Browser session exposure:** The bearer token is persisted in browser-accessible application storage. Threat-model XSS, browser extensions, shared devices, backup/export and device compromise.
5. **Platform operator identity is separate work:** Tenant-bound sessions cannot be repurposed as a global operator session.
6. **Pairing identity semantics:** A paired device's generated internal user is not a verified person. Future ownership transfer, staff accountability, recovery and audit need an explicit claim/link process.
7. **Abuse controls:** The general in-memory IP limiter is not sufficient evidence for credential-specific throttling, distributed deployments, enumeration resistance or recovery abuse protection.
8. **Client compatibility:** No proof has been collected for WebAuthn in Chrome Android, Samsung Internet, installed/non-installed PWA, Telegram WebView, and a future native Android Credential Manager client.

## 4. Recommended target boundary

Keep the following authorities inside Sellify:

- Canonical internal person ID.
- Credential records and credential lifecycle (if first-party credentials are adopted).
- Session issuance, expiry, rotation, revocation and device/session inventory.
- Organizations, memberships, invitations and delegated access.
- Buyer, seller, supplier and partner participation relationships.
- Platform operator grants and reviewer separation of duties.
- Central authorization and immutable audit provenance.

Treat authentication methods as replaceable proof adapters:

- Telegram Mini App verification for the Telegram channel.
- First-party passkeys as a candidate human sign-in method, subject to a compatibility and security POC.
- Optional OIDC federation for enterprise SSO, never a mandatory prerequisite for public Marketplace access.
- Separate machine credentials for service-to-service access.

Do not create accounts or link identities automatically by email, phone, name, device fingerprint, Telegram username, or matching profile attributes. Linking must require explicit user intent, proof of control of both sides, and an auditable operation.

Public Marketplace discovery and browsing should remain available without sign-in. Guest buyer principals should remain Sellify-issued, narrowly scoped, and revocable; they are not full human accounts.

## 5. POC sequence and evidence gates

### Gate A — Session and client threat model

- Trace every login, onboarding, pairing, invitation, tenant-selection, logout, session-expiry and device-revocation route.
- Map all token persistence locations, including IndexedDB, localStorage migration, browser caches, logs, error reporting and backup/export.
- Review CSRF/CORS, origin policy, HTTPS assumptions, XSS controls, content security policy, request limits, proxy trust and rate-limit behavior.
- Test session revocation and expiry against every protected route.
- Decide whether a same-origin HttpOnly cookie/BFF session can reduce browser token exposure without breaking offline-first behavior; retain a clear offline/online boundary.

### Gate B — Passkey library and platform compatibility

- Compare maintained Node WebAuthn relying-party libraries against Node 24, security advisories, maintenance, supported algorithms, license and dependency footprint.
- Do not implement WebAuthn signature, challenge, origin, RP-ID or attestation verification manually.
- Test registration and authentication on desktop browsers, Chrome Android and Samsung Internet.
- Test installed and non-installed PWA contexts independently.
- Treat Telegram WebView and native Android Credential Manager as separate compatibility targets; do not infer support from Chrome.
- Use synthetic accounts and credentials only.

### Gate C — Isolated proof-of-concept

If Gates A and B support proceeding, implement a separate, non-production POC with:
- challenge creation, expiry and one-time consumption;
- RP ID/origin binding and strict challenge verification;
- multiple passkeys per canonical user;
- credential counter/backup metadata handling as required by the selected library;
- credential removal and revocation;
- session issuance using existing Sellify session authority;
- rate limiting, replay, cross-origin, malformed payload and concurrency tests;
- no changes to production login routes or existing users.

### Gate D — Recovery and operations

Before any production adoption, prove:
- adding a second passkey or alternate recovery method;
- lost-device and lost-all-credentials recovery with high assurance;
- explicit proof and consent for account linking;
- privileged-action step-up;
- session/device inventory and global revocation;
- operator bootstrap, dual control, break-glass and immutable audit;
- user support and incident response procedures.

## 6. Decisions intentionally not made

This audit does not approve:
- a mandatory OIDC provider;
- a production passkey rollout;
- password authentication;
- email/phone OTP as a primary identity authority;
- a production schema migration;
- changes to existing Telegram sign-in;
- platform operator runtime implementation;
- changes to guest checkout or buyer-principal behavior.

## 7. Source locations inspected

- `backend/lib/store-sqlite.js`: `createSession`, `authenticateSessionToken`, `revokeSession`, `revokeDevice`, auth challenge and pairing challenge lifecycle.
- `backend/server.js`: `requireSession`, `requireTenantAuth`, Telegram auth verification and route handlers, tenant selection, logout, pairing, global rate limiter.
- `backend/lib/authorization.js`: central tenant-context authorization policy.
- `backend/package.json`: zero runtime dependencies and Node >=24.
- `app/src/auth/tenant.js`: auth bootstrap, session persistence, tenant selection, pairing and invitations.
- `app/src/platform/telegram.js` and `app/src/platform/telegram-buyer-identity-contract.js`: Telegram adapter and server-verifiable initData contract.
- `app/src/storage/json.js` and `app/src/storage/idb.js`: application config persistence path.

**Conclusion:** Sellify already owns the core session and authorization authorities. Preserve them. The next proof should evaluate first-party passkeys as one optional credential adapter, while treating browser token storage, recovery, paired-device identity semantics and platform-operator separation as first-class design constraints.