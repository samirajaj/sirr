# ADR 001 · Messaging protocol candidates

Proposed for the feasibility trial on 2026-12-29 · [#14](https://github.com/samirajaj/sirr/issues/14) · DEC-01, TMP-02/04/09, MSG-03/05, NFR-02

## Decision and limits

Evaluate RFC 9420 MLS 1.0 with ts-mls in the browser and OpenMLS as an independent interoperability peer. Use one group per temporary room and one per managed conversation, with a separate leaf per device. The maintainer must review the authenticated identity binding, client storage, denial cases and interop results before enabling messaging. The trial grants no release approval.

The [threat model](../THREAT_MODEL.md) assumes trusted client code and endpoints. A relay can omit, delay or partition traffic. A web host replacing the client or an authorized recipient retaining plaintext remains outside this guarantee. A mailbox check limits creation abuse and establishes no cryptographic identity.

## Evidence and alternatives

The release links pin the versions inspected on 2026-12-29. Release activity is evidence of maintenance only. Review advisories, lockfiles, transitive licenses and build provenance again before adoption.

| Implementation | Evidence and coverage | Trade-off for Sirr |
|---|---|---|
| [ts-mls 2.0.1](https://github.com/LukaJCB/ts-mls/releases/tag/v2.0.1) · MIT · Dec 2026 | [TypeScript client](https://github.com/LukaJCB/ts-mls/tree/v2.0.1) targets browser and Node. MLS provides group operations, KeyPackages, private messages and epoch transitions. | Smallest integration step for the web spike. Require secure-context browser and mobile Web Crypto tests, persistent state safety and independent review. No native mobile guarantee. |
| [OpenMLS 0.9.0](https://github.com/openmls/openmls/releases/tag/openmls-v0.9.0) · MIT · Aug 2026 | [Rust target matrix](https://github.com/openmls/openmls/tree/openmls-v0.9.0) separates tested hosts from CI builds for WASM, iOS and Android. Same wire standard. | Useful second implementation and potential native core. WASM binding, randomness, storage, memory and mobile tests would become our responsibility. |
| [libsignal 0.110.0](https://github.com/signalapp/libsignal/releases/tag/v0.110.0) · AGPL-3.0 · Dec 2026 | [Signal specifications](https://signal.org/docs/) cover initial pairwise key agreement, Double Ratchet and Sesame multi-device session management. The [library](https://github.com/signalapp/libsignal/tree/v0.110.0) exposes Java, Swift and Node bindings and disclaims third-party support. | Identity key verification, session replacement and replay handling remain per device. Pairwise fan-out would still need a reviewed group membership and removal design. Node bindings do not establish browser support. Reject for this trial. |

## Boundaries to prove

Follow [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html) sections 5, 6, 9, 11–13 and 17 and the [MLS architecture](https://www.rfc-editor.org/rfc/rfc9750.html). Start with the standard P-256/AES-128-GCM/SHA-256/P-256 suite (0x0002) and no draft extensions. Reject incompatible versions and suites. No downgrade to plaintext.

- **Admission.** An invitation authorizes a join request only. The inviter must verify the expected guest credential over an independent authenticated channel and the joiner must verify the inviter and group context. An alias or server-provided key alone is insufficient. Managed clients verify account/device bindings and report key changes before approval. Require a fresh signed, unexpired KeyPackage per join and verify the Welcome and resulting roster. Keep room termination authority separate.
- **Change.** Validate allowed proposers and committers against the current roster and role policy. Serialize commits per group, handle add/update/remove with epoch changes, suspend sends on forks or an unverifiable roster, and require fresh authorization after loss of local state. A removed member can retain previous content. A late guest gets no old epoch state.
- **Replay and delivery.** Use library sender generation tracking and authenticated private messages. Reject duplicate generations, altered frames, stale epochs and wrong group contexts. Bound skipped generations, message sizes and pending commits. Never reuse sending state after a crash or concurrent tab write. Temporary clients lose their state at disconnect. Managed clients require atomic state advancement and rollback handling.
- **History.** Erasing past MLS secrets prevents simply replaying the transcript to a new device. Keep history authorization distinct from group admission. Select a separately reviewed archive and attachment mechanism before managed use. Never retain a live group snapshot for history. Server backups alone must confer no reading rights.

## Exit evidence

Exchange reference vectors and actual Add, Welcome, application, Update and Remove messages between both implementations in both directions. Include three clients, a late join, two simultaneous commits, delivery gaps, forged credentials, unauthorized additions, replay, corruption, eviction, restart and restored stale state. Record versions, runtime, memory, accepted roster and failure categories using synthetic data. Inspect relay payloads and logs for content or keys.

Open review questions include how guests compare identities safely in both languages, how a managed directory resists key substitution, how to detect rollback across tabs, and which reviewed history and attachment format supports device transfer. A failed interop or authentication check blocks that profile. Revisit the implementation choice before changing the trust model.
