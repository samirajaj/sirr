# Local account access

[Account story #98](https://github.com/samirajaj/sirr/issues/98) · ADM-01–05, DEC-02/12

The isolated account trial uses a new PostgreSQL database for each invocation. No test route is part of the public website or NestJS entrypoint. A successful account login grants access to the directory, never a messaging key. The administrator sees one conversation row per provisioned user. A user sees only their own row.

## Run the checks

Use Node 26, the [workspace installation](../../README.md#run-the-foundation-preview), Docker with Linux containers, the PostgreSQL 17 development image and the PostgreSQL 18 image for temporary TLS. Keep the optional dependencies outside the application workspace.

```sh
npm install --prefix .local/sirr-m0 --ignore-scripts --no-audit --no-fund --save-exact @simplewebauthn/server@14.2.1 @simplewebauthn/browser@14.2.0 playwright@1.65.1 esbuild@0.27.4
pnpm --filter @sirr/server... build
node scripts/spikes/accounts/check.mjs
```

Set `SIRR_TEST_BROWSER` to `chrome` or `msedge`. The automated flow uses temporary browser profiles with a virtual authenticator and synthetic credentials. Use the automated path to avoid enrolling a real authenticator.

## Explore the local interface

Run `pnpm accounts:local` in a private interactive terminal. Open the printed localhost address with a dedicated test profile. The certificate is temporary and self-signed. Never install it as a trusted root or turn off certificate checks globally. Use a disposable test authenticator only. A real passkey created on a test device can outlive the local database.

1. Choose **Set up administrator**. Enter the one-time setup code and a test password of at least 15 characters. Complete verified registration within five minutes. The setup code expires after ten minutes and is spent when registration starts. Restart the disposable trial if registration is cancelled.
2. Sign in as `admin` with that password and the registered factor. Create a test user. Confirm each management action with the registered authenticator.
3. The temporary password is shown once for up to one minute. Use a separate test profile for that user. The password expires after 24 hours or the end of the trial. A successful claim permits only logout or password replacement for up to five minutes. Reauthenticate with the replacement.
4. Disable and reactivate the user. Refresh the old user session and verify access is denied. A reset also revokes prior access. Neither operation creates a trusted messaging device.
5. Sign out and stop with Ctrl+C. Normal shutdown removes the generated database and its volume. The launcher stops after 55 minutes at most.

## Local results

On 2026-12-30 Chrome 158 and Edge 159 on Windows passed the automated path with PostgreSQL 17 and a virtual authenticator. The two profiles used an Arabic administrator screen and an English user screen at 320 CSS pixels. The run required registration, a fresh assertion on management operations, a password change and a second sign-in. Direct requests with a missing request token, no active assertion, a restricted session or the wrong role were denied.

Disabling, reactivating and resetting the user never restored the original session. Consuming the replacement temporary credential and signing out prevented reuse. The fixture found two accounts, one conversation, six successful administrative and password events and no trusted devices. Both browser sessions and database volumes were removed at the end of each run.

## Boundaries

The trial uses [Node Argon2id](https://nodejs.org/api/crypto.html#cryptoargon2algorithm-parameters-callback) with a fresh 16-byte salt per password, 19 MiB, two passes and one lane, following the [password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). It bounds concurrent work and per-minute login attempts on loopback. [SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server) checks the expected origin, relying party and user verification. One-use challenges remain bound to a specific session and action. Cookies use the host prefix, HTTPS, HttpOnly and SameSite Strict. The server checks exact origin and a session-bound request token.

The credential directory, successful administrative events and session records are disposable. The authenticator verification key and session state live in process memory. This does not implement operator recovery, backup authenticators, durable auditing, distributed rate controls, refresh rotation, production device enrollment or independent protocol review. See [ADR 004](../architecture/adr/004-browser-sessions.md) before any deployment.
