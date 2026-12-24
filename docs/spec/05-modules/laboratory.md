# Laboratory

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Normal ranges and critical limits are entered by the hospital. How the work goes, step by step: [workflow page](../../workflows/05-laboratory.md). All modules: [module table](README.md).

## Purpose

Takes laboratory orders straight from the doctor, tracks specimens, records and validates results, and escalates critical values.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Laboratory manager, Laboratory scientist.
- Users named in the source architecture: Laboratory staff; verifier; ordering clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Laboratory orders | `/workforce/laboratory/laboratory-orders` | Patient, tests, priority, specimen requirements and order status | Open laboratory request |
| Laboratory request | `/workforce/laboratory/laboratory-request` | Tests, indication, collection constraints, ordering clinician and priority | Submit laboratory request |
| Specimen collection | `/workforce/laboratory/specimen-collection` | Patient verification, specimen ID, type, container, collector and collection time | Confirm collection and print label |
| Specimen receipt and rejection | `/workforce/laboratory/specimen-receipt-and-rejection` | Specimen ID, condition, transport time, acceptance or rejection reason | Record receipt decision |
| Laboratory bench worklist | `/workforce/laboratory/laboratory-bench-worklist` | Accepted specimens, tests, analyzer, processing and quality flags | Open result entry |
| Result entry | `/workforce/laboratory/result-entry` | Analyte, value, unit, reference interval, method, flags and source | Submit for verification |
| Result verification and release | `/workforce/laboratory/result-verification-and-release` | Results, specimen provenance, quality checks, delta flags and verifier | Verify and release report |
| Critical result acknowledgement | `/workforce/laboratory/critical-result-acknowledgement` | Critical finding, recipient, notification attempts, acknowledgement and escalation | Record clinical acknowledgement |
| Laboratory report and amendment | `/workforce/laboratory/laboratory-report-and-amendment` | Released report, signature, corrected results and amendment lineage | Create report amendment |

## Main workflows

- Life cycle: requested → accepted → collected → received → processed → verified; reject/recollect/amend branches.
- Order, accept, collect, receive, process, verify and release; rejected specimens require explicit recollection; critical results require acknowledgement tracking.
- Owner, 10 December: a laboratory order reaches the laboratory queue directly from the doctor's order.
- Critical results are phoned with read-back and tracked until acknowledged.
- Cross-module journey led from here: Laboratory.
- Printed output owned here: specimen label; laboratory report.

## Settings

