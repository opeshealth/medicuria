# M13 Pharmacy dispensing and medication inventory - MEGA-600 evidence dossier (Issue #92)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m13-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M13.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Pharmacy dispensing and medication inventory
* Owner / deployment: Pharmacy / service - wave A
* Minimum lifecycle invariant: reserve → authorize release → prepare → hand over → reconcile; batch/expiry and quantity traceable
* Non-binding dependency hints for later design: M08 orders, M22 stores (non-medication stock is separate), M30 formulary

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M13-S01 | Dispensing queue | route_registered_domain_adapter_missing |
| M13-S02 | Dispensing workbench | route_registered_domain_adapter_missing |
| M13-S03 | Clinical release review | route_registered_domain_adapter_missing |
| M13-S04 | Dispensing handover | route_registered_domain_adapter_missing |
| M13-S05 | Dispensing exceptions | route_registered_domain_adapter_missing |
| M13-S06 | Medication stock and expiry | route_registered_domain_adapter_missing |
| M13-S07 | Medication receipt return and adjustment | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| DOC-M13-01 | Pharmacy prescription validation sheet |
| DOC-M13-02 | Dispensing record and release ticket |
| DOC-M13-03 | Dispensing label and instructions |
| DOC-M13-04 | Pharmacy stock receipt |
| DOC-M13-05 | Pharmacy stock issue and transfer |
| DOC-M13-06 | Controlled medicine register |
| DOC-M13-07 | Pharmacy return or disposal form |
| DOC-M13-08 | Cold-chain temperature log |
| DOC-M13-09 | Medication recall and quarantine notice |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: dispensing, dispense, pharmacy, drug inventory, medication stock.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: domain_code 4, spec_or_record 21, ui_or_catalog_reference 10.
* **Domain-code hits (4)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M13; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| `contracts/openapi/medicuria-m30-content-v1.yaml` | dispensing | M30 |
| `services/clinical-content-core/db/migration/V001__m30_clinical_content.sql` | dispensing | M30 |
| `services/clinical-content-core/src/main/java/org/medicuria/content/FormularyService.java` | dispensing | M30 |
| `services/operations-core/src/main/java/org/medicuria/operations/domain/StockLedger.java` | dispensing | M21/M22/M23/M25/M27/M29/M31/M37 |

**Finding:** no dedicated M13 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M13 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #92 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
