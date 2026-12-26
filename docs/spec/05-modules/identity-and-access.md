# Identity and access

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/16-staff-accounts-and-leaving.md). All modules: [module table](README.md).

## What it is for

Signs staff in with their staff ID and password or PIN, gives jobs and rights, handles emergency access, and provides the shared pages of the workspace.

## Who uses it

- Everyone signs in. The IT administrator prepares accounts; human resources approves them.
- Jobs with its pages in their menu: HR officer, IT administrator, Medical records officer.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A person signs in with the staff ID and a password or PIN. Keycloak is not used.
- A job gives a menu and rights. A person may also have a department, a ward and a shift. The server checks every right again.
- A new account or an added job is prepared by the administrator and approved by human resources (`m33.staff.accountApprover`). Nobody approves an account they prepared, or their own. The same approver decides a reopened account, a changed job, a role, a request for access and a clinical privilege.
- The first sign-in uses a one-time password that works for 72 hours.
- Roles and permissions shows each job. The administrator adds a right to a job, but not to a job they hold.
- In an emergency a doctor can open a record outside their rights for 30 minutes (`m33.adminSettings.emergencyAccessMinutes`) with the PIN and a reason. Another person always reviews it afterwards. The director reads the list and may review only when `m33.emergencyAccess.directorReviews` is on. Changing the length needs two people.
- The screen locks after 5 minutes without use (`m33.screenLock.idleMinutes`). The lock is kept by the server.
- Access ends by itself on the last working day of a person who leaves, and when a suspension approved in human resources starts. Opening it again after a suspension needs a second person.
- "End now" also ends the jobs that gave the access, so the next sign-in does not bring it back.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Workforce accounts | `/workforce/access/workforce-accounts` | Identity, account status, organization, roles and expiry | Open workforce account |
| Account onboarding and verification | `/workforce/access/account-onboarding-and-verification` | Identity evidence, organization, contact, employment reference and verifier | Activate verified account |
| Role and permission policy | `/workforce/access/role-and-permission-policy` | Role, actions, tenant scope, department, purpose and restrictions | Submit policy change |
| Clinical privilege review | `/workforce/access/clinical-privilege-review` | Credentials, authorized procedures, dates, evidence and approver | Approve scoped privilege |
| Access reviews and revocation | `/workforce/access/access-reviews-and-revocation` | Current grants, usage, reviewer, revocation scope and effective time | Revoke selected access |
| Sessions and authentication security | `/workforce/access/sessions-and-authentication-security` | Active sessions, authenticators, last activity, local grants and revocation status | Revoke session |
| Emergency access review | `/workforce/access/emergency-access-review` | Named actor, patient scope, reason, duration, actions and retrospective reviewer | Record emergency access review |
| Sign in | `/workforce/workspace/sign-in` | Organization, identity, authentication method, local service availability | Authenticate |
| MFA and account recovery | `/workforce/workspace/mfa-and-account-recovery` | Challenge, approved recovery method, expiry and safe retry | Verify challenge |
| Facility role and shift selection | `/workforce/workspace/facility-role-and-shift-selection` | Permitted facility, role, shift and active scope | Enter selected workspace |
| Role home and task hub | `/workforce/workspace/role-home-and-task-hub` | Assigned work, urgent exceptions, quick actions, service status and secondary statistics | Open assigned task |
| Personal settings and accessibility | `/workforce/workspace/personal-settings-and-accessibility` | Language, time display, density, accessibility preferences and notification choices | Save preferences |
| Session lock and reauthentication | `/workforce/workspace/session-lock-and-reauthentication` | Named account, safe draft status, reason and reauthentication | Resume session |
| Access denied and access request | `/workforce/workspace/access-denied-and-access-request` | Safe reason, request reference, support route and permitted access request | Request authorized review |
| Emergency access request | `/workforce/workspace/emergency-access-request` | Named actor, patient scope, permitted reason, duration and acknowledgement | Activate policy-approved access |
| Help and support | `/workforce/workspace/help-and-support` | Contextual guide, accessible help, support contact and redacted incident reference | Open support request |
| Not found or retired feature | `/workforce/workspace/not-found-or-retired-feature` | Safe navigation context, replacement route where authorized and support reference | Return to permitted workspace |

Other pages in the menus: Module competency, Access requests.

## Settings

