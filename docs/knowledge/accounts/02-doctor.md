# Doctor: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/2-doctor.html` (its script, lines 849 to 4085), the screen and form list in `2-doctor.INTEGRATION.md`, the comparison list of 20 December 2026, and the code in `apps/web/components/dashboards/doctor` with the services it calls. **Status:** read, not tested, on 20 December 2026. The drawing decides. "Built" means the code is written and calls a real service. Nobody has proved it in a browser for this page.

## Who and why

One role, the doctor. The job: see the next patient, write what was found, order tests and medicines, act on results, sign, and hand the patient on. The doctor also looks after admitted patients, answers referrals and hands over at the end of the shift. The doctor sees their own patients. A bill can be read but never changed.

The menu, in order: My work, Patient queue, Consultations, Appointments, Follow-ups, Inpatients, Ward & beds, Results inbox, Patients, Orders & prescriptions, Referrals, Clinical documents, My workday, Tasks, Team & roster, Reports, Handover, Incidents, Help, Stock requests.

## The consultation, from queue to signature

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Attend | Doctor | "Attend next patient" or Consult on a row opens one page with the triage answers, vital signs and allergies | In consultation | |
| 2. Write | Doctor | History and examination. This text is the note; nothing is typed twice | Notes done | |
| 3. Order | Doctor | Tests, scans and blood are picked and sent together. A scan needs a question for the radiologist | Requested | Laboratory, imaging, blood bank |
| 4. Wait | Doctor | Pause, or take the next patient. Resume opens the visit where it stopped | Paused | |
| 5. Results | Laboratory, imaging | Results arrive on the same page. The doctor acknowledges them | Results reviewed | Doctor |
| 6. Decide | Doctor | Diagnosis (ICD-10), plan, prescription | Ready to sign | |
| 7. Sign and finish | Doctor | The note is signed and the prescription goes | Signed | Pharmacy |
| 8. After | Doctor | Book follow-up, refer, issue a document, admit, or next patient | | Reception, other doctor, ward |

**Rules from the drawing**
- No signature without a diagnosis, or without a history or an examination.
- A medicine the patient is allergic to stops the signature until it is removed.
- Results that arrived must be acknowledged first, and picked tests sent or unticked.
- For a child, every dose is checked by weight.
- "No tests needed" goes straight to the diagnosis.

**What the code does:** the note, vital signs, diagnosis, prescription, laboratory and imaging requests are separate drawers on the visit page. The note is a draft until it is signed on the note screen. Prescribing saves a draft and authorises it at once, so that the pharmacy sees it. If a safety check stops it, it stays a draft and the page says why.

## The queue

- From a row: Attend, Call, No answer, View triage summary, Hand over, Did not attend, Remove. The last three need a reason.
- Tabs on My work: Waiting, In consultation, Awaiting investigations, Results ready, Completed.
- "Queue and handover": a patient goes to another doctor or service. The other person accepts or declines with a reason.
- The doctor can also triage: emergency intake, triage assessment and triage reassessment.
- States in the code: Waiting, Called, In consultation, Completed, Removed.

## Orders and prescriptions

| Kind | States drawn |
|---|---|
| Prescription | Sent, Pharmacy received, Being prepared, Dispensed |
| Laboratory | Requested, Received, Sample taken, Result ready |
| Imaging | Requested, Scheduled, Scanned, Result ready |
| Blood | Requested, Sample taken, Cross-matching, Issued |

From an order: cancel with a reason (the department is told), ask the department, order again, open the record. A medicine can be put on hold or cancelled with a coded reason.

**Transfusion**, five steps: Request (why it is needed and consent), Compatibility by the blood bank, Bedside check by two people, Monitoring with at least one observation, Finished. A reaction stops it and is reported.

## Results inbox

1. Tabs: To review, Critical, Waiting, Reviewed. Critical results come first.
2. Open a result: values, normal range, earlier result, "What did you do?".
3. A critical result cannot be acknowledged until an action is chosen. Then the next result opens.
4. From a result: prescribe, repeat the test, call the patient, admit, book a follow-up.
5. A result that is waited for: Remind the department.
6. Not acknowledged after 30 minutes: head of department. After 60 minutes: the director. The drawing says these are hospital settings.

## Admitted patients

| Flow | States |
|---|---|
| Admission | Request with reason, plan, consent and a free bed; waiting for the ward; Accepted or Declined |
| Ward round | Bed by bed; each check due, overdue or done; doctor's review with plan and "ready to go home" |
| Transfer | Request with reason, condition, care during the move and escort; ward accepts; moved |
| Bed | Free, Reserved, Occupied, Cleaning |
| Discharge | Decision, Medicines, Summary, Bill, Leave. Every item is ticked before the next step |
| Theatre checklist | Sign in, Time out, Sign out, in that order |
| Death | Four signs of death, time, cause, family, witness, PIN; then signed |

**Rules:** the bottom blood pressure must be lower than the top one. A value that looks wrong must be typed again. A worrying value raises an alert. Only a doctor confirms a death. Leaving against advice needs the risks explained and a witness. After discharge the letter opens, to be signed and printed. The bed goes to cleaning.

