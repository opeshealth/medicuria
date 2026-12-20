# Reception (drawing 4) certification report — DRAFT

**Status: nothing is certified yet.** No journey below has been tested in a signed-in browser. The parity tracker `registers/drawing-parity/4-reception.json` was re-checked by reading code only (20 Dec 2026, main 207f8352e); every item carries `"browserTested": false`. A code reading, a CI run or a rendered page is not clinical, legal or production approval.

## Tracker after code verification

| | Before | After |
|---|---|---|
| BUILT_WIRED | 654 | 1015 |
| BUILT_UNWIRED | 205 | 149 |
| MISSING | 316 | 11 |
| Duplicates (`duplicateOf`) | — | 268 |
| Drawing defects (Stock requests / Help copies of Arrivals) | — | 19 |
| Distinct items (no duplicates, no defects) | — | 888: 858 wired, 30 unwired, 0 missing |
| Browser-tested | 0 | 0 |

## Known open gaps (from audits A and B, to fix before certifying)

1. Every reception print is client-side: write an M31 print record (operations-core DocumentPrintApi); registration form needs a server print path.
2. PrintPreview lacks the drawn "FR + EN" bilingual option.
3. Tasks: wire nursing `accept`/`perform` (Doing/Done), use `/my-tasks`; no `reopen` command exists.
4. Messages "Sent": no `GET /api/v1/operations/connectors/M37/sent`.
5. Incidents: no `PRIVACY_BREACH` category (mapped to OTHER).
6. Check-in point Block, Floor and Department lists are hardcoded (ReceptionWorkflows.tsx:46, 422-423): make them facility settings.
7. Registration default language `fr` hardcoded (ReceptionPages.tsx:521); emergency "consent not possible now" records no follow-up.
8. ConsentCell reads 100 directives and filters in the browser: needs `GET /api/v1/privacy/directives?subjectRef=`.
9. Appointment panel Where/Reason/Reminders show "—"; slots Doctor column not joined to staff resources; appointment slip only for today's rows.
10. Stock: Save draft / Confirm receipt disabled (no M22 DRAFT or receive state). The drawn Stock requests screen is a copy of Arrivals (drawing defect).

## Journeys and test checklist

Fill each cell with PASS, FAIL (with note) or N/A after browser testing, with the commit tested.

### 1. Registration (Register patient)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 2. Patient search (Patients)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 3. Confirm identity

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 4. Visits (arrival to visit, walk-in, payment hand-off)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 5. Appointments: calendar, booking, waiting list, clinic slots

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 6. Today's queue

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 7. Check-in points (wizard, poster, door card)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 8. Waiting-room screen (and per-point display)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 9. Patient phone (self check-in)

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 10. Patient documents and prints

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 11. Messages

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 12. My workday

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 13. Tasks

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 14. Handover

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 15. Incidents

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 16. Team & roster

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 17. Reports

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 18. Help

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

### 19. Stock requests

| Check | Result | Evidence / note |
|---|---|---|
| Signed-in browser (reception role), real API and PostgreSQL | | |
| Save, then reload: data persists | | |
| Retry after a lost reply makes no duplicate | | |
| Wrong role refused | | |
| Wrong facility refused | | |
| Queues/lists update | | |
| English | | |
| French | | |
| Desktop width | | |
| Phone width | | |
| Screenshots | | |
| Accessibility evidence (axe, keyboard) | | |

## Sign-off

| Role | Name | Date | Commit |
|---|---|---|---|
| Tester | | | |
| Owner | | | |

## Owner decisions still open (not decided by agents)

| # | Question | Built for now (changeable) |
|---|---|---|
| 1 | Who may reopen a performed nursing task? | The nurse who recorded the outcome, or a supervisor holding `nursing_task:cancel`. Awaiting the owner. |
| 2 | What should the drawing's "Stock requests" screen in Reception be? The drawn screen is a copy of Arrivals. | The real M22 department stock request page is shown, with draft and receipt being added. Awaiting the owner. |
| 3 | Time zone on live: confirm the hospital time zone setting for app.medicuria.com. | Default Africa/Douala. Awaiting the owner. |
| 4 | French wording: where the drawing's French is wrong (gender/grammar, e.g. severity levels, "Parti dans"), use the drawing's words or the corrected French? | Corrected French kept for those few labels. Awaiting the owner. |
| 5 | Leave-with-unsaved-changes warning on Reception forms: not in the drawing and no shared component exists. Add one (changes how the screens behave/look)? | Not built. The browser test keeps the check and reports it as an open owner decision. Awaiting the owner. |
| 6 | Live time zone value and the new time-zone connection keys in /opt/medicuria/live.env. | Code reads the admin setting; nothing written to live data or live.env. Awaiting the owner. |
| 7 | Emergency visits defer payment (m03.reception.emergencyVisitBypassesPayment) and where the consultation fee is charged (m19.consultationFee.chargePoint). | Shipped at defaults (off; charged at triage) on demo and live. Awaiting the owner to switch either. |

## Wrong-facility refusal evidence

Each backend read or write that the Reception workspace uses, with the PostgreSQL test (restricted runtime role, FORCE RLS) that runs two facilities or tenants and shows the other facility is refused or sees nothing. Methods marked **(new)** (2026-12-20) were added for this certification. They compile with JDK 25 (`mvn -o test-compile`). They have **not yet run against PostgreSQL**: they pass only after their CI lane is green.

| Endpoint (BFF → backend) | Test class#method | What it asserts | CI workflow |
|---|---|---|---|
| registry register / read `POST,GET /api/v1/clinical/patients[/{id}]` | PatientRegistryHttpPgIntegrationTest#theBoundaryFailsClosed | GET of a patient from another facility returns 404; forged scope headers and body fields return 400 | m01-registration-ci (clinical-core list) |
| registry page `GET /patients?order=recent`, counts `/patients/counts`, demographics update | PatientRegistryHttpPgIntegrationTest#receptionReadsAndWritesOfAnotherFacilitysPatientAreRefusedOrEmpty **(new)** | another facility's page does not list the patient; its counts total is 0; its demographics update returns 404; the patient's revision stays 1 and no identity event is written from facility B | m01-registration-ci |
| registry page (recent) | PatientRecentPagePgIntegrationTest#newestRegistrationFirstPagedAndFacilityScoped | the page is scoped to the facility | m01-registration-ci |
| registry search / merge requests | PatientRegistryHttpPgIntegrationTest#aMergeRequestKeyReusedForADifferentRequestIsRefused | another facility cannot see the stored request (404) | m01-registration-ci |
| registry attributes `/patients/attributes/{id}` | PatientAttributePgIntegrationTest#wrongRoleCrossFacilityAndRetiredCodeAreRefused | a write or read from another facility is refused | m01-registration-ci |
| registry reception-settings `GET,POST /patients/reception-settings` | PatientReversalAndProofPgIntegrationTest#receptionSettingsOfAnotherFacilityAreItsOwnAndNeverOverwriteThisOne **(new)**; #anAdministratorChangesTheReceptionSettingsAndEachFacilityKeepsItsOwn | facility B reads version 0 and the shipped defaults, never A's lists; B writing over A's version 1 gets stale_revision; B's own write makes B's version 1; A keeps exactly one version with its own values | m01-registration-ci (clinical-core list) |
| consultation arrivals queue `GET`, check-in `POST`, cancel | FacilityDayBoundaryPgIntegrationTest#anotherHospitalSeesNoArrivalAndCannotCheckInAtOrCancelOne **(new)**; #theTwoHospitalsCountTheirDaysApart | another hospital's queue does not show the arrival; a check-in at the first hospital's point gets 404 not_found and writes nothing; cancel returns 404 and the arrival is unchanged; queue numbers are counted per hospital | m03-triage-pg18 |
| consultation arrivals identify `/{id}/identify` | TriageArrivalGatePgIntegrationTest#arrivalIsRefusedForMergedForeignAndUnknownPatientsWithOneNonLeakingErrorAndNothingWritten | a foreign-facility patient is refused with one non-leaking error and nothing is written | m03-triage-pg18 / m01 |
| consultation points list / update / rotate / staff | FacilityDayBoundaryPgIntegrationTest#anotherHospitalNeitherListsNorChangesThisHospitalsPoint **(new)** | B's point list does not show A's point but does show B's own; update, QR rotate and staff assign from B get not_found; A's point is unchanged (active, revision 1) | m03-triage-pg18 |
| scheduling appointments / slots / waitlist page, appointment actions | SchedulingConcurrencyIsolationIntegrationTest#anotherCellOrFacilityCannotReadBookOrTransitionAnything; #patientProofFromAnotherPatientOrFacilityCannotBeUsed | lists of resources, slots, appointments and waitlist are empty for another facility; confirm, reschedule, book and slot from another facility are refused | m02-scheduling-pg18 |
| privacy directives | PrivacyPgIntegrationTest#commandIdempotencyAndCrossFacilityCannotLeak | another facility cannot read or replay directives | m32-privacy-pg18 |
| privacy consent-followups list / close | ConsentFollowupsPgTest#openRetryWorklistAutoCloseAndIsolation | another facility sees no follow-ups and cannot close one | m32-privacy-pg18 |
| operations M37 inbox | NotificationInboxPgTest#eachPersonReadsOnlyTheirOwnMessagesNewestFirst | another cell sees an empty inbox; another facility's message is hidden by RLS | five-operational-integrations-ci |
| operations M37 sent | NotificationInboxPgTest#eachPersonSeesOnlyWhatTheySent | another facility's message is hidden by RLS | five-operational-integrations-ci |
| operations M31 prints summary `/M31/documents/prints/summary` | M31DocumentPrintPgTest#thePrintSummaryOfAnotherFacilityCountsNothingFromThisOne **(new)** | the same person at another facility sees mineTotal 0 and facilityTotal 0 | five-operational-integrations-ci |
| operations M31 print release / document | M31DocumentPrintPgTest#theServerDecidesPermissionAndScope; M31PrintReleasePgTest#verificationIsScopedAndRevealsNoPatientData | release and document from another facility return not_found; the archive is empty; verification does not match in another facility | five-operational-integrations-ci |
| operations M22 stock requests + reception-unit | StockRequestDraftReceiptPgTest#anotherFacilityCannotSeeOrChangeStockRequestsOrReadTheReceptionUnit **(new)** | the same person at another facility lists none, gets not_found, cannot save the draft (nothing is written) and does not read this facility's reception-unit setting | five-operational-integrations-ci |
| operations M22 items / stores | StockOfficeCommandsPgTest (two "another facility sees nothing" assertions) | another facility sees no stock | five-operational-integrations-ci |
| hr rosters, rosters/shifts, me/workday | HrPgIntegrationTest#rostersUnitShiftsAndWorkdayOfAnotherFacilityAreRefused **(new)**; #crossHospitalAndCrossFacilityAccessIsImpossible | the roster returns not_found; the roster list total is 0; unit shifts return not_found; the same person's workday at another facility returns permission_denied; staff and payroll are refused across cell and facility | m24-hr-ci |
| hr gate/access | HrPgIntegrationTest#crossHospitalAndCrossFacilityAccessIsImpossible (RLS on all hr tables) | no scope gives no rows; a forged insert is refused | m24-hr-ci |
| nursing tasks (ward list, create, commands) | NursingTaskPgIntegrationTest#isolationRolesAndPlanLinkage | tasks are isolated by facility and tenant | m10-nursing-gated-ci |
| nursing handover-notes list / create / acknowledge | NursingHandoverPgIntegrationTest#handoverNotesAreRefusedAcrossFacilitiesAndTenants **(new)** | inbox, unit and mine lists are empty from another facility or tenant (even for the addressee's own id); acknowledge returns not_found; the note stays OPEN | m10-nursing-gated-ci |
| incidents report / list / follow-up | IncidentFacilityPgIntegrationTest#anIncidentIsInvisibleAndUnchangeableFromAnotherFacilityOrTenant **(new class)** | the mine and unit lists do not show it from another facility (same person) or tenant; follow-up returns not_found; nothing is written | m10-nursing-gated-ci (added to -Dtest and m10-nursing.txt, clinical-core.txt) |
| programmes identity/health-id-links | HealthIdLinksPgTest#onlyIssuedRowsOfTheCallersFacilityNewestFirst | another facility's issued Health ID is not returned | programmes-exchange-ci |
| programmes identity-links, identity-links/counts | ExchangePgIntegrationTest#identityLinksAndCountsOfAnotherFacilityAreInvisibleAndUndecidable **(new)** | another facility counts 0, lists nothing and cannot decide the link; the link stays PROPOSED | programmes-exchange-ci |

Every Reception endpoint listed has a two-facility test. No new test here has run on PostgreSQL yet.
