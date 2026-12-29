# Foundation container profile

[EP-01](https://github.com/samirajaj/sirr/issues/4) · WEB-01/02, DEP-02/03, NFR-09

Use the repository root with Docker Compose and Linux containers. The build installs the pinned workspace package manager, checks the frozen lockfile and builds both TypeScript services. The web image contains standalone Next.js and static assets. The API image contains the compiled server and production dependencies. Both run as the unprivileged Node user. Database and mail credentials have no role in this preview.

```sh
docker compose -f compose.preview.yml up --build --wait -d
node scripts/check-preview.mjs
docker compose -f compose.preview.yml down
```

The default web address is http://127.0.0.1:3000/en or http://127.0.0.1:3000/ar. Both ports bind to loopback only. Set WEB_PORT and API_PORT in the shell for both commands to avoid conflicts. The browser needs a host-reachable API URL. A container service name would fail in the browser.

The smoke check covers the two locale roots and six sections per language, document direction, runtime origin, positive and negative CORS and the liveness capability flags. Use [ADR 007](../architecture/adr/007-runtime-configuration.md) for independent host configuration and the [dependency guide](DOCKER_DEVELOPMENT.md) for a separate PostgreSQL and Mailpit project. The API still provides public health only. No message storage, verification, public TLS termination or production deployment is enabled by this profile.
