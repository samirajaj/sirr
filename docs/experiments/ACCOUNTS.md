# Local account access

[Account story #98](https://github.com/samirajaj/sirr/issues/98) · [Local conversation #100](https://github.com/samirajaj/sirr/issues/100) · ADM-01–05, MSG-01–07, MED-01–03, DEC-01/02/12

The isolated account trial uses a new PostgreSQL database for each invocation. No test route is part of the public website or NestJS entrypoint. A successful account login grants access to the directory, never a messaging key. The administrator sees one conversation row per provisioned user. A user sees only their own row.

## Run the checks

Use Node 26, the [workspace installation](../../README.md#run-the-foundation-preview), Docker with Linux containers, the PostgreSQL 17 development image and the PostgreSQL 18 image for temporary TLS. Keep the optional dependencies outside the application workspace.

```sh
npm install --prefix .local/sirr-m0 --ignore-scripts --no-audit --no-fund --save-exact @simplewebauthn/server@14.2.1 @simplewebauthn/browser@14.2.0 playwright@1.65.1 esbuild@0.27.4 ts-mls@2.0.1 @noble/curves@2.5.1
pnpm --filter @sirr/server... --filter @sirr/i18n build
node scripts/spikes/accounts/check.mjs
```

Set `SIRR_TEST_BROWSER` to `chrome` or `msedge`. The automated flow uses temporary browser profiles with a virtual authenticator, simulated microphones and synthetic credentials. Use the automated path to avoid enrolling a real authenticator. The independent coordinator tests run with `node --test scripts/spikes/accounts/pairing.test.mjs` as part of `pnpm test` and need no database or browser.

## Explore the local interface

Run `pnpm accounts:local` in a private interactive terminal. Open the printed localhost address with a dedicated test profile. The certificate is temporary and self-signed. Never install it as a trusted root or turn off certificate checks globally. Use a disposable test authenticator only. A real passkey created on a test device can outlive the local database.

1. Choose **Set up administrator**. Enter the one-time setup code and a test password of at least 15 characters. Complete verified registration within five minutes. The setup code expires after ten minutes and is spent when registration starts. Restart the disposable trial if registration is cancelled.
2. Sign in as `admin` with that password and the registered factor. Create a test user. Confirm each management action with the registered authenticator.
3. The temporary password is shown once for up to one minute. Use a separate test profile for that user. The password expires after 24 hours or the end of the trial. A successful claim permits only logout or password replacement for up to five minutes. Reauthenticate with the replacement.
4. Choose **Open conversation** on both sides. Read the retention notice. The administrator must confirm this specific request with the registered authenticator. Compare all eight groups of characters over a trusted call or in person. Close on any mismatch. Each person must independently confirm within five minutes.
5. Exchange synthetic text. Use the automated test for recordings. The local demo caps plaintext recordings at 990,000 bytes and encrypted transfers at 1,000,000 bytes. It displays the latest 150 messages. Closing the conversation removes the local group state. Both profiles must pair again to exchange new messages.
6. Disable the user during a conversation. Reactivate the user and pair again. The old session, messages and recording must remain inaccessible. Resetting the password also revokes prior access.
7. Sign out and stop with Ctrl+C. Normal shutdown removes the generated database and its volume. The launcher stops after 55 minutes at most.

## Local results

On 2026-12-30 Chrome 158 and Edge 159 on Windows passed the automated path with PostgreSQL 17 and a virtual authenticator. The two profiles used an Arabic administrator screen and an English user screen at 320 CSS pixels. The run required registration, a fresh assertion on management operations, a password change and a second sign-in. Direct requests with a missing request token, no active assertion, a restricted session or the wrong role were denied.

Disabling, reactivating and resetting the user never restored the original session. Consuming the replacement temporary credential and signing out prevented reuse. The fixture checks for two accounts, one conversation, six successful administrative and password events and no remaining history grants. Both browser sessions and database volumes are removed at the end of each run.

Chrome and Edge each exchanged five text messages and two short recordings in a single pairing. Both players advanced during muted playback. Markup appeared as literal text. One confirmation left both browsers without messaging access. Disabling the member revoked both messaging sessions. After reactivation, the next pair displayed a different code and empty history. Both clients received HTTP 404 for the earlier recording and could read a newly sent message.

## What a pairing grants

The [local coordinator](../../scripts/spikes/accounts/pairing.mjs) accepts a single user and the designated administrator. Each browser generates a new device identity and key package. The comparison covers the conversation and the ordered roster. The browser uses the [MLS adapter](../../scripts/spikes/device.mjs) to validate the participants. The automated comparison exercises the interface. A real independent identity check requires two people.

The server enrolls both devices transactionally at the next message and checks both grants before issuing each messaging cookie. The [client](../../apps/web/components/managed-channel.ts) serializes operations on the group, polls authorized pages and opens recordings on demand. A conversation expires after at most 15 minutes. Explicit close revokes both sessions. An abandoned tab can leave a pending or active pairing until expiry. The test database keeps ciphertext until shutdown. This launcher creates no backups.

Fresh login alone cannot open a chat. New devices get future messages only. The separate [archive and restore trials](MANAGED.md) are not integrated here. This experiment provides no durable device continuity, history transfer, offline mailbox, independent interoperability assessment, physical microphone qualification or production messaging endpoint.

## Boundaries

The trial uses [Node Argon2id](https://nodejs.org/api/crypto.html#cryptoargon2algorithm-parameters-callback) with a fresh 16-byte salt per password, 19 MiB, two passes and one lane, following the [password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). It bounds concurrent work and per-minute login attempts on loopback. [SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server) checks the expected origin, relying party and user verification. One-use challenges remain bound to a specific session and action. Cookies use the host prefix, HTTPS, HttpOnly and SameSite Strict. The server checks exact origin and a session-bound request token.

The credential directory, successful administrative events and session records are disposable. The authenticator verification key and session state live in process memory. This does not implement operator recovery, backup authenticators, durable auditing, distributed rate controls, refresh rotation, production device enrollment or independent protocol review. See [ADR 004](../architecture/adr/004-browser-sessions.md) before any deployment.