## Referrals

| From | Action | To |
|---|---|---|
| new | Choose patient, destination, urgency and reason, then sign and send | Sent |
| Sent | Received by the other side | Received |
| Received | Accept and book a date | Accepted |
| Received | Ask for more information (message needed) | same state |
| Received | Decline and send back (message needed) | Declined |
| Accepted | Mark seen and send reply | Seen, then Closed |
| Sent or Received | Remind, Make urgent, or Cancel with a reason | Cancelled for the last |
| Declined | Correct and send again, or close | Sent or Closed |

## Appointments, patients and documents

- **Appointment:** four steps: patient, visit, date and time, confirm. A time already booked is refused. Then Arrived, Did not come, Moved, or Cancelled with a reason.
- **Follow-up:** Upcoming, Today, Missed, Done. The doctor records what happened on a call, moves the date or closes it.
- **Record:** Summary, Triage, Consultations, Vitals, Results, Orders & prescriptions, Notes, Documents & referrals, Admission, Bills & payments.
- **Health record:** allergies, diagnoses and vital signs. Changing one needs a reason and the old line is kept.
- **Register:** look for the same person first. Name, sex, date of birth or age, and consent are needed.
- **Consent:** for an operation, transfusion, anaesthesia, HIV test, procedure or sharing. Signed or Refused.
- **Emergency access:** reason, explanation, time limit, tick and PIN. The privacy officer reviews it: Justified or Questioned.
- **Clinical documents:** Sick certificate, discharge summary, referral letter, medical report. Draft, then Preview, then Signed with the PIN. A signed document is never changed, only amended; the original stays. It can be printed, shown in French or sent to the patient after the contact is confirmed.

## Department work

| Page | Flow |
|---|---|
| Tasks | Open, Done, Cancelled or Stopped. A late task needs a note. A skipped round needs a reason. A task can repeat or pass to someone else |
| Handover | Written, Sent, Read, Accepted. Each patient has a situation and what to do. The receiver ticks every patient before accepting, and may ask a question first |
| Incidents | Reported, Under review, Actions agreed, Closed. Severe harm or death alerts the head of department at once |
| Messages | To a colleague. Not for orders or decisions |
| Team & roster | On duty, week, all staff, swap requests (waiting for the head of department) |
| My workday | The day's steps, with links to each page |
| Reports | Today, week, month. Own work only; no money and no other doctor's work |
| My profile | Staff card, timetable, leave, contract, pay (hidden until the PIN), licence, privileges, signature, activity, security |
| Specialty assessment | A form for each specialty, saved with the date |
| Offline | Saved on the device and sent later. Failed items can be sent again; a conflict is decided by a person |
| Help | Guides, and a problem sent to IT support |
| Stock requests | Shared page: draft, submit, approve, issue, receive |

## Printed sheets

Prescription, laboratory request, imaging request, blood request, consultation note, encounter summary, ward round record, laboratory report, radiology report, medical certificate, referral letter, death documentation, admission assessment, discharge summary, consent for a procedure, appointment slip, activity report, today's patient list, handover sheet. Also: transfusion record, death confirmation, incident report, roster, staff card, payslip, patient card, wristband and statement of account. Each drawn preview has paper size, language and a mark for a second copy.

Built on My reports: only the activity report. The other sheets print from their own pages; which ones match the drawing was not compared.

## Who the doctor depends on

| Gives to | Does the next screen receive it? |
|---|---|
| Laboratory: test orders | Yes. The laboratory lists new orders. They are accepted automatically by default, and the nurse then sees the sample to take |
| Imaging: requests | Yes, in the request list. A risky safety answer goes to the review list first |
| Pharmacy: prescriptions | Yes, when the prescription was authorised. A draft stays with the doctor |
| Blood bank: requests | Yes, from Orders & prescriptions. Not from the consultation page |
| Nurse: tasks | Yes, on Tasks and Doctor's orders, if the hospital has published task kinds |
| Cashier: what to charge | Yes. Charges are read from the orders when billing capture is switched on |
| Next doctor: handover | Yes, except the questions (below) |
| Ward: transfer requests | Yes, under Transfers on the ward pages, by a different person |
| HR: swap requests | Yes, for the reviewer |
| Head of department, director: incidents | Yes, on the director's page |
| Mortuary: a death | No (below) |

| Gets from | What |
|---|---|
| Nurse | Triage, vital signs, ward checks, alerts about a patient |
| Laboratory, imaging, blood bank | Results, critical results first |
| Reception | Appointments and arrivals |
| Stock office | Requested goods |

## Hand-offs that do not arrive

File paths are under `apps/web/components` unless said otherwise.

