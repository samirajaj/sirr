# ADR 005 · Verification and retention

P0 policy baseline for review before public use · 2026-12-29 · [#18](https://github.com/samirajaj/sirr/issues/18) · DEC-07/09, ABU-01/02/04/06/07, MSG-07, ADM-08, NFR-05/10

This policy applies to the proposed messaging service. The current foundation preview has no mailbox verification or message store. Publish the effective operator policy, mail processor, jurisdiction and backup window in both languages before collecting data. Disallow extra fields by default.

## Verification boundary

Public creation requires verification by default. Permit only an explicit operator override with a startup warning and visible reduced-protection notice. An invalid value or missing SMTP settings with verification enabled prevents startup. Use standard SMTP with verified TLS and a restricted sender in deployments. The isolated development sink accepts synthetic addresses only. Reject delivery failures without granting access. Do not silently retry with another provider, log delivery payloads or include room details in mail.

Issue one random eight-digit code per challenge. Check a keyed verifier in constant time, bind to a random request handle, replace prior codes on resend and exhaust after five failed attempts. Rate-limit before delivery. Atomically consume a valid code into one random creation grant. Consume the grant and charge creation limits with successful room allocation. A transient capacity failure permits one retry before the original expiry. Concurrent retries cannot allocate a second room. Lose all outstanding challenges and grants on process restart. Rate controls reset too, so throttle restarts and keep independent aggregate edge limits.

## Allowlist and cleanup

Lifetimes are maximum logical access windows. Check expiry on each access. Sweep RAM at least every minute and run durable purge jobs daily with alarms for overdue work. Destroy expired rotating counter keys. Never join challenge or counter records to a room. Use UTC for durable timestamps.

| Data and purpose | Access and lifetime | Cleanup |
|---|---|---|
| Destination and code for dispatch | Verification worker during submission, 30 seconds maximum | Release after SMTP result. External mail systems and recipients may retain copies. |
| Challenge handle, keyed mailbox tag, verifier, attempt count, expiry | Verification worker, five minutes from issuance | Remove on success, replacement, exhaustion or expiry. Keep the verifier key outside the store. |
| Grant digest, mailbox tag, retry bit, expiry | Allocator in RAM, two minutes after successful verification | Drop on successful allocation, second failed allocation or expiry. Never copy to room state. |
| Keyed source or mailbox tags, bucket starts and counts for abuse control | Temporary worker only, fixed UTC hour for IP and UTC day for mailbox. Initial creation caps are three per IP per hour and five per verified mailbox per day. | Discard raw address after tagging. Expire buckets and purpose-specific keys at rollover. No third-party analytics or persistent IP logs. |
| Room handle, capability digests, alias, members, deadline, bounded in-flight frames | Relay RAM, until disconnect for member data or fixed deadline, owner end or restart for room data. Maximum 24 hours. | Drop delivered frames immediately, abandon slow receivers, erase reachable state on end. No snapshots or durable queue. |
| Account ID, username, role, password verifier, MFA public credentials and recovery digests, device public keys and revocation generation | Auth service for account lifetime. Administrator sees status and public device inventory only. | Invalidate replaced factors immediately. Retain revocation floor until decommission. Purge account records on permanent retirement. Disable alone preserves the account. |
| Session and spent-token digests, generation and expiry | Authentication service for at most eight hours. Setup and ticket windows follow [ADR 004](004-browser-sessions.md). | Deny revoked credentials immediately. Expire families and spent-token history together. Exclude sessions from reusable restores. |
| Conversation and sender IDs, device reference, sequence, time, deduplication ID, ciphertext, attachment IDs and bytes, quota totals | Managed server for routing and billing limits, participants for history. Retained for account lifetime including disablement and credential reset. | At permanent retirement or shutdown remove the conversation and media from live storage within 24 hours. No automatic short-term expiry. Key loss does not delete ciphertext. |
| Pending upload ID, owner, reserved bytes, staging path, state and expiry | Managed storage worker, 15 minutes to complete | Release on abort or expiry and reconcile unreachable objects within 24 hours. |
| Administrator actor ID, target ID, event class, UTC time, outcome for accountability | Restricted security operator, 30 days | Daily expiry. No free text, mailbox, token, request body or message identifiers. Keep coarse service counts without participant labels for seven days. |
| Coordinated encrypted managed DB and media snapshots, version, cutoff and integrity manifest | Designated restore operator only, daily snapshots for up to 30 days | Delete expired copies including replicas. Protect backup keys separately. Exclude temporary state, staging and client keys. |

Retain a restricted purge ledger of retired account IDs and purge times for 31 days outside the restore set. Replay it before reopening a restored system and verify media, quotas and revocations. Fail closed if current records are missing. Residual data in backups may remain up to 30 days after live removal. Recipient copies, mailboxes and physical media are outside this cleanup guarantee. P1 covers user deletion/export interfaces. P0 requires operator cleanup and disclosure.

## Before first managed use

**English** — The administrator is your conversation partner. This service retains encrypted messages and attachments for the life of your account, even while disabled. Backups can remain for 30 days after removal. Resetting your password cannot recover old messages without a trusted device. The recipient may keep copies.

**العربية** — المسؤول هو الطرف الآخر في محادثتك. تحتفظ الخدمة بالرسائل والمرفقات المشفّرة طوال عمر حسابك، حتى أثناء تعطيله. قد تبقى النسخ الاحتياطية 30 يومًا بعد الحذف. إعادة تعيين كلمة المرور لا تستعيد رسائلك السابقة من دون جهاز موثوق. قد يحتفظ المستلم بنسخ منها.

## Release checks

Exercise clock boundaries, concurrent verification and allocation, restart, delivery outage, disabled verification, stale grants, purge failure and a restore spanning retirement. Inspect mail, proxy, logs, backup inputs and operator views for forbidden fields. Compare against [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) and the [threat model](../THREAT_MODEL.md). Numeric windows are proposed product limits and need operator validation.
