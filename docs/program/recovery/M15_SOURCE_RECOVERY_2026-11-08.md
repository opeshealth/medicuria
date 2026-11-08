# M15 Blood bank and transfusion - source recovery and requirements map (refresh, 2026-11-08)

**Status: source UNKNOWN / not implemented. This dossier is NOT module completion.** Scope is forensic recovery and requirements mapping only (Issue #71; ownership register `unknown_insufficient_evidence`, `implementationAuthorization: source_recovery_and_requirements_only_until_independent_review_and_explicit_implementation_authorization`). No code, migration, API, screen, form or printable was created. No blood-bank or transfusion logic (compatibility rules, ABO/Rh matching, screening criteria, expiry or storage rules, issue/return rules, reaction handling) may be implemented before independent Issue #71 review and explicit authorization; none may be invented.

This refreshes (does not replace) `docs/program/mega600/M15_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M15.json` (baseline 3eb2894, 3 of 30 checkpoints verified). Refreshed against `origin/main` eb4f99a.

## 1. Requirements (authority)
* Architecture v2.1 line 332: owned records "Blood bank and transfusion"; owner Transfusion service plus bedside core interface; wave B; lifecycle invariant collected/received -> screened -> available -> reserved -> issued -> administered/returned/discarded, with patient/unit traceability.
* UI/UX Master v1.1 (M15 section, line 700): personas blood bank staff and authorized transfusion clinician; 6 screens; workflow "register unit, screen, inventory, crossmatch, reserve and issue; bedside identity and unit checks precede administration; reactions trigger escalation". Workflow W11 (line 1115): M15-S02 -> S01 -> S03 -> S04 -> S05 -> S06; compatibility or identity mismatch blocks; reaction record escalates; a returned unit requires review.
* Screens: S01 Blood unit inventory (L), S02 Blood unit intake and screening (F), S03 Compatibility and reservation (X), S04 Blood unit issue and return (F), S05 Bedside transfusion verification (X), S06 Transfusion monitoring and reaction (F). Integration partner in the screen-count table: M35.

## 2. What exists on main
| Item | Evidence | Nature |
|---|---|---|
| 6 canonical screen specs | `registers/canonical-screens.json` (specified_baseline, not_implemented) | spec only |
| 6 routes on the shared placeholder | `registers/reconciliation/screen-coverage.json`: `route_registered_domain_adapter_missing` via `apps/web/app/workforce/clinical/[screenId]/page.tsx` | unintegrated shell |
| Module status | `registers/module-status-matrix.json`: specified baseline; designed/implemented/tested/reviewed/accepted all false | register |
| 11 blank printable specimens tagged M15 | `apps/web/app/ui/printables/catalog-blo.json`: P14 and HT-BLO-002..011, all `BLANK_SPECIMEN_UNAPPROVED`; added by commit 38dd9ff (in main); `tests/print_catalog_contracts.test.mjs` asserts P14 kind "transfusion" | blank unapproved specimens; no data binding, not approved clinical templates |
| 7 DOC-M15 template catalog entries | `registers/hospital-document-template-catalog-v1.json` (DOC-M15-01..03, 05..08; the 2026-11-07 dossier listed P14 in place of -04) | catalog entries, no renderer |
| Navigation | `packages/ux-core/src/navigation.ts` line 23: `diagnostics` -> `/workforce/diagnostics` lists M11, M12, M15, M36; no page exists under `apps/web/app/workforce/diagnostics` | nav link to a missing route |
| Safety boundary text | `apps/web/app/ui/catalog/workflows/page.tsx`: transfusion mismatch cannot be replaced with UI-only state changes | documentation text |
| Ownership | `registers/production-completion-ownership-40-v1.json` (execution order 15, sourcePaths empty); `registers/reconciliation/module-evidence.json` and `MODULE_EVIDENCE_MATRIX.md`: no source attributed, missing serviceCode, persistence, contract, serviceTests, webSource, ciWorkflow | registers |
| Incidental, not M15 implementation | the word "transfusion" in `document-runtime.mjs`, `print-profiles.ts`, `PrintablePreview.tsx`, `catalog-con.json`, `catalog-sur.json` (consent/surgery printable context), `screen-contract.mjs` ("Transfusion record" label), `tests/hospital_documents_contract.test.mjs` | printable/UI references only |

## 3. Forensic history search (refreshed)
* Tracked paths matching m15/blood/transfus/crossmatch/hemovig: `docs/program/mega600/M15_EVIDENCE_DOSSIER_2026-11-07.md`, `registers/mega600/M15.json`, `apps/web/app/ui/printables/catalog-blo.json` (the printable specimens above; new since the prior dossier's 3eb2894 baseline).
* `git log --all` messages matching m15/blood: 9224eb2 (the 2026-11-07 dossier, ancestor of main) and 38dd9ff (printable specimens, in main). Remote branch with M15 in its name: `work/claude-mega-m15-2026-11-07`, same dossier work.
* The prior scan (3215 paths ever existing on 161 refs, baseline archive, quarantined history) found 0 domain-code hits. I did not re-run the full multi-ref scanner; the post-baseline delta was checked by the greps above. No service, migration, contract, test or CI workflow exists for M15. This is a recorded finding, not proof nothing was built outside this repository.

## 4. Mapping: required vs exists
| Requirement | Exists | Missing |
|---|---|---|
| Unit lifecycle collected/received -> ... -> administered/returned/discarded with patient/unit traceability | spec only | state machine, persistence (FORCE RLS, audit, outbox), API, authorization, idempotency, adapter |
| S01-S06 screens | spec rows, placeholder routes | all domain screens and adapters |
| Compatibility, screening, expiry/storage, issue/return and reaction rules | none | approved transfusion-service policies and clinical sign-off; must be configurable, versioned, reviewed policy, never invented |
| Bedside verification (S05) | boundary text only | two-person check design, device/scanner integration, mismatch hard stop |
| 8 printables | 11 blank unapproved specimens, 7 catalog IDs | approved templates, renderer binding |
| Nav target `/workforce/diagnostics` | nav entry | the page |
| Tests, CI, clinical review | none | all |

## 5. Out-of-scope dependencies (noted only)
Transfusion safety depends on M11 laboratory (grouping/antibody results and samples), M09 and M10 (orders, administration and monitoring contexts), M13 pharmacy (non-binding hint in the prior dossier), M01 identity, M04, and M35 interoperability. None was analysed or changed here.

## 6. Blockers and decisions required (not for this worker)
1. Independent Issue #71 reviewer decision on source status, then explicit module-specific implementation authorization.
2. Transfusion service clinical and regulatory policy sources and sign-off (high-risk module).
3. Dependency contracts with M11/M09/M10/M01 and device/scanner interface decisions.
4. Decision on the dangling `/workforce/diagnostics` route and on whether the unapproved HT-BLO specimens stay in the catalog.

Module M15 remains: specified, not designed, not implemented, not tested, not reviewed, not accepted.