1. **Admission request.** It needs another person's approval. The list "Admissions awaiting approval" is only on the visit list (`encounters/EncounterWorklist.tsx:67`), which is in the menus of the nursing supervisor, the midwife and the admission officer. Whether they hold the right to approve was not checked. A doctor never sees it, because the same address opens the patient queue (`apps/web/app/workforce/clinical/[screenId]/page.tsx:343`). The admission officer's home table "Waiting for a bed" is always empty (`wards-maternity/WardsHome.tsx:120`).
2. **Admission and transfer pages from Inpatients.** The two buttons change the page after a React hook was skipped (`dashboards/doctor/drawn/DoctorInpatients.tsx:282-283`). From reading, the page fails when they are pressed.
3. **Discharge.** Signing ends the visit but does not free the bed or put it on the ward's list to confirm (`DoctorInpatients.tsx:209-225`). The bed is freed only when an outcome is confirmed (`services/clinical-core/.../AdtWorkflowJdbc.java:220`).
4. **Follow-up date at discharge.** It is only written in the plan text (`DoctorInpatients.tsx:218`). No follow-up is made.
5. **Follow-up reason and phone.** Reception reads the waiting list only (`dashboards/office/ReceptionPages.tsx:889`), not the follow-ups, where the reason and phone are kept (`DoctorFollowUps.tsx:163-167`).
6. **Death to the mortuary.** "Send to mortuary" is saved as words for the family (`DoctorInpatients.tsx:444`). The mortuary looks a death up only when a certificate number is typed at release (`drawn-support/register/connect-mortuary.ts:94-102`).
7. **Question before accepting a handover.** The service can take an answer, but no screen shows the question to the sender or sends the answer. Sent handovers have no Open button (`DoctorHandover.tsx:139-146, 261`).
8. **Question from the pharmacist.** It is saved on the order (`pharmacy/drawn/PharmacyDrawnPages.tsx:112`). No doctor screen reads it, and the reply is closed to browsers (`apps/web/lib/pharmacy/proxy-policy.ts:34`).
9. **Laboratory order returned.** It becomes cancelled with a reason (`LabOrderService.java:188-191`). The doctor's list does not read cancelled orders (`dashboards/doctor/OrdersPage.tsx:64`), and no reader of the return was found.
10. **Imaging request returned or declined.** Imaging sees "Returned" (`imaging-drawn/ImagingDrawnPages.tsx:112`). The doctor's list shows only the general state (`OrdersPage.tsx:76`).
11. **Blood request refused.** The reason is saved. The Blood tab shows the hospital's stock of units, not the doctor's requests (`OrdersPage.tsx:176, 211`).
12. **Referral inside the hospital.** Half of the drawn destinations are "this hospital". The received list leaves out the hospital's own referrals (`services/referrals-core/.../ReceivedReferralsApi.java:28`).
13. **Shift swap.** The colleague sees it but has no Accept button on the doctor's page (`DoctorTeam.tsx:72-76`); accepting is on the HR page only (`hr/people/forms.ts:283`).
14. **Document sent to a patient.** The Send button is switched off (`clinical-documents/ClinicalDocuments.tsx:469`).

## Settings an administrator must choose

- Laboratory orders accepted automatically (on). Imaging without an appointment (on).
- Payment, triage and signed triage before the doctor's queue (all on).
- A second clinician reviews a note before signing (off). A second person sets the triage priority (off).
- Someone else reviews a risky scan (on). Only the ordering doctor acknowledges a scan (off). Payment before a scan (off).
- Hours before a medicine order is reviewed (72). PIN again for emergency access (on).
- Which role is "doctor on duty". Which checks each diagnosis brings to the ward round. Which answers are worrying.
- Before use: test list, scan list and safety questions, medicine list, interaction list, task kinds, consultation points, escalation times for critical results, who may approve an admission.
- Still to be made settings: call outcomes, what was done after a result, refusal reasons, slot length.

## Built differently, on purpose

- The identity of the patient is proved before booking, and a referral needs a proof before it is accepted.
- Signing a discharge asks who authorises it. An admission or a transfer needs a second person.
- Hold or cancel a medicine uses a coded reason. An incident needs the facts tick.
- No record number is invented. The place stays empty until the hospital's numbering exists.
- The witness of a death is named and confirms in person. The form asks for a PIN, but it is not checked or kept.
- A new consent is a draft that a second person verifies.

## Not built yet

- Blood from the consultation page, and one button that sends all requests together.
- Pause with a reason, and the counts for Awaiting investigations, Results ready and Completed in the queue.
- Reviewed results other than critical laboratory ones; "What did you do?" for ordinary results; Remind the department.
- Follow-up call outcome, new date and close. Purpose of an appointment and the free times of the day.
- The five discharge steps. The page has one short form, with a separate plan and authorisation.
- Releasing a reserved bed. How many patients are still to be seen on the round.
- Refer in one panel; remind, make urgent, cancel and ask for more information; the Received step.
- A list of all the doctor's documents, a document number, and Show in French.
- A refused consent. The doctor's own bedside transfusion check: the page says the blood bank records it.
- Handover drafts, number, shift and general message for every handover. Incident number, drafts and added information.
- Report lists for a week or month, and the share of results reviewed on time.
- Several counts use only the first 50, 100 or 200 rows.
