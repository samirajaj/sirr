# Invited development accounts

Use synthetic data. This deployment supports account administration and sign-in. It grants no messaging device, conversation keys or access to chat history. The [database release](FOUNDATION.md#managed-database-release) must have completed first.

## First administrator

1. Check that the [storage probe](https://sirr-website.vercel.app/api/v1/accounts/status) reports `ready`. Confirm that you control the development database and that the browser is on the correct HTTPS domain. Keep a recoverable copy of your passkey with a trusted credential provider.
2. In Vercel open the Neon database attached to the production environment of **sirr-website**. In the private Neon SQL Editor select the same branch and database as the application. As the database owner execute only the following statement.

   ```sql
   SELECT managed.begin_enrollment();
   ```

3. Open the [English activation page](https://sirr-website.vercel.app/en/accounts#setup) or [Arabic activation page](https://sirr-website.vercel.app/ar/accounts#setup). Enter the returned code in the activation field. Choose a unique password of at least 15 characters and at most 256 UTF-8 bytes. Complete the passkey registration prompt. Never share the activation code, password, cookie, passkey or database URL. Keep them out of terminal logs, URLs, tickets and screenshots.
4. Sign in as `admin` with that password and passkey. The server requires user verification on the authenticator. The activation code expires after ten minutes, is consumed when registration starts, and is replaced if the operator issues a new one. Finish the passkey prompt within five minutes. If registration is interrupted, request a new code. A completed registration blocks further issuance.

There is one administrator. The activation procedure cannot replace an existing administrator or recover lost credentials. There is no password-only bypass. If the administrator loses access, stop issuing invitations and arrange an operator-reviewed recovery of the original credentials. Changing the site hostname requires a passkey migration plan.

## User access

- Choose **Create account** and approve the action with the administrator passkey. Use a unique test username. The site displays a temporary password once for one minute. Hand it off privately after verifying the recipient, preferably in person. Do not send it with the username in a public channel.
- A temporary password expires after 24 hours. Claiming it opens a five-minute password replacement session. The user must then sign in again. If interrupted or expired, an administrator must reset the password.
- Disabling access revokes the password, sessions and device authorizations. Resetting or reactivating issues a fresh temporary password. These operations cannot recover historical message keys.
- Use **Sign out** on shared machines. Server sessions expire after 15 idle minutes or eight hours total. Access is checked on each account request. Reload to clear stale state on screen.

## Deployment and verification

The canonical Vercel site uses the existing database integration, the Git system variables and the production domain. No additional public secret is needed. Keep Preview isolated. For self-hosted tests set `SIRR_ACCOUNTS_ORIGIN` to the same explicit HTTPS origin on both services and route `/api/v1/*` to NestJS with the host preserved. Keep all other routes on Next.js. The ordinary Docker preview remains separate. Never assign a database credential to a browser environment variable.

The server stores salted Argon2id verifiers, public passkey records, session token digests and successful account events. Expired sessions and rate counters are pruned on session start. Account records and event history persist until operator removal. A reviewed recovery process, production retention policy, independent review and protected handoff remain prerequisites for real user data.

After building both services, run `node scripts/docker/account-access.mjs` to verify origin and session boundaries with temporary PostgreSQL. Run `node scripts/docker/account-browser.mjs` with the local Playwright tools, Docker and Chrome or Edge installed. Set `SIRR_TEST_BROWSER` to `chrome` or `msedge`. The browser test uses a loopback HTTPS proxy, a virtual authenticator and a disposable database. It never uses the deployed database or an operator credential.
