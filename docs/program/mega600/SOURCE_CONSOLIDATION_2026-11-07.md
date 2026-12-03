# MEDICURIA MEGA-600 — single source integration, no duplicate clinical code

Date: 2026-11-07. Baseline main `27c36da13967f1bc524527059da53acfc7c98926` (after original PR #100 M01 and PR #102 M02 merged). Consolidation source commit `4225ccee062593c4dc5ad31b3b648dd3e05ec940`.

## Exact original work integrated

Four previously verified source/test PRs are integrated **without replacing the existing source implementations**:

| Module | Original PR | Author's checkpoint claim | Source boundary |
| --- | --- | --- | --- |
| M04 encounters | #103 | 6/30 | Clinical-core real PostgreSQL 18.6 longitudinal tests, additive R002 runtime-authority overlay, Maven CI |
| M05 documentation | #104 | 11/30 | Additional signed-note integration tests and CI, reuses identical R002 and module POM from #103 |
| M06 observations | #105 | 11/30 | Additional vitals/observations PostgreSQL tests and CI, reuses identical R002 and module POM |
| M16 referrals | #106 | 9/30 | Referral concurrency and isolation tests plus evidence register and CI |

Fourteen **source-recovery ONLY** dossiers, associated with human audit Issue #71, were incorporated with their individual checkpoint registers and no new clinical service, DB schema, API endpoint or screen:

| Module | Original PR | Source status | Checkpoint claim |
| --- | --- | --- | --- |
| M07 allergies | #108 | UNKNOWN | 3/30 |
| M08 prescribing | #109 | UNKNOWN | 3/30 |
| M09 medication administration | #110 | UNKNOWN | 3/30 |
| M10 nursing | #111 | UNKNOWN | 3/30 |
| M11 laboratory | #112 | UNKNOWN | 3/30 |
| M12 imaging | #113 | UNKNOWN | 3/30 |
| M13 pharmacy | #114 | UNKNOWN | 3/30 |
| M14 surgery | #115 | UNKNOWN | 3/30 |
| M15 blood bank | #116 | UNKNOWN | 3/30 |
| M17 specialty | #117 | UNKNOWN | 3/30 |
| M18 patient portal | #118 | UNKNOWN | 3/30 |
| M19 billing | #119 | UNKNOWN | 3/30 |
| M20 insurance | #120 | UNKNOWN | 3/30 |
| M36 devices | #121 | UNKNOWN | 3/30 |

Original PRs #100 (M01) and #102 (M02) were merged separately into main using actual successful GitHub Actions before this consolidation.

## Losslessness and branch conflict resolution

The original 18 PRs were based on a common earlier main and had **identical content SHA** for all shared paths: `tests/test_mega600_registers.py`, `services/clinical-core/pom.xml`, `services/clinical-core/.gitignore`, `services/clinical-core/db/runtime-authority/R002__longitudinal_runtime_scope.sql`, `.github/workflows/mega600-registers.yml`, `registers/mega600/recovery-scan.json` and `tools/mega600/recovery_scan.py`.

The consolidation is a **tree-level source replay**, layering exact original Git blob SHA values onto the newest main. All module-specific files are preserved at their original SHA; identical shared files appear only once. Original Claude branches and PRs remain for review/provenance. Source incorporation here does **not** imply that original PR commits themselves became ancestors of main: this change is an explicitly documented content replay.

**Do not merge original stale branches after this PR**; once the single integration commit is merged and its source files are verified on main, original overlapping PRs should be marked *source-integrated via consolidation* and closed with a link to the consolidation PR, without falsely claiming they were individually merged.

## Evidence / acceptance

All checkpoint counts in this document are **Claude author reports**, not newly audited institutional acceptance. The 14 UNKNOWN modules remain UNKNOWN. Issue #71's independent human reviewer approval and module-specific engineering authorization are still mandatory before generating missing clinical source. The M04/M05/M06/M16 PRs contain additional tests and evidence, not a claim all workflows are production ready.

Merge this consolidation **only after all new main-baseline PR CI checks pass** (Java 25/PostgreSQL 18.6, Next/React, registers, OpenAPI/clinical regression), and verify `registers/mega600/M*.json` plus all expected dossier and test files are present in the resulting main tree. Certifications, patient data, live hospital deployment and external provider acknowledgements are out of scope.

Exclusive ownership remains: Claude MEGA-600 clinical modules, integration lead M39/M40/P03 and shared source reconciliation.
