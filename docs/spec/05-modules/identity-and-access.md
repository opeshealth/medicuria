# Identity and access

**State:** Built; not accepted. Checked against the code on 23 December 2026. Administration of jobs still runs in the web app. How the work goes, step by step: [workflow page](../../workflows/16-staff-accounts-and-leaving.md). All modules: [module table](README.md).

## Purpose

Signs staff in with their staff ID and password or PIN, assigns jobs, grants and revokes access, handles emergency (break-glass) access, and provides the shared workspace screens.

## Who uses it

- Jobs (owner, 22 December 2026; replaces the Access administrator of 10 December): the IT administrator prepares staff accounts and jobs; the HR officer approves or refuses them.
- Users named in the source architecture: Security administrator; credentialing approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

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

## Main workflows

- Life cycle: invited → verified → credentialed → active → revoked; role/privilege approval and expiry.
- Verify workforce, grant scoped and expiring access, review and revoke; privileged access is independently approved.
- Sign-in is the existing staff ID with password or PIN, through the staff sign-in service and the platform's own issuer. No Keycloak (owner, 12 December).
- 39 approved jobs plus an assignment (facility, department, ward, shift) replace the 191 demo accounts; one merged home per job; nobody sees or fetches what they may not access (owner, 10 December).
- New staff account or added job: the administrator prepares it, Human Resources is notified and approves, then the administrator gives a one-time password. Who approves is a setting. Nobody approves an account they prepared, or their own (owner, 22 December).
- Emergency access: 30 minutes by default (a setting two people approve), reason required, visible banner, reviewed afterwards by a different person; must exist before go-live (owner, 9 December).
- This file also holds the shared workspace screens (sign-in, role home, session lock, access denied, emergency access request, help, not found).

## Settings

Made from the settings register on 23 December 2026 (21 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `authority.workByJobAllowed` | Staff may work by their approved job before their registration is recorded | `0` | Yes |
| `identity.settings_second_person_required` | A settings change needs a second person | On | No |
| `m33.adminSettings.accessReviewMonths` | Review all access every (months) | `6` | Yes |
| `m33.adminSettings.defaultLanguage` | Default language | `fr` | Yes |
| `m33.adminSettings.emergencyAccessMinutes` | How long an emergency access lasts (minutes) | `30` | Yes |
| `m33.adminSettings.timeZone` | Hospital time zone | `Africa/Douala` | Yes |
| `m33.emergencyAccess.pinRecheck` | Ask for the PIN again before emergency access | On | No |
| `m33.emergencyAccess.requestJobs` | Jobs that may ask for emergency access | `JOB_DOCTOR,JOB_SPECIALIST_DOCTOR,JOB_SURGEON,JOB_ANAESTHE...` | No |
| `m33.emergencyAccess.reviewHours` | Hours to review an emergency access after it ended | `24` | No |
| `m33.recovery.codeMinutes` | Minutes an account-recovery code works | `10` | No |
| `m33.recovery.itDeskIssues` | The IT desk may issue an account-recovery code | On | No |
| `m33.recovery.supervisorIssues` | A supervisor may issue an account-recovery code | On | No |
| `m33.roleProfiles` | Hospital role profiles | none (entered by the hospital) | Yes |
| `m33.screenLock.idleMinutes` | Minutes without use before the screen locks itself | `5` | No |
| `m33.screenLock.unlockTries` | Wrong PINs at the lock screen before signing in again | `3` | No |
| `m33.session.maxHours` | Hours after a sign-in when the person must sign in again | `12` | Yes |
| `m33.signin.oneClickFor` | Who may use the one-click job sign-in | `reviewers` | No |
| `m33.signin.triesPerMinutePerAddress` | Sign-in tries a minute from one network address | `120` | No |
| `m33.staff.accountApprover` | Who approves staff accounts | `HUMAN_RESOURCES` | Yes |
| `m33.staff.accountIdPrefix` | Letters before the staff IDs given by the sign-in service | `ACC` | Yes |
| `m33.staff.oneTimePasswordHours` | Hours a one-time password for the first sign-in works | `72` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A new staff account or job approved by another person | `m33.staff.accountApprover` (replaces the proposed `workflowRules.access.assignment_second_admin`) | Human Resources | setting, working | Owner, 22 December 2026: the administrator adds, HR approves. Always another person; always audited. |
| A change to a job definition approved by a second administrator | `workflowRules.access.job_change_second_admin` | On | hardcoded | Approved job-roles specification (10 Dec). |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Unauthorized disclosure.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: staff-signin, identity database, web app. Contract: 2 files, 38 operations, 38 with a described answer.
- Acceptance: 0 of 47 items in `registers/acceptance/modules/identity-and-access.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Identity administration lives in the web app and reads PostgreSQL directly; the plan moves it to a Java service.
- The OpenAPI contract covers staff sign-in and staff accounts only (`contracts/openapi/medicuria-staff-signin-v1.yaml`).
- Multi-factor sign-in for administrators is not decided.

## Open decisions for the owner

- Multi-factor sign-in for privileged administrators: required, optional setting, or not used?
- Where PIN-only sign-in is allowed (staff sign-in decision D6) should be confirmed against the job list.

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
