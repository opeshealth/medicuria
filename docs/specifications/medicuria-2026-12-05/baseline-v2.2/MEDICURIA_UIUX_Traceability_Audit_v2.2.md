# MEDICURIA v2.2 — traceability and acceptance-readiness audit

Source: `4419935bc432a38b8b888588b6ad5e2b2c35d56c`; prior v2.1 `7b3ca7b5a987b4aa05ed371b712de7d4029b5a86`. Actual v2.1 Markdown and JSON were opened and compared. Scope unchanged; 1 new synthetic HA commit. No repository modifications or clinical/HA tests.

| Metric | Result |
| --- | --- |
| canonical_modules | 40 |
| canonical_screens | 261 |
| candidate_roles | 61 |
| workflow_maps | 64 |
| canonical_workflow_maps | 56 |
| supplemental_workflow_maps | 8 |
| direct_workflow_orphans_before | 60 |
| direct_workflow_orphans_after | 0 |
| supplemental_role_orphans_before | 19 |
| supplemental_role_orphans_after | 0 |
| supplemental_workflow_orphans_after | 0 |
| navigation_groups | 438 |
| explicit_conditional_branches | 38 |
| screen_test_cases | 1044 |
| role_test_cases | 244 |
| workflow_test_cases | 192 |
| branch_test_cases | 38 |
| total_planned_scenarios | 1518 |
| executed_runtime_scenarios | 0 |
| dark_theme_calculated_pairs | 30 |
| dark_theme_calculated_passes | 30 |
| findings | 26 |
| priority_counts | {'P0': 18, 'P1': 8} |
| formal_accepted_screens | 0 |
| formal_accepted_roles | 0 |

## New findings and design corrections

| ID | Priority | Finding | Design correction | Open verification |
| --- | --- | --- | --- | --- |
| RA21 | P0 | 60 canonical screens had no direct workflow reference, including 24 specialty screens. | Add explicit conditional branches and named lifecycle workflows; every screen has a direct testable path. | No orphan screen; each branch has a purpose and scenario test. |
| RA22 | P0 | All 52 workflow maps used one identical test contract. | Author nominal/negative scenarios per workflow and independent isolation/reconciliation test; add screen and role cases. | Every workflow has distinct domain scenarios, evidence remains NOT_RUN until executed. |
| RA23 | P1 | 19 supplemental IDs were not in any role mapping; 18 wizard stages and AUX-14 reference catalog. | Add complete contextual SEDM wizard, separate reference-only catalog, structured role navigation groups and shell resolution. | No unmapped supplemental ID; patient G-S concepts never workforce URLs. |
| RA24 | P1 | Markdown proposed dark palette but structured JSON said dark mode not designed. | Use identical preview-only dark tokens in both; explicit nav/heading/destructive variants and calculated contrast. | Exact same tokens; all selected pairs meet threshold; no claim of rendered accessibility. |
| RA25 | P0 | Latest commit adds opt-in synthetic Patroni/etcd/HAProxy topology on one host; source policy explicitly denies site qualification from lab topology. | Add W56, evidence-gated HA admin panels and independent approved site policy; do not represent synthetic topology as hospital readiness. | Missing quorum, stale replica, missing positive fence, unknown outcome and unreconciled external effect block site promotion/reopen. |
| RA26 | P0 | Prior screen/role contracts had acceptance prose but no stable executable-test tracking identifiers. | Add four planned scenario cases per screen and per role, linked to workflow branches and acceptance gates. | No evidence fabricated; source contract, test command, environment, reviewer and actual result required. |

## Formerly unlinked canonical screens

