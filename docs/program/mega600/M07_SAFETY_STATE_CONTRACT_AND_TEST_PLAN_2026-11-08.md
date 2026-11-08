# M07 Allergies, intolerances and reconciliation - forensic refresh, safe-test plan, Issue #71 questions and shared patient-safety-state contract design (Issue #71 / #86)

**Status: docs only. Source-review gated. No allergy, intolerance, reaction, reconciliation or safety-state behaviour was written: no table, endpoint, screen, capability string, migration number or overlay number is created or consumed.** Companion to `M07_EVIDENCE_DOSSIER_2026-11-07.md` and `M07_REQUIREMENT_CODE_MAP_2026-11-08.md` (both unchanged and still correct) and to `registers/mega600/M07.json` (unchanged: 3 of 30 verified, 26 blocked, 1 partial). Re-verified on `main` `ca59e1e86a5c20cad46faa068db1650ea446c88b` on 2026-11-08 by Worker 4 (batch 2). This document is evidence and a design proposal for the Issue #71 reviewer. It is not an approval, and no reviewer identity or dated authorisation for M07 exists in the repository.

## 1. Forensic recovery refresh (fresh, on `ca59e1e8`)
| Check | Result |
|---|---|
| Refs in this object database | 405 (local plus remote-tracking) |
| `git log --all --name-only` filtered case-insensitively for `allerg`, `intoler`, `m07`, `safety.?state` | only the three M07 documentation/register files of this module. No allergy source file exists or ever existed on any ref |
| Pickaxe `git log --all -S"patient_safety_state"` excluding `docs/authority` | one commit, the M09 map (docs only) |
| Pickaxe `-S"allergy_assessment"` | no commits |
| `git grep` at HEAD for `patient_safety_state`, `safety_revision`, `allergy_assessment`, `AllergyAssessment` over services, apps, contracts, packages, db, tests, tools, .github | 0 hits |
| `allerg*`/`intoleran*` in code | consumers or static text only: M26 nutrition (service, migration V001, OpenAPI `AllergyFeed`, web `components/nutrition`, `lib/nutrition`), M03 triage opaque `allergyReviewRef`, platform `Platform.java` keyword hits (M28, M39, M30, M24, M38, M40), static printable/preview catalogues (`apps/web/app/ui/printables/catalog-*.json`, `ScreenPreviewClient.tsx`, `DocumentRenderer.tsx`), `packages/ux-core` critical-field text policies, registers |
| Canonical screens | `registers/canonical-screens.json` M07-S01..S05: `status: specified_baseline`, `code_status: not_implemented`, `tests: []`, `review: pending`; routes registered at `/workforce/clinical/M07-S0x` in `registers/screen-routes.json` |
| Contracts | none for M07. The only allergy contract is the M26 consumer contract (`AllergyFeed`) |
| Migrations | none. Highest clinical-core migration on main is `V050__m06_observation_policy_quarantine.sql`; M07 has no allocated range |

**Finding (unchanged):** no M07 implementation, and no `patient_safety_state` implementation, exists in this repository's object database. This proves absence only here. **Still open for the integration lead:** does any other repository, machine, archive or chat checkpoint hold M07 or safety-state source to recover and compare before anything is authorised?

## 2. Requirement-to-existing-code map (denominators)
Authority sources: architecture v2.1 sections 5 (entity: allergy terminology/verification/clinical status, "not-assessed, unknown and explicit no-known-allergy assessments separately"), 7 (concurrency protocol), 22.1 (safety ownership), 26.1 (entity table), 26.2 (`POST /patients/{id}/allergy-assessments`, `PATCH /allergies/{id}`), 27 (R01 safety race), hazard H02, test T01; UI/UX v1.1 M07 section (workflow, screens S01-S05) and patient-context rule (explicit allergy assessment state in the banner) and rule R07 (no critical truncation of allergy substance/reaction).

Counting rule: a requirement is "present" only if executable code and a test on main implement it.

