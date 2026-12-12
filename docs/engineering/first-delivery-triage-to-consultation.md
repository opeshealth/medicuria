# First delivery: triage → doctor's queue → consultation

Status: design, 12 December 2026. Base: main `9b9c04956`. Branch: `claude/triage-to-consultation`.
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
3. When a destination exists, the handoff is **durable**: the request to admit the patient is recorded in the clinical outbox **before** the signature is written (a held request, waiting for the signature), and released as soon as the signature commits. If the service stops between the two, the relay finds the request and admits the patient within seconds. If the signature is refused, the request stays held and is used when the assessment is signed later. Admission is idempotent. (As built: the triage case and the queue are stored by different components, so one database transaction for both would have meant rewriting the triage persistence; recording the intent first gives the same guarantee without that.)
4. The answer tells the nurse what happened: queued at the point, or held with the reason (waiting for payment). The separate "send" form remains only as "Move to another consultation point".
5. A retry of any triage command after a lost reply repeats the identical request (same command id, same revision) and gets the original answer.

### Queue
6. **One live ticket per patient per facility.** Sending a patient who is waiting or called at point A to point B moves the ticket. A patient in consultation cannot be moved (409 `in_consultation`).
7. A triage case whose ticket was completed cannot be queued again (409 `already_consulted`).
8. Each doctor's queue lists the live tickets of the points the doctor is assigned to. Routing stays per consultation point; this delivery does not add routing to a named doctor.

### Doctor
9. **"Start consultation" opens the correct encounter.** In one server action the ticket becomes `IN_CONSULTATION` and is linked to an `ACTIVE` encounter of that patient: the encounter already on the ticket; else the patient's open encounter at this facility (planned or active, touched within the reuse window: the setting `MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS`, default 24); else a new one whose id is derived from the ticket, so a repeated request continues the same visit. A closed visit is never reopened. The answer carries `encounterId`. The doctor lands on the chart ready to write. (As built: the visit is opened through the existing visit commands with the doctor's own permissions, just before the ticket changes; each step checks what is stored, so a failure half way is finished by the retry. `encounterId` is `null` when the doctor is not allowed to open or start a visit: the consultation still starts and the chart asks which visit to use, as before.)
10. Start and Complete require `triage:receive` and assignment to the point. `triage:queue` alone allows Call, No answer and Remove.
11. Queue actions accept a `commandId`. The same id with the same body returns the first answer (`replay: true`); the same id with a different body is refused (409 `command_id_reused`). Requests without an id behave as today.
12. The chart restores itself from the server. On load without context it asks for the caller's own tickets in consultation; one ticket opens directly, several are listed. "Finish consultation" works after a reload.
13. A saved consultation is the encounter's notes, vitals, diagnoses and orders, each saved by its existing command. Reopening the ticket or the visit reads them back from the server. Nothing needed to resume is kept only in the browser.

### Not changed
Clinical rules, the acuity policy, the two-person priority step (it does not block the queue), payment clearance, row-level security, audit records, the Issue #71 gates, existing paths and status codes. Existing error statuses are documented as they are; aligning them is left until after the Spring Boot parity proof.

## 3. API changes (all additive)

| Operation | Change |
|---|---|
| `POST /api/v1/triage/patients/{p}/cases/{c}/commands`, action `ASSESSMENT_ATTEST` | Optional `reference` = consultation point id. Receipt gains `handoff`: `QUEUED`, `HELD` with `waitingReason`, or `NONE`. |
| `POST /api/v1/triage/consultation-queue` | Live ticket elsewhere: moved, answer 200 with `moved: true`. New refusals 409 `in_consultation`, 409 `already_consulted`. |
| `POST /api/v1/triage/consultation-queue/{entryId}` | Optional `commandId`. `START` answer gains `encounterId`. New refusal 409 `command_id_reused`. Start and Complete need `triage:receive`. |
| `GET /api/v1/triage/consultation-queue` | Optional `scope=mine-in-consultation`; rows gain `encounterId` and `startedBy`. |

## 4. Database changes
One forward migration in clinical-core, applied by hand on demo and live as usual:
- close duplicate live tickets (keep the newest per patient, mark the others `REMOVED`, reason `superseded`), then a partial unique index on tenant, facility and patient for live states;
- `started_by` on the ticket;
- a receipt table for queue commands (command id, request digest, stored answer), row security forced like its neighbours;
- nothing is dropped.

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
