# Human resources and payroll

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Keeps staff records, issues staff IDs, runs rosters, attendance and leave, and calculates and approves payroll.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Gate attendant, HR officer, Hospital director, Payroll officer.
- The department-head tick adds this module's approval powers for: HR officer.
- Users named in the source architecture: HR officer; rostering lead; payroll approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Staff directory | `/workforce/human-resources/staff-directory` | Staff ID, department, role, employment status and contacts | Open staff profile |
| Employment record | `/workforce/human-resources/employment-record` | Contract, assignment, dates, confidential documents and HR access scope | Save employment change |
| Staff roster | `/workforce/human-resources/staff-roster` | Shift, staff, coverage, leave and conflicts | Publish reviewed roster |
| Attendance and leave review | `/workforce/human-resources/attendance-and-leave-review` | Recorded time, leave, exceptions, corrections and approver | Approve attendance |
| Payroll preparation | `/workforce/human-resources/payroll-preparation` | Period, approved inputs, earnings, deductions, currency and exceptions | Submit payroll batch |
| Payroll approval and payment reconciliation | `/workforce/human-resources/payroll-approval-and-payment-reconciliation` | Totals, variances, authorizations, payment references and failures | Approve payroll release |

## Main workflows

- Life cycle: employed → rostered → attendance-approved → payroll-approved → paid; clinical privileges separate.
- Maintain employment, roster, approve attendance, calculate and approve payroll; clinical privilege approval remains Identity and access.
- Staff IDs used for sign-in come from here.
- Clinical privileges are approved in Identity and access, not here.
- Nobody approves their own leave, overtime or attendance.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m24.shiftTemplates` | Shift templates | none (entered at installation) |
| `m24.payrollRuleSets` | Payroll rule sets | none (entered at installation) |
| `m24.facilityTimeZone` | HR time zone (from Appointments and scheduling) | none (entered at installation) |
| `min_rest_hours` | Minimum rest between two shifts of one person, in hours | none (entered at installation) |
| `shift_template_minutes` | Length suggested for a new shift template, in minutes | `480` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A payroll run approved (and reversed) by someone other than the preparer | `workflowRules.hr.payroll_second_approval` | On | hardcoded | Financial control. |
| A salary payment confirmed by someone other than the instructor | `workflowRules.hr.payment_confirmation_second_person` | On | hardcoded | Financial control. |
| A pay adjustment approved by a second person | `workflowRules.hr.adjustment_second_approval` | On | hardcoded | Financial control. |
| A staff bank-account change approved by a second person | `workflowRules.hr.bank_account_change_second_approval` | On | hardcoded | Common payroll fraud route. |
| Other staff record and contract changes approved by a second person | `workflowRules.hr.staff_change_second_approval` | Off | hardcoded | Shortest real path. |
| Roster review and attendance approved by a second person | `workflowRules.hr.roster_review_second_person` | Off | hardcoded | Nobody approves their own leave, overtime or attendance (fixed). |
| Minimum rest between two shifts of one person (hours) | `min_rest_hours` | 8 (proposed) | registered, no default | Registered with no value today, so rostering is blocked until two people set it. HR to confirm the value. |

Refuses until configured (installation must supply a value):

- Minimum rest hours has no value. The installation supplies: proposed 8 hours, confirmed by HR.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. hr-payroll-core (about 3,400 lines), 13 migrations, contract; feeds the roster and staff sign-in.
- Acceptance: 0 of 43 items in `registers/acceptance/modules/human-resources-and-payroll.json` are verified. Engineering accepted: no.

## Known gaps

- Self-service (cancel my leave, my shifts, my payslips) and the work phone in the staff directory are missing on main; built on an unmerged branch.
- A drivers list for transport is missing; the unmerged version uses a fixed position-code pattern that must become a setting.
- Minimum rest hours has no installation value.

## Open decisions for the owner

- Approved leave may be cancelled only before it starts (unmerged branch): confirm the rule, or make it a setting.

## Traceability

| Item | Values |
|---|---|
| Module ID | M24 |
| File stem | human-resources-and-payroll |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m24-hr-v1.yaml |
| Screens | M24-S01, M24-S02, M24-S03, M24-S04, M24-S05, M24-S06 |
| Requirement IDs (`registers/acceptance/specifications/human-resources-and-payroll.json`) | M24-SPEC-LIFECYCLE, M24-UX-PERSONAS, M24-UX-WORKFLOW, M24-S01-FIELDS, M24-S01-ACTION, M24-S02-FIELDS, M24-S02-ACTION, M24-S03-FIELDS, M24-S03-ACTION, M24-S04-FIELDS, M24-S04-ACTION, M24-S05-FIELDS, M24-S05-ACTION, M24-S06-FIELDS, M24-S06-ACTION, M24-UX01, M24-UX02, M24-UX03, M24-UX04, M24-UX05, M24-UX06, M24-UX07, M24-UX08, M24-UX09, M24-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/human-resources-and-payroll.json`) | M24-LIFECYCLE, M24-GATE-FUNCTIONAL, M24-GATE-API, M24-GATE-DATABASE, M24-GATE-WEB, M24-GATE-NATIVE, M24-GATE-SECURITY, M24-GATE-RELIABILITY, M24-GATE-INTEGRATION, M24-GATE-REPORTS, M24-GATE-OPERATIONS, M24-GATE-CLINICAL |
