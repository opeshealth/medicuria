# Identity and access

**Stage: 3 Checked.** A member of staff gets an approved account and job, signs in with staff ID and password or PIN, and loses the access when they leave.  
**Next step to the following stage:** the IT administrator adds one new colleague, human resources approves, and the colleague signs in and chooses a password and PIN, without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes.

Step by step: [workflow page](../../workflows/16-staff-accounts-and-leaving.md). All modules: [module table](README.md).

## What it is for

Signs staff in with their staff ID and password or PIN, gives jobs and rights, handles emergency access, and provides the shared pages of the workspace.

## Who uses it

- Everyone signs in. The IT administrator prepares accounts; human resources approves them.
- Jobs with its pages in their menu: HR officer, IT administrator, Medical records officer.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A person signs in with the staff ID and a password or PIN. Keycloak is not used.
- A job gives a menu and rights. A person may also have a department, a ward and a shift. The server checks every right again.
- Human resources first creates the staff file. A new account or an added job is prepared by the administrator and approved by human resources (`m33.staff.accountApprover`). Nobody approves an account they prepared, or their own. The same approver decides a reopened account, a changed job, a role, a request for access and a clinical privilege.
- The first sign-in uses a one-time password that works for 72 hours.
- Roles and permissions shows each job. The administrator adds a right to a job, but not to a job they hold.
- In an emergency a doctor can open a record outside their rights for 30 minutes (`m33.adminSettings.emergencyAccessMinutes`) with the PIN and a reason. Another person always reviews it afterwards. The hospital picks who reviews among its leaders (`m33.emergencyAccess.reviewJobs`: hospital director, medical director, privacy and audit officer, ward manager, IT administrator). Until it has chosen, the privacy and audit officer and the hospital director review (`m33.emergencyAccess.directorReviews`, on since 28 December 2026), so a new hospital always has a reviewer. The list is never empty, a change takes two people, nobody adds a job they hold, and nobody reviews their own access. A reviewer named by two database operators still reviews. Changing the length needs two people.
- The screen locks after 5 minutes without use (`m33.screenLock.idleMinutes`); a hospital may choose 1 to 600 minutes (10 hours, since 28 December 2026). The lock is kept by the server.
- Access ends by itself on the last working day of a person who leaves, and when a suspension approved in human resources starts. Opening it again after a suspension needs a second person.
- When somebody’s job or account ends, or their staff record is removed, the form says beforehand which decisions would be left without anybody: those for which the hospital picked jobs that only this person holds (laboratory validation, the review of the audit record, the pharmacy’s second person, opening stock and counter sale, and the money, purchase and other picks of operations). It never stops the step. While a picked job has no holder, the administrators get one message a day. The services copy their picks to the identity database every few minutes (`picked_jobs_v1.sql`). Written 2 January 2027, not checked. Not covered: ending all access on the access review page and a transfer in human resources show no warning, and a job that ends by its date is only told afterwards.
- Standing in for the hospital director is named in one step for every service: the person, the days and the decisions, each of them picked from one list (the release of a patient who cannot pay is a decision of its own). Nobody names themselves, a person who named them, or an account that carries their own name. The rights last exactly the named days, and end at once when the period is ended or the person's last job ends. The stand-in gets the messages of the picked decisions only, and sees "For the director" in the menu with one way in for each of them. Written, not yet checked.
- Offboarding closes, it never deletes: the account becomes Closed, the open sessions end, a sign-in without a verified account is locked, and a waiting proposal that would give access back is refused. The account, its history and its audit lines stay, and the person's name still shows on what they did. Human resources, the IT administrator and the hospital director can start it in the staff file; nobody for themselves. A person who comes back gets the same account again, after a second person approves it.
- "End now" also ends the jobs that gave the access, so the next sign-in does not bring it back.

## Pages

| Page | Address |
|---|---|
| Workforce accounts | `/workforce/access/workforce-accounts` |
| Account onboarding and verification | `/workforce/access/account-onboarding-and-verification` |
| Role and permission policy | `/workforce/access/role-and-permission-policy` |
| Clinical privilege review | `/workforce/access/clinical-privilege-review` |
| Access reviews and revocation | `/workforce/access/access-reviews-and-revocation` |
| Sessions and authentication security | `/workforce/access/sessions-and-authentication-security` |
| Emergency access review | `/workforce/access/emergency-access-review` |
| Sign in | `/workforce/workspace/sign-in` |
| Account recovery | `/workforce/workspace/mfa-and-account-recovery` |
| Facility role and shift selection | `/workforce/workspace/facility-role-and-shift-selection` |
| Role home and task hub | `/workforce/workspace/role-home-and-task-hub` |
| Personal settings and accessibility | `/workforce/workspace/personal-settings-and-accessibility` |
| Session lock and reauthentication | `/workforce/workspace/session-lock-and-reauthentication` |
| Access denied and access request | `/workforce/workspace/access-denied-and-access-request` |
| Emergency access request | `/workforce/workspace/emergency-access-request` |
| Help and support | `/workforce/workspace/help-and-support` |
| Not found or retired feature | `/workforce/workspace/not-found-or-retired-feature` |

Other pages in the menus: Module competency, Access requests.

## Settings

24 settings, from the settings register. Chosen at installation: `m33.signin.oneClickFor`. The others are changed on a page.

