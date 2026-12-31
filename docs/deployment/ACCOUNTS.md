# Invited development accounts

Use synthetic data. This deployment supports account administration and sign-in. It grants no messaging device, conversation keys or access to chat history. The [database release](FOUNDATION.md#managed-database-release) must have completed first.

## First administrator

1. Check that the [storage probe](https://sirr-website.vercel.app/api/v1/accounts/status) reports `ready`. Confirm that you control the development database and that the browser is on the correct HTTPS domain.
2. In Vercel open the Neon database attached to the production environment of **sirr-website**. In the private Neon SQL Editor select the same branch and database as the application. As the database owner execute only the following statement.

   ```sql
   SELECT managed.begin_enrollment();
   ```

3. Open the [English activation page](https://sirr-website.vercel.app/en/accounts#setup) or [Arabic activation page](https://sirr-website.vercel.app/ar/accounts#setup). Enter the returned code in the activation field. Choose a unique password of at least 15 characters and at most 256 UTF-8 bytes.
4. Choose **Authenticator app** or **Passkey**. The first option supports Microsoft Authenticator and other compatible TOTP apps. No SMS, external QR service or new hosting variable is required.
   - For the app, open **+** and **Other account**, then scan the QR code. On one phone, reveal the manual setup key and enter it privately. Enter the six-digit code to confirm enrollment. Keep automatic time enabled on the phone.
   - For a passkey, complete the device prompt with user verification. Cancelling leaves the account unregistered.
5. Store all eight recovery codes privately away from the authenticator. The site shows them once. Use **Continue** to return to sign-in. Sign in as `admin` with the password and enrolled method. A code is valid once. After enrollment or another successful check, wait for the next 30-second code.

The operator code expires after ten minutes and is claimed when registration starts. A new code invalidates any unfinished setup. Open a fresh page before starting, then finish the second factor within five minutes. Incorrect app codes can be retried up to five attempts. For interrupted or expired initial enrollment, request a fresh operator code. A completed registration blocks further issuance.

## Lost second factor

Use **Lost your verification method?** on the sign-in page. Provide the administrator password and an unused recovery code and choose the replacement method. Starting a recovery consumes that code. Finishing the new enrollment invalidates previous factors, codes and sessions. Save the replacement codes. Existing passkeys created before recovery codes were introduced continue to work. A lost password or loss of both the original method and recovery codes requires operator review. There is no password-only reset. A hostname change requires a passkey migration plan.

Never share activation values, QR images, manual setup keys, one-time codes, recovery codes, passwords, cookies or database URLs. The browser renders the QR locally. No secret goes into a page URL or third-party QR request. Each management action requests fresh proof from the enrolled method.

## User access

- Choose **Create account** and approve the action with the administrator passkey. Use a unique test username. The site displays a temporary password once for one minute. Hand it off privately after verifying the recipient, preferably in person. Do not send it with the username in a public channel.
- A temporary password expires after 24 hours. Claiming it opens a five-minute password replacement session. The user must then sign in again. If interrupted or expired, an administrator must reset the password.
- Disabling access revokes the password, sessions and device authorizations. Resetting or reactivating issues a fresh temporary password. These operations cannot recover historical message keys.
- Use **Sign out** on shared machines. Server sessions expire after 15 idle minutes or eight hours total. Access is checked on each account request. Reload to clear stale state on screen.

## Deployment and verification

The canonical Vercel site uses the existing database integration, the Git system variables and the production domain. No additional public secret is needed. Keep Preview isolated. For self-hosted tests set `SIRR_ACCOUNTS_ORIGIN` to the same explicit HTTPS origin on both services and route `/api/v1/*` to NestJS with the host preserved. Keep all other routes on Next.js. The ordinary Docker preview remains separate. Never assign a database credential to a browser environment variable.

The server stores salted Argon2id verifiers, public passkey records or encrypted TOTP seeds, recovery code digests, session token digests and successful account events. An independent Argon2id salt protects the seed under the administrator password with AES-256-GCM. Short-lived session copies use a key derived from the random HttpOnly cookie. Expired sessions and rate counters are pruned on session start. Account records and event history persist until operator removal. A reviewed recovery process, production retention policy, independent review and protected handoff remain prerequisites for real user data.

After building both services, run `node scripts/docker/account-access.mjs` to verify origin and session boundaries with temporary PostgreSQL. Use `node scripts/docker/account-factors.mjs` to test upgrades, code replay, recovery and session revocation. Run `node scripts/docker/account-browser.mjs` with the local Playwright tools, Docker and Chrome or Edge installed. Set `SIRR_TEST_BROWSER` to `chrome` or `msedge`. The browser test uses a loopback HTTPS proxy, a virtual authenticator and a disposable database. It never uses the deployed database or an operator credential.
