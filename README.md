# Sirr (سرّ)

An open-source, self-hostable messaging project for temporary private text rooms and persistent administrator-to-user conversations.

**Status — early development.** The current repository contains the design, contribution workflow and development dependencies. The planned stack is TypeScript, Next.js, NestJS, PostgreSQL and Docker.

## Planned experience

- Accountless group text rooms with invitation-based access, a separate owner capability and no durable message history.
- Administrator-provisioned accounts with one private administrator conversation per user, including text, direct voice recording and media.
- Arabic and English from the beginning, with RTL/LTR support; web first and mobile later.
- Project-controlled authentication, database, storage and application logic, with no mandatory BaaS or paid SaaS.

See the [requirements](docs/requirements/PRD.md), [software specification](docs/requirements/SRS.md), [architecture proposal](docs/architecture/SAD.md), [decision register](docs/planning/DECISIONS.md) and [roadmap](docs/planning/ROADMAP.md).

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md), the [workflow](docs/community/WORKFLOW.md), [publication boundaries](docs/community/PUBLICATION.md) and [Code of Conduct](CODE_OF_CONDUCT.md). Review the [security policy](SECURITY.md) before discussing a vulnerability publicly.

Find current work and discussion in [GitHub Issues](https://github.com/samirajaj/sirr/issues). Follow status on the [development board](https://github.com/users/samirajaj/projects/1). Maintainers can find the bootstrap files in the [project setup guide](docs/community/GITHUB_SETUP.md).

## Local development dependencies

The [Docker development guide](docs/deployment/DOCKER_DEVELOPMENT.md) explains how to start PostgreSQL and Mailpit for local development.

## License

The project uses the existing [GNU Affero General Public License v3 text](LICENSE).