| # | Requirement | Source | Existing code | Test | Status |
|---|---|---|---|---|---|
| 1 | Three assessment states kept apart: not assessed / patient reports none / known allergies; no unknown-to-negative inference | arch s5, s14 lifecycle, UIUX M07 workflow | none (M26 consumer encodes the same distinction: no snapshot = UNKNOWN, empty list = verified none) | none for M07 | gap_confirmed, gated |
| 2 | Allergy record: system/code/version or uncoded text, verification and clinical status, reactions, source, author, onset | arch s5 | none | none | gap_confirmed, gated |
| 3 | Item statuses tracked independently; entered-in-error | arch s14 | none (append-only pattern exists: M05 V025) | none | gap_confirmed, gated |
| 4 | Record command with safety guard (`allergy.record`) | arch s26.2 | none | none | gap_confirmed, gated |
| 5 | Correct command (`allergy.correct`, If-Match, reason) plus reassessment | arch s26.2 | none | none | gap_confirmed, gated |
| 6 | Safety row lock, `safety_revision` increment, rule-input registry | arch s7, s22.1 | none | none | gap_confirmed, shared design in section 6 |
| 7 | No code-only dedup; version/status checks | arch s26.1 | none | none | gap_confirmed, gated |
| 8 | Reconciliation at admission/transfer/discharge | UIUX M07-S03 | none; triggers exist in M04 outcomes (PR #223) | none | gap_confirmed, gated |
| 9 | Allergy change triggers reassessment of affected orders | arch s7, T01 | none (M08 absent) | none | blocked on M08 |
| 10 | Feed to downstream consumers with monotonic version | M26 contract | consumer side only (M26 `Api.feedAllergies`, `allergy_snapshots`, stale-version refusal) | M26 tests (consumer) | consumer present, producer absent |
| 11 | Patient identity and merged-patient refusal | arch s22.1 | M01 `patient_master_index`, `PatientIdentityJdbc`; `checkPatient` pattern | M01 tests | reusable, verified_reused as a dependency only |
| 12 | Authority to record/correct | arch s26.2 | M05 `professional_authority_grants` (V046), fail-closed `SigningAuthorityGate` | M05 tests | reusable pattern; privilege codes not defined |
| 13 | Terminology (M30) | arch s5 | `clinical-content-core` terminology, versioned | M30 tests | read-only consumer interface absent |
| 14 | Screens M07-S01..S05, EN/FR | UIUX | none (routes only) | none | 0 of 5 |
| 15 | Printables DOC-M07-01..05 | document catalogue | catalogue entries only | none | 0 of 5, needs clinical sign-off |
| 16 | Scope isolation, FORCE RLS, immutable audit, outbox | arch s26 | platform patterns (R004/R005/R046, V004, V002/V026) | pattern tests only | reusable, nothing M07-specific |

Present with executable code and tests specifically for M07: **0 of 16**. Reusable platform dependencies identified: 4 (rows 11, 12, 13 partial, 16). Consumer-only: 1 (row 10). Gated gaps: remainder. These are inventory facts, not progress claims.

## 3. Safe-test and evidence plan (to execute only after authorisation)
Principles: tests use synthetic patients and synthetic, clearly labelled non-clinical vocabulary supplied by the content owner; no real allergen lists, severity scales or cross-reactivity are invented. Every test runs on PostgreSQL 18.6 with the restricted NON-OWNER NOBYPASSRLS runtime role and FORCE RLS, and negative cases run on the same role.

| Group | Cases | Evidence artifact |
|---|---|---|
| State semantics | absence of rows is never "no known allergies"; "none known" only via an explicit attributed assessment; each of the three states round-trips; empty feed emitted only from the explicit act (M26 `nka_matches_list` agreement) | unit plus PG tests, JSON result |
| Immutability | append-only rows, UPDATE/DELETE refused by trigger as runtime role; correction creates a new revision linked to the prior; entered-in-error never deletes | PG tests |
| Idempotency and versions | replay of the same command key returns the same result; different payload on same key refused; stale `If-Match` returns 412; monotonic per-patient `sourceVersion` across corrections | PG tests |
| Isolation | IDOR across tenant/facility/patient; forged scope headers or body fields ignored (scope from verified identity only); wrong role; merged patient refused | signed-JWT controller tests |
| Race (arch R01/T01) | 100 paired allergy-update / dependent-write submissions with barriers before lock and before commit; both serial outcomes valid; no stale decision presented as current. M07-only version uses a stub dependent writer until M08 exists | concurrency harness log |
| Outbox | event written in the same transaction; duplicate delivery 10x yields one effect; reordered versions quarantined; M26 consumer contract test against the real `AllergyFeed` schema | contract parity test |
| UI | EN/FR parity, labelled controls, live regions, keyboard path, no critical truncation (R07), assessment state in the patient banner, browser-smoke entry for S01 | node tests, Chromium smoke |
| Audit | each command and each read of allergy data produces an audit record; hash chain verified | PG tests |

Acceptance separation: engineering evidence above is not clinical acceptance. Clinical safety review (UX09), security review and operational acceptance are separate sign-offs that this repository cannot supply.

## 4. Questions and authorisations needed from Issue #71
1. Reviewer: named independent human reviewer and dated confirmation of sections 1-2 here and in the existing dossier and map.
2. Recovery: does any other repository, machine, archive or chat checkpoint hold M07 or `patient_safety_state` source? If yes, provide it before any build.
3. Scope: written M07 scope (commands, screens S01-S05, printables 01-05) and explicit permission to create clinical-core tables.
4. Numbering: allocation of clinical-core migration and runtime-authority overlay numbers for M07 and for the shared safety state (see section 6; recommendation: one dedicated number for the shared table, owned by whoever is authorised first, so it is built once).
5. Content owner and approval path for: terminology bindings (M30), reaction and severity vocabularies, verification and clinical status sets, and the rule for how refuted/entered-in-error/intolerance items appear in the flat M26 `allergenCodes` feed.
6. Privileges: hospital decision on who may record, correct and reconcile (privilege codes for the M05 registry V046), including pharmacist reviewer and nurse personas named in the UI/UX spec.
7. Freshness: M26 currently blocks on a configurable 24 h age (1-72). Confirm that allergy freshness is a clinically approved rule, not a global TTL, per architecture 22.1.
8. Ownership of the shared guard: authorise building the safety-state table, lock helper and rule-input registry as shared platform work before M07/M08/M09/M13 (section 6), or state a different order.
9. M03 `allergyReviewRef`: should it become a validated reference to an M07 assessment, or stay opaque?
10. Downtime: approved manual-documentation fallback for allergy status when the core is unreachable (architecture 22.2 mentions it for administration).

## 5. Explicitly not done
Allergen lists, severity scales, cross-reactivity, default "no known allergies", reaction vocabularies, alert thresholds and freshness limits are clinical content and are not invented. No claim of readiness, completeness or approval is made.

## 6. Design proposal: shared patient-safety-state contract (design only, no code)
Purpose: architecture 22.1 names `patient_safety_state` as one row per (tenant, patient) written by M01 (demographic corrections used by rules), M06 (observations), M07 (allergy commands), M08 (medication commands), M09 (administration) and core ingress for verified M11/M12 data, and read by the M08 guard and M13 release. M09's map already asks that it not be copied privately. Design it once, as shared platform work in clinical-core, with these elements.

### 6.1 Data contract (logical)
* `patient_safety_state(tenant_id, patient_id, safety_revision bigint >= 1, created_at, updated_at, last_writer_module, last_writer_event_id)`; primary key (tenant_id, patient_id); FK to the M01 patient (same tenant); row created in the same transaction as the patient (architecture 26.1 "created with patient"), with a backfill procedure for existing patients that is itself an authorised, reviewed migration step. FORCE RLS, restricted runtime role, no direct DML grant to integration adapters.
* `safety_input_registry` (versioned reference data, maker-checker): `input_id`, `source_module`, `source_field`, `affects_decisions[]`, `freshness_rule_ref` (a clinically approved rule id, never a global TTL), `async_allowed` (default false), `registry_version`. A new rule may not depend on a field absent from the registry; a test enumerates registry coverage.
* `safety_revision_log` (append-only): `tenant_id, patient_id, safety_revision, writer_module, command_id, entity_type, entity_id, entity_version, registry_input_ids[], at`. Gives the audit trail of which write produced which revision and lets M08 record "input versions" in a SafetyAssessment.

### 6.2 Write protocol (single shared helper, called only by named writers)
1. Authenticate; derive tenant/facility/patient scope from the verified identity; resolve scoped idempotency record.
2. `SELECT ... FOR UPDATE` on the safety row (READ COMMITTED), with the 500 ms lock budget; locks across several patients sorted by (tenant, patient); then orders by id, then dose/release rows.
3. Read inputs in later statements; no pre-lock snapshot or cache.
4. Apply the module's own change; increment `safety_revision` by exactly 1 when the changed field is a registered input; append the log row; write the module's audit and outbox intent in the same transaction.
5. Commit before success; stale `If-Match` returns 412; exhausted lock budget returns 503 with a status lookup; at most two whole-transaction retries within the original deadline; no remote call while a lock is held.
The helper is the only code path that updates the row; module code passes a typed `SafetyInputChange`. Integration adapters call the module handlers, never the helper, and never write safety tables.

### 6.3 Read contract
A read-only `SafetySnapshot(tenant_id, patient_id, safety_revision, inputs[{input_id, entity_id, version, state, recorded_at, effective_at, source}], missing_input_ids[], stale_input_ids[])`, taken under the lock when used for a decision and without a lock when used for display (and labelled as display-only). `missing` and `stale` are first-class; a missing allergy assessment is reported as NOT_ASSESSED, never as none. Freshness evaluation uses the registry's approved rule reference; if the rule package is missing or expired the decision is disabled or routed to approved review, never defaulted to safe (architecture s17/terminology rule).

### 6.4 Event contract
Outbox event `PatientSafetyRevisionAdvanced{tenant, patient, safety_revision, writer_module, entity_type, entity_id, entity_version, registry_input_ids}`, ordered per patient partition, carrying a monotonic version so consumers (M26, M10, M08 reassessment queue) detect gaps and quarantine. Consumers use the inbox with dedup atomic with local effects. For M26 compatibility, the allergy projection's `sourceVersion` is derived from the allergy-entity version for that patient and must never decrease across corrections (a mapping decision for Issue #71, question 5).

### 6.5 Module obligations
| Module | Writes revision when | Reads |
|---|---|---|
| M01 | demographic correction of a registered input (for example date of birth where a rule uses it); merge locks both patients and freezes transitions | none |
| M06 | clinically relevant observation/result of a registered kind | - |
| M07 | allergy assessment recorded, allergy corrected, entered-in-error, reconciliation confirmed | assessment state for banner and S01 |
| M08 | order authorised, held, cancelled; reconciled medication history | full snapshot under lock for the guard; records input versions, missing-input flags, rule hash, override evidence in SafetyAssessment |
| M09 | administration affecting interactions; non-administration outcomes | snapshot under lock for dose-time re-check with unique `dose_id` |
| M13 | none (owns stock only) | snapshot under lock when issuing and consuming a one-use release ticket bound to revision and order version |

### 6.6 Invariants and tests (to attach when authorised)
* Revision strictly monotonic by 1 per registered-input mutation; unregistered field writes do not advance it, and a test fails if a rule references an unregistered field.
* Lock order test, deadlock retry test, 412 stale test, 503 budget test.
* R01 race (100 paired writer/guard submissions) and R02 handover race run against the same helper.
* Idempotent replay never double-increments.
* Merge of two patients leaves one live safety row and reconciles references; no stale authorisation survives.
* RLS: cross-tenant and cross-patient reads and writes denied for the runtime role; helper is the sole writer.
* Event dedup 10x, reorder, restart between effect and ack.

### 6.7 Build order proposal (subject to Issue #71)
(a) safety-state table, registry, log, lock helper, snapshot reader with R-overlay and PG tests, no clinical content; (b) M01 hook that creates the row with the patient; (c) M07 commands; (d) M08 guard consuming the snapshot; (e) M09 and M13 consumers. Steps (a)-(b) carry no clinical vocabulary but do establish the structure through which medication safety decisions flow, so they remain gated until the authorisation in questions 3, 4 and 8 is written.

### 6.8 Open design risks
* Registry content (which fields affect which decisions) is clinical; the table shape is safe to build, the rows are not ours to author.
* Lock contention on hot patients; the 500 ms/2 s/3 s budgets are proposed defaults pending benchmarks.
* Backfill of existing patients must not block registration; run as a reviewed, resumable, idempotent job.
* Offline cells: one authoritative writer per aggregate epoch (architecture s16); a disconnected cell must not advance a revision it does not own.

## 7. Reproduction
`git fetch origin`, `git rev-parse origin/main`, `git for-each-ref | wc -l`, `git log --all --name-only --format= | sort -u | grep -i -E "allerg|intoler|m07|safety.?state"`, `git log --all -S"patient_safety_state" --oneline`, `git grep -n -i -E "patient_safety_state|safety_revision|allergy_assessment" HEAD -- services apps contracts packages db tests tools .github`.
