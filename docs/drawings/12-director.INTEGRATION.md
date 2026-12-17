# Integrator pack: 12-director

Source of truth: `12-director.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `12-director.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `12-director.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, alert-triangle, arrow-back-up, arrows-exchange, beach, bed, bell, building-bank, building-hospital, cash, chart-bar, check, checkbox, checks, circle-check, clock, download, eye, file-export, file-text, help-circle, home, list-check, menu-2, message-question, package, paperclip, pencil, player-play, plus, printer, search, send, settings, shield, shopping-cart, signature, speakerphone, stethoscope, truck, urgent, user, user-check, user-plus, users, wallet, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Hospital director | My work, Approvals, Money, Hospital activity, Departments, Staff, Supplies, Quality and safety, Action follow-up, Announcements, Delegation, Reports, Hospital settings, Director’s account, Notifications (3), Help |
| Acting director | My work, Approvals, Money, Hospital activity, Departments, Staff, Supplies, Quality and safety, Action follow-up, Announcements, Delegation, Reports, Director’s account, Notifications (2), Help |
| Deputy director (second signature) | My work, Approvals, Hospital settings, Director’s account, Notifications (1), Help |

## Screens

### My work
- Heading: My work
- Roles: Hospital director, Acting director, Deputy director (second signature)
- Sections: Waiting for your decision · Patients by department this month · Needs attention · Money, last 5 days
- Table columns: Request · Amount · Asked by · State
- Buttons: Next approval · Announce to staff · Daily report · Waiting for you · Cash received yesterday 1 480 000 XAF · Beds occupied 74 / · Open safety matters · View all · Review · Open
- Status labels: Waiting

### Approvals
- Heading: Approvals
- Roles: Hospital director, Acting director, Deputy director (second signature)
- Table columns: Request · Amount · Asked by · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting · Approved · Review · Export · Print list
- Status labels: Waiting · Approved

### Money
- Heading: Money
- Roles: Hospital director, Acting director
- Sections: Daily closings · Revenue by department · Budget used this year
- Table columns: Day · Received · Paid out · Net
- Buttons: Monthly finance summary · Revenue this month 53 400 000 XAF · Cash and bank 31 400 000 XAF · Owed by insurers 12 600 000 XAF · Owed to suppliers 8 900 000 XAF · Open

### Hospital activity
- Heading: Hospital activity
- Roles: Hospital director, Acting director
- Sections: Bed occupancy by ward · Average wait (minutes) · Patients by sex
- Buttons: Activity report · Outpatients · Emergencies · Admissions · Operations

### Departments
- Heading: Departments
- Roles: Hospital director, Acting director
- Table columns: Department · Patients · Staff · Revenue
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Export · Print list

### Staff
- Heading: Staff
- Roles: Hospital director, Acting director
- Sections: By department · Expiring in 90 days · Absence this month
- Buttons: Staff summary · Employed · On duty now · On leave today · Posts vacant

### Supplies
- Heading: Supplies
- Roles: Hospital director, Acting director
- Sections: Below the agreed level · Purchases
- Table columns: Item · Left · Level · Request · Amount · Asked by · State
- Buttons: Ask stores · Review
- Status labels: Waiting · Approved

### Quality and safety
- Heading: Quality and safety
- Roles: Hospital director, Acting director
- Sections: Incidents · Complaints · Emergency access to records · Audit log, latest (sample)
- Table columns: Incident · Level · State · Complaint · Who · Record · Reason · Review · When · What
- Buttons: Report an incident · Open · Review
- Status labels: Open · Closed · Answered · Waiting

### Action follow-up
- Heading: Action follow-up
- Roles: Hospital director, Acting director
- Table columns: Action · Owner · Due
- Inline fields: Search · Sort As listed By name
- Buttons: New action · All · Open · Late · Mark done · Export · Print list
- Status labels: Late

### Announcements
- Heading: Announcements
- Roles: Hospital director, Acting director
- Table columns: Title · To · Sent
- Buttons: New announcement · Print notice

### Delegation
- Heading: Delegation
- Roles: Hospital director, Acting director
- Buttons: Name an acting director

### Reports
- Heading: Reports
- Roles: Hospital director, Acting director
- Sections: Documents · Reports waiting to leave
- Table columns: Request · Amount · Asked by · State
- Buttons: Daily report · Activity report · Finance summary · Staff summary · Register of decisions · Review
- Status labels: Waiting

### Hospital settings
- Heading: Hospital settings
- Roles: Hospital director, Deputy director (second signature)
- Tabs: Hospital profile · Approvals · Main fees
- Sections: Hospital profile · Main fees
- Inline fields: Name · City · Telephone · Time zone · Reason · General consultation · Specialist consultation · Delivery
- Buttons: Discard · Send for approval

### Director’s account
- Heading: Director’s account
- Roles: Hospital director, Acting director, Deputy director (second signature)
- Table columns: Date · Kind · Amount (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record an entry · All · Waiting for a second person · Open · Export · Print list · Confirm
- Status labels: Waiting for a second person

### Notifications
- Heading: Notifications
- Roles: Hospital director, Acting director, Deputy director (second signature)
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Hospital director, Acting director, Deputy director (second signature)
- Sections: Common tasks

### My work › December payroll, #staff
- Heading: December payroll, 62 staff
- Roles: Hospital director
- Sections: Request · History · Attachments (sample)
- Buttons: Approvals · Approve · Refuse · Ask for more · Print
- Status labels: Waiting

### My work › Announcements
- Heading: Announcements
- Roles: Hospital director
- Table columns: Title · To · Sent
- Buttons: New announcement · Print notice

### My work › Reports
- Heading: Reports
- Roles: Hospital director
- Sections: Documents · Reports waiting to leave
- Table columns: Request · Amount · Asked by · State
- Buttons: Daily report · Activity report · Finance summary · Staff summary · Register of decisions · Review
- Status labels: Waiting

### My work › Approvals
- Heading: Approvals
- Roles: Hospital director
- Table columns: Request · Amount · Asked by · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting · Approved · Review · Export · Print list
- Status labels: Waiting · Approved

### My work › Money
- Heading: Money
- Roles: Hospital director
- Sections: Daily closings · Revenue by department · Budget used this year
- Table columns: Day · Received · Paid out · Net
- Buttons: Monthly finance summary · Revenue this month 53 400 000 XAF · Cash and bank 31 400 000 XAF · Owed by insurers 12 600 000 XAF · Owed to suppliers 8 900 000 XAF · Open

### My work › Hospital activity
- Heading: Hospital activity
- Roles: Hospital director
- Sections: Bed occupancy by ward · Average wait (minutes) · Patients by sex
- Buttons: Activity report · Outpatients · Emergencies · Admissions · Operations

### My work › Quality and safety
- Heading: Quality and safety
- Roles: Hospital director
- Sections: Incidents · Complaints · Emergency access to records · Audit log, latest (sample)
- Table columns: Incident · Level · State · Complaint · Who · Record · Reason · Review · When · What
- Buttons: Report an incident · Open · Review
- Status labels: Open · Closed · Answered · Waiting

### My work › Supplies
- Heading: Supplies
- Roles: Hospital director
- Sections: Below the agreed level · Purchases
- Table columns: Item · Left · Level · Request · Amount · Asked by · State
- Buttons: Ask stores · Review
- Status labels: Waiting · Approved

### Approvals › December payroll, #staff
- Heading: December payroll, 62 staff
- Roles: Hospital director
- Sections: Request · History · Attachments (sample)
- Buttons: Approvals · Approve · Refuse · Ask for more · Print
- Status labels: Waiting

### Money › Closing of #
- Heading: Closing of 11/12/2026
- Roles: Hospital director
- Sections: Figures
- Buttons: Money · Print

### Departments › Outpatients
- Heading: Outpatients
- Roles: Hospital director
- Sections: This month · Incidents · History
- Table columns: Incident · State
- Buttons: Departments · Give an action · Change head

### Supplies › Anaesthesia consumables, #months
- Heading: Anaesthesia consumables, 3 months
- Roles: Hospital director
- Sections: Request · History · Attachments (sample)
- Buttons: Approvals · Approve · Refuse · Ask for more · Print
- Status labels: Waiting

### Quality and safety › Patient fall in ward B
- Heading: Patient fall in ward B
- Roles: Hospital director
- Sections: Details · History
- Buttons: Quality and safety · Assign · Close incident · Print
- Status labels: Open

### Reports › Monthly activity report to the district
- Heading: Monthly activity report to the district
- Roles: Hospital director
- Sections: Request · History · Attachments (sample)
- Buttons: Approvals · Approve · Refuse · Ask for more · Print
- Status labels: Waiting

### Director’s account › #
- Heading: 2026-12-02
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Director’s account · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Supplies › Approvals
- Heading: Approvals
- Roles: Hospital director
- Table columns: Request · Amount · Asked by · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting · Approved · Review · Export · Print list
- Status labels: Waiting · Approved

### Reports › Approvals
- Heading: Approvals
- Roles: Hospital director
- Table columns: Request · Amount · Asked by · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting · Approved · Review · Export · Print list
- Status labels: Waiting · Approved

## Forms

### New action
Opened from: Supplies › Ask stores. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What to do | text | yes |  |
| Who | text | yes |  |
| By when | date | yes |  |

### Report an incident
Opened from: Quality and safety › Report an incident. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| In one line | text | yes |  |
| Level | select | yes | —; Near miss; Minor; Moderate; Serious |
| Department | select | yes | —; Outpatients; Emergency; Wards; Theatre; Maternity; Laboratory; Imaging; Pharmacy |
| What happened | textarea | yes |  |

### Review emergency access
Opened from: Quality and safety › Review. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Finding | select | yes | —; Justified; Not justified |
| Note | textarea |  |  |

### Mark done
Opened from: Action follow-up › Mark done. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What was done | textarea | yes |  |

### New announcement
Opened from: Announcements › New announcement. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| Title | text | yes |  |
| Message | textarea | yes |  |
| To | select | yes | —; All staff; Outpatients; Emergency; Wards; Theatre; Maternity; Laboratory; Imaging; Pharmacy |

### Name an acting director
Opened from: Delegation › Name an acting director. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Person | select | yes | —; Dr Carine Ewane |
| From | date | yes |  |
| To | date | yes |  |

### Record an entry
Opened from: Director’s account › Record an entry. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Date | date | yes |  |
| Kind | select | yes | —; Advance to director; Paid back by director; Paid by director for hospital; Repaid to director |
| Amount (XAF) | number | yes |  |
| Purpose | textarea | yes |  |
| Proof | text |  |  |

### Approve
Opened from: My work › Next approval › Approve. Submit button: Approve

| Field | Type | Required | Choices |
|---|---|---|---|
| Note (optional) | textarea |  |  |

### Refuse
Opened from: My work › Next approval › Refuse. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Ask for more information
Opened from: My work › Next approval › Ask for more. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What you need | textarea | yes |  |

### Change head of department
Opened from: Departments › Open › Change head. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| New head | text | yes |  |

### Assign
Opened from: Quality and safety › Open › Assign. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Who follows it up | text | yes |  |

### Correct details
Opened from: Director’s account › Open › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Date | date | yes |  |
| Kind | select | yes | —; Advance to director; Paid back by director; Paid by director for hospital; Repaid to director |
| Amount (XAF) | number | yes |  |
| Purpose | textarea | yes |  |
| Proof | text |  |  |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: Director’s account › Open › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Confirm
Opened from: Director’s account › Confirm. Submit button: Confirm

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Approvals › Print list): Print, Close
- Revenue this month (from Money › Revenue this month 53 400 000 XAF): Close
- Cash and bank (from Money › Cash and bank 31 400 000 XAF): Close
- Owed by insurers (from Money › Owed by insurers 12 600 000 XAF): Close
- Owed to suppliers (from Money › Owed to suppliers 8 900 000 XAF): Close
- Outpatients (from Hospital activity › Outpatients 642): Close
- Emergencies (from Hospital activity › Emergencies 231): Close
- Admissions (from Hospital activity › Admissions 118): Close
- Operations (from Hospital activity › Operations 46): Close
- Employed (from Staff › Employed 71): Close
- On duty now (from Staff › On duty now 38): Close
- On leave today (from Staff › On leave today 6): Close
- Posts vacant (from Staff › Posts vacant 3): Close

## Items drawn

3 roles, 33 screens, 15 forms, 13 documents and dialogs.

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
- [ ] Approvals
- [ ] Money
- [ ] Hospital activity
- [ ] Departments
- [ ] Staff
- [ ] Supplies
- [ ] Quality and safety
- [ ] Action follow-up
- [ ] Announcements
- [ ] Delegation
- [ ] Reports
- [ ] Hospital settings
- [ ] Director’s account
- [ ] Notifications
- [ ] Help
- [ ] My work › December payroll, #staff
- [ ] My work › Announcements
- [ ] My work › Reports
- [ ] My work › Approvals
- [ ] My work › Money
- [ ] My work › Hospital activity
- [ ] My work › Quality and safety
- [ ] My work › Supplies
- [ ] Approvals › December payroll, #staff
- [ ] Money › Closing of #
- [ ] Departments › Outpatients
- [ ] Supplies › Anaesthesia consumables, #months
- [ ] Quality and safety › Patient fall in ward B
- [ ] Reports › Monthly activity report to the district
- [ ] Director’s account › #
- [ ] Supplies › Approvals
- [ ] Reports › Approvals

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] New action
- [ ] Report an incident
- [ ] Review emergency access
- [ ] Mark done
- [ ] New announcement
- [ ] Name an acting director
- [ ] Record an entry
- [ ] Approve
- [ ] Refuse
- [ ] Ask for more information
- [ ] Change head of department
- [ ] Assign
- [ ] Correct details
- [ ] Attach a file
- [ ] Confirm

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Revenue this month
- [ ] Cash and bank
- [ ] Owed by insurers
- [ ] Owed to suppliers
- [ ] Outpatients
- [ ] Emergencies
- [ ] Admissions
- [ ] Operations
- [ ] Employed
- [ ] On duty now
- [ ] On leave today
- [ ] Posts vacant

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
