# Clinical notes and diagnoses

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/04-consultation.md). All modules: [module table](README.md).

## Purpose

Holds the consultation note, diagnoses and other encounter documentation, with signing and linked amendments.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, HR officer.
- The department-head tick adds this module's approval powers for: HR officer.
- Users named in the source architecture: Clinician; authorized clinical records reviewer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Clinical workspace | `/workforce/clinical-notes/clinical-workspace` | Patient banner, encounter timeline, problems, allergies, current orders, relevant results | Start clinical note |
| Note editor | `/workforce/clinical-notes/note-editor` | Template version, history, examination, assessment, plan, author and draft status | Save draft |
| Diagnosis and problem list | `/workforce/clinical-notes/diagnosis-and-problem-list` | Code system, code, description, status, onset, certainty and author | Add diagnosis |
| Note signing review | `/workforce/clinical-notes/note-signing-review` | Rendered complete note, diagnoses, author, encounter and missing mandatory items | Sign note |
| Signed note and amendments | `/workforce/clinical-notes/signed-note-and-amendments` | Original signature, amendments, reason, author and timestamps | Create linked amendment |

## Main workflows

- Life cycle: draft → signed → amended; entered-in-error branch; signed content preserved.
- Draft and review before signing; signatures preserve original content; corrections use linked amendments, never silent overwrite.
- A signed note is never overwritten; a correction is a linked amendment and the original stays.
- Signing needs a signing privilege; the list of privilege codes that may sign is a setting.

## Settings

Made from the settings register on 23 December 2026 (9 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `doctorDesk.bloodBankRole` | Role that receives a doctor’s questions and reminders: blood bank | `BLOOD_BANK` | Yes |
| `doctorDesk.imagingRole` | Role that receives a doctor’s questions and reminders: imaging | `IMAGING` | Yes |
| `doctorDesk.laboratoryRole` | Role that receives a doctor’s questions and reminders: laboratory | `LABORATORY` | Yes |
| `doctorDesk.orderButtons` | Where the doctor’s extra order buttons stand | `OTHER_SCREENS` | Yes |
| `doctorDesk.pharmacyRole` | Role that receives a doctor’s questions and reminders: pharmacy | `PHARMACY` | Yes |
| `doctorDesk.resultLists` | Where the doctor’s three extra result lists open | `OTHER_SCREENS` | Yes |
| `doctorDesk.reviewActions` | Answers to “What did you do?” after a critical result | `[{"code": "PATIENT_INFORMED", "en": "Patient informed", "...` | Yes |
| `workflowRules.note.registration_before_signing` | A doctor's professional registration must be recorded before they can sign notes | Off | Yes |
| `workflowRules.note.second_review_required` | A second clinician must review a doctor's note before it is signed | Off | Yes |

No setting is registered for this module yet.

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Privilege codes allowed to sign a note (empty means nobody can sign) | `notes.signing_privilege_codes` | Doctor and nurse privilege codes | environment value | Today an environment value; empty blocks every signature on a fresh install. |
| A practitioner's credential is verified by someone other than the person who recorded it | `workflowRules.practitioners.verifier_differs_from_recorder` | Off | hardcoded | Small hospitals. Never by the practitioner themselves (fixed). |

Refuses until configured (installation must supply a value):

- Note signing privilege codes empty: nobody can sign. The installation supplies: doctor and nurse privilege codes as the starting value.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 10 files, 59 operations, 36 with a described answer.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/clinical-notes-and-diagnoses.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Signing and amendments have no executed end-to-end proof.
- The signing privilege list is an environment value; empty means nobody can sign.
- Medical certificate (sick note) is listed in the consultation drawer but waits for an approved document template; a draft built under the mortuary routes is to be rebuilt here with a doctor permission.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M05 |
| File stem | clinical-notes-and-diagnoses |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-order-search-v1.json`, `medicuria-m040506-restricted-v1.json`, `medicuria-m05-attachments-authority-v1.json`, `medicuria-m05-consultation-summary-v1.json`, `medicuria-m05-diagnoses-v1.json`, `medicuria-m05-doctor-desk-v1.json`, `medicuria-m05-note-signature-worklist-v1.json`, `medicuria-m05-patient-calls-v1.json`, `medicuria-m05-practitioner-registry-v1.json`, `medicuria-triage-to-consultation-v1.json` |
| Screens | M05-S01, M05-S02, M05-S03, M05-S04, M05-S05 |
| Requirement IDs (`registers/acceptance/specifications/clinical-notes-and-diagnoses.json`) | M05-SPEC-LIFECYCLE, M05-UX-PERSONAS, M05-UX-WORKFLOW, M05-S01-FIELDS, M05-S01-ACTION, M05-S02-FIELDS, M05-S02-ACTION, M05-S03-FIELDS, M05-S03-ACTION, M05-S04-FIELDS, M05-S04-ACTION, M05-S05-FIELDS, M05-S05-ACTION, M05-FLOW-W01, M05-PRINT-P08, M05-UX01, M05-UX02, M05-UX03, M05-UX04, M05-UX05, M05-UX06, M05-UX07, M05-UX08, M05-UX09, M05-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/clinical-notes-and-diagnoses.json`) | M05-LIFECYCLE, M05-GATE-FUNCTIONAL, M05-GATE-API, M05-GATE-DATABASE, M05-GATE-WEB, M05-GATE-NATIVE, M05-GATE-SECURITY, M05-GATE-RELIABILITY, M05-GATE-INTEGRATION, M05-GATE-REPORTS, M05-GATE-OPERATIONS, M05-GATE-CLINICAL |
