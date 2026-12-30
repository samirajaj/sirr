# Feasibility evidence and deployment decision

2026-12-29 · [#3](https://github.com/samirajaj/sirr/issues/3) · DEP-02/03/07, NFR-06

## Scope

The approved synthetic local trial had a ceiling of 60 minutes, four CPUs, 6 GiB RAM and 10 GiB disk with no external deployment or paid provider. Use a fresh checkout, Node 24–26, the pinned pnpm and Linux Docker containers. Run the experiments sequentially. Keep fixtures private to loopback or internal networks. No results authorize production chat.

| Question | Repeatable evidence | Decision |
|---|---|---|
| Can public pages and API move separately? | [Preview build](../deployment/FOUNDATION.md) and [runtime check](../architecture/adr/007-runtime-configuration.md) passed two origins, malformed config, 14 localized paths and CORS. | Support local bilingual preview only. Recheck distributed TLS and authenticated origins. |
| Does the relay need managed storage? | [Isolation probe](../architecture/adr/003-temporary-isolation.md) denied both database routes and the private mount. | Keep separate processes. Prove the same boundary with actual ingress, telemetry and group traffic. |
| Can a host retain private bytes through service replacement? | [Hosting trial](LOCAL_HOSTING.md), [SMTP check](../deployment/DOCKER_DEVELOPMENT.md) and [restore drill](../deployment/RESTORE.md) passed in Docker. | Keep 5,000,000 stored voice bytes as a trial ceiling. Never infer sustained capacity or provider support from one successful transfer. |
| Does the account boundary hold under retries? | Run `node scripts/docker/managed.mjs` for simultaneous provisioning, foreign access, rollback, retry and restart. | Retain transaction-level uniqueness and receipts. Verify actual sessions, delivery and recovery separately. |
| Can clients record and recover authenticated audio? | [Browser trial](BROWSER_MEDIA.md) and the cross-play experiment below. | Keep authentication and archive review open. No common recording format may be assumed from a single browser. |

## Cross-engine playback experiment

Use the isolated installation from the [browser trial](BROWSER_MEDIA.md). Run these commands from the repository root on Windows.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.local/sirr-m0/browsers'
node .local/sirr-m0/node_modules/playwright/cli.js install firefox webkit
node scripts/spikes/cross-play.mjs
```

Each engine records a two-second synthetic Web Audio stream in each advertised format. Each receiver loads the generated clip, plays, pauses and seeks to 0.75 seconds. The four-second playback timeout and per-clip results expose incompatible paths. This isolates codec behavior from permissions, encrypted storage and network effects. WebKit on Windows cannot qualify an Apple device.

| Source | Chrome 158.0.8127.108 | Firefox 159.0 | WebKit 27.2 on Windows |
|---|---|---|---|
| Chrome WebM/Opus | Pass | Pass | Unsupported |
| Chrome MP4/AAC | Pass | Seek outside tolerance | Unsupported |
| Firefox WebM/Opus | Timeout | Timeout | Unsupported |
| Firefox Ogg/Opus | Pass | Pass | Unsupported |

Two consecutive runs produced the same matrix. Chrome did not advertise Ogg recording, Firefox did not advertise MP4/AAC and this WebKit build advertised none of the three recording formats. A timeout does not establish the cause of failure. Keep the source and receiving engine in every compatibility result.

## Short loopback pressure trial

Build the [managed listener](MANAGED.md), then run `node scripts/spikes/pressure.mjs` on Windows with Node 26 and Docker Desktop. The second authorized local round used the same resource and time ceilings. For each run the driver opens six rooms with eight WSS connections each, confirms one additional connection per room is refused, then sends ten 1 KiB frames per room. Measure send to receipt for each of the seven recipients. Separately provision 100 synthetic users in a fresh PostgreSQL 17 container and submit one 1 KiB binary command per user in batches of ten. Time through receipt validation and count the committed rows and corresponding outbox entries.

| Run | WSS deliveries | p50 / p95 / p99 ms | Commits | p50 / p95 / p99 ms | Process lifetime peak KiB |
|---|---:|---|---:|---|---:|
| 1 | 420 | 18.90 / 27.46 / 28.57 | 100 | 57.33 / 187.77 / 235.04 | 80,836 |
| 2 | 420 | 11.42 / 26.60 / 28.82 | 100 | 69.17 / 116.55 / 137.68 | 84,260 |
| 3 | 420 | 12.46 / 22.46 / 23.09 | 100 | 58.33 / 123.40 / 153.98 | 84,260 |

All 1,260 expected deliveries and 300 receipts matched. The peak is cumulative for a single process containing the driver and listeners. It excludes Docker and PostgreSQL. This short trial uses random payloads, local links and separately timed phases. The [browser group trial](ROOMS.md) covers MLS traffic separately. The [qualification workload](../requirements/QUALITY_TARGETS.md) requires a separate driver, delayed links, sustained concurrent activity, slow peers and three 40-minute runs. That exceeds a one-hour trial. The interactive listener keeps its 64-connection ceiling.

## Separate-process transport trial

On 2026-12-30, run `node --max-old-space-size=384 scripts/spikes/room-capacity.mjs` after the managed build. The driver accepts no destination. It starts its own loopback TLS relay, pins the ephemeral certificate and opens 50 rooms with eight clients each. Only this in-process configuration option raises the test listener's limit to 400. Public services and the interactive app keep their existing limits. The driver rotates senders and checks all seven peers against each random 1 KiB payload for ten rounds.

| Run | Connections | Deliveries | p50 / p95 / p99 delivery ms | Server peak KiB | Driver peak KiB |
|---|---:|---:|---|---:|---:|
| 1 | 400 | 3,500 | 153.38 / 322.56 / 424.71 | 84,688 | 112,980 |
| 2 | 400 | 3,500 | 51.66 / 142.35 / 189.66 | 87,924 | 112,268 |
| 3 | 400 | 3,500 | 132.66 / 369.74 / 466.18 | 80,516 | 108,920 |

All 10,500 expected deliveries matched. The driver and listener are separate Node processes on one Windows machine. Peak RSS excludes the rest of the host. This measures a short forwarding burst with synthetic admissions. It measures neither relay acceptance time nor MLS throughput. It excludes remote latency, slow receivers, concurrent database and attachment traffic, sustained operation and independent hosts. Keep [#3](https://github.com/samirajaj/sirr/issues/3) open until the qualification workload and device tests are complete.

## Release disposition

Support the bilingual local preview. Keep messaging restricted to isolated integration tests. For repeatable local checks use six rooms of eight, ten concurrent managed writes and a maximum 16 KiB text envelope. These are exercise parameters. No production capacity is inferred. The [managed voice trial](MANAGED.md) uses the receiver's advertised formats. Prefer Ogg/Opus when both sides support it, then WebM/Opus and finally MP4/AAC. Refuse capture without a shared format. Production still needs authenticated capability negotiation.

The Windows renderer pressure case exceeded the 32 MiB target in both Chromium channels. Restrict the next constrained-device trial to a 1 MB input. Keep the 5 MB stored-byte ceiling separate from the client memory budget. The [measurements](BROWSER_MEDIA.md) cover the whole synthetic round trip, including deliberate error cases.

The [ten-minute Chrome recording](BROWSER_MEDIA.md) passed both seeks with a synthetic input. Before qualifying the matrix in [#26](https://github.com/samirajaj/sirr/issues/26), reproduce on actual iOS, Android and macOS hardware, measure low-memory behavior, resolve seek failures and rerun using authenticated clients. Follow the [quality targets](../requirements/QUALITY_TARGETS.md) for full load and the [protocol review checklist](../architecture/ENCRYPTION.md) before any release claim.
