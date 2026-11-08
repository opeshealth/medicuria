# M09 Medication administration and dose records - round 2 refresh: canonical screens, safe-test plan, exact authorisations (Issue #71 / #88)

**Status: docs only. Source-review gated. No code, migration, API, capability string, outbox event type, screen, form or printable was written for M09.** Worker 6 batch 2, started from `main` `ca59e1e86a5c20cad46faa068db1650ea446c88b` (2026-11-08). This file extends, and does not replace, `M09_EVIDENCE_DOSSIER_2026-11-07.md` (forensic recovery) and `M09_REQUIREMENT_CODE_MAP_2026-11-08.md` (requirement-to-code map). It adds what those two lack: a screen-by-screen canonical table, a safe-test/evidence plan, the exact authorisations needed, and the inputs M09 needs from the M07 worker's `patient_safety_state` design. Nothing here is clinical approval and none is claimed.

## 1. Forensic re-check on ca59e1e8
Case-insensitive `git grep` over `services apps contracts packages db tests tools` for `medication administ*`, `DoseRecord`, `dose_id`, `patient_safety_state`, `safety_revision`, `MedicationAdministered`, `medication.administer`:
* Domain-code hits for M09: **0**. Remaining hits are the printable/screen catalogues (`apps/web/app/ui/printables/catalog-nur.json`, `catalog-emr.json`, `catalog-phm.json`, `apps/web/app/ui/catalog/screen-contract.mjs`: labels only) and `tools/mega600/recovery_scan.py` (the scanner's own search words).
* No file named for M09 and no `patient_safety_state` table exists. Clinical-core migrations present: V045, V046 (M05 professional authority registry), V050 (M06 observation policy/quarantine) and their R-overlays under `services/clinical-core/db/`. V047-V049 and V051-V054 are unused and stay unused by this PR.
* Change since the 2026-11-08 map (a32f028): M30 retirement (#196) merged, so `FormularyService` now supports governed package retirement and fail-safe formulary withdrawal. Relevant to H04 (a withdrawn formulary entry must not silently validate a dose); M09 would consume that, not copy it. The map's other rows are unchanged. M07, M08, M10, M13 and M36 still have no implementation on main.
* Limit unchanged: this proves absence from this repository only. **Question to the integration lead:** does any other repository, archive, machine or chat checkpoint hold M09 source to recover and compare before authorisation?

## 2. Canonical screens (registers/canonical-screens.json; all `specified_baseline`, `code_status: not_implemented`, `tests: []`, `review: pending`)
Routes are the already-registered `/workforce/clinical/<ID>` in `registers/screen-routes.json` (adapter missing). An authorised build extends those routes; it must not create duplicates. UIUX v1.1 section M09, workflow W05 (`... M13-S04 -> M09-S01/S02/S03`; held/refused dose -> M09-S04). Personas: nurse; authorised administering clinician. Nav icon ClipboardCheck.

| Screen | Name | Layout | Data/input groups | Primary action | What the screen needs that does not exist |
|---|---|---|---|---|---|
| M09-S01 | Medication administration record | B (read workspace) | Due doses, actual times, status text, route, late and held markers | Open due dose | Dose schedule source (M08 orders), dose table, read BFF. Status must be text, not colour alone |
| M09-S02 | Bedside dose verification | X | Patient identifiers, dose ID, medication, barcode result, route, current order and safety status | Confirm required checks | Safety-state read (M07/M08 design), order version (M08), scanner/wristband attestation (M36), approved dose/unit content (M30). Must fail closed (block, never "unknown = ok") when any source is absent |
| M09-S03 | Administration recording | F | Actual dose and unit, route, administration time, site, actor, witness when required | Record administration | `POST /medication-administrations` (`medication.administer`), `dose_id` effect row, witness rule (clinical policy) |
| M09-S04 | Omitted refused or held dose | F | Dose ID, outcome category, reason, clinical escalation and review time | Record non-administration | Distinct outcome states; reason and escalation sets are clinical content; escalation consumer (M10) |
| M09-S05 | Administration correction | X | Original record, proposed correction, reason, witness and audit history | Submit linked correction | Correction-as-new-linked-record model, audit history read |

Printables (catalogue entries exist, data source and clinical sign-off do not): P07 Medication administration record export; DOC-M09-02 Bedside medication safety check; DOC-M09-03 Missed or refused dose form; DOC-M09-04 Infusion administration record; DOC-M09-05 Controlled medicine witness log; DOC-M09-06 Medication administration correction; DOC-M09-07 Medication side-effect observation.

## 3. Requirement denominators
Extracted requirements (authority v2.1 lines 66, 143, 326, 376-383, 402, 410-411, 528, 560; UIUX lines 607-619, 1109):

| # | Requirement | Verified in code |
|---|---|---|
| 1 | Lifecycle due -> checked -> administered | no |
| 2 | Omitted / refused / held as distinct branches | no |
| 3 | One final administration effect per `dose_id`; unique `(tenant_id, dose_id)` | no |
| 4 | Correction is a separate linked record, never an overwrite | no |
| 5 | Administration repeats the safety check under the shared lock protocol (22.1 lock order: safety rows, orders, dose rows) | no |
| 6 | `safety_revision` increases for administrations affecting interactions (M09 is a named writer) | no |
| 7 | `POST /medication-administrations`, capability `medication.administer`, event `MedicationAdministered` | no |
| 8 | Accountable manual documentation during approved downtime; late entry provenance | no |
| 9 | H01 wrong patient: identity and wristband/device checks | no |
| 10 | H03 duplicate dose: stable ids, response-loss and crash-position tests | no |
| 11 | H04 incorrect unit/dose: M30 versioned content, unit validation, pharmacist approval | no |
| 12 | Witness / independent second person where required | no |
| 13 | Screens M09-S01..S05 (5) | 0 of 5 |
| 14 | Printables P07, DOC-M09-02..07 (7) | 0 of 7 |

**0 of 14 requirements, 0 of 5 screens, 0 of 7 printables implemented; 0 of 14 is the correct honest figure, not a failure.** Reusable platform pieces (identity, outbox, RLS overlays, maker-checker, authority registry V046, M30, M06 policy store pattern) are mapped in the 2026-11-08 map, section 3, and are not re-listed.

## 4. Inputs for the M07 worker's `patient_safety_state` design (needs only; no contract proposed here)
M09 must not define or own any part of the safety-state contract. For M07's design to be usable by M09 later, M09 needs, as read/write capabilities of the shared component:
1. **One row per `(tenant_id, patient_id)` with a monotonic `safety_revision`**, lockable first in a READ COMMITTED transaction (authority 22.1), with the lock order safety row, then orders by id, then dose/release rows. M09 takes the same lock; it must not read safety inputs before the lock.
2. **A named-writer handler** M09 can call (integration and UI never write the table directly) which bumps `safety_revision` for administrations the registry marks as decision inputs. Which administrations count is declared in the rule-input registry, not decided in M09.
3. **A guarded read returning**: current `safety_revision`, input versions, missing-input flags (explicit absent vs. negative: "unknown is never negative"), rule package id/hash. M09-S02 needs this displayed as text.
4. **Order-version binding**: the administration command carries the order version and safety revision it was checked against; the shared component reports stale (412) when either moved, so a changed allergy or cancelled order between check and administer is detected. The command must also record the revision it actually committed under.
5. **Review-required propagation**: if inputs change after dose scheduling, affected due doses must surface as review-required on M09-S01 (consumes M07/M08 events through the existing outbox/inbox, V026/R006).
6. **Fail-closed behaviour with no configured rules**: same discipline as M06 `TerminologySource`: refuse only when a source is configured, never ship default clinical values; M09 shows "check unavailable" and blocks administration, with the downtime path as the only documented alternative.
7. **Lock-budget semantics shared**: 500 ms lock wait, 2 s statement, 3 s deadline, two jittered retries, 503 with status lookup, as in 22.1 ("proposed, subject to benchmark").
8. **Idempotency identity**: M09 needs the shared component to accept a caller-supplied command id and return the same decision on replay, so a lost response to the safety check does not mint a second effect.
9. **Cross-module id stability**: `dose_id` is minted by the order/schedule owner (M08/M10), not by M09 at click time; the M07 design should not assume M09 generates it.
Open question for the M07 worker: whether the registry lists `dose_id`-level administrations as inputs or only drug-class level. M09 takes no position.

## 5. Safe-test and evidence plan (to be executed only after authorisation; nothing here was run)
Environment: PostgreSQL 18.6, restricted non-owner NOBYPASSRLS runtime role, FORCE RLS, migrations additive and authority-free with grants and policies in `db/runtime-authority` R-overlays, checked by `tools/audit_postgres_migrations.py`. Synthetic patients and synthetic orders only, no real clinical data, no invented thresholds: any dose/unit rule is injected as a test fixture labelled non-clinical, never shipped as default.

| Id | Test | Hazard / rule | Method |
|---|---|---|---|
| T01 | Two concurrent administrations of the same `dose_id` yield exactly one final effect | H03 | Real PG, two connections, barrier; assert unique row count 1 and one outbox event |
| T02 | Response-loss replay: same command id returns the original outcome, no second effect | H03 | Kill after commit before response; replay |
| T03 | Crash-position matrix: failure before safety lock, after lock, after effect insert, after outbox insert, after commit | H03, 22.1 | Fault-injection hooks in the test only; assert all-or-nothing |
| T04 | Administration against a stale order version or stale `safety_revision` returns 412 and writes nothing | 22.1, H02 | Interleave an order change/allergy change between check and administer |
| T05 | Safety source absent: administration blocked, no effect row, explicit "unavailable" state | fail-closed | Empty registry/port, assert refusal |
| T06 | Omitted/refused/held are distinct states; none counts as administered; a dose cannot be both | lifecycle | State-machine table test |
| T07 | Correction creates a linked record; original unchanged; append-only trigger rejects UPDATE/DELETE on dose rows | invariant 4 | Direct SQL as runtime role must fail |
| T08 | Witness cannot equal the actor; witness requirement comes from a policy store with no defaults | maker-checker | Same pattern as V050 policy tests |
| T09 | Cross-tenant, cross-facility and cross-patient IDOR: forged scope headers or body fields ignored; scope from verified identity only | isolation | Signed-JWT controller tests as in M02/M16 |
| T10 | Wrong role / missing `medication.administer` / no active professional grant (V046) / expired shift | authority | Negative matrix |
| T11 | Merged or retired patient refused; wrong-patient barcode result refused | H01 | Needs M36 contract; until then a fake port that returns UNKNOWN |
| T12 | Lock order and deadlock: concurrent multi-order command vs. M08 cancellation, bounded retry then 503 | 22.1 | Two-transaction interleave |
| T13 | Unit/dose validation against M30 withdrawn or unapproved entry fails closed | H04 | Use M30 retirement fixture |
| T14 | Downtime/late entry carries provenance (who, original time, entry time, reason) and is visibly marked | 22.2 | Needs approved procedure |
| T15 | Audit: every effect has actor, scope, hash-linked event; read audit written for MAR views | audit | Existing V004 pattern |
| T16 | UI: EN/FR labels, labelled controls, live regions, keyboard operation, responsive, status shown as text not colour only; Chromium smoke if a covered screen changes | UIUX | Playwright lane `tests/ops001_browser_smoke.cjs` |
| T17 | OpenAPI contract parity test for `POST /medication-administrations` and outcome/correction endpoints | contract | Existing parity pattern |

Evidence to attach per build step: migration audit output, R-overlay applied as in CI, test counts with exact commands and database, main SHA, and a statement separating engineering evidence from clinical, security and operational acceptance (none claimed).

## 6. Exact authorisations needed (Issue #71 carries none for M09 as of this check)
A. **Reviewer confirmation** by a named independent human of: the recovery finding (section 1) and the dependency contracts on M07, M08, M10, M13, M30, M36.
B. **Written, module-specific authorisation from the integration lead** stating scope permitted (for example: "migrations V047-V049 in clinical-core, administration/omission/correction commands, screens S01-S05"), explicitly separate from anything about orders, dispensing or results.
C. **Named clinical content owner and approval path** for: unit/dose rules, high-alert and controlled-medicine lists, witness requirements, late-entry window, omission/refusal reason sets, escalation rules, downtime procedure. Until supplied, built as maker-checker policy stores with no defaults.
D. **Hospital credentialing decision** on which privilege codes mean "may administer", loaded into the M05 registry (V046) by their process.
E. **Decision on `patient_safety_state`**: built first as shared platform work by the M07 worker (needs in section 4); M09 consumes it and never keeps a private copy. Dependent on M08 order and M30 content interfaces being decided.
F. **Device/barcode contract (M36)** or an explicit decision to ship M09-S02 without scanning, with identity checked manually and recorded as such.
G. **Printable sign-off** for P07 and DOC-M09-02..07 before any data-backed render.
H. **Migration numbers**: confirmation that V047-V049 are M09's range (the brief marks second modules as gated: no migrations without an authorisation note).

## 7. Order of work once authorised (not started)
Shared safety-state lock and registry (M07 worker) -> M08 order read interface -> `dose_id` effect table with append-only guard and R-overlay -> idempotent administration command with outbox -> omission/refusal/hold -> linked correction with witness -> read workspace and bedside screens following `LongitudinalReadWorkspace.tsx` -> printables after sign-off. Each step ships with the matching tests in section 5.

## 8. Not done, and why
Everything behavioural: gated by Issue #71. `registers/mega600/M09.json` is unchanged (its checkpoints 01-03 verified_new, 04 partial, 05-30 blocked remain accurate; nothing new was verified beyond inventory).
