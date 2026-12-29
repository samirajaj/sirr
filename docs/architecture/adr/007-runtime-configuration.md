# ADR 007 · Portable web runtime configuration

Foundation baseline · 2026-12-29 · [#24](https://github.com/samirajaj/sirr/issues/24) · DEP-03, DEC-03/12, SRS-D05

Use Next.js standalone Node output with a per-request, noncached GET /api/runtime. A static export would require a separately published configuration document with its own cache invalidation. Public build-time variables would tie the artifact to the environment. Keep the dynamic endpoint in the web process and deploy the same image digest with different runtime settings.

| Owner | Inputs and boundary |
|---|---|
| Web | Read SIRR_PUBLIC_API_URL at request time. Return only appName, apiBaseUrl and stage. Use HTTPS origins with no credentials, path, query or fragment. Allow loopback HTTP for development. Fail invalid configuration without echoing input. Do not expose process.env or accept URL overrides from request headers. |
| Ingress | Serve the web origin and /api/runtime from Next. Route /api/v1 and a future WSS endpoint to the backend in the same-origin profile. Preserve exact Origin. Terminate TLS at trusted ingress and disable caching for config and private requests. |
| API | Own business logic, authorization, CORS_ORIGINS, private storage, database connection, SMTP, secrets and verification limits. No database driver or privileged API proxy belongs in the web process. |
| Database | Run PostgreSQL on its own private endpoint. Only the managed service receives least-privilege credentials and the trust root for verified TLS. Mount private files beside the managed backend. Keep temporary processing separate under [ADR 003](003-temporary-isolation.md). |

For same-origin production set SIRR_PUBLIC_API_URL to the canonical HTTPS web origin. For split deployments supply the public HTTPS API origin and allowlist the exact browser origin at the API. Use [ADR 004](004-browser-sessions.md) for credentialed traffic, CSRF and sockets. A split hosting provider can use same-origin routing through a reverse proxy. Never give the browser an internal container hostname or promote a successful public GET to proof of session compatibility.

## Acceptance procedure

After `pnpm build`, run `node scripts/check-runtime.mjs` to exercise the standalone server three times on loopback. It checks the JSON allowlist and headers for two origins and the redacted error for a malformed value.

1. Build once from a frozen lockfile without environment-specific browser URLs. Record artifact digest. Scan generated client files for synthetic secret markers and build-only endpoint values.
2. Start the same artifact with two distinct runtime origins in succession. Verify exact allowlisted response keys, no-store, noindex and a browser request to the selected health endpoint. Confirm an invalid setting fails closed without including the input.
3. Run independent HTTPS web, API and database hosts. Check trusted TLS chains, preflight, allowed and denied origins, WSS upgrades and session revocation. Verify database access from the managed service and denial from the temporary runtime.
4. Recreate each service independently. Restore database and media together at the new host, verify private access, then switch DNS and configuration. Keep the prior consistent snapshot for rollback and prevent dual writers.

The preview exposes public liveness only. Track distributed measurement, restart and provider limitations in [#25](https://github.com/samirajaj/sirr/issues/25). No vendor account or managed backend service is required.
