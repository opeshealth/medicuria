# First delivery: triage → doctor's queue → consultation

Status: built and run end to end on the synthetic stack, 12 December 2026 (section 9). Not a statement of production readiness. Base: main `9b9c04956`. Branch: `claude/triage-to-consultation`.
Owner direction: one complete, tested workflow before expanding; API-first; Spring Boot + PostgreSQL as the backend standard; Issue #71 and release gates stay.

This document fixes the behaviour. The contract (`contracts/openapi/medicuria-triage-to-consultation-v1.json`, OpenAPI 3.1) is written from it before any handler or screen changes.

## 1. What is wrong today (read from code at `9b9c04956`, nothing executed)

| # | Defect | Evidence |
|---|---|---|
| D1 | Signing triage puts nobody in a doctor's queue. It only releases a hold that an arrival ticket created earlier. Otherwise the nurse must use a second form and pick the patient again. | `triage/ConsultationEligibility.java:189-203`, `components/triage/ConsultationAssignStep.tsx:100` |
| D2 | A patient can be live at two consultation points, and can be sent again after the consultation is completed. Uniqueness is per patient and point. | `db/migration/V421:70`, `ConsultationJdbc.java:131-146` |
| D3 | "Start" only flips the queue ticket. No encounter is created or linked; the doctor picks a visit by reference or creates one, then records arrival and starts the visit by hand before a note can be saved. | `ConsultationJdbc.java:240-251`, `EncounterOverview.tsx:137-139`, `NoteActions.java:60` |
| D4 | Nothing stops two open encounters for one patient. | `LongitudinalJdbcProvisioning.java:34-43` |
| D5 | The chart's patient, visit and ticket live in browser memory for 120 seconds. A reload returns to "Choose a patient" and the "Finish consultation" button disappears. | `clinical-workspace-entry.ts:9`, `EncounterOverview.tsx:105` |
| D6 | Queue actions carry no command id. A lost reply to "Start" retries into 409 and reads as a refusal. | `ConsultationHttpHandler.java:272`, `ConsultationQueue.tsx:78-86` |
| D7 | A retry of triage "Save" after a lost reply is refused: the screen resends the same command id with a new revision. | `TriageAssessmentWorkspace.tsx:175-182`, `TriageCommandCoordinator.java:37,53` |
| D8 | The post-commit followers of a triage command are a direct call. A failure is logged and never replayed. | `TriageAuthenticatedCommandGateway.java:132-148` |
| D9 | Anyone with `triage:queue` (both nurse jobs) can start or complete a doctor's consultation at any point. | `ConsultationHttpHandler.java:274-277` |
| D10 | No contract exists for the consultation points, queue, queue actions, the doctor's triage read, the patient summary or encounter provisioning. No test checks a running service against any contract. | `contracts/openapi/` |
| D11 | The doctor's primary button reads "Consult"; the browser test waits for "Start consultation". | `ConsultationQueue.tsx:155-156`, `tests/m03_consultation_missed_call.browser.mjs:66` |

## 2. Behaviour after this delivery

