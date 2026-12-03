# M08 Medication prescribing and reconciliation - MEGA-600 evidence dossier (Issue #87)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m08-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M08.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Medication prescribing and reconciliation
* Owner / deployment: Prescribing / core - wave A
* Minimum lifecycle invariant: draft → authorized → held/completed/discontinued; cancellation separate from fulfilment
* Non-binding dependency hints for later design: M01, M04, M05, M07 allergies, M13 pharmacy, M30 formulary and terminology

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M08-S01 | Medication worklist | route_registered_domain_adapter_missing |
| M08-S02 | Medication reconciliation | route_registered_domain_adapter_missing |
| M08-S03 | Prescription editor | route_registered_domain_adapter_missing |
| M08-S04 | Medication safety review | route_registered_domain_adapter_missing |
| M08-S05 | Medication order detail | route_registered_domain_adapter_missing |
| M08-S06 | Medication hold and cancellation | route_registered_domain_adapter_missing |
| M08-S07 | Medication reassessment queue | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| P06 | Prescription |
| DOC-M08-02 | Medication order sheet |
| DOC-M08-03 | Medication reconciliation on admission |
| DOC-M08-04 | Medication reconciliation on discharge |
| DOC-M08-05 | Dose change review request |
| DOC-M08-06 | High-alert medication independent check |
| DOC-M08-07 | Prescription cancellation or hold form |
| DOC-M08-08 | Repeat prescription review |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: prescribing, prescription, medication order, medication reconciliation.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: domain_code 1, spec_or_record 20, tooling_or_test_reference 4, ui_or_catalog_reference 17.
* **Domain-code hits (1)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M08; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| `services/clinical-content-core/src/main/java/org/medicuria/content/FormularyService.java` | prescription | M30 |

**Finding:** no dedicated M08 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M08 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #87 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
