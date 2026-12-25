# Human resources and payroll

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/17-payroll.md). All modules: [module table](README.md).

## What it is for

Keeps staff records, gives staff IDs, runs rosters, attendance and leave, and calculates and approves payroll.

## Who uses it

- Human resources and payroll officers. Ward managers and heads plan rosters. Every person sees their own shifts, leave and pay.
- Jobs with its pages in their menu: Billing officer, Doctor, Finance manager, Gate attendant, HR officer, Hospital director, IT administrator, Medical records officer, Nurse, Payroll officer, Statistician, Ward manager.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- **Joining:** the administrator prepares the account, human resources approves it, and the person gets a one-time password that works for 72 hours. Who approves is a setting (`m33.staff.accountApprover`). The letters of the staff ID follow the department.
- **Leaving:** human resources enters it and a second person approves (`leaving_second_person_required`, on). Set steps are confirmed one by one: open tasks, rosters, head role, clinical work, finance and others (`leaving_required_steps`). Access ends on the last working day (`leaving_access_end_hour`).
- Rosters are planned, approved (`department_roster_approver`) and published.
- Attendance shows lateness. Nobody approves their own leave, overtime or attendance.
- Payroll is calculated, checked, approved and paid. A pay line of the person who approves is held for another approver. Pay can be held, and continues across a renewed contract.
- Recruitment, training, discipline and licences have their own pages. The hospital director decides vacancies, posts, the staffing plan and job offers (`recruitment_approver`); payroll makes the finance check of the plan.
- The hospital director reads every staff file, also a confidential one, and decides lost cards, clock corrections and pay questions, never an own one. Occupational health entries stay closed.
- The leave of a head or assistant is decided by the director or human resources (`head_leave_approver`).
- The leave of other staff is decided by the head of the department; where none is named, by the hospital director or human resources (`staff_leave_approver`). Nobody decides about themselves.
- A person asks for overtime, a shift swap, a transfer, a resignation, a badge or a clock correction in My profile, My requests; one other person approves and the service carries it out (V1560). A badge is then printed at the staff file.
- Approved leave can be ended early or cancelled, with a reason, by whoever may decide it and never by the person on leave. The days not taken come back.
- Whoever may decide is told that a request waits, and the asker is told the answer (leave, posts, vacancy, plan, offer, payroll run). After a transfer the administrators are asked to check the person's job.
- A pay run takes the month's part of advances, court orders, dues and loans. The payment of an approved final settlement is recorded beside it, never by the person who entered it or for oneself.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Staff directory | `/workforce/human-resources/staff-directory` | Staff ID, department, role, employment status and contacts | Open staff profile |
| Employment record | `/workforce/human-resources/employment-record` | Contract, assignment, dates, confidential documents and HR access scope | Save employment change |
| Staff roster | `/workforce/human-resources/staff-roster` | Shift, staff, coverage, leave and conflicts | Publish reviewed roster |
| Attendance and leave review | `/workforce/human-resources/attendance-and-leave-review` | Recorded time, leave, exceptions, corrections and approver | Approve attendance |
| Payroll preparation | `/workforce/human-resources/payroll-preparation` | Period, approved inputs, earnings, deductions, currency and exceptions | Submit payroll batch |
| Payroll approval and payment reconciliation | `/workforce/human-resources/payroll-approval-and-payment-reconciliation` | Totals, variances, authorizations, payment references and failures | Approve payroll release |

Other pages in the menus: Waiting for me, Staff, Recruitment, Contracts and letters, Time and rosters, Leave, Pay and benefits, Training and performance, Conduct and relations, Health and safety, Exit, Access and requests, Reports, Monthly payroll, Approvals, Staff pay files, Salary structures, Allowances, Overtime, Changes this month, Advances and court, Statutory deductions, Payment files, Account changes, Payslips, Declarations and entries, Settings, Pay questions, Part-month pay, Final settlement calculation, Bank file layouts.

## Settings

