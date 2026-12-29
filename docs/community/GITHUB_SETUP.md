# GitHub Project Maintenance

Use this guide to maintain the [Sirr development board](https://github.com/users/samirajaj/projects/1) and its bootstrap configuration. Contributors can follow status and join discussions in [GitHub Issues](https://github.com/samirajaj/sirr/issues).

## Bootstrap configuration

The [manifest](../planning/github-project.json) defines the bootstrap configuration for one public Project linked to `samirajaj/sirr`. It includes five workflow fields, 23 labels, eight milestones and 28 initial issues. The generated [bootstrap index](../planning/BACKLOG.md) lists those entries.

The script creates a new board as public because the manifest contains public community work. It refuses an existing private board with the same name rather than changing its visibility. It does not create commits, push files, install software, change repository permissions or create authentication tokens.

## Preview and review

Only Node.js is needed for local preview/tests:

```text
node scripts/github/bootstrap.mjs --dry-run
node --test scripts/github/bootstrap.test.mjs
node scripts/check-repository.mjs
```

The default invocation previews the manifest offline. Review issue wording, dependencies, milestone, priority and effort before applying changes. Run `node scripts/github/bootstrap.mjs --render-backlog` after manifest edits to update the index.

## Authenticate locally and apply

The script checks that the active GitHub CLI account matches the owner in the manifest. Use an account with repository and Project write permissions. For this public repository, the script requires access covered by the `public_repo` and `project` OAuth scopes. Follow the [GitHub CLI authentication guide](https://cli.github.com/manual/gh_auth_login).

An owner-managed classic OAuth login may use:

```text
gh auth login --hostname github.com --web --scopes public_repo,project
gh auth status --hostname github.com
gh api --hostname github.com user --jq .login
```

Keep credentials in GitHub CLI's authentication store. For an existing login, see [gh auth refresh](https://cli.github.com/manual/gh_auth_refresh).

After reviewing the exact manifest, run:

```text
node scripts/github/bootstrap.mjs --apply
```

`--apply` writes to GitHub after checking the active account, target repository, and existing resources. The unit tests use a simulated GitHub client. Verify account permissions and inspect the resulting resources when applying changes.

## Reruns and interruption

Setup reuses labels/milestones by name/title, a unique matching public Project by title and owner-created issues by stable `sirr-backlog` markers. Do not remove markers or rename the configured board without reconciling the manifest. Closed owner issues are reused rather than reopened. Existing issue content, labels, milestone and existing board item values are preserved.

The script initializes Status options only on a newly created empty board. Existing boards must already include the configured options; missing options produce an actionable failure instead of overwriting community fields. A failure can leave partial remote setup because GitHub has no transaction spanning these resources. Inspect the reported error, resolve it and rerun. Lost issue-create responses are tested for duplicate prevention. Do not run multiple bootstrap processes concurrently; a read-before-create check cannot prevent every race between separate clients.

If interrupted during board visibility/status initialization, reconcile those properties manually before rerunning. If interrupted while assigning a newly added item's fields, fill missing values manually; reruns deliberately do not reset existing item fields. Permission failures or partial runs must not be reported as successful full setup. No deletion or rollback is automatic.

## Project maintenance

### Verified on 2026-12-29

The [active main ruleset](https://github.com/samirajaj/sirr/rules/28057803) blocks deletion and force pushes, requires a PR and resolved review threads, and requires the GitHub Actions `repository-checks` result on an up-to-date branch. The solo-maintainer approval count is zero. GitHub returned no CODEOWNERS errors for the default owner. The four issue forms use configured labels and redirect security concerns to the security policy. Recheck effective rules after changing the default branch or job names.

The public project now has [Delivery](https://github.com/users/samirajaj/projects/1/views/2) grouped by status, [Backlog](https://github.com/users/samirajaj/projects/1/views/3), [Milestones](https://github.com/users/samirajaj/projects/1/views/4) and [Security and decisions](https://github.com/users/samirajaj/projects/1/views/5). The original table remains available. The built-in sub-issue auto-add workflow was enabled. Auto-close, item-added, item-closed, linked-PR and merged-PR workflows were disabled. Update Status after checking acceptance evidence, especially for epics and partial deliveries.

Private vulnerability reporting returned enabled. The owner account received HTTP 403 when checking the reporter endpoint. No report was filed. The independent reporter route and maintainer notification still need a coordinated test under [#23](https://github.com/samirajaj/sirr/issues/23). With an authorized non-maintainer, verify that the private form opens, a clearly marked synthetic report reaches the maintainer privately, and the reporter can see the response. Close the test privately without a public issue or published advisory.

### Repeat the owner checks

From a trusted checkout with the owner's GitHub CLI session, run `node scripts/github/check-settings.mjs`. This read-only command checks the default branch, issue availability, merge commits, protection against deletion and force pushes, PR and approval requirements, resolved threads and the strict GitHub Actions check. It also checks CODEOWNERS errors, private vulnerability reporting, dependency alerts and automatic security fixes. Missing permissions or a failed request stop verification. Review any intentional settings changes against the [workflow](WORKFLOW.md) before updating expectations.

The live command reads settings only. It does not read reports, submit forms, change settings, test notification delivery or verify the Project views. CI runs its offline fixtures as part of `pnpm test`. Keep owner credentials outside pull request workflows.

On 2026-12-29 the settings check passed. Automatic dependency fixes were enabled and active. The required job now checks types, runs application and tooling tests, builds the workspace and smoke tests both compiled services. The repository permits merge commits. The maintainer removes the task branch after verifying each merge.

### Maintenance checklist

1. Open the Project URL to confirm the linked repository, milestones and fields. Verify that public items contain publication-safe information.
2. Add Board, Backlog, Milestone and Security/Decisions views described in the [workflow](WORKFLOW.md). Use native milestone metadata instead of a duplicate manually synchronized field.
3. Optionally enable built-in workflows for new items or closed issues after deciding how they affect epics and security gates. These automations and UI views are not created by the script.
4. Use native sub-issue/dependency relationships if desired. Issue bodies already link dependencies and epic issues; the script does not claim to create native relationships.
5. Use pull requests to review changes to issue forms, CODEOWNERS, security policy and workflows.
6. Configure verified private vulnerability intake and suitable `main` rules. Required CI checks should name checks that actually exist and have run; avoid impossible solo-maintainer review requirements.
7. Triage items into Ready only after dependency and design review. Do not treat all P0 work as immediately approved implementation.

See the [GitHub CLI Project scopes](https://cli.github.com/manual/gh_project), [Projects API](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects) and [issue form documentation](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms).
