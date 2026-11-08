# M10 Nursing care plans, inpatient tasks and handovers - canonical screens, safe-test plan and authorization request (Issue #71 / #89 / #175)

**Status: still UNKNOWN, still review-gated. Docs only. No code, migration, API, screen, form, printable, capability string, outbox event type or clinical rule was written. No migration number is reserved by this PR.**
Worker 7, batch 2. Base: `origin/main` `ca59e1e86a5c20cad46faa068db1650ea446c88b` (2026-11-08). Third document in the M10 set: it extends, and does not replace, `M10_EVIDENCE_DOSSIER_2026-11-07.md` (recovery, checkpoints 01-04) and `M10_RECOVERY_REFRESH_AND_REQUIREMENT_MAP_2026-11-08.md` (requirement-to-code map). `registers/mega600/M10.json` is unchanged (01-03 verified_new, 04 partial, 05-30 blocked); this PR adds evidence only.

## 1. Recovery re-check on this base
A case-insensitive search of `services/`, `apps/`, `contracts/`, `packages/`, `db/` for `care plan`, `nursing`, `handover`, `inpatient task` on `ca59e1e8` returns only neighbouring contexts:
* M03 triage handover (`TriageHandoverService` and the triage gateway/tests): triage queue to receiving clinician. Not a nursing shift handover (checkpoint M10-11 distinction stands).
* M25 transfer handover and shift feed (`operations-core/docs/M25_TRANSFER_HANDOVER_SHIFT_FEED.md`): patient transport handover. Different record, different service.
* Mortuary custody handover and operations `OperationalRules`/`ModuleCatalog` wording; `nutrition-core` test wording.
* Domain-code hits for M10 (care plan aggregate, nursing task, shift handover, receiver acknowledgement): **0**.
Unchanged open question for the integration lead: does any other repository, archive or chat checkpoint hold M10 source to compare before authorization?

## 2. Canonical screens (from `registers/canonical-screens.json`, `registers/screen-routes.json`, UI/UX v1.1 lines 621-633)
Personas: Nurse; ward lead. Navigation icon ClipboardList. Workflow: assess, plan, assign, perform and review; handover is complete only after receiver acknowledgement. Dependency listed in UI/UX: M30 (terminology, formularies and rules), 5 screens.

| Screen | Layout | Primary action | Route (all registered, `route_registered_domain_adapter_missing`, `clinical_commands_enabled=false`) | What a future wiring must bind to |
|---|---|---|---|---|
| M10-S01 Ward nursing worklist | L (list) | Open care plan | `/workforce/clinical/M10-S01` | M01 patient scope, M04 ward/bed/occupancy and ADT authority, nurse assignment (new), task due state (new), acuity (M03/M06 read only) |
| M10-S02 Nursing care plan | F (form) | Publish care plan | `/workforce/clinical/M10-S02` | encounter link (M04), problem context (M05 diagnoses, read), care plan aggregate (new), vocabularies (M30, content owner) |
| M10-S03 Nursing task execution | F | Record task outcome | `/workforce/clinical/M10-S03` | task state machine (new), M06 observations by reference, exception reasons (clinical content), escalation via M37 |
| M10-S04 Shift handover | X (exception/confirm) | Submit handover | `/workforce/clinical/M10-S04` | handover record and receiver acknowledgement (new), shift roster (M24, read) |
| M10-S05 Care plan review | X | Approve revised plan | `/workforce/clinical/M10-S05` | revision lineage and ward-lead approval (new maker-checker) |

Rules for any later wiring (not done here): extend the existing routes only; EN/FR; labelled controls, live regions, keyboard access, responsive, no glow/overlap/clipping; fail closed with no connected-looking screen while the BFF/backend is absent; add code only in the module's own files and, for operations proxy hunks, only inside designated slot markers (M10 is clinical-core, so no ops slot is expected).

## 3. Printables (catalogue only; blank specimens, unapproved)
DOC-M10-01 Nursing admission assessment, -02 Nursing care plan, -03 Shift handover, -04 Wound assessment and care chart, -05 Falls prevention assessment, -06 Pressure injury risk and skin assessment, -07 Nursing intervention and evaluation note. Status in `registers/hospital-document-template-catalog-v1.json`: unapproved blank specimens. Risk instruments (falls, pressure injury) and wound taxonomy are hospital clinical content; they are NOT encoded here and must not be encoded in code without named clinical approval.

## 4. Existing platform pieces on main that an authorized M10 would reuse (delta since the 2026-11-08 refresh)
Verified present at `ca59e1e8`; none was modified:
* Clinical-core migrations V021-V026, V040-V042, V045, V046, V050 with runtime overlays R041, R042, R045, R046, R050 (`services/clinical-core/db/migration`, `.../db/runtime-authority`). Free numbers must be re-fetched at authorization time; M10 has none reserved.
* M04 ADT: ward privilege, admission consent, maker-checker outcomes, bed-state projection (V040-V042). Gives the ward authority and census that S01 needs.
* M05 professional authority registry (V046, fail-closed, empty by default) as the only existing pattern for "who may act"; nursing privilege codes are a hospital credentialing decision.
* M06 observation policy/quarantine stores (V050) and typed provenance: S03 and M10-17/18 would reference observations, never copy their storage.
* Outbox dispatcher (V026/R006) and inbox consumer, signed-JWT controller test style, `ScopedDbTransaction`, hash-chained audit.
* M37 notification/acknowledge by named recipient for overdue alerts (PHI-free content only, M10-20).
* `LongitudinalHttpHandler` still has no production OIDC/DB wiring (integration lead P03): nursing notes inside `ClinicalCaseCore` remain unreachable from a screen.

