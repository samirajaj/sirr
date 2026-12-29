# Self-hosting boundaries and restore drill

2026-12-29 · [#6](https://github.com/samirajaj/sirr/issues/6) · DEP-02/06, NFR-03/07

## Available profiles

Start the [standalone preview](FOUNDATION.md) from a fresh checkout and test its locale routes, CORS and health. Run [development dependencies](DOCKER_DEVELOPMENT.md) separately. The preview handles no real conversations. Keep PostgreSQL and Mailpit on loopback. The two profiles can start independently. Avoid reusing development credentials and data for other instances.

The [temporary boundary](../architecture/adr/003-temporary-isolation.md) excludes database credentials, storage mounts, persistent queues, dumps, logs and backups. The managed service owns an independent private database and private object volume. Do not put these under a web root or expose file paths to clients. Use opaque IDs and require authorization on every read. Volume persistence alone provides no disaster recovery.

## Recovery contract for a managed deployment

1. Record build, schema, database major version, snapshot time and last committed sequence. Quiesce writes and repair or drain pending transfers. Freeze the database and objects at one cutoff. Exclude staging, caches, sessions, temporary state and client keys.
2. Produce a consistent database dump and corresponding immutable object set. Verify expected sizes, content hashes and counts. Authenticate the manifest independently, encrypt the backup and restrict access to restore operators. Protect recovery credentials and current revocation and retirement records separately. Follow the [retention schedule](../architecture/adr/005-retention.md).
3. Restore to an isolated empty compatible database and a new private volume. Abort on any checksum, version, reference or quota mismatch. Restore ACLs and scoped application roles. Invalidate sessions, replay retirement and revocation decisions and reconcile upload reservations before ingress or delivery.
4. Check the recorded cutoff and every referenced object. Exercise an enabled account and an unauthorized account. Verify decryption only from a trusted client and verify missing-key behavior on a new device. Freshly authenticate the administrator. Until these checks pass, keep the target offline and source read-only. Reject a partial restore and retry from a consistent snapshot.
5. Switch one writer, run health checks and record measured RPO and RTO against the [targets](../requirements/QUALITY_TARGETS.md). For rollback, stop writes and reconcile any newer commits before reverting. Record operator, cutoff and outcome without identifiers or secrets.

## Local evidence

Run `node scripts/docker/restore.mjs` from the root. It starts PostgreSQL 17 in an isolated source project with one 65,536-byte random object and one referencing row. With no concurrent writers it captures a dump, object and integrity manifest. It stops the source before starting a fresh target with independent storage and read-only backup access. It verifies the restored table and object, then changes a byte count to exercise the rejection path. The fixture tears down its own volumes.

The fixture tests consistency and accidental corruption only. A colocated checksum does not authenticate a hostile backup. Production key handling, authenticated restore, point-in-time recovery, proxy configuration and authorized message decryption require the deployed managed implementation.

On 2026-12-29, the clean synthetic restore and integrity check completed in 8,357 ms on the local Compose fixture. The changed file failed reconciliation. This small fixture does not predict production recovery time.
