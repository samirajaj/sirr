# Security Policy

## Current status

Sirr has no supported application release yet. Encryption, authentication, non-persistence, key recovery and deployment security are requirements awaiting implementation and validation. Do not use planning artifacts as evidence that Sirr is suitable for sensitive conversations.

## Reporting

To report a vulnerability privately, open the repository's [security advisories page](https://github.com/samirajaj/sirr/security/advisories) and choose **Report a vulnerability**. Include the affected revision, the impact and enough evidence for the maintainers to investigate. Use synthetic data or redact private content and credentials in examples.

## Contributor responsibilities

- Keep credentials, signing/recovery material, production data and private context out of source, issues, logs and Docker build contexts.
- Cite the relevant threat model/ADR for cryptographic or authorization changes. Avoid home-grown messaging protocols.
- Report exactly what was tested and the trust assumptions involved. Never promise absolute secrecy, physical erasure or total DDoS resistance.
- Coordinate any discovered credential leak by revoking/rotating the credential; deleting the latest file alone is insufficient.

See the [publication policy](docs/community/PUBLICATION.md) and [decision register](docs/planning/DECISIONS.md). This file defines the present reporting posture; it does not claim a security review has occurred.
