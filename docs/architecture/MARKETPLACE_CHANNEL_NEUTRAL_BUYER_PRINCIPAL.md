# Marketplace Channel-Neutral Buyer Principal

## Status

Implemented as an additive guest-buyer continuity capability on the current SQLite backend. This document records the implemented slice; it is not a certification of the complete Public Marketplace or all future buyer identity and account-linking journeys.

## Governing product boundary

Sellify Marketplace is a public, hybrid commerce and sourcing network powered by Commerce OS. The buyer-facing experience is not restricted to the current PWA shell or any single distribution channel.

The buyer principal introduced here is channel-neutral. It is not a Telegram identity, seller account, Sellify tenant membership, seller customer record, or substitute for a future authenticated buyer account. A guest buyer can browse publicly and receives a principal/session when the current PWA begins direct checkout. The same API contract can be used by other first-party clients and governed channel adapters.

## Canonical boundaries

- Marketplace buyer continuity is separate from seller participation and seller-organization membership.
- A guest buyer principal represents a public Marketplace actor; it does not grant seller, supplier, partner, or platform permissions.
- A browser-supplied `buyer_id`, `buyer_identity`, or staff/customer profile ID is not accepted as proof of buyer identity by the public checkout HTTP handler.
- The backend resolves the principal from the opaque `X-Marketplace-Buyer-Session` token and persists only its SHA-256 token hash.
- The canonical Commerce MarketplaceOrder remains the order authority. The principal is a buyer reference on that record, not a second order store.
- Existing tracking-token access remains independent and unchanged. A tracking token is still required for public order tracking.
- Existing authenticated Sellify user and verified external-channel checkout paths remain compatibility paths. The current Telegram adapter is preserved as one optional channel; it does not define the principal model or roadmap.
- No email/phone equality or client-supplied identity value automatically links or merges buyer principals.

## Persistence

Migration 105 adds:

- `marketplace_buyer_principals`: buyer actor lifecycle and timestamps.
- `marketplace_buyer_sessions`: opaque token hash, principal reference, expiry, last-seen and revocation fields.
- `marketplace_orders.buyer_principal_id`: nullable FK for orders created under a guest principal.

Historical Marketplace orders remain unchanged with a NULL principal reference. Existing `buyer_identity` remains for compatibility and current rate-limit/idempotency behavior. Requests that omit all authenticated buyer context and do not use the new session contract remain on a temporary `legacy-anonymous` compatibility identity; client IDs are ignored there too, so this path is not durable buyer continuity and should be retired as channel clients adopt the session contract. New guest checkout uses the server-derived identity `marketplace_buyer:<principal-id>`; client-supplied identity strings do not influence it.

The default guest session lifetime is 90 days and can be configured with `SELLIFY_MARKETPLACE_BUYER_SESSION_TTL_MS`. Raw session tokens are returned once at issuance and are never persisted in SQLite.

## API

- `POST /api/marketplace/buyer-session`: creates a guest principal and opaque session token when no buyer-session header is supplied. With a valid existing token, it returns the principal and expiry metadata without reissuing the secret.
- `GET /api/marketplace/buyer/orders`: returns the authenticated guest principal's Marketplace order activity across sellers. It does not accept a buyer ID in the path or query. Its seller display projection joins canonical Organization records, not Telegram/chat tenant identifiers, and omits internal seller/channel IDs from the buyer response.
- `POST /api/marketplace/buyer-session/revoke`: revokes the presented buyer session; subsequent use fails closed. The PWA refuses local revocation while an unresolved API checkout intent remains queued, so a potentially committed order is not orphaned.
- `POST /api/marketplace/checkout`: accepts `X-Marketplace-Buyer-Session`; the server resolves the principal and ignores client-provided buyer identity fields for that path.
- CORS preflight allows the buyer-session header for separately hosted first-party clients. No cookie credentials or wildcard credential CORS are introduced.

## Current PWA integration

The reusable `app/src/marketplace/buyer-session.js` client contract stores the opaque buyer-session token in IndexedDB, with localStorage fallback, and exposes buyer activity retrieval and session revocation for future buyer-facing surfaces. First-time issuance is coordinated across same-origin tabs with the Web Locks API when available: each tab acquires the same exclusive lock, re-reads IndexedDB/localStorage after acquiring it, and only issues a session if no other tab has persisted one. In browsers without Web Locks, issuance remains functional and reuses a token already stored at the time of its read, but simultaneous first issuance across tabs is not guaranteed to converge; the implementation deliberately does not emulate a distributed lock with a localStorage lease. The current PWA checkout client imports this shared contract and reuses the token for the exact pending checkout retry. The existing idempotency key and request payload behavior remain intact. The backend derives buyer identity from the session rather than trusting the PWA's former local `web_user` or profile-derived ID. Pending checkout intent is not cleared on an invalid/expired buyer session or an idempotency-key conflict across principals, because either can indicate an unresolved earlier commit; recovery must not silently abandon a possibly-created order. Session issuance is covered by the backend's existing per-IP write limiter. This browser storage is a bearer credential available to same-origin JavaScript (including any successful XSS); it is not an HttpOnly cookie or hardware-backed secret store. The current client path therefore depends on the app's existing XSS defenses and should be upgraded to a first-party HttpOnly cookie where the eventual Marketplace/API origin topology supports it, while native clients should use platform secure storage. The server contract remains channel-neutral so those transports can be added without changing buyer principal or Commerce ownership.

## Deliberate limitations and next gates

This slice does not yet implement:

- verified email/phone contact ownership and account recovery;
- explicit linking of a guest principal to a signed-in person or an external identity;
- cross-device buyer account continuity;
- authenticated Buyer Workspace profile, saved items, messages, RFQs, proposals or dispute access;
- full Buyer Workspace UI and the broader buyer journeys (the current My Activity panel is only an order-history slice);
- migration/linkage of historical orders created under legacy client identities.

These are not reasons to narrow the Marketplace vision. They are separate capabilities with explicit identity proof, authorization, privacy, lifecycle and recovery requirements. In particular, an expired or lost guest token does not silently recover an account from a phone number or email. The existing per-order tracking token remains the independent recovery/visibility path for historical orders.

## Verification

The cross-tab client regression covers concurrent simulated tabs converging on one persisted token when Web Locks are available, a later tab reusing the token without another issuance, lock rejection followed by a successful retry, and the functional sequential fallback when Web Locks is unavailable. The fallback test does not claim race-free concurrent behavior.

The focused HTTP regression covers:

- two visitors receive different principals and session tokens;
- a forged client buyer ID/identity does not control the persisted order principal;
- raw session tokens are not stored;
- same-principal checkout replay returns the original order;
- cross-principal replay of the same idempotency key is rejected;
- a second principal cannot retrieve the first principal's My Activity;
- invalid and expired session tokens fail closed;
- session revocation immediately blocks subsequent My Activity access.

The focused regressions run directly in the dedicated Node 24 Marketplace workflow; no package script or historical package hash snapshot is changed.
