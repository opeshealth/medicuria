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

1. HR, the IT administrator or the hospital director opens the staff file and records the leaving: reason and last working day. Nobody records their own.
2. A second person approves: the head of HR or the director, never the person who recorded it.
3. The steps are confirmed: tasks, roster, head role, clinical work, final pay, equipment and documents.
   The case shows the open clinical work of the person as counts (notes to sign, results nobody read, patients under their care, open consultations, tasks, handovers, prescriptions in force), read at the clinical service by the administrator or the director. They record the list and who takes the work over. Not recorded means unknown, never none.
4. The access ends on the last day. An urgent removal closes it at once.
5. Nothing is deleted. The staff file stays with the status Left, the person's name stays on every note, order, payment and audit line, and lists for new work no longer offer the person. A rehire reopens the same file.

## What the system does by itself

- Tells HR about a new request, and the administrator about the decision.
- Gives the rights of the approved jobs, and hides the pages a person may not use.
- Links the account with the staff file, so that the roster and tasks work.
- Locks the screen when nobody uses it.

### Correcting a staff file, and a record made by mistake

1. HR, the hospital director or the administrator opens the staff file and presses **Edit details**. The form has four groups: identity, contact, employment (hire date) and professional (a licence or diploma handed in at the office). Only what was changed is saved, and every change is kept in the history. Nobody edits their own file this way: they use My profile.
2. Department, job, status, contract, pay and payment account are shown there but changed by their own requests, which keep their approval. The staff ID never changes.
3. A record created by mistake (a duplicate, the wrong person) is removed with **Delete staff record** and a reason. It leaves every list; the record, the reason and who removed it are kept, and its staff ID is not given to anybody else. Nobody deletes their own record.
4. A person with any recorded work cannot be deleted. The form says what is recorded and offers **Start exit instead**: the leaving above.

### Correcting a staff file, and a record made by mistake

1. HR, the hospital director or the administrator opens the staff file and presses **Edit details**. The form has four groups: identity, contact, employment (hire date) and professional (a licence or diploma handed in at the office). Only what was changed is saved, and every change is kept in the history. Nobody edits their own file this way: they use My profile.
2. Department, job, status, contract, pay and payment account are shown there but changed by their own requests, which keep their approval. The staff ID never changes.
3. A record created by mistake (a duplicate, the wrong person) is removed with **Delete staff record** and a reason. It leaves every list; the record, the reason and who removed it are kept, and its staff ID is not given to anybody else. Nobody deletes their own record.
4. A person with any recorded work cannot be deleted. The form says what is recorded and offers **Start exit instead**: the leaving above.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| The person is not in the list | HR creates the staff file first. |
| You prepared this account | Another person approves. Nobody gives rights to themselves. |
| "Link request waiting for human resources" | Give the request code to HR. The head of HR decides. |
| HR sees no name on a link request | The number typed is not in a staff file. HR refuses it with the reason, and the person asks again with the right number. |
| The one-time password expired | IT makes a new one. |
| Leaving cannot be completed | Finish the steps that are still open. |
| "The record changed. Reload it and try again." | Somebody else saved the file meanwhile. Close the form, open it again and repeat the change. |
| The record cannot be deleted: recorded work | Start the exit instead. A change that waits is decided first; an active staff card is revoked first. |
| The sign-in service did not say whether the staff ID was used | Nothing is deleted. Try again later. |
| "The record changed. Reload it and try again." | Somebody else saved the file meanwhile. Close the form, open it again and repeat the change. |
| The record cannot be deleted: recorded work | Start the exit instead. A change that waits is decided first; an active staff card is revoked first. |
| The sign-in service did not say whether the staff ID was used | Nothing is deleted. Try again later. |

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
| `staff_removal_second_person_required` | 0 (no): one person removes a record made by mistake, with a reason. 1: one proposes, another approves |
| `staff_removal_second_person_required` | 0 (no): one person removes a record made by mistake, with a reason. 1: one proposes, another approves |
| `leaving_open_work_rule` | WARN: the leaving is closed and its record keeps the list. BLOCK: closed only when no work that stops a patient's care remains, or a successor is named |

## Not built

- Checking a licence with the professional order by computer. HR checks the paper.
- A staff photograph and an employment type in the staff file. Bringing a removed record back from a screen.
- A staff photograph and an employment type in the staff file. Bringing a removed record back from a screen.
- Moving a leaver's open work to the successor from the leaving case: it is done on the screen that owns the work. Imaging results, appointments and approvals waiting for the person are not counted.

## For developers

`services/staff-signin`, `services/identity`, `apps/web/components/identity-and-access`, `apps/web/components/hr/people`.
