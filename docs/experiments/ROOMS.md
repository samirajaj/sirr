# Temporary room checks

[Room creation](https://github.com/samirajaj/sirr/issues/27) · TMP-01/02/05/06, ABU-01 · 2026-12-29

The isolated loopback implementation pairs a [guest form](../../apps/web/components/room-creator.tsx) with the [creation listener](../../apps/server/src/temporary/http.ts). It accepts one conservative ASCII mailbox per request. A delivery callback is mandatory. Only the synthetic fixture supplies an unencrypted loopback Mailpit transport restricted to an invalid test domain. Never use this transport with real mail. No public route, database, analytics or browser storage is involved.

Use the [isolated browser dependencies](BROWSER_MEDIA.md), then run the following from a workspace installed with the frozen lockfile.

```powershell
npm.cmd install --prefix .local/sirr-m0 --ignore-scripts --no-audit --no-fund --save-exact nodemailer@8.0.11
pnpm.cmd --filter @sirr/i18n build
pnpm.cmd --filter @sirr/server build
pnpm.cmd --filter @sirr/server test
node scripts/spikes/creation.mjs
```

Chrome uses the Arabic form at 320 CSS pixels, receives the eight-digit code through the local inbox, creates a five-minute room and displays only its invitation. The countdown uses elapsed monotonic time from the start of the creation request. The service enforces expiry independently. The invitation cannot terminate the room. Ending through the owner form removes the invitation and repeat termination fails. Mail inspection covers the challenge handle, grant, room ID and both capabilities. The worker emits no stdout or stderr during the test. Stopping Mailpit gives the English delivery error and no verification step.

The invitation consists of the room ID and invitation capability separated by a dot. It authorizes an admission request only. Closing the tab loses owner authority. Do not distribute live invitations or rely on these tests for public deployment. The [group admission review](../architecture/adr/001-messaging-protocol.md), operational TLS, ingress logging and broader browser qualification remain separate work.

## Three peers and process isolation

For [#7](https://github.com/samirajaj/sirr/issues/7) run `node scripts/docker/relay.mjs` after the build above. A Node 24 worker runs as an unprivileged user on a read-only root with two read-only code mounts, no network, no container logging and a 160 MiB memory and swap ceiling. The driver uses IPC. It pins the three synthetic ts-mls 2.0.1 credentials before admission and rejects a replacement key for a known name. Each peer sends a distinct private message. Both others validate it, reject corruption and reject replay. The worker sees only opaque application frames. A fourth unapproved peer cannot join with an invitation.

After invalid requests, successful traffic and a restart, the writable layer was unchanged from the pre-traffic baseline. Only mount points appeared in the initial Docker diff. Worker diagnostics were empty. There is no path to the managed database or backup volumes in this fixture. Owner termination detached all three peers. A separate active invitation stopped working after restart.

The local pressure test retained 400 logical peers in 50 rooms, handed off 3,500 synthetic 1 KiB frames from 500 sends, and sampled a worker peak RSS of 61,264 KiB. In-process forwarding p95 was 0.040 ms. The room now allows 16 valid-invitation admission attempts per one-second window across reconnects. Tests cover queue failure and expiry during queue inspection. The figures exclude real sockets, client resources and network delay.

The fixture supplies the admission decisions independently. A live peer authentication ceremony, browser and ingress persistence inspection, independent MLS interoperability and the [sustained load profile](../requirements/QUALITY_TARGETS.md) remain open. Do not use IPC indexes as network credentials.

## Browser transport

Run `node scripts/spikes/room-browser.mjs` after the server build above. Repeat with `SIRR_TEST_BROWSER` set to `msedge`. Three isolated contexts create disposable keys and validate the pinned roster. The trusted driver supplies admission decisions after the Welcome check. Tickets expire in 30 seconds and are single use. The client sends the invitation and ticket in the first frame, never in the URL. This local fixture uses the ephemeral loopback certificate from the [voice exchange](MANAGED.md) and validates application behavior on a single machine.

Both Chromium channels delivered six private application frames in two rooms. Each sender's Arabic text included markup rendered literally and a unique marker absent from the binary frame. Reusing a consumed ticket and substituting the invitation for the ticket failed. Revocation disconnected a peer. Owner termination and simulated deadline expiry removed remaining peers. The test checked empty rendered history, refusal to send after end, and empty session storage, local storage, IndexedDB, Cache Storage and service worker registrations. The client drops in-memory group references on closure or page exit. The observation excludes OS memory, proxy behavior and recipient copies.

The listener admits at most 64 simultaneous connections in the loopback profile, with 24 upgrade attempts and 32 HTTP operations per second. The group's identity pins come from the driver. A human verification flow, independently implemented MLS interoperability and review of changes to group membership remain required before public use.

## Admission and shutdown races

Run `pnpm --filter @sirr/web test` and `pnpm --filter @sirr/server test`. The client waits up to ten seconds for admission, requires the negotiated `sirr.v1` protocol before sending an invitation and clears the deadline after acknowledgment. A missing close event cannot leave the admission promise pending. Tests with a simulated socket cover missing acknowledgment, rejection before disclosing credentials, navigation during a send, empty envelopes and queue overflow while a read is pending.

The relay checks approvals after reading transport queue sizes. A test withdraws either the sender or recipient approval during that callback. Neither stale pair receives the frame. Other authorized recipients continue only when the sender remains approved. These deterministic tests exercise the application boundary independently of the browser trial.
