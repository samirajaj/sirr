# Hosting trial · isolated local Compose

[Issue #25](https://github.com/samirajaj/sirr/issues/25) · 2026-12-29 · DEP-02/03/05/07, NFR-06

## Candidate and limits

The owner authorized local synthetic experiments only, within 60 minutes, four CPUs, 6 GiB RAM and 10 GiB disk, with no external deployment, mail delivery or spending. Test a self-hosted Linux container network on Docker Engine 29.9.3 with Compose 5.7.1. No hosted plan or free-tier availability was assessed. The results cannot establish a provider's uptime, outbound SMTP policy, public bandwidth or pricing.

Reference behavior checked on 2026-12-29 comes from [Compose network isolation](https://docs.docker.com/reference/compose-file/networks/), [PostgreSQL 18 server identity verification](https://www.postgresql.org/docs/18/libpq-ssl.html) and [WebSocket opening semantics](https://www.rfc-editor.org/rfc/rfc6455.html). The measurements below are from the local fixture.

## Reproduce

Run `node scripts/docker/hosting.mjs` in a clean checkout with Docker Compose, then `node scripts/docker/development.mjs` for the separate local SMTP trial. Both fixtures use generated passwords and distinct disposable volumes. Never attach a real database or expose the test HTTP service. It handles a single synthetic stream and sends a fixed WebSocket frame. The database trial generates a one-day test certificate inside the disposable service, then checks hostname and trust from another container.

### Observations

- PostgreSQL 18 negotiated TLS 1.3 with verify-full. The restricted role read a synthetic row and lacked INSERT. A custom-format table dump restored the row to an independent fresh PostgreSQL cluster. The restore path used an isolated test network. It did not exercise production backup encryption.
- The Node 24 fixture accepted exactly 5,000,000 streamed bytes and returned 413 at 5,000,001. The prior object retained its expected size across replacement. An open WebSocket received a frame and disconnected during replacement. A new socket received a frame after health recovery. Replacement through the final client check took 8,361 ms in one trial.
- A single Docker stats sample after transfer showed service 27.4 MiB / 24.73% CPU, database 48.28 MiB / 0.04%, recovery 41.39 MiB / 8.65%, peer 18.37 MiB / 0% and database client 936 KiB / 0%. The limits totaled 2.5 CPUs and 1,344 MiB. A sample is insufficient for peak sizing.
- The [development smoke run](../deployment/DOCKER_DEVELOPMENT.md) verified synthetic SMTP delivery to Mailpit 1.34.0. The [isolation check](../architecture/adr/003-temporary-isolation.md) separately denied temporary database and media access.

## Decision and migration

Retain Compose as the local trial profile. Keep public hosting unqualified. A real distributed candidate still needs sustained WSS and proxy timeout tests, pool and bandwidth measurements, external mail policy and delivery, simultaneous uploads, disk pressure, coordinated restore, authorized decryption and the [full workload](../requirements/QUALITY_TARGETS.md). No increase to the draft limits follows from a single transfer.

For a move, provision the private network, trust roots and least-privilege roles first. Freeze writes and let temporary sessions expire. Capture one database and media cutoff, copy immutable objects and a verified manifest, restore into an empty target, then check counts, quotas, object hashes and current revocations. Test access from authorized devices. Reconfigure origins and ingress per [ADR 007](../architecture/adr/007-runtime-configuration.md), switch traffic and allow writes at one site only. Keep the source read-only for rollback. Reconcile any post-cutover writes before switching back.
