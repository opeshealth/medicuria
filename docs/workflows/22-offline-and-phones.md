# 22. Offline work and phones

**Who:** every member of staff; the IT administrator follows the changes that wait.

```mermaid
flowchart TD
  A[Connection is lost] --> B{Where do you work?}
  B -->|Computer| C[Write on the paper sheet] --> D[Enter it later: copied from a paper sheet]
  B -->|Staff phone app| E[The change waits on the phone] --> F[Sent when the connection is back]
  F --> G{Record changed meanwhile?}
  G -->|No| H[Saved]
  G -->|Yes| I[Conflict review by another person]
```

## On a computer

1. When the page says that nothing was saved, it is not saved. The computer keeps no waiting list of changes.
2. Write on the paper sheets, printed beforehand from **Print lists**, `/workforce/print-lists`.
3. When the system is back, enter each line. Press "Copied from a paper sheet", and give the real time and the number of the sheet.
4. Mark the line as entered, and keep the sheet.

On paper the system cannot check allergies, interactions or doses. Check them by hand.

## On a phone

1. The staff app opens the pages of the person's job.
2. A change that can wait is kept on the phone under the name of the person who wrote it, and sent later.
3. IT sees waiting changes on **Offline and pending changes**, `/workforce/offline/pending-changes-queue`, and decides conflicts on **Sync conflicts**, `/workforce/offline/synchronization-conflict-review`.
4. Interruptions are listed on **Service interruptions**, `/workforce/offline/reconciliation-history`.

The patient app shows the patient's own appointments, results, documents and bills.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Conflict | Another person than the author compares both versions and chooses. |
| The device session ended | Sign in again with a connection. |
| The phone was lost | IT revokes the device. |

## Settings

| Setting | Default |
| --- | --- |
| `device_session_minutes` | 480 |
| `mobile.pausedForm.ttlHours` | 12 |
| `m18.portalOpen` | on |
| `m18.resultsReleaseHours` | 72 |
| `m18.phonePayments` | off |

## Not built

- Offline saving in the web pages.
- Alerts to a phone whose app is closed.
- Not every page of the web is in the phone app.

## For developers

`services/offline-sync-core`, `services/portal-core`, `apps/staff-mobile`, `apps/patient-mobile`, `apps/web/lib/print-lists/downtime.ts`.
