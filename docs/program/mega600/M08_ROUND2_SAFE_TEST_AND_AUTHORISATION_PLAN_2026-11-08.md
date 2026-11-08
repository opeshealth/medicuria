# M08 Medication prescribing and reconciliation - round 2 forensic refresh, screen map, safe-test plan and authorisations (Issue #71 / #87)

**Status: docs only. Source-review gated. No clinical behaviour, migration, endpoint, screen, capability string or contract was written for M08.** Companions: `M08_EVIDENCE_DOSSIER_2026-11-07.md` (recovery scan) and `M08_REQUIREMENT_CODE_MAP_2026-11-08.md` (merged via #186). This file adds what those do not: a refresh on `main` `ca59e1e`, a screen-by-screen map from UI/UX v1.1, the architecture section 7 / 22 protocol map, a safe-test and evidence plan, and the exact authorisations needed. Nothing here is clinical approval.

## 1. Forensic source recovery refresh (main ca59e1e86a5c20cad46faa068db1650ea446c88b)
* Dossier 2026-11-07: 161 refs, 3215 historical paths, baseline archive, quarantined history - no dedicated M08 implementation. Branch `work/claude-mega-m08-2026-11-07` (closed PR #109) holds only the dossier and register. Closed PR #108 is the M07 equivalent.
* Round 2 re-scan (case-insensitive `medication|prescri*` over `services/ apps/ contracts/`) on current main finds only neighbouring contexts: M30 `FormularyService` + `V001__m30_clinical_content.sql` (reference content); M26 nutrition `m26:order_prescribe` (dietary orders, different domain); `ClinicalAccessPolicy` (generic); `operations-core` M22/M13 stock text; `reliability-core` Domain text; web document catalogues/printables (static preview text, `apps/web/app/documents/*`, `apps/web/app/ui/printables/catalog-*.json`). No M08 table, controller, contract, test or workflow exists. No `patient_safety_state` table exists anywhere in `services/` or `db/`.
* Clinical-core migrations present up to V050 (V047-V049 reserved for M08-adjacent use, unused). Not rescanned: private branches, other machines/repositories, chat checkpoints. Open question to the integration lead unchanged: does any such source exist to recover and compare first?

## 2. Requirement map - architecture v2.1
| Req (section) | Text (summary) | Existing reusable piece | Status |
|---|---|---|---|
| 5 / 6 data model | Medication order: product/ingredient, dose, unit, route, schedule, indication, prescriber, encounter, status, assessment, version | M05 `encounter_diagnoses` (indication link), M01 patient index, M30 formulary | gap - no M08 table |
| 7 steps 1-2 | authn, patient+encounter authorisation, scoped idempotency record | `ClinicalAccessPolicy`, `ScopedDbTransaction`, idempotent command pattern in `DiagnosisJdbc` / `NoteActions` | pattern reusable; M08 commands absent |
| 7 step 3 | lock patient safety row, read inputs after lock | none (`patient_safety_state` absent) | blocked on M07-owned shared contract |
| 7 step 4-5 | approved local rules, missing/stale inputs, reject/review/override | none; rule content is clinical | blocked on content approval (A08) |
| 7 step 6-7 | save order, assessment, revision, audit, idempotency, outbox in one commit | clinical outbox V002/V026 dispatcher + inbox | pattern reusable |
| 22.1 | safety_revision, named writers (M08 medication commands), registered rule-input registry, 500ms/2s/3s budgets, 412 stale, 503 lock exhaustion | none | blocked; thresholds are "subject to benchmark tuning", not ours to fix |
| 22.1 | affected active orders enter review-required when inputs change | none | gap; drives M08-S07 |
| 22.2 | M08 owns eligibility and release-decision records; M13 owns stock/handover; one-use release ticket, consume-release, cancellation vs consumption ordering | none (M13 unbuilt) | blocked; needs M13 contract |
| 8 / 9 lifecycle | draft -> authorized -> held/completed/discontinued; cancellation separate from fulfilment | state-machine pattern only | gap |
| offline sync | offline queued prescriptions never represented as centrally authorized | M38 not built | constraint to carry into design |
| 16 T01-T04 | concurrent allergy change vs order; response-loss retry; same key different request; forged tenant id | CI patterns exist in other modules | tests to be written after authorisation |
| 21 H02 | stale allergy/order shared guard | none | blocked |
| prerequisites | "Before medication validation: approve rule content and overrides" | n/a | external gate |

## 3. Screen map - UI/UX v1.1 (routes already registered at `/workforce/clinical/<ID>`, status `route_registered_domain_adapter_missing`; extend these, never add routes)
| Screen | Archetype | Key data (spec) | Primary action | Backend needed | Blocked by |
|---|---|---|---|---|---|
| M08-S01 Medication worklist | L | active orders, review-required flags, status, prescriber, fulfilment | Open medication order | order list read model | M08 order store |
| M08-S02 Medication reconciliation | X | reported/prescribed/external meds, source, last dose, discrepancies | Confirm reconciliation | reconciliation records | clinical owner of reconciliation rules; M07 reconciliation parity |
| M08-S03 Prescription editor | F | drug/formulation, dose/unit, route, frequency, duration, indication, weight when required | Request safety assessment | draft command, M30 read | M30 terminology mapping; signing authority |
| M08-S04 Medication safety review | X | input freshness, allergy/interaction findings, missing facts, rule version, approved override fields | Authorize reviewed order | safety assessment | shared safety contract; approved rule package; override policy |
| M08-S05 Medication order detail | D | signed prescription, safety revision, fulfilment, administrations, changes | Request order change | order read + M09/M13 projections | M09, M13 |
| M08-S06 Hold and cancellation | F | reason, effective time, pending dispensing, released doses | Submit hold or cancellation | hold/cancel commands | M13 stop-requested event |
| M08-S07 Reassessment queue | L | changed inputs, affected active orders, priority, responsible prescriber | Reassess affected order | review-required projection | safety_revision events |
UI constraints to carry (UI/UX R07, form rules): no ellipsis on drug name/dose/unit/route; units adjacent to values; no silent rounding or unit conversion; offline drafts are not authorised prescriptions; prescription authorisation is a full review screen, not a generic dialog (D03 only for high-risk confirmation); status chips carry text. Printables P06 and DOC-M08-02..08 need clinical template sign-off.

## 4. Inputs needed from the shared patient-safety-state contract (M07 worker owns it; nothing here conflicts)
The M07 map (#228) and the M07 worker's design are the authority. At the time of writing no contract file or table exists on main or on an open PR, so M08 lists these as INPUTS only:
1. Table identity and key: `(tenant_id, patient_id)` unique, `safety_revision` monotonic; lock acquisition order (patient safety row, then orders by id, then dose/release rows).
2. Writer API surface callable from M08 commands (M08 never writes the table directly) and the guarded-transaction helper (lock wait / statement timeout / retry-with-jitter, 412 and 503 semantics).
3. Rule-input registry shape: how M08 registers which of its fields (order status, ingredient, dose) affect which decision.
4. Event contract: safety_revision change -> review-required for affected active orders; per-patient monotonic `sourceVersion` (the stale-version rule M26 already enforces).
5. Allergy state vocabulary (unassessed / patient-reports-none / known; no unknown-to-negative inference) as consumed by M08-S04.
6. Idempotency scoping and same-key-different-request conflict behaviour (T02/T03).
Once the M07 dossier/PR is on main this section should be reduced to links.

## 5. Safe-test and evidence plan (to run only after authorisation; uses no real clinical data)
Principles: fixtures are synthetic and labelled; every rule package, vocabulary and threshold used in tests is a clearly marked test stub injected by the test, never shipped as content; the production registry stays empty so the service fails closed.
| ID | Test | Evidence |
|---|---|---|
| E1 | Fail-closed: no rule package / empty signing registry => authorise refused, order stays draft | unit + HTTP test, audit row |
| E2 | Real PostgreSQL 18.6, non-owner NOBYPASSRLS role, FORCE RLS: tenant/facility/patient isolation, forged scope fields and headers ignored (T04, IDOR) | PG integration test, role-based negatives |
| E3 | Idempotency: replay returns original result; same key different body = conflict, one business effect (T02/T03) | PG test |
| E4 | Concurrency T01: allergy change vs authorisation, both orders of interleaving; recorded input revision; review-required raised | two-connection race test against shared contract |
| E5 | Lifecycle: illegal transitions rejected; cancellation separate from fulfilment; optimistic version 412 | state-machine tests |
| E6 | Immutability: append-only history, supersede not overwrite; audit written in the same transaction as the order and outbox row | PG test, trigger/grant checks |
| E7 | Outbox: crash between commit and dispatch yields exactly-once effect via inbox | existing dispatcher IT pattern |
| E8 | Release ticket (22.2): single use, expiry, cancel-before-consume denies, cancel-after-consume marks stop-requested | needs M13 stub; only if released in scope |
| E9 | Wrong role / no prescriber privilege / expired shift => denied, denial audited | signed-JWT controller tests |
| E10 | UI: EN/FR labels, keyboard path, no truncation of critical fields, 320px, live regions; browser smoke if a covered screen is touched | Chromium smoke + tsc |
| E11 | Migration audit `tools/audit_postgres_migrations.py` and overlay R-file for GRANT/POLICY | CI |
Clinical/security/operational acceptance is separate and is not claimed by any of the above.

## 6. Exact authorisations required (all missing today)
1. Issue #71 comment, module-specific for M08, naming the permitted scope (suggest: order store, lifecycle, idempotency, audit, outbox, screens M08-S01/S03/S05/S06 first; S02/S04/S07 only after items 3-4) and migration range (V047-V049 / R047-R049).
2. Independent reviewer confirmation of sections 1-2 and of the M07 shared safety contract and the M30/M26 consumer contracts.
3. Named clinical content owner and approval path for: rule packages, dose/interaction/high-alert lists, override reasons/fields, freshness requirements, reconciliation discrepancy rules. Until then S04 is a fail-closed shell showing missing-input state.
4. Hospital credentialing: which privilege codes in the M05 registry (V046) mean "may prescribe" and "authorised medication reviewer"; high-alert independent-check policy (DOC-M08-06).
5. M30 terminology mapping owner and a read-only formulary interface.
6. M13 pharmacy: decision on whether release-ticket/consume-release (22.2) is in M08 scope now or deferred; agreed event contract.
7. Clinical sign-off for printables P06 and DOC-M08-02..08.
Questions for the coordinator: does other M08 source exist outside this repository; will the M07 contract land before M08 authorisation; can the 22.1 timing budgets be treated as configuration pending benchmark?

## 7. Denominators
Architecture requirements mapped: 12 rows (0 implemented, 4 reusable patterns, 8 blocked/gap). Screens mapped: 7/7, adapters built 0/7. Printables listed: 8, built 0. Existing register `registers/mega600/M08.json` unchanged (3/30 verified inventory, 26 blocked, 1 partial).
