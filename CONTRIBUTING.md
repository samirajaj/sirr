# Contributing to Sirr

Sirr is in early development. Current contributions focus on requirements, threat modeling, architecture decisions, community tooling and bounded feasibility work. Use the [development board](https://github.com/users/samirajaj/projects/1) to find work ready for contribution and discuss the scope in its issue.

## Start with the project context

Read the [PRD](docs/requirements/PRD.md), [SRS](docs/requirements/SRS.md), [public decisions](docs/planning/DECISIONS.md) and [roadmap](docs/planning/ROADMAP.md). Follow the [Code of Conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md).

Technical documentation, identifiers, code comments, commits and pull requests use English. Arabic discussion and translation contributions are welcome; preserve both languages in product requirements. Maintainers can add English summaries of decisions so the wider community can follow them.

## Contribution flow

1. Search existing issues before opening one. Use the bug, user-story, task or decision form; never include private chat data or secrets.
2. Agree on scope, requirement IDs, dependencies and acceptance criteria. Large protocol/auth/deployment changes require an ADR before implementation.
3. Fork the repository if needed. Create one short-lived branch per user story or task from the latest `main` using the [naming rules](docs/community/WORKFLOW.md).
4. Keep related implementation, tests and documentation together in focused commits on that branch. Push the batch to one pull request and add follow-up commits to the same branch. Keep requirements and evidence aligned. Avoid mandatory BaaS or paid dependencies.
5. Run the checks relevant to the change. For repository documentation and tooling, run `node scripts/check-repository.mjs`, `node --test scripts/github/bootstrap.test.mjs scripts/github/check-settings.test.mjs` and `node scripts/github/bootstrap.mjs --dry-run`. Use the Docker development guide to validate Compose changes.
6. Review the complete diff and staged file list against the [publication policy](docs/community/PUBLICATION.md).
7. Open a pull request using the template. Explain the problem/result, cite issues and PRD/SRS IDs, and report checks actually performed with any limitations.

## Review and merge

Dependabot groups eligible security fixes for the pnpm workspace and GitHub Actions separately. Keep alerts and automatic security updates enabled. Review unresolved alerts directly, including advisories without a compatible fix. Review routine upgrades and pinned container images manually each quarter and before major releases. Verify action commit pins and run the relevant tests before merging.

Use Conventional Commits for commits and PR titles, such as `docs(security): specify lost-device recovery behavior`. Review the complete diff, resolve review threads and check the latest commit. Use a merge commit to preserve the task history. Once the merge is confirmed on `main`, remove the task branch and update the linked issue and Project. The maintainer retains merge authority. See [verified GitHub settings](docs/community/GITHUB_SETUP.md) for the enforced rules.

Do not report proposed or untested cryptography as secure. Do not include unrelated formatting, lockfile churn or secret-bearing examples. No CLA, DCO/sign-off requirement or automatic commit-signing requirement is introduced by this contribution guide.

See the [workflow](docs/community/WORKFLOW.md) for story/task quality, status transitions, review comments, branch names and the definition of done.
