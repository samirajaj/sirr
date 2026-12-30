# Managed conversation checks

[Administrator conversation](https://github.com/samirajaj/sirr/issues/29) · MSG-01/03/06/07 · 2026-12-29

Use a frozen workspace install and the [isolated browser test dependencies](BROWSER_MEDIA.md). Run tests sequentially with Docker Compose.

```powershell
pnpm.cmd --filter @sirr/i18n build
pnpm.cmd --filter @sirr/server build
pnpm.cmd --filter @sirr/server test
node scripts/docker/managed.mjs
node scripts/docker/access.mjs
```

The [managed listener](../../apps/server/src/managed/gateway.ts) binds to a random loopback port. Only its caller can supply a verified principal. The test creates two synthetic members and one administrator in a new PostgreSQL volume. It issues isolated sessions directly after provisioning. It passes the cookie in a Node client over loopback to test server behavior. Production login, WebAuthn, secure browser cookie negotiation, distributed revocation and device enrollment remain separate gates. The public preview exposes none of these endpoints.

The database uniquely binds a member to one administrator conversation. Access checks use account generation, device authorization and conversation membership. The first read returns a watermark. Metadata lookup requires the attachment to be finalized in that same conversation. Unknown and foreign IDs return identical failures. The event fixture uses a one-use ticket, one conversation subscription and a content-free change signal. The wire format is local to the experiment pending the [command contract](../architecture/adr/006-command-contracts.md).

On Windows, the database test serialized four simultaneous provisioning attempts. The HTTP and WebSocket test denied foreign conversation, attachment and subscription requests. Changing the account generation closed the live subscription before the next delivery and denied further requests. Separate session tests covered expired and reused tickets, session and origin mismatches, logout, duplicate cookies and idle and absolute expiry. Chrome showed recipient, retention and key-loss copy in Arabic and English before rendering conversation content and reset the notice after a scope change.

## Durable messages

Run `node scripts/docker/history.mjs` for [#8](https://github.com/samirajaj/sirr/issues/8) after the same setup. The local adapter accepts an opaque binary envelope with an idempotency key. It signals a live subscription only after commit. The recipient fetches authorized pages of up to 30 rows. The cursor binds to the process, conversation, viewer, device, generation and snapshot. A process change requires a new snapshot.

Four concurrent submissions of one MLS message returned one creation and three identical retries. A different envelope for that command conflicted. Empty, oversized, foreign and missing-CSRF writes failed. The outbox retained one record. A second page excluded a later write, rejected a different viewer and failed after revocation. The paging rows after the initial message are synthetic opaque bytes.

An isolated dump restored to a fresh database on the same PostgreSQL instance. A clean listener rejected the old cookie. After advancing generations, a newly issued administrator session retrieved the original frame. The original recipient processed it for the first time using its in-memory MLS state. This checks deferred delivery across server restore. See the separate trials below for previously consumed messages and device loss. Production archive authorization, recovery records and reliable multi-worker outbox dispatch remain open under [device trust](../architecture/adr/002-device-trust.md).

## Staged private objects

Run `node scripts/docker/objects.mjs` after the same build. The [bounded database profile](../architecture/adr/008-bounded-voice-storage.md) tested a user cap of 100,000 bytes and a total of 150,000. Two simultaneous 100,000-byte submissions by the administrator and member yielded one accepted upload and one quota rejection. The second user's upload hit the instance cap. Wrong lengths, unpublished objects, an unauthorized commit, revocation, range requests and changed retry inputs failed. Cancellation and expiry released quota. A rejected finalization rolled back the message and outbox. An identical retry returned the original attachment ID. The authorized client retrieved exactly the staged bytes in two chunks.

## Voice exchange

Run `node scripts/spikes/voice-exchange.mjs` with each Chromium channel from the [browser setup](BROWSER_MEDIA.md) and the managed build above. Docker generates a disposable loopback certificate in a networkless OpenSSL process. Playwright accepts a self-signed certificate only inside disposable contexts with requests restricted to the listener origin. This is a session and payload integration test. It cannot qualify a public certificate chain.

Separate sender and receiver contexts generate credentials locally. The driver exchanges public KeyPackages and pins before group creation. The sender selects a mutually advertised format, produces one MLS frame for audio and another for its digest and type, uploads ciphertext and commits the message. The receiver retrieves both through the member-specific APIs, processes the metadata and checks the matching audio before playback. This test-only mapping needs protocol and archive review before wider use.

Chrome and Edge on Windows passed separate runs. Cancelling a preview and switching scope while recording sent no upload. With no common format the composer rejected capture. For the completed recording, simulated response loss after the first commit produced one upload, one stored message and an identical retry receipt. The administrator played, paused and sought to 1.5 seconds. A third account received HTTP 404.

On 2026-12-30 the [archive trial](../../apps/web/components/voice-archive.ts) also passed in Chrome 158 and Edge 159. The receiver opened a short synthetic recording, closed the browser process and opened the same item again in its disposable profile with no active MLS state. Both decoded file digests matched. A changed envelope failed authentication. Resetting the device blocked the next download even with the local entry present. The receiver limited encrypted input to 1,000,000 bytes for this trial.

The temporary test profile stores an encrypted recording and a non-extractable per-entry key in IndexedDB. The authenticated context includes account, device, conversation, sequence, attachment, MIME type, envelope and a digest of the downloaded object. Each load goes through the authorized server endpoint before consulting the archive. Same-origin code can use a stored key. Revocation cannot recall audio already delivered. Production use requires device enrollment, local quota and deletion handling, archive review and physical device tests. A real device and its microphone were outside this test.

## Device enrollment and total loss

Run `node scripts/docker/devices.mjs` after the build above. Migration 004 grants no historical access to existing devices. A trusted enrollment component must explicitly bind each device to each verified conversation. The first visible sequence starts immediately after the locked conversation watermark. The database applies the same threshold to message pages and referenced files. Reauthorization after device revocation requires new enrollment.

The synthetic trial reads one message on the original device and transfers that item to a second device over a separate two-leaf MLS group with independently supplied pins. Both devices must belong to the same account. A single-use confirmation covers the target device, generation, conversation and earliest approved sequence. The server checks the access boundary. The test driver represents the client-side confirmation, with no public endpoint to bypass it.

The test rejects a different user, the conversation partner, self-approval, an altered scope, replay and an expired request. Exactly one of two simultaneous last-device loss operations succeeds. It revokes the old devices and outstanding approvals. A replacement device cannot fetch the old message or its attachment. It can decrypt the new message from a new group. The other participant retains access to both sequences.

This experiment transfers one selected item from memory. It does not implement trusted long-term archive storage or prove that a password-reset client has completed enrollment or peer verification. Reconcile current revocations before using any backup. An actual device ceremony, archive review and stale-state recovery remain required.

## Reopening a previously read message

After the managed build and [isolated test install](BROWSER_MEDIA.md), run `node scripts/spikes/archive.mjs` once per channel with `SIRR_TEST_BROWSER` set to `chrome` and `msedge`. Use a disposable database and synthetic accounts. The driver opens one MLS message, verifies duplicate rejection and drops the group reference. A synthetic page stores the opened item in IndexedDB. Each entry uses a fresh non-extractable [Web Crypto](https://www.w3.org/TR/webcrypto/) key and a random 12-byte IV. The [AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) bind the account, device, conversation, sequence and original envelope as additional authenticated data.

On 2026-12-30, Windows with Node 26 and PostgreSQL 17, Chrome 158 and Edge 159 passed. Each run closed the browser process, restored PostgreSQL, advanced account generations and reopened the same disposable browser profile in a new process. It recovered a previously read message. A separate profile had no entry. A changed account, modified envelope and damaged local ciphertext failed. The new listener rejected the old cookie and a foreign account. The reset revoked subsequent server access.

This trial keeps the key and ciphertext in the same browser store. Same-origin code can use that key. Reset cannot erase a recipient's local copy. The [profile helper](../../scripts/spikes/browser-profile.mjs) creates a new directory per trial and removes it on exit. Device loss, operating system compromise, trusted enrollment and archive review need separate evidence.

## Restore authorization checks

Run `pnpm --filter @sirr/server test` for the [recovery checks](../../apps/server/src/managed/recovery.ts). While the restored service is offline, compare every effective history grant with a current record held outside the backup. Use a separately verified revision and freeze changes during comparison and invalidation. A missing device, changed principal, changed generation, earlier history boundary, duplicate grant or stale record blocks opening. A narrower snapshot can pass. Session creation waits for the supplied invalidation operation to complete and starts with an empty store.

The [PostgreSQL adapter](../../apps/server/src/managed/postgres-recovery.ts) reads the independent account and device inventory, including disabled accounts, and compares every stored history grant. The restored database must be offline. The adapter locks the affected tables, removes pending grants and staged objects and rotates generations in a single transaction. It returns fresh sessions only after commit. A conflicting lock or an inventory change blocks startup. Keep the listener closed until reconciliation succeeds.

The browser trial takes its reference from the original database under controlled writes. A forced constraint failure on the generation update left pending approvals and uploads unchanged. A successful retry cleared both. A second clean restore of the old dump after a real device reset was refused. The revision is supplied by the fixture. The test assumes a trusted source that is still available. Independent authenticated records after source loss, writer fencing, retirement and purge reconciliation remain deployment requirements for [#8](https://github.com/samirajaj/sirr/issues/8).