Made from the settings register on 23 December 2026 (27 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `lab.analyserSecondPerson` | Second person validates an accepted analyser result | On | Yes |
| `lab.criticalEscalationMinutes` | Minutes before an unacknowledged critical result goes to the doctors on duty | `30` | Yes |
| `lab.criticalPhoneAcknowledgement` | Laboratory may record a critical result read back by telephone | On | Yes |
| `lab.emptyResultLinesAllowed` | Result lines may be left empty (at least one line filled) | `1` | Yes |
| `lab.managerMayApproveOwnProposal` | The laboratory manager may approve their own proposal | `1` | Yes |
| `lab.ownResultValidationAllowed` | One person may validate the result they entered | `0` | Yes |
| `lab.paperRequestCallSecondPerson` | Another person must record the call to the doctor of a paper request | `0` | Yes |
| `lab.qcStopOnFail` | Stop patient results when a control fails | On | Yes |
| `lab.resultReleaseRoles` | Who may validate and release results | `SUPERVISOR_AND_TECHNICIANS` | Yes |
| `lab.retireSecondPerson` | A second person approves the retirement of a test or limit | On | Yes |
| `lab.samePersonMayReceive` | The person who collected a sample may receive it in the laboratory | `1` | Yes |
| `lab.settingsVisibleTo` | Who sees the laboratory settings page | `SUPERVISOR_ONLY` | Yes |
| `lab.showControlRunTable` | Show the table of control runs | Off | Yes |
| `lab.showEquipmentAdministration` | Show Register analyzer, Maintenance done and Return to service | Off | Yes |
| `lab.showSampleTypesTab` | Show the Sample types tab of the test catalogue | Off | Yes |
| `lab.statTurnaroundMinutes` | Turnaround target for a STAT sample (minutes) | `60` | Yes |
| `lab.stockRequestsPage` | Which stock request page the laboratory opens | `SHARED` | Yes |
| `lab.urgentTurnaroundMinutes` | Turnaround target for an urgent sample (minutes) | `120` | Yes |
| `m08.manager.mayValidate` | The laboratory manager may validate and release results | `1` | Yes |
| `m11.config.CRITICAL_LIMIT` | Critical limits | none (entered by the hospital) | Yes |
| `m11.config.ESCALATION_TIMER` | Critical result escalation time | none (entered by the hospital) | Yes |
| `m11.config.REFERENCE_INTERVAL` | Reference intervals | none (entered by the hospital) | Yes |
| `m11.config.REJECTION_REASON` | Specimen rejection reasons | none (entered by the hospital) | Yes |
| `m11.config.TEST` | Laboratory tests and panels | none (entered by the hospital) | Yes |
| `m11.reagent_store_categories` | Words that mark a stores item as the laboratory's | `["LAB", "REAGENT", "ANALYS", "TEST KIT", "STRIP", "TUBE",...` | Yes |
| `orderFlow.labAutoAccept` | Laboratory orders accepted automatically | On | Yes |
| `workflowRules.lab.payment_before_collection` | A laboratory test is paid before the sample is taken | On | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A laboratory result is validated before release | `workflowRules.lab.results_need_verification` | On | hardcoded | ISO 15189 practice. |
| The validator differs from the person who entered the result | `workflowRules.lab.verifier_differs_from_enterer` | Off | hardcoded | Small laboratories; a qualified scientist may validate own results. |
| The bench receiver differs from the specimen collector | `workflowRules.lab.receiver_differs_from_collector` | Off | hardcoded | Staff who collect and run tests are blocked otherwise. |
| The validator needs a laboratory validator grant | `workflowRules.lab.verifier_needs_registry_grant` | On (installation grants it to the laboratory manager) | hardcoded | Qualification stays; an empty registry blocks every validation. |
| Critical result phoned with read-back | `workflowRules.lab.critical_read_back` | On | hardcoded | Joint Commission critical-results practice. Protects patients. |
| Laboratory orders accepted automatically | `orderFlow.labAutoAccept` | On | already a setting | Owner: orders reach the lab directly (10 Dec). |

Refuses until configured (installation must supply a value):

- No panel definitions; empty validator registry. The installation supplies: test catalogue loaded at installation; validator grant for the laboratory manager.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Missed critical result.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 1 file, 93 operations, 0 with a described answer.
- Acceptance: 0 of 57 items in `registers/acceptance/modules/laboratory.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- Test catalogue and critical limits need laboratory manager approval (Issue #71 input).
- Nobody validates a result they entered unless the hospital allows it (`lab.ownResultValidationAllowed`, off by default). A laboratory with one person on duty needs this setting.
- The alert relay to notifications must be confirmed.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M11 |
| File stem | laboratory |
| Issue #71 gate | `MEDICURIA_M11_ENABLED` and `MEDICURIA_M11_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m11-laboratory-v1.json` |
| Screens | M11-S01, M11-S02, M11-S03, M11-S04, M11-S05, M11-S06, M11-S07, M11-S08, M11-S09 |
| Requirement IDs (`registers/acceptance/specifications/laboratory.json`) | M11-SPEC-LIFECYCLE, M11-UX-PERSONAS, M11-UX-WORKFLOW, M11-S01-FIELDS, M11-S01-ACTION, M11-S02-FIELDS, M11-S02-ACTION, M11-S03-FIELDS, M11-S03-ACTION, M11-S04-FIELDS, M11-S04-ACTION, M11-S05-FIELDS, M11-S05-ACTION, M11-S06-FIELDS, M11-S06-ACTION, M11-S07-FIELDS, M11-S07-ACTION, M11-S08-FIELDS, M11-S08-ACTION, M11-S09-FIELDS, M11-S09-ACTION, M11-FLOW-W03, M11-PRINT-P03, M11-PRINT-P04, M11-SAFETY-H05, M11-UX01, M11-UX02, M11-UX03, M11-UX04, M11-UX05, M11-UX06, M11-UX07, M11-UX08, M11-UX09, M11-UX10, M11-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T17, PLATFORM-W03, PLATFORM-P03, PLATFORM-P04, PLATFORM-H05 |
| Other acceptance items (`registers/acceptance/modules/laboratory.json`) | M11-LIFECYCLE, M11-GATE-FUNCTIONAL, M11-GATE-API, M11-GATE-DATABASE, M11-GATE-WEB, M11-GATE-NATIVE, M11-GATE-SECURITY, M11-GATE-RELIABILITY, M11-GATE-INTEGRATION, M11-GATE-REPORTS, M11-GATE-OPERATIONS, M11-GATE-CLINICAL |
