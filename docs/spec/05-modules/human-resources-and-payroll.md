# Human resources and payroll

**Stage: 3 Checked.** Human resources can take a person from staff file to staff ID, contract, roster, attendance, leave, monthly pay, payslip and leaving.  
**Next step to the following stage:** the HR officer creates one staff file, one ward roster and one leave request, and the payroll officer runs one month beside the present payroll, without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. The staff files behind the accounts are needed before the first day.

Step by step: [workflow page](../../workflows/17-payroll.md). All modules: [module table](README.md).

## What it is for

Keeps staff records, gives staff IDs, runs rosters, attendance and leave, and calculates and approves payroll.

## Who uses it

- Human resources and payroll officers. Ward managers and heads plan rosters. Every person sees their own shifts, leave and pay.
- Jobs with its pages in their menu: Billing officer, Doctor, Finance manager, Gate attendant, HR officer, Hospital director, IT administrator, Medical records officer, Nurse, Payroll officer, Statistician, Ward manager.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- **Joining:** the administrator prepares the account, human resources approves it, and the person gets a one-time password that works for 72 hours. Who approves is a setting (`m33.staff.accountApprover`). The letters of the staff ID follow the department.
- **Leaving (offboarding):** human resources, the IT administrator or the hospital director starts it from the staff file (`m24:staff_manage` or `m24:staff_approve`), never for themselves, and one of the leaders in `staff_change_approvers` approves it as the second person (`leaving_second_person_required`, on); whoever recorded it never approves it. Set steps are confirmed one by one: open tasks, rosters, head role, clinical work, finance and others (`leaving_required_steps`). Access ends on the last working day (`leaving_access_end_hour`), or at once with "Take the access away now".
- **What stays when somebody leaves:** everything. The work belongs to the hospital. No staff file, sign-in, account or record is deleted or made anonymous: the staff file stays with the status Left, its last day and reason; notes, orders, prescriptions, payments and audit lines keep the person's name (`GET /staff-names` answers for everybody with an account, also after they left). The staff directory marks the person `left`, so lists for new work (assignee, receiver, team member) no longer offer them. A rehire (`REHIRE`) reopens the same staff file and asks for the access again; a second person approves it.
- **Editing the details of a staff file (written 28 December 2026, not yet checked: the Java was not compiled, the tests with a database were not run, nothing was seen on the demo).** Human resources, the hospital director and the administrator who prepares staff records (`m24:staff_manage` or `m24:staff_approve`) open **Edit details** in the head of a staff file: one form in front of the file, in four groups. *Identity*: names, sex, date of birth, nationality, identity document and its number, marital status (`POST /staff/{id}/details`). *Contact*: telephones, emails, address, emergency contact (`POST /staff/{id}/profile`). *Employment*: the hire date, or "not known yet" (`POST /staff/{id}/hire-date`). *Professional*: a licence, registration or diploma handed in at the office (`POST /staff/{id}/credentials`, new; it starts pending and another person verifies it; a recorded paper is never changed, a licence that runs out is renewed). Only a group that changed is sent, each with the version that was read (`409 stale_version`), each audited in the same transaction with its before and after kept; a refusal is shown inside the form. Nobody edits their own file this way: they use My profile. Shown but not edited there, each with its own approved path: the staff ID (given once, never changed), department and job (transfer), status (start work, suspend, leaving), category, contract, pay and payment account.
- **Deleting a staff record made by mistake (written 28 December 2026, not yet checked, as above).** **Delete staff record** in the head of the staff file, for the same people, never for one's own record, with a reason. Only a record without recorded work can go: no employment history, no change waiting, no attendance, shift, leave, pay, approved contract, head or assistant post, register entry, active staff card, no action under its account, and nobody ever signed in with its staff ID (asked at the sign-in service, `GET /internal/workforce/sign-in-use`; no answer refuses). Otherwise `409 staff_has_recorded_work` names what stands against it and the form offers **Start exit instead**: such a person leaves through the leaving case and keeps every record. Nothing is erased: the row stays with the status `REMOVED`, who, when and why (V1570); a row-level rule hides it from every list, picker, roster and count of the service; its staff ID and staff number are not given again; its badge is switched off and an order closes its sign-in. The database repeats the rules (own record, recorded work, second person). Setting `staff_removal_second_person_required` (0 by default): with 1, one person proposes and a leader in `staff_change_approvers` approves. Contract: `medicuria-m24-staff-removal-v1.yaml`.
- **Who approves staff changes (written 28 December 2026, not yet checked: its tests with a real database pass (2 January 2027), nothing was seen on the demo).** The hospital picks one or more leaders in `staff_change_approvers`: hospital director, HR manager, administrator, medical director (default: director and HR manager). It holds for dated changes of a staff file, a finished onboarding checklist, leaving, the removal of a record made by mistake, and a resignation or transfer the person asked for. It is read at the moment of the decision, also by the database, which stamps for which job the decision was taken (`decided_as`). Never a setting: nobody approves what they proposed or their own file, and nobody who does not approve today can add their own job. Proposed removals are listed (`GET /staff-removals`) under HR, Waiting, and on the director's home.
- **Who stands in for the director (written 2 January 2027, not yet checked).** The person is named once, for every service, on the director's page Delegation or in the control panel; the sign-in service keeps the record ([Operations and analytics](operations-and-analytics.md) says how and why). Human Resources reads a mark in the sign-in for staff changes and for leave, and its database asks for the same mark (V1572), so the person decides only on the named days and never on their own request, file or leave. Each decision says that it was taken as a stand-in. Records made here before (`director_stand_ins`, V1571) work until their last day, stand in the same list and can be ended; no new ones are made here (contract `medicuria-m24-stand-in-v1.yaml`).
- **Staff photo (written 2 January 2027, not checked).** The person adds, replaces or removes their own photo in My profile, and whoever keeps the staff files does it for anybody. It stands on the staff file, the staff list, My profile and the identity card; initials where there is none. The service reads the type from the content (JPEG or PNG), turns the picture upright and draws it again small, so the place and camera of the file are not kept (V1590). Settings: who may change it, whether Human Resources confirm a photo the person added (off), and the largest file. A replaced or removed picture is erased; who did it and when stays. Nobody confirms their own photo.
- **Cameroon pay (written, not checked).** The rates form takes the income tax on the pay less professional expenses, CNPS and the yearly allowance; CAC as a share of that tax; the broadcasting fee and the local development tax as fixed amounts by level of pay; and the CNPS ceiling also for family contributions. Unpaid leave carries no contributions or tax. Rates approved under the old meaning are refused for a real pay run, by the database too: propose and approve the rates again; the page says so beforehand, and a preview stays possible. An allowance follows its two marks, taxable and counted for CNPS, shown on the form and the payslip. It is given for one month or every month until an end date, and can be stopped. Standard values in the rates form are marked "to be confirmed by the accountant", with their source. The 13th month is off as shipped; when on, its month, base and share by months worked are settings. The pay day is the planned date of a run and reminds whoever prepares pay (V1592, V1593). Gaps: the accountant must supply the amounts of the broadcasting fee and the local development tax; somebody who leaves before the month of the 13th month gets no share by the run.
- **Payroll items that wait (written, not checked).** Pay changes, advances, checked settlements, grades, bank file formats, allowance types and overtime rates wait in the list of whoever decides them. An advance and a settlement send their own notice; the others send one a day for each kind. A settlement keeps who sent it back (V1591).
- **Not built in editing and deleting:** an employment type (no such field; the contract carries the pay basis). An HR officer cannot enter a bank account alone or change a department without the transfer request: those rules stay. A removed record cannot be brought back from a screen. Confidential register entries that the caller may not read are not counted by the service's own check. No list shows removed records.
- **Open clinical work of a person who leaves (written 28 December 2026, not yet checked: the Java was not compiled, the tests with a database were not run, nothing was seen on the demo).** The leaving case shows how many notes wait for the person's signature, laboratory results they asked for that nobody read, patients who have them as doctor of the visit or of the ward, open consultations, open tasks, handovers and prescriptions in force. The clinical service counts them (`GET /api/v1/clinical/nursing/staff-open-work`, counts only, right `nursing_task:staff_totals`: administrator and director); Human Resources reads no clinical table and records what the person closing the case read, with the named successor (`POST /leavings/{id}/open-work`, V1569). `leaving_open_work_rule`: WARN (default) closes and keeps the list in the audit record; BLOCK closes only when no care-blocking work remains or a successor is named, and the database repeats it.
- **Not built yet in leaving:** the counts are what the browser of the person closing the case read, not a second reading by Human Resources; an HR officer without the director's or administrator's role cannot read them; the linked screens show all work of their kind, not only that person's; nothing is reassigned from the leaving case (it is done on the owning screen); imaging results, appointments and follow-ups, and approvals waiting for the person are not counted. The step "Open clinical work handed over" is still confirmed with a note saying who took it over. The staff phone's driver and gate lists, and the doctor's team page, do not yet leave out people who left.
- Rosters are planned, approved (`department_roster_approver`) and published. A roster with somebody on approved leave or no longer active is not sent or published; a swap is not approved for such a colleague or on a replaced roster; the same overtime is marked paid once (written 2 January 2027, not checked).
- Attendance shows lateness. Nobody approves their own leave, overtime or attendance, nor marks their own overtime as worked or paid. Whoever approved an overtime does not mark it as paid either. The record says which jobs can (payroll officer, HR officer) and, when nobody else has one of them, which job the administrator should give (written 2 January 2027, not checked).
- Payroll is calculated, approved and paid. Two people agree, or three when the hospital wants the accountant's check (`pay_run_approval_steps`). The person who prepares the pay never approves it. A pay line of the person who approves is held for another approver. Pay can be held, and continues across a renewed contract.
- Recruitment, training, discipline and licences have their own pages. The hospital director decides vacancies, posts, the staffing plan and job offers (`recruitment_approver`); payroll makes the finance check of the plan.
- The hospital director reads every staff file, also a confidential one, and decides lost cards, clock corrections and pay questions, never an own one. Occupational health entries stay closed.
- The leave of a head or assistant is decided by the director or human resources (`head_leave_approver`).
- The leave of other staff is decided by the head of the department; where none is named, by the hospital director or human resources (`staff_leave_approver`). Nobody decides about themselves.
- A person asks for overtime, a shift swap, a transfer, a resignation, a badge or a clock correction in My profile, My requests; one other person approves and the service carries it out. A badge is then printed at the staff file.
- Approved leave can be ended early or cancelled, with a reason, by whoever may decide it and never by the person on leave. The days not taken come back.
- Whoever may decide is told that a request waits, and the asker is told the answer (leave, posts, vacancy, plan, offer, payroll run). After a transfer the administrators are asked to check the person's job.
- A pay run takes the month's part of advances, court orders, dues and loans. The payment of an approved final settlement is recorded beside it, never by the person who entered it or for oneself.

