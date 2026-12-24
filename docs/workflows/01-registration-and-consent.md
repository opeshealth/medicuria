# 1. Registration and consent

**Who:** receptionist. Medical records officer for duplicate records. Emergency staff may register a patient whose name is not known.

```mermaid
flowchart TD
  A[Patient arrives] --> B[Search the patient]
  B -->|Found| C[Open the record and confirm identity]
  B -->|Not found| D[Fill in the registration]
  D --> E{Similar patient on file?}
  E -->|Same person| C
  E -->|Different person| F[Save: patient number is given]
  C --> G[Record consent for care]
  F --> G
  G --> H[Arrival and ticket]
```

## Steps

1. **Register patient**, `/workforce?desk=register`: search first, by name, telephone or patient number.
2. If the patient is found, open the record and compare the details with the person or the document shown.
3. If not, fill in the form. One of family name and given name is enough. If the date of birth is not known, give the age. Choose the identity document, or "No document presented".
4. When the system shows a similar patient, ask the person. Choose "Use this record", or tick that none of them is the same person.
5. For a child or a dependent person, link the record of the parent or relative. An old paper file number can be noted.
6. Record the answer on consent for care: given, given by a relative, refused, or not possible now.
7. Save, then record the arrival. See [Queue and triage](02-queue-and-triage.md).
8. Papers of the patient are kept on **Patient documents**, `/workforce?desk=documents`.

## What the system does by itself

- Gives the patient number (letters and digits chosen by the hospital).
- Warns about a similar name before a second record is made.
- Makes a consent given at the desk count at once, and puts a missing consent on the tasks list.
- Writes every step in the activity log.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Sex is missing | Choose male or female. Only an emergency registration may leave it empty; it then shows "Not recorded". |
| Too many searches in a minute | Wait a moment, then press save again. What you typed is still there. |
| The identity is provisional | A second member of staff checks the document and verifies the identity. Care does not wait for it. |
| Consent was refused | Care goes on by default. The doctor sees a notice. |
| Consent is not possible now | Go on with care and collect it later from the tasks list. |
| The same patient has two records | Medical records: **Possible duplicate patients**, `/workforce/records/possible-duplicate-patients`. One person asks for the merge and a second person decides on **Merge approval and history**, `/workforce/records/merge-approval-and-history`. Undoing a merge also takes two people. Both pages are in "All my pages". |

## Settings

| Setting | Default |
| --- | --- |
| `m01.registration.patientNumberPrefix`, `m01.registration.patientNumberDigits` | SPH, 7 |
| `m01.registration.patientSearchesPerMinute` | 120 |
| `workflowRules.registration.sex_required` | on |
| `privacy.careConsentRequired` (the record opens only with consent) | off |
| `privacy.careConsentApproval` | at the desk, at once |
| `privacy.careConsentValidDays` | 365 |
| `privacy.careConsentEmergencyHours` | 72 |
| `privacy.guardianUnderAge` | 18 |
| `m32.consentFollowup.dueHours` | 24 |

## Not built

- Medicuria does not give Health IDs. They come from OHN; Medicuria only links them.

## For developers

`services/clinical-core/src/main/java/org/medicuria/registration`, `services/clinical-core/src/main/java/org/medicuria/consent`, `services/privacy-core`.
