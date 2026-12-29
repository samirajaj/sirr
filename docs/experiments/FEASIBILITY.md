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

## Release disposition

Keep messaging disabled on the public preview. Prefer Ogg/Opus when both capture and preview support it, then WebM/Opus and finally MP4/AAC. This is a local selection order. Production still needs verified recipient capability negotiation and a failure path when no shared format exists. A fixed server-side conversion service would require a different trust model.

The [ten-minute Chrome recording](BROWSER_MEDIA.md) passed both seeks with a synthetic input. Before qualifying the matrix in [#26](https://github.com/samirajaj/sirr/issues/26), reproduce on actual iOS, Android and macOS hardware, measure low-memory behavior, resolve seek failures and rerun using authenticated clients. Follow the [quality targets](../requirements/QUALITY_TARGETS.md) for full load and the [protocol review checklist](../architecture/ENCRYPTION.md) before any release claim.
