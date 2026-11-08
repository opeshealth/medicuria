# SYNQORIA Module Acceptance Policy (binding)

This policy supplements architecture v2.1, UI/UX v1.1, Issue #135 and the current exclusive ownership manifest. The acceptance ledger is **a baseline inventory, not a declaration that all requirements have been extracted or tested**.

## Non-negotiable states
- `unverified`: no direct test evidence; this is the default for all seeded records even when code exists.
- `blocked`: impediment with an owner, issue URL and explicit next action; counts as incomplete.
- `verified`: actual test of the specified requirement at an immutable commit, with independently reproducible command, successful result, artifact URL and reviewer. A PR being merged is never sufficient.
- `not_applicable`: requires an explicit signed rationale and reviewer; not an agent shortcut.

Each module requires complete extraction of every requirement from the two authoritative full specifications and matching code mapping. `coverageComplete=false` until a human-reviewed, whole-spec extraction is finished. Existing gate and screen seeds do not satisfy exhaustive traceability. Never use status percentages as proof of clinical release.

## Progress
Engineering verification percentage = verified applicable requirements / all applicable requirements × 100; blocked and unverified remain in denominator. A module cannot be accepted without `coverageComplete=true`, verified lifecycle invariants, every screen and applicable gate, current-head CI, integrated runtime verification and requisite independent signoffs. Platform release is separately denied until all clinical and operational approvals exist.

## PR workflow
1. Inspect latest main, this module's acceptance JSON, full specs, current code and previously merged work. No duplicate implementations.
2. Map **every** module requirement, state transition, screen operation, form, API, report, printout, security invariant, EN/FR state, negative and cross-cell test. Assign deterministic IDs; add new requirements without deleting baseline or past evidence.
3. Implement missing functionality only, following exclusive owner + shared file leases.
4. Attach evidence keyed to requirement ID: exact SHA, command/test case, real result, artifact URL and independent reviewer; identify environment and actual PG/JDK/Node versions. External provider and independent clinical approval must not be invented.
5. Run `python3 tools/verify_module_acceptance.py` and `python3 tools/verify_module_acceptance.py --self-test`; PR CI enforces register consistency and rejects unsupported claims of acceptance.
6. Update module and platform records in the **same PR** as the implementation. PR head and merged main are separately tested; historical pass does not automatically certify new main.
7. Refresh `registers/acceptance/status.json` only from a validated script output tied to current main; do not manually assert a readiness percentage.

## Current limitations
This validation is an evidence-integrity and specification-accounting gate. It does **not** execute real PostgreSQL, browser, device, staging, provider, or clinical tests. Separate workflows must prove those; the platform remains release-denied until all gates independently pass.

## Enforced source PR accounting
The acceptance CI workflow now runs on every PR. Any changes to application source under services/, apps/, packages/ or contracts/openapi/ must be accompanied by updates to the relevant module acceptance JSON. Reviewers must independently check that every affected module and requirement is accounted for, including shared files. Run `python3 tools/refresh_acceptance_status.py --write` in the same PR and commit the output. CI rejects stale counts. This is an evidence-integrity rule, not a clinical certification or a claim of full-spec completeness.
