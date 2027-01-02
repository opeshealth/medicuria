# Clinical notes and diagnoses

**Stage: 3 Checked.** A doctor opens the patient from the queue, writes the history, examination and diagnosis on one page, orders and prescribes, then signs the note, which can afterwards only be amended.

**Next step to the following stage:** a doctor of the hospital writes, signs and prints one consultation of an invented patient, without help.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes

Step by step: [workflow page](../../workflows/04-consultation.md). All modules: [module table](README.md).

## What it is for

Holds the consultation note, diagnoses and other encounter documents, with signing and linked amendments.

## Who uses it

- Doctors and specialists write and sign. Nurses and pharmacists read what their job allows.
- Jobs with its pages in their menu: Doctor, Nurse, Pharmacist, Radiologist, Specialist doctor, Surgeon.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor opens the patient from the queue and works on one page: history, examination, diagnoses, orders, prescription and plan.
- The note saves itself while the doctor writes and is still there after a reload.
- Diagnoses are chosen from the hospital's ICD-10 list.
- The doctor signs alone by default. A colleague's review is a setting (`workflowRules.note.second_review_required`, off).
- The hospital director reads signed notes only where the hospital allows it (`workflowRules.note.director_reads`, off).
- What the hospital's former system held about a patient (visits, notes, diagnoses, vital signs, laboratory, prescriptions, treatments, births, contacts) can be loaded once and is then read on the tab Former system of the patient record, and by the laboratory as a register on the page Former system records. It is history: reading only, each kind under the right of the same kind of record of Medicuria, each reading in the read audit. Written, not yet checked.
- A signed note is never overwritten. A correction is a linked amendment.
- Sick certificate, notifiable-disease report and other papers are made from the consultation. The certificate works out the last day itself.
- Results come back to the doctor on My work, in the results inbox and by the bell.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Clinical workspace | `/workforce/clinical-notes/clinical-workspace` | Patient banner, encounter timeline, problems, allergies, current orders, relevant results | Start clinical note |
| Note editor | `/workforce/clinical-notes/note-editor` | Template version, history, examination, assessment, plan, author and draft status | Save draft |
| Diagnosis and problem list | `/workforce/clinical-notes/diagnosis-and-problem-list` | Code system, code, description, status, onset, certainty and author | Add diagnosis |
| Note signing review | `/workforce/clinical-notes/note-signing-review` | Rendered complete note, diagnoses, author, encounter and missing mandatory items | Sign note |
| Signed note and amendments | `/workforce/clinical-notes/signed-note-and-amendments` | Original signature, amendments, reason, author and timestamps | Create linked amendment |

## Settings

12 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `doctorDesk.bloodBankRole` | Role that receives a doctor’s questions and reminders: blood bank | `BLOOD_BANK` | on a page |
| `doctorDesk.imagingRole` | Role that receives a doctor’s questions and reminders: imaging | `IMAGING` | on a page |
| `doctorDesk.laboratoryRole` | Role that receives a doctor’s questions and reminders: laboratory | `LABORATORY` | on a page |
| `doctorDesk.orderButtons` | Where the doctor’s extra order buttons stand | `OTHER_SCREENS` | on a page |
| `doctorDesk.pharmacyRole` | Role that receives a doctor’s questions and reminders: pharmacy | `PHARMACY` | on a page |
| `doctorDesk.resultLists` | Where the doctor’s three extra result lists open | `OTHER_SCREENS` | on a page |
| `doctorDesk.reviewActions` | Answers to “What did you do?” after a critical result | `[{"code": "PATIENT_INFORMED", "en": "Patient informed", "...` | on a page |
| `m05.directorNotes.visits` | Latest visits whose signed notes a director may read | `20` | on a page |
| `workflowRules.note.director_reads` | The hospital director may read patients' signed notes | off | on a page |
| `workflowRules.note.registration_before_signing` | A doctor's professional registration must be recorded before they can sign notes | off | on a page |
| `workflowRules.note.second_review_required` | A second clinician must review a doctor's note before it is signed | off | on a page |
| `workflowRules.practitioner.credential_second_person` | Another person checks the licence of a professional | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 10 files, 61 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (7, in the database of clinical-core, schema `public`): `doctor_desk_settings`, `doctor_result_reviews`, `stay_open_work_decisions`, `encounter_diagnoses`, `former_clinical_records`, `note_*`. The main table of visits, notes and vital signs is shared: `medicuria_longitudinal_cases_quarantine`.
- Sends: no event.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Orders go to laboratory (M11), imaging (M12) and prescribing (M08).
- Shows allergies (M07), vital signs (M06) and the triage note (M03).
- Prints use the letterhead of forms and documents (M31). Follow-ups go to appointments (M02).

## Not built or not proven

- The ICD-10 list must be loaded in clinical content (M30).
- Writing a note while the server is unreachable is not proven end to end. Use the paper sheet and enter it later.
- The discharge plan shows all proposed medicines and is refused in words above 4,096 characters, never cut (written 2 January 2027, not yet checked on the demo).

## Done when

- [ ] A doctor calls a patient from the queue, writes history, examination and a diagnosis from the ICD-10 list, and signs.
- [ ] The page is closed in the middle of the note and opened again: what was written is still there.
- [ ] A signed note cannot be changed. An amendment stands beside it, with its reason and author.
- [ ] The laboratory, imaging and the pharmacy each see the order or prescription made in the consultation.
- [ ] The sick certificate prints with the right name, dates and letterhead.
- [ ] A receptionist who opens the address of a note is refused.
- [ ] A whole consultation is done in French, with no English left on the page or the paper.
- [ ] The doctor reads and writes a note on a phone without sideways scrolling.

## Codes and contracts

| Item | Values |
|---|---|
| Module ID | M05 |
| File stem | clinical-notes-and-diagnoses |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-former-records-v1.json`, `medicuria-clinical-order-search-v1.json`, `medicuria-m040506-restricted-v1.json`, `medicuria-m05-attachments-authority-v1.json`, `medicuria-m05-consultation-summary-v1.json`, `medicuria-m05-diagnoses-v1.json`, `medicuria-m05-doctor-desk-v1.json`, `medicuria-m05-note-signature-worklist-v1.json`, `medicuria-m05-patient-calls-v1.json`, `medicuria-m05-practitioner-registry-v1.json`, `medicuria-triage-to-consultation-v1.json` |
| Screens | M05-S01, M05-S02, M05-S03, M05-S04, M05-S05 |

- 2 January 2027 (written, not checked): the consultation opens with fewer reads and fewer waits. The chart and the note are asked for while the visit itself is being confirmed, out of sight until it is; the vital signs come in one read; the reads of one visit no longer wait for each other in the clinical service (a shared lock instead of an exclusive one; a saving still waits for them). Not proven: the time on the hospital server.
- 28 December 2026 (written, not checked): signing makes fewer trips. The nurse's write-and-sign goes in one browser call (`command-sequence`, 7 steps to the clinical service instead of 20, every command still with its own right check, revision check and audit record); signing a draft takes 4 steps instead of 8; the note page says Signed when the signature is stored and re-reads behind it. The diagnosis editor opens in front from "Record a diagnosis" and the row buttons Correct and Withdraw; closing with unsaved text asks first. Next: the doctor's write-and-sign form on the same call; one server command for create and sign.