64 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `acct_employer_charges` | Account for employer social charges (SYSCOHADA) | `664` | on a page |
| `acct_salaries` | Account for gross salaries (SYSCOHADA) | `661` | on a page |
| `acct_social_bodies` | Account for CNPS owed (SYSCOHADA) | `431` | on a page |
| `acct_staff_payable` | Account for net pay owed to staff (SYSCOHADA) | `422` | on a page |
| `acct_tax_withheld` | Account for taxes withheld on pay (SYSCOHADA) | `447` | on a page |
| `advance_max_months` | Longest repayment of an advance or deduction, in months | `12` | on a page |
| `advance_max_percent_of_base` | Most that may be taken each month for an advance or deduction, as a percentage of the monthly base salary | `33` | on a page |
| `bank_layout_requires_bank_test` | A bank file layout can be put into use only after it was tested with the bank (1 = yes, 0 = no) | `1` | on a page |
| `cash_payment_allowed` | Staff may be paid in cash (1 = yes, 0 = no) | `1` | on a page |
| `cnps_accident_employer_bp` | CNPS work accident risk, employer, in hundredths of a percent (confirm with your accountant) | `175` | on a page |
| `cnps_ceiling` | Monthly salary ceiling for CNPS pension contributions | `750000` | on a page |
| `cnps_component_codes` | Payslip codes counted on the CNPS return (comma separated) | `CNPS,CNPS_PV,CNPS_EMP,CNPS_PF,CNPS_AT` | on a page |
| `cnps_family_employer_bp` | CNPS family allowances, employer, in hundredths of a percent (confirm with your accountant) | `700` | on a page |
| `cnps_pension_employee_bp` | CNPS pension, employee share, in hundredths of a percent (confirm with your accountant) | `420` | on a page |
| `cnps_pension_employer_bp` | CNPS pension, employer share, in hundredths of a percent (confirm with your accountant) | `420` | on a page |
| `declaration_filing_two_person` | A second person must record the filing of a CNPS or tax declaration (1 = yes, 0 = no) | `0` | on a page |
| `department_assistant_acts_for_head` | The assistant acts as head while the head is on approved leave or marked absent (1 = yes, 0 = no) | `1` | on a page |
| `department_assistant_prepares_roster` | The assistant head may prepare and submit the department roster (1 = yes, 0 = no) | `1` | on a page |
| `department_head_decides_swaps` | The head may approve shift swaps in the own department after publication, never their own swap (1 = yes, 0 = no) | `1` | on a page |
| `department_head_two_person` | A second person must approve a new head of department or assistant (1 = yes, 0 = no) | `0` | on a page |
| `department_roster_approver` | Who approves a department roster: DIRECTOR (hospital director), REVIEWER (roster reviewer in human resources) or EITHER | `DIRECTOR` | on a page |
| `department_roster_needs_assistant` | A department must have an assistant head before its roster can be submitted (1 = yes, 0 = no) | `0` | on a page |
| `head_leave_approver` | Who decides the leave of a head of department or assistant: DIRECTOR (hospital director), HR (human resources) or EITHER | `EITHER` | on a page |
| `staff_leave_approver` | Who decides the leave of other staff: HEAD (the head of the department; where there is none, the hospital director or human resources) or HR | `HEAD` | on a page |
| `hr_expiry_warning_days` | Days ahead the HR home warns of contracts ending and licences expiring | `90` | on a page |
| `hr_occupational_health_visible_to_hr` | HR staff readers also see confidential staff files and occupational-health details (1 = yes, 0 = no); every read is audited | `1` | on a page |
| `leave_days_earned_per_year` | Days earned a year | `18` | on a page |
| `leave_min_on_duty_per_shift` | Minimum on duty per shift (the roster warns below this) | `1` | on a page |
| `leave_notice_days` | Notice before leave (days) | `15` | on a page |
| `leaving_access_end_hour` | Hour the sign-in closes on the last working day (24 = end of the day, hospital time) | `24` | on a page |
| `leaving_required_steps` | Steps that must be confirmed before a leaving can be completed (codes separated by commas: TASKS, ROSTER, HEAD_ROLE, CLINICAL_WORK, FINAL_PAY, EQUIPMENT, DOCUMENTS) | `TASKS,ROSTER,HEAD_ROLE,CLINICAL_WORK,FINAL_PAY,EQUIPMENT,...` | on a page |
| `leaving_second_person_required` | A second person must approve that somebody leaves (1 = yes, 0 = no) | `1` | on a page |
| `m24.facilityTimeZone` | HR time zone (from M02) | none (the hospital enters it) | on a page |
| `m24.payrollRuleSets` | Payroll rule sets | none (the hospital enters it) | on a page |
| `m24.shiftTemplates` | Shift templates | none (the hospital enters it) | on a page |
| `min_rest_hours` | Minimum rest between two shifts of one person, in hours | none (the hospital enters it) | on a page |
| `overtime_first_band_hours` | Overtime hours a week paid at the first band rate | `8` | on a page |
| `overtime_next_band_hours` | Overtime hours a week paid at the next band rate | `8` | on a page |
| `overtime_night_end_hour` | Hour night overtime ends (0-23, hospital time) | `6` | on a page |
| `overtime_night_start_hour` | Hour night overtime starts (0-23, hospital time) | `22` | on a page |
| `pay_attachment_kinds` | Kinds of file accepted on a pay record: JPEG, PNG, WEBP, HEIC, PDF, XLSX, DOCX, CSV (comma separated), or ANY | `JPEG,PNG,WEBP,HEIC,PDF,XLSX,DOCX,CSV` | on a page |
| `pay_attachment_max_bytes` | Largest file attached to a pay record, in bytes | `5242880` | on a page |
| `pay_bank_transfer_enabled` | Pay by bank transfer file (1 = yes, 0 = no) | `1` | on a page |
| `pay_currency` | Payroll currency (ISO code) (not in use yet) | `XAF` | on a page |
| `pay_day_of_month` | Day of the month salaries are paid (not in use yet) | `28` | on a page |
| `pay_grade_max_step` | Highest step in a salary grade | `12` | on a page |
| `pay_hours_per_month` | Hours in a working month (not in use yet) | `173` | on a page |
| `pay_mobile_money_enabled` | Pay by mobile money file (1 = yes, 0 = no); a file only, no live link | `1` | on a page |
| `pay_register_rounding_scale` | Decimals kept in part-month and settlement amounts (0 for whole francs) | `0` | on a page |
| `pay_run_approval_steps` | Approval steps for a payroll run (2 = officer and director, 3 = officer, accountant and director) | `3` | on a page |
| `payroll_cutoff_day` | Last day of the month on which changes are taken into that month's pay (not in use yet) | `20` | on a page |
| `payslip_language` | Payslip language: EN, FR or BOTH | `BOTH` | on a page |
| `recruitment_approver` | Who decides vacancies, posts, the staffing plan and job offers: DIRECTOR (hospital director), HR (human resources) or EITHER | `DIRECTOR` | on a page |
| `settlement_day_divisor` | Days a monthly salary is divided by for one day's pay | `30` | on a page |
| `settlement_notice_months` | Notice pay owed on dismissal when notice is not worked, in months | `1` | on a page |
| `severance_min_years` | Years of service before end-of-service pay is owed on dismissal | `2` | on a page |
| `severance_percent_years_1_5` | End-of-service pay per year, years 1 to 5, % of monthly salary (to be set by the hospital) | none (the hospital enters it) | on a page |
| `severance_percent_years_6_10` | End-of-service pay per year, years 6 to 10, % of monthly salary (to be set by the hospital) | none (the hospital enters it) | on a page |
| `severance_percent_years_over_10` | End-of-service pay per year beyond 10 years, % of monthly salary (to be set by the hospital) | none (the hospital enters it) | on a page |
| `shift_template_minutes` | Length suggested for a new shift template, in minutes | `480` | on a page |
| `staff_id_department_letters` | Letters of each department at the start of a new staff ID: department code=letters, separated by commas; a department not listed uses the first three letters of its code. HOSPITAL gives everybody the hospital's letters | `EMERGENCY=EMG,RECEPTION=RCP,BLOOD_BANK=BLB,HUMAN_RESOURCE...` | on a page |
| `staff_id_prefix` | Hospital letters at the start of a new staff ID when the department has none (2 to 6 capital letters) | `STF` | on a page |
| `staff_work_phone_in_directory` | Show each person's work phone in the staff directory to signed-in staff (1 = yes, 0 = no); personal numbers are never shown | `1` | on a page |
| `tax_component_codes` | Payslip codes counted on the tax return, DIPE (comma separated) | `IRPP,CAC,CFC,FNE,RAV,TDL` | on a page |
| `thirteenth_month_enabled` | Pay a 13th month (1 = yes, 0 = no) (not in use yet) | `0` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: hr-payroll-core. Contract: 3 files, 250 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (68, in the database of hr-payroll-core, schema `medicuria_hr`): every table.
- Sends: shifts read by M02, M37 and clinical-core; leavers and new accounts to staff-signin.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Tells clinical and operations services who is on shift; alerts (M37) follow the published roster.
- Leaving closes the sign-in in identity and access (M33).
- Clinical privileges are approved in M33, not here.

## Not built or not proven

- The shortest rest between two shifts has no starting value (`min_rest_hours`).
- The hospital must enter its salary rules. Tax and social security rules have no legal approval from this project.
- No bank or social security service is connected.
- Five pay settings are kept but not used yet: currency, pay day, hours in a month, last day for changes and 13th month. Their names say so.
- None of the 43 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
