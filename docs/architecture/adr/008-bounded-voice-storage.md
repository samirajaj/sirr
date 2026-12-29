# ADR 008 · Bounded voice storage in the integration profile

[Voice playback](https://github.com/samirajaj/sirr/issues/9) · 2026-12-29 · MED-03/05/06/08, MSG-04/05

Use PostgreSQL binary values in the existing private database volume for the local 5,000,000-byte voice trial. Staging and publication can share the message transaction. This avoids introducing another process with filesystem privileges during the experiment. Backups and database logs may include ciphertext, and writes can amplify disk and memory use. Keep the [private filesystem design](006-command-contracts.md) for the proposed deployment until storage and restore measurements justify a decision.

Bound concurrent reads and writes in one listener. Count bytes during collection, then serialize quota checks and staging under a database lock. Charge staged and committed objects against both the target conversation and the instance. Count only actual stored encrypted bytes. This local protocol accepts a single bounded POST with an idempotency key. A short or oversized body cannot reserve space. Expire unpublished objects after 15 minutes. Check session generation and device at publication, commit the message reference and event atomically, and reauthorize each download chunk. No file names, MIME types, keys or plaintext belong in this table.

The driver provisions synthetic accounts and uses the [isolated group fixture](../../../scripts/spikes/test-group.mjs). A production archive format, recovery after trusted-device replacement, space monitoring, authentication ceremonies and external deployment remain outside this profile.
