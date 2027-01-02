# Laboratory

**Stage: 3 Checked.** Laboratory staff can take a doctor's order, check that it is paid, take and receive the sample, enter the result, have it validated by a second person and release a printed report that the doctor sees.
**Next step to the following stage:** the laboratory manager enters the hospital's tests, normal ranges and critical limits, then one scientist and one colleague take a real order from sample to printed report without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no. It opens second, when those four places have worked for a full day.

Runs only when its two installation values are set (see [quality and release](../06-quality-and-release.md)). Step by step: [workflow page](../../workflows/05-laboratory.md). All modules: [module table](README.md).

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
- A failed quality control blocks the analyser until the latest control of every level in use passes; the database refuses anything else (clinical V1691). A level or control lot that is no longer used stops counting once a laboratory supervisor retires it with a reason. **Written 2 January 2027, not checked.**
- The answer of an outside laboratory is attached to the record by another person than the one who typed it, by the same setting as our own results (`lab.ownResultValidationAllowed`, off; clinical V1695). **Written 2 January 2027, not checked.**
- A result typed by hand (no analyser named) for a test that the analyser with the failed control runs follows the hospital’s choice `lab.manualEntryWhenQcFailed`: allowed, allowed with a written reason and another person for the validation (default), or refused. The reason is kept with the result and the validator reads it. **Written on 2 January 2027, not yet checked on the demo; its tests with a real database pass (2 January 2027).**
- The daily register is printed from the Reports page, by day of release or by day of reception of the sample (written, not checked).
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

31 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `lab.analyserSecondPerson` | Second person validates an accepted analyser result | on | on a page |
| `lab.criticalEscalationMinutes` | Minutes before an unacknowledged critical result goes to the doctors on duty | `30` | on a page |
| `lab.criticalPhoneAcknowledgement` | Laboratory may record a critical result read back by telephone | on | on a page |
| `lab.emptyResultLinesAllowed` | Result lines may be left empty (at least one line filled) | `1` | on a page |
| `lab.manualEntryWhenQcFailed` | A result typed by hand while the control of its analyser has failed: allowed, with a reason and a second person, or refused | with a reason and a second person | on a page |
| `lab.managerMayApproveOwnProposal` | The laboratory manager may approve their own proposal | `1` | on a page |
| `lab.outsideLabSecondPerson` | Another person must approve an outside laboratory | `1` | on a page |
| `lab.ownResultValidationAllowed` | One person may validate the result they entered | `0` | on a page |
| `lab.paperRequestCallSecondPerson` | Another person must record the call to the doctor of a paper request | `0` | on a page |
| `lab.qcStopOnFail` | Stop patient results when a control fails | on | on a page |
| `lab.resultReleaseRoles` | Who may validate and release results | `SUPERVISOR_AND_TECHNICIANS` | on a page |
| `lab.retireSecondPerson` | A second person approves the retirement of a test or limit | on | on a page |
| `lab.samePersonMayReceive` | The person who collected a sample may receive it in the laboratory | `1` | on a page |
| `lab.settingsVisibleTo` | Who sees the laboratory settings page | `SUPERVISOR_ONLY` | on a page |
| `lab.validatorJobs` | Jobs that may validate and release results, picked from the hospital’s own jobs | none picked: by rights | on a page |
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

- Service: clinical-core. Contract: 1 file, 95 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (31, in the database of clinical-core, schema `public`): `lab_*`.
- Sends: `lab.notice.results_ready`, `lab.report.amended`, `lab.critical.created` and other notices to M37; `lab.result.verified`, `lab.result.amended` to programmes.
- Receives: payment state asked from M19.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Orders come from the consultation (M05), triage (M03) and the ward.
- Billing (M19) says whether a test is paid. Results go to the chart, the portal (M18) and, as evidence, to the health programmes.
- Analysers would connect through devices (M36).

## Done when

- [ ] A laboratory scientist finds a doctor's order in Samples, takes the sample, prints the label and receives the sample, without help.
- [ ] The result is entered by one person and validated by another. The person who entered it is refused when they try to validate it.
- [ ] The laboratory report is printed on the hospital's printer with the right hospital name, patient, units and normal ranges.
- [ ] The doctor who ordered gets the message and opens the released result in the patient's record.
- [ ] An unpaid outpatient is stopped before the sample is taken. After payment at the cashier the same order goes on. An emergency patient is never stopped.
- [ ] A value beyond the hospital's critical limit reaches the doctor at once, and the read-back by telephone is recorded.
- [ ] A receptionist who opens the address of result entry is refused.
- [ ] The same work is done once in French. On a phone, a sample is received and a critical call is recorded.

