# Sirr (سرّ)

[English website](https://sirr-website.vercel.app/en) · [الموقع بالعربية](https://sirr-website.vercel.app/ar) · [Self-hosting guide](docs/deployment/FOUNDATION.md) · [Releases](https://github.com/samirajaj/sirr/releases/latest)

[![Sirr — Self-hosted messaging.](docs/brand/github-social-preview.png)](https://sirr-website.vercel.app/)

Sirr is an open-source messaging project you can host on your own server. It is designed for temporary group rooms and ongoing private conversations between an administrator and each user.

**Private web trial.** [Sign in with a test account](https://sirr-website.vercel.app/en/accounts) to exchange text with the administrator or host a temporary room for guests on the same local network. Read the [account and device guide](docs/deployment/ACCOUNTS.md) and [room instructions](docs/deployment/DIRECT-ROOMS.md). Use fictional data only. The first signed Android APK will appear in GitHub Releases when it is ready.

See the [visual identity and asset kit](docs/brand/README.md) for artwork, colors, local fonts, mobile icons and social cards.

## Planned experience

See the [feasibility results and limitations](docs/experiments/FEASIBILITY.md) for local hosting, access-control and browser experiments. The test components are separate from the public preview.

- Accountless group text rooms with invitation-based access, a separate owner capability and no durable message history.
- Administrator-provisioned accounts with one private administrator conversation per user, including text, direct voice recording and media.
- Arabic and English from the beginning, with RTL/LTR support; web first and mobile later.
- Project-controlled authentication, database, storage and application logic, with no mandatory BaaS or paid SaaS.

See the [requirements](docs/requirements/PRD.md), [software specification](docs/requirements/SRS.md), [architecture proposal](docs/architecture/SAD.md), [decision register](docs/planning/DECISIONS.md) and [roadmap](docs/planning/ROADMAP.md).

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md), the [workflow](docs/community/WORKFLOW.md), [publication boundaries](docs/community/PUBLICATION.md) and [Code of Conduct](CODE_OF_CONDUCT.md). Review the [security policy](SECURITY.md) before discussing a vulnerability publicly.

Find current work and discussion in [GitHub Issues](https://github.com/samirajaj/sirr/issues). Follow status on the [development board](https://github.com/users/samirajaj/projects/1). Maintainers can find the bootstrap files in the [project setup guide](docs/community/GITHUB_SETUP.md).

## Run the foundation preview

To review the local production build on Node.js 24–26 with the pinned pnpm, run the following from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open [العربية](http://127.0.0.1:3000/ar) or [English](http://127.0.0.1:3000/en). Startup checks the API, pages and static files. Both listeners are local. The public site can check the API and an optional PostgreSQL connection. Stop both with Ctrl+C. See the [build and verification guide](docs/deployment/FOUNDATION.md) for alternate ports and one-shot validation.

For a local container build and bilingual smoke check, follow the [foundation Docker guide](docs/deployment/FOUNDATION.md#container-build).

The [Vercel Services profile](docs/deployment/FOUNDATION.md#vercel-services) serves the site and API on one domain. Follow the [PostgreSQL connection guide](docs/deployment/FOUNDATION.md#postgresql-connection) to verify a dedicated development database from the self-hosting page.

For development with hot reload, use the same installation.

```sh
pnpm dev
```

Open `http://127.0.0.1:3000/en` for English or `http://127.0.0.1:3000/ar` for Arabic. The API liveness endpoint is at `http://127.0.0.1:3001/api/v1/health`. Run `pnpm typecheck` and `pnpm test` to verify local changes.

Set `SIRR_PUBLIC_API_URL` on the running web service to select an HTTPS API origin without rebuilding. Plain HTTP is limited to loopback for development. See [runtime configuration](docs/architecture/adr/007-runtime-configuration.md) for origin routing and the public configuration boundary.

Set `SIRR_PUBLIC_SITE_URL` only for the intended public HTTPS website. An empty value keeps previews out of the public sitemap and requests no indexing. See [public discovery](docs/deployment/FOUNDATION.md#public-discovery).

## Try a temporary room locally

The [local room walkthrough](docs/experiments/ROOMS.md#interactive-room) uses a disposable inbox and separate browser tabs. Create a room, verify the participants together and exchange text. Use synthetic data only. This experiment runs separately from the public website.

## Try managed accounts locally

The [account walkthrough](docs/experiments/ACCOUNTS.md) covers administrator setup with WebAuthn, provisioning, device verification and revocation. Compare the code in two separate browser profiles, then exchange text and short voice messages. This trial uses disposable accounts, a local PostgreSQL instance and fresh keys for each pairing. The automated test uses a virtual authenticator and simulated microphones.

## Mobile starter

The [React Native app](apps/mobile/App.tsx) uses Expo and TypeScript. It displays a bilingual design preview with local fonts, the stacked logo and automatic light and dark themes. It has no sign-in, messaging or backend connection.

After the workspace install, run `pnpm mobile` from the repository root. On a trusted Wi-Fi network, open the QR code on an Android phone with [Expo Go](https://docs.expo.dev/get-started/start-developing/) for SDK 58. Stop the development server with Ctrl+C. The web and API servers can stay off.

Run `pnpm --filter @sirr/mobile typecheck` to check the application and `pnpm --filter @sirr/mobile test` to export the Android bundle to `apps/mobile/dist`. This is a development scaffold. Device testing and signed packages are separate work.

## Local development dependencies

The [Docker development guide](docs/deployment/DOCKER_DEVELOPMENT.md) explains how to start PostgreSQL and Mailpit for local development.

## License

The project uses the existing [GNU Affero General Public License v3 text](LICENSE).
