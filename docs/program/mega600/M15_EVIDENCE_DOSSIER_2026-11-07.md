# M15 Blood bank and transfusion - MEGA-600 evidence dossier (Issue #94)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m15-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M15.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Blood bank and transfusion
* Owner / deployment: Transfusion / service plus bedside core interface - wave B
* Minimum lifecycle invariant: collected/received → screened → available → reserved → issued → administered/returned/discarded; patient/unit traceability
* Non-binding dependency hints for later design: M01, M04, M11 laboratory, M13 pharmacy

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M15-S01 | Blood unit inventory | route_registered_domain_adapter_missing |
| M15-S02 | Blood unit intake and screening | route_registered_domain_adapter_missing |
| M15-S03 | Compatibility and reservation | route_registered_domain_adapter_missing |
| M15-S04 | Blood unit issue and return | route_registered_domain_adapter_missing |
| M15-S05 | Bedside transfusion verification | route_registered_domain_adapter_missing |
| M15-S06 | Transfusion monitoring and reaction | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| DOC-M15-01 | Blood product request |
| DOC-M15-02 | Blood grouping and compatibility worksheet |
| DOC-M15-03 | Blood component issue and release |
| P14 | Transfusion monitoring record |
| DOC-M15-05 | Transfusion reaction and investigation |
| DOC-M15-06 | Blood product return and reconciliation |
| DOC-M15-07 | Blood unit inventory ledger |
| DOC-M15-08 | Blood donor intake and eligibility |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: blood bank, transfusion, crossmatch, blood unit.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: spec_or_record 18, tooling_or_test_reference 2, ui_or_catalog_reference 7.
* **Domain-code hits (0)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M15; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| (none) | | |

**Finding:** no dedicated M15 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M15 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #94 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
