# Spec: Advanced audit log — V1

Status: approved by the owner, 10 December 2026
Requested by the owner on 10 December 2026: "I need an advanced audit log in the system."

## Objective

One place where the Privacy and audit officer and the Hospital director can answer, in seconds and with proof:

- Who opened this patient's record, and why were they allowed?
- What did this member of staff do today?
- Who changed this result, price, permission or setting, and what was it before?
- Was anything done under emergency access, after hours, or against a refusal?

## What exists today (extend, do not rebuild)

- Central store: `services/audit-core` (`medicuria_audit.evidence_events`, hash-chained streams, export requests, retention holds).
- Collector: `services/audit-relay`, 37 source streams from the services; 21 of 37 captured on the demo.
- Five screens (M34): Audit search, Audit event detail, Clinical provenance timeline, Audit evidence export, Retention hold and disposal review.

## Known gaps this spec closes

| Gap | Effect today |
|---|---|
| The central store accepts nothing on the demo because the external proof publisher is not set up (`AUDIT_ATTESTATION_REQUIRED`) | The audit screens are empty; 4,756 records wait in the relay |
| Staff sign-in events are not forwarded | Sign-ins, failed PINs and lockouts are invisible centrally |
| 16 streams are not yet captured | Parts of the hospital leave no central trace |
| Emergency access, job and assignment changes are in the identity database only | Not searchable with everything else |
| Records carry ids, not names or reasons | An officer cannot read them without a developer |
| No alerts | Nobody is told when something unusual happens |

## What "advanced" means here

### 1. Complete

Every one of these is recorded, from every service: sign-in and sign-out, failed sign-in and lockout; every read of a patient
record; every create, change, cancel and approval; every refusal; every print and export; every emergency access request, use,
end and review; every job, assignment, exception and setting change; every administrator action; every audit search and export itself.

A release check fails if a service has a write path or a patient read path with no audit stream.

### 2. Readable

Each record shows, in plain words in English and French:

- **Who**: name, staff ID, job and department at that moment.
- **What**: the action, and for a change the value before and after.
- **Whom**: the patient, where there is one.
- **Why allowed**: the job and assignment, care-team membership, or the emergency grant and its stated reason.
- **When and where**: time, workstation or device, network address, facility.
- **Outcome**: done, refused (and the reason), failed.

Names are resolved when the record is shown, under the viewer's own permissions; the stored record keeps ids only.

### 3. Searchable

One search screen with filters for person, patient, date and time range, action type, department, outcome, and source.
Four ready-made views:

1. **Everything this person did** (a staff timeline).
2. **Everyone who touched this patient** (a patient access report, printable for a patient who asks).
3. **History of this item** (a result, prescription, bill, price, setting).
4. **Emergency access** (every grant, its reason, what was opened, the review decision).

### 4. Watchful

Rules, each a hospital setting that can be switched on, off and tuned, raise an item in the officer's "Needs review" list:

- access to a patient outside the person's department with no care relationship;
- emergency access not reviewed by the next working day;
- a member of staff opening the record of another member of staff, or of a patient sharing their family name;
- activity outside the person's shift;
- more than N patient records opened in M minutes;
- repeated refusals for the same person;
- a change to a job, a price, a drug rule or an audit setting;
- a sign-in from a device not seen before.

Each item is opened, explained and closed by the officer with a note; closing it is itself audited. Nobody reviews their own item.

### 5. Trustworthy

- Records cannot be edited or deleted by anyone, including administrators. Already true (append-only, hash chain); kept.
- A "Verify integrity" action re-checks the chain for a period and shows pass or the first broken link.
- A daily seal: one hash for the day's records, printed on the daily report, so tampering after the fact is detectable
  without an outside service. An outside proof publisher stays supported and optional.
- Retention is a hospital setting (default 10 years, pending the hospital's legal advice); legal hold as today.
- The audit log works offline with the rest of the platform: records queue locally and keep their order.

### 6. Private

- Only the Privacy and audit officer and the Hospital director hold audit permissions. IT administrators do not.
- The officer sees that a record was opened, not its clinical content, unless separately permitted.
- Searching for a named patient or member of staff needs a stated reason, and is recorded.
- Exports are watermarked with the requester and the time, and need a second person's approval as today.

## Design

| Part | Change |
|---|---|
| audit-core | Accept records without an outside proof when the hospital setting "local sealing" is on; write the daily seal. Add the review-item table, rules table and functions. |
| audit-relay | Add the missing streams, the staff sign-in service, and the identity database (emergency access, jobs, assignments). |
| Services | Close any path the release check finds unrecorded. |
| Web (M34) | Extend the five existing screens: readable records, the four views, "Needs review", "Verify integrity". Existing kit only. |
| Dashboards | One "Needs review" panel on the Privacy and audit officer's home; a count on the director's home. |

## Commands

- Store tests: `mvn -o -B -ntp test` in `services/audit-core` and `services/audit-relay` (Java 25, disposable PostgreSQL 18.6)
- Coverage check: `python3 tools/verify_audit_coverage.py` (new)
- Browser: `node tests/e2e_audit_log.cjs` (new)

## Success criteria

1. On the demo, a doctor opens a patient; within 60 seconds the officer finds that read by patient and by doctor, with name, job, reason allowed and device.
2. All source streams are captured; the coverage check reports zero unrecorded write or patient-read paths.
3. A sign-in, a failed PIN, a refusal, a print, an emergency access and a job change each appear in search.
4. Each alert rule fires on a staged case and stays silent on a normal one. One test per rule.
5. Changing one stored byte makes "Verify integrity" fail at that record.
6. An IT administrator cannot open any audit screen; the officer cannot open a clinical note from the audit log.
7. Every audit search and export appears in the log.
8. Search over one million records returns the first page in under two seconds on the reference machine.
9. English and French; phone, tablet and desktop; keyboard and screen-reader checks.

## Boundaries

- Always: append-only; second-person approval for exports; test first.
- Ask first: any change to retention; sending audit data outside the hospital.
- Never: a way to edit or delete a record; storing passwords, PINs or clinical free text in audit records; switching integrity checks off silently.

## Out of scope (deferred)

- Machine-learning anomaly detection.
- Sending records to an outside security monitoring product.
- Patient self-service access reports in the portal (the officer prints them in V1).

## Decisions (owner, 10 December 2026)

1. Retention is 10 years until the hospital's legal adviser confirms.
2. The Hospital director sees summaries and the "Needs review" list, not every record.
3. The Hospital director reviews alerts about the Privacy and audit officer's own activity.

## Decision (owner, 23 December 2026): the activity log
This replaces success criterion 6 and any earlier decision that kept IT away from the log. Heads of department read the log of their own department; the hospital administrator, the hospital director (also acting and deputy), the IT department and the privacy and audit officer read all of it.
- Page: `/workforce/activity-log`, from the name menu, My department (heads) and the director's Quality and safety page. The older audit screens stay, with their own rights: the activity log does not open them, and it shows no clinical content, only who did what, when, about which patient or person, and the result.
- Rights: `m34:activity_all` and `m34:activity_department`. The starting choice is in `job-accounts.catalog` and `pilot-roles.catalog`; afterwards an administrator adds or removes them for a job like any other right (`job_roles_activity_log_v1.sql`).
- The audit service works out which departments a person heads. A head for whom it has none is told why nothing is shown and that human resources can link the sign-in to the department.
- A patient is named only to a reader who may see patients; others see a record number. Reading, printing and exporting the log are themselves recorded.
