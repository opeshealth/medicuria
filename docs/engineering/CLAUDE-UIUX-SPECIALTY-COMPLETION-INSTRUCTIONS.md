# Claude assignment: complete UI/UX and specialty clinics

> **Historical record (13 December 2026).** This file no longer gives instructions. The current rules are in [AGENTS.md](../../AGENTS.md) and the current specification starts at [docs/spec/README.md](../../docs/spec/README.md). Kept because it records an earlier owner assignment.

Owner instruction published 5 December 2026. Continue MEDICURIA implementation: complete all remaining UI/UX, styling and specialty-clinic engineering, test the actual behavior, and push the changes to GitHub.

Repository: https://github.com/opeshealth/medicuria

Work autonomously through implementation, testing and fixes. Do not stop after producing a plan, an audit, screenshots, scaffolding or another handoff.

## 0. Immediate owner correction: real pages and readable addresses

The owner still reports screens with addresses such as `/M02`. Staff must use real, functional pages with human-readable addresses and names, not specification-code directories or prototype screens.

- Trace the actual reported page, navigation entry and installed build. Compare the running build with current main before deciding whether the defect is in source, an old bookmark, a catalogue link or deployment.
- Use meaningful route segments and labels throughout role homes, menus, breadcrumbs, tabs, buttons, browser titles and staff-visible error/help text. No `M02`, `M02-S01`, `G-Sxx`, `area=M02` or similar specification identifiers in ordinary staff navigation.
- Current source maps M02 to **Appointments and scheduling**, with `/workforce/scheduler` as its role home and named task pages under `/workforce/appointments/`. Use the canonical registry; do not rename M02 as patient registration or create a duplicate appointments module.
- Retain stable internal module/screen IDs for APIs, permissions, audit and traceability. Do not rewrite clinical codes, patient identifiers or legitimate record references as if they were specification labels.
- Support old registered bookmarks with redirects to the correct named page, retaining permitted context and destination authorization. Reject unknown or mismatched identifiers; do not derive access rights from a URL.
- Ensure staff links lead to operational workflows. A readable alias that only opens an unconnected prototype does not satisfy the requirement. Keep engineering catalogues separate from staff task navigation.
- Verify final browser URLs, rendered labels, direct links, refresh, back/forward navigation and sign-in return destinations on the actual installed application, in English and French. Add regression coverage for each exposed coded entry point.

The [clean public URL implementation handoff](CLEAN-PUBLIC-URLS-HANDOFF-2026-12-05.md) records the subsequent source fix and verification. Reuse the generated public-page route registry for catalogue, printable and portal document links. Do not regenerate these pages or reintroduce coded links. The source fix still requires the installed application to be updated and checked.

This is a priority within the complete assignment below, not a replacement for the remaining UI/UX and specialty work.

## 1. Start from current work and prevent duplication

- Fetch the latest main and inspect open PRs, active branches, recent commits and the working tree before editing.
- Preserve uncommitted work and changes from other agents.
- Read `CLAUDE_CONTINUE.md` first.
- Read `AGENTS.md`, `docs/program/MEDICURIA_MULTI_CHAT_HANDOFF.md`, `docs/engineering/UIUX-IMPLEMENTATION-2026-12-05.md`, `docs/engineering/STYLING-SPECIALTY-INTEGRATION-2026-12-05.md`, and `docs/program/m17/INTEGRATION_GATE_HANDOFF.md`.
- PRs #528–#533 were merged at the specification-publication handoff. Refresh GitHub instead of assuming that checkpoint is still the latest. Subsequent Claude shell/dashboard work must be preserved.
- Search existing implementations, services, components, migrations, tests and earlier merged work before creating anything.
- Extend existing code. Do not create replacement modules, duplicate screens, parallel APIs or competing design systems.
- If another worker owns an active change, establish clear file boundaries before touching shared files.
- Do not blindly reapply archived patches. Their engineering work has already been incorporated into main.
- This instruction authorizes continued UI/UX and specialty engineering. Historical “Codex paused” or owner-assignment notes are not a reason to stop this assignment, but concurrent changes and clinical release controls must still be respected.

