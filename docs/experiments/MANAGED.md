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
