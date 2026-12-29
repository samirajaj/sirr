# ADR 002 · Device trust and history after loss

Accepted product boundary, protocol integration pending · 2026-12-29 · [#15](https://github.com/samirajaj/sirr/issues/15) · DEC-02, MSG-03/05, ADM-04/06

The account may recover access to future messages. Only an existing trusted device of the **same account** can authorize earlier history for another device. Apply the same rule to the administrator. An operator, reset token, second factor or other participant cannot grant this access. This preserves the approved loss behavior in the [SRS](../../requirements/SRS.md) while keeping the server outside key custody.

## Trust transitions

| Event | Required action | Result |
|---|---|---|
| First verified device | Complete credential setup and applicable MFA, generate fresh device keys locally, independently verify participant credentials before admission. | Start a new trust lineage. No prior ciphertext becomes readable. |
| Additional device | Authenticate the account again. On the trusted device verify the account, new credential and a short-lived, single-use enrollment request by independent comparison. Require explicit confirmation of the requested history range. | Admit a new leaf for future messages. Separately transfer only approved history access over a reviewed authenticated device channel. Confirm receipt before retiring the source. |
| Denied, interrupted or expired enrollment | Invalidate the request after 5 minutes or consumption. Recheck both devices, account status and trust generation at commit. Discard unfinished local imports. | No implicit approval on retry. A new authorization is required. Revoke a partially admitted leaf if setup fails. |
| Disable or credential reset | Invalidate all sessions, pending approvals and active streams. Suspend sends. Reauthenticate and prove existing device possession separately. | A password change supplies no archive keys. Re-enable requires fresh authentication. Retained local copies may survive. |
| Lost or revoked device | Invalidate its access, block new delivery, remove the device from every affected group, verify a new epoch and show the change to the peer before resuming. | Quarantine groups with incomplete updates. Previously obtained data cannot be recalled. |
| Last device lost | Recover account access, invalidate the former trust generation and all old devices, establish a new identity and require peer verification again. | New group state for future messages only. Keep old ciphertext under the retention policy. Show the inaccessible interval explicitly. |

Use an atomic version check for competing last-device claims. Reject stale approvals, cross-account claims, replay, requesting-device self-approval and transfers from a revoked source. Recheck trust before export and import. A device returning after a completed loss reset must enroll afresh and cannot rejoin the former lineage. Treat cloned or rolled-back state as untrusted.

## Custody and continuity

Keep device secrets and any approved local history material protected by the client platform. Managed storage may hold ciphertext, public credentials, revocation state and scoped encrypted archive objects. Exclude plaintext keys, recovery phrases, raw group snapshots and plaintext exports from server backups, logging and analytics. A restored service starts with sessions invalidated and checks device revocations against a current recovery record before serving history. Never resume a stale sending state.

The administrator should enroll a second protected device before retiring the first. For planned replacement, verify each conversation transfer and removal separately. After total loss freeze the inbox, recover administrator authentication and MFA, establish new verified groups per user and show per-conversation gaps. The other participant retains independently authorized access. Neither side can silently restore the other's archive. No transfer of temporary rooms is supported.

Server escrow would change the [threat model](../THREAT_MODEL.md). A standalone recovery phrase would bypass same-account device approval. Both are excluded. A retained archive increases exposure if a trusted client is compromised. [MLS](https://www.rfc-editor.org/rfc/rfc9420.html) epoch secrets must expire independently. The reviewed archive format and secure device channel remain release gates under [ADR 001](001-messaging-protocol.md).

## Required copy before confirmation

| Scenario | English | العربية |
|---|---|---|
| Transfer | Check the new device on your trusted device. Approve only the history you want to share. | تحقّق من الجهاز الجديد على جهازك الموثوق. وافق فقط على نقل السجل الذي تريد مشاركته. |
| Reset | Resetting your password does not restore message keys. | إعادة تعيين كلمة المرور لا تستعيد مفاتيح الرسائل. |
| Last device | You can receive new messages after verification. Without a trusted device, you cannot restore earlier messages. The other participant may still have a copy. | يمكنك تلقّي رسائل جديدة بعد التحقّق. من دون جهاز موثوق لن تتمكّن من استعادة الرسائل السابقة. قد يحتفظ الطرف الآخر بنسخة منها. |
| Peer changed | Your contact's device identity changed. Verify it before sending. | تغيّرت هوية جهاز الطرف الآخر. تحقّق منها قبل الإرسال. |

Test every row for both roles, including cancellation, concurrent revoke and approval, backup rollback and a peer retaining readable history. Verify the warning precedes irreversible reset in Arabic and English. This decision specifies behavior and supplies no implementation evidence.
