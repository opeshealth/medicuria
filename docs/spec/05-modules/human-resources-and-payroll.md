# Human resources and payroll

**State:** Built; not accepted. Checked against the code on 23 December 2026. Shortest rest between shifts has no starting value. How the work goes, step by step: [workflow page](../../workflows/17-payroll.md). All modules: [module table](README.md).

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

Made from the settings register on 23 December 2026 (57 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `acct_employer_charges` | Account for employer social charges (SYSCOHADA) | `664` | Yes |
| `acct_salaries` | Account for gross salaries (SYSCOHADA) | `661` | Yes |
| `acct_social_bodies` | Account for CNPS owed (SYSCOHADA) | `431` | Yes |
| `acct_staff_payable` | Account for net pay owed to staff (SYSCOHADA) | `422` | Yes |
| `acct_tax_withheld` | Account for taxes withheld on pay (SYSCOHADA) | `447` | Yes |
| `advance_max_months` | Longest repayment of an advance or deduction, in months | `12` | Yes |
| `advance_max_percent_of_base` | Most that may be taken each month for an advance or deduction, as a percentage of the monthly base salary | `33` | Yes |
| `bank_layout_requires_bank_test` | A bank file layout can be put into use only after it was tested with the bank (1 = yes, 0 = no) | `1` | Yes |
| `cash_payment_allowed` | Staff may be paid in cash (1 = yes, 0 = no) | `1` | Yes |
| `cnps_accident_employer_bp` | CNPS work accident risk, employer, in hundredths of a percent (confirm with your accountant) | `175` | Yes |
| `cnps_ceiling` | Monthly salary ceiling for CNPS pension contributions | `750000` | Yes |
| `cnps_component_codes` | Payslip codes counted on the CNPS return (comma separated) | `CNPS,CNPS_PV,CNPS_EMP,CNPS_PF,CNPS_AT` | Yes |
| `cnps_family_employer_bp` | CNPS family allowances, employer, in hundredths of a percent (confirm with your accountant) | `700` | Yes |
| `cnps_pension_employee_bp` | CNPS pension, employee share, in hundredths of a percent (confirm with your accountant) | `420` | Yes |
| `cnps_pension_employer_bp` | CNPS pension, employer share, in hundredths of a percent (confirm with your accountant) | `420` | Yes |
| `declaration_filing_two_person` | A second person must record the filing of a CNPS or tax declaration (1 = yes, 0 = no) | `0` | Yes |
| `department_assistant_acts_for_head` | The assistant acts as head while the head is on approved leave or marked absent (1 = yes, 0 = no) | `1` | Yes |
| `department_assistant_prepares_roster` | The assistant head may prepare and submit the department roster (1 = yes, 0 = no) | `1` | Yes |
| `department_head_decides_swaps` | The head may approve shift swaps in the own department after publication, never their own swap (1 = yes, 0 = no) | `1` | Yes |
| `department_head_two_person` | A second person must approve a new head of department or assistant (1 = yes, 0 = no) | `0` | Yes |
| `department_roster_approver` | Who approves a department roster: DIRECTOR (hospital director), REVIEWER (roster reviewer in human resources) or EITHER | `DIRECTOR` | Yes |
| `department_roster_needs_assistant` | A department must have an assistant head before its roster can be submitted (1 = yes, 0 = no) | `0` | Yes |
| `hr_expiry_warning_days` | Days ahead the HR home warns of contracts ending and licences expiring | `90` | Yes |
| `hr_occupational_health_visible_to_hr` | HR staff readers also see confidential staff files and occupational-health details (1 = yes, 0 = no); every read is audited | `1` | Yes |
| `leave_days_earned_per_year` | Days earned a year | `18` | Yes |
| `leave_min_on_duty_per_shift` | Minimum on duty per shift (the roster warns below this) | `1` | Yes |
| `leave_notice_days` | Notice before leave (days) | `15` | Yes |
| `leaving_access_end_hour` | Hour the sign-in closes on the last working day (24 = end of the day, hospital time) | `24` | Yes |
| `leaving_required_steps` | Steps that must be confirmed before a leaving can be completed (codes separated by commas: TASKS, ROSTER, HEAD_ROLE, CLINICAL_WORK, FINAL_PAY, EQUIPMENT, DOCUMENTS) | `TASKS,ROSTER,HEAD_ROLE,CLINICAL_WORK,FINAL_PAY,EQUIPMENT,...` | Yes |
| `leaving_second_person_required` | A second person must approve that somebody leaves (1 = yes, 0 = no) | `1` | Yes |
| `m24.facilityTimeZone` | HR time zone (from M02) | none (entered by the hospital) | Yes |
| `m24.payrollRuleSets` | Payroll rule sets | none (entered by the hospital) | Yes |
| `m24.shiftTemplates` | Shift templates | none (entered by the hospital) | Yes |
| `min_rest_hours` | Minimum rest between two shifts of one person, in hours | none (entered by the hospital) | Yes |
| `overtime_first_band_hours` | Overtime hours a week paid at the first band rate | `8` | Yes |
| `overtime_next_band_hours` | Overtime hours a week paid at the next band rate | `8` | Yes |
| `overtime_night_end_hour` | Hour night overtime ends (0-23, hospital time) | `6` | Yes |
| `overtime_night_start_hour` | Hour night overtime starts (0-23, hospital time) | `22` | Yes |
| `pay_attachment_kinds` | Kinds of file accepted on a pay record: JPEG, PNG, WEBP, HEIC, PDF, XLSX, DOCX, CSV (comma separated), or ANY | `JPEG,PNG,WEBP,HEIC,PDF,XLSX,DOCX,CSV` | Yes |
| `pay_attachment_max_bytes` | Largest file attached to a pay record, in bytes | `5242880` | Yes |
| `pay_bank_transfer_enabled` | Pay by bank transfer file (1 = yes, 0 = no) | `1` | Yes |
| `pay_currency` | Payroll currency (ISO code) | `XAF` | Yes |
| `pay_day_of_month` | Day of the month salaries are paid | `28` | Yes |
| `pay_grade_max_step` | Highest step in a salary grade | `12` | Yes |
| `pay_hours_per_month` | Hours in a working month | `173` | Yes |
| `pay_mobile_money_enabled` | Pay by mobile money file (1 = yes, 0 = no); a file only, no live link | `1` | Yes |
| `pay_run_approval_steps` | Approval steps for a payroll run (2 = officer and director, 3 = officer, accountant and director) | `3` | Yes |
| `payroll_cutoff_day` | Last day of the month on which changes are taken into that month's pay | `20` | Yes |
| `payslip_language` | Payslip language: EN, FR or BOTH | `BOTH` | Yes |
| `severance_percent_years_1_5` | End-of-service pay per year, years 1 to 5, % of monthly salary (to be set by the hospital) | none (entered by the hospital) | Yes |
| `severance_percent_years_6_10` | End-of-service pay per year, years 6 to 10, % of monthly salary (to be set by the hospital) | none (entered by the hospital) | Yes |
| `severance_percent_years_over_10` | End-of-service pay per year beyond 10 years, % of monthly salary (to be set by the hospital) | none (entered by the hospital) | Yes |
| `shift_template_minutes` | Length suggested for a new shift template, in minutes | `480` | Yes |
| `staff_id_department_letters` | Letters of each department at the start of a new staff ID: department code=letters, separated by commas; a department not listed uses the first three letters of its code. HOSPITAL gives everybody the hospital's letters | `EMERGENCY=EMG,RECEPTION=RCP,BLOOD_BANK=BLB,HUMAN_RESOURCE...` | Yes |
| `staff_work_phone_in_directory` | Show each person's work phone in the staff directory to signed-in staff (1 = yes, 0 = no); personal numbers are never shown | `1` | Yes |
| `tax_component_codes` | Payslip codes counted on the tax return, DIPE (comma separated) | `IRPP,CAC,CFC,FNE,RAV,TDL` | Yes |
| `thirteenth_month_enabled` | Pay a 13th month (1 = yes, 0 = no) | `0` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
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

- Service: hr-payroll-core. Contract: 3 files, 246 operations, 243 with a described answer.
- Acceptance: 0 of 43 items in `registers/acceptance/modules/human-resources-and-payroll.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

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
| Contracts (`contracts/openapi/`) | `medicuria-m24-hr-v1.yaml`, `medicuria-m24-leaving-v1.yaml`, `medicuria-m24-self-requests-v1.json` |
| Screens | M24-S01, M24-S02, M24-S03, M24-S04, M24-S05, M24-S06 |
| Requirement IDs (`registers/acceptance/specifications/human-resources-and-payroll.json`) | M24-SPEC-LIFECYCLE, M24-UX-PERSONAS, M24-UX-WORKFLOW, M24-S01-FIELDS, M24-S01-ACTION, M24-S02-FIELDS, M24-S02-ACTION, M24-S03-FIELDS, M24-S03-ACTION, M24-S04-FIELDS, M24-S04-ACTION, M24-S05-FIELDS, M24-S05-ACTION, M24-S06-FIELDS, M24-S06-ACTION, M24-UX01, M24-UX02, M24-UX03, M24-UX04, M24-UX05, M24-UX06, M24-UX07, M24-UX08, M24-UX09, M24-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/human-resources-and-payroll.json`) | M24-LIFECYCLE, M24-GATE-FUNCTIONAL, M24-GATE-API, M24-GATE-DATABASE, M24-GATE-WEB, M24-GATE-NATIVE, M24-GATE-SECURITY, M24-GATE-RELIABILITY, M24-GATE-INTEGRATION, M24-GATE-REPORTS, M24-GATE-OPERATIONS, M24-GATE-CLINICAL |
