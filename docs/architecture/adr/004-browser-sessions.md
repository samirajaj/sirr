# ADR 004 · Browser sessions and administrator access

Design baseline · 2026-12-29 · [#17](https://github.com/samirajaj/sirr/issues/17) · DEC-12, ADM-01–04/08, NFR-01

## Origin and transport policy

Use opaque, revocable server-side sessions. A bearer token in local storage would give injected code a portable long-lived secret. Stateless tokens alone would leave a revocation window. The chosen model costs a state lookup for each protected operation and requires a reachable session store. Fail closed during outages.

| Deployment | Contract |
|---|---|
| Same origin (preferred) | One HTTPS origin routes API and WSS to the backend. Reject unexpected Host and Origin. Trust forwarded headers only from configured ingress peers. |
| Split, same site | Example web and API on distinct HTTPS subdomains of the same operator-controlled site. Allow only the exact configured web origin including port. Fetch with credentials. Respond with credentials allowed, an explicit origin, Vary Origin and allowlisted methods and headers. Never reflect arbitrary origins. Scope cookies to the API host. |
| Cross-site | Put a same-origin reverse proxy in front of the independently deployed API. Direct cross-site browser sessions are unsupported. A public health probe grants no session access. |

Set `__Host-sirr` with Secure, HttpOnly, SameSite=Strict, Path=/ and no Domain. Use 32 random bytes per identifier and store only a digest with account, privilege, family, generation and expiry. Never place credentials in URLs, logs or persistent browser storage. Require exact Origin and a session-bound synchronizer token in a custom header for every mutating browser request, including login via a short-lived anonymous session. Reject missing/null origins, simple form submissions and wildcard credentialed CORS. GET never changes business state. Prevent shared caching.

## State transitions

1. Rate-limit authentication per source, account and instance. Use uniform failures. Use a maintained Argon2id password implementation with unique salts, at least 19 MiB, two iterations and one lane. Benchmark bounded concurrency and increase cost where feasible. Rehash on successful login when parameters change.
2. Provisioning creates a random temporary credential with a 24-hour expiry. Show once via an authenticated handoff and deliver through a separate verified channel. First login grants five minutes for password replacement or logout only. No history, socket or device enrollment is allowed. Consume the credential and revoke existing families atomically. Require a fresh sign-in.
3. Administrators must complete password and a user-verifying WebAuthn assertion with an enrolled credential before any privileged access. Bind the challenge to account, operation, exact web origin and RP ID. Consume once within five minutes. Require a fresh assertion for provisioning, resets, device changes and recovery-code renewal.
4. Rotate on login, elevation and explicit renewal. Use a 15-minute idle and 8-hour absolute bound. Serialize renewal per family with compare-and-swap. Keep spent digests until absolute expiry. Reuse revokes the entire family, including the new token. Coordinate tabs through one renewal request. On ambiguity require login again.
5. Exchange the authenticated CSRF-protected POST for a one-use 30-second socket ticket bound to origin and session. Check WSS Origin and cookie before upgrade, then require the ticket as the first frame within five seconds. Recheck session, account, generation and membership on every protected event and before delivery. Never log tickets.
6. Logout revokes the family. Disable, password or MFA reset and reported compromise invalidate all families and outstanding tickets by incrementing the account generation in the same transaction. Notify all workers to close sockets, invalidate subscriptions and abort transfers. Catch missed notifications with a 15-second heartbeat and recheck at commit and before each outgoing chunk. Reactivation never restores prior sessions. Follow [ADR 002](002-device-trust.md) for separate device trust.

## Bootstrap and loss

A local operator command with protected terminal input creates the only administrator under a database uniqueness constraint and lock. Reject reruns once initialized. No public bootstrap endpoint, default password, seed secret in an image or command-line password. Generate a single-use 10-minute enrollment code shown once. Store its digest. Require a new password, WebAuthn enrollment and confirmation of offline recovery-code storage before activation. Expired setup requires local cancellation and reissue under the same lock. Audit actor, action, time and result only.

Encourage two authenticators. A password plus a single-use high-entropy recovery code grants only a five-minute replacement ceremony. Invalidate the old factors, codes and sessions, require a new verified factor, regenerate offline codes and log in afresh. Store code digests only. No email, support or database switch disables MFA. Total loss requires a documented local operator outage procedure with identity verification, audited re-bootstrap of the same principal and full session invalidation. Keep the service locked until enrollment succeeds. This restores no message keys.

## Evidence required before rollout

Test both origins with disallowed sibling sites, missing and stale tokens, cross-origin socket attempts, parallel renewals, replay, expired idle sessions, first-login bypass attempts, logout during streaming, reset during send and disabled accounts with a missed worker notification. Exercise simultaneous bootstrap, expired setup and lost-factor recovery. Confirm revoked sockets stop receiving and no cookies or credentials appear in captures.

Review sources include OWASP guidance on [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [WebSockets](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html), [passwords](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [MFA](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html). Time limits are Sirr design choices. The foundation health API implements no authenticated session.