| Setting | Meaning | Default |
|---|---|---|
| `authority.workByJobAllowed` | Staff may work by their approved job before their registration is recorded | `0` |
| `identity.settings_second_person_required` | A settings change needs a second person | on |
| `m33.adminSettings.accessReviewMonths` | Review all access every (months) | `6` |
| `m33.adminSettings.defaultLanguage` | Default language | `fr` |
| `m33.adminSettings.emergencyAccessMinutes` | How long an emergency access lasts (minutes) | `30` |
| `m33.adminSettings.timeZone` | Hospital time zone | `Africa/Douala` |
| `m33.directorStandIn.decisions` | Decisions that may be handed over to a stand-in | every decision of the list |
| `m33.directorStandIn.maxDays` | Longest period of a stand-in for the director, in days | `366` |
| `m33.directorStandIn.namers` | Who may name a stand-in for the director | `DIRECTOR,ADMINISTRATOR` |
| `m33.directorStandIn.secondPerson` | A second person confirms each stand-in for the director | off |
| `m33.emergencyAccess.directorReviews` | The hospital director reviews emergency accesses | on |
| `m33.emergencyAccess.pinRecheck` | Ask for the PIN again before emergency access | on |
| `m33.emergencyAccess.requestJobs` | Jobs that may ask for emergency access | `JOB_DOCTOR,JOB_SPECIALIST_DOCTOR,JOB_SURGEON,JOB_ANAESTHE...` |
| `m33.emergencyAccess.reviewJobs` | Who reviews emergency access | `JOB_HOSPITAL_DIRECTOR,JOB_PRIVACY_AUDIT_OFFICER` |
| `m33.emergencyAccess.reviewHours` | Hours to review an emergency access after it ended | `24` |
| `m33.recovery.codeMinutes` | Minutes an account-recovery code works | `10` |
| `m33.recovery.codeTries` | Wrong tries before an account-recovery code is closed | `5` |
| `m33.recovery.itDeskIssues` | The IT desk may issue an account-recovery code | on |
| `m33.recovery.supervisorIssues` | A supervisor may issue an account-recovery code | on |
| `m33.roleProfiles` | Hospital role profiles | none (the hospital enters it) |
| `m33.screenLock.idleMinutes` | Minutes without use before the screen locks itself | `5` |
| `m33.screenLock.unlockTries` | Wrong PINs at the lock screen before signing in again | `3` |
| `m33.session.maxHours` | Hours after a sign-in when the person must sign in again | `12` |
| `m33.signin.oneClickFor` | Who may use the one-click job sign-in | `reviewers` |
| `m33.signin.pinLength` | Digits in a staff PIN | `6` |
| `m33.signin.triesPerMinutePerAddress` | Sign-in tries a minute from one network address | `120` |
| `m33.staff.accountApprover` | Who approves staff accounts | `HUMAN_RESOURCES` |
| `m33.staff.accountIdPrefix` | Letters before the staff IDs given by the sign-in service | `ACC` |
| `m33.staff.oneTimePasswordHours` | Hours a one-time password for the first sign-in works | `72` |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: staff-signin, identity database, web app.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (in the database of staff-signin, schema `medicuria_signin`): every table. Jobs and rights are in the identity database (`services/identity/db`).
- Sends: account notices to M37; approved jobs to operations-core (worker m33-grant-sync).
- Receives: leavers and new accounts from M24.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every service asks here who the person is and what they may do.
- Staff and leaving come from human resources (M24).
- Sign-ins and emergency access are written to the activity log (M34).

## Done when

- [ ] The IT administrator prepares an account, human resources approves it, and the person signs in with the one-time password and chooses a password and PIN.
- [ ] The person sees the menu of their job and nothing of another job.
- [ ] Refused, really: a cashier opening a patient's chart by typing its address, and an administrator approving an account they prepared.
- [ ] A forgotten PIN is reset at the desk and the old PIN no longer works.
- [ ] The screen locks when unused. The PIN opens it with the work still there.
- [ ] A doctor uses emergency access with a reason. Another person finds it in the review list and reviews it.
- [ ] The access of a person who left is closed after the last working day.
- [ ] Sign-in, lock and first password work in French and on a phone.

## Not built or not proven

- The administration of jobs and rights still runs in the web app, not in a service.
- A second sign-in factor for administrators is not decided and not built.
- Emergency access review: every chosen job is accepted by the database and the page's own reads, and is told when a review waits. The menu line "Emergency access review" shows only to a person who reviews (hospital director, medical director, privacy officer, ward manager and IT administrator menus): the line carries `"when":"reviewsEmergencyAccess"`, a named condition the server answers for the person after the first paint, kept until sign-out (`apps/web/lib/app-shell/nav-conditions.mjs`; a new "who may" line is one entry there). It only shows or hides; the database decides. In the director's workspace the card "Emergency access to records" lists the accesses for the director only; a picked job that may not read the list gets a button to the review page, anybody else no card. Written, not yet seen on the demo.
- The staff sign-in service still starts outside Spring Boot's own start class (listed in `registers/backend-runtimes-baseline.json`).

## Files

| Contracts (`contracts/openapi/`) | `medicuria-staff-signin-audit-v1.yaml`, `medicuria-staff-signin-leaving-v1.yaml`, `medicuria-staff-signin-v1.yaml` |
|---|---|
| Module number | M33 |
