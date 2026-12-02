# M09 Medication administration and dose records - MEGA-600 evidence dossier (Issue #88)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m09-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M09.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Medication administration and dose records
* Owner / deployment: Nursing medication / core - wave A
* Minimum lifecycle invariant: due → checked → administered; omitted/refused/held branches; one effect per dose ID
* Non-binding dependency hints for later design: M08 orders, M04 encounters, M10 nursing tasks, M13 pharmacy

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M09-S01 | Medication administration record | route_registered_domain_adapter_missing |
| M09-S02 | Bedside dose verification | route_registered_domain_adapter_missing |
| M09-S03 | Administration recording | route_registered_domain_adapter_missing |
| M09-S04 | Omitted refused or held dose | route_registered_domain_adapter_missing |
| M09-S05 | Administration correction | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| P07 | Medication administration record export |
| DOC-M09-02 | Bedside medication safety check |
| DOC-M09-03 | Missed or refused dose form |
| DOC-M09-04 | Infusion administration record |
| DOC-M09-05 | Controlled medicine witness log |
| DOC-M09-06 | Medication administration correction |
| DOC-M09-07 | Medication side-effect observation |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: medication administration, dose record, administered dose, medication administration record.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: spec_or_record 15, ui_or_catalog_reference 4.
* **Domain-code hits (0)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M09; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| (none) | | |

**Finding:** no dedicated M09 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M09 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #88 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