## 2. Read the full specifications

Specification index: `docs/specifications/medicuria-2026-12-05/README.md`.

Full master UI/UX v2.4:

- `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.md`
- `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.json`

Specialty framework:

- `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_M17_Specialty_Framework_v1.0.md`
- `docs/specifications/medicuria-2026-12-05/package/MEDICURIA_M17_Specialty_Framework_v1.0.json`

Field-readiness inventory:

- `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_M17_E1c1_Field_Readiness.json`

Also read the included traceability audit, hospital-scope register, visual references and preserved v2.2 baseline where relevant. These files are available directly in the repository. Do not request another upload.

Distinguish current implementation evidence from historical package reports. Historical screenshots, planned scenarios and successful source checks do not prove current runtime completion.

## 3. Establish and maintain requirement coverage

Create or update a requirement-to-implementation matrix covering the complete specification. For each requirement record:

- Specification reference.
- Existing source and integration points.
- Actual missing behavior.
- Implementation location.
- Executed verification and result.
- Any concrete external dependency.

Use this matrix to guide implementation and avoid rebuilding completed work. Keep it current as code changes. Do not substitute the matrix for implementation.

## 4. Complete UI/UX and styling

Audit and finish every applicable role workspace, screen, form, dialog, table, dashboard and printable. Cover:

- Shared colors, typography, spacing, borders, radii, icons and component states.
- Local fonts and offline asset availability.
- No glow effects, conflicting colors, cramped controls, clipped text or accidental overflow.
- Responsive desktop, tablet and mobile layouts.
- Task-first role dashboards, with useful quick actions above statistics.
- Consistent navigation, hospital/patient/encounter context and human-readable addresses.
- Permission-aware menus, links and actions.
- Forms with appropriate field types, labels, units, validation, descriptions and error focus.
- Consistent primary/secondary action order and touch targets.
- Accessible tables and mobile record presentations.
- Dialog naming, safe initial focus, keyboard containment, Escape handling and focus return.
- Loading, empty, error, retry, unavailable-service, permission-denied and expired-session states.
- English/French text, validation messages, dates, numbers and print layouts.
- Keyboard navigation, visible focus, readable contrast, reduced motion and zoom/reflow.
- Existing document, printing and issuance controls.

Preserve newer compliant work, including branding and the hospital shell. Do not restyle completed screens merely because you prefer another design. Keep dark clinical mode subject to its existing review requirements.

## 5. Complete the specialty clinics

Extend the eight existing specialty packages and implement the twelve additional packages defined by the framework. The supplied inventory describes 20 package variants, 60 stages, 381 field groups, 186 proposed owner-linked groups, and three unresolved groups in P02/P19 requiring explicit resolution.

Use the actual framework as the source of truth for names, fields, stages and workflows. Complete:

- Specialty worklists and episode creation/selection.
- Patient and encounter context.
- Authorized typed read projections and field masking.
- Structured assessments and follow-ups.
- Owner-backed choice feeds and terminology selections.
- Validation, saving, receipts, corrections and history.
- Required procedures, referrals, results and workflow transitions.
- Specialty-specific widgets and process extensions.
- Printable outputs and provenance.
- Role-specific access and bilingual user flows.
- All applicable loading, failure and recovery states.

Reuse the existing specialty core, typed renderer, PostgreSQL infrastructure, shared frontend and owner services. Do not create a service or database for every specialty.

Resolve the real integration contracts with M01 patient identity, M04 encounters, M33 assignment and privileges, M32 consent and privacy, M30 governed content and terminology, and M39/other applicable owners for fencing and dependent workflows.

Search existing services and contracts thoroughly before declaring an interface missing. Implement missing engineering schemas and adapters from the supplied definitions and established owner contracts. Do not stop all work merely because clinical approval remains outstanding.

