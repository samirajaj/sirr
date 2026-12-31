# Invited development accounts

Use synthetic data only. This deployment supports invited accounts and a private one-to-one text and voice trial with the administrator. The [database release](FOUNDATION.md#managed-database-release) must have applied migration 007 first.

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

- Choose **Create account** and approve the action with the enrolled second factor. Use a unique test username. The site displays a temporary password once for one minute. Hand it off privately after verifying the recipient, preferably in person. Do not send it with the username in a public channel.
- A temporary password expires after 24 hours. Claiming it opens a five-minute password replacement session. The user must then sign in again. If interrupted or expired, an administrator must reset the password.
- Disabling access revokes the password, sessions and device authorizations. Resetting or reactivating issues a fresh temporary password. These operations cannot recover historical message keys.
- Use **Sign out** on shared machines. Server sessions expire after 15 idle minutes or eight hours total. Access is checked on each account request. Reload to clear stale state on screen.

## Try a conversation

1. Use two separate browser profiles on trusted devices. Sign in as the administrator in one and the invited user in the other. In the account list choose **Open conversation** under the invited username. On the other device choose **Open conversation**.
2. Verify who you are talking to in person or on a trusted call. Compare all eight groups of characters outside the site. Close the conversation if anything differs. Each participant confirms the match in their own browser.
3. Exchange fictional text. Wait for saved messages to appear. If a response is lost, retry in the same tab to reuse the original command. Reopen the conversation in the same profile to read earlier messages. Polling stops in a hidden tab and does not extend an idle session.

Each conversation binds one browser per person. The browser uses OpenPGP.js for signed encryption to both devices. A non-exportable Web Crypto key wraps the private key in IndexedDB. This protects neither a compromised browser nor a site serving malicious scripts. Signing out leaves the wrapped key on the device. Clearing storage, resetting a credential or replacing a device can end access to earlier messages for both people. Replacing a device requires comparing a new code. No history transfer or key recovery is provided.

The database retains encrypted messages, public keys, device identifiers, proof digests, timestamps and routing metadata until operator removal. The pilot has no forward secrecy, independent protocol review or production retention guarantee. It is separate from the local MLS experiments. Do not use it for sensitive conversations.

## Short voice notes

In an already verified conversation, choose **Record voice message**, grant microphone access and press **Stop**. Listen to the local preview. Choose **Cancel** to discard it or **Send** to upload it. The recipient chooses **Load voice message** to download and verify the recording before playback. Temporary rooms remain text only.

The trial supports WebM with Opus and stops at 90 seconds. Limits are 490,000 bytes before encryption and 500,000 encrypted bytes per note, 10 MB per conversation and 40 MB across the pilot. The receipt and object are committed together. After a lost response, retry the same preview. A retry in that tab reuses the encrypted payload and command. Refreshing discards any unsent preview.

The private object store keeps encrypted recordings until operator removal. The signed, encrypted message binds the recording digest to the conversation and device pair. Playback requires current history access. Replacing devices also loses access to earlier voice notes. The browser test uses simulated microphones. Physical devices, other audio formats, constrained memory, independent protocol review and production retention remain open.

## Deployment and verification

The canonical Vercel site uses the existing database integration, the Git system variables and the production domain. No additional public secret is needed. Keep Preview isolated. For self-hosted tests set `SIRR_ACCOUNTS_ORIGIN` to the same explicit HTTPS origin on both services and route `/api/v1/*` to NestJS with the host preserved. Keep all other routes on Next.js. The ordinary Docker preview remains separate. Never assign a database credential to a browser environment variable.

The server stores salted Argon2id verifiers, public passkey records or encrypted TOTP seeds, recovery code digests, session token digests and successful account events. An independent Argon2id salt protects the seed under the administrator password with AES-256-GCM. Short-lived session copies use a key derived from the random HttpOnly cookie. Expired sessions and rate counters are pruned on session start. Account records and event history persist until operator removal. A reviewed recovery process, production retention policy, independent review and protected handoff remain prerequisites for real user data.

After building both services, run `node scripts/docker/account-access.mjs` to verify origin and session boundaries with temporary PostgreSQL. Use `node scripts/docker/account-factors.mjs` to test upgrades, code replay, recovery and session revocation. Run `node scripts/docker/account-browser.mjs` with the local Playwright tools, Docker and Chrome or Edge installed. Set `SIRR_TEST_BROWSER` to `chrome` or `msedge`. The browser test uses a loopback HTTPS proxy, a virtual authenticator and a disposable database. It never uses the deployed database or an operator credential.

## Local restore check

Set `SIRR_TEST_RESTORE=1` for the browser test to exercise a clean restore with synthetic accounts. The test saves a temporary member profile under `.local` and closes that browser process after it has opened text and a voice note. It stops the API, locks the source tables against changes and restores a PostgreSQL dump into a second database in the same disposable container.

Before serving the target, the test compares managed table names and sorted row digests with the original database. It changes a device approval inside a savepoint, requires a mismatch, rolls back the change and verifies all rows again. It clears sessions, challenges, enrollment state, pending history requests and uncommitted uploads. Both users must sign in again. The original browser profile must decrypt the earlier messages and play the recording. The same test checks subsequent account revocation.

The original source is available throughout this exercise. Row comparisons cover a controlled database and known schema only. They do not authenticate a backup from an untrusted source, validate arbitrary database code, recover lost browser keys or fence independent writers. A production recovery procedure still needs an independent source of current authorization, tested backup controls and operational review. Never use the fixture with live data.
