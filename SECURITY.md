# Security Policy

## Current status

Sirr has no supported application release yet. Encryption, authentication, non-persistence, key recovery and deployment security are requirements awaiting implementation and validation. Do not use planning artifacts as evidence that Sirr is suitable for sensitive conversations.

## Reporting

Private vulnerability reporting is pending setup. To request a private contact, open an issue that only asks for a contact method. Share vulnerability details, credentials and affected data through a verified private channel. Follow setup progress in the [private reporting task](https://github.com/samirajaj/sirr/issues/23).

## Contributor responsibilities

- Keep credentials, signing/recovery material, production data and private context out of source, issues, logs and Docker build contexts.
- Cite the relevant threat model/ADR for cryptographic or authorization changes. Avoid home-grown messaging protocols.
- Report exactly what was tested and the trust assumptions involved. Never promise absolute secrecy, physical erasure or total DDoS resistance.
- Coordinate any discovered credential leak by revoking/rotating the credential; deleting the latest file alone is insufficient.

See the [publication policy](docs/community/PUBLICATION.md) and [decision register](docs/planning/DECISIONS.md). This file defines the present reporting posture; it does not claim a security review has occurred.
