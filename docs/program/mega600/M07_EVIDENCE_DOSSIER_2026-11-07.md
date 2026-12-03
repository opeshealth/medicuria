# M07 Allergies, intolerances and reconciliation - MEGA-600 evidence dossier (Issue #86)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m07-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M07.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Allergies, intolerances and reconciliation
* Owner / deployment: Allergy management / core - wave A
* Minimum lifecycle invariant: unassessed → assessed; item statuses independently tracked; no unknown-to-negative inference
* Non-binding dependency hints for later design: M01 patient identity, M05 encounter documentation, M30 terminology

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M07-S01 | Allergy summary | route_registered_domain_adapter_missing |
| M07-S02 | Allergy entry | route_registered_domain_adapter_missing |
| M07-S03 | Allergy reconciliation | route_registered_domain_adapter_missing |
| M07-S04 | Allergy detail and history | route_registered_domain_adapter_missing |
| M07-S05 | Allergy status correction | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| DOC-M07-01 | Allergy assessment and status form |
| DOC-M07-02 | Allergy reconciliation sheet |
| DOC-M07-03 | Adverse drug reaction documentation |
| DOC-M07-04 | Allergy status correction and provenance |
| DOC-M07-05 | Allergy alert and handover summary |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: allergy, allergies, intolerance, adverse reaction.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: domain_code 22, spec_or_record 78, tooling_or_test_reference 10, ui_or_catalog_reference 30.
* **Domain-code hits (22)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M07; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| `contracts/openapi/medicuria-m03-triage-restricted-v1.yaml` | allergy | M03 |
| `contracts/openapi/medicuria-m26-nutrition-v1.yaml` | allergy | M26 |
| `services/analytics-core/src/main/java/org/medicuria/analytics/Platform.java` | allergy | M28 |
| `services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/Platform.java` | allergy | M39 |
| `services/clinical-content-core/src/main/java/org/medicuria/content/Platform.java` | allergy | M30 |
| `services/clinical-core/src/main/java/org/medicuria/triage/TriageAssessmentService.java` | allergy | M01-M06 slices |
| `services/clinical-core/src/main/java/org/medicuria/triage/TriageAuthenticatedCommandGateway.java` | allergy | M01-M06 slices |
| `services/hr-payroll-core/src/main/java/org/medicuria/hr/Platform.java` | allergy | M24 |
| `services/nutrition-core/db/migration/V001__m26_nutrition_core.sql` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/Api.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/Db.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/DeliveryService.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/OrderService.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/Platform.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/ProductionService.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/Safety.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/WorklistService.java` | allergy | M26 |
| `services/nutrition-core/src/main/java/org/medicuria/nutrition/domain/Domain.java` | allergy | M26 |
| `services/nutrition-core/src/main/resources/application.yml` | allergy | M26 |
| `services/offline-sync-core/src/main/java/org/medicuria/offline/Platform.java` | allergy | M38 |
| `services/reliability-core/src/main/java/org/medicuria/reliability/Platform.java` | allergy | M40 |
| `services/reliability-core/src/main/java/org/medicuria/reliability/domain/Domain.java` | allergy | M40 |

**Finding:** no dedicated M07 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M07 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #86 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
