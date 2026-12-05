# M17 specialty framework — integration ownership and execution instructions

Status: **ENGINEERING CANDIDATE — NOT CLINICALLY AUTHORIZED**.
Upstream: 68424ca21d0c9e152bfa09affe9e057903904999. This branch publishes the 68-path integration-corrected cumulative candidate. The eight existing runtime codes remain the only installed allowlist; all 12 new codes remain reserved. No production release gate may be opened.

## Work ownership
- ChatGPT M17 engineering: backend foundation, M17 migrations V104–V106, registry, authority adapters, persistence, M17 integration regression.
- Fable: complete existing hospital module gap audit; do not independently replace or reapply this M17 candidate. If assigned hospital-wide UI/UX later, reconcile the latest main, retain existing screens and shared shell, and coordinate M17 contract changes before touching these paths.
- No agent may discard or duplicate previously built code. Report conflicts and overlap with current branches before work. Do not merge this candidate to main until applicable engineering gates have passed and a human integration lead approves.

## Branch-specific execution
The corrected candidate is already applied in this branch. **Do not apply the ZIP patch a second time.** The published SpecialtyStore.java hunk was reconciled to the real source (an extraneous leading blank context line from the bounded fixture was omitted); no clinical behavior other than the allowlist extraction changed. All 65 new source files match the candidate's Git blob prefixes. The two other upstream hunks were applied to exact pinned content. The historical handoff's instructions to apply a patch refer to the original baseline only.

Run the existing M17 web tests under Node 24, the new native import regression, all existing and new Java 25/Maven tests with PostgreSQL 18.6 in disposable synthetic databases, and the five database lanes in the historical integration handoff. Require fresh, nonzero, no-skip, no-error, no-failure reports. No live hospital database or production credentials. No GitHub Actions changes or triggers unless separately authorized. Full target integration is not verified. Local verification is historical, not a new run of this branch.

Run the registry, commissioning, typed readiness and migration generators in check mode with the supplied source design inventory, not re-authoring fields. Resolve failures with a forward commit and evidence, not a reduced test set. Preserve all existing V100–V103 migrations and clinical history; if a prior candidate migration has already been deployed, reconcile using a forward migration instead of editing applied history.

The authoritative owner adapters remain uncommissioned (M01 identity, M04 encounter, M33 assignment, M32 privacy, M30 review/terminology, linked owner records). Three unresolved P02/P19 fields remain unavailable. No clinical activation until these and independent clinical review have passed. Do not infer real clinical protocol approval from a signature, draft schema, installed-inactive revision or synthetic test.

Next: execute the target integration gate; connect real authority adapters; complete shared typed workspace renderer only against approved contracts; then specialized workflows. Preserve the 40-module standalone architecture, local data ownership, English/French, responsive layouts, no glow or color collision.

See INTEGRATION_GATE_HANDOFF.md and INTEGRATION_GATE_EVIDENCE.json in this directory for historical local evidence and detailed requirements. The downloadable Fable master v2.4 and complete engineering ZIP remain the broader design handoff.
