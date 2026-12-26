# Laboratory

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/05-laboratory.md). All modules: [module table](README.md).

## What it is for

Takes laboratory orders straight from the doctor, tracks specimens, records and validates results, and escalates critical values.

## Who uses it

- Laboratory scientists and managers. Doctors order and read. Nurses may take samples.
- Jobs with its pages in their menu: Doctor, Laboratory manager, Laboratory scientist, Nurse, Pharmacist, Specialist doctor, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor orders. The order reaches the laboratory at once.
- An outpatient pays before the sample is taken (`workflowRules.lab.payment_before_collection`, on). Admitted and emergency patients never wait.
- The sample is taken, labelled, received or rejected with a reason.
- One person enters the result and another validates it. A setting for one-person validation exists and is off.
- A critical value alerts at entry and is followed until acknowledged. The doctor who asked is always told. The doctor now responsible and the ward nurses on duty are told too; these two are settings, both on.
- When the last value of an order is validated, the ordering doctor is told once, with a link. For a patient in a bed the ward is told too. A corrected or withdrawn result is told again.
- A failed quality control blocks the analyser until it is solved.
- Paper requests from outside doctors, sent-out tests, registers and stock have their own pages.
- Printed here: specimen label; laboratory report.

## Screens

Main pages:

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

Other pages in the menus: Results, Analyser results, Sent out tests, Patients, Test Catalog, Quality Control, Equipment, Reagents & Inventory, Reports, Team & Tasks, Settings, Laboratory settings.

## Settings

29 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `lab.analyserSecondPerson` | Second person validates an accepted analyser result | on | on a page |
| `lab.criticalEscalationMinutes` | Minutes before an unacknowledged critical result goes to the doctors on duty | `30` | on a page |
| `lab.criticalPhoneAcknowledgement` | Laboratory may record a critical result read back by telephone | on | on a page |
| `lab.emptyResultLinesAllowed` | Result lines may be left empty (at least one line filled) | `1` | on a page |
| `lab.managerMayApproveOwnProposal` | The laboratory manager may approve their own proposal | `1` | on a page |
| `lab.ownResultValidationAllowed` | One person may validate the result they entered | `0` | on a page |
| `lab.paperRequestCallSecondPerson` | Another person must record the call to the doctor of a paper request | `0` | on a page |
| `lab.qcStopOnFail` | Stop patient results when a control fails | on | on a page |
| `lab.resultReleaseRoles` | Who may validate and release results | `SUPERVISOR_AND_TECHNICIANS` | on a page |
| `lab.retireSecondPerson` | A second person approves the retirement of a test or limit | on | on a page |
| `lab.samePersonMayReceive` | The person who collected a sample may receive it in the laboratory | `1` | on a page |
| `lab.settingsVisibleTo` | Who sees the laboratory settings page | `SUPERVISOR_ONLY` | on a page |
| `lab.showControlRunTable` | Show the table of control runs | off | on a page |
| `lab.showEquipmentAdministration` | Show Register analyzer, Maintenance done and Return to service | off | on a page |
| `lab.showSampleTypesTab` | Show the Sample types tab of the test catalogue | off | on a page |
| `lab.statTurnaroundMinutes` | Turnaround target for a STAT sample (minutes) | `60` | on a page |
| `lab.stockRequestsPage` | Which stock request page the laboratory opens | `SHARED` | on a page |
| `lab.urgentTurnaroundMinutes` | Turnaround target for an urgent sample (minutes) | `120` | on a page |
| `m08.manager.mayValidate` | The laboratory manager may validate and release results | `1` | on a page |
| `m11.config.CRITICAL_LIMIT` | Critical limits | none (the hospital enters it) | on a page |
| `m11.config.ESCALATION_TIMER` | Critical result escalation time | none (the hospital enters it) | on a page |
| `m11.config.REFERENCE_INTERVAL` | Reference intervals | none (the hospital enters it) | on a page |
| `m11.config.REJECTION_REASON` | Specimen rejection reasons | none (the hospital enters it) | on a page |
| `m11.config.TEST` | Laboratory tests and panels | none (the hospital enters it) | on a page |
| `m11.reagent_store_categories` | Words that mark a stores item as the laboratory's | `["LAB", "REAGENT", "ANALYS", "TEST KIT", "STRIP", "TUBE",...` | on a page |
| `orderFlow.labAutoAccept` | Laboratory orders accepted automatically | on | on a page |
| `workflowRules.lab.critical_tells_responsible_doctor` | A critical laboratory value is also sent to the doctor now responsible for the patient | on | on a page |
| `workflowRules.lab.critical_tells_ward_nurses` | A critical laboratory value of a patient in a bed is also sent to the ward nurses on duty | on | on a page |
| `workflowRules.lab.payment_before_collection` | A laboratory test is paid before the sample is taken | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 1 file, 94 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (31, in the database of clinical-core, schema `public`): `lab_*`.
- Sends: `lab.notice.results_ready`, `lab.report.amended`, `lab.critical.created` and other notices to M37; `lab.result.verified`, `lab.result.amended` to programmes.
- Receives: payment state asked from M19.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Orders come from the consultation (M05), triage (M03) and the ward.
- Billing (M19) says whether a test is paid. Results go to the chart, the portal (M18) and, as evidence, to the health programmes.
- Analysers would connect through devices (M36).
- Leads this path across modules: laboratory.

## Not built or not proven

- The hospital must enter its normal ranges and critical limits.
- No analyser is connected; results are typed.
- The contract lists all operations but describes no answers.
- None of the 57 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
