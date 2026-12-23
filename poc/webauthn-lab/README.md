# Sellify isolated WebAuthn lab

This directory is an isolated, non-production protocol proof-of-concept.

## Hard isolation rules

- It is not imported by `backend/server.js`, the PWA, or any production entry point.
- It uses a single synthetic user, in-memory challenge/credential stores, and a localhost-only RP.
- It does not create Sellify users, sessions, tenant memberships, buyer principals, platform grants, or account links.
- It is not a login option and does not change existing Telegram or guest flows.
- The server refuses to start unless `WEBAUTHN_POC=1` and refuses `NODE_ENV=production`.
- No production schema, dependency manifest, or lockfile is changed.

## Run locally

From this directory, using Node 24:

```sh
npm install
npm run test
```

The test builds the browser bundle, launches the local-only server, launches Chromium with a virtual internal authenticator, and tests registration, authentication, response headers, and one-time challenge replay rejection.

## What this proves

A successful CI run proves that the selected SimpleWebAuthn packages can complete a WebAuthn registration and authentication ceremony in the CI Chromium virtual authenticator under the isolated localhost configuration.

It does **not** prove:
- real-device compatibility on Samsung A51;
- Chrome Android or Samsung Internet behavior;
- Telegram WebView support;
- native Android Credential Manager integration;
- safe account recovery or identity linking;
- production session storage, XSS posture, authorization, or operational readiness.

## Required next device checks

Record the exact Android version, browser name/version, installed-PWA status, and outcome for:
1. Chrome Android registration and subsequent sign-in.
2. Samsung Internet registration and subsequent sign-in.
3. Installed PWA versus ordinary browser tab.
4. Cancellation, credential not found, user-verification failure, and credential removal.

Do not use real customer accounts or production credentials in this lab.