## 5. Safe-test and evidence plan (to be executed only after authorization)
Principle: build the fail-closed interface first, embed no clinical content, prove with real PostgreSQL 18.6 using restricted NON-OWNER NOBYPASSRLS runtime roles and FORCE RLS. Every item maps to a register checkpoint. Denominator for the plan: 30 checkpoints; this PR verifies 3 (unchanged) and claims 0 of 05-30.

| Stage | Safe deliverable | Evidence required | Checkpoints |
|---|---|---|---|
| 0 Gate | Reviewer confirmation + written scope | Issue #71 comment from the named reviewer and integration lead | 04, 05 |
| 1 Authority | Nursing capability/permission set; shift and ward admission through live grants; independent assignee (assigner differs from performer where required) | Signed-JWT tests: wrong role, expired grant, other-facility nurse, forged tenant/cell/facility headers and body fields (IDOR), cross-patient access | 06, 14, 21 |
| 2 Storage | Additive migration (care plan versions, tasks, assignments, handovers, acknowledgements) with authority-free DDL; separate R-overlay; append-only guards on published plans, task outcomes and acknowledgements | `tools/audit_postgres_migrations.py` clean; PG18.6 tests as restricted role: cross-tenant read returns zero rows, direct UPDATE/DELETE of append-only rows refused, owner bypass absent | 07, 08, 10 |
| 3 Commands | Typed, idempotent commands: plan, assign, perform, review, hold/exception, submit handover, acknowledge handover | Replay with same command id returns same result; stale version rejected; concurrent assign/perform race yields one winner; response-loss and crash-position cases; unsafe transitions (perform before assign, acknowledge by sender, acknowledge outside the shift) refused | 09, 15, 16, 24, 29 |
| 4 Read side | Bounded cursor-paged worklist and overdue view; due time from a stored due instant and the database clock, never from client time | Out-of-order and overnight-shift tests; overdue visibility computed server-side; pagination stability | 19, 23 |
| 5 Linkage | Read-only references to encounter, M06 observations, M05 diagnoses | Test that M10 holds only references and no copy of observation storage; merged-patient and discharged-encounter refusal | 11, 12, 17, 18 |
| 6 Events | Outbox events for task overdue/escalated and handover pending; inbox idempotency; PHI-free notification payloads via M37 only | Dispatcher test with M10 events; payload scan shows no patient name/identifier | 20 |
| 7 Contract | OpenAPI file + parity test against Java DTOs | Contract parity test passes | 25 |
| 8 Screens | Wire S01-S05 in the existing routes via a fail-closed BFF | `tsc` check, `node --test`, Chromium smoke if a covered screen changes, EN/FR parity, responsive and accessibility audit | 22, 26, 27 |
| 9 Close | Full suite run, CI on exact pushed head, 30-item register update | Counts reported with denominators; no clinical acceptance claimed | 28, 30 |

Out of scope even after authorization unless separately approved: care plan content (needs, goals, interventions), assessment instruments and cut-offs, escalation timings, overdue grace windows, exception-reason sets. These are supplied as reviewed configuration through a maker-checker policy store with no defaults (the M06 policy-store pattern), never as constants.

## 6. Exact authorizations needed (checklist for the Issue #71 comment)
1. Named independent human reviewer, with written confirmation of the section 1 recovery finding, and an answer to the question about other repositories or checkpoints.
2. Written module-specific scope from the integration lead: which of S01-S05 and DOC-M10-01..07 are in scope; whether the first slice is read-only (S01 worklist) or includes commands.
3. Clinical content owner and approval path for: care plan vocabularies (via M30), exception reasons, overdue and escalation rules, falls and pressure-injury instruments, wound taxonomy.
4. Hospital nursing privilege codes for the M05 authority registry (V046) or a nursing registration source; ward-lead approval privilege for S05.
5. Rule for handover acknowledgement: receiver must differ from sender, shift-bound or not, what happens if the receiver is absent, and downtime/late-entry procedure.
6. Dependency decisions: whether S03 may reference M09 administration tasks before M09 is cleared (default: no link, M09 tasks excluded); whether `LongitudinalHttpHandler` production OIDC/DB wiring (P03) lands first; roster source from M24.
7. Migration/overlay numbers for clinical-core, allocated after re-fetching main.
8. Retention and consent rule for nursing records (M10-10, M10-21).

## 7. What this PR does not claim
No requirement beyond the three inventory checkpoints is verified. This is engineering planning, not clinical, security or operational acceptance. Nothing here is a hospital release.
