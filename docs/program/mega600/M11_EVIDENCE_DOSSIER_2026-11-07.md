# M11 Laboratory, specimens and result verification - MEGA-600 evidence dossier (Issue #90)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m11-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M11.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Laboratory, specimens and result verification
* Owner / deployment: Laboratory / service - wave A
* Minimum lifecycle invariant: requested → accepted → collected → received → processed → verified; reject/recollect/amend branches
* Non-binding dependency hints for later design: M01, M04, M05, M30 terminology, M35 interfaces, M36 analyzers

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M11-S01 | Laboratory orders | route_registered_domain_adapter_missing |
| M11-S02 | Laboratory request | route_registered_domain_adapter_missing |
| M11-S03 | Specimen collection | route_registered_domain_adapter_missing |
| M11-S04 | Specimen receipt and rejection | route_registered_domain_adapter_missing |
| M11-S05 | Laboratory bench worklist | route_registered_domain_adapter_missing |
| M11-S06 | Result entry | route_registered_domain_adapter_missing |
| M11-S07 | Result verification and release | route_registered_domain_adapter_missing |
| M11-S08 | Critical result acknowledgement | route_registered_domain_adapter_missing |
| M11-S09 | Laboratory report and amendment | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| DOC-M11-01 | Laboratory test request |
| P03 | Specimen collection label |
| P04 | Laboratory result report |
| DOC-M11-04 | Hematology results worksheet |
| DOC-M11-05 | Clinical chemistry report |
| DOC-M11-06 | Microbiology and susceptibility report |
| DOC-M11-07 | Histopathology report |
| DOC-M11-08 | Specimen rejection / recollection form |
| DOC-M11-09 | Laboratory critical result notification |
| DOC-M11-10 | Laboratory result amendment |
| DOC-M11-11 | Specimen transport and chain-of-custody |
| DOC-M11-12 | Laboratory internal quality-control record |
| DOC-M11-13 | Laboratory analyser maintenance log |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: laboratory, specimen, analyte, lab result, lab order.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: domain_code 3, spec_or_record 75, tooling_or_test_reference 28, ui_or_catalog_reference 41.
* **Domain-code hits (3)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M11; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| `contracts/openapi/medicuria-m35-integrations-v1.yaml` | laboratory | M35 |
| `services/integration-management-core/db/migration/V001__m35_partner_integration_control.sql` | laboratory | M35 |
| `services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationStore.java` | laboratory | M35 |

**Finding:** no dedicated M11 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M11 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #90 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
