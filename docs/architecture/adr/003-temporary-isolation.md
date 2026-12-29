# ADR 003 · Separate temporary relay

Accepted for the local reference profile · 2026-12-29 · [#16](https://github.com/samirajaj/sirr/issues/16) · DEC-06/14, NFR-03/04, TMP-08/09

Use separate entry points, identities and networks for temporary and managed workloads. One combined Node process could reuse its heap and listener, but would inherit database credentials, media mounts, network routes and failure domains. Even two processes sharing those resources lack the reference boundary. Reject the combined profile for public temporary traffic.

- The temporary entry point may import shared wire contracts, validation and transient room logic. Keep managed repositories, ORM modules, media clients, admin configuration and generic request loggers out of its dependency graph. Build it separately. Verify imports and bundled dependencies in CI when this entry point exists.
- Allow only the ingress relay path and a dedicated constrained mail relay for verification. Never mount managed secrets, storage or the Docker socket. Forbid database, host gateway, public egress and direct management access. Fail closed if the required network separation cannot be provided. Rerun denial probes against each actual deployment, including exposed host addresses and IPv6 when enabled.
- Keep room state in bounded memory with no replay, durable queues or persistent retries. Disable request body, query, token and frame logging, tracing, disk buffering, swap and dumps along the temporary path. Exclude containers and volatile state from snapshots and backups. On restart close rooms and invalidate capabilities. Use no-store responses, strip invite fragments promptly, exclude browser caches and storage, and clear reachable data on disconnect or page exit. Browser restore, recipient copies and host memory remain residual risks.

## Reproducible permission check

Run `node scripts/docker/isolation.mjs` with Docker Compose. The disposable fixture has two idle unprivileged Node processes, one PostgreSQL server, two internal networks and a private volume. It publishes no ports. The control must reach the healthy database by both service name and numeric address and see the volume. The temporary process must fail both connections with no mount or managed credentials. Each Node container is limited to 160 MiB and half a CPU, PostgreSQL to 256 MiB and half a CPU. A random project name scopes cleanup.

On 2026-12-29, Docker Engine 29.9.3 and Compose 5.7.1 with Node 24 bookworm-slim and PostgreSQL 17 alpine passed. Managed DNS and direct TCP connected, and the media mount was visible. Temporary DNS returned EAI_AGAIN, numeric TCP returned ENETUNREACH and the media path was absent. Idle PID 1 RSS was 43,296 KiB for the control and 43,180 KiB for the additional process. This single sample includes shared pages. Measure loaded working sets before sizing a host.

The fixture proves a container permission boundary only. Ingress, SMTP, import restrictions, an actual application, OS and browser persistence inspection and overload behavior require separate evidence before deployment. See the [threat model](../THREAT_MODEL.md).