## Not built or not proven

- The hospital must enter its tests, normal ranges and critical limits. **Without a critical limit no alert comes by itself:** the person who validates or releases reads so beside the value, marks it as critical and telephones. A value outside its normal range is always marked; a number without a normal range says so.
- No analyser is connected; results are typed.
- Quality control by level (V1691) and the second person for outside results (V1695) are written, not yet run with a real database.
- Standard critical limits (V1693, written 2 January 2027, not checked). On Tests, tab Critical limits, the page offers standard limits for the hospital's own blood tests, marked “Standard values, to be confirmed by the head of laboratory”. **They raise no alert until they are sent for approval and approved like any other limit.** A line where the hospital entered a limit, now or before, is never offered. Only tests with an approved normal range are offered, because the unit comes from there. The values are in `services/clinical-core/src/main/resources/laboratory/standard-critical-limits.json`, each with its source:
  - The Royal College of Pathologists, *Best practice recommendations: The communication of critical and unexpected pathology results* (G158), version 2, 2026, <https://www.rcpath.org/asset/BB86B370-1545-4C5A-B5826A2C431934F5/>: adults for sodium, potassium, urea, creatinine, glucose, adjusted calcium, magnesium, phosphate, bicarbonate, haemoglobin, neutrophils, lymphocytes and platelets; children under 16 for sodium, urea, creatinine and glucose; bilirubin of the newborn (the source asks each hospital to agree its own).
  - Nationwide Children's Hospital, Laboratory Services, *Critical Values* (MED-CLIN-FS-10), 2026, <https://www.nationwidechildrens.org/-/media/nch/specialties/laboratory-services/live-sitecore-lab-services-documents/critical-laboratory-values.pdf>: children for potassium, haemoglobin, glucose and bilirubin in mg/dL.
  - Left out: tests the lists do not give or give unclearly (INR, children's white cells and platelets), total calcium, and units that would need a conversion (glucose in g/L, creatinine in mg/L). The haemoglobin limit of 70 g/L is the one for normal-sized red cells; the source has a lower one for the others. A patient whose age is not known gets no limit that is meant for an age group.
- Results typed without naming the analyser: the rule is written (`lab.manualEntryWhenQcFailed`, clinical V1643) and not yet checked. Nothing links a test to its analyser in the catalogue. Until that link exists, an analyser “runs” a test when a result of that test was entered on it or a message of that test came from it, and an analyser with no such history counts for every test. A test that a stopped analyser runs but that was never entered on it is therefore not held once the analyser has any history.
- The hospital can pick the jobs that validate and release (`lab.validatorJobs`, clinical V1644). Written 2 January 2027, not checked. With no job picked, `lab.resultReleaseRoles`, `m08.manager.mayValidate` and each person’s rights decide as before. With a list, a holder of a picked job validates, releases and attaches outside results, also without the validation right, if they may read the laboratory; they correct no value and accept no analyser value. The validator still needs the verifier qualification (or the hospital’s choice to work by job). The jobs come with the sign-in, so a newly given job counts from the next sign-in, and a sign-in service that does not name the jobs yet lets nobody validate once a list is set. A list whose jobs nobody with an active account holds is refused; where the clinical service has no connection to the identity database, the page warns instead. The demo’s own job accounts are no staff accounts and do not count as holders. When the last holder leaves later, the administrators are told (see [Identity and access](identity-and-access.md)). The phone app still offers validation by right only.
- With `lab.qcStopOnFail` off, an analyser reported unusable is refused again (written 2 January 2027, not checked).
- The daily register reads at most the 500 newest validated requests and says so on the paper when that limit is reached. By day of reception it lists only requests that are fully validated.
- The result type is not yet fixed for each line of a test in the catalogue: the person chooses number or text at entry.
- The contract lists all operations but describes no answers.
- Automatic tests on GitHub use fictional data; they are not hospital approval.

## In the code

| Item | Values |
|---|---|
| Module ID | M11 |
| File stem | laboratory |
| Installation values | `MEDICURIA_M11_ENABLED` and `MEDICURIA_M11_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m11-laboratory-v1.json` |
