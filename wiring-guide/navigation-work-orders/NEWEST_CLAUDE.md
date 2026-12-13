# MEDICURIA — NEWEST CLAUDE Navigation Completion Work Order

> **Historical record (13 December 2026).** This file no longer gives instructions. The current rules are in [AGENTS.md](../../AGENTS.md) and the current specification starts at [docs/spec/README.md](../../docs/spec/README.md). Kept because it records the earlier work orders.

**Owner:** NEWEST CLAUDE only. **Scope:** 20 domain modules / **135 module screens**. **Canonical base when dispatched:** `17c45012452f92b0da160dd74367c426d1085249`; always refresh actual main and PR heads before implementation. **Status:** DISPATCHED_TO_GITHUB_DOCUMENT — NOT A RUNNING AGENT OR VERIFIED FINISHED WORK.

**READ:** root `AGENTS.md`, `registers/production-completion-ownership-40-v1.json`, architecture v2.1, UIUX v1.1, source catalog `apps/web/lib/app-shell/catalog.json`, the 40-module wiring guide v3.0 and [navigation v3.1](https://github.com/Opesware-Technologies/medicuria/blob/docs/p03-wiring-functional-completion-v2-20261110/wiring%20guide/NAVIGATION_WIRING_AND_ACCEPTANCE_v3.1.md). Use machine-readable `dispatch.json` in this folder for exact screen IDs. Product owner permits completing *all* modules before later formal certification; patient, consent, RLS and real CI safety controls remain enforced during development.

## Exclusive 10-worker execution schedule

One genuine worker may own **one** module at a time; begin its second only after the first module is completed and its evidence handed off. Max 10 parallel genuine workers if available in the actual Claude runner. The comment or file does not launch workers. Never swap modules with ORIGINAL CLAUDE.

| Worker | Complete first | Then complete second |
|---|---|---|
| 1 | M16 — Referrals and transitions (5 screens) | M38 — Offline synchronization (5 screens) |
| 2 | M28 — Operations and analytics (5 screens) | M39 — Tenant and cell fleet (5 screens) |
| 3 | M29 — Facility configuration (4 screens) | M40 — Reliability and recovery (6 screens) |
| 4 | M30 — Terminology and clinical content (5 screens) | M14 — Surgery and theatre (6 screens) |
| 5 | M31 — Forms and documents (6 screens) | M15 — Blood bank (6 screens) |
| 6 | M32 — Consent and privacy (5 screens) | M17 — Specialty clinical packages (28 screens) |
| 7 | M33 — Identity and access (7 screens) | M18 — Patient portal (9 screens) |
| 8 | M34 — Audit and provenance (5 screens) | M19 — Billing and cashier (7 screens) |
| 9 | M35 — Interoperability (6 screens) | M20 — Insurance and claims (6 screens) |
| 10 | M37 — Notifications (4 screens) | M36 — Devices and gateways (5 screens) |

## Specific functional navigation deliverables

- M14–M17: surgery, blood bank, referrals, all 28 specialty tasks; prove task-specific landing, safe handoffs and same patient/encounter scope.
- M18: eight patient-portal tasks plus staff-only M18-S07 proxy administration; maintain two different shells and deny cross-account navigation. Review ALL M18 source changes in draft PR #430 before merging.
- M19: seven billing tabs S01–S07; verify direct query links, legacy #hash links, refresh, Back/Forward and exact selected workbench; independently review PR #430 M19 changes.
- M20: insurance claims navigation from billing to authorization, adjudication and payment with independent authorization checks.
- M28–M40: dashboard drilldowns, tenant/facility, clinical content, forms, privacy, identity, audit, integrations, devices, notifications, offline, fleet and disaster recovery; prove cross-cell role scoping, reports, offline/online and degraded-state routing.
- M33 is YOUR module; P03 owns only the shared shell/auth contract, not M33 domain functionality.

**For EVERY owned screen and EVERY applicable action** (not just primary CTA): start at a permissible role/facility shell; click the correct group→module→screen; verify the actual rendered task; deep-link, refresh, Back/Forward; single active menu and breadcrumb; worklist→detail→save/review→return/next record; patient/encounter/facility continuity; locale EN/FR, accessibility focus and responsive layout; handling of unsigned/denied/expired/offline/dirty/conflict/unknown outcome. Reject clickable fake links, HTTP-200 placeholders and demo-only self-congratulation. The destination API/BFF must enforce its own permissions, consent and cell scope. Use synthetic patients and no PHI in URLs or logs.

**Test evidence for each owned screen:** path/source at an immutable SHA, actor/role/facility/screen ID, click and deep-link browser tests, screenshot or trace, network/request and persisted readback where applicable, denials and session expiry, linked next-module journey, EN/FR and mobile viewports, CI run URL. Record honest `NOT_VERIFIED`, `BROKEN`, `BLOCKED` or `PASS` for each case; no blanket PASS from route inventory. Screen-level NAVIGATION PASS alone does not imply module engineering completion, clinical acceptance or authorization.

**Agent output:** One non-stacked PR to current `main` per exclusively owned module (or safe, small module-specific batch if the register permits). Extend existing source and tests; do not rewrite screens. Include changed paths, file lease, migration IDs (prefer none for pure navigation), acceptance updates, exact-head CI, proof artifacts, status of all owned screens and any cross-owner interface needed. Do not edit `apps/web/components/app-shell/**`, route catalog/generator, shared navigation runtime map, P03 shared tests or other module sources without an **exclusive P03 file lease and designated single writer**. Propose needed shared edits as a contract to the integrator; do not commit them from both agents.

**Integration:** P03/ChatGPT alone reviews shared shell, route contracts, exact-head CI, migration collision and safe merges. ORIGINAL CLAUDE independently owns its 20 modules. **PR #430** contains proposed P03 navigation changes; do not overwrite it, and do not treat those unreviewed M18/M19 diffs as deployed. No branch deletion or force-push. All 14 registered cross-module journeys must be tested by participating owners with P03 coordinating the boundary. Formal certification only after the full app is built and wired.
