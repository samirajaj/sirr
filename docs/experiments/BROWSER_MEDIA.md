# Browser media and MLS experiment

2026-12-29 · [#26](https://github.com/samirajaj/sirr/issues/26) · DEC-01/08, MED-01/03/09

## Question and constraints

Can two disposable browser identities exchange a five-second synthetic microphone sample through the [candidate MLS implementation](../architecture/adr/001-messaging-protocol.md) and play only authenticated bytes? The approved local M0 ceiling was 60 minutes of experiments, four CPUs, 6 GiB RAM and 10 GiB disk with no external deployment or real recordings. Each run uses one headless browser, a synthetic microphone, local page interception and a 45-second scenario timeout. Run channels sequentially.

The test intentionally uses the upstream testing authentication service. It provides no identity binding. This fixture must stay outside application imports. [ts-mls 2.0.1](https://github.com/LukaJCB/ts-mls/tree/v2.0.1) discloses that it has not had a formal audit. This exercises a whole MLS application message, **not** a production attachment format, archive or proof of end-to-end security.

## Reproduce from the repository root

Use Node 24 or 26, Chrome and Edge on Windows. The install is separate from product dependencies.

```powershell
npm.cmd install --prefix .local/sirr-m0 --ignore-scripts --no-audit --no-fund --save-exact ts-mls@2.0.1 @noble/curves@2.5.1 esbuild@0.27.4 playwright@1.65.1
$env:SIRR_TEST_BROWSER = 'chrome'
node scripts/spikes/media.mjs
$env:SIRR_TEST_BROWSER = 'msedge'
node scripts/spikes/media.mjs
```

## Observations

Run `node scripts/spikes/voice-ui.mjs` after installing the same test dependencies and the workspace packages to exercise the isolated React controls in the selected browser. It routes all browser requests to a local fixture and uses disposable MLS state in one page. It checks cancellation, permission, duration, retry, preview, playback, seek, scope change and rejection. The UI receives simulated authorization results. No authenticated server or persistent attachment store participates.

| Windows browser | Actual recording | Source bytes | MLS bytes | Seek after authenticated playback |
|---|---|---:|---:|---|
| Chrome 158.0.8127.108 | WebM/Opus | 18,783 | 18,941 | 1.25 s |
| Chrome 158.0.8127.108 | MP4/AAC | 61,334 | 61,492 | 1.25 s |
| Edge 159.0.4402.78 | WebM/Opus | 17,061 | 17,219 | 1.25 s |
| Edge 159.0.4402.78 | MP4/AAC | 62,132 | 62,288 | 1.25 s |

Both browsers rejected denied capture with NotAllowedError, completed a grant and recording, and reported no Ogg/Opus recording support. Each successful sample passed exact plaintext comparison, play, pause and seek. Negative checks rejected a different group, corrupted and truncated frames, a duplicate and an artificially reduced 100-byte input budget. That last check tests refusal before decoding. It measures neither peak memory nor physical low-memory behavior.

## Ten-minute recording check

After installing the isolated browser dependencies above, run `node scripts/spikes/voice-duration.mjs`. Allow eleven minutes. This Chrome-only follow-up records a synthetic WebM/Opus stream for 600 seconds with a 32,000 bit/s target and one-second chunks. The browser requests a 128 MiB V8 old-space limit. The trial compares original and received bytes using the same two-member MLS fixture, plays and pauses the recording, then seeks to 150 and 540 seconds with a 250 ms tolerance.

The script samples the Chrome JavaScript heap every 100 ms and around message processing. It can miss short peaks and excludes native codec, browser process and other non-heap allocations. The result cannot establish the 32 MiB additional working-set target or physical mobile behavior.

On 2026-12-29, Chrome 158.0.8127.108 completed the 600,021 ms run. The encoded clip was 2,464,466 bytes and the experimental MLS frame was 2,464,624 bytes. Both seeks succeeded. Sampled JS heap rose from 7,486,016 to a maximum of 25,995,481 bytes, a difference of 18,509,465 bytes. Keep the 5 MB trial ceiling and measure native working set and device constraints separately.

## Decision

Keep WebM/Opus and MP4/AAC as candidates. Authenticate the complete bounded voice object before creating a playback URL. Do not generalize to larger media or use the command channel for these samples. Several frames already exceed [v1 command limits](../architecture/adr/006-command-contracts.md). Measure the final format including padding against the stored-byte cap.

Keep the [qualification matrix](../requirements/QUALITY_TARGETS.md) open for other browser versions, Firefox, Safari, Android and iOS, physical microphone interruption, cross-engine playback, 10-minute duration, 90% seek, memory measurement and independent MLS interoperability. No public voice or secure chat support follows from this local run.

## Renderer memory under pressure

Run `node scripts/spikes/working-set.mjs` and `node scripts/spikes/working-set.mjs --small` separately in each Windows channel. PowerShell samples the sum of WorkingSet64 for only the renderer PIDs supplied by the current browser session. After a 128-byte warm-up, poll at a requested 25 ms interval. Require a stable set of renderer PIDs. Request a 64 MiB JavaScript old-space limit. The full sequence uses 1,000,000, 2,500,000 and 4,990,000 bytes of synthetic input. The small run uses the first size alone. Both include MLS encode, decode, corrupt and truncated copies and duplicate rejection.

| Channel | Scenario | Renderers | Baseline bytes | Peak bytes | Additional bytes | 32 MiB target |
|---|---|---:|---:|---:|---:|---|
| Chrome 158.0.8127.108 | Full | 2 | 154,087,424 | 237,867,008 | 83,779,584 | Failed |
| Edge 159.0.4402.78 | Full | 1 | 82,350,080 | 166,342,656 | 83,992,576 | Failed |
| Chrome 158.0.8127.108 | Small | 2 | 155,852,800 | 164,458,496 | 8,605,696 | Passed |
| Edge 159.0.4402.78 | Small | 1 | 77,963,264 | 85,667,840 | 7,704,576 | Passed |

The full pressure case exceeded the target twice in both channels. Keep 5 MB as a storage ceiling. Use 1 MB as the next constrained-client **test input** only. These samples include both peers, negative-test copies and potentially shared pages. They exclude some browser services and media decoding, may miss peaks and cannot establish a safe phone threshold. Measure a dedicated receiver on physical hardware before enabling this profile.

`pnpm --filter @sirr/web test` covers the exact byte ceiling, missing and inconsistent lengths, overlapping decrypts and synthetic allocation failure. The player refuses failed allocations without constructing a playable URL or mislabeling a memory error as a corrupted recording. See [managed exchange](MANAGED.md) for the separate two-browser-context transfer and playback checks.

For the constrained trial, pass `1_000_000` as the fifth argument of `voiceTransfer`. This caps the encrypted object and the download buffer even when no length is declared. Deduct format overhead separately in the recorder. The default remains 5,000,000 bytes. This bounds a single buffer. Browser and codec allocations still require measurement on real hardware.

The unit suite also interrupts a stalled read, cancels during encryption, releases a reservation returned after cancellation and retries a lost acknowledgment under a new signal. A late cancellation of the first attempt cannot remove the second attempt's reservation. Deletion is best effort. If the client never receives an upload ID, the server's staging expiry still applies.

## Isolated playback measurement

On Windows run `node scripts/spikes/voice-exchange.mjs --measure-receiver` with the managed build and each Chromium channel. The [sampler](../../scripts/spikes/sample-renderers.mjs) observes only the receiver browser's rendering processes. It starts before the authorized download and ends after verification, archiving, playback, pause and seek. The sender and unrelated account run in a different process. The fixture uses synthetic microphone input. The separate `--small` round trip includes both peers in one browser and sends 1,000,000 plaintext bytes, which exceed the constrained encrypted limit after framing.

Measurements from 2026-12-30 are byte counts. Additional memory is peak minus the first reading.

| Browser | Workload | Encrypted bytes | Renderers | Samples | Baseline | Peak | Additional |
|---|---|---:|---:|---:|---:|---:|---:|
| Chrome 158 | Combined synthetic input | 1,000,157 | 2 | 12 | 156,495,872 | 164,995,072 | 8,499,200 |
| Chrome 158 | Receiver playback | 12,226 | 2 | 14 | 172,335,104 | 185,810,944 | 13,475,840 |
| Edge 159 | Combined synthetic input | 1,000,157 | 1 | 14 | 81,113,088 | 89,071,616 | 7,958,528 |
| Edge 159 | Receiver playback | 12,473 | 2 | 15 | 141,303,808 | 154,767,360 | 13,463,552 |

The short recording stayed below the 32 MiB additional working-set target on these runs. This sample excludes some codec and browser services and may miss brief peaks. The larger pressure sequence remains above target. Do not extrapolate these short desktop results to ten-minute recordings, physical Android devices, iOS or macOS. Record the [physical matrix](../requirements/QUALITY_TARGETS.md) separately before expanding support.
