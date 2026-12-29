# Web qualification targets

Proposed test plan · 2026-12-29 · [#20](https://github.com/samirajaj/sirr/issues/20) · DEC-04/08/13, WEB-01/02/07, MED-01/03/06, NFR-06/07/08

These are pass criteria for future builds. Record the exact commit, dependencies, browser build, OS, physical device, available memory, network profile and date for every run. Report gaps as untested. No capacity or compatibility is advertised from this plan.

## Client matrix

The [initial Windows media trial](../experiments/BROWSER_MEDIA.md) covers synthetic capture in Chrome and Edge. Physical devices, cross-engine playback and memory profiling still need evidence.

| Target at qualification time | Physical coverage | Recording and playback candidates |
|---|---|---|
| Current and previous stable Chrome and Edge on Windows 11 | Desktop keyboard, NVDA with Chrome | WebM/Opus, then MP4/AAC |
| Current and previous stable Firefox on Windows 11 | Desktop keyboard and NVDA | WebM/Opus or Ogg/Opus |
| Current and previous major Safari on supported macOS | Mac keyboard and VoiceOver | MP4/AAC then WebM/Opus |
| Current stable Chrome on Android current and previous major | Physical mid-range and 4 GiB RAM handset, TalkBack | WebM/Opus then MP4/AAC |
| Safari on current and previous major iOS | Physical iPhone, VoiceOver | MP4/AAC then WebM/Opus |

Use a secure context. Probe [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) and playback separately. Require real 5-second and 10-minute samples, final chunk handling, actual container inspection and cross-play between every supported sender and receiver. Test revoked or denied microphone, missing device, background interruption, cancel without upload, retry, corrupt or truncated ciphertext and seek at 25% and 90%. Treat support hints and emulation as preliminary. A missing shared format blocks that pair until a reviewed fallback exists.

Use authenticated whole-object decryption for the bounded voice trial before playback. Enforce a 5,000,000-byte input ceiling even without Content-Length, one active decrypt, a 32 MiB extra working-set target and safe refusal on allocation failure. Revoke object URLs and release tracks after use. Larger media needs a separately validated streaming design.

## Accessibility

Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) for every public and private flow. Run automated checks in both themes and locales and manually complete each flow using keyboard only and the named assistive technology. Test 320 CSS px width, 200% text and 400% zoom, focus visibility and order, reduced motion, error association, live recording state, timer announcements, 24 CSS px minimum targets subject to WCAG exceptions and 4.5:1 normal text contrast. Verify RTL navigation, mixed Arabic/Latin filenames, digit order, isolated aliases and preserved locale on errors. Record a finding per failed criterion with a reproducible route. Automation alone cannot certify conformance.

## Byte and quota accounting

Use decimal MB (1,000,000 bytes) and binary KiB (1,024 bytes). The draft file caps for voice, image, video, audio and document are 5, 10, 25, 15 and 20 MB respectively. Count all stored encrypted bytes including header, padding, nonces and authentication data. Exclude transport framing. Reject the first byte beyond the reservation. Client plaintext budget equals each cap less the actual encoded overhead. Duration, codec, resolution and plaintext type are client targets. Apply the same absolute upper bound and storage budget to maliciously mislabelled input. Test minus one, exact, plus one, missing length, quota races and [interrupted finalization](../architecture/adr/006-command-contracts.md).

## Reproducible load and recovery gates

1. Start a clean Linux deployment limited to four CPUs, 6 GiB memory and 10 GiB free scratch space. Use synthetic seeded IDs (seed 20261229), 100 managed users, 50 rooms of eight and 400 guest sockets. Give the load driver its own measured host. Set a 40 ms round-trip delay. Use 100 MB per user and 1 GB instance media limits for the fixture only.
2. Ramp evenly over five minutes, sustain for 30 minutes and drain for five. Every five seconds send one 1 KiB message per room and one per managed conversation. Schedule four concurrent 5 MB transfers every two minutes. Hold one receiver per tenth room at 1 KiB/s during minutes 10–15. Separately hit the storage ceiling, add one excess peer and interrupt a transfer. Confirm bounded queues, explicit refusal and quota reconciliation.
3. Repeat three times. Report counts and p50/p95/p99 per operation from client monotonic timestamps. Target p95 below 300 ms for relay acceptance, 500 ms for durable commit and one second for live receipt by healthy peers. Require under 0.5% unexpected errors, zero unauthorized success or lost commits, peak aggregate memory under 5 GiB, no swap or OOM and at least 1 GiB disk headroom outside deliberate pressure. Report expected refusals separately. Reduce and retest limits on failure.
4. Target managed RPO of 24 hours and RTO of two hours. Time from declared loss to verified access on a clean host. Measure latest recovered committed sequence and UTC cutoff, verify manifest, media consistency, revocations and trusted-device decryptability. Temporary rooms must disappear. Repeat after storage and schema changes.
