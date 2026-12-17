# Integrator pack: 11-payroll

Source of truth: `11-payroll.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `11-payroll.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `11-payroll.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: adjustments, arrow-back-up, arrow-right, bell, building, building-bank, calculator, calendar, calendar-dollar, calendar-stats, cash, certificate, chart-bar, check, checkbox, checks, circle-check, clock, clock-plus, credit-card, door-exit, download, eye, file-certificate, file-description, gift, help-circle, home, id, menu-2, message-question, paperclip, pencil, player-play, plus, printer, receipt, scale, search, send, settings, stairs, user, user-check, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Payroll officer | My work, Monthly payroll, Approvals, Staff pay files, Salary structures, Allowances, Overtime, Changes this month, Advances and court, Statutory deductions, Payment files, Account changes, Payslips, Declarations and entries, Reports, Settings, Pay questions, Part-month pay, Final settlement calculation, Bank file layouts, Notifications (1), Help |
| Accountant | My work, Monthly payroll, Approvals, Staff pay files, Salary structures, Allowances, Overtime, Changes this month, Advances and court, Statutory deductions, Payment files, Account changes, Payslips, Declarations and entries, Reports, Settings, Pay questions, Part-month pay, Final settlement calculation, Bank file layouts, Notifications (2), Help |
| Hospital director | My work, Monthly payroll, Approvals, Staff pay files, Salary structures, Payment files, Declarations and entries, Payslips, Reports, Settings, Final settlement calculation, Notifications (1), Help |
| HR manager | My work, Approvals, Staff pay files, Salary structures, Allowances, Overtime, Changes this month, Payslips, Pay questions, Reports, Part-month pay, Notifications, Help |
| Staff member | My work, Payslips, Pay questions, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: Payroll officer, Accountant, Hospital director, HR manager, Staff member
- Sections: This month, step by step · Cost by department · Needs attention · Last run · My requests
- Table columns: Step · State
- Buttons: Payroll runs · Find staff pay · Payslips · Staff paid · Net this month (estimate) 4 122 274 XAF · Employer charges 683 851 XAF · Waiting for approval · Open · Net this month (estimate) 3 988 512 XAF · Employer charges 668 401 XAF · Net this month (estimate) 4 061 676 XAF · Employer charges 689 753 XAF · Ask for a salary advance · Declare overtime · Change my payment account · Salary certificate
- Status labels: To do · Done

### Monthly payroll
- Heading: Monthly payroll
- Roles: Payroll officer, Accountant, Hospital director
- Inline fields: Search · Sort As listed By name
- Buttons: Calculate a month · All · Export · Print list

### Approvals
- Heading: Waiting for approval
- Roles: Payroll officer, Accountant, Hospital director, HR manager
- Sections: Payroll runs · Overtime · Changes of the month · Allowances · Advances · Accounts
- Table columns: Employee · What · Asked by
- Buttons: Detail · Approve · Refuse

### Staff pay files
- Heading: Staff pay files
- Roles: Payroll officer, Accountant, Hospital director, HR manager
- Table columns: Employee · Gross · Net
- Inline fields: Search · Sort As listed By name
- Buttons: All · BANK · MOMO · CASH · Open · Export · Print list

### Salary structures
- Heading: Salary structures
- Roles: Payroll officer, Accountant, Hospital director, HR manager
- Table columns: Grade · Job · Base · Per step · Staff
- Inline fields: Search · Sort As listed By name
- Buttons: Propose a new grade · Open · Export · Print list · Print the grid

### Allowances
- Heading: Allowances
- Roles: Payroll officer, Accountant, HR manager
- Sections: Allowance types
- Table columns: Code · Name · Usual amount · Taxable · Employee · Allowance · Amount · State
- Inline fields: Search · Sort As listed By name
- Buttons: New type · Give an allowance · All · Approved · Waiting · Detail · Export · Print list · Ended · Approve · Refuse
- Status labels: Approved · Waiting · Ended

### Overtime
- Heading: Overtime
- Roles: Payroll officer, Accountant, HR manager
- Sections: Rates (sample)
- Table columns: When · Extra · Employee · Date · Hours · Rate · Why · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add overtime · All · Approved · Waiting · Detail · Export · Print list · Approve · Refuse
- Status labels: Approved · Waiting

### Changes this month
- Heading: Changes this month
- Roles: Payroll officer, Accountant, HR manager
- Table columns: Employee · Month · Kind · Amount or days · Why · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a change · All · Approved · Waiting · Detail · Export · Print list · Approve · Refuse
- Status labels: Approved · Waiting

### Advances and court
- Heading: Advances and court deductions
- Roles: Payroll officer, Accountant
- Table columns: Employee · Kind · Total · Each month · Left · State
- Buttons: New advance or deduction · Detail · Approve · Refuse
- Status labels: Active · Waiting

### Statutory deductions
- Heading: Statutory deductions
- Roles: Payroll officer, Accountant
- Sections: Rates · IRPP · RAV · TDL
- Table columns: Deduction · Employee · Employer · Up to (monthly) · % · XAF
- Buttons: Propose new rates

### Payment files
- Heading: Payment files
- Roles: Payroll officer, Accountant, Hospital director

### Account changes
- Heading: Payment account changes
- Roles: Payroll officer, Accountant
- Table columns: Employee · New account · Asked by · State
- Inline fields: Search · Sort As listed By name
- Buttons: New change · All · Waiting · Detail · Export · Print list · Approve · Refuse
- Status labels: Waiting

### Payslips
- Heading: Payslips
- Roles: Payroll officer, Accountant, Hospital director, HR manager, Staff member

### Declarations and entries
- Heading: Declarations and accounting
- Roles: Payroll officer, Accountant, Hospital director
- Inline fields: Search · Sort As listed By name
- Buttons: Export · Print list

### Reports
- Heading: Reports
- Roles: Payroll officer, Accountant, Hospital director, HR manager
- Sections: Documents · Net by department · Where the cost goes · Payment methods
- Buttons: Salary grid · Yearly pay summary · Advances outstanding

### Settings
- Heading: Payroll settings
- Roles: Payroll officer, Accountant, Hospital director
- Tabs: Pay calendar · Approval · Payment methods · Hours and limits
- Sections: Pay calendar · Hours and limits
- Inline fields: Pay day of the month · Changes accepted until day · Pay a 13th month · Time zone · Currency · Reason · Hours in a month · Largest salary advance · Payslip language
- Buttons: Discard · Send for approval

### Pay questions
- Heading: Pay questions
- Roles: Payroll officer, Accountant, HR manager, Staff member
- Table columns: Employee · Month · Question · State
- Buttons: Open · Ask a question
- Status labels: Waiting

### Part-month pay
- Heading: Part-month pay
- Roles: Payroll officer, Accountant, HR manager
- Table columns: Staff member · Monthly salary (XAF) · Working days in the month · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add · All · New · Open · Export · Print list · Check
- Status labels: New

### Final settlement calculation
- Heading: Final settlement calculation
- Roles: Payroll officer, Accountant, Hospital director
- Table columns: Staff member · Monthly salary (XAF) · Days worked, not yet paid · State
- Inline fields: Search · Sort As listed By name
- Buttons: New settlement · All · New · Open · Export · Print list · Check
- Status labels: New

### Bank file layouts
- Heading: Bank file layouts
- Roles: Payroll officer, Accountant
- Table columns: Bank · Columns in order · Separator · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a bank · All · New · Open · Export · Print list · Put into use
- Status labels: New

### Notifications
- Heading: Notifications
- Roles: Payroll officer, Accountant, Hospital director, HR manager, Staff member
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: New · Urgent

### Help
- Heading: Help
- Roles: Payroll officer, Accountant, Hospital director, HR manager, Staff member
- Sections: Common tasks

### My work › Monthly payroll
- Heading: Monthly payroll
- Roles: Payroll officer
- Inline fields: Search · Sort As listed By name
- Buttons: Calculate a month · All · Export · Print list

### My work › Staff pay files
- Heading: Staff pay files
- Roles: Payroll officer
- Table columns: Employee · Gross · Net
- Inline fields: Search · Sort As listed By name
- Buttons: All · BANK · MOMO · CASH · Open · Export · Print list

### My work › Waiting for approval
- Heading: Waiting for approval
- Roles: Payroll officer
- Sections: Payroll runs · Overtime · Changes of the month · Allowances · Advances · Accounts
- Table columns: Employee · What · Asked by
- Buttons: Detail

### My work › Overtime
- Heading: Overtime
- Roles: Payroll officer
- Sections: Rates (sample)
- Table columns: When · Extra · Employee · Date · Hours · Rate · Why · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add overtime · All · Approved · Waiting · Detail · Export · Print list
- Status labels: Approved · Waiting

### Approvals › Overtime OT-#
- Heading: Overtime OT-0012
- Roles: Payroll officer
- Sections: Request
- Buttons: Overtime · Print
- Status labels: Waiting

### Staff pay files › Aline Ngo Bassong
- Heading: Aline Ngo Bassong
- Roles: Payroll officer
- Sections: This month’s calculation · Payslips · Payment and numbers · Allowances · Advances and court deductions · History
- Table columns: Line · Amount · Allowance · State
- Buttons: Staff pay files · Change grade or step · Add allowance · Final settlement · Salary certificate · Ask to change account · End · Detail
- Status labels: Approved · Ended

### Salary structures › A#· Support staff
- Heading: A1 · Support staff
- Roles: Payroll officer
- Sections: Steps · Staff on this grade · History
- Table columns: Step · Monthly base · Employee
- Buttons: Salary structures · Propose a change · Open

### Allowances › Allowance AL-T#
- Heading: Allowance AL-T0
- Roles: Payroll officer, Accountant
- Sections: Request
- Buttons: Allowance · Print
- Status labels: Ended

### Overtime › Overtime OT-#
- Heading: Overtime OT-0011
- Roles: Payroll officer
- Sections: Request
- Buttons: Overtime · Print
- Status labels: Approved

### Changes this month › Change of the month ADJ-#
- Heading: Change of the month ADJ-0007
- Roles: Payroll officer
- Sections: Request
- Buttons: Change of the month · Print
- Status labels: Approved

### Advances and court › Advance or deduction LN-#
- Heading: Advance or deduction LN-0003
- Roles: Payroll officer
- Sections: Request · Repayment schedule
- Table columns: Month · Taken · Left
- Buttons: Advance or deduction · Print
- Status labels: Active

### Account changes › Account change ACC-#
- Heading: Account change ACC-0002
- Roles: Payroll officer
- Sections: Request
- Buttons: Account change · Print
- Status labels: Waiting

### Pay questions › Question Q-#
- Heading: Question Q-0002
- Roles: Payroll officer
- Sections: Question · Answer
- Buttons: Pay questions · Answer

### Part-month pay › Joseph Ekwalla
- Heading: Joseph Ekwalla
- Roles: Payroll officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Part-month pay · Correct details · Print · Attach
- Status labels: New

### Final settlement calculation › Paul Essono
- Heading: Paul Essono
- Roles: Payroll officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Final settlement calculation · Correct details · Print · Attach
- Status labels: New

### Bank file layouts › Sample bank
- Heading: Sample bank
- Roles: Payroll officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Bank file layouts · Correct details · Print · Attach
- Status labels: New

### Approvals › Overtime
- Heading: Overtime
- Roles: Payroll officer
- Sections: Rates (sample)
- Table columns: When · Extra · Employee · Date · Hours · Rate · Why · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add overtime · All · Approved · Waiting · Detail · Export · Print list
- Status labels: Approved · Waiting

### Salary structures › Aline Meka
- Heading: Aline Meka
- Roles: Payroll officer
- Sections: This month’s calculation · Payslips · Payment and numbers · Allowances · Advances and court deductions · History
- Table columns: Line · Amount · Allowance · State · Employee · Kind · Total · Each month · Left
- Buttons: Staff pay files · Change grade or step · Add allowance · Final settlement · Salary certificate · Ask to change account · End · Detail
- Status labels: Approved · Active · Ended

### Salary structures › Staff pay files
- Heading: Staff pay files
- Roles: Payroll officer
- Table columns: Employee · Gross · Net
- Inline fields: Search · Sort As listed By name
- Buttons: All · BANK · MOMO · CASH · Open · Export · Print list

### Salary structures › Allowance AL-T#
- Heading: Allowance AL-T7
- Roles: Payroll officer
- Sections: Request
- Buttons: Allowance · Print
- Status labels: Ended

## Forms

### Calculate a month
Opened from: Monthly payroll › Calculate a month. Submit button: Calculate

| Field | Type | Required | Choices |
|---|---|---|---|
| Month | select | yes | —; 2026-12; 2027-01; 2027-02 |

### Propose a grade
Opened from: Salary structures › Propose a new grade. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Code | text | yes |  |
| English name | text | yes |  |
| French name | text | yes |  |
| Base salary | number | yes |  |
| Amount per step | number | yes |  |

### New allowance type
Opened from: Allowances › New type. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Code | text | yes |  |
| English name | text | yes |  |
| French name | text | yes |  |
| Usual amount | number | yes |  |
| Taxable | checkbox |  |  |

### Give an allowance
Opened from: Allowances › Give an allowance. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Employee | select | yes | —; Aline Ngo Bassong · EMP-0001; Paul Essomba · EMP-0002; Clarisse Tchoua · EMP-0003; Samuel Fotso · EMP-0004; Carine Ewane · EMP-0005; Didier Mbarga · EMP-0006; Berthe Nkolo · EMP-0007; Aline Meka · EMP-0008; Thierry Ndjock · EMP-0009; Ginette Manga · EMP-0010; Serge Kuate · EMP-0011; Brigitte Ngono · EMP-0012 |
| Allowance | select | yes | —; Transport allowance; Housing allowance; Risk allowance; Night duty allowance; Responsibility allowance |
| Monthly amount | number | yes |  |

### Overtime
Opened from: Overtime › Add overtime. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Employee | select | yes | —; Aline Ngo Bassong · EMP-0001; Paul Essomba · EMP-0002; Clarisse Tchoua · EMP-0003; Samuel Fotso · EMP-0004; Carine Ewane · EMP-0005; Didier Mbarga · EMP-0006; Berthe Nkolo · EMP-0007; Aline Meka · EMP-0008; Thierry Ndjock · EMP-0009; Ginette Manga · EMP-0010; Serge Kuate · EMP-0011; Brigitte Ngono · EMP-0012 |
| Date | date | yes |  |
| Hours | number | yes |  |
| Rate | select | yes | —; Weekday, first 8 hours; Weekday, next 8 hours; Weekday, beyond; Night; Sunday or holiday |
| Why | textarea | yes |  |

### Change of the month
Opened from: Changes this month › Add a change. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Employee | select | yes | —; Aline Ngo Bassong · EMP-0001; Paul Essomba · EMP-0002; Clarisse Tchoua · EMP-0003; Samuel Fotso · EMP-0004; Carine Ewane · EMP-0005; Didier Mbarga · EMP-0006; Berthe Nkolo · EMP-0007; Aline Meka · EMP-0008; Thierry Ndjock · EMP-0009; Ginette Manga · EMP-0010; Serge Kuate · EMP-0011; Brigitte Ngono · EMP-0012 |
| Month | select | yes | —; 2026-12; 2027-01; 2027-02 |
| Kind | select | yes | —; Bonus; Arrears; Unpaid days; Thirteenth month |
| Amount, or number of days | number | yes |  |
| Why | textarea | yes |  |

### Advance or deduction
Opened from: Advances and court › New advance or deduction. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Employee | select | yes | —; Aline Ngo Bassong · EMP-0001; Paul Essomba · EMP-0002; Clarisse Tchoua · EMP-0003; Samuel Fotso · EMP-0004; Carine Ewane · EMP-0005; Didier Mbarga · EMP-0006; Berthe Nkolo · EMP-0007; Aline Meka · EMP-0008; Thierry Ndjock · EMP-0009; Ginette Manga · EMP-0010; Serge Kuate · EMP-0011; Brigitte Ngono · EMP-0012 |
| Kind | select | yes | —; Salary advance; Court attachment; Union dues; Loan |
| Total amount | number | yes |  |
| Taken each month | number | yes |  |
| Court order or reference | text |  |  |

### Propose new rates
Opened from: Statutory deductions › Propose new rates. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| CNPS employee % | number | yes |  |
| CNPS employer % | number | yes |  |
| Family % | number | yes |  |
| Accident % | number | yes |  |
| CFC employee % | number | yes |  |
| CFC employer % | number | yes |  |
| FNE % | number | yes |  |
| CAC % | number | yes |  |
| CNPS ceiling | number | yes |  |
| Weekday, first 8 hours % | number | yes |  |
| Weekday, next 8 hours % | number | yes |  |
| Weekday, beyond % | number | yes |  |
| Night % | number | yes |  |
| Sunday or holiday % | number | yes |  |
| IRPP · one band per line: limit ; value (last line has no limit) | textarea | yes |  |
| RAV · one band per line: limit ; value (last line has no limit) | textarea | yes |  |
| TDL · one band per line: limit ; value (last line has no limit) | textarea | yes |  |

### Payment account change
Opened from: Account changes › New change. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Employee | select | yes | —; Aline Ngo Bassong · EMP-0001; Paul Essomba · EMP-0002; Clarisse Tchoua · EMP-0003; Samuel Fotso · EMP-0004; Carine Ewane · EMP-0005; Didier Mbarga · EMP-0006; Berthe Nkolo · EMP-0007; Aline Meka · EMP-0008; Thierry Ndjock · EMP-0009; Ginette Manga · EMP-0010; Serge Kuate · EMP-0011; Brigitte Ngono · EMP-0012 |
| Method | select | yes | —; BANK; MOMO; CASH |
| Account or number (sample) | text | yes |  |

### Add
Opened from: Part-month pay › Add. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Staff member | text | yes |  |
| Monthly salary (XAF) | number | yes |  |
| Working days in the month | number | yes |  |
| Days worked | number | yes |  |
| Why | select | yes | —; New starter; Leaver |

### New settlement
Opened from: Final settlement calculation › New settlement. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Staff member | text | yes |  |
| Monthly salary (XAF) | number | yes |  |
| Days worked, not yet paid | number | yes |  |
| Leave days owed | number | yes |  |
| Notice pay (XAF) | number | yes |  |
| End of service pay (XAF) | number | yes |  |
| Advances still owed (XAF) | number | yes |  |

### Add a bank
Opened from: Bank file layouts › Add a bank. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Bank | text | yes |  |
| Columns in order | textarea | yes |  |
| Separator | select | yes | —; Semicolon; Comma; Fixed width |
| Tested with the bank | select | yes | —; No; Yes |

### Change grade or step
Opened from: Staff pay files › Open › Change grade or step. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Grade | select | yes | —; A1; B1; C1; C2; D1; E1; E2 |
| Step (0 to 12) | number | yes |  |

### Final settlement
Opened from: Staff pay files › Open › Final settlement. Submit button: Calculate

| Field | Type | Required | Choices |
|---|---|---|---|
| Last working day | date | yes |  |
| Reason | select | yes | —; Resignation; End of contract; Dismissal; Retirement |
| Leave days not taken | number | yes |  |
| Severance (from HR) | number | yes |  |

### Change grade A1
Opened from: Salary structures › Open › Propose a change. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Base salary | number | yes |  |
| Amount per step | number | yes |  |

### Answer
Opened from: Pay questions › Open › Answer. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| Answer | textarea | yes |  |

### Correct details
Opened from: Part-month pay › Open › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Staff member | text | yes |  |
| Monthly salary (XAF) | number | yes |  |
| Working days in the month | number | yes |  |
| Days worked | number | yes |  |
| Why | select | yes | —; New starter; Leaver |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: Part-month pay › Open › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Refuse
Opened from: Approvals › Refuse. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Check
Opened from: Part-month pay › Check. Submit button: Check

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Put into use
Opened from: Bank file layouts › Put into use. Submit button: Put into use

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Ask about my pay
Opened from: Pay questions › Ask a question. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| Month | select | yes | —; 2026-12; 2027-01; 2027-02 |
| Your question | textarea | yes |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Staff pay files › Print list): Print, Close

## Items drawn

5 roles, 42 screens, 22 forms, 1 documents and dialogs.

## Build checklist

Tick each only after seeing it work in the new application.

### Once
- [ ] Theme copied; tokens, buttons, tables and spacing look the same side by side
- [ ] Sidebar, top bar, phone bar and search behave as drawn
- [ ] Each role sees only its own menu; the server refuses the rest
- [ ] English and French everywhere
- [ ] Phone width 375px with no sideways scroll
- [ ] Loading, offline, signed out and not allowed states
- [ ] Keyboard use, focus, contrast (WCAG 2.2 AA)
- [ ] Audit record with every change

### Screens
- [ ] My work
- [ ] Monthly payroll
- [ ] Approvals
- [ ] Staff pay files
- [ ] Salary structures
- [ ] Allowances
- [ ] Overtime
- [ ] Changes this month
- [ ] Advances and court
- [ ] Statutory deductions
- [ ] Payment files
- [ ] Account changes
- [ ] Payslips
- [ ] Declarations and entries
- [ ] Reports
- [ ] Settings
- [ ] Pay questions
- [ ] Part-month pay
- [ ] Final settlement calculation
- [ ] Bank file layouts
- [ ] Notifications
- [ ] Help
- [ ] My work › Monthly payroll
- [ ] My work › Staff pay files
- [ ] My work › Waiting for approval
- [ ] My work › Overtime
- [ ] Approvals › Overtime OT-#
- [ ] Staff pay files › Aline Ngo Bassong
- [ ] Salary structures › A#· Support staff
- [ ] Allowances › Allowance AL-T#
- [ ] Overtime › Overtime OT-#
- [ ] Changes this month › Change of the month ADJ-#
- [ ] Advances and court › Advance or deduction LN-#
- [ ] Account changes › Account change ACC-#
- [ ] Pay questions › Question Q-#
- [ ] Part-month pay › Joseph Ekwalla
- [ ] Final settlement calculation › Paul Essono
- [ ] Bank file layouts › Sample bank
- [ ] Approvals › Overtime
- [ ] Salary structures › Aline Meka
- [ ] Salary structures › Staff pay files
- [ ] Salary structures › Allowance AL-T#

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Calculate a month
- [ ] Propose a grade
- [ ] New allowance type
- [ ] Give an allowance
- [ ] Overtime
- [ ] Change of the month
- [ ] Advance or deduction
- [ ] Propose new rates
- [ ] Payment account change
- [ ] Add
- [ ] New settlement
- [ ] Add a bank
- [ ] Change grade or step
- [ ] Final settlement
- [ ] Change grade A1
- [ ] Answer
- [ ] Correct details
- [ ] Attach a file
- [ ] Refuse
- [ ] Check
- [ ] Put into use
- [ ] Ask about my pay

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
