# MEDICURIA — ORIGINAL CLAUDE Navigation Completion Work Order

> **Historical record (13 December 2026).** This file no longer gives instructions. The current rules are in [AGENTS.md](../../AGENTS.md) and the current specification starts at [docs/spec/README.md](../../docs/spec/README.md). Kept because it records the earlier work orders.

**Owner:** ORIGINAL CLAUDE only. **Scope:** 20 domain modules / **114 module screens**. **Canonical base when dispatched:** `17c45012452f92b0da160dd74367c426d1085249`; always refresh actual main and PR heads before implementation. **Status:** DISPATCHED_TO_GITHUB_DOCUMENT — NOT A RUNNING AGENT OR VERIFIED FINISHED WORK.

**READ:** root `AGENTS.md`, `registers/production-completion-ownership-40-v1.json`, architecture v2.1, UIUX v1.1, source catalog `apps/web/lib/app-shell/catalog.json`, the 40-module wiring guide v3.0 and [navigation v3.1](https://github.com/Opesware-Technologies/medicuria/blob/docs/p03-wiring-functional-completion-v2-20261110/wiring%20guide/NAVIGATION_WIRING_AND_ACCEPTANCE_v3.1.md). Use machine-readable `dispatch.json` in this folder for exact screen IDs. Product owner permits completing *all* modules before later formal certification; patient, consent, RLS and real CI safety controls remain enforced during development.

## Exclusive 10-worker execution schedule

One genuine worker may own **one** module at a time; begin its second only after the first module is completed and its evidence handed off. Max 10 parallel genuine workers if available in the actual Claude runner. The comment or file does not launch workers. Never swap modules with NEWEST CLAUDE.

| Worker | Complete first | Then complete second |
|---|---|---|
| 1 | M01 — Patient registration (6 screens) | M25 — Transport and ambulances (5 screens) |
| 2 | M02 — Appointments and scheduling (5 screens) | M26 — Catering and diets (4 screens) |
| 3 | M03 — Triage and emergency intake (5 screens) | M27 — Mortuary (5 screens) |
| 4 | M04 — Encounters, admission and beds (7 screens) | M07 — Allergies (5 screens) |
| 5 | M05 — Clinical notes and diagnoses (5 screens) | M08 — Medication prescribing (7 screens) |
| 6 | M06 — Observations and vitals (5 screens) | M09 — Medication administration (5 screens) |
| 7 | M21 — Procurement and suppliers (6 screens) | M10 — Nursing care (5 screens) |
| 8 | M22 — Stores (5 screens) | M11 — Laboratory (9 screens) |
| 9 | M23 — Assets and maintenance (5 screens) | M12 — Imaging and radiology (7 screens) |
| 10 | M24 — Human resources and payroll (6 screens) | M13 — Pharmacy dispensing (7 screens) |

## Specific functional navigation deliverables

- M01→M03: patient lookup/registration → scheduling → triage; maintain safe patient selection and encounter context.
- M04→M06: admission/bed → notes → observations; make worklist-to-record-to-action and return paths functional.
- M07→M13: allergies, prescribing, MAR, nursing, lab, radiology, dispensing; ensure critical results and patient safety context survive cross-module transitions.
- M21→M27: procurement, stores, assets, HR, transport, nutrition, mortuary; verify staff-role worklists, approvals, reports and print navigation.
- M24 is YOUR module; do not allow Newest Claude or P03 to edit its domain navigation.

**For EVERY owned screen and EVERY applicable action** (not just primary CTA): start at a permissible role/facility shell; click the correct group→module→screen; verify the actual rendered task; deep-link, refresh, Back/Forward; single active menu and breadcrumb; worklist→detail→save/review→return/next record; patient/encounter/facility continuity; locale EN/FR, accessibility focus and responsive layout; handling of unsigned/denied/expired/offline/dirty/conflict/unknown outcome. Reject clickable fake links, HTTP-200 placeholders and demo-only self-congratulation. The destination API/BFF must enforce its own permissions, consent and cell scope. Use synthetic patients and no PHI in URLs or logs.

**Test evidence for each owned screen:** path/source at an immutable SHA, actor/role/facility/screen ID, click and deep-link browser tests, screenshot or trace, network/request and persisted readback where applicable, denials and session expiry, linked next-module journey, EN/FR and mobile viewports, CI run URL. Record honest `NOT_VERIFIED`, `BROKEN`, `BLOCKED` or `PASS` for each case; no blanket PASS from route inventory. Screen-level NAVIGATION PASS alone does not imply module engineering completion, clinical acceptance or authorization.

**Agent output:** One non-stacked PR to current `main` per exclusively owned module (or safe, small module-specific batch if the register permits). Extend existing source and tests; do not rewrite screens. Include changed paths, file lease, migration IDs (prefer none for pure navigation), acceptance updates, exact-head CI, proof artifacts, status of all owned screens and any cross-owner interface needed. Do not edit `apps/web/components/app-shell/**`, route catalog/generator, shared navigation runtime map, P03 shared tests or other module sources without an **exclusive P03 file lease and designated single writer**. Propose needed shared edits as a contract to the integrator; do not commit them from both agents.

**Integration:** P03/ChatGPT alone reviews shared shell, route contracts, exact-head CI, migration collision and safe merges. NEWEST CLAUDE independently owns its 20 modules. **PR #430** contains proposed P03 navigation changes; do not overwrite it, and do not treat those unreviewed M18/M19 diffs as deployed. No branch deletion or force-push. All 14 registered cross-module journeys must be tested by participating owners with P03 coordinating the boundary. Formal certification only after the full app is built and wired.
