# WebAuthn Library Evaluation and First-Party Passkey POC Gates

**Status:** Candidate selected for isolated evaluation; not approved for production  
**Baseline:** Sellify main at `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Decision scope:** WebAuthn implementation library and POC constraints only

## 1. Decision

Select `@simplewebauthn/server` plus `@simplewebauthn/browser` as the leading implementation candidate for an isolated, non-production Sellify passkey proof-of-concept.

Pin the POC server package to **14.2.1** for initial evaluation. Do not use floating versions. Re-check npm metadata, release notes, advisories, lockfile resolution and transitive dependency audit at the time the POC branch is created and again before any production adoption.

This is a library candidate decision, not a decision to deploy passkeys, add a production dependency, change sign-in, or migrate existing users.

## 2. Evidence reviewed

### Runtime and maintenance

- The upstream project states support for Node LTS 22.x and higher; Sellify's backend baseline is Node >=24. This satisfies the declared runtime floor, but CI must still prove actual Node 24 compatibility in Sellify's execution context.
- The upstream project maintains separate server and browser packages, allowing server-side verification to stay in Sellify's Node backend and browser ceremony code to remain client-side.
- npm currently lists 14.2.1 as latest, MIT licensed, with 10 direct package dependencies. This is a manageable candidate footprint, not a security certification.
- Upstream releases are actively published and signed release tags are visible. The project advertises FIDO conformance server tests.

### Security advisory review

The upstream repository currently lists three advisories for `@simplewebauthn/server`:

| Advisory | Severity | Affected versions | Patched versions |
|---|---|---|---|
| GHSA-j3h4-m3m2-7p7j — untrusted attestation certificate can trigger server-side HTTP requests | Moderate | 14.0.1 | 14.0.2 |
| GHSA-2g3p-m8c9-hhwh — rejected registration can poison process-wide CRL cache | Moderate | 14.0.1 | 14.0.2 |
| GHSA-6hxq-p678-4hr2 — certificate chain trust-anchor validation | Low | versions before 13.3.1 | 13.3.2 |

Version 14.2.1 is later than the published fixed versions for these advisories. This does not prove that it is free of other vulnerabilities. CI must run dependency/security scanning against the exact resolved tree and preserve the lockfile.

### Protocol and implementation guidance

- WebAuthn requires a secure context (HTTPS outside localhost).
- Credentials are scoped to a relying-party ID (RP ID); the server must explicitly verify expected RP ID and exact allowed origin(s), not derive trust from untrusted request headers.
- The server stores credential IDs and public keys; private keys remain with authenticators/credential managers.
- The upstream server documentation recommends a dedicated credential table connected to the application's internal user model.
- The upstream package supports Node LTS 22+ and provides server-side option generation and response verification.
- OWASP recommends a maintained implementation rather than custom CBOR, COSE, attestation or assertion cryptography.

## 3. Security posture for Sellify POC

### Use no attestation by default

Configure registration with `attestationType: 'none'` for the initial POC. Sellify does not need to identify the authenticator manufacturer to authenticate a person. Avoid collecting device/manufacturer attestation unless a later, explicit risk requirement justifies it.

This also avoids unnecessarily exercising attestation-certificate and certificate-revocation code paths in a first-party account sign-in POC. It does not remove the need to validate every other registration and authentication property.

### Required server validation

- Use a fixed server-configured RP ID and an explicit allowlist of exact HTTPS origins.
- Never derive expected origin, RP ID, callback host, or trusted scheme from untrusted `Host`, `Origin`, or forwarded headers.
- Generate cryptographically random, one-time challenges with short expiry; bind each challenge to ceremony type, intended canonical user where applicable, and server-side session/flow.
- Consume challenge atomically exactly once; reject replay and concurrent reuse.
- Verify challenge, origin, RP ID, ceremony type, user presence, and user verification according to the ceremony policy.
- For registration, bind the credential to the already authenticated canonical Sellify user; no public self-registration that silently creates or links an account.
- For authentication, resolve the credential ID to exactly one active credential and canonical user; reject unknown, revoked or ambiguous credentials.
- Persist credential ID, public key, signature counter, transports, backup eligibility/state and timestamps according to the library's documented data model. Keep WebAuthn user handle opaque and separate from email/phone.
- Do not treat a signature counter alone as definitive clone detection for synced/multi-device credentials; use library guidance and record risk signals without false-positive lockouts.
- Never log raw attestation/assertion payloads, challenge secrets, bearer tokens, or personal identifiers unnecessarily.

### Identity and authorization boundary

- WebAuthn authenticates control of a credential for a Sellify RP; it does not itself prove a legal name, business authority, email ownership or seller status.
- Continue using Sellify's canonical `users` table and current session authority.
- Keep tenant memberships, platform grants, buyer/seller/supplier/partner participation and authorization inside Sellify.
- Do not create or merge users based on email, phone, display name, device identity, or credential-provider account.
- Adding a passkey to an existing account requires an authenticated session and a fresh step-up ceremony.
- Account recovery and credential linking remain separate high-assurance workflows and are not solved by the passkey library.

## 4. POC isolation boundary

The POC must be a separate branch and test harness. It must not be mounted into the production route registry or called by current sign-in/onboarding routes.

- No production schema migration.
- No production dependency or lockfile changes.
- No new production authentication endpoint.
- No account creation, linking, membership mutation or platform operator provisioning.
- Use synthetic users and ephemeral in-memory or temporary test storage only.
- Bind the test server to localhost in CI.
- Keep test-only routes inaccessible from production builds.
- Use a separate test RP ID/origin; never guess or reuse a production RP ID.
- Install pinned dependencies only inside the POC test job until a production dependency decision is approved.
- Fail the workflow if POC files are imported by production entry points or test-only route flags are enabled in production.

## 5. Test strategy

### Server-side unit/integration tests

1. Valid registration and authentication ceremony using a real browser virtual authenticator.
2. Wrong challenge, expired challenge, reused challenge and concurrent challenge consumption.
3. Wrong origin, wrong RP ID, malformed response, wrong ceremony type and invalid user-verification state.
4. Credential ID collision, unknown credential, revoked credential, duplicate registration and cross-user credential binding.
5. Session issuance only after successful assertion verification.
6. Session expiry/revocation still enforced by the existing Sellify session authority.
7. No session issued from client-supplied user ID, email, tenant ID, role, or membership claims.
8. Multi-credential user, credential removal and session/device revocation.
9. Attestation set to none; malformed or unexpected attestation rejected safely.
10. Replay, concurrency, request-size, rate-limit and enumeration-resistance tests.
11. Dependency audit and Node 24 compatibility test.

### Browser and device matrix

| Environment | Required proof |
|---|---|
| Desktop Chromium | Registration, discoverable credential sign-in, cancellation and recovery UX |
| Chrome Android on Samsung A51 | Registration and sign-in using platform/credential-manager UI |
| Samsung Internet on Samsung A51 | Independent registration and sign-in proof; do not infer from Chromium |
| Installed PWA | Registration/sign-in in installed app context |
| Non-installed PWA/browser tab | Registration/sign-in in ordinary browser context |
| Telegram WebView | Separate compatibility test; do not assume support or cross-origin behavior |
| Native Android app | Separate future Credential Manager integration and Digital Asset Links validation; not part of web POC |

A successful Playwright virtual-authenticator test proves protocol integration in the test browser only. It does not prove compatibility on the user's Samsung device. Record actual device/browser/OS versions and observed behavior.

## 6. Session storage and XSS are a separate gate

The current PWA persists the Sellify bearer session token in browser-accessible application config (IndexedDB, with localStorage fallback) and sends it as a Bearer token. Passkeys do not protect an already-issued bearer token from successful same-origin script execution.

Before any rollout, audit and test:
- Content Security Policy and security headers on the actual production-served HTML and API responses.
- Inline scripts/styles and third-party script exposure; the current app shell includes a Telegram script and inline style/script content, so CSP must be designed around the real page rather than added as a breaking header.
- DOM XSS sinks, template rendering, dependency supply-chain and service-worker update integrity.
- Token theft via XSS, browser extensions, shared-device access and local profile compromise.
- Whether an online-only HttpOnly Secure SameSite cookie/BFF session can be introduced for online authenticated operations without breaking offline-first workflows.
- Offline state must remain local/pending and never be treated as server-accepted because a credential was cached.

Do not claim an HttpOnly cookie is a drop-in replacement: it requires CSRF/origin protections, cookie lifecycle design, cross-origin deployment review, and a separate offline/session model.

## 7. Explicit no-go conditions

Do not promote the POC if any of these remain unresolved:
- no stable Sellify RP domain and origin allowlist;
- no safe recovery for lost-all-credentials cases;
- no account-link proof/consent design;
- no browser token/XSS mitigation plan;
- POC depends on a hosted identity provider or credential vendor API;
- WebView/device compatibility is assumed rather than tested;
- any test-only endpoint can be reached in production;
- security scans or exact-head CI fail;
- package version is affected by an unpatched advisory;
- no operator step-up and separate platform grant model for privileged moderation.

## 8. Final recommendation

Proceed with an isolated POC using pinned `@simplewebauthn/server@14.2.1` and the matching browser package, with `attestationType: 'none'`, synthetic data, fixed localhost RP/origin, and virtual-authenticator automation. Do not add the package to Sellify's production dependency graph yet.

The architecture remains provider-minimized: Sellify owns canonical identity, credential registration, sessions, recovery, organization relationships and authorization. Passkeys are one optional authentication method. The authenticator or passkey manager may be supplied by the device ecosystem, but no external OIDC identity provider is required.

## 9. References

- SimpleWebAuthn server docs: https://simplewebauthn.dev/docs/packages/server
- SimpleWebAuthn browser docs: https://simplewebauthn.dev/docs/packages/browser
- SimpleWebAuthn upstream repository: https://github.com/MasterKale/SimpleWebAuthn
- npm package metadata: https://www.npmjs.com/package/@simplewebauthn/server
- Release history: https://github.com/MasterKale/SimpleWebAuthn/releases
- Security advisories: https://github.com/MasterKale/SimpleWebAuthn/security/advisories
- GHSA-j3h4-m3m2-7p7j: https://github.com/MasterKale/SimpleWebAuthn/security/advisories/GHSA-j3h4-m3m2-7p7j
- GHSA-2g3p-m8c9-hhwh: https://github.com/MasterKale/SimpleWebAuthn/security/advisories/GHSA-2g3p-m8c9-hhwh
- GHSA-6hxq-p678-4hr2: https://github.com/MasterKale/SimpleWebAuthn/security/advisories/GHSA-6hxq-p678-4hr2
- MDN Web Authentication API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API
- MDN Passkeys: https://developer.mozilla.org/en-US/docs/Web/Security/Authentication/Passkeys
- OWASP Passkey Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Passkey_Security_Cheat_Sheet.html
- Google passkey developer guide: https://developers.google.com/identity/passkeys/developer-guides

**No production code, dependency, schema, migration, route, user record, or deployment is changed by this document.**