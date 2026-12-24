# Reception (drawing 4) certification report — DRAFT

**Status: nothing is certified yet.** No journey below has been tested in a signed-in browser. The parity tracker `registers/drawing-parity/4-reception.json` was re-checked by reading code only (20 Dec 2026, main 207f8352e), then again on branch reception/gaps-round1 after ddf928e47; every item carries `"browserTested": false`. A code reading, a CI run or a rendered page is not clinical, legal or production approval.

## Tracker after code verification

| | First audit | 20 Dec code pass (main 207f8352e) | Re-check (reception/gaps-round1, after ddf928e47) |
|---|---|---|---|
| BUILT_WIRED | 654 | 1015 | 1156 |
| BUILT_UNWIRED | 205 | 149 | 8 |
| MISSING | 316 | 11 | 11 |
| Distinct items (no duplicates, no defects) | — | 888: 858 wired, 30 unwired | 888: 888 wired, 0 unwired, 0 missing |
| Drawing defects (Stock requests / Help copies of Arrivals) | — | 19 | 19 (all 8 unwired and 11 missing items are these copies) |
| Browser-tested | 0 | 0 | 0 |

Each item now has `browserTestStep`: the browser test step that proves it, or "no browser step". 102 items have no step (mostly sidebar entries); `browserTested` stays false until CI or demo runs set it.

## Gaps closed since the first audit (code evidence)

1. Prints: the preview records an M31 print release after each print (`ReceptionWorkflows.tsx:528-566`, `POST /api/operations/proxy/M31/print-releases`).
2. "FR + EN" option in the print preview (`ReceptionWorkflows.tsx:570`, `ReceptionOutputs.tsx:29`).
3. Tasks Doing/Done/Reopen wired to nursing `accept`/`perform`/`reopen` (`ReceptionPages.tsx:1191-1235`; V1147).
4. Incidents send `PRIVACY_BREACH` (`ReceptionPages.tsx:1410`; clinical-core V1147).
5. Check-in point Block, Floor and Department lists come from settings (`ReceptionWorkflows.tsx:426,501-502`).

## Still missing

- No distinct drawn item is missing. The 19 open entries are copies of Arrivals drawn under Stock requests and Help (drawing defects); the real M22 stock request page is shown instead (setting `m01.reception.stockRequestsScreen`).
- Nothing is browser-tested yet. Of the two-facility PostgreSQL tests below, the M01 registry ones passed in CI (run 50692018271); the rest are pending CI.

## Journeys and test checklist

Fill each cell with PASS, FAIL (with note) or N/A after browser testing, with the commit tested.

### 1. Registration (Register patient)

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): arrivals: `register-all-fields-consent-followup`, `register-replay-no-duplicate`, `wrong-role-refused`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): arrivals: `patient-search`; queue: `patients-list`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): arrivals: `confirm-identity-registered`, `identify-reload-replay-stage`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): arrivals: `walk-in-add`, `walk-in-reload-replay`, `call-callagain-gonein`, `remove-arrival`, `print-ticket-release`, `print-arrivals-register-release`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): nav-m02: `clinic-slots-publish-block`, `book-save-readback`, `reload-sees-booking`, `retry-no-duplicate`, `panel-confirm-cancel`, `waitlist-add`, `foreign-patient-refused`, `appointments-print-today-list`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): queue: `queue-by-service`, `queue-call-next`, `queue-print-release`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): queue: `points-new-wizard-db`, `points-reload`, `points-edit`, `points-poster-door-card`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): queue: `waiting-room-screen`, `setting-display-locale`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): queue: `self-check-in-no-duplicate`, `identify-self-arrival`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): queue: `documents-print-release`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `messages-compose-sent-chip`, `messages-open-marks-read-reply`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `workday`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `tasks-add-doing-done-reopen`, `tasks-consents-close-followup`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `handover-note-acknowledge`, `handover-print-preview`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `incidents-each-kind-privacy`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `team-roster-date`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `reports-load`, `reports-print-daily`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `help`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

Test steps (`tests/e2e_reception_*_browser.cjs`, `tests/e2e_nav_m02_browser.cjs`): staff: `stock-draft-edit-submit`, `stock-issue-short-receipt`, `stock-earlier-requests`, `stock-self-receipt-refused`. Every journey also runs `no-horizontal-overflow` and `wrong-role-refused` in EN and FR at desktop and phone width.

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

## Decisions made configurable

The owner decided (20 Dec): hospital local time is Africa/Douala, and every other open question is a setting. Each ships at the default below. Administrators change it in the admin panel (facility settings); every change is audited.

| Decision | Setting key | Default | Where admins change it | Permission |
|---|---|---|---|---|
| Who may reopen a performed nursing task | `m10.taskReopen.allowedBy` | `OUTCOME_AUTHOR_OR_SUPERVISOR` (other value `DISABLED`) | Admin settings, nursing workflow rules | `clinical:workflow_rules` |
| What the drawn "Stock requests" screen shows | `m01.reception.stockRequestsScreen` | `STOCK_REQUESTS` (real M22 page; other value `HIDDEN`) | Admin settings, Reception (M01-S01) | `m01:configure` |
| French wording where the drawing's French is wrong | `m01.reception.frenchWording` | `CORRECTED` (other value `DRAWING`) | Admin settings, Reception (M01-S01) | `m01:configure` |
| Leave-with-unsaved-changes warning | `m01.reception.unsavedChangesWarning` | `OFF` (other value `ON`) | Admin settings, Reception (M01-S01) | `m01:configure` |
| Registration default language | `m01.reception.defaultRegistrationLanguage` | `fr` | Admin settings, Reception (M01-S01) | `m01:configure` |
| Check-in point departments / blocks / floors | `m01.reception.pointDepartments`, `.pointBlocks`, `.pointFloors` | hospital lists shipped in `registers/facility-settings.d/reception.json` | Admin settings, Reception (M01-S01) | `m01:configure` |
| Date and number display locale | `m01.facility.displayLocaleFr`, `m01.facility.displayLocaleEn` | `fr-CM`, `en-CM` | Admin settings, Reception (M01-S01) | `m01:configure` |
| Waiting-room "Earlier" line length | `m03.queueDisplay.earlierCount` | `6` | Admin settings, consultation queue | `consultation:manage` |
| Emergency visits defer payment (pay later) | `m03.reception.emergencyVisitBypassesPayment` | `false` | Admin settings, clinical workflow rules | `clinical:workflow_rules` |
| Where the consultation fee is charged | `consultation_fee_charge_point` | charged at reception | Billing → M19 card | `m19:config` |
| Hospital time zone | facility time-zone settings (`m13/m18/m24.facilityTimeZone`) | `Africa/Douala` (owner confirmed) | Admin settings, facility | facility configure permission |

## Settings proven both ways

Each row is a browser step that switches the setting, checks the screen, and switches it back. Fill the results after the run.

| Setting | Values | Test step | EN result | FR result | Commit |
|---|---|---|---|---|---|
| `m01.reception.unsavedChangesWarning` | ON / OFF | arrivals: `setting-unsaved-warning-on/off`; nav-m02: same | | | |
| `m01.reception.defaultRegistrationLanguage` | en / fr | arrivals: `setting-registration-language-en/fr` | | | |
| `m01.reception.pointDepartments/Blocks/Floors` | custom / shipped | queue: `setting-point-lists-both-ways` | | | |
| `m01.facility.displayLocale*` | custom / default | queue: `setting-display-locale` | | | |
| `m01.reception.stockRequestsScreen` | HIDDEN / STOCK_REQUESTS | staff: `setting-stock-screen-hidden/stock_requests` | | | |
| `m01.reception.frenchWording` | DRAWING / CORRECTED | staff: `setting-french-wording-drawing/corrected` (FR only) | n/a | | |
| `m10.taskReopen.allowedBy` | DISABLED / OUTCOME_AUTHOR_OR_SUPERVISOR | staff: `setting-task-reopen-disabled/outcome_author_or_supervisor` | | | |
| `m03.queueDisplay.earlierCount` | custom / default | queue: `setting-earlier-count-both-ways` | | | |
| `m03.reception.emergencyVisitBypassesPayment` | true / false | arrivals: `setting-emergency-pay-later-both-ways` | | | |
| `consultation_fee_charge_point` | other / default | arrivals: `setting-charge-point-both-ways` | | | |

## Live limits

- Hospital time zone on live **will be set to Africa/Douala** through the audited admin setting, after the live backup (owner approved, 20 Dec).
- Every other new setting stays at its default on live, including pay-later (`m03.reception.emergencyVisitBypassesPayment = false`) and the consultation fee charge point (default, at triage).
- No seeds: no test or patient data is written to live.

## Wrong-facility refusal evidence

Each backend read or write that the Reception workspace uses, with the PostgreSQL test (restricted runtime role, FORCE RLS) that runs two facilities or tenants and shows the other facility is refused or sees nothing. Methods marked **(new)** (2026-12-20) were added for this certification. They compile with JDK 25 (`mvn -o test-compile`). The M01 registration lane ran on ddf928e47 (run 50692018271) and passed: PatientRegistryHttpPgIntegrationTest 7/7, PatientReversalAndProofPgIntegrationTest 13/13, PatientRecentPagePgIntegrationTest 2/2, CellWriteFencePgIntegrationTest 9/9; migrations V1148–V1155 applied cleanly. That run's only 5 failures are main's known bed-projection set (also failing on main, run 50665275532). Tests in other CI lanes are marked pending CI until their runs are confirmed.

| Endpoint (BFF → backend) | Test class#method | What it asserts | CI workflow | Result |
|---|---|---|---|---|
| registry register / read `POST,GET /api/v1/clinical/patients[/{id}]` | PatientRegistryHttpPgIntegrationTest#theBoundaryFailsClosed | GET of a patient from another facility returns 404; forged scope headers and body fields return 400 | m01-registration-ci (clinical-core list) | PASSED on ddf928e47, m01-registration-ci run 50692018271 |
| registry page `GET /patients?order=recent`, counts `/patients/counts`, demographics update | PatientRegistryHttpPgIntegrationTest#receptionReadsAndWritesOfAnotherFacilitysPatientAreRefusedOrEmpty **(new)** | another facility's page does not list the patient; its counts total is 0; its demographics update returns 404; the patient's revision stays 1 and no identity event is written from facility B | m01-registration-ci | PASSED on ddf928e47, m01-registration-ci run 50692018271 |
| registry page (recent) | PatientRecentPagePgIntegrationTest#newestRegistrationFirstPagedAndFacilityScoped | the page is scoped to the facility | m01-registration-ci | PASSED on ddf928e47, m01-registration-ci run 50692018271 |
| registry search / merge requests | PatientRegistryHttpPgIntegrationTest#aMergeRequestKeyReusedForADifferentRequestIsRefused | another facility cannot see the stored request (404) | m01-registration-ci | PASSED on ddf928e47, m01-registration-ci run 50692018271 |
| registry attributes `/patients/attributes/{id}` | PatientAttributePgIntegrationTest#wrongRoleCrossFacilityAndRetiredCodeAreRefused | a write or read from another facility is refused | m01-registration-ci | pending CI |
| registry reception-settings `GET,POST /patients/reception-settings` | PatientReversalAndProofPgIntegrationTest#receptionSettingsOfAnotherFacilityAreItsOwnAndNeverOverwriteThisOne **(new)**; #anAdministratorChangesTheReceptionSettingsAndEachFacilityKeepsItsOwn | facility B reads version 0 and the shipped defaults, never A's lists; B writing over A's version 1 gets stale_revision; B's own write makes B's version 1; A keeps exactly one version with its own values | m01-registration-ci (clinical-core list) | PASSED on ddf928e47, m01-registration-ci run 50692018271 |
| consultation arrivals queue `GET`, check-in `POST`, cancel | FacilityDayBoundaryPgIntegrationTest#anotherHospitalSeesNoArrivalAndCannotCheckInAtOrCancelOne **(new)**; #theTwoHospitalsCountTheirDaysApart | another hospital's queue does not show the arrival; a check-in at the first hospital's point gets 404 not_found and writes nothing; cancel returns 404 and the arrival is unchanged; queue numbers are counted per hospital | m03-triage-pg18 | pending CI |
| consultation arrivals identify `/{id}/identify` | TriageArrivalGatePgIntegrationTest#arrivalIsRefusedForMergedForeignAndUnknownPatientsWithOneNonLeakingErrorAndNothingWritten | a foreign-facility patient is refused with one non-leaking error and nothing is written | m03-triage-pg18 / m01 | pending CI |
| consultation points list / update / rotate / staff | FacilityDayBoundaryPgIntegrationTest#anotherHospitalNeitherListsNorChangesThisHospitalsPoint **(new)** | B's point list does not show A's point but does show B's own; update, QR rotate and staff assign from B get not_found; A's point is unchanged (active, revision 1) | m03-triage-pg18 | pending CI |
| scheduling appointments / slots / waitlist page, appointment actions | SchedulingConcurrencyIsolationIntegrationTest#anotherCellOrFacilityCannotReadBookOrTransitionAnything; #patientProofFromAnotherPatientOrFacilityCannotBeUsed | lists of resources, slots, appointments and waitlist are empty for another facility; confirm, reschedule, book and slot from another facility are refused | m02-scheduling-pg18 | pending CI |
| privacy directives | PrivacyPgIntegrationTest#commandIdempotencyAndCrossFacilityCannotLeak | another facility cannot read or replay directives | m32-privacy-pg18 | pending CI |
| privacy consent-followups list / close | ConsentFollowupsPgTest#openRetryWorklistAutoCloseAndIsolation | another facility sees no follow-ups and cannot close one | m32-privacy-pg18 | pending CI |
| operations M37 inbox | NotificationInboxPgTest#eachPersonReadsOnlyTheirOwnMessagesNewestFirst | another cell sees an empty inbox; another facility's message is hidden by RLS | five-operational-integrations-ci | pending CI |
| operations M37 sent | NotificationInboxPgTest#eachPersonSeesOnlyWhatTheySent | another facility's message is hidden by RLS | five-operational-integrations-ci | pending CI |
| operations M31 prints summary `/M31/documents/prints/summary` | M31DocumentPrintPgTest#thePrintSummaryOfAnotherFacilityCountsNothingFromThisOne **(new)** | the same person at another facility sees mineTotal 0 and facilityTotal 0 | five-operational-integrations-ci | pending CI |
| operations M31 print release / document | M31DocumentPrintPgTest#theServerDecidesPermissionAndScope; M31PrintReleasePgTest#verificationIsScopedAndRevealsNoPatientData | release and document from another facility return not_found; the archive is empty; verification does not match in another facility | five-operational-integrations-ci | pending CI |
| operations M22 stock requests + reception-unit | StockRequestDraftReceiptPgTest#anotherFacilityCannotSeeOrChangeStockRequestsOrReadTheReceptionUnit **(new)** | the same person at another facility lists none, gets not_found, cannot save the draft (nothing is written) and does not read this facility's reception-unit setting | five-operational-integrations-ci | pending CI |
| operations M22 items / stores | StockOfficeCommandsPgTest (two "another facility sees nothing" assertions) | another facility sees no stock | five-operational-integrations-ci | pending CI |
| hr rosters, rosters/shifts, me/workday | HrPgIntegrationTest#rostersUnitShiftsAndWorkdayOfAnotherFacilityAreRefused **(new)**; #crossHospitalAndCrossFacilityAccessIsImpossible | the roster returns not_found; the roster list total is 0; unit shifts return not_found; the same person's workday at another facility returns permission_denied; staff and payroll are refused across cell and facility | m24-hr-ci | pending CI |
| hr gate/access | HrPgIntegrationTest#crossHospitalAndCrossFacilityAccessIsImpossible (RLS on all hr tables) | no scope gives no rows; a forged insert is refused | m24-hr-ci | pending CI |
| nursing tasks (ward list, create, commands) | NursingTaskPgIntegrationTest#isolationRolesAndPlanLinkage | tasks are isolated by facility and tenant | m10-nursing-gated-ci | pending CI |
| nursing handover-notes list / create / acknowledge | NursingHandoverPgIntegrationTest#handoverNotesAreRefusedAcrossFacilitiesAndTenants **(new)** | inbox, unit and mine lists are empty from another facility or tenant (even for the addressee's own id); acknowledge returns not_found; the note stays OPEN | m10-nursing-gated-ci | pending CI |
| incidents report / list / follow-up | IncidentFacilityPgIntegrationTest#anIncidentIsInvisibleAndUnchangeableFromAnotherFacilityOrTenant **(new class)** | the mine and unit lists do not show it from another facility (same person) or tenant; follow-up returns not_found; nothing is written | m10-nursing-gated-ci (added to -Dtest and m10-nursing.txt, clinical-core.txt) | pending CI |
| programmes identity/health-id-links | HealthIdLinksPgTest#onlyIssuedRowsOfTheCallersFacilityNewestFirst | another facility's issued Health ID is not returned | programmes-exchange-ci | pending CI |
| programmes identity-links, identity-links/counts | ExchangePgIntegrationTest#identityLinksAndCountsOfAnotherFacilityAreInvisibleAndUndecidable **(new)** | another facility counts 0, lists nothing and cannot decide the link; the link stays PROPOSED | programmes-exchange-ci | pending CI |

Every Reception endpoint listed has a two-facility test. The registry and reception-settings tests passed on PostgreSQL in CI (run 50692018271); the rest are pending CI.
