# M17 Specialty clinical packages - source recovery and requirements map (refresh, 2026-11-08)

**Status: source UNKNOWN / not implemented. This dossier is NOT module completion.** Scope is forensic recovery and requirements mapping only (Issue #71, ownership register `unknown_insufficient_evidence`, `implementationAuthorization: source_recovery_and_requirements_only_until_independent_review_and_explicit_implementation_authorization`). No code, migration, API, screen, form or printable was created. No specialty clinical workflow, protocol, threshold or scoring rule may be implemented before independent Issue #71 review and explicit authorization.

This refreshes (does not replace) `docs/program/mega600/M17_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M17.json` (baseline 3eb2894, 3 of 30 checkpoints verified). Refreshed against `origin/main` 0769236.

## 1. Requirements (authority)
* Architecture v2.1 line 334: owned records "Specialty clinical packages"; owner Specialty leads / core extensions; wave B; lifecycle invariant registered -> assessed -> treatment/follow-up -> closed; specialty-specific protocols and records. Line 359: eight submodules (obstetrics/gynecology, pediatrics/neonatology, cardiology, dentistry, dermatology, endocrinology/chronic disease, oncology, rehabilitation), each needing its own clinical protocol and acceptance review before activation; autonomous AI clinical decisions excluded.
* UI/UX Master v1.1: 28 screens (4 shared S01-S04 plus 8 packages x 3), personas specialty clinician and specialty nurse, shared orders remain owned by prescribing, laboratory and imaging modules (M17 must not own orders/results).

## 2. What exists on main (all of it, found by git grep and path search)
| Item | Evidence | Nature |
|---|---|---|
| 28 canonical screen specs | `registers/canonical-screens.json` (all `status: specified_baseline`, `code_status: not_implemented`, `tests: []`, `review: pending`) | specification only |
| 28 routes registered to a shared placeholder | `registers/reconciliation/screen-coverage.json`: `/workforce/clinical/M17-Sxx`, `route_registered_domain_adapter_missing`, entry `apps/web/app/workforce/clinical/[screenId]/page.tsx` (with `UnintegratedScreen.tsx`) | unintegrated shell, no domain adapter |
| Module status | `registers/module-status-matrix.json`: specified baseline; designed/implemented/tested/reviewed/accepted all false | register |
| Navigation entry | `packages/ux-core/src/navigation.ts` line 25 `specialties` -> `/workforce/specialties`, modules M14/M16/M17; no page exists under `apps/web/app/workforce/specialties` | nav link to a missing route |
| Safety boundary text | `apps/web/app/ui/catalog/workflows/page.tsx`: M17 must use shared clinical order/result ownership | documentation text in a catalog preview |
| 16 maternity printable specimens tagged `module: M17` | `apps/web/app/ui/printables/catalog-mat.json` HT-MAT-001..016, all `BLANK_SPECIMEN_UNAPPROVED` | blank unapproved specimens; no data binding, not approved templates |
| 23 approved document template IDs DOC-M17-01..23 | `registers/hospital-document-template-catalog-v1.json` | catalog entries (titles/scope), no rendering service |
| Ownership/ordering | `registers/production-completion-ownership-40-v1.json` (owner claude_newest, order 16, stage reserved_after_issue_71_recovery_review); `registers/claude-mega-600-assignment-v1.json`; `registers/reconciliation/module-evidence.json`: 6 path mentions (ux-core 1, web-catalog-preview 5), missingFacets serviceCode, persistence, contract, serviceTests, webSource, ciWorkflow | registers |
| Incidental, not M17 | `services/clinical-core/.../V030SchedulingRecoveryTest.java` uses the string CARDIOLOGY as a clinician-eligibility fixture (scheduling M-module); `catalog-opd.json`/`catalog-spc.json` mention specialty words in OPD/specialist document context | not M17 implementation |

## 3. Forensic history search
* Tracked paths matching m17/specialty/oncology/obstetric/cardiology/dental/dermat/rehab/pediatr: only `docs/program/mega600/M17_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M17.json`.
* `git log --all` commit messages matching m17/specialty: only 32fd311 (the 2026-11-07 dossier, already an ancestor of main). Remote branch with M17 in its name: `work/claude-mega-m17-2026-11-07` (same dossier work). The earlier scan covered 3215 paths across 161 refs plus the baseline archive and quarantined history: 0 path hits, 0 domain-code hits.
* No service, migration, contract, test or CI workflow exists for M17. No prior implementation was found, which is a recorded finding and not proof nothing was built outside this repository.

## 4. Mapping: required vs exists
| Requirement | Exists | Missing |
|---|---|---|
| Episode lifecycle registered -> assessed -> treatment/follow-up -> closed (S01-S04) | spec only | state machine, persistence (RLS, audit, outbox), API, authorization, idempotency, adapter |
| Eight package assessment/treatment/follow-up screens (24) | spec rows only | everything; each needs its own approved clinical protocol and acceptance review first |
| Dentistry odontogram, growth charts, labour chart, ECG refs, oncology cycle prerequisites etc. | template titles only | approved clinical content and rules (owned by M30 clinical content / clinical leads; must not be invented) |
| Shared orders/results boundary | boundary text | integration contracts with M-prescribing, laboratory, imaging, M05, M06 |
| 23 printables | catalog IDs + 16 unapproved blank maternity specimens | approved templates and renderer binding |
| Navigation target `/workforce/specialties` | nav entry | the page |
| Tests, CI, clinical review | none | all |

## 5. Blockers and decisions required (not for this worker)
1. Independent Issue #71 reviewer decision on source status, then explicit module-specific implementation authorization.
2. Per-package clinical protocol sources and clinical sign-off (obstetrics, pediatrics, cardiology, dentistry, dermatology, endocrinology, oncology, rehabilitation); oncology and neonatal content are high risk.
3. Dependency contracts: M05, M06, M30, order/result owners.
4. Decision on the dangling `/workforce/specialties` navigation route.

Module M17 remains: specified, not designed, not implemented, not tested, not reviewed, not accepted.
