# Sirr Product and Engineering Decisions

Updated 2026-12-29. This register records the product and engineering decisions for the [PRD](../requirements/PRD.md), [SRS](../requirements/SRS.md) and [SAD](../architecture/SAD.md).

## Authority and status

Use the recorded scope and decision status when reviewing product or architecture changes. Use `Open`, `Proposed`, `Accepted`, `Partially resolved`, `Deferred` or `Superseded` for decisions. Document each accepted architecture choice in an ADR with context, alternatives, consequences and requirement IDs.

Sirr is an open-source, self-hostable project that owns its backend, authentication, database, storage and application logic. Docker portability and Arabic/English support apply from the start. The web release precedes mobile releases. Temporary rooms support text and transient state. Managed accounts each have one administrator conversation. The PRD defines the product and dependency constraints.

## Decision register

| ID | Topic | Status and next evidence |
|---|---|---|
| DEC-01 | Encryption protocol and authenticated group membership | Proposed MLS browser and interoperability trial. Identity binding, archive design and reviewed test evidence still gate adoption. [Details](../architecture/adr/001-messaging-protocol.md) |
| DEC-02 | Device enrollment, history and key recovery | Accepted recovery boundary. Future access survives account recovery. Earlier history requires an existing trusted device of the same participant, including the administrator. Archive transfer implementation awaits review. [Details](../architecture/adr/002-device-trust.md) |
| DEC-03 | Hosting and deployment feasibility | Open; validate Compose and distributed profiles. No free host is approved; provider capability claims require current evidence. |
| DEC-04 | Locale, limits and workload | Proposed; default locale, exact byte units, ciphertext overhead and numeric budgets require review and measurements. |
| DEC-05 | License and name | Partially resolved; owner accepted the existing AGPL v3 `LICENSE` on 2026-11-25. Name/trademark availability remains open. No additional project “or later” designation is inferred. |
| DEC-06 | Temporary runtime isolation | Accepted separate relay for the local profile. Network and mount denials measured in the isolated fixture. [Details](../architecture/adr/003-temporary-isolation.md) |
| DEC-07 | Verification, SMTP and metadata | Partially resolved; owner requires email verification by default in public deployments, explicitly disableable by the operator. SMTP source, retention/counters and failure policy detail remain open. Never silently bypass enabled verification. |
| DEC-08 | Browser media and encrypted playback | Open; approve supported browser/device/codec matrix, low-memory behavior, encrypted seeking and client optimization limitations. |
| DEC-09 | Retention, deletion and backups | Open; publish a basic P0 retention policy; deletion/export interfaces remain P1. Define backup expiry and recovery/deletion limitations. |
| DEC-10 | iOS distribution | Deferred; signing/build/distribution feasibility precedes promises. |
| DEC-11 | Web MVP priorities | Accepted on 2026-12-01. Adopt the existing PRD priorities. P0 includes direct microphone recording, administrator MFA, mandatory first-login password change and accessible themes. P1 includes delivery and read states, unread counts, replies, export and deletion interfaces, advanced media and PWA. |
| DEC-12 | Sessions, origins and administrator bootstrap | Proposed opaque sessions, exact origin controls, WebAuthn MFA and local bootstrap. Rollout requires the negative and recovery tests in ADR 004. [Details](../architecture/adr/004-browser-sessions.md) |
| DEC-13 | Support and quality targets | Open; define browsers, workload, load duration, latency, accessibility assessment and RPO/RTO. |
| DEC-14 | Temporary non-persistence boundary | Proposed persistence boundaries. Application, proxy, browser and host inspections remain required. [Details](../architecture/adr/003-temporary-isolation.md) |
| DEC-15 | Canonical message command and acknowledgment | Open; define persistence, retries/idempotency and shared REST/socket behavior. |
| DEC-16 | Room lifecycle and disconnect semantics | Partially resolved on 2026-12-01. Successful room creation fixes the deadline. Waiting, joining and sending leave it fixed. The API and event contracts still need expiry and disconnect handling. Reconnect is P1 under TMP-11, with forwarding-only behavior under TMP-09. |
| DEC-17 | Community workflow and local tooling | Accepted on 2026-11-25. Maintain public contribution standards, a GitHub Project and development Compose tooling. |

## Delivery references

The [development board](https://github.com/users/samirajaj/projects/1) tracks work in progress. Use the [roadmap](ROADMAP.md) for phase gates and the [publication policy](../community/PUBLICATION.md) when sharing evidence.

The [development Compose profile](../deployment/DOCKER_DEVELOPMENT.md) provides PostgreSQL and a local mail sink. Production deployment, protocol validation and security testing have their own acceptance evidence.

## Recorded technical direction

TypeScript, Next.js App Router, custom NestJS, PostgreSQL and Docker Compose are the recorded direction. TypeORM/pg, detailed socket/session transport, UI libraries, Caddy, workspace tooling and the mobile framework still require specification or ADRs. Web Crypto is not a complete messaging protocol. No mandatory proprietary cloud service may be introduced to bypass unresolved choices.
