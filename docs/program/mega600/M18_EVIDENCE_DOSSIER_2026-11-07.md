# M18 Patient portal, mobile access and proxy accounts - MEGA-600 evidence dossier (Issue #96)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m18-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M18.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Patient portal, mobile access and proxy accounts
* Owner / deployment: Patient engagement / service - wave A
* Minimum lifecycle invariant: invited → verified → active → suspended/closed; independent proxy authorization
* Non-binding dependency hints for later design: M01, M02, M16, M32 consent, M33 access, M37 notifications

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M18-S01 | Patient home | route_registered_domain_adapter_missing |
| M18-S02 | My health record | route_registered_domain_adapter_missing |
| M18-S03 | Patient appointment booking | route_registered_domain_adapter_missing |
| M18-S04 | Patient appointment detail | route_registered_domain_adapter_missing |
| M18-S05 | Patient messages | route_registered_domain_adapter_missing |
| M18-S06 | Patient message composer | route_registered_domain_adapter_missing |
| M18-S07 | Proxy access management | route_registered_domain_adapter_missing |
| M18-S08 | Patient bills and payments | route_registered_domain_adapter_missing |
| M18-S09 | Patient preferences and correction requests | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| DOC-M18-01 | Patient portal visit summary |
| DOC-M18-02 | Patient health information access request |
| DOC-M18-03 | Proxy caregiver access authorization |
| DOC-M18-04 | Patient appointment reminder copy |
| DOC-M18-05 | Patient self-reported health history |
| DOC-M18-06 | Patient educational instruction record |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: patient portal, proxy account, portal account.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: spec_or_record 8, ui_or_catalog_reference 2.
* **Domain-code hits (0)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M18; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| (none) | | |

**Finding:** no dedicated M18 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M18 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #96 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
