# Sellify isolated WebAuthn lab

This directory is an isolated, non-production protocol proof-of-concept.

## Hard isolation rules

- It is not imported by `backend/server.js`, the PWA, or any production entry point.
- It uses a single synthetic user, a SQLite challenge/credential store, and a localhost-only RP.
- The SQLite file path is supplied explicitly through `WEBAUTHN_DB_PATH`; no database is written into the repository by default.
- It does not create Sellify users, sessions, tenant memberships, buyer principals, platform grants, or account links.
- It is not a login option and does not change existing Telegram or guest flows.
- The server refuses to start unless `WEBAUTHN_POC=1` and refuses `NODE_ENV=production`.
- No production schema, dependency manifest, or lockfile is changed.

## Run locally

From this directory, using Node 24:

```sh
npm install
npm test
```

The automated test command first exercises the SQLite storage contract, then builds the browser bundle, launches the local-only server against a temporary SQLite file, launches Chromium with a virtual internal authenticator, and tests registration, authentication, response headers, and one-time challenge replay rejection. The server requires an explicit `WEBAUTHN_DB_PATH` and remains localhost-only in this POC. For a manual server start, set `WEBAUTHN_DB_PATH` to a durable file path and set `WEBAUTHN_POC=1` and `NODE_ENV=test` before running `node server.mjs`.

## What this proves

A successful CI run proves that the selected SimpleWebAuthn packages can complete a WebAuthn registration and authentication ceremony in the CI Chromium virtual authenticator under the isolated localhost configuration.

It does **not** prove:
- real-device compatibility on Samsung A51;
- Chrome Android or Samsung Internet behavior;
- Telegram WebView support;
- native Android Credential Manager integration;
- safe account recovery or identity linking;
- production session storage, XSS posture, authorization, or operational readiness;
- multi-instance deployment against a shared network filesystem or horizontally scaled storage.

## Required next device checks

Record the exact Android version, browser name/version, installed-PWA status, and outcome for:
1. Chrome Android registration and subsequent sign-in.
2. Samsung Internet registration and subsequent sign-in.
3. Installed PWA versus ordinary browser tab.
4. Cancellation, credential not found, user-verification failure, and credential removal.

Do not use real customer accounts or production credentials in this lab.

## Storage contract and deployment boundary

The lab defines its provider-neutral method contract in `storage-contract.mjs`; `storage-sqlite.mjs` is the current Track A adapter. The adapter uses Node.js 24's built-in `node:sqlite` API, matching the existing Sellify backend runtime direction without adding a native npm dependency. It persists multiple independent challenges per ceremony type, keyed by ceremony kind and exact challenge value. Credential revocation is represented by a retained `revoked_at` tombstone; active credential lookup and listing exclude revoked records, and revocation is scoped to the supplied internal user ID. The untrusted WebAuthn clientDataJSON challenge is used only to locate its server-side record; SimpleWebAuthn remains authoritative for challenge, origin, RP ID, and ceremony verification. SQLite transactions conditionally consume the exact challenge and update credential counters. The v1-to-v2 schema migration preserves any unexpired challenge. A future adapter can replace SQLite by implementing the same contract without changing the ceremony routes.

This is a single-host persistent-file design. The adapter creates a missing database directory with owner-only permissions and refuses an existing directory that is accessible to group or other users. It creates the database file before SQLite opens it with owner-only permissions and tests the SQLite WAL/SHM sidecars too. A future hosted lab must use a durable local volume, one active application instance, backups, restrictive filesystem permissions, and an explicit database path. Do not put the SQLite file on an arbitrary network filesystem or assume it can be shared safely across horizontally scaled instances. The `revokeCredential` storage primitive is not exposed as an HTTP route. A future application service must authenticate the requester and independently authorize ownership before supplying the user ID; this adapter method is not an authorization mechanism. Revocation is one-way in this lab: re-enrollment creates a new credential record rather than reactivating a revoked one. The storage contract is intentionally isolated from production Sellify identity and schema.


### Credential revocation semantics

A revoked credential remains as a tombstone (`revoked_at`) for lifecycle traceability and is excluded from active credential lookup and listing. The authentication counter update also requires `revoked_at IS NULL`, so a credential revoked after an earlier lookup cannot complete that in-flight authentication. The conditional update and challenge consumption share one transaction; a revocation race therefore fails authentication without consuming its challenge.

This primitive prevents future authentication with that credential. It does not, by itself, revoke sessions that may already have been issued by a separate application session service. A future Sellify integration must define and enforce that session policy explicitly (for example, revoke sessions established through the affected credential, or require a documented step-up/re-authentication policy). Revoking one passkey must not silently revoke unrelated credentials or change organization memberships, platform grants, or business participation. Account recovery and identity linking remain separate proof-and-authorization workflows.
