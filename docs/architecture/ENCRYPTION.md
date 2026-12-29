# Messaging security review plan

[EP-07](https://github.com/samirajaj/sirr/issues/5) · 2026-12-29 · DEC-01/02, TMP-04, MSG-03/05, NFR-02

This is the decision and evidence checklist for implementers and independent reviewers. The current product has no approved encryption implementation. Start with the [threat model](THREAT_MODEL.md), [protocol comparison](adr/001-messaging-protocol.md), [device lifecycle](adr/002-device-trust.md) and [retention policy](adr/005-retention.md).

## Decisions and open gates

| Scope | Boundary | Required evidence before rollout |
|---|---|---|
| Guest room | The server checks independent invitation and owner authority. Authenticated group membership determines who can read and send. No historical transfer, offline replay or persistent group state. | Compare credentials over an independent channel. Verify three clients, a late join, unauthorized additions and owner operations, conflicting commits, replay rejection, expiry and restart. |
| Managed conversation | One user and their administrator, each represented by verified devices. Recheck server membership and device generation at every operation. | Interleave two conversations. Reject a foreign device, substituted directory entry, stale socket, revoked leaf, mismatched group and duplicate generation. Verify epoch transitions and a delayed authorized recipient. |
| Historical access | Enrollment for new traffic and transfer of old history are distinct approvals. No server escrow. | On both sides, compare same-account transfer with password-only reset, interrupted transfer, source revocation and loss of all trusted devices. Verify the Arabic and English warnings before confirmation. |
| Administrator continuity | Protect a second administrator device. A replacement without a trusted predecessor must establish fresh trust per conversation. | Revoke a lost administrator device across all groups. Confirm that other participants retain their independent copies and the recovered administrator cannot read the prior archive. |
| Media and restore | Authorize retrieval independently of object names. Authenticate complete bytes before playback. | Verify truncation, substitution across conversations, modified metadata, out-of-order segments where applicable, rollback and clean restore with and without an authorized device. |

## Interoperability record

Use synthetic credentials and the pinned candidates in ADR 001. Produce a run record for each direction between the browser and independent peer. Include the exact revision, runtime, suite, extension set, vector source, group size, expected membership, observed outcome, memory and error class. Never attach seeds, application payloads, keys, invitations or participant logs to public evidence.

1. Pass the implementation's reference vectors and validate wire compatibility for KeyPackage, Welcome, Commit, application messages, Update and Remove. Verify visible membership after each transition on both peers.
2. Repeat with duplicate, delayed and invalid inputs. Confirm a rejection cannot advance the local state or disclose plaintext. Exercise lost responses, concurrent tabs and interrupted device-state persistence. Reject rollback before sending.
3. Review the selected credential binding, archive format, client custody and browser delivery chain independently. Check dependency patches and platform support at the release revision. Record reviewer, scope, findings and retests. Any unresolved authorization, integrity or recovery failure blocks the affected profile.

The [browser experiment](../experiments/BROWSER_MEDIA.md) used synthetic authentication in one implementation. It covers only a subset of media and message handling. Identity verification, cross-implementation results and an independently reviewed historical archive remain open. Keep public capability flags disabled until verified.

The [managed trials](../experiments/MANAGED.md) distinguish first delivery after restore from reopening an already read message in a retained browser context. The latter depends on a local key and the matching server envelope. Separately, the recovery unit tests reject stale or wider grants. Before rollout, verify the independent permissions record against a restored service after a real revocation. Repeat with the original browser process gone and with all local keys lost.
