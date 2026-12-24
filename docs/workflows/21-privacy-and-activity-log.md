# 21. Privacy requests and the activity log

**Who:** privacy and audit officer. The hospital director reads the activity log.

```mermaid
flowchart TD
  A[Patient asks: see, correct, object, erase] --> B[Case opened] --> C[Officer looks into it]
  C --> D[Granted or refused, with a reason] --> E[Case closed]
  F[Staff open a patient's record] --> G[Written in the activity log] --> H[Officer can see who opened it]
  I[Emergency access] --> J[Reviewed afterwards by another person]
```

## Steps

1. **Privacy requests and incidents**, `/workforce/privacy/privacy-requests-and-incidents`: open the case, note what was asked, decide, close.
2. A request to give data to somebody else: **Disclosure requests**, `/workforce/privacy/disclosure-request-review`.
3. **Consent directives**, `/workforce/privacy/consent-directive-capture`: what the patient allows or refuses beyond care.
4. **Retention, holds and disposal**, `/workforce/audit/retention-hold-and-disposal-review`: how long records are kept, and holds.
5. **Activity log**, `/workforce/activity-log`, and **Audit search**, `/workforce/audit/audit-search`: who did what, when, with name, job and department.
6. "Who opened this record" shows each opening of one patient's record.

### Emergency access

1. A clinician who has no right to a record asks for emergency access, with a reason and their PIN.
2. The record opens for a short time.
3. Another person reviews it on **Emergency access review**, `/workforce/access/emergency-access-review`.

## What the system does by itself

- Writes a line for each change, together with the change itself.
- Asks for a reason when a record marked as sensitive is opened.
- Shows cases that are near or past their day.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Reason asked before the record opens | Write it. The record then opens. |
| You asked for this access | Another person reviews it. |
| Erasure is refused because of a hold | A different person than the one who placed the hold releases it, when the law allows. |

A log line can never be changed or removed.

## Settings

| Setting | Default |
| --- | --- |
| `privacy.caseDueDays` | 30 |
| `restrictedRecords.askReason`, `restrictedRecords.reasonHours` | on, 12 |
| `m33.adminSettings.emergencyAccessMinutes` | 30 |
| `m33.emergencyAccess.reviewHours` | 24 |
| `m33.emergencyAccess.pinRecheck` | on |
| `m33.emergencyAccess.requestJobs` | clinical jobs |

## Not built

- Approving an erasure does not delete clinical data by itself. The department that holds the data does the work and records the proof.

## For developers

`services/privacy-core`, `services/audit-core`, `services/audit-relay`, `apps/web/components/privacy`.
