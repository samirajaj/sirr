# Foundation production build and container profile

[EP-01](https://github.com/samirajaj/sirr/issues/4) · WEB-01/02, DEP-02/03, NFR-09

## Local Node production build

Install with `pnpm install --frozen-lockfile`, then run `pnpm build` and `pnpm start` in the repository root. The launcher copies matching static assets into the standalone Next.js output and runs the compiled API and web server with `NODE_ENV=production`. The two processes listen only on 127.0.0.1. Both stop when either exits. Stop the launcher with Ctrl+C. Rebuild after source changes. Avoid running development and production builds in the same checkout simultaneously.

Set distinct TCP ports in `WEB_PORT` and `API_PORT` before starting if 3000 or 3001 is already occupied. For a one-shot smoke test run `node scripts/start-preview.mjs --check` after the build. It exits after checking all localized pages, linked scripts and styles, runtime configuration, health flags, allowed and denied origins and the absence of experimental API routes. This profile accepts no private conversation data. It starts no database or mail service.

## Public discovery

Set `SIRR_PUBLIC_SITE_URL` in the running web process to the public HTTPS origin of the website. Use a DNS name, optionally followed by a port. Omit credentials, paths, queries and fragments. Restart the web process after changing it. The standalone artifact can serve multiple deployments without recompiling. In Compose the value is passed through the web service environment. For `pnpm start` export the value in the shell.

Keep this separate from `SIRR_PUBLIC_API_URL`. Request headers never set the canonical host. An empty or rejected value yields `noindex` pages, an empty sitemap and no absolute social URLs or structured data. Crawlers must be able to read the noindex directive. Keep private previews behind access controls.

- Verify the canonical, reciprocal Arabic and English [language alternates](https://developers.google.com/search/docs/specialty/international/localized-versions) and English fallback for both home pages and each public section.
- Inspect `/robots.txt` and `/sitemap.xml` for the expected origin and exactly 14 public URLs. Never add invite links, identifiers, chats, API routes or admin data. Search preferences provide no access control.
- The [social cards](../brand/README.md) and Open Graph and Twitter metadata use the current locale. Home pages render answers and FAQ structured data from the same translations. Section pages include breadcrumbs. Keep statements about availability accurate in every language. [Structured data](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data) and [AI search guidance](https://developers.google.com/search/docs/appearance/ai-features) do not guarantee placement or citations.
- Run `node scripts/check-runtime.mjs` after building. This checks separate API and site origins, rejected input, alternate links, crawler output, localized cards and visible answer parity without publishing anything. Run `node scripts/start-preview.mjs --check` to verify the served fonts, icons, static chunks, manifest and public routes.

## Android release link

Both home pages and the Android detail pages link to the [latest GitHub release](https://github.com/samirajaj/sirr/releases/latest). This is a [repository-level link](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases). Before the first release it leads to the releases list. The site makes no GitHub API request to render these pages and presents no installer, version or release date.

When publishing the first signed Android build, include its version, release notes, APK and checksum. Confirm that the intended stable Android release is marked latest. If other platforms start shipping independently, select an Android-specific destination before advertising a download. Update the availability text in both dictionaries and the share cards together. Check the destination from both the landing and download pages before going live.

The server connection check is under self-hosting. Opening the landing page or the illustrative chat does not contact the API.

## Vercel Services

Import `samirajaj/sirr` from `main` as one [Services project](https://vercel.com/docs/services). Use the project name `sirr-website`, root `./`, Services preset and Node.js 24.x. Leave dashboard command and output overrides off. Check that [vercel.json](../../vercel.json) lists only `web` (Next.js) and `server` (NestJS). The root Dockerfile belongs to the separate container workflow. Each service builds its own workspace dependencies.

[Routing](https://vercel.com/docs/services/routing) sends `/api/v1/*` to NestJS with the prefix intact. Next.js handles everything else, including `/api/runtime`. The browser requests the health endpoint directly on the current host. There is no server-to-server call that needs a private binding.

Use the following project environment variables. Keep [system variables](https://vercel.com/docs/environment-variables/system-environment-variables) enabled so Vercel supplies `VERCEL=1` automatically.

| Variable | Value | Environments |
|---|---|---|
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` | Production and Preview, for the [pinned pnpm version](https://vercel.com/docs/package-managers) |
| `SIRR_PUBLIC_SITE_URL` | `https://sirr-website.vercel.app` | Production only, if assigned to this project |

Confirm the domain in the project settings. If the assigned domain differs, use its HTTPS origin and redeploy. Leave the site URL unset in Preview to keep the sitemap empty and request `noindex`. Leave `SIRR_PUBLIC_API_URL`, `CORS_ORIGINS`, `PORT` and `HOST` unset. Do not import the entire `.env.example`. PostgreSQL, Mailpit and private credentials are unnecessary for the public site and health check.

To check routing locally with the [Vercel CLI](https://vercel.com/docs/cli/dev) in a clean checkout, run the following from the repository root. Local mode uses no linked project settings.

```sh
pnpm install --frozen-lockfile
pnpm --filter @sirr/contracts --filter @sirr/i18n run build
vercel dev --local --listen 127.0.0.1:3732
```

Both Vercel services use the same hoisted pnpm layout so the web launcher can reach Next.js at `node_modules/next`. Keep the two install commands identical. A second install with a different layout can remove files referenced by the first service during packaging. The API exports a request handler from `src/app.ts`. Local Node and Docker use `src/main.ts` to open a port.

Check the local origin and repeat on the assigned domain after deployment. Run `node scripts/check-deployment.mjs https://sirr-website.vercel.app` against the public origin. This read-only check verifies both running services, including cases where the build succeeds and only static files load. For a failed request, use its ID to find the first error in Vercel Runtime Logs.

- Open `/ar` and `/en`. Test the connection on `/ar/self-hosting` or `/en/self-hosting`.
- Expect an empty `apiBaseUrl` at `/api/runtime` and `status` equal to `ok` at `/api/v1/health`. Both capability flags remain false.
- Check `/robots.txt`, `/sitemap.xml` and the canonical links against the [public discovery rules](#public-discovery).

## PostgreSQL connection

The public pages work without a database. Set `DATABASE_URL` on the API to enable a read-only connectivity check. Use a dedicated development database and password credentials. The check runs `SELECT 1`. It creates no tables, runs no migrations, and grants no chat access.

1. In the Vercel project, use Storage or the [Neon integration](https://neon.com/docs/guides/vercel-managed-integration). Select a nearby region and [Free](https://neon.com/pricing). Check the displayed price and quotas before creating the resource. No authentication or realtime add-ons are required.
2. Connect only the project that serves the development domain. In Vercel, **Production** means the deployment from `main` even when the site is a development build. Keep Preview isolated. Use no connection name prefix. The app reads the pooled `DATABASE_URL`. Passwordless OIDC is outside this profile.
3. For an existing PostgreSQL host, set the credentialed URL directly in server deployment settings. Use a restricted role and trusted server certificate. Avoid public variable prefixes, logs and build arguments. Do not copy the deployment value into the example file.
4. Deploy the new environment settings. On the self-hosting page choose **Check connection**. The first result checks the API, the second checks PostgreSQL. To require a working database in a smoke run, use `node scripts/check-deployment.mjs https://sirr-website.vercel.app --require-database`.

The API keeps `GET /api/v1/health` independent of storage. `GET /api/v1/ready` returns the service name and one database state. HTTP 200 means `ready`. HTTP 503 means `unconfigured` or `unavailable`. Check the environment scope, credentials, region and database availability privately if needed. No error details are sent to the browser. The process shares simultaneous checks and reuses a positive result for up to 30 seconds or a failure for five seconds. The connectivity check and account service each use a pool of at most two connections per warm instance. Repeated checks may wake a suspended database and consume free usage.

For local development only, a loopback URL may explicitly set `sslmode=disable`. Remote hosts require TLS with certificate verification. [node-postgres](https://node-postgres.com/features/ssl) receives explicit connection fields. Custom URL overrides for certificates, proxy routing and client options are unsupported. Leave the existing Docker profile unchanged.

## Container build

Use the repository root with Docker Compose and Linux containers. The build installs the pinned workspace package manager, checks the frozen lockfile and builds both TypeScript services. The web image contains standalone Next.js and static assets. The API image contains the compiled server and production dependencies. Both run as the unprivileged Node user. Database and mail credentials have no role in this preview.

```sh
docker compose -f compose.preview.yml up --build --wait -d
node scripts/check-preview.mjs
docker compose -f compose.preview.yml down
```

The default web address is http://127.0.0.1:3000/en or http://127.0.0.1:3000/ar. Both ports bind to loopback only. Set WEB_PORT and API_PORT in the shell for both commands to avoid conflicts. The browser needs a host-reachable API URL. A container service name would fail in the browser.

The smoke check covers the two locale roots and six sections per language, document direction, runtime origin, positive and negative CORS and the liveness capability flags. Use [ADR 007](../architecture/adr/007-runtime-configuration.md) for independent host configuration and the [dependency guide](DOCKER_DEVELOPMENT.md) for a separate PostgreSQL and Mailpit project. Database checks return 503 when no database is configured. No message storage, verification, public TLS termination or production deployment is enabled by this profile.

## Managed database release

After confirming storage readiness, follow the [invited account guide](ACCOUNTS.md) to activate the administrator and test access with synthetic users.

Only the production build of `samirajaj/sirr` from `main` for `sirr-website.vercel.app` runs the [release runner](../../apps/server/migrate.mjs) automatically when `DATABASE_URL` is set. This is the development deployment. Keep system variables enabled. Use a dedicated database with schema creation permission. The runner prefers the matching `DATABASE_URL_UNPOOLED` when available. Previews and ordinary builds skip migrations. Keep development secrets out of previews even when the script skips the release.

For an independent operator-managed installation, configure the database privately, build with `pnpm --filter @sirr/server... run build` and explicitly run `pnpm --filter @sirr/server run db:migrate` in the workspace. Check `GET /api/v1/accounts/status` for HTTP 200 and `{"storage":"ready"}`. This check never creates tables or accounts. There is no public migration or code issuance endpoint.

The first release creates the managed schema, restricts public access and records the reviewed SQL checksums. The runner serializes releases and rolls back a failed batch. It refuses to adopt an existing unmanaged schema or modify recorded history. Investigate failures privately using the database console. Verify the target, role and original files before retrying. Never drop an existing schema or edit the ledger to force a rollout. Append new migrations to the manifest. Use additive changes compatible with the previous application since a deployment can fail after commit. For data recovery use a verified backup in an isolated database and follow the [restore guide](RESTORE.md).

Run `node scripts/docker/release.mjs` after the build to exercise a disposable local PostgreSQL instance. The probe generates its own credentials and removes its own volume.
