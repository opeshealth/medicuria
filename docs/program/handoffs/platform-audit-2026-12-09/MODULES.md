# Module and workflow evidence

The 40 sections below connect each specified workflow and accountable role to its registered screens and observed evidence. A screen observation records one synthetic account, a page destination and a bounded read. It cannot establish a completed transfer of care, a signed result, a successful write or denial for every other role. The action column names the design action. Database tests execute in disposable services independently of these browser sessions.

[Browser results by screen](evidence/demo-screens.json) · [Longer English/French repeats](evidence/targeted-ui.json) · [Per-card home links](evidence/demo-role-homes.json) · [Account permission review](ACCOUNTS.md) · [Source workflow register](../platform-audit-plan-2026-12-09/coverage.json)

| Module | Screens | Executed evidence |
| --- | ---: | --- |
| [M01 Patient registration](#m01) | 6 | 8 Python, 29 Node, 12 attributed Java service cases |
| [M02 Appointments and scheduling](#m02) | 5 | 0 Python, 22 Node, 16 attributed Java service cases |
| [M03 Triage and emergency intake](#m03) | 5 | 17 Python, 50 Node, 7 attributed Java service cases |
| [M04 Encounters, admission and beds](#m04) | 7 | 10 Python, 24 Node, 31 attributed Java service cases |
| [M05 Clinical notes and diagnoses](#m05) | 5 | 14 Python, 41 Node, 18 attributed Java service cases |
| [M06 Observations and vitals](#m06) | 5 | 7 Python, 35 Node, 43 attributed Java service cases |
| [M07 Allergies](#m07) | 5 | 16 Python, 12 Node, 28 attributed Java service cases |
| [M08 Medication prescribing](#m08) | 7 | 12 Python, 13 Node, 34 attributed Java service cases |
| [M09 Medication administration](#m09) | 5 | 0 Python, 6 Node, 22 attributed Java service cases |
| [M10 Nursing care](#m10) | 5 | 8 Python, 19 Node, 6 attributed Java service cases |
| [M11 Laboratory](#m11) | 9 | 15 Python, 12 Node, 68 attributed Java service cases |
| [M12 Imaging and radiology](#m12) | 7 | 6 Python, 11 Node, 51 attributed Java service cases |
| [M13 Pharmacy dispensing](#m13) | 7 | 11 Python, 21 Node, 80 attributed Java service cases |
| [M14 Surgery and theatre](#m14) | 6 | 0 Python, 20 Node, 15 attributed Java service cases |
| [M15 Blood bank](#m15) | 6 | 0 Python, 12 Node, 29 attributed Java service cases |
| [M16 Referrals and transitions](#m16) | 5 | 0 Python, 12 Node, 26 attributed Java service cases |
| [M17 Specialty clinical packages](#m17) | 28 | 0 Python, 46 Node, 41 attributed Java service cases |
| [M18 Patient portal](#m18) | 9 | 0 Python, 27 Node, 42 attributed Java service cases |
| [M19 Billing and cashier](#m19) | 8 | 8 Python, 27 Node, 64 attributed Java service cases |
| [M20 Insurance and claims](#m20) | 7 | 0 Python, 6 Node, 46 attributed Java service cases |
| [M21 Procurement and suppliers](#m21) | 6 | 13 Python, 6 Node, 27 attributed Java service cases |
| [M22 Stores](#m22) | 5 | 4 Python, 4 Node, 21 attributed Java service cases |
| [M23 Assets and maintenance](#m23) | 5 | 1 Python, 18 Node, 37 attributed Java service cases |
| [M24 Human resources and payroll](#m24) | 6 | 7 Python, 15 Node, 72 attributed Java service cases |
| [M25 Transport and ambulances](#m25) | 5 | 6 Python, 4 Node, 25 attributed Java service cases |
| [M26 Catering and diets](#m26) | 4 | 1 Python, 13 Node, 76 attributed Java service cases |
| [M27 Mortuary](#m27) | 5 | 5 Python, 5 Node, 36 attributed Java service cases |
| [M28 Operations and analytics](#m28) | 12 | 0 Python, 22 Node, 104 attributed Java service cases |
| [M29 Facility configuration](#m29) | 4 | 5 Python, 17 Node, 31 attributed Java service cases |
| [M30 Terminology and clinical content](#m30) | 5 | 0 Python, 11 Node, 65 attributed Java service cases |
| [M31 Forms and documents](#m31) | 6 | 7 Python, 26 Node, 44 attributed Java service cases |
| [M32 Consent and privacy](#m32) | 5 | 0 Python, 14 Node, 29 attributed Java service cases |
| [M33 Identity and access](#m33) | 7 | 0 Python, 14 Node, 51 attributed Java service cases |
| [M34 Audit and provenance](#m34) | 5 | 3 Python, 11 Node, 31 attributed Java service cases |
| [M35 Interoperability](#m35) | 6 | 4 Python, 5 Node, 25 attributed Java service cases |
| [M36 Devices and gateways](#m36) | 5 | 0 Python, 7 Node, 18 attributed Java service cases |
| [M37 Notifications](#m37) | 4 | 5 Python, 14 Node, 43 attributed Java service cases |
| [M38 Offline synchronization](#m38) | 5 | 0 Python, 19 Node, 44 attributed Java service cases |
| [M39 Tenant and cell fleet](#m39) | 6 | 4 Python, 10 Node, 94 attributed Java service cases |
| [M40 Reliability and recovery](#m40) | 7 | 0 Python, 11 Node, 55 attributed Java service cases |

<a id="m01"></a>

## M01 Patient registration

Eligible roles include **Registration officer, identity steward**.

Search before registration, possible matches require comparison, provisional identities remain visibly provisional, merge requires independent review and must preserve both histories.

provisional → identified → merged, reversible reviewed merge, IDs never reassigned

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M01-S01 Patient search · Open selected patient | receptionist | rendered | 27 |
| M01-S02 New patient registration · Register patient | receptionist | rendered | 7 |
| M01-S03 Patient identity profile · Request demographic correction | receptionist | rendered | 1 |
| M01-S04 Demographic correction · Submit correction | receptionist | rendered | 0 |
| M01-S05 Duplicate identity review · Propose merge | receptionist | rendered | 4 |
| M01-S06 Merge approval and lineage · Approve reviewed merge | receptionist | rendered | 0 |

Module-named checks. Python 8 passed. Node 29 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 12 pass. Classes include RegistrationPgIntegrationTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Wrong patient/action: M01/M36 identity and wristband/device checks, clinical operations, required evidence: Wrong-ID, merge/unmerge and device reassignment tests

Specified outputs include patient identity card.

[Module requirements](../../../../registers/acceptance/specifications/M01.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M01.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M01.json)

<a id="m02"></a>

## M02 Appointments and scheduling

Eligible roles include **Scheduler, department coordinator**.

Search availability, book, confirm, arrive and fulfil, conflicting reservations return alternatives, cancellation and no-show retain reasons.

requested → confirmed → arrived → fulfilled, cancellation/no-show branches, no conflicting reservation

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M02-S01 Appointment calendar · Select available slot | scheduler | rendered | 6 |
| M02-S02 Appointment booking · Book appointment | scheduler | rendered | 0 |
| M02-S03 Appointment detail · Confirm arrival | scheduler | rendered | 0 |
| M02-S04 Waitlist and rescheduling · Offer replacement slot | scheduler | rendered | 4 |
| M02-S05 Resource availability · Publish availability | scheduler | rendered | 0 |

Module-named checks. Python no attributed case. Node 22 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 16 pass. Classes include SchedulingBookingFlowRegressionIntegrationTest, SchedulingConcurrencyIsolationIntegrationTest, SchedulingPgIntegrationTest. [service-db](evidence/service-db.json)

Specified outputs include appointment/preparation slip.

[Module requirements](../../../../registers/acceptance/specifications/M02.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M02.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M02.json)

<a id="m03"></a>

## M03 Triage and emergency intake

Eligible roles include **Triage nurse, emergency clinician**.

Identify patient or create provisional identity, assess, assign approved priority, hand over, reassessment and overdue escalation remain explicit.

waiting → assessed → prioritized → assigned → handed-over, reassessment/escalation, priority rules clinically approved

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M03-S01 Triage queue · Start assessment | triage-nurse | rendered | 5 |
| M03-S02 Emergency intake · Open emergency encounter | triage-nurse | rendered | 0 |
| M03-S03 Triage assessment · Submit triage assessment | triage-nurse | rendered | 2 |
| M03-S04 Triage reassessment · Record reassessment | triage-nurse | rendered | 1 |
| M03-S05 Queue assignment and handover · Assign and request handover | triage-nurse | rendered | 1 |

Module-named checks. Python 17 passed. Node 50 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 7 pass. Classes include ConsultationEncounterTriagePgIntegrationTest, EmergencyIntakeHttpPgIntegrationTest. [clinical-followup](evidence/clinical-followup.json) · [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M03.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M03.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M03.json)

<a id="m04"></a>

## M04 Encounters, admission and beds

Eligible roles include **ADT officer, ward coordinator, clinician**.

Create encounter, admit or assign, transfer with receiving acknowledgement, discharge plan then authorized discharge, never imply bed assignment on a failed reservation.

planned → active → discharge-planned → discharged, transfer subworkflow, at most one active occupant per bed

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M04-S01 Encounter worklist · Open encounter | ward-clerk | rendered | 11 |
| M04-S02 Encounter overview · Open clinical workspace | ward-clerk | rendered | 7 |
| M04-S03 Admission assessment · Request admission | ward-clerk | rendered | 1 |
| M04-S04 Bed board · Reserve eligible bed | ward-clerk | rendered | 6 |
| M04-S05 Transfer coordination · Confirm accepted transfer | ward-clerk | rendered | 1 |
| M04-S06 Discharge planning · Submit discharge plan | ward-clerk | rendered | 3 |
| M04-S07 Discharge authorization · Authorize discharge | ward-clerk | rendered | 0 |

Module-named checks. Python 10 passed. Node 24 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 31 pass. Classes include AdtWorkflowHttpPgIntegrationTest, AdtWorkflowPgIntegrationTest, BedOccupancyHttpPgIntegrationTest, BedOccupancyPgIntegrationTest, BedProjectionStatusPgIntegrationTest, EncounterWorklistPgIntegrationTest. [clinical-followup](evidence/clinical-followup.json)

Specified outputs include discharge summary.

[Module requirements](../../../../registers/acceptance/specifications/M04.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M04.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M04.json)

<a id="m05"></a>

## M05 Clinical notes and diagnoses

Eligible roles include **Clinician, authorized clinical records reviewer**.

Draft and review before signing, signatures preserve original content, corrections use linked amendments, never silent overwrite.

draft → signed → amended, entered-in-error branch, signed content preserved

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M05-S01 Clinical workspace · Start clinical note | doctor | rendered | 1 |
| M05-S02 Note editor · Save draft | doctor | rendered | 0 |
| M05-S03 Diagnosis and problem list · Add diagnosis | doctor | rendered | 0 |
| M05-S04 Note signing review · Sign note | doctor | rendered | 3 |
| M05-S05 Signed note and amendments · Create linked amendment | doctor | rendered | 0 |

Module-named checks. Python 14 passed. Node 41 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 18 pass. Classes include NoteDocumentationPgIntegrationTest, NoteSignatureWorklistPgIntegrationTest, NoteSigningAuthorityPgIntegrationTest. [clinical-followup](evidence/clinical-followup.json)

Specified outputs include discharge summary.

[Module requirements](../../../../registers/acceptance/specifications/M05.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M05.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M05.json)

<a id="m06"></a>

## M06 Observations and vitals

Eligible roles include **Nurse, clinician, verified device reviewer**.

Capture measurement and provenance, verify, then publish, suspect device values need review, corrections retain original values.

captured → verified → corrected, invalidated branch, units/time/source retained

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M06-S01 Observation capture · Record observation | doctor | rendered | 1 |
| M06-S02 Observation verification queue · Review measurement | doctor | rendered | 2 |
| M06-S03 Observation verification · Verify observation | doctor | rendered | 0 |
| M06-S04 Longitudinal measurements · Inspect selected measurement | doctor | rendered | 0 |
| M06-S05 Observation correction · Submit correction | doctor | rendered | 0 |

Module-named checks. Python 7 passed. Node 35 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 43 pass. Classes include ObservationGovernanceHttpPgIntegrationTest, ObservationGovernancePgIntegrationTest, ObservationPgIntegrationTest, ObservationReadModelPgIntegrationTest, ObservationReentryPgIntegrationTest, ObservationSourceTypingPgIntegrationTest, ObservationSourcesPgIntegrationTest. [clinical-followup](evidence/clinical-followup.json)

[Module requirements](../../../../registers/acceptance/specifications/M06.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M06.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M06.json)

<a id="m07"></a>

## M07 Allergies

Eligible roles include **Clinician, authorized nurse, pharmacist reviewer**.

Distinguish not assessed, patient reports none, and known allergies, review each entry and source, reconcile through authoritative commands.

unassessed → assessed, item statuses independently tracked, no unknown-to-negative inference

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M07-S01 Allergy summary · Start reconciliation | allergy-recorder | rendered | 7 |
| M07-S02 Allergy entry · Record allergy | allergy-recorder | rendered | 0 |
| M07-S03 Allergy reconciliation · Confirm reconciliation | allergy-recorder | rendered | 0 |
| M07-S04 Allergy detail and history · Request status correction | allergy-recorder | rendered | 0 |
| M07-S05 Allergy status correction · Submit correction | allergy-recorder | rendered | 0 |

Module-named checks. Python 16 passed. Node 12 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 28 pass. Classes include AllergyPgIntegrationTest, PatientSafetyStatePgIntegrationTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Stale allergy/order: M07/M08 shared guard and versioned release, prescribing lead, required evidence: Concurrent change/release cancellation traces

[Module requirements](../../../../registers/acceptance/specifications/M07.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M07.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M07.json)

<a id="m08"></a>

## M08 Medication prescribing

Eligible roles include **Prescriber, authorized medication reviewer**.

Reconcile history, draft order, evaluate current safety inputs, review and authorize, hold/cancel and reassessment are explicit branches.

draft → authorized → held/completed/discontinued, cancellation separate from fulfilment

The clinical run hit the interaction-review prerequisite in ten prescribing cases. The test stopped before the intended care-scope, cancellation, expiry or handover assertions. These outcomes cannot establish unsafe prescribing or prove those controls.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M08-S01 Medication worklist · Open medication order | second-doctor | rendered | 5 |
| M08-S02 Medication reconciliation · Confirm reconciliation | second-doctor | rendered | 0 |
| M08-S03 Prescription editor · Request safety assessment | second-doctor | rendered | 1 |
| M08-S04 Medication safety review · Authorize reviewed order | second-doctor | rendered | 1 |
| M08-S05 Medication order detail · Request order change | second-doctor | rendered | 1 |
| M08-S06 Medication hold and cancellation · Submit hold or cancellation | second-doctor | rendered | 0 |
| M08-S07 Medication reassessment queue · Reassess affected order | second-doctor | rendered | 0 |

Module-named checks. Python 12 passed. Node 13 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 10 error, 24 pass. Classes include MedicationPgIntegrationTest. [canonical-services](evidence/canonical-services.json)

Control evidence required by the architecture. Stale allergy/order: M07/M08 shared guard and versioned release, prescribing lead, required evidence: Concurrent change/release cancellation traces

Specified outputs include prescription.

[Module requirements](../../../../registers/acceptance/specifications/M08.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M08.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M08.json)

<a id="m09"></a>

## M09 Medication administration

Eligible roles include **Nurse, authorized administering clinician**.

Select due dose, identify patient and medication, complete required checks, administer and document, omitted/refused/held are distinct outcomes.

due → checked → administered, omitted/refused/held branches, one effect per dose ID

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M09-S01 Medication administration record · Open due dose | medication-nurse | rendered | 3 |
| M09-S02 Bedside dose verification · Confirm required checks | medication-nurse | rendered | 0 |
| M09-S03 Administration recording · Record administration | medication-nurse | rendered | 0 |
| M09-S04 Omitted refused or held dose · Record non-administration | medication-nurse | rendered | 0 |
| M09-S05 Administration correction · Submit linked correction | medication-nurse | rendered | 0 |

Module-named checks. Python no attributed case. Node 6 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 22 pass. Classes include DoseAdministrationPgIntegrationTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Duplicate dose/dispense/payment: M09/M13/M19 stable business IDs and idempotency, required evidence: Response loss and crash-position tests

Specified outputs include medication administration export.

[Module requirements](../../../../registers/acceptance/specifications/M09.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M09.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M09.json)

<a id="m10"></a>

## M10 Nursing care

Eligible roles include **Nurse, ward lead**.

Assess, plan, assign, perform and review, handover is complete only after receiver acknowledgement.

planned → assigned → performed → reviewed, handover acknowledged, overdue work visible

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M10-S01 Ward nursing worklist · Open care plan | care-planner | rendered | 6 |
| M10-S02 Nursing care plan · Publish care plan | care-planner | rendered | 4 |
| M10-S03 Nursing task execution · Record task outcome | care-planner | rendered | 1 |
| M10-S04 Shift handover · Submit handover | care-planner | rendered | 4 |
| M10-S05 Care plan review · Approve revised plan | care-planner | rendered | 0 |

Module-named checks. Python 8 passed. Node 18 passed, 1 skipped. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 6 pass. Classes include NursingCarePlanPgIntegrationTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M10.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M10.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M10.json)

<a id="m11"></a>

## M11 Laboratory

Eligible roles include **Laboratory staff, verifier, ordering clinician**.

Order, accept, collect, receive, process, verify and release, rejected specimens require explicit recollection, critical results require acknowledgement tracking.

requested → accepted → collected → received → processed → verified, reject/recollect/amend branches

Three background 503 responses appeared in the first laboratory-request visit. A longer repeat in both languages returned successful laboratory reads.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M11-S01 Laboratory orders · Open laboratory request | lab-orderer | rendered | 6 |
| M11-S02 Laboratory request · Submit laboratory request | lab-orderer | rendered · background HTTP 503 | 2 |
| M11-S03 Specimen collection · Confirm collection and print label | lab-orderer | rendered | 6 |
| M11-S04 Specimen receipt and rejection · Record receipt decision | lab-orderer | rendered | 5 |
| M11-S05 Laboratory bench worklist · Open result entry | lab-orderer | rendered | 6 |
| M11-S06 Result entry · Submit for verification | lab-orderer | rendered | 6 |
| M11-S07 Result verification and release · Verify and release report | lab-orderer | rendered | 4 |
| M11-S08 Critical result acknowledgement · Record clinical acknowledgement | lab-orderer | rendered | 8 |
| M11-S09 Laboratory report and amendment · Create report amendment | lab-orderer | rendered | 1 |

Module-named checks. Python 15 passed. Node 12 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 68 pass. Classes include LabCriticalSweepWorkerTest, LabExpectedResultPgIntegrationTest, LabHttpPgIntegrationTest, LabModuleGateTest, LabNotificationRelayPgIntegrationTest, LabOrderingDoctorPgIntegrationTest, LabPatientCallPgIntegrationTest, LabPgIntegrationTest, LabProgrammeRelayTest, LaboratoryAreaPgTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Missed critical result: M11/M37 acknowledgement owner and escalation, required evidence: Delivery failure, shift change and non-response drills

Specified outputs include specimen label, laboratory report.

[Module requirements](../../../../registers/acceptance/specifications/M11.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M11.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M11.json)

<a id="m12"></a>

## M12 Imaging and radiology

Eligible roles include **Radiographer, radiologist, ordering clinician**.

Request and schedule, perform identity/procedure checks, acquire, report and verify, viewer failures do not imply missing studies.

requested → scheduled → acquired → reported → verified, amendment and cancellation history

The connected scheduling/imaging test passed after the audit provided the restricted scheduling role, schema and packaged peer. The canonical imaging HTTP test looked for report-template data on the screening protocol. The audit fixture looked up both configuration types independently. All four follow-up tests passed, including the HTTP request through independent report verification. [Original test and corrected fixture](scenarios/workflow-round-imaging.json)

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M12-S01 Imaging requests · Open imaging request | imaging-orderer | rendered | 6 |
| M12-S02 Imaging request and screening · Submit imaging request | imaging-orderer | rendered | 6 |
| M12-S03 Imaging schedule · Book examination | imaging-orderer | rendered | 0 |
| M12-S04 Acquisition worklist · Confirm acquisition outcome | imaging-orderer | rendered | 6 |
| M12-S05 Study viewer launch · Open authorized PACS viewer | imaging-orderer | rendered | 5 |
| M12-S06 Radiology report editor · Submit report for verification | imaging-orderer | rendered | 6 |
| M12-S07 Radiology verification and amendment · Verify report | imaging-orderer | rendered | 6 |

Module-named checks. Python 6 passed. Node 11 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 50 pass, 1 failure. Classes include ImagingAreaPgTest, ImagingCommissioningPgIntegrationTest, ImagingConnectedPgIntegrationTest, ImagingDirectSqlPgIntegrationTest, ImagingHttpPgIntegrationTest, ImagingModuleGateTest, ImagingPgIntegrationTest, ImagingWorklistWorkerTest. [canonical-services](evidence/canonical-services.json) · [service-db](evidence/service-db.json)

Specified outputs include radiology report.

[Module requirements](../../../../registers/acceptance/specifications/M12.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M12.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M12.json)

<a id="m13"></a>

## M13 Pharmacy dispensing

Eligible roles include **Pharmacist, pharmacy stock officer**.

Reserve stock, request clinical release, prepare, consume valid ticket then hand over, unknown consume response blocks repeat and enters reconciliation.

reserve → authorize release → prepare → hand over → reconcile, batch/expiry and quantity traceable

The pharmacy and prescribing release services ran together over HTTP and PostgreSQL. Five of 14 cases passed. Eight stopped at the interaction-review requirement and a lost-response case observed zero issued tickets where it expected one. The affected expiry, audit, replay and concurrent dispensing steps remain unverified.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M13-S01 Dispensing queue · Open dispensing workbench | pharmacy-technician | rendered | 3 |
| M13-S02 Dispensing workbench · Reserve selected stock | pharmacy-technician | rendered | 2 |
| M13-S03 Clinical release review · Consume release authorization | pharmacy-technician | rendered | 2 |
| M13-S04 Dispensing handover · Confirm physical handover | pharmacy-technician | rendered | 0 |
| M13-S05 Dispensing exceptions · Submit reconciled outcome | pharmacy-technician | rendered | 3 |
| M13-S06 Medication stock and expiry · Open batch record | pharmacy-technician | rendered | 3 |
| M13-S07 Medication receipt return and adjustment · Submit stock movement | pharmacy-technician | rendered | 3 |

Module-named checks. Python 11 passed. Node 21 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 71 pass, 8 error, 1 failure. Classes include FacilityZonesTest, FeedRelayUnitTest, PharmacyGateTest, PharmacyHttpPgIntegrationTest, PharmacyPgIntegrationTest, ReleaseAuthorityRealM08PgIntegrationTest, ServiceTokenExchangeCacheTest, StatisticsHttpPgIntegrationTest, StatisticsPgIntegrationTest, StatisticsReportTest. [pharmacy-peer](evidence/pharmacy-peer.json) · [service-db](evidence/service-db.json)

Control evidence required by the architecture. Duplicate dose/dispense/payment: M09/M13/M19 stable business IDs and idempotency, required evidence: Response loss and crash-position tests

Specified outputs include prescription.

[Module requirements](../../../../registers/acceptance/specifications/M13.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M13.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M13.json)

<a id="m14"></a>

## M14 Surgery and theatre

Eligible roles include **Surgeon, anesthetist, theatre nurse**.

Book, assess, verify consent and checklist, perform, recover and hand over, emergency exceptions require approved recording paths.

proposed → booked → pre-op verified → in-procedure → recovery → completed, checklists and consent gates

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M14-S01 Theatre schedule · Open theatre case | theatre-booker | rendered | 7 |
| M14-S02 Surgical booking · Submit booking | theatre-booker | rendered | 0 |
| M14-S03 Preoperative readiness · Confirm readiness review | theatre-booker | rendered | 3 |
| M14-S04 Anesthesia assessment and record · Record anesthesia entry | theatre-booker | rendered | 0 |
| M14-S05 Intraoperative record · Record operative outcome | theatre-booker | rendered | 3 |
| M14-S06 Recovery and handover · Complete recovery handover | theatre-booker | rendered | 3 |

Module-named checks. Python no attributed case. Node 20 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 15 pass. Classes include M14SurgeryPgTest. [service-db](evidence/service-db.json)

Specified outputs include operative summary.

[Module requirements](../../../../registers/acceptance/specifications/M14.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M14.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M14.json)

<a id="m15"></a>

## M15 Blood bank

Eligible roles include **Blood bank staff, authorized transfusion clinician**.

Register unit, screen, inventory, crossmatch, reserve and issue, bedside identity and unit checks precede administration, reactions trigger escalation.

collected/received → screened → available → reserved → issued → administered/returned/discarded, patient/unit traceability

The first transfusion-monitoring visit recorded a 503. Repeat visits did not reproduce it. Both repeats recorded a diagnoses read denied by the server.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M15-S01 Blood unit inventory · Open blood unit | blood-bank-technician | rendered | 6 |
| M15-S02 Blood unit intake and screening · Submit screening review | blood-bank-technician | rendered | 6 |
| M15-S03 Compatibility and reservation · Reserve compatible unit | blood-bank-technician | rendered | 6 |
| M15-S04 Blood unit issue and return · Record unit movement | blood-bank-technician | rendered | 6 |
| M15-S05 Bedside transfusion verification · Confirm transfusion checks | blood-bank-technician | rendered | 6 |
| M15-S06 Transfusion monitoring and reaction · Record transfusion outcome | blood-bank-technician | rendered · background HTTP 503 | 6 |

Module-named checks. Python no attributed case. Node 12 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 28 pass, 1 failure. Classes include BloodApiPgTest. [additional-services](evidence/additional-services.json)

Specified outputs include transfusion record.

[Module requirements](../../../../registers/acceptance/specifications/M15.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M15.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M15.json)

<a id="m16"></a>

## M16 Referrals and transitions

Eligible roles include **Referring clinician, receiving coordinator**.

Prepare referral, seek acceptance, hand over and track attendance, rejection returns ownership to referring team.

initiated → accepted/rejected → transferred → attended → closed, explicit receiving owner

The database isolation and idempotency test stopped at a count mismatch. The expected count was 12 and the observed count was 13. Check the current schema inventory before interpreting the downstream assertions.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M16-S01 Referral worklist · Open referral | referral-clerk | rendered | 7 |
| M16-S02 Referral preparation · Send authorized referral | referral-clerk | rendered | 1 |
| M16-S03 Referral acceptance review · Record receiving decision | referral-clerk | rendered | 0 |
| M16-S04 Transition handover · Confirm handover | referral-clerk | rendered | 0 |
| M16-S05 Referral follow-up and closure · Close reviewed referral | referral-clerk | rendered | 0 |

Module-named checks. Python no attributed case. Node 12 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 25 pass, 1 failure. Classes include ReferralEvidenceIssuancePgTest, ReferralLifecycleExtensionsIntegrationTest, ReferralPgIntegrationTest. [service-db](evidence/service-db.json)

Specified outputs include referral letter.

[Module requirements](../../../../registers/acceptance/specifications/M16.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M16.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M16.json)

<a id="m17"></a>

## M17 Specialty clinical packages

Eligible roles include **Specialty clinician, specialty nurse**.

Use specialty workspace to enrol, assess, document treatment and review, shared orders remain owned by prescribing, laboratory and imaging modules.

registered → assessed → treatment/follow-up → closed, specialty-specific protocols and records

The framework defines eight registered specialty packages with three screens each and twelve proposed packages. The installation and typed-record tests passed with dedicated databases, restricted fixture roles and canonical Git bytes. The 20 Windows draft files changed hash through line-ending conversion. Review-only package installation does not authorize clinical activation. Package detail appears below.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M17-S01 Specialty service worklist · Open specialty episode | specialty-clinician | rendered | 3 |
| M17-S02 Specialty episode enrolment · Enrol patient | specialty-clinician | rendered | 0 |
| M17-S03 Specialty longitudinal overview · Open specialty assessment | specialty-clinician | rendered | 0 |
| M17-S04 Specialty outcome and closure · Close specialty episode | specialty-clinician | rendered | 0 |
| M17-P01-S01 Obstetrics and gynecology assessment · Save specialty assessment | specialty-clinician | rendered | 3 |
| M17-P01-S02 Obstetrics and gynecology treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P01-S03 Obstetrics and gynecology follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P02-S01 Pediatrics and neonatology assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P02-S02 Pediatrics and neonatology treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P02-S03 Pediatrics and neonatology follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P03-S01 Cardiology assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P03-S02 Cardiology treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P03-S03 Cardiology follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P04-S01 Dentistry assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P04-S02 Dentistry treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P04-S03 Dentistry follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P05-S01 Dermatology assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P05-S02 Dermatology treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P05-S03 Dermatology follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P06-S01 Endocrinology and chronic disease assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P06-S02 Endocrinology and chronic disease treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P06-S03 Endocrinology and chronic disease follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P07-S01 Oncology assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P07-S02 Oncology treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P07-S03 Oncology follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |
| M17-P08-S01 Rehabilitation assessment · Save specialty assessment | specialty-clinician | rendered | 0 |
| M17-P08-S02 Rehabilitation treatment record · Submit reviewed specialty record | specialty-clinician | rendered | 0 |
| M17-P08-S03 Rehabilitation follow-up · Record specialty follow-up | specialty-clinician | rendered | 0 |

Module-named checks. Python no attributed case. Node 46 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 39 pass, 1 failure, 1 skipped. Classes include Issue71ModuleGateFilterTest, PackageInstallerPgIntegrationTest, SpecialtyAdmissionTest, SpecialtyDefinitionMigrationPgTest, SpecialtyJwtHttpIntegrationTest, SpecialtyPgIntegrationTest, SpecialtyStatisticsPgIntegrationTest, SpecialtyStatisticsSettingsTest, SpecialtyStatisticsTest, TypedRecordPgIntegrationTest. [client-retests](evidence/client-retests.json) · [m17-install-named-canonical](evidence/m17-install-named-canonical.json) · [m17-typed-named-canonical](evidence/m17-typed-named-canonical.json)

[Module requirements](../../../../registers/acceptance/specifications/M17.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M17.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M17.json)

<a id="m18"></a>

## M18 Patient portal

Eligible roles include **Patient, verified proxy**.

Authenticate, select self or authorized dependent, access permitted records and services, proxy scope and expiry are checked for each request.

invited → verified → active → suspended/closed, independent proxy authorization

The patient home rendered. Its portal API returned 503 twice in the English session and once in the French session. Patient-home data availability remains unverified.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M18-S01 Patient home · Open next care task | patient | rendered · repeated service HTTP 503 | 0 |
| M18-S02 My health record · Open released document | patient | rendered | 0 |
| M18-S03 Patient appointment booking · Request appointment | patient | rendered | 0 |
| M18-S04 Patient appointment detail · Check in when eligible | patient | rendered | 0 |
| M18-S05 Patient messages · Open secure conversation | patient | rendered | 0 |
| M18-S06 Patient message composer · Send message | patient | rendered | 0 |
| M18-S07 Proxy access management · Request or revoke proxy grant | portal-support | rendered | 5 |
| M18-S08 Patient bills and payments · Start payment | patient | rendered | 0 |
| M18-S09 Patient preferences and correction requests · Submit preference or correction | patient | rendered | 0 |

Module-named checks. Python no attributed case. Node 27 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 42 pass. Classes include FacilityZonesTest, Issue71ModuleGateFilterTest, PatientScreensPgTest, PatientTokenSessionTest, PortalPgIntegrationTest, PortalTimeZoneApiTest, QueueStatusTest, RulesTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M18.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M18.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M18.json)

<a id="m19"></a>

## M19 Billing and cashier

Eligible roles include **Cashier, billing officer, finance approver**.

Post charges, issue invoice, take payment and reconcile, refunds and reversals retain lineage and authorization.

calculated → posted → invoiced → settled, refund/reversal/dispute branches, balanced ledger

A separate PostgreSQL refund test refused a requester with approval authority, accepted a different supervisor and reconciled settlement. The hospital owner confirmed that a different person must approve. Separate billing regression cases for charge reversal/discount and ledger table coverage failed in repeat testing.

The source extraction is missing M19-S08.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M19-S01 Billing account · Review draft invoice | cashier | rendered | 14 |
| M19-S02 Charge capture · Post charge | cashier | rendered | 0 |
| M19-S03 Invoice review and issue · Issue invoice | cashier | rendered | 7 |
| M19-S04 Cashier payment · Submit payment | cashier | rendered | 7 |
| M19-S05 Payment receipt · Print receipt | cashier | rendered | 0 |
| M19-S06 Refund and reversal · Submit authorized reversal | cashier | rendered | 7 |
| M19-S07 Cashier shift reconciliation · Close reconciled shift | cashier | rendered | 4 |
| M19-S08 Prices and billing setup · Propose a change | cashier | rendered | 2 |

Module-named checks. Python 8 passed. Node 27 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 62 pass, 2 failure. Classes include BillingApiPgTest, BillingLedgerAdapterPgTest, BillingPgTest, BillingPrintPgTest, BillingPrintRelayApiPgTest, BillingPrintRemainingPgTest, BillingRelayPgTest, PaymentClearancePgTest. [additional-services](evidence/additional-services.json) · [service-db](evidence/service-db.json)

[Independent refund test](evidence/refund-db.json)

Control evidence required by the architecture. Duplicate dose/dispense/payment: M09/M13/M19 stable business IDs and idempotency, required evidence: Response loss and crash-position tests

Specified outputs include invoice, payment receipt.

[Module requirements](../../../../registers/acceptance/specifications/M19.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M19.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M19.json)

<a id="m20"></a>

## M20 Insurance and claims

Eligible roles include **Claims officer, payer liaison**.

Verify eligibility, seek authorization, assemble claim, submit and reconcile adjudication, denied and appealed cases retain versions.

eligibility checked → authorized/denied → submitted → adjudicated → settled/appealed, claim version retained

The source extraction is missing M20-S07.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M20-S01 Payer eligibility review · Record eligibility decision | insurance-clerk | rendered | 8 |
| M20-S02 Payer authorization request · Submit authorization request | insurance-clerk | rendered | 1 |
| M20-S03 Authorization tracking · Open authorization | insurance-clerk | rendered | 7 |
| M20-S04 Claim preparation · Validate claim | insurance-clerk | rendered | 4 |
| M20-S05 Claim submission and adjudication · Record adjudication | insurance-clerk | rendered | 7 |
| M20-S06 Claim appeal and settlement · Submit appeal or reconciliation | insurance-clerk | rendered | 3 |
| M20-S07 Insurance payers and plans · Add a payer | insurance-clerk | rendered | 2 |

Module-named checks. Python no attributed case. Node 6 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 46 pass. Classes include BillingLedgerAdapterHttpTest, BillingLedgerAdapterPgTest, ClaimProgrammesRelayPgTest, InsuranceAdmissionTest, InsuranceJwtHttpIntegrationTest, InsurancePgIntegrationTest, Issue71ModuleGateFilterTest, ServicePrincipalBillingLedgerBearerTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M20.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M20.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M20.json)

<a id="m21"></a>

## M21 Procurement and suppliers

Eligible roles include **Requester, procurement officer, approver**.

Requisition, approve, order, receive and match, requester cannot approve their own restricted purchase.

requisition → approved → ordered → received → matched → closed, separation of duties

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M21-S01 Procurement requisitions · Open requisition | procurement | rendered | 6 |
| M21-S02 Requisition editor · Submit requisition | procurement | rendered | 1 |
| M21-S03 Purchase approval · Approve requisition | procurement | rendered | 4 |
| M21-S04 Purchase order · Issue purchase order | procurement | rendered | 6 |
| M21-S05 Goods receipt and invoice matching · Record matched receipt | procurement | rendered | 5 |
| M21-S06 Supplier directory and qualification · Update supplier qualification | procurement | rendered | 0 |

Module-named checks. Python 13 passed. Node 6 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 27 pass. Classes include ProcurementCodeGovernancePgTest, ProcurementExtPgTest, ProcurementGovernancePgTest, ProcurementPgTest, ProcurementSodDbPgTest. [service-db](evidence/service-db.json)

Specified outputs include purchase order, goods receipt.

[Module requirements](../../../../registers/acceptance/specifications/M21.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M21.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M21.json)

<a id="m22"></a>

## M22 Stores

Eligible roles include **Storekeeper, stock approver**.

Receive, inspect, make available, issue and count, adjustments require explained movements.

receive → quarantine/available → reserve → issue → return/adjust, stock never silently overwritten

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M22-S01 Stores inventory · Open stock item | stores | rendered | 6 |
| M22-S02 Stores receipt · Receive goods | stores | rendered | 0 |
| M22-S03 Stock request and issue · Issue approved stock | stores | rendered | 4 |
| M22-S04 Stock transfer and return · Record movement | stores | rendered | 0 |
| M22-S05 Stock count and adjustment · Approve adjustment | stores | rendered | 1 |

Module-named checks. Python 4 passed. Node 4 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 21 pass. Classes include StockControlPgTest. [service-db](evidence/service-db.json)

Specified outputs include goods receipt.

[Module requirements](../../../../registers/acceptance/specifications/M22.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M22.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M22.json)

<a id="m23"></a>

## M23 Assets and maintenance

Eligible roles include **Biomedical engineer, facilities officer**.

Register, commission, maintain and release asset, unsafe equipment is blocked from allocation.

registered → commissioned → active → maintenance → returned/retired, unsafe devices unavailable

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M23-S01 Asset register · Open asset | biomedical-technician | rendered | 9 |
| M23-S02 Asset detail and commissioning · Record commissioning decision | biomedical-technician | rendered | 0 |
| M23-S03 Maintenance work orders · Open work order | biomedical-technician | rendered | 6 |
| M23-S04 Maintenance execution · Submit maintenance record | biomedical-technician | rendered | 0 |
| M23-S05 Asset return to service or retirement · Approve asset disposition | biomedical-technician | rendered | 6 |

Module-named checks. Python 1 passed. Node 18 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 37 pass. Classes include MaintenancePgIntegrationTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M23.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M23.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M23.json)

<a id="m24"></a>

## M24 Human resources and payroll

Eligible roles include **HR officer, rostering lead, payroll approver**.

Maintain employment, roster, approve attendance, calculate and approve payroll, clinical privilege approval remains M33.

employed → rostered → attendance-approved → payroll-approved → paid, clinical privileges separate

Attendance is an employee workflow. No physical-visitor arrival/check-out transaction was established as part of this module. Visitor traffic therefore requires a separate operational assumption.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M24-S01 Staff directory · Open staff profile | hr-officer | rendered | 11 |
| M24-S02 Employment record · Save employment change | hr-officer | rendered | 10 |
| M24-S03 Staff roster · Publish reviewed roster | hr-officer | rendered | 11 |
| M24-S04 Attendance and leave review · Approve attendance | hr-officer | rendered | 10 |
| M24-S05 Payroll preparation · Submit payroll batch | hr-officer | rendered | 10 |
| M24-S06 Payroll approval and payment reconciliation · Approve payroll release | hr-officer | rendered | 0 |

Module-named checks. Python 7 passed. Node 15 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 72 pass. Classes include DomainRulesTest, FacilityZonesTest, HrJwtHttpIntegrationTest, HrPgIntegrationTest, StaffIdsTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M24.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M24.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M24.json)

<a id="m25"></a>

## M25 Transport and ambulances

Eligible roles include **Dispatcher, ambulance team**.

Request, assign, dispatch, travel, receive and close, transport tracking must expose stale location.

requested → assigned → dispatched → arrived → completed, cancellation/escalation, handover record

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M25-S01 Transport dispatch board · Assign transport | dispatcher | rendered | 4 |
| M25-S02 Transport request · Submit transport request | dispatcher | rendered | 0 |
| M25-S03 Dispatch assignment · Dispatch assigned vehicle | dispatcher | rendered | 2 |
| M25-S04 Transport execution and handover · Complete handover | dispatcher | rendered | 1 |
| M25-S05 Transport history and exceptions · Record exception resolution | dispatcher | rendered | 1 |

Module-named checks. Python 6 passed. Node 4 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 25 pass. Classes include TransportExceptionPgTest, TransportHandoverPgTest, TransportLifecyclePgTest, TransportPgTest, TransportTrackingPgTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M25.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M25.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M25.json)

<a id="m26"></a>

## M26 Catering and diets

Eligible roles include **Dietitian, kitchen coordinator, ward staff**.

Prescribe diet, reconcile restrictions, prepare, deliver and acknowledge, bed moves and fasting changes trigger review.

prescribed → checked → prepared → delivered → acknowledged, dietary restrictions reconciled

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M26-S01 Dietary patient worklist · Open dietary order | clinical-dietitian | rendered | 8 |
| M26-S02 Dietary order · Submit dietary order | clinical-dietitian | rendered | 0 |
| M26-S03 Meal production plan · Release production plan | clinical-dietitian | rendered | 6 |
| M26-S04 Meal delivery and acknowledgement · Record delivery outcome | clinical-dietitian | rendered | 3 |

Module-named checks. Python 1 passed. Node 13 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 76 pass. Classes include ApiAdmissionTest, DomainRulesTest, FacilityZonesTest, NutritionJwtHttpIntegrationTest, NutritionOutboxDispatcherPgIntegrationTest, NutritionPgIntegrationTest, RequiredConfigStartupTest. [canonical-services](evidence/canonical-services.json) · [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M26.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M26.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M26.json)

<a id="m27"></a>

## M27 Mortuary

Eligible roles include **Mortuary officer, authorized release approver**.

Receive, establish identity, store, authorize and release with documented chain of custody.

received → identified → stored → release-authorized → released, chain of custody and dual checks

The contract comparison found two controller GET operations missing from the OpenAPI contract, for case evidence choices and decedent intake evidence.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M27-S01 Mortuary register · Open custody record | mortuary-attendant | rendered | 11 |
| M27-S02 Mortuary intake · Record intake | mortuary-attendant | rendered | 0 |
| M27-S03 Storage and custody transfer · Record custody transfer | mortuary-attendant | rendered | 0 |
| M27-S04 Decedent release review · Authorize release | mortuary-attendant | rendered | 2 |
| M27-S05 Decedent handover record · Confirm release | mortuary-attendant | rendered | 3 |

Module-named checks. Python 4 passed, 1 failure. Node 5 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 36 pass. Classes include MortuaryApiPgTest, MortuaryConcurrencyPgTest, MortuaryEvidenceIssuancePgTest, MortuaryRecordAndReportPgTest, MortuaryReleaseGatePgTest, MortuaryStorePgIntegrationTest, MortuarySyntheticSeedPgTest. [additional-services](evidence/additional-services.json) · [service-db](evidence/service-db.json)

Specified outputs include custody/release record.

[Module requirements](../../../../registers/acceptance/specifications/M27.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M27.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M27.json)

<a id="m28"></a>

## M28 Operations and analytics

Eligible roles include **Hospital director, authorized analyst**.

Select authorized scope, inspect freshness and definitions, drill down and export with disclosure controls.

ingested → validated → published → revised, source freshness and access scope visible

Prepare and submit reports was initially empty during a short observation. Both longer repeats rendered content. Some cross-service requests returned 403 for the statistician.

The source extraction is missing M28-S21, M28-S22, M28-S23, M28-S24, M28-S25, M28-S26, M28-S27.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M28-S01 Hospital operations dashboard · Open operational worklist | statistician | rendered | 6 |
| M28-S02 Clinical service analytics · Inspect measure breakdown | statistician | rendered | 0 |
| M28-S03 Financial analytics · Inspect financial breakdown | statistician | rendered | 1 |
| M28-S04 Report catalogue and execution · Run authorized report | statistician | rendered | 3 |
| M28-S05 Report export and history · Download authorized export | statistician | rendered | 0 |
| M28-S21 Statistician dashboard · Open report | statistician | rendered | 3 |
| M28-S22 Reporting areas · Open area | statistician | rendered | 5 |
| M28-S23 Data requiring attention · Raise correction | statistician | rendered | 5 |
| M28-S24 Prepare and submit reports · Send for approval | statistician | content appeared on both longer repeats | 5 |
| M28-S25 Report archive · Open report | statistician | rendered | 0 |
| M28-S26 Patient records behind a figure · Open records | statistician | rendered | 0 |
| M28-S27 Report forms · Add form version | statistician | rendered | 0 |

Module-named checks. Python no attributed case. Node 22 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 104 pass. Classes include AnalyticsFeedHttpIntegrationTest, AnalyticsPgIntegrationTest, DomainRulesTest, FacilityZonesTest, FeedTokensTest, GeneratedFeedConfigTest, ProgrammeIndicatorPgIntegrationTest, SignedTokenTest, StatReportPgIntegrationTest, StatSubmissionPgIntegrationTest, StatSubmissionRulesTest. [additional-services](evidence/additional-services.json) · [service-db](evidence/service-db.json) · [supporting-db](evidence/supporting-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M28.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M28.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M28.json)

<a id="m29"></a>

## M29 Facility configuration

Eligible roles include **Facility administrator, configuration approver**.

Draft configuration, validate dependencies, review impact and publish version, cannot silently invalidate active care.

draft → reviewed → published → superseded, versioned impact analysis

A local-only facility-image change expands the facility-member read path. The local security regression failed and the same check on the pinned GitHub tree passed. The hospital must decide the permitted audience for seals and signature images.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M29-S01 Facility hierarchy · Open configuration node | facility-admin | rendered | 2 |
| M29-S02 Location and service editor · Submit configuration draft | facility-admin | rendered | 0 |
| M29-S03 Service catalogue · Open service configuration | facility-admin | rendered | 2 |
| M29-S04 Configuration impact and publication · Publish reviewed configuration | facility-admin | rendered | 5 |

Module-named checks. Python 5 passed. Node 17 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 31 pass. Classes include FacilityProfilePgTest, FacilitySettingsPgTest, M29HierarchyImpactPgTest, OperationsM29PublicationPgTest, OperationsM29SupersessionPgTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M29.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M29.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M29.json)

<a id="m30"></a>

## M30 Terminology and clinical content

Eligible roles include **Clinical informaticist, clinical approver**.

Import, validate, approve, activate and monitor, immutable versions and approved rollback are required.

imported → validated → clinically approved → activated → retired/rolled back, version pinned per decision

An isolated content-client cross-facility case expected the no-active-content outcome and received content-unavailable. Both outcomes withhold content. Verify the intended error contract and the caller’s recovery behavior.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M30-S01 Terminology browser · Inspect concept | content-author | rendered | 3 |
| M30-S02 Formulary editor · Submit formulary change | content-author | rendered | 1 |
| M30-S03 Clinical rule package workbench · Open validation results | content-author | rendered | 3 |
| M30-S04 Content validation and approval · Approve content package | content-author | rendered | 0 |
| M30-S05 Content activation and rollback · Activate approved package | content-author | rendered | 0 |

Module-named checks. Python no attributed case. Node 11 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 64 pass, 1 failure. Classes include ContentActivationsHttpIntegrationTest, ContentPgIntegrationTest, DomainRulesTest, GovernancePgIntegrationTest, StockListPgIntegrationTest, StockMatcherTest. [client-retests](evidence/client-retests.json) · [service-db](evidence/service-db.json)

Control evidence required by the architecture. Incorrect unit/dose/rule: M30 versioned content, unit validation, pharmacist approval, required evidence: Golden cases, boundary tests, rule rollback

[Module requirements](../../../../registers/acceptance/specifications/M30.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M30.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M30.json)

<a id="m31"></a>

## M31 Forms and documents

Eligible roles include **Template designer, document approver, authorized signer**.

Design, preview, validate, approve and publish template, signed documents preserve original version and amendments.

template draft → approved → published, document draft → signed → amended, schema version preserved

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M31-S01 Template catalogue · Open template | document-author | rendered | 4 |
| M31-S02 Template editor · Save template draft | document-author | rendered | 1 |
| M31-S03 Template preview and approval · Approve template version | document-author | rendered | 2 |
| M31-S04 Document workbench · Save document draft | document-author | rendered | 4 |
| M31-S05 Document signature and amendment · Sign reviewed document | document-author | rendered | 0 |
| M31-S06 Document archive and print · Print authorized document | document-author | rendered | 0 |

Module-named checks. Python 7 passed. Node 26 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 44 pass. Classes include M31ControlsPgTest, M31DocumentPrintPgTest, M31DocumentSigningPgTest, M31NativeSigningPgTest, M31TemplateDesignerPgTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M31.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M31.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M31.json)

<a id="m32"></a>

## M32 Consent and privacy

Eligible roles include **Privacy officer, authorized care staff, patient where permitted**.

Record directive or other applicable authority, verify scope, enforce restrictions and manage revocation, retention obligations remain separate.

proposed → verified → active → expired/revoked/superseded, purpose, subject and recipient scope

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M32-S01 Consent and privacy overview · Open directive | privacy-intake | rendered | 8 |
| M32-S02 Consent directive capture · Submit directive | privacy-intake | rendered | 0 |
| M32-S03 Consent verification and revocation · Record directive decision | privacy-intake | rendered | 0 |
| M32-S04 Disclosure request review · Authorize scoped disclosure | privacy-intake | rendered | 0 |
| M32-S05 Privacy requests and incidents · Open privacy case | privacy-intake | rendered | 6 |

Module-named checks. Python no attributed case. Node 14 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 29 pass. Classes include PrivacyEvidenceIssuancePgTest, PrivacyGateDeploymentSwitchTest, PrivacyGateHttpIntegrationTest, PrivacyPgIntegrationTest. [client-retests](evidence/client-retests.json) · [service-db](evidence/service-db.json) · [supporting-db](evidence/supporting-db.json)

Control evidence required by the architecture. Unauthorized disclosure: M32/M33 patient/purpose policies, export gates, required evidence: Negative access/proxy/revocation cases

Specified outputs include consent copy.

[Module requirements](../../../../registers/acceptance/specifications/M32.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M32.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M32.json)

<a id="m33"></a>

## M33 Identity and access

Eligible roles include **Security administrator, credentialing approver**.

Verify workforce, grant scoped and expiring access, review and revoke, privileged access is independently approved.

invited → verified → credentialed → active → revoked, role/privilege approval and expiry

The emergency-access review screen rendered with repeated identity API 503 responses in both languages. In the installed sign-in database, the application login owns the database and all four sign-in tables, without row security.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M33-S01 Workforce accounts · Open workforce account | access-approver | rendered | 0 |
| M33-S02 Account onboarding and verification · Activate verified account | access-approver | rendered | 0 |
| M33-S03 Role and permission policy · Submit policy change | access-approver | rendered | 0 |
| M33-S04 Clinical privilege review · Approve scoped privilege | access-approver | rendered | 0 |
| M33-S05 Access reviews and revocation · Revoke selected access | access-approver | rendered | 0 |
| M33-S06 Sessions and authentication security · Revoke session | access-approver | rendered | 0 |
| M33-S07 Emergency access review · Record emergency access review | access-approver | rendered · background HTTP 503 · repeated service HTTP 503 | 0 |

Module-named checks. Python no attributed case. Node 14 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 51 pass. Classes include CredentialStorePgTest, DemoAccountsPgTest, PinPolicyTest, SecretHasherTest, SignInHttpPgTest, SignInLimiterTest, StaffIdTest. [additional-services](evidence/additional-services.json)

[Identity database role and grant-management tests](evidence/identity-db.json)

Control evidence required by the architecture. Unauthorized disclosure: M32/M33 patient/purpose policies, export gates, required evidence: Negative access/proxy/revocation cases

[Module requirements](../../../../registers/acceptance/specifications/M33.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M33.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M33.json)

<a id="m34"></a>

## M34 Audit and provenance

Eligible roles include **Audit reviewer, security investigator, retention approver**.

Search within authorized purpose, inspect evidence and chain, export with control, application users cannot erase audit evidence.

captured → sealed → archived → verified, retention/disposal authorized and evidenced

The audit-relay source coverage test identified consultation, sign-in and statistics-read audit tables without a forwarding or explicit exclusion decision.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M34-S01 Audit search · Search authorized evidence | audit-clerk | rendered | 3 |
| M34-S02 Audit event detail · Inspect related events | audit-clerk | rendered | 0 |
| M34-S03 Clinical provenance timeline · Open original revision | audit-clerk | rendered | 0 |
| M34-S04 Audit evidence export · Create controlled evidence export | audit-clerk | rendered | 3 |
| M34-S05 Retention hold and disposal review · Approve eligible retention action | audit-clerk | rendered | 0 |

Module-named checks. Python 3 passed. Node 11 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 30 pass, 1 failure. Classes include AuditPgIntegrationTest, AuditRelayHttpIntegrationTest, SourceRegistryCoverageTest. [service-db](evidence/service-db.json) · [supporting-db](evidence/supporting-db.json)

Specified outputs include audit export manifest.

[Module requirements](../../../../registers/acceptance/specifications/M34.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M34.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M34.json)

<a id="m35"></a>

## M35 Interoperability

Eligible roles include **Integration operator, authorized partner developer**.

Onboard partner, scope credentials, test contracts, enable traffic, failed messages quarantine and replay requires effect-aware review.

partner onboarded → tested → enabled → suspended → retired, versioned contract and replay controls

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M35-S01 Partner integration directory · Open partner integration | integration-engineer | rendered | 4 |
| M35-S02 Developer API catalogue · Open endpoint documentation | integration-engineer | rendered | 0 |
| M35-S03 Developer application and credentials · Request scoped credentials | integration-engineer | rendered | 0 |
| M35-S04 Integration message monitor · Open message trace | integration-engineer | rendered | 4 |
| M35-S05 Mapping and contract validation · Approve mapping version | integration-engineer | rendered | 3 |
| M35-S06 Quarantine and replay review · Authorize controlled replay | integration-engineer | rendered | 0 |

Module-named checks. Python 4 passed. Node 5 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 25 pass. Classes include IntegrationPgTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Post-restore repeated external action: M35/M40 quarantine/reconcile before resuming, required evidence: Restore older state against newer external ledger

[Module requirements](../../../../registers/acceptance/specifications/M35.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M35.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M35.json)

<a id="m36"></a>

## M36 Devices and gateways

Eligible roles include **Biomedical integrator, device operator**.

Enroll, map, associate patient, validate feeds, identity or clock ambiguity quarantines data before clinical use.

enrolled → mapped → active → quarantined/retired, patient-device association and clock quality

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M36-S01 Device and gateway fleet · Open device | device-enrolment | rendered | 6 |
| M36-S02 Device enrolment and mapping · Submit device enrolment | device-enrolment | rendered | 0 |
| M36-S03 Patient device association · Confirm association | device-enrolment | rendered | 0 |
| M36-S04 Device data review and quarantine · Release validated observation | device-enrolment | rendered | 0 |
| M36-S05 Gateway diagnostics · Run authorized diagnostic | device-enrolment | rendered | 0 |

Module-named checks. Python no attributed case. Node 7 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 18 pass. Classes include M36ApiPgTest, M36PgIntegrationTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Wrong patient/action: M01/M36 identity and wristband/device checks, clinical operations, required evidence: Wrong-ID, merge/unmerge and device reassignment tests

[Module requirements](../../../../registers/acceptance/specifications/M36.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M36.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M36.json)

<a id="m37"></a>

## M37 Notifications

Eligible roles include **Care-team recipient, communications operator**.

Queue and deliver, then separately track acknowledgement, critical escalation requires named clinical responsibility.

queued → delivered → acknowledged, retry/escalate/failed, delivery is not clinical acknowledgement

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M37-S01 Notification inbox · Open notification | notification-composer | rendered | 8 |
| M37-S02 Notification detail and acknowledgement · Acknowledge responsibility | notification-composer | rendered | 0 |
| M37-S03 Communication template and routing · Submit routing change | notification-composer | rendered | 1 |
| M37-S04 Delivery failures and escalation · Resolve delivery failure | notification-composer | rendered | 3 |

Module-named checks. Python 5 passed. Node 14 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 43 pass. Classes include NotificationDeliveryPgTest, NotificationInboxPgTest, NotificationRoleRecipientPgTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Missed critical result: M11/M37 acknowledgement owner and escalation, required evidence: Delivery failure, shift change and non-response drills

[Module requirements](../../../../registers/acceptance/specifications/M37.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M37.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M37.json)

<a id="m38"></a>

## M38 Offline synchronization

Eligible roles include **Local operations, authorized reconciliation reviewer**.

Queue locally, validate ownership and versions, synchronize or conflict, unknown status never appears as saved centrally.

queued → validated → applied/conflicted → reviewed → reconciled, ownership epoch enforced

Offline and device-level behavior requires a real supported handset and reconnection with concurrent changes. The Android privacy plugin is present in source and absent from the examined patient application build configurations.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M38-S01 Offline synchronization status · Inspect pending changes | offline-clerk | rendered | 8 |
| M38-S02 Pending changes queue · Open pending change | offline-clerk | rendered | 0 |
| M38-S03 Synchronization conflict review · Submit reviewed resolution | offline-clerk | rendered | 6 |
| M38-S04 Ownership transfer review · Authorize qualified transfer | offline-clerk | rendered | 0 |
| M38-S05 Reconciliation history · Inspect reconciled record | offline-clerk | rendered | 0 |

Module-named checks. Python no attributed case. Node 19 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 44 pass. Classes include DomainRulesTest, OfflinePgIntegrationTest, SdkInteropFixtureTest. [service-db](evidence/service-db.json)

Control evidence required by the architecture. Conflicting offline records: M38 ownership epochs and conflict queue, required evidence: Partition/reconnect and stale-writer tests

[Module requirements](../../../../registers/acceptance/specifications/M38.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M38.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M38.json)

<a id="m39"></a>

## M39 Tenant and cell fleet

Eligible roles include **Platform operator, release approver**.

Provision, qualify, activate, stage releases and observe, migration freezes and fences before route change.

provisioning → qualified → active → draining → fenced → migrated/retired, one authoritative placement

Two fleet write-fence contract checks failed. Staff sign-in lacks a recorded fence decision. A separate charge-capture connection hit the source guard and sets itself read-only.

The source extraction is missing M39-S06.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M39-S01 Tenant and cell fleet · Open cell | fleet-operator | rendered | 2 |
| M39-S02 Tenant provisioning · Submit provisioning plan | fleet-operator | rendered | 1 |
| M39-S03 Cell qualification · Approve cell activation | fleet-operator | rendered | 0 |
| M39-S04 Fleet release rollout · Start approved staged release | fleet-operator | rendered | 0 |
| M39-S05 Cell migration and routing · Advance permitted migration step | fleet-operator | rendered · background HTTP 503 | 0 |
| M39-S06 System settings · Open record | fleet-operator | rendered | 0 |

Module-named checks. Python 2 failure, 2 passed. Node 10 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 94 pass. Classes include CellEdgeForwarderTest, CellEpochProofTest, CellIsolationPgTest, CellWriteFencePgTest, DomainRulesTest, FleetPgIntegrationTest, GatewayControlPlaneHttpClientTest, GatewayRouteAdmissionTest, PgCellFenceLeaseIntegrationTest, RoutingDecisionGateTest. [service-db](evidence/service-db.json)

[Module requirements](../../../../registers/acceptance/specifications/M39.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M39.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M39.json)

<a id="m40"></a>

## M40 Reliability and recovery

Eligible roles include **SRE, incident commander, recovery approver**.

Monitor, respond, restore in isolation, reconcile and verify before reopening writes or external effects.

protected → monitored → incident → recovered → verified, independent restore evidence

The shipped logical restore drill failed all 21 databases. The separate diagnostic restored all 21 after adding role placeholders and counting true archive table definitions. The physical point-in-time marker test also passed. Site recovery time remains unmeasured.

The source extraction is missing M40-S07.

| Screen and intended action | Demo card | Installed observation | Cards linking from home |
| --- | --- | --- | ---: |
| M40-S01 Service health and capacity · Open incident investigation | reliability-operator | rendered | 4 |
| M40-S02 Incident workspace · Record incident action | reliability-operator | rendered | 4 |
| M40-S03 Backup catalogue and verification · Open backup set | reliability-operator | rendered | 4 |
| M40-S04 Recovery plan and execution · Advance verified recovery step | reliability-operator | rendered | 0 |
| M40-S05 Recovery validation and reopening · Authorize scoped reopening | reliability-operator | rendered | 0 |
| M40-S06 Operational telemetry explorer · Inspect failure trace | reliability-operator | rendered | 0 |
| M40-S07 Backup rules and status · Open record | reliability-operator | rendered | 0 |

Module-named checks. Python no attributed case. Node 11 passed. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)

Java service checks. 54 pass, 1 failure. Classes include ArchiveCipherTest, BackupTargetsContextTest, DomainRulesTest, LogicalBackupRestorePgTest, ReliabilityPgIntegrationTest. [reliability-mounted](evidence/reliability-mounted.json) · [service-db](evidence/service-db.json)

Control evidence required by the architecture. Loss/corruption after recovery: M40 independent backup and reconciliation, required evidence: Full restore with orphan/missing-object detection / Post-restore repeated external action: M35/M40 quarantine/reconcile before resuming, required evidence: Restore older state against newer external ledger

[Module requirements](../../../../registers/acceptance/specifications/M40.json) · [Acceptance matrix](../../../../registers/acceptance/modules/M40.json) · [Workflow wiring](../../../../wiring%20guide/manifests/M40.json)

## Shared screens

| Screen | Observed outcome |
| --- | --- |
| G-S01 Sign in | returned-to-login |
| G-S02 MFA and account recovery | returned-to-login |
| G-S03 Facility role and shift selection | rendered |
| G-S04 Role home and task hub | rendered |
| G-S05 Global patient search | rendered |
| G-S06 Personal settings and accessibility | rendered |
| G-S07 Session lock and reauthentication | session-lock-needs-mutation on first pass. Separate own-session lock returned /login on revisiting the previous home |
| G-S08 Access denied and access request | denial-marker |
| G-S09 Emergency access request | rendered |
| G-S10 Connectivity and service interruption | rendered |
| G-S11 Help and support | rendered |
| G-S12 Not found or retired feature | rendered |

## Specialty packages

| Package | Intended specialty | Framework status | Screens |
| --- | --- | --- | ---: |
| M17-P01 | Obstetrics and gynecology | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P02 | Pediatrics and neonatology | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P03 | Cardiology | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P04 | Dentistry | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P05 | Dermatology | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P06 | Endocrinology and chronic disease | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P07 | Oncology | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P08 | Rehabilitation | EXISTING_NARRATIVE_ENHANCEMENT_PROPOSED | 3 |
| M17-P09 | Ophthalmology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P10 | ENT and audiology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P11 | Nephrology and dialysis | PROPOSED_NOT_REGISTERED | 3 |
| M17-P12 | Psychiatry | PROPOSED_NOT_REGISTERED | 3 |
| M17-P13 | Neurology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P14 | Gastroenterology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P15 | Pulmonology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P16 | Urology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P17 | Rheumatology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P18 | Hematology | PROPOSED_NOT_REGISTERED | 3 |
| M17-P19 | Infectious disease medicine | PROPOSED_NOT_REGISTERED | 3 |
| M17-P20 | Palliative medicine | PROPOSED_NOT_REGISTERED | 3 |

## Cross-module handoffs

Each row identifies a design journey and its dependencies. The tests above provide partial evidence for individual steps. No complete browser-to-database-to-next-actor execution receipt was assigned to these scenario IDs. The original 1,518 scenario verdicts remain in the linked coverage register.

| ID and journey | Normal and exception paths in the design | Canonical steps |
| --- | --- | --- |
| W01 Outpatient visit | Register/provisional if needed, first look before routine payment policy, emergency bypass. Accept handover and atomic eligible claim only with authorized contract, resolve existing encounter or create exactly once. Parallel orders and patient-specific disposition, completion does not close results responsibility. | M01-S01, M01-S03, M03-S01, M03-S03, M03-S05, M04-S01, M04-S02, M05-S01, M05-S02, M05-S04, M01-S02 |
| W02 Scheduled arrival | Conflict -> alternative slot or waitlist, cancel/no-show recorded, no duplicate encounter. | M02-S01, M02-S02, M02-S03, M04-S02, M02-S04 |
| W03 Laboratory | Rejected specimen: recollect, required analytes/QC/verification gate. Critical finding additionally routes M11-S08 (explicit acknowledgement and escalation), noncritical result does not require critical ack. Versioned clinical review and amendments use W35. | M11-S01, M11-S02, M11-S03, M11-S04, M11-S05, M11-S06, M11-S07, M11-S08, M11-S09 |
| W04 Imaging | Screening hold, PACS unavailable, critical report and amendment re-review, modality-specific view within M12. | M12-S02, M12-S03, M12-S04, M12-S05, M12-S06, M12-S07, M12-S01 |
| W05 Medication | Inpatient/authorized administration branch only: M09-S01 → M09-S02 → M09-S03 or M09-S04. Outpatient fulfillment is not administration. Stale safety reassess M08-S07, denied/expired release or unknown response M13-S05, cancellation M08-S06, preserve exact instance, ticket, version and receipt. | M08-S02, M08-S03, M08-S04, M08-S06, M08-S07, M09-S01, M09-S02, M09-S03, M09-S04, M13-S01, M13-S02, M13-S03, M13-S04, M13-S05, M08-S01, M08-S05, M09-S05 |
| W06 Admission to discharge | Bed conflict -> board, transfer -> M04-S05 accepted, pending results assigned after discharge, versioned cancellation. | M04-S02, M04-S03, M04-S04, M04-S05, M04-S06, M04-S07, M10-S02, M10-S03 |
| W07 Payment | Timeout -> original lookup, no duplicate charge, refund/reversal M19-S06, insurance M20, no emergency delay. | M19-S01, M19-S02, M19-S03, M19-S04, M19-S05, M19-S06, M19-S07 |
| W08 Referral | Reject or no acknowledgement retains sender responsibility, external disclosure via M32. Transport and returned advice tracked. | M16-S02, M16-S03, M16-S04, M16-S05, M16-S01 |
| W09 Patient/proxy portal | Patient IdP/subject verification precedes all M18 reads, G-S auth concepts have patient-shell equivalents only. Branch by task, not mandatory sequence. Proxy staff administration M18-S07 separate. Subject switch clears prior data, revoked/expired scope locks, unreleased records blocked, original payment idempotency and lookup. | M18-S01, M18-S02, M18-S03, M18-S05, M18-S07, M18-S08, M18-S09, M18-S04, M18-S06 |
| W10 Surgery | Missing consent/checklist blocks or governed emergency exception, cancellation preserves preparation, counts discrepancy escalates. | M14-S01, M14-S02, M14-S03, M14-S04, M14-S05, M14-S06 |
| W11 Transfusion | Identity/compatibility mismatch blocks, suspected reaction escalation, returned unit reviewed before reuse. | M15-S01, M15-S02, M15-S03, M15-S04, M15-S05, M15-S06 |
| W12 Offline continuity | LAN availability distinct from WAN, device draft not committed. M38-S03 only conflicts, M38-S04 only governed ownership handover. Await durable domain outcome, unknown lookup before retry. | G-S10, M38-S01, M38-S02, M38-S03, M38-S04, M38-S05 |
| W13 Privacy disclosure | Restricted/revoked scope denies, evidence and audit recorded, no automatic chart access. | M31-S06, M32-S01, M32-S02, M32-S03, M32-S04 |
| W14 Platform recovery | Missing fence/audit/object/key evidence blocks reopening, egress remains disabled until reconciled. | M40-S01, M40-S02, M40-S03, M40-S04, M40-S05 |
| W15 Nursing shift and handover | Due doses require identity verification, actual outcomes and exceptions. Incoming nurse must accept, overdue care remains owned. | M06-S01, M09-S01, M10-S01, M10-S02, M10-S03, M10-S04, M10-S05 |
| W16 Procurement and stores | Maker-checker, mismatched receipt quarantined, stock issue and invoice payment separate, no invented ledger. | M21-S01, M21-S02, M21-S03, M21-S04, M21-S05, M22-S02, M22-S03, M22-S05, M21-S06, M22-S01, M22-S04 |
| W17 Equipment qualification | Failed safety/calibration keeps out of service, approved device enrollment and association separate. | M23-S01, M23-S02, M23-S03, M23-S04, M23-S05, M36-S01 |
| W18 HR and payroll | Shift and employment not grant, gate witness/pending scan, independent payroll approval and actual payment reconciliation. | M24-S01, M24-S02, M24-S03, M24-S04, M24-S05, M24-S06 |
| W19 Transport | No available crew/vehicle, stale location, failed handover, actual outcome, no inferred arrival. | M25-S01, M25-S02, M25-S03, M25-S04, M25-S05 |
| W20 Dietary delivery | New restrictions or fasting after cutoff, wrong tray/patient, no delivery until verified. | M26-S01, M26-S02, M26-S03, M26-S04 |
| W21 Mortuary custody | Uncertain identity, legal hold, missing independent approval or custody mismatch, physical release distinct from permission. | M27-S02, M27-S03, M27-S04, M27-S05, M27-S01 |
| W22 Hospital configuration | Review dependent workflows, active capacity/slots, effective dates, authorized independent publication or controlled rollback. | M02-S05, M29-S01, M29-S02, M29-S03, M29-S04 |
| W23 Clinical content | No unapproved clinical content, fixture failures block, versioned activate/rollback, affected order reassessment. | M08-S07, M30-S01, M30-S02, M30-S03, M30-S04, M30-S05 |
| W24 Access administration | Requests and independent review only when applicable, M33-S06 session security and M33-S07 emergency access are separate branches with explicit purpose, duration, audit and revocation, no admin chart access or self-grant. | M33-S01, M33-S02, M33-S03, M33-S04, M33-S05, M33-S06, M33-S07 |
| W25 Device and integration | Unknown mapping/device/patient association or external effects -> quarantine, reviewed replay and reconciliation. | M35-S01, M35-S03, M35-S04, M35-S05, M35-S06, M36-S02, M36-S03, M36-S04 |
| W26 Document lifecycle | Sample-only until independent approval, verified subject and signer, immutable signed version, approved amendment, authorized reprint. | M31-S01, M31-S02, M31-S03, M31-S04, M31-S05, M31-S06 |
| W27 Reporting and finance analysis | Denominator, suppressed/stale data and exact currency, separate scope approval and export audit. | M28-S01, M28-S02, M28-S03, M28-S04, M28-S05, M34-S04 |
| W28 Platform release and migration | Signed artifact, independent qualification and fencing, unsupported adapter and unknown effect block, no force reopen. | M39-S01, M39-S02, M39-S03, M39-S04, M39-S05, M40-S05 |
| W29 Audit and retention | Disclosure/redaction, integrity evidence, legal hold and independent approval, no destructive action in design. | M34-S01, M34-S02, M34-S03, M34-S04, M34-S05 |
| W30 Communications | Delivery states separate from clinical review, consent and route approved, failures escalate, owner clinical tasks remain assigned. | M37-S01, M37-S02, M37-S03, M37-S04 |
| W31 Emergency intake and clinician transfer | Emergency access/identity as governed, no payment prerequisite, reassessment and accepted receiving clinician, no stale claim. | M03-S01, M03-S02, M03-S03, M03-S04, M03-S05, M04-S02 |
| W32 Insurance adjudication | Service-date coverage, unknown/denial/expiry, independent dispute resolution, claim receipt not payment. | M20-S01, M20-S02, M20-S03, M20-S04, M20-S05, M20-S06 |
| W33 Specialty episode | All 8 packages: assessment -> treatment using shared orders -> follow-up, no unapproved protocol, no duplicate episode. | M17-S01, M17-S02, M17-S03, M17-S04, M17-P01-S01, M17-P01-S02, M17-P01-S03, M17-P02-S01, M17-P02-S02, M17-P02-S03, M17-P03-S01, M17-P03-S02, M17-P03-S03, M17-P04-S01, M17-P04-S02, M17-P04-S03, M17-P05-S01, M17-P05-S02, M17-P05-S03, M17-P06-S01, M17-P06-S02, M17-P06-S03, M17-P07-S01, M17-P07-S02, M17-P07-S03, M17-P08-S01, M17-P08-S02, M17-P08-S03 |
| W34 Patient identity correction and merge | Demographic correction distinct from identity merge, M01-S05 → M01-S06 is separate evidence/independent decision branch. Preserve reversible lineage and notified source owners, reauthorize affected contexts. Never auto-merge. | M01-S01, M01-S03, M01-S04, M01-S05, M01-S06 |
| W35 Released result review and correction | Clinician receives released version through authorized read-only projection. Critical branch M11-S08, communication M37-S01/M37-S02, dedup by source/report/version. Explicit clinical review/owner acceptance only on verified contract. New amendment reopens review, follow-up after discharge persists, notification read is not review. | M05-S01, M05-S02, M05-S04, M11-S08, M11-S09, M12-S07, M37-S01, M37-S02 |
| W36 Session and scope switch | Reauthorize subject/role/cell/assignment before reads, purge old context and late requests, refused/partial logout stays locked, no direct staff URLs in patient shell. | G-S03, G-S04, G-S05, G-S07 |
| W37 Authority evidence | Request scoped proof, independent issue/reject, signed receipt and expiry, separate revocation. Missing issuer commissioning, wrong version/scope or self-issue blocked. | M16-S02, M27-S01, M32-S03 |
| W38 On-duty notification routing | Authorized proposer and independent activation, verified roster/resource and escalation target. Failed delivery escalates, receipt separate from owner clinical action. | M37-S01, M37-S02, M37-S03, M37-S04 |
| W39 Governed facility setting review | Use §15 exact setting index, owner binding, proposed/current comparison, version and independent approver. No auto-default unsupported acuity, failed/stale review leaves active config unchanged. | M29-S01, M29-S04 |
| W40 Scheduled backup and controlled restore | Schedule/target/key reference, successful and artifact verified distinct. Request/independent approval/atomic execution, restore receipt alone not reopening, checksum/key/scope/fence/audit failures block. | M40-S03, M40-S04, M40-S05 |
| W41 Pending results and accepted care handover | Before discharge/transfer, list outstanding investigations and tasks, assign receiving responsible clinician, accepted handover, due date and escalation. Do not suppress unresolved work after discharge, no mandatory closure before all reports if clinical disposition allows. | M04-S02, M04-S06, M04-S07, M16-S04, M16-S05 |
| W42 Governed programme indicators | MAL-F-P01, UHC-F-P12, FIN-F-P13 only after approved definitions, independent review, denominator, completeness, crosswalk, suppression and provenance. No invented computed numbers. | M28-S01, M28-S02, M28-S04, M28-S05 |
| W43 UHC adapter commissioning and refusal | Use X-F-P01 and UHC-F-P02/P03/P04/P05 adapter contracts, off by default and independent activation. Unknown coverage if refused/unreachable, emergency care unaffected. | M20-S01, M20-S02, M29-S01, M29-S04 |
| W44 Programme finance close | FIN-F-P08 ageing and FIN-F-P12 monthly close name reviewed reports, independent approval and locked period. FIN-F-P13 expenditure feed reads M19 ledger, incomplete crosswalk shows unknown. No full GL inference. | M19-S07, M28-S03, M28-S04 |
| W45 Document binding and issuance | Resolve registry-qualified template, exact source record and version. Sample vs bound preview vs issued rendition distinct, six bound codes remain issuance-gated, no official signature or print from sample. Revoked/wrong subject denied. | M31-S01, M31-S04, M31-S05, M31-S06 |
| SW01 OHN exchange | Connection -> reviewed policy/mapping -> outgoing/incoming messages -> receipt/reconciliation, identity links separately reviewed. Real exchange denied until gate, local care remains available, quarantine/revision at source, no payload edits. | See supplemental surfaces |
| SW02 Surveillance | Signal -> governed case class/notification -> corrections -> reviewed periodic report. No unapproved definition, zero only complete period and no cases, correction creates revision. | See supplemental surfaces |
| SW03 Malaria programme | Screening -> owner order/result -> case classification -> shared care/admission -> outcome/prevention/vaccine/commodity/report. No invented clinical rules or vaccine schedules, verified owner links, report correction. | See supplemental surfaces |
| SW04 UHC | Verified identity/coverage -> assisted enrollment/eligibility/estimate -> authorization/access -> consumption/subsidy/contribution -> appeal/report. Unknown coverage and unlinked OHN explicit, emergency care not blocked, independent grievance review. | See supplemental surfaces |
| SW05 Facility finance | Owner charge/invoice/payment/claims -> reconciliation/remittance/ageing -> cost-centre/financing report. No duplicate ledger or guessed financial values, unknown payments reconciled. | See supplemental surfaces |
| SW06 SEDM installation | Discover and preflight -> reviewed configuration -> immutable plan -> independent signed approval and authorized host changes -> execute -> health/synthetic/acceptance -> summary. Unsupported adapter explicit, failed check blocks, unknown effect requires approved recovery, no prototype host execution. | See supplemental surfaces |
| SW07 Gate attendance | Approved self or assisted mode -> IN/OUT -> scan -> witness -> server receipt -> personal workday. Wrong mode, permission, off-network, missing witness or unknown response -> explicit refusal/pending original key, no invented attendance. | See supplemental surfaces |
| W46 Authentication, recovery, refusal and safe help | Trusted issuer and facility assignment verified, no credentials outside provider. Sign-in recovery/denied/not found/help are independent branches, not required sequential steps. | G-S01, G-S02, G-S03, G-S04, G-S08, G-S07, G-S11, G-S12 |
| W47 Personal preferences and accessibility | Authorized user can adjust personal display preference without changing clinical policy or other users’ settings. | G-S06 |
| W48 Policy-governed emergency access | Approved emergency exception request has purpose, exact scope, duration and audit. No implicit grant, authorizer is owner policy. | G-S09, M33-S07 |
| W49 Observation capture, verification and correction | Keep source/unit/occurrence and verification separate, review flagged data, correct via immutable history. No unapproved normal values. Device association/alert routing conditional. | M06-S01, M06-S02, M06-S03, M06-S04, M06-S05 |
| W50 Allergy documentation and reconciliation | Record verified evidence, reconcile discrepancies, retain original history and review impacted orders. Unknown differs from no known allergy. | M07-S01, M07-S02, M07-S03, M07-S04, M07-S05 |
| W51 Pharmacy stock and expiry | Authorized receipt/return/adjustment only, batch, unit, location, expiry and independent decision where required. Stock reservation is not physical handover. | M13-S06, M13-S07 |
| W52 Clinical note and diagnosis lifecycle | Preserve patient/encounter context, draft and diagnosis are distinct from signature and completion, signed note immutable, amendment linked and separately authorized. | M05-S01, M05-S02, M05-S03, M05-S04, M05-S05 |
| W53 Privacy incident and correction request | Triage privacy incident/request by authority and purpose, track response deadline, redaction and approved disclosure/correction, no unrestricted access. | M32-S05, M32-S04 |
| W54 Developer contract and gateway diagnostics | Authorized contract lookup and redacted diagnostics are separate read/review branches, test environment, credential rotation and device mapping governed, never expose secret/PHI. | M35-S02, M35-S05, M36-S05 |
| W55 Operational telemetry and incident investigation | Read scoped telemetry, correlate incident and observe owner recovery evidence, stale or missing signal is unknown, no raw patient data or credentials. | M40-S06, M40-S02, M40-S01 |
| W56 Database and endpoint failover qualification | Synthetic automatic failover is opt-in and not hospital qualification. Site operation must use approved provider/policy, one writable owner, positive fencing, independent evidence, exact operation and reconciliation. Reopen only when all gates permit. | M40-S01, M40-S02, M40-S04, M40-S05 |
| SW08 Deployment-manager operational administration | Local management operation selected, never execute a host change from Fable, actual owner provider, immutable plan and approval required. | See supplemental surfaces |