### Nurse
1. Arrival, first look, queue, call and assessment stay as they are. The routine payment rule and the emergency bypass are unchanged, in both places they are enforced (`TriageQueueService.java:19-35`, `ConsultationEligibility.java:60-69`).
2. **Sign and send is one action.** The sign command (`ASSESSMENT_ATTEST`) accepts an optional consultation point. The destination is, in order: the point given with the command; the point of the patient's open arrival ticket; none.
3. When a destination exists, the handoff is **durable**: the request to admit the patient (a held request and its clinical outbox event) is written **in the database transaction that records the signature**, so both are recorded or neither. A refused signature (unknown case, another facility, stale revision, already signed) and a repeated one write nothing. As soon as the signature commits, a patient who is already eligible (emergency, or paid) is queued; if the service stops in between, the relay finds the request and queues the patient within seconds. Admission is idempotent. An unknown or closed point, and a signer without the permission to send, refuse the signature before anything is written. (As built after the review of 2026-12-12: the triage store lends its connection to the queue's write through `TriagePersistencePort.transactionWithConnection`; both use the same database role, and the queue's rows are written under the signer's own row-level-security scope. The first build recorded the request before the signature, which left a request behind when the signature was refused.)
4. The answer tells the nurse what happened: queued at the point, or held with the reason (waiting for payment). The same is read again later, without changing anything, with `GET .../cases/{c}/handoff`, which also gives the live ticket's state when queued. The separate "send" form remains only as "Move to another consultation point".
4a. **One held request per patient, always the latest wish.** A new request replaces what was held for the patient before: for another point, for another triage case at the same point (a request left by an earlier visit never stands in for the new one), or for the same case with a different reason. The reason stored with a request is the reason the caller is told. A request whose triage case does not exist or is closed, whose point was closed, or whose patient is already with a doctor, is closed on the next look. A request that does not clear within the hold period (setting `MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS`, default 24) is closed as expired. Every closing is audited with its reason (`hold.queued`, `hold.superseded`, `hold.dropped`, `hold.expired`; `hold.recorded` when it is made). Requests from before held requests were stored by reference (V488) have no stored age and are not expired.
4b. What was saved for a case (reason for coming, narrative, addenda, measurements with their corrections, measurements recorded as declined) is read again with `GET .../cases/{c}/assessment`, under the rule of the case summary. The doctor's read by ticket is built by the same code and keeps its members.
5. A retry of any triage command after a lost reply repeats the identical request (same command id, same revision) and gets the original answer.

### Queue
6. **One live ticket per patient per facility.** Staff sending a patient who is waiting or called at point A to point B moves the ticket; so does sign and send. The new ticket keeps the time the patient started waiting only when it is for the same triage case; a ticket for another case starts waiting now. A patient in consultation cannot be moved (409 `in_consultation`), and a later request for the same point does not rewrite a consultation that has started (the ticket is answered as it is, its revision unchanged).
6a. **The patient's own check-in never undoes the staff's choice.** A door scan or self check-in at another point than the one staff chose moves nothing: the answer is the existing ticket (not created, not moved), or the request that is held, and names the point the patient is expected at (`pointId`; `expectedPointId` on the arrival answers).
7. A triage case whose ticket was completed cannot be queued again (409 `already_consulted`): not as a new ticket, and not by moving or refreshing a live ticket of a later visit.
8. Each doctor's queue lists the live tickets of the points the doctor is assigned to. Routing stays per consultation point; this delivery does not add routing to a named doctor.

### Doctor
9. **"Start consultation" opens the correct encounter.** In one server action the ticket becomes `IN_CONSULTATION` and is linked to an `ACTIVE` encounter of that patient: the encounter already on the ticket; else the patient's open encounter at this facility (planned or active, touched within the reuse window: the setting `MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS`, default 24); else a new one whose id is derived from the ticket, so a repeated request continues the same visit. A closed visit is never reopened. The answer carries `encounterId`. The doctor lands on the chart ready to write. (As built: the visit is opened through the existing visit commands with the doctor's own permissions, just before the ticket changes; each step checks what is stored, so a failure half way is finished by the retry. `encounterId` is `null` when the doctor is not allowed to open or start a visit, and also when the visit could not be opened or found for any other reason (the patient register refuses the patient, the visit index cannot be read, a step fails): starting a consultation never fails because of its visit, the consultation still starts and the chart asks which visit to use, as before. A stay in hospital is not continued as a consultation visit: an open visit whose admission was approved is skipped when it is only found by looking for the patient's open visits; the visit staff linked to the ticket is used whatever it is. A visit has no stored class, so the approved admission is what tells a stay apart.)
10. Start and Complete require `triage:receive` and assignment to the point. `triage:queue` alone allows Call, No answer and Remove.
11. Queue actions accept a `commandId`. The same id with the same body returns the first answer (`replay: true`); the same id with a different body, or for another ticket (also when both arrive at the same moment), is refused (409 `command_id_reused`). A repeat is answered from the stored answer before the caller's permission and assignment are looked at again, and only to the person who made the request, for the same ticket and the same request: a doctor taken off the point after starting still gets the answer to the retry. Requests without an id behave as today. Only a removal records the reason a ticket ended; a reason sent with another action is kept in the audit trail.
12. The chart restores itself from the server. On load without context it asks for the caller's own tickets in consultation; one ticket opens directly, several are listed (up to 20; `truncated` says when there are more). "Finish consultation" works after a reload.
13. A saved consultation is the encounter's notes, vitals, diagnoses and orders, each saved by its existing command. Reopening the ticket or the visit reads them back from the server. Nothing needed to resume is kept only in the browser.

### Not changed
Clinical rules, the acuity policy, the two-person priority step (it does not block the queue), payment clearance, row-level security, audit records, the Issue #71 gates, existing paths and status codes. Existing error statuses are documented as they are; aligning them is left until after the Spring Boot parity proof.

## 3. API changes (all additive)

| Operation | Change |
|---|---|
| `POST /api/v1/triage/patients/{p}/cases/{c}/commands`, action `ASSESSMENT_ATTEST` | Optional `reference` = consultation point id. Receipt gains `handoff`: `QUEUED`, `HELD` with `waitingReason`, or `NONE`. |
| `POST /api/v1/triage/consultation-queue` | Live ticket elsewhere: moved by staff, answer 200 with `moved: true`; left where it is for the patient's own check-in. Every answer gains `pointId`, the point the patient is expected at. New refusals 409 `in_consultation`, 409 `already_consulted`. |
| `GET /api/v1/triage/patients/{p}/cases/{c}/handoff` | New, read-only. `handoff` as a signature answers it, and `ticketState` (`WAITING`, `CALLED`, `IN_CONSULTATION`, or null). Needs `triage:read` and current access to the patient; 404 otherwise. |
| `GET /api/v1/triage/patients/{p}/cases/{c}/assessment` | New, read-only. What is saved on the case, every measurement with `id`, `recordedBy` (a staff id), `replaces` and `replacedBy`. Same access rule. The time a value was saved is in the case history, not here. |
| `POST /api/v1/triage/consultation-queue/{entryId}` | Optional `commandId`. `START` answer gains `encounterId`. New refusal 409 `command_id_reused`. Start and Complete need `triage:receive`. |
| `GET /api/v1/triage/consultation-queue` | Optional `scope=mine-in-consultation`; rows gain `encounterId` and `startedBy`. |

## 4. Database changes
One forward migration in clinical-core, applied by hand on demo and live as usual:
- close duplicate live tickets (keep the newest per patient, mark the others `REMOVED`, reason `superseded`), then a partial unique index on tenant, facility and patient for live states;
- `started_by` on the ticket;
- a receipt table for queue commands (command id, request digest, stored answer), row security forced like its neighbours;
- nothing is dropped.

A second migration, `V501`, writes the audit row that the clean-up above did not write: one `queue.remove` entry, reason "superseded by a newer ticket", for each ticket it closed, dated when the ticket was closed and attributed to a fixed system identity. It changes no ticket and can be applied more than once. The held requests need no schema change: why a request was closed is in the audit trail.

## 5. Screens
- Triage assessment: after "Save", one primary button "Sign and send to the doctor" with the consultation point preselected; then a plain result line.
- Consultation queue: one primary button per row by state: "Call", then "Start consultation"; "Resume consultation" for the doctor's own ticket.
- Chart: opens on the linked encounter; "Finish consultation" always present for a ticket in consultation.
- English and French for every new string. Same components, no new library.
- The native phone app's triage path is broken in other ways (it lists signed cases only and sends commands the server refuses). It is reported, not fixed, in this delivery; the web screens are checked at phone width.

## 6. Proof
1. Contract test: every request and response recorded from the running service is validated against the 3.1 contract; an undocumented status or code fails.
2. PostgreSQL integration tests for each rule in section 2, including the refusals (wrong role, other facility, other point).
3. One signed-in browser run on the real stack: nurse signs and sends; the patient appears once in the right doctor's queue; the doctor starts, saves, reloads and finds the data; a repeated Start after a dropped reply creates nothing twice.
4. The same recorded suite is run against the Spring Boot runtime before any switch (see `clinical-core-spring-boot-migration.md`).

## 7. Decisions taken with defaults (owner may overrule)
- Routing stays per consultation point.
- Only the receiving clinician starts and completes a consultation.
- The encounter is created at Start, not at registration or triage.
- Finishing a consultation does not require a signed note and does not close the encounter.

## 8. Settings of this workflow
Nothing about one hospital is written in the code of this path. The full list, with defaults, checks and who may change each value, is in `deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md` ("Hospital time zone and the settings of triage, queue and consultation").
- **Time zone.** The API sends UTC instants. The day of a queue number, today's arrivals and an age on today's date use the hospital's time zone, read through `org.medicuria.facility.FacilityZone`: the hospital's own setting `m02.facilityTimeZone` (scheduling settings in the administration panel) when the connection to scheduling-core is set, otherwise the deployment's `MEDICURIA_FACILITY_TIME_ZONE`. An unknown zone refuses the start.
- **Screens.** A screen shows a time with `showTime` of `apps/web/lib/facility-profile.ts` (hospital's zone, date format and 12 or 24 hour format; `part` gives the date or the time alone), today's date with `facilityToday()`, and a date in words with `showDate(value, lang)`. No screen formats a date with the browser's own clock.
- **Visit reuse.** `MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS`, 0 to 720, default 24.
- **Hold period.** `MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS`, 1 to 720, default 24: how long a patient who is not yet eligible stays held for a consultation point before the request is closed as expired. A deployment setting for the same reason as visit reuse.
- **Still deployment settings or constants, not in the administration panel:** visit reuse hours, cleared payment states, queue-call channels, how long a call stays on the display. clinical-core has no settings table for the consultation flow yet; the pattern to follow is the order-flow settings (V498).

## 9. Result of the signed-in run
Run [48930440604](https://github.com/opeshealth/medicuria/actions/runs/48930440604), head `2a3e98be7`, workflow `m03-triage-to-consultation.yml`: staff sign-in form, the real web service, clinical-core and PostgreSQL 18.6, synthetic data. 15 of 15 steps pass.

| Step | What was proven |
|---|---|
| 00, 12, 13 | Sign-in with staff ID and password; wrong password refused; first use sets own password and PIN; after sign-out the queue page and the API ask for sign-in again. |
| 01 | Payment rule kept: unpaid routine call refused (`409 payment_not_cleared`), paid call goes through, emergency queued with no payment, unpaid signed patient held and in no queue. |
| 02 | The nurse's complaint and six measurements are saved and shown again after a reload. She chooses the patient again after a reload: by design nothing about a patient is kept in the address or in browser storage. |
| 03, 04 | Sign and send: queued at the named point. The same command again after a lost reply: `replay: true`, exactly one ticket. |
| 05, 06 | The receiving doctor sees one row with the vital signs as entered. Another doctor, a prescriber, the triage nurse and a cashier are refused; the ticket does not change. |
| 07 | Call, then Start: the chart opens on the right patient and visit. Start again after a lost reply: same visit, one ticket. |
| 08 | A note saved in the consultation reopens in a new tab with the patient, the visit and the note. |
| 09 | Finish: out of every queue; the nurse's screen is told a doctor has seen the patient; the same triage visit cannot be sent again (`409 already_consulted`). |
| 10 | The main action is inside the window in French at 375 px and in English at 1280 px, nurse and doctor, no sideways scroll. |
| 14 | 159 recorded exchanges validate against the contract. |

Faults the run found in the application, each fixed test first:
- The triage board showed a user a copy older than her own step (on main since `6c6ffa8f9`).
- The first thing a doctor entered in a consultation drawer was thrown away: typing "Fever" left "ever" (on main since 9 December; note, diagnosis, prescription, laboratory and imaging forms).
- After Finish the web service refused the service's `CONSULTED` answer, so the nurse's screen could not say a doctor had seen the patient.

## 10. Not proven, and what remains blocked
- **Same-day patients and consent.** A chart read needs an active consent directive for the patient (privacy service, three different members of staff: create, check, activate). A patient registered today has none: the doctor can call, start and finish, but the chart is refused (step 11: visit summary 404, the screen says the visit is not in the doctor's care). The rule is unchanged by this delivery. How consent for care is recorded at registration is the owner's decision; until then the path is complete only for patients who hold a directive.
  - **Changed on 22 December 2026 (owner):** consent is a hospital setting, off by default. It no longer keeps a doctor or nurse out of a record. The sentences above describe the first delivery.
- **Accounts for the staff of this path (owner, 22 December 2026).** There is no "access administrator" job. The administrator adds a person, Human Resources approves; who approves is the setting `m33.staff.accountApprover`. See [SPEC-job-roles.md](../specs/SPEC-job-roles.md), owner decision 8.
- Denial for another facility is proven in the PostgreSQL integration tests, not in the browser: the stack has one facility.
- Wrong-role answers through the web service are 404 or 401; the contract documents 403 for the clinical service itself.
- The acuity policy routes are wired in the production composition root only; on the synthetic stack the nurse's page says the policy could not be read.
- Screen-reader, real-device and native French review; the native phone app.
- Keycloak is not part of this delivery (owner decision of 12 December: the staff ID and PIN sign-in stays).
- Issue #71 and the hospital release gates are unchanged. A passing run is not a release decision.