## Pages

The home of human resources is `/workforce/hr`. Payroll is under `/workforce/hr/payroll`, what waits for a decision under `/workforce/hr/waiting`, and a person's own requests under `/workforce/my-profile`.

Older addresses under `/workforce/human-resources` (staff directory, employment record, staff roster, attendance and leave review, payroll preparation, payroll approval) still open.

Menu lines: Waiting for me, Staff, Recruitment, Contracts and letters, Time and rosters, Leave, Pay and benefits, Training and performance, Conduct and relations, Health and safety, Exit, Access and requests, Reports, and the payroll pages (monthly payroll, approvals, staff pay files, salary structures, allowances, overtime, changes, advances, deductions, payment files, account changes, payslips, declarations, pay questions, part-month pay, final settlement, bank layouts).

## Settings

84 settings, from the settings register. All are changed on a page. Two are lists with a page of their own and are not in the table: shift templates (`m24.shiftTemplates`) and payroll rule sets (`m24.payrollRuleSets`).

| Setting | Meaning | Default |
|---|---|---|
| `acct_employer_charges` | Account for employer social charges (SYSCOHADA) | `664` |
| `acct_salaries` | Account for gross salaries (SYSCOHADA) | `661` |
| `acct_social_bodies` | Account for CNPS owed (SYSCOHADA) | `431` |
| `acct_staff_payable` | Account for net pay owed to staff (SYSCOHADA) | `422` |
| `acct_tax_withheld` | Account for taxes withheld on pay (SYSCOHADA) | `447` |
| `advance_max_months` | Longest repayment of an advance or deduction, in months | `12` |
| `advance_max_percent_of_base` | Most that may be taken each month for an advance or deduction, as a percentage of the monthly base salary | `33` |
| `attendance_late_tolerance_minutes` | Minutes after the start of a shift before an arrival counts as late | `0` |
| `bank_layout_requires_bank_test` | A bank file layout can be put into use only after it was tested with the bank (1 = yes, 0 = no) | `1` |
| `cash_payment_allowed` | Staff may be paid in cash (1 = yes, 0 = no) | `1` |
| `cnps_accident_employer_bp` | CNPS work accident risk, employer, in hundredths of a percent (confirm with your accountant) | `175` |
| `cnps_ceiling` | Monthly salary ceiling for CNPS pension contributions | `750000` |
| `cnps_component_codes` | Payslip lines counted on the CNPS return | `CNPS,CNPS_PV,CNPS_EMP,CNPS_PF,CNPS_AT` |
| `cnps_family_employer_bp` | CNPS family allowances, employer, in hundredths of a percent (confirm with your accountant) | `700` |
| `cnps_pension_employee_bp` | CNPS pension, employee share, in hundredths of a percent (confirm with your accountant) | `420` |
| `cnps_pension_employer_bp` | CNPS pension, employer share, in hundredths of a percent (confirm with your accountant) | `420` |
| `contract_second_person_required` | A second person must approve a contract (1 = yes, 0 = no) | `1` |
| `declaration_filing_two_person` | A second person must record the filing of a CNPS or tax declaration (1 = yes, 0 = no) | `0` |
| `department_assistant_acts_for_head` | The assistant acts as head while the head is on approved leave or marked absent (1 = yes, 0 = no) | `1` |
| `department_assistant_prepares_roster` | The assistant head may prepare and submit the department roster (1 = yes, 0 = no) | `1` |
| `department_head_decides_swaps` | The head may approve shift swaps in the own department after publication, never their own swap (1 = yes, 0 = no) | `1` |
| `department_head_two_person` | A second person must approve a new head of department or assistant (1 = yes, 0 = no) | `0` |
| `department_roster_approver` | Who approves a department roster | `DIRECTOR` |
| `department_roster_needs_assistant` | A department must have an assistant head before its roster can be submitted (1 = yes, 0 = no) | `0` |
| `director_home_tiles` | Figures at the top of the director’s home, in order | `WAITING,CASH_YESTERDAY,BEDS,SAFETY` |
| `exposure_report_reader` | Who reads and treats blood exposure reports of staff | `MEDICAL_DIRECTOR` |
| `head_leave_approver` | Who decides the leave of a head of department or assistant | `EITHER` |
| `hr_expiry_warning_days` | Days ahead the HR home warns of contracts ending and licences expiring | `90` |
| `hr_occupational_health_visible_to_hr` | HR staff readers also see confidential staff files and occupational-health details (1 = yes, 0 = no); every read is audited | `1` |
| `leave_days_earned_per_year` | Days earned a year | `18` |
| `leave_min_on_duty_per_shift` | Minimum on duty per shift (the roster warns below this) | `1` |
| `leave_notice_days` | Notice before leave (days) | `15` |
| `leaving_access_end_hour` | Hour the sign-in closes on the last working day (24 = end of the day, hospital time) | `24` |
| `leaving_open_work_rule` | Open clinical work of a person who leaves: warn, or stop the closing of the leaving | `WARN` |
| `leaving_required_steps` | Steps that must be confirmed before a leaving can be completed | `TASKS,ROSTER,HEAD_ROLE,CLINICAL_WORK,FINAL_PAY,EQUIPMENT,...` |
| `leaving_second_person_required` | A second person must approve that somebody leaves (1 = yes, 0 = no) | `1` |
| `m24.directorStandIns` | Who stands in for the director | none (the hospital enters it) |
| `m24.facilityTimeZone` | Human resources time zone (follows the hospital's) | none (the hospital enters it) |
| `min_rest_hours` | Minimum rest between two shifts of one person, in hours | `11` |
| `on_duty_window_hours` | Hours after which somebody who never clocked out is no longer counted as on duty | `24` |
| `overtime_first_band_hours` | Overtime hours a week paid at the first band rate | `8` |
| `overtime_next_band_hours` | Overtime hours a week paid at the next band rate | `8` |
| `overtime_night_end_hour` | Hour night overtime ends (0-23, hospital time) | `6` |
| `overtime_night_start_hour` | Hour night overtime starts (0-23, hospital time) | `22` |
| `pay_attachment_kinds` | Kinds of file accepted on a pay record | `JPEG,PNG,WEBP,HEIC,PDF,XLSX,DOCX,CSV` |
| `pay_attachment_max_bytes` | Largest file attached to a pay record, in bytes | `5242880` |
| `pay_bank_transfer_enabled` | Pay by bank transfer file (1 = yes, 0 = no) | `1` |
| `pay_day_of_month` | Day of the month salaries are paid | `28` |
| `pay_day_reminder_days` | Days before the pay day when whoever prepares pay is reminded | `5` |
| `pay_grade_max_step` | Highest step in a salary grade | `12` |
| `pay_hours_per_month` | Hours in a working month, for new pay rules that do not give it (173.33 until the hospital saves a number) | `173` |
| `pay_mobile_money_enabled` | Pay by mobile money file (1 = yes, 0 = no); a file only, no live link | `1` |
| `pay_register_rounding_scale` | Decimals kept in part-month and settlement amounts (0 for whole francs) | `0` |
| `pay_run_approval_steps` | Approval steps for a payroll run (2 = officer and director, 3 = officer, accountant and director) | `2` |
| `pay_second_person_required` | A second person must approve salary grades, allowance types, overtime rates and bank file layouts, and confirm that salaries were paid (1 = yes, 0 = no) | `1` |
| `payroll_cutoff_day` | Last day of the month on which changes are taken into that month's pay (not in use yet) | `20` |
| `payslip_language` | Payslip language | `BOTH` |
| `people_second_person_required` | A second person must approve a planned headcount, the end of a contract, the closing of a department and a finished onboarding checklist (1 = yes, 0 = no) | `1` |
| `qualification_second_person_required` | A second person must check a licence or qualification that Human Resources entered (1 = yes, 0 = no) | `1` |
| `recruitment_approver` | Who decides vacancies, posts, the staffing plan and job offers | `DIRECTOR` |
| `roster_max_days` | Longest roster, in days | `63` |
| `roster_second_person_required` | A second person must approve rosters, swaps of shifts and worked hours (1 = yes, 0 = no) | `1` |
| `settlement_day_divisor` | Days a monthly salary is divided by for one day's pay | `30` |
| `settlement_notice_months` | Notice pay owed on dismissal when notice is not worked, in months | `1` |
| `severance_min_years` | Years of service before end-of-service pay is owed on dismissal | `2` |
| `severance_percent_years_1_5` | End-of-service pay per year, years 1 to 5, % of monthly salary (to be set by the hospital) | none (the hospital enters it) |
| `severance_percent_years_6_10` | End-of-service pay per year, years 6 to 10, % of monthly salary (to be set by the hospital) | none (the hospital enters it) |
| `severance_percent_years_over_10` | End-of-service pay per year beyond 10 years, % of monthly salary (to be set by the hospital) | none (the hospital enters it) |
| `shift_clock_in_window_hours` | How long before a shift an arrival still counts for that shift, in hours | `12` |
| `shift_max_minutes` | Longest shift, in minutes | `960` |
| `shift_min_minutes` | Shortest shift, in minutes | `30` |
| `shift_template_minutes` | Length suggested for a new shift template, in minutes | `480` |
| `staff_change_approvers` | Leaders who approve staff changes and new staff records | `DIRECTOR,HR` |
| `staff_date_max_days_ahead` | How far ahead a hire date or a change of employment may be, in days | `366` |
| `staff_id_department_letters` | Letters at the start of a new staff ID, for each department | `EMERGENCY=EMG,RECEPTION=RCP,BLOOD_BANK=BLB,HUMAN_RESOURCE...` |
| `staff_id_prefix` | Hospital letters at the start of a new staff ID when the department has none (2 to 6 capital letters) | `STF` |
| `staff_leave_approver` | Who decides the leave of staff | `HEAD` |
| `staff_work_phone_in_directory` | Show each person's work phone in the staff directory to signed-in staff (1 = yes, 0 = no); personal numbers are never shown | `1` |
| `start_work_second_person_required` | A second person must approve that somebody starts work or comes back (1 = yes, 0 = no) | `1` |
| `suspension_second_person_required` | A second person must approve a suspension and its end (1 = yes, 0 = no) | `1` |
| `tax_component_codes` | Payslip lines counted on the tax return (DIPE) | `IRPP,CAC,CFC,FNE,RAV,TDL` |
| `irpp_professional_expenses_bp` | Professional expenses taken off before income tax, in 0.01 % | `3000` |
| `irpp_yearly_allowance` | Yearly allowance before income tax | `500000` |
| `salary_tax_from_gross` | Lowest monthly gross pay with income tax and housing fund | `62000` |
| `cac_on_irpp_bp` | CAC as a share of the income tax, in 0.01 % | `1000` |
| `thirteenth_month_enabled` | Pay a 13th month (1 = yes, 0 = no) | `0` |
| `thirteenth_month_pay_month` | Month in which the 13th month is paid | `12` |
| `thirteenth_month_base` | Base of the 13th month: base pay, or the average base pay of the year | `BASE` |
| `thirteenth_month_prorata` | Share by months worked (1 = yes, 0 = no) | `1` |
| `transfer_second_person_required` | A second person must approve a move to another department or post (1 = yes, 0 = no) | `1` |
| `visitor_pass_max_days_ahead` | How far ahead a visitor pass may start, in days | `30` |
| `visitor_pass_max_hours` | Longest validity of a visitor pass, in hours | `24` |
| `visitor_pass_max_hours_back` | How far back a visitor pass may start, in hours | `24` |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: hr-payroll-core.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (in the database of hr-payroll-core, schema `medicuria_hr`): every table.
- Sends: shifts read by M02, M37 and clinical-core; leavers and new accounts to staff-signin.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Tells clinical and operations services who is on shift; alerts (M37) follow the published roster.
- Leaving closes the sign-in in identity and access (M33).
- Clinical privileges are approved in M33, not here.

## Done when

- [ ] The HR officer creates a staff file. The person gets a staff ID and an account, and finds their own roster, leave and pay in My profile.
- [ ] A head of department prepares a roster, the approver publishes it, and the ward sees who is on duty.
- [ ] A person asks for leave, the head decides, and the asker is told the answer.
- [ ] The payroll officer calculates a month. Its totals agree with the hospital's own payroll of that month.
- [ ] The payslip and the payment list are printed and are right, in French and in English.
- [ ] The finance manager receives the list of accounting entries of the month, and the payments are confirmed person by person.
- [ ] Refused, really: a nurse opening another person's pay, and a person approving their own leave or pay.
- [ ] My profile and the leave request work on a phone.

## Not built or not proven

- [ ] A printed register or list says at its foot how many lines it has, and that it is not complete when the service gave only a part (written 2 January 2027, not opened in a browser).
- Staff in post for the statistics (`/api/v1/hr/statistics/staff`, right `m24:statistics_read`): numbers by department, no name; confidential files are not counted. Written 2 January 2027, not compiled, not run with a database.
- An employment attestation is refused for somebody who left or has not started; a work certificate says "since" while the person still works here; the pay register ends with its totals. Written 2 January 2027, not opened in a browser.
- The end-of-service percentages have no starting value: the hospital enters them before the first settlement that owes such pay.
- The hospital must enter its salary rules. Tax and social security rules have no legal approval from this project.
- No bank or social security service is connected. The accounting entries of a pay run are a list for finance.
- After the last day for changes (`payroll_cutoff_day`) the forms propose the next open month; the service does not refuse the earlier one while it is open.

## Files

| Contracts (`contracts/openapi/`) | `medicuria-m24-hr-v1.yaml`, `medicuria-m24-leaving-v1.yaml`, `medicuria-m24-staff-removal-v1.yaml`, `medicuria-m24-staff-removal-v1.yaml`, `medicuria-m24-self-requests-v1.json` |
|---|---|
| Module number | M24 |
