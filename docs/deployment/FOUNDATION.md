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

## Container build

Use the repository root with Docker Compose and Linux containers. The build installs the pinned workspace package manager, checks the frozen lockfile and builds both TypeScript services. The web image contains standalone Next.js and static assets. The API image contains the compiled server and production dependencies. Both run as the unprivileged Node user. Database and mail credentials have no role in this preview.

```sh
docker compose -f compose.preview.yml up --build --wait -d
node scripts/check-preview.mjs
docker compose -f compose.preview.yml down
```

The default web address is http://127.0.0.1:3000/en or http://127.0.0.1:3000/ar. Both ports bind to loopback only. Set WEB_PORT and API_PORT in the shell for both commands to avoid conflicts. The browser needs a host-reachable API URL. A container service name would fail in the browser.

The smoke check covers the two locale roots and six sections per language, document direction, runtime origin, positive and negative CORS and the liveness capability flags. Use [ADR 007](../architecture/adr/007-runtime-configuration.md) for independent host configuration and the [dependency guide](DOCKER_DEVELOPMENT.md) for a separate PostgreSQL and Mailpit project. The API still provides public health only. No message storage, verification, public TLS termination or production deployment is enabled by this profile.
