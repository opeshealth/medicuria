# Clinical notes and diagnoses

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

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
- By default the author signs their own note straight from the draft ("Sign and finish"). A hospital that wants a second review switches on `workflowRules.notes.signing_requires_second_review`; then another clinician reviews the note and marks it ready before the author signs. Signatures preserve original content; corrections use linked amendments, never silent overwrite.
- A signed note is never overwritten; a correction is a linked amendment and the original stays.
- Signing needs a signing privilege; the list of privilege codes that may sign is a setting.

## Settings

Registered settings:

| Setting | Default | Where | Effect |
|---|---|---|---|
| `workflowRules.notes.signing_requires_second_review` (rule `notes.signing_requires_second_review`) | Off | Hospital settings, workflow rules (facility configuration); clinical-core V509, `WorkflowRule` | Off: the author signs their own draft alone, and the note records that it was signed alone (`singleAuthorSigned`, part of the audited state digest). On: `note.sign` from a draft is refused (409 `state_conflict`); the note is signed only after `note.request_review` to another clinician and that clinician's `note.ready_to_sign`. The review path works in both modes. |

Choice and basis (2026-12-13): the owner's drawing shows the doctor finishing a consultation with "Sign and finish", without a second person. Single-author signing of one's own note is the norm in outpatient EMRs; a mandatory second review is an optional governance choice of the hospital, so it is a setting with the default off. It does not replace the signing privilege: `note.sign` still needs a current grant in the professional-authority registry for one of the codes in `MEDICURIA_NOTE_SIGNING_CODES` in both modes. The rule is read in the transaction that writes the signature; if it cannot be read, a draft is not signed. Notes live inside the encrypted case snapshot, so the database has no note columns to put a CHECK on; the decision is stamped on the note inside the hash-chained audit state instead.

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| Privilege codes allowed to sign a note (empty means nobody can sign) | `notes.signing_privilege_codes` | Doctor and nurse privilege codes | environment value | Today an environment value; empty blocks every signature on a fresh install. |
| A practitioner's credential is verified by someone other than the person who recorded it | `workflowRules.practitioners.verifier_differs_from_recorder` | Off | hardcoded | Small hospitals. Never by the practitioner themselves (fixed). |

Refuses until configured (installation must supply a value):

- Note signing privilege codes empty: nobody can sign. The installation supplies: doctor and nurse privilege codes as the starting value.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. Longitudinal code (about 2,900 lines) and inbox (about 600 lines), diagnoses, signing gate, 6 migrations, 4 contracts. Consultation save and reopen are proven in the first workflow.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/clinical-notes-and-diagnoses.json` are verified. Engineering accepted: no.

## Known gaps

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
| Contracts (`contracts/openapi/`) | medicuria-m040506-restricted-v1.json, medicuria-m05-attachments-authority-v1.json, medicuria-m05-diagnoses-v1.json, medicuria-m05-note-signature-worklist-v1.json, medicuria-m05-practitioner-registry-v1.json, medicuria-triage-to-consultation-v1.json |
| Screens | M05-S01, M05-S02, M05-S03, M05-S04, M05-S05 |
| Requirement IDs (`registers/acceptance/specifications/clinical-notes-and-diagnoses.json`) | M05-SPEC-LIFECYCLE, M05-UX-PERSONAS, M05-UX-WORKFLOW, M05-S01-FIELDS, M05-S01-ACTION, M05-S02-FIELDS, M05-S02-ACTION, M05-S03-FIELDS, M05-S03-ACTION, M05-S04-FIELDS, M05-S04-ACTION, M05-S05-FIELDS, M05-S05-ACTION, M05-FLOW-W01, M05-PRINT-P08, M05-UX01, M05-UX02, M05-UX03, M05-UX04, M05-UX05, M05-UX06, M05-UX07, M05-UX08, M05-UX09, M05-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/clinical-notes-and-diagnoses.json`) | M05-LIFECYCLE, M05-GATE-FUNCTIONAL, M05-GATE-API, M05-GATE-DATABASE, M05-GATE-WEB, M05-GATE-NATIVE, M05-GATE-SECURITY, M05-GATE-RELIABILITY, M05-GATE-INTEGRATION, M05-GATE-REPORTS, M05-GATE-OPERATIONS, M05-GATE-CLINICAL |