| ID | Name | New direct workflow links |
| --- | --- | --- |
| G-S01 | Sign in | W46 |
| G-S02 | MFA and account recovery | W46 |
| G-S06 | Personal settings and accessibility | W47 |
| G-S08 | Access denied and access request | W46 |
| G-S09 | Emergency access request | W48 |
| G-S11 | Help and support | W46 |
| G-S12 | Not found or retired feature | W46 |
| M01-S02 | New patient registration | W01 |
| M02-S04 | Waitlist and rescheduling | W02 |
| M05-S03 | Diagnosis and problem list | W52 |
| M05-S05 | Signed note and amendments | W52 |
| M06-S02 | Observation verification queue | W49 |
| M06-S03 | Observation verification | W49 |
| M06-S04 | Longitudinal measurements | W49 |
| M06-S05 | Observation correction | W49 |
| M07-S01 | Allergy summary | W50 |
| M07-S02 | Allergy entry | W50 |
| M07-S03 | Allergy reconciliation | W50 |
| M07-S04 | Allergy detail and history | W50 |
| M07-S05 | Allergy status correction | W50 |
| M08-S01 | Medication worklist | W05 |
| M08-S05 | Medication order detail | W05 |
| M09-S05 | Administration correction | W05 |
| M12-S01 | Imaging requests | W04 |
| M13-S06 | Medication stock and expiry | W51 |
| M13-S07 | Medication receipt return and adjustment | W51 |
| M16-S01 | Referral worklist | W08 |
| M17-P01-S01 | Obstetrics and gynecology assessment | W33 |
| M17-P01-S02 | Obstetrics and gynecology treatment record | W33 |
| M17-P01-S03 | Obstetrics and gynecology follow-up | W33 |
| M17-P02-S01 | Pediatrics and neonatology assessment | W33 |
| M17-P02-S02 | Pediatrics and neonatology treatment record | W33 |
| M17-P02-S03 | Pediatrics and neonatology follow-up | W33 |
| M17-P03-S01 | Cardiology assessment | W33 |
| M17-P03-S02 | Cardiology treatment record | W33 |
| M17-P03-S03 | Cardiology follow-up | W33 |
| M17-P04-S01 | Dentistry assessment | W33 |
| M17-P04-S02 | Dentistry treatment record | W33 |
| M17-P04-S03 | Dentistry follow-up | W33 |
| M17-P05-S01 | Dermatology assessment | W33 |
| M17-P05-S02 | Dermatology treatment record | W33 |
| M17-P05-S03 | Dermatology follow-up | W33 |
| M17-P06-S01 | Endocrinology and chronic disease assessment | W33 |
| M17-P06-S02 | Endocrinology and chronic disease treatment record | W33 |
| M17-P06-S03 | Endocrinology and chronic disease follow-up | W33 |
| M17-P07-S01 | Oncology assessment | W33 |
| M17-P07-S02 | Oncology treatment record | W33 |
| M17-P07-S03 | Oncology follow-up | W33 |
| M17-P08-S01 | Rehabilitation assessment | W33 |
| M17-P08-S02 | Rehabilitation treatment record | W33 |
| M17-P08-S03 | Rehabilitation follow-up | W33 |
| M18-S04 | Patient appointment detail | W09 |
| M18-S06 | Patient message composer | W09 |
| M21-S06 | Supplier directory and qualification | W16 |
| M22-S01 | Stores inventory | W16 |
| M22-S04 | Stock transfer and return | W16 |
| M32-S05 | Privacy requests and incidents | W53 |
| M35-S02 | Developer API catalogue | W54 |
| M36-S05 | Gateway diagnostics | W54 |
| M40-S06 | Operational telemetry explorer | W55 |

## Previously unmapped supplemental surfaces

| ID | Candidate role links |
| --- | --- |
| AUX-14 | R47 |
| SEDM-W-acceptance | R48 |
| SEDM-W-backups | R48 |
| SEDM-W-database | R48 |
| SEDM-W-discovery | R48 |
| SEDM-W-execute | R48 |
| SEDM-W-ha | R48 |
| SEDM-W-health | R48 |
| SEDM-W-hospital | R48 |
| SEDM-W-identity | R48 |
| SEDM-W-keys | R48 |
| SEDM-W-modules | R48 |
| SEDM-W-network | R48 |
| SEDM-W-nodes | R48 |
| SEDM-W-profile | R48 |
| SEDM-W-storage | R48 |
| SEDM-W-summary | R48 |
| SEDM-W-synthetic | R48 |
| SEDM-W-welcome | R48 |

## Module coverage

| Module | Screens | Directly linked | Planned screen cases | Clinical/runtime gate |
| --- | --- | --- | --- | --- |
| SHARED | 12 | 12 | 48 | OPEN / NOT_RUN |
| M01 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M02 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M03 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M04 | 7 | 7 | 28 | OPEN / NOT_RUN |
| M05 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M06 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M07 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M08 | 7 | 7 | 28 | OPEN / NOT_RUN |
| M09 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M10 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M11 | 9 | 9 | 36 | OPEN / NOT_RUN |
| M12 | 7 | 7 | 28 | OPEN / NOT_RUN |
| M13 | 7 | 7 | 28 | OPEN / NOT_RUN |
| M14 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M15 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M16 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M17 | 28 | 28 | 112 | OPEN / NOT_RUN |
| M18 | 9 | 9 | 36 | OPEN / NOT_RUN |
| M19 | 7 | 7 | 28 | OPEN / NOT_RUN |
| M20 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M21 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M22 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M23 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M24 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M25 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M26 | 4 | 4 | 16 | OPEN / NOT_RUN |
| M27 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M28 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M29 | 4 | 4 | 16 | OPEN / NOT_RUN |
| M30 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M31 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M32 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M33 | 7 | 7 | 28 | OPEN / NOT_RUN |
| M34 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M35 | 6 | 6 | 24 | OPEN / NOT_RUN |
| M36 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M37 | 4 | 4 | 16 | OPEN / NOT_RUN |
| M38 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M39 | 5 | 5 | 20 | OPEN / NOT_RUN |
| M40 | 6 | 6 | 24 | OPEN / NOT_RUN |

## Outstanding gates

- Current authenticated live render and full role/action/field permission tests
- All per-screen API/field schemas and real bindings
- All workflow runtime/clinical/business acceptance
- Clinical policy/acuity gap, qualified terminology and clinical rules
- Exact print fields, translation/issuance, qualified devices/media
- Dark theme and native/AT/zoom verification
- Independent release authority; no code or grants changed
- Site HA/provider qualification, actual fencing, measured RPO/RTO, single-writer proof and independent recovery acceptance
- All v2.2 scenario tests NOT_RUN; actual owner endpoints, required fields, schema and action-level authority still require implementation evidence
- Exact printable field and rendition binding, all translated labels and issuance policy remain unverified; registry coverage is not accepted document design

No gap-free or production-ready certification. Findings fixed at design-contract and reference-integrity level only.
