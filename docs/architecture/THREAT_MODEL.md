# Sirr Messaging Threat Model

| Field | Value |
|---|---|
| Status | Draft for review |
| Date | 2026-12-01 |
| Scope | Public web, temporary rooms and managed administrator conversations |
| Tracking | [TASK-004](https://github.com/samirajaj/sirr/issues/13) |
| Inputs | [SRS](../requirements/SRS.md), [architecture proposal](SAD.md), [decision register](../planning/DECISIONS.md) |

## Scope and security objectives

This model identifies what the proposed web system protects, where it crosses trust boundaries and what evidence the controls require. It covers the browser, hosting and client delivery, the temporary and managed services, SMTP, durable storage and backups. Validate the applicable boundaries for both single-host and distributed deployments.

- **Temporary rooms** support accountless group text. The application relays authenticated ciphertext with bounded transient state. Successful creation sets a fixed server deadline. Invitation and owner authority require separate credentials. Public room creation uses email verification by default. See TMP-01 through TMP-10, ABU-01, DEC-07 and DEC-16.
- **Managed messaging** gives each user one conversation with the administrator, who is an intended recipient. It stores ciphertext for authorized devices and records the metadata needed to route, authorize and retain messages. Historical access on a new device requires authorization from an existing trusted device. A managed user who loses the last trusted device can recover the account for future messages. See MSG-01 through MSG-07 and DEC-02.
- **Shared objectives** protect message and attachment plaintext and usable content keys at authorized endpoints. Enforce identity, membership and operation limits independently of the interface. Define observable failure behavior and bound resource use. See NFR-01 through NFR-06.

## Assets and trust boundaries

| Boundary | Assets that cross it | Trust assumption or constraint |
|---|---|---|
| Web deployment and browser | Application code, account or room credentials, keys, plaintext and playback state | The browser and code it runs are part of the trusted endpoint. A host that alters delivered code can undermine client-side protection. Authorized recipients can keep their own copies. |
| Browser and HTTPS/WSS entry point | Requests, encrypted messages and uploads, session or room authorization, connection metadata | TLS protects transport to the endpoint. The entry point observes metadata and must handle headers, URLs, telemetry and buffering according to the deployment profile. |
| Temporary service and deployment runtime | Transient room membership and deadlines, relay ciphertext, verification grants and bounded counters | The service enforces room authority and expires transient state. The proposed isolated process has no managed database credentials, database network route or media mount. DEC-06 and DEC-14 define what to verify on each host. |
| Temporary service and SMTP provider | Destination mailbox, verification code and delivery metadata | The mail provider can observe delivery data and the code. Limit content to verification and define the permitted recipient data, counters and lifetimes under DEC-07. |
| Managed service and durable storage | Account and membership records, encrypted message and attachment content, quota and delivery metadata | Database, storage and backup access must preserve the confidentiality of plaintext and usable participant keys under the selected protocol. Enforce authorization before reads and writes. |
| Existing trusted device and newly enrolled device | Device authorization and access to historical keys | The receiving device must establish trust through an existing trusted device of the same account before reading history. Account authentication and key authorization are separate decisions. DEC-02 and DEC-12 cover enrollment, revocation and administrator continuity. |

## Data flows

### Temporary rooms

1. The browser requests creation and completes configured verification. SMTP handles the short-lived verification code. The temporary service consumes the applicable verification grant and applies room and resource limits.
2. The service creates bounded room state and its deadline. The owner and participant credentials grant different operations. The selected protocol authenticates participants and their keys.
3. Participants encrypt and decrypt content in their clients. The relay checks membership, operation limits and the deadline before forwarding ciphertext. The temporary service has transient forwarding state. A late join or disconnect leaves missed messages unavailable.
4. Owner termination, expiry and process restart end rooms. On observed end, compliant clients clear the displayed conversation and reachable room key references. Physical memory erasure and deletion of recipient copies are outside that action. Test proxy and operating-system artifacts within the supported deployment boundaries.

### Managed conversations

1. The administrator provisions a user account. The authentication design establishes the account session and a separate process authorizes the user's device and participant keys.
2. The browser sends ciphertext for its authorized conversation. The service checks identity, membership and account state for each REST request and socket operation. Managed storage persists encrypted content and the metadata needed for delivery and retention.
3. Clients retrieve and decrypt authorized history and media. Attachment finalization and playback follow the same conversation authorization and ciphertext validation as other managed content.
4. An existing trusted device can authorize historical access on a new device. After loss of the last trusted device, account recovery restores access to future messages. Existing ciphertext and access from other authorized devices follow the key and retention policies. Managed backups and restores require evidence for both ciphertext integrity and authorized decryption.

## Threats, candidate controls and evidence

| Threat | Candidate controls | Residual risk | Evidence to collect |
|---|---|---|---|
| Unauthorized room membership, impersonation or owner action | Select a reviewed protocol that authenticates participant identities and keys. Enforce distinct invitation and owner authority. Define replay handling. | Authorized participants can share room information or retain content. Compromised devices can act with their available authority. | Test multiple authorized participants, rejected membership and owner operations, key changes and replay rejection under DEC-01. |
| Compromised web code, dependencies or endpoints | Serve reviewed client builds over authenticated transport. Control third-party scripts and dependencies and record the trust assumption for client delivery. | Host or endpoint compromise can expose content and keys available to that endpoint. | Review production client dependencies and content policy. Record claims that are supportable under the deployed client-delivery model. |
| Account or session compromise and cross-user access | Enforce administrator MFA, membership and account state at REST and socket boundaries. Define revocation for disabled users and credential changes. | A compromised authorized administrator device can expose conversations available to it. | With synthetic users, verify denial for another user's history, events and attachment requests. Verify revocation on existing connections as well as new requests. |
| Disclosure of credentials or participant metadata through telemetry, URLs or browser state | Minimize and redact logs. Keep invite secrets, OTPs, keys and message content out of proxy logs, telemetry and error reports. Define metadata retention and access. | Operators and SMTP providers can observe metadata needed to run their services. Browser behavior and recipient copies introduce additional exposure. | Inspect redacted proxy, application, browser and SMTP artifacts from normal and failing flows. Verify metadata cleanup under DEC-07, DEC-09 and DEC-14. |
| Temporary contents persist after expiry, crash or restart | Keep room state and forwarding in RAM. Evaluate process isolation, proxy buffering, error capture, swap, dumps, snapshots and backups. Bound queues and clear reachable client state on observed end. | Host configuration and browser or recipient actions can retain copies outside the application. | Run expiry, termination, restart and failure checks. Inspect database, media, log, cache and backup inputs and verify network and mount boundaries for each supported profile. |
| Verification abuse, enumeration and resource exhaustion | Bound grants, attempts, allocations, payloads, connections and queues. Use single-use verification and fail closed when enforcement is enabled and mail fails. | Shared infrastructure and sustained abuse can affect availability. | Test concurrent grant use, verification failure, bounded workloads and slow clients with synthetic data. Record observed resource use and supported limits. |
| Key or history exposure during enrollment, reset or device loss | Authenticate enrollment and protect historical key transfer through an existing trusted device. Keep account recovery independent of historical key access. | Losing the last trusted device makes prior history unavailable to the recovered user. Administrator continuity requires its own design and evidence. | Test trusted-device transfer, account recovery with no trusted device, revocation and authorized access by the other participant. |
| Confidentiality or integrity loss in managed storage, downloads or backup | Store ciphertext with scoped metadata. Authorize retrieval and validate ciphertext integrity. Bound upload reservations and coordinate database and media backup consistently. | Routing and storage metadata remain visible to infrastructure operators. Retention and deletion limits depend on backup and recipient policies. | Test unauthorized reads, corrupted content, canceled uploads, quota cleanup, restart and clean-environment restore. Verify decryption from an authorized client. |
| Join or send races expiry, termination, revocation or persistence failure | Validate room and membership state before accepting operations. Define ordering, idempotency and durable acknowledgment in the API and event contracts. | Service outages can interrupt forwarding or delay managed delivery. | Test operations at the deadline, retries and failures around persistence and termination. Verify that only committed writes receive durable acknowledgment. |

## Follow-up and evidence review

- Compare established protocol and library candidates, and specify trusted-device enrollment and administrator continuity. [TASK-005](https://github.com/samirajaj/sirr/issues/14) · [TASK-006](https://github.com/samirajaj/sirr/issues/15)
- Resolve the temporary runtime boundary, session and administrator bootstrap design, and the verification and retention policy. [TASK-007](https://github.com/samirajaj/sirr/issues/16) · [TASK-008](https://github.com/samirajaj/sirr/issues/17) · [TASK-009](https://github.com/samirajaj/sirr/issues/18)
- Specify API, event and data invariants. Use the supported browser, workload and hosting experiments to measure limits and verify the actual isolation and deployment profiles. [TASK-010](https://github.com/samirajaj/sirr/issues/19) · [TASK-011](https://github.com/samirajaj/sirr/issues/20) · [SPIKE-001](https://github.com/samirajaj/sirr/issues/25) · [SPIKE-002](https://github.com/samirajaj/sirr/issues/26)

For each check, record the build, environment, assumptions, result and unresolved risk. Use synthetic fixtures for shared evidence. Review the threat model against the selected protocols and deployment profiles before relying on its controls in a release.
