# ADR 006 · Command and storage contracts

Design v1 · 2026-12-29 · [#19](https://github.com/samirajaj/sirr/issues/19) · DEC-15/16, MSG-01/02/06, TMP-05–10, MED-05/06/08, SRS-D01–04

Use one command handler per operation. HTTP and socket adapters validate the same closed schema, derive identity from the authenticated session and call the same handler. Independent write logic risks inconsistent authorization and duplicate messages. REST-only writes would simplify transport but still need an event and retry contract.

## Wire rules

HTTP lives under `/api/v1`. WebSocket subprotocol `sirr.v1` accepts JSON objects with `v: 1`, `op`, `requestId` (UUID per attempt) and `data`. For mutations requiring retries include a stable random UUID `commandId` in data. Return the request ID, result type and the declared fields only. Events carry scope, opaque resource ID, type and data. Use UTC RFC 3339 timestamps, decimal strings for 64-bit sequence numbers and canonical base64url for binary fields. Validate version, lengths, allowed fields, enums and canonical encoding before dispatch. Refuse unknown versions, client role/sender overrides and duplicate keys. Never log payloads or echo rejected data.

Bound JSON commands to 64 KiB UTF-8 before parsing, decoded text protocol envelopes to 16 KiB and control frames to 40 KiB decoded. Bound plaintext text at the client to 4,096 UTF-8 bytes. Reject oversize frames before buffering. Reject compressed command bodies. Use a separate binary upload stream. No undocumented protocol fragmentation. Revisit envelope ceilings using actual group measurements before enabling chat.

| HTTP operation | Socket equivalent | Authorization and result |
|---|---|---|
| POST /verification/challenges, /verification/grants | none | Guest with rate limits. Return challenge handle or one-use grant with expiry. Never expose codes in responses. |
| POST /rooms | none | Guest plus enabled verification policy. Return 201 with opaque room ID, fixed deadline, separate owner and invitation capabilities once. Never cache. |
| POST /rooms/{id}/joins | room.join | Invitation plus authenticated current member admission. Return member handle and deadline. No backlog. |
| POST /rooms/{id}/messages | room.send | Current member with active connection. Return 202 forwarded on bounded handoff. No persistent receipt. |
| POST /rooms/{id}/end | room.end | Separate owner proof. Return 204 and best-effort room.ended. Owner authority grants no implicit read access. |
| POST /admin/users | none | Reauthenticated administrator. Provision one account and conversation atomically. Return IDs. Never replay a temporary password. |
| GET /conversations/{id}/messages | conversation.subscribe for live events only | Enabled participant, verified device and authorized history scope. Return a bounded page or a subscription watermark. |
| POST /conversations/{id}/messages | message.send | Same checks plus writable membership. Return 201 committed with message ID, sequence and acceptedAt. Retries return 200 with the original receipt. |
| POST /conversations/{id}/uploads | none | Verified participant. Reserve bytes and return upload ID and expiry. |
| PUT /uploads/{id}, DELETE /uploads/{id} | none | Reserving principal and device only. Stage a single stream or abort. A staged result grants no history visibility. |
| GET /attachments/{id} | none | Recheck active membership, device scope, finalized state and retention on every read. Stream private ciphertext. Range requests disabled in v1. |

Credentials travel in protected bodies or authorization headers. Follow [session controls](004-browser-sessions.md) on every operation. Use stable codes with localized client copy. Map malformed requests to 400 INVALID, missing sessions to 401 AUTH_REQUIRED, blocked capabilities to 403 DENIED, foreign or unknown managed resources to indistinguishable 404 NOT_FOUND, conflicts to 409 CONFLICT, known ended rooms to 410 ENDED, oversize to 413 TOO_LARGE, exhausted quota to 409 QUOTA, throttling to 429 LIMITED and transient outages to 503 UNAVAILABLE. Expose retry delay only for transient pressure. Close unauthorized sockets. Never use error details to enumerate users.

## Temporary state machine

One process serializes admission, limits, sending and end per room. Verify the grant and capacity under the same allocation lock. Apply the [grant consumption rules](005-retention.md). At successful creation fix a monotonic deadline and return its wall-clock projection. Each operation checks active state and current monotonic time immediately before its effect. Equality means expired. A cleanup timer is only reclamation. At end invalidate membership and capabilities, cancel queued work, signal clients and release RAM. Unknown handles after reclamation fail closed.

Disconnect drops the membership, its queue and the client's reachable plaintext and keys. Fresh admission before expiry is a new join. No P0 resume, offline queue, durable room table, transcript, persisted events or replay. A late owner action cannot recall already forwarded data. Bound egress per peer to 32 frames or 256 KiB, whichever comes first. Disconnect slow consumers. Do not retry ambiguous sends automatically.

## Managed serialization and paging

- Enforce a unique normalized login and exactly one conversation keyed by the user ID through a unique, non-null foreign key and a deferred constraint checking existence at provisioning commit. The administrator ID references the single administrator. Restrict the user side to ordinary accounts. Serialize provisioning by normalized login. An existing name with a different command conflicts. Reject user-chosen recipient IDs.
- Lock account generations, then the conversation row. Recheck authorization, allocate the next sequence under lock and enforce unique (conversation, sequence) and (conversation, sender device, command ID). Store a digest of immutable command fields. Identical retries return the committed result after authorization. Changed data with a reused key conflicts. Retain deduplication with the message.
- Commit message, attachment transitions and outbox entry in one transaction. A rollback has no success response. Publish message.committed only after commit. Consumers deduplicate by conversation and sequence. A transport response, server commit, recipient delivery and read are separate events. Delivery/read receipts remain P1.
- Subscribe first, return the current committed high-water sequence and buffer live events within the peer limit. Fetch newest first with exclusive before and inclusive snapshot high-water, default 30, maximum 100. Bind opaque cursors to viewer, conversation, trust generation and snapshot. Reauthorize each page. On gaps, refetch after the last contiguous sequence. Recheck enrollment boundaries before delivery.

## Attachment transaction and repair

Lock instance and user quota rows in that order, including administrator uploads against the target user's budget. Check nonnegative counters, concurrency, free space and committed + reserved + request against both ceilings. Reserve once per command for 15 minutes. Reject growth beyond a reservation or file ceiling while counting actual ciphertext bytes. Abort on truncation, client cancellation, revocation, timeout or disk failure. Quota reductions block new reservations without deleting existing objects.

Stream to a private exclusive staging name. Validate length and stored-byte digest, flush and atomically rename on the same filesystem to an immutable generated object ID. Sync the directory before publishing. Keep state STAGED until message.send locks the reservation and checks ownership and conversation. Commit references and move reserved to committed using actual bytes exactly once. A delete racing finalization can win only while pending. Never authorize raw paths.

After restart and periodically, lock expired reservations, expire once, release counters and queue idempotent deletion. Reconcile counters from live records. Sweep unreferenced files after a grace period, rechecking references and leases under lock. Missing committed objects trigger an integrity alarm and restoration, never a silent successful download. Test termination at each state boundary, concurrent duplicates, full disk, database rollback, response loss and restore with a pending upload before release.
