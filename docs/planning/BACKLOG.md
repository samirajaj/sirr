# Sirr Project Bootstrap Index

This index lists the 28 entries in the [bootstrap manifest](github-project.json). Follow current scopes, acceptance criteria and status in [GitHub Issues](https://github.com/samirajaj/sirr/issues). See the [project maintenance guide](../community/GITHUB_SETUP.md) for bootstrap instructions.

| Key | Kind | Title | Milestone | Dependencies |
|---|---|---|---|---|
| EP-20 | epic | Documentation and community readiness | Planning | None |
| EP-00 | epic | Technical feasibility evidence | M0 — Feasibility | None |
| EP-01 | epic | Portable bilingual foundation | M1 — Foundation | None |
| EP-07 | epic | Encryption and participant key lifecycle | Planning | None |
| EP-15 | epic | Docker and self-hosting operations | M0 — Feasibility | None |
| EP-06 | epic | Temporary private text rooms | M2 — Temporary rooms | None |
| EP-09 | epic | Managed persistent messaging | M4 — Persistent messaging and media | None |
| EP-11 | epic | Voice recording and playback | M4 — Persistent messaging and media | None |
| TASK-001 | task | Review public and private repository boundaries | Planning | None |
| TASK-002 | task | Review contribution standards and GitHub templates | Planning | TASK-001 |
| TASK-003 | task | Review SRS scope and proposed refinements | Planning | TASK-002 |
| TASK-004 | task | Document the messaging threat model | Planning | TASK-003 |
| TASK-005 | decision | Evaluate established messaging protocols | Planning | TASK-004 |
| TASK-006 | decision | Specify device enrollment and historical key recovery | Planning | TASK-005 |
| TASK-007 | decision | Decide temporary runtime isolation | Planning | TASK-004 |
| TASK-008 | decision | Specify sessions, MFA and administrator bootstrap | Planning | TASK-006, TASK-007 |
| TASK-009 | decision | Define verification metadata and retention policy | Planning | TASK-004 |
| TASK-010 | task | Specify API, event and data invariants | Planning | TASK-005, TASK-006, TASK-008, TASK-009 |
| TASK-011 | task | Define browser, accessibility and workload targets | Planning | TASK-003 |
| TASK-012 | task | Review and smoke-test development Docker dependencies | M0 — Feasibility | TASK-007 |
| TASK-013 | task | Review local tooling checks and optional GitHub CI | Planning | TASK-002, TASK-012 |
| TASK-014 | task | Configure verified community and private reporting channels | Planning | TASK-002 |
| TASK-015 | decision | Define portable web runtime configuration | Planning | TASK-008 |
| SPIKE-001 | spike | Validate a portable hosting candidate | M0 — Feasibility | TASK-007, TASK-008, TASK-011, TASK-012, TASK-015 |
| SPIKE-002 | spike | Validate browser crypto and encrypted media compatibility | M0 — Feasibility | TASK-005, TASK-006, TASK-011, TASK-012 |
| US-001 | story | Create a verified temporary text room | M2 — Temporary rooms | TASK-005, TASK-007, TASK-009, TASK-010, SPIKE-001, SPIKE-002 |
| US-002 | story | Record and exchange a private voice message | M4 — Persistent messaging and media | TASK-006, TASK-008, TASK-010, SPIKE-002 |
| US-003 | story | Access only my administrator conversation | M4 — Persistent messaging and media | TASK-006, TASK-008, TASK-009, TASK-010 |
