# 16. Staff account, jobs, approval and leaving

**Who:** HR officer (staff file, approval of the account), head of HR (staff file link, leaving), IT administrator (prepares the account), hospital director (some decisions).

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

### Linking an existing account to the staff file

A new account is linked to the staff file with the same staff ID by itself, soon after the approval. When **My profile** says that the account is not yet linked to a staff record:

1. The person opens **My profile**, `/workforce/my-profile`, types the staff number in the box "Staff ID" and presses "Request the link". HR reads the number from the staff file. If the file shows an "Older staff number", use that one.
2. The page shows a request code. The person gives it to HR.
3. A second person, the head of HR, opens **Waiting for me**, `/workforce/hr/waiting`, compares the code and the person, and approves or refuses with a reason. Nobody approves their own request.
4. The person opens My profile again: roster, leave and pay are there.

A general doctor does not see the request form on My profile today. For a doctor, IT opens the person on **Staff accounts** and presses "Ask Human Resources to link it". The head of HR then decides as in step 3. IT can do the same for anyone who cannot ask.

### Leaving

1. HR opens the staff file and records the leaving: reason and last working day.
2. A second person, the head of HR, approves.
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
| "Link request waiting for human resources" | Give the request code to HR. The head of HR decides. |
| HR sees no name on a link request | The number typed is not in a staff file. HR refuses it with the reason, and the person asks again with the right number. |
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
