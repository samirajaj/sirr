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
