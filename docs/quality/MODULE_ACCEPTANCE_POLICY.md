# MEDICURIA Module Acceptance Policy (binding)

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

## Authoritative source-extracted acceptance specification

The complementary specification package lives in `registers/acceptance/specifications/patient-registration.json` through `reliability-and-recovery.json`, with `platform.json`, `status.json`, and `dispatch.json`. Each item has an immutable requirement ID and a line-specific verbatim reference to architecture v2.1 or UI/UX v1.1. `python3 tools/verify_spec_extraction.py` enforces that source text remains aligned, every module screen it reports under `moduleScreenRequirements` has a field contract and primary-action contract, and no automated extraction claims certification.

The size of the sourced inventory is not fixed in this document, because it grows as screens are added. The current counts of module-specific entries (`specItems`), platform-level entries (`platformItems`) and canonical screens still waiting for extraction (`screensPendingExtraction`) are the ones printed by `python3 tools/verify_spec_extraction.py`. It covers explicit module workflows, eligible personas, fields/actions, cross-module journeys, hazards, prints and UX acceptance gates. **It is NOT a claim of exhaustive semantic extraction.** Implicit clauses, complete per-field validation dictionaries, clinical protocols, specialty approval and exact API/DB implementation still need accountable whole-spec review and evidence. Where no source attribution was verified for current HEAD, retain `unverified` and flag that module. Do not invent clinical thresholds, business data, source ownership or negative tests.

All workers MUST read both the seeded canonical acceptance matrix and the additional source-extracted specification before modifying a module; cross-map IDs without duplicating controls. The full source-extracted inventory shall remain additive and preserved during agent deliveries. Acceptance percentages come only from independently supported verified requirements in the canonical matrix—not extracted item counts. After new source/schema/screen work, regenerate status using `python3 tools/refresh_acceptance_status.py --write`, run module and spec validation and attach explicit current-head CI and real test evidence. Gate Issue #71 modules until review.

## Full source-to-scored-acceptance crosswalk (2026-11-08)

Every source-extracted module requirement ID is represented in the 40 authoritative `registers/acceptance/modules/<fileStem>.json` matrices, in addition to the original seeded 729 module-level checks. The platform-level requirements are represented in `registers/acceptance/platform.json`, while the 12 shared screens remain separately tracked. The total of uniquely tracked acceptance entries (1,903 at the 2026-11-08 crosswalk; the current figure is the sum of `tracked` printed by `python3 tools/verify_module_acceptance.py` plus the platform and shared-screen entries) is a counting baseline, not evidence that the specification is semantically exhaustive.

Run `python3 tools/verify_acceptance_crosswalk.py`, `python3 tools/verify_module_acceptance.py` and `python3 tools/refresh_acceptance_status.py --check`. The source crosswalk must fail if an extracted item is omitted or its source citation is altered without updating the canonical specification.

Newly linked requirements remain **unverified**. Implementation percentages now use the expanded denominator and only increase for directly evidenced, reviewed tests at immutable commits. Whole-spec completeness, independent clinical oversight, real PostgreSQL/Java/Next/mobile, staging and operational release are separate gates. Never mark `coverageComplete` merely because all current extracted IDs are present.

## Current-HEAD source attribution — independent reviewer input

`python3 tools/audit_acceptance_source_presence.py --out evidence/acceptance/source-presence.json` reads actual tracked source paths at `git rev-parse HEAD`, cross-checks prior forensic anchor paths and current named paths, and writes a SHA-bound candidate map for all 40 modules. Acceptance CI uploads that map as the `medicuria-source-presence-evidence` artifact. Absence of an attributed file is NOT proof the module was never built; existence is NOT proof of compilation, functionality, tests, API/DB/UI integration, clinical authorization, independent review, or acceptance. Shared services and indirect ownership require code-level tracing by a reviewer. These results must not modify `verified` states or clear Issue #71.