22 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `authority.workByJobAllowed` | Staff may work by their approved job before their registration is recorded | `0` | on a page |
| `identity.settings_second_person_required` | A settings change needs a second person | on | on a page |
| `m33.adminSettings.accessReviewMonths` | Review all access every (months) | `6` | on a page |
| `m33.adminSettings.defaultLanguage` | Default language | `fr` | on a page |
| `m33.adminSettings.emergencyAccessMinutes` | How long an emergency access lasts (minutes) | `30` | on a page |
| `m33.adminSettings.timeZone` | Hospital time zone | `Africa/Douala` | on a page |
| `m33.emergencyAccess.directorReviews` | The hospital director may review emergency accesses | off | on a page |
| `m33.emergencyAccess.pinRecheck` | Ask for the PIN again before emergency access | on | on a page |
| `m33.emergencyAccess.requestJobs` | Jobs that may ask for emergency access | `JOB_DOCTOR,JOB_SPECIALIST_DOCTOR,JOB_SURGEON,JOB_ANAESTHE...` | at installation |
| `m33.emergencyAccess.reviewHours` | Hours to review an emergency access after it ended | `24` | at installation |
| `m33.recovery.codeMinutes` | Minutes an account-recovery code works | `10` | on a page |
| `m33.recovery.itDeskIssues` | The IT desk may issue an account-recovery code | on | on a page |
| `m33.recovery.supervisorIssues` | A supervisor may issue an account-recovery code | on | on a page |
| `m33.roleProfiles` | Hospital role profiles | none (the hospital enters it) | on a page |
| `m33.screenLock.idleMinutes` | Minutes without use before the screen locks itself | `5` | on a page |
| `m33.screenLock.unlockTries` | Wrong PINs at the lock screen before signing in again | `3` | on a page |
| `m33.session.maxHours` | Hours after a sign-in when the person must sign in again | `12` | on a page |
| `m33.signin.oneClickFor` | Who may use the one-click job sign-in | `reviewers` | at installation |
| `m33.signin.triesPerMinutePerAddress` | Sign-in tries a minute from one network address | `120` | at installation |
| `m33.staff.accountApprover` | Who approves staff accounts | `HUMAN_RESOURCES` | on a page |
| `m33.staff.accountIdPrefix` | Letters before the staff IDs given by the sign-in service | `ACC` | on a page |
| `m33.staff.oneTimePasswordHours` | Hours a one-time password for the first sign-in works | `72` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: staff-signin, identity database, web app. Contract: 2 files, 44 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (11, in the database of staff-signin, schema `medicuria_signin`): every table. Jobs and rights are in the identity database (`services/identity/db`).
- Sends: account notices to M37; approved jobs to operations-core (worker m33-grant-sync).
- Receives: leavers and new accounts from M24.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every service asks here who the person is and what they may do.
- Staff and leaving come from human resources (M24).
- Sign-ins and emergency access are written to the activity log (M34).

## Not built or not proven

- The administration of jobs and rights still runs in the web app, not in a service.
- A second sign-in factor for administrators is not decided and not built.
- The staff sign-in service still starts outside Spring Boot's own start class (listed in `registers/backend-runtimes-baseline.json`).
- None of the 47 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M33 |
| File stem | identity-and-access |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-staff-signin-leaving-v1.yaml`, `medicuria-staff-signin-v1.yaml` |
| Screens | M33-S01, M33-S02, M33-S03, M33-S04, M33-S05, M33-S06, M33-S07, G-S01, G-S02, G-S03, G-S04, G-S06, G-S07, G-S08, G-S09, G-S11, G-S12 |
| Requirement IDs (`registers/acceptance/specifications/identity-and-access.json`) | M33-SPEC-LIFECYCLE, M33-UX-PERSONAS, M33-UX-WORKFLOW, M33-S01-FIELDS, M33-S01-ACTION, M33-S02-FIELDS, M33-S02-ACTION, M33-S03-FIELDS, M33-S03-ACTION, M33-S04-FIELDS, M33-S04-ACTION, M33-S05-FIELDS, M33-S05-ACTION, M33-S06-FIELDS, M33-S06-ACTION, M33-S07-FIELDS, M33-S07-ACTION, M33-SAFETY-H07, M33-UX01, M33-UX02, M33-UX03, M33-UX04, M33-UX05, M33-UX06, M33-UX07, M33-UX08, M33-UX09, M33-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T16 |
| Other acceptance items (`registers/acceptance/modules/identity-and-access.json`) | M33-LIFECYCLE, M33-GATE-FUNCTIONAL, M33-GATE-API, M33-GATE-DATABASE, M33-GATE-WEB, M33-GATE-NATIVE, M33-GATE-SECURITY, M33-GATE-RELIABILITY, M33-GATE-INTEGRATION, M33-GATE-REPORTS, M33-GATE-OPERATIONS, M33-GATE-CLINICAL |