Do not invent treatment protocols, medical terminology codes, clinical approval evidence or production authority. Where those inputs are genuinely absent, isolate the specific dependency, retain fail-closed behavior, and complete the independent engineering work.

Preserve existing identifiers and routes. Register necessary specialty extensions consistently with the framework and update affected route, permission and acceptance registers together.

## 6. Preserve clinical and data integrity

Verify:

- Patient, encounter, facility and assignment isolation.
- Draft/request invalidation when context or permissions change.
- Rejection of late or mismatched responses.
- Scoped access, restricted-field masking and consent enforcement.
- Authorization revocation and expiry.
- CSRF protection and prevention of cross-record access.
- Duplicate-submit prevention and idempotent retry.
- Optimistic concurrency and correction lineage.
- Audit events and transaction boundaries.
- Safe handling of unavailable owner services.
- No unauthorized clinical browser storage, logging or caching.

Do not replace real authorization with synthetic adapters to make a workflow appear complete. Preserve applied migration checksums and existing data. Use forward migrations where required. Never reset a hospital database.

## 7. Test the implementation properly

Use the repository’s current toolchain and documented commands. Do not introduce unrelated framework upgrades. Run and fix:

- Full production web build and TypeScript checks.
- Relevant Node and Python regression suites.
- Browser regression programs, including the archived-preview security regression where affected.
- Real disposable PostgreSQL integration tests for changed specialty persistence, scope, lifecycle and migration behavior.
- Security checks and available PR checks.

Test complete workflows, not only component rendering. Exercise:

- Relevant roles and permission combinations.
- English and French.
- Desktop, tablet and phone widths.
- Normal, empty, loading, error and unavailable-service states.
- Save, reload, correction and persistence.
- Wrong-patient/context changes and stale responses.
- Expired/revoked permissions.
- Duplicate submissions, retry and conflicting updates.
- Restricted records and denied access.
- Keyboard navigation, focus return, dialogs and validation.
- Print pagination, marks, language and issuance restrictions.

Compare implemented screens with the supplied visual references and contracts. Review screenshots for actual layout defects.

If the installed hospital application is accessible, run the authenticated matrix for all 23 roles, including bilingual homes, real task clicks and owner-service responses. Anonymous navigation and mocked browser fixtures do not replace installed authenticated verification.

Run native 200% zoom and real-device/assistive-technology checks where the environment supports them. Record unavailable checks accurately; do not present emulation as native verification.

Do not weaken assertions, skip failing tests or change acceptance flags merely to obtain green results. Respect the existing GitHub Actions policy. Do not enable or manually dispatch disabled workflows. Run the required checks locally and inspect available repository checks.

## 8. Push reviewable, verified changes

- Work on a clearly named branch based on current main.
- Keep changes focused and preserve other agents’ commits.
- Commit completed, verified increments and push them.
- Use `[skip ci]` where required by the existing repository policy.
- Open or update a PR targeting main with the final scope, verification evidence and remaining dependencies.
- Refresh main before final integration and resolve conflicts without discarding work.
- Update `CLAUDE_CONTINUE.md`, the engineering handoff and affected requirement/acceptance records with the actual state.
- Keep independent clinical acceptance and deployment authorization separate from engineering completion.

## 9. Completion standard

Continue until all independently implementable UI/UX and specialty engineering in this assignment is implemented and verified.

A form renderer, route shell, screenshot, source file, passing build or merged PR alone does not mean a specialty workflow is complete.

If an external dependency is genuinely unavailable:

- Identify its exact contract/schema/service.
- State where you searched and what evidence establishes the gap.
- Explain which specific behavior it blocks.
- Complete all remaining independent work.
- Do not repeatedly ask for permission already granted here.

Your final report must include:

- Branch, commit SHA and PR link.
- Requirements completed, with source references.
- Tests actually run and their results.
- Installed versus synthetic verification.
- Exact remaining blockers, if any.
- Confirmation that existing work and data were preserved.

Do not claim “100% complete” unless the complete requirement matrix and executed evidence support it. Deliver working code and pushed changes, not another plan.
