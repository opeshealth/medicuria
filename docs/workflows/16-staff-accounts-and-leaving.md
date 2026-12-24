# 16. Staff account, jobs, approval and leaving

**Who:** HR officer (staff file, approval, leaving), IT administrator (prepares the account), hospital director (some decisions).

```mermaid
flowchart TD
  A[HR creates the staff file] --> B[IT prepares the account and chooses the job]
  B --> C{HR decides}
  C -->|Refused| D[IT is told why]
  C -->|Approved| E[One-time password shown once] --> F[Person signs in and chooses their own password]
  F --> G[Person works with the rights of the job]
  G --> H[Leaving recorded] --> I[Second person approves] --> J[Steps finished, access ends]
```

## Steps

1. **Staff**, `/workforce/hr/area/people`: HR creates the staff file.
2. **Onboarding and verification**, `/workforce/access/account-onboarding-and-verification`: IT chooses people from the staff files and gives each a job and a department. One person may hold several jobs.
3. **Waiting for me**, `/workforce/hr/waiting`: HR checks the person, the department and the job, then approves or refuses with a reason.
4. **Staff accounts**, `/workforce/access/workforce-accounts`: IT gives the one-time password. It is shown once.
5. The person signs in with their staff ID and chooses their own password and PIN.
6. Forgotten PIN or password, or a locked account: IT checks who is asking, then resets or unlocks on the same page.
7. Rights are reviewed on **Access reviews**, `/workforce/access/access-reviews-and-revocation`.

### Leaving

1. HR opens the staff file and records the leaving: reason and last working day.
2. A second person approves.
3. The steps are confirmed: tasks, roster, head role, clinical work, final pay, equipment and documents.
4. The access ends on the last day. An urgent removal closes it at once.

## What the system does by itself

- Tells HR about a new request, and the administrator about the decision.
- Gives the rights of the approved jobs, and hides the pages a person may not use.
- Links the account with the staff file, so that the roster and tasks work.
- Locks the screen when nobody uses it.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| The person is not in the list | HR creates the staff file first. |
| You prepared this account | Another person approves. Nobody gives rights to themselves. |
| The one-time password expired | IT makes a new one. |
| Leaving cannot be completed | Finish the steps that are still open. |

## Settings

| Setting | Default |
| --- | --- |
| `m33.staff.accountApprover` | human resources |
| `m33.staff.oneTimePasswordHours` | 72 |
| `m33.session.maxHours` | 12 |
| `m33.screenLock.idleMinutes`, `m33.screenLock.unlockTries` | 5, 3 |
| `m33.adminSettings.accessReviewMonths` | 6 |
| `leaving_second_person_required` | 1 (yes) |
| `leaving_access_end_hour` | 24 |
| `leaving_required_steps` | all seven steps |

## Not built

- Checking a licence with the professional order by computer. HR checks the paper.

## For developers

`services/staff-signin`, `services/identity`, `apps/web/components/identity-and-access`, `apps/web/components/hr/people`.
