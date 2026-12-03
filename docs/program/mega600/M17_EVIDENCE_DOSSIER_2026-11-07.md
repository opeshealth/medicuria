# M17 Specialty clinical packages - MEGA-600 evidence dossier (Issue #95)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m17-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M17.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Specialty clinical packages
* Owner / deployment: Specialty leads / core extensions - wave B
* Minimum lifecycle invariant: registered → assessed → treatment/follow-up → closed; specialty-specific protocols and records
* Non-binding dependency hints for later design: M05 documentation, M06 observations, M30 clinical content

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M17-S01 | Specialty service worklist | route_registered_domain_adapter_missing |
| M17-S02 | Specialty episode enrolment | route_registered_domain_adapter_missing |
| M17-S03 | Specialty longitudinal overview | route_registered_domain_adapter_missing |
| M17-S04 | Specialty outcome and closure | route_registered_domain_adapter_missing |
| M17-P01-S01 | Obstetrics and gynecology assessment | route_registered_domain_adapter_missing |
| M17-P01-S02 | Obstetrics and gynecology treatment record | route_registered_domain_adapter_missing |
| M17-P01-S03 | Obstetrics and gynecology follow-up | route_registered_domain_adapter_missing |
| M17-P02-S01 | Pediatrics and neonatology assessment | route_registered_domain_adapter_missing |
| M17-P02-S02 | Pediatrics and neonatology treatment record | route_registered_domain_adapter_missing |
| M17-P02-S03 | Pediatrics and neonatology follow-up | route_registered_domain_adapter_missing |
| M17-P03-S01 | Cardiology assessment | route_registered_domain_adapter_missing |
| M17-P03-S02 | Cardiology treatment record | route_registered_domain_adapter_missing |
| M17-P03-S03 | Cardiology follow-up | route_registered_domain_adapter_missing |
| M17-P04-S01 | Dentistry assessment | route_registered_domain_adapter_missing |
| M17-P04-S02 | Dentistry treatment record | route_registered_domain_adapter_missing |
| M17-P04-S03 | Dentistry follow-up | route_registered_domain_adapter_missing |
| M17-P05-S01 | Dermatology assessment | route_registered_domain_adapter_missing |
| M17-P05-S02 | Dermatology treatment record | route_registered_domain_adapter_missing |
| M17-P05-S03 | Dermatology follow-up | route_registered_domain_adapter_missing |
| M17-P06-S01 | Endocrinology and chronic disease assessment | route_registered_domain_adapter_missing |
| M17-P06-S02 | Endocrinology and chronic disease treatment record | route_registered_domain_adapter_missing |
| M17-P06-S03 | Endocrinology and chronic disease follow-up | route_registered_domain_adapter_missing |
| M17-P07-S01 | Oncology assessment | route_registered_domain_adapter_missing |
| M17-P07-S02 | Oncology treatment record | route_registered_domain_adapter_missing |
| M17-P07-S03 | Oncology follow-up | route_registered_domain_adapter_missing |
| M17-P08-S01 | Rehabilitation assessment | route_registered_domain_adapter_missing |
| M17-P08-S02 | Rehabilitation treatment record | route_registered_domain_adapter_missing |
| M17-P08-S03 | Rehabilitation follow-up | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| DOC-M17-01 | Specialty enrollment and pathway assignment |
| DOC-M17-02 | Obstetric antenatal assessment |
| DOC-M17-03 | Obstetric labour progress chart |
| DOC-M17-04 | Birth and delivery record |
| DOC-M17-05 | Postnatal maternal review |
| DOC-M17-06 | Neonatal birth and transition record |
| DOC-M17-07 | Pediatric assessment and growth record |
| DOC-M17-08 | Pediatric immunization record review |
| DOC-M17-09 | Cardiology consultation and ECG summary |
| DOC-M17-10 | Cardiac monitoring and follow-up plan |
| DOC-M17-11 | Dental odontogram and oral examination |
| DOC-M17-12 | Dental procedure and materials record |
| DOC-M17-13 | Dermatology lesion assessment |
| DOC-M17-14 | Dermatology procedure and specimen |
| DOC-M17-15 | Chronic disease review and education |
| DOC-M17-16 | Diabetes monitoring and foot assessment |
| DOC-M17-17 | Oncology multidisciplinary review |
| DOC-M17-18 | Oncology cycle prerequisite checklist |
| DOC-M17-19 | Oncology therapy administration record |
| DOC-M17-20 | Oncology toxicity and response assessment |
| DOC-M17-21 | Rehabilitation functional assessment |
| DOC-M17-22 | Rehabilitation session treatment note |
| DOC-M17-23 | Rehabilitation progress and discharge goals |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: specialty package, oncology, dialysis, specialty clinical.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: spec_or_record 13, ui_or_catalog_reference 1.
* **Domain-code hits (0)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M17; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| (none) | | |

**Finding:** no dedicated M17 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M17 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #95 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
