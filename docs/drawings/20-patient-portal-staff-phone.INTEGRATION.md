# Integrator pack: 20-patient-portal-staff-phone

Source of truth: `20-patient-portal-staff-phone.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `20-patient-portal-staff-phone.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `20-patient-portal-staff-phone.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: address-book, alert-triangle, arrow-back-up, arrow-right, beach, bell, bell-ringing, calendar, calendar-plus, certificate, chart-bar, check, checklist, checks, circle-check, clock, cloud-off, device-mobile, device-tablet, device-tv, download, eye, file-text, help-circle, home, id-badge, lock, mail-forward, menu-2, messages, paperclip, pencil, player-play, plus, printer, qrcode, receipt, report-medical, rocket, route, search, settings, user, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Patient | My work, My care, My health record, Book an appointment, My appointments, Messages to the care team, Family access, My bills, Preferences and corrections, Reports, Notifications (3), Help |
| Family proxy | My work, My care, My health record, My appointments, Messages to the care team, My bills, Reports, Notifications (2), Help |
| Staff member | My work, My tasks, Alerts, Rounds and notes, My staff card, Clock in and out, My leave, Results I ordered, My certificates, Staff directory, My profile and settings, Offline entries on this phone, Reports, Notifications, Help |
| Self check-in and public screens | My work, Self check-in, Waiting room display, Verify a document, Reports, Notifications, Help |
| Administrator | My work, Portal invitations, Family access, Installer, Reports, Settings, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: Patient, Family proxy, Staff member, Self check-in and public screens, Administrator
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · My care · My health record · Waiting for me · Book an appointment · Open · My appointments · My tasks · Alerts · Rounds and notes · Self check-in · Waiting room display · Verify a document · Portal invitations · Family access · Installer
- Status labels: Open · New · Active · Accepted · Sent · Needs action now · In progress · Waiting for a second person

### My care
- Heading: My care
- Roles: Patient, Family proxy
- Table columns: What · When · Action needed · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · New · Mark as seen · Export · Print list
- Status labels: Open · New

### My health record
- Heading: My health record
- Roles: Patient, Family proxy
- Table columns: Item · Kind · From · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Report a mistake · Export · Print list
- Status labels: Active

### Book an appointment
- Heading: Book an appointment
- Roles: Patient
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for a slot · All · Export · Print list

### My appointments
- Heading: My appointments
- Roles: Patient, Family proxy
- Table columns: Service · Day · Time · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Open · Check in · Export · Print list
- Status labels: Accepted

### Messages to the care team
- Heading: Messages to the care team
- Roles: Patient, Family proxy
- Table columns: To · Subject · Message · State
- Inline fields: Search · Sort As listed By name
- Buttons: Write · All · Sent · Open · Reply · Export · Print list
- Status labels: Sent

### Family access
- Heading: Family access
- Roles: Patient, Administrator
- Table columns: Person · Relationship · Evidence · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a proxy · All · Waiting for a second person · Open · Export · Print list · Approve after checking
- Status labels: Waiting for a second person

### My bills
- Heading: My bills
- Roles: Patient, Family proxy
- Table columns: Invoice · Date · Total (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Needs action now · Done · Open · Ask about this bill · Export · Print list
- Status labels: Needs action now · Done

### Preferences and corrections
- Heading: Preferences and corrections
- Roles: Patient
- Table columns: Request · New value · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for a change · All · Done · Open · Export · Print list
- Status labels: Done

### Reports
- Heading: Reports
- Roles: Patient, Family proxy, Staff member, Self check-in and public screens, Administrator
- Sections: My care · My health record · Book an appointment · My appointments · Messages to the care team · Family access · My bills · Preferences and corrections · My tasks · Alerts · Rounds and notes · My staff card · Clock in and out · My leave · Results I ordered · My certificates · Staff directory · My profile and settings · Offline entries on this phone · Self check-in · Waiting room display · Verify a document · Portal invitations · Installer
- Buttons: Register

### Notifications
- Heading: Notifications
- Roles: Patient, Family proxy, Staff member, Self check-in and public screens, Administrator
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Patient, Family proxy, Staff member, Self check-in and public screens, Administrator
- Sections: Common tasks

### My work › Consultation with Dr Ewane
- Heading: Consultation with Dr Ewane
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My care · Mark as seen · Print · Attach
- Status labels: Open

### My work › My care
- Heading: My care
- Roles: Patient
- Table columns: What · When · Action needed · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · New · Mark as seen · Export · Print list
- Status labels: Open · New

### My work › My health record
- Heading: My health record
- Roles: Patient
- Table columns: Item · Kind · From · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Report a mistake · Export · Print list
- Status labels: Active

### My work › Book an appointment
- Heading: Book an appointment
- Roles: Patient, Self check-in and public screens
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for a slot · All · Export · Print list · Check in · Enter a code

### My care › Consultation with Dr Ewane
- Heading: Consultation with Dr Ewane
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My care · Mark as seen · Print · Attach
- Status labels: Open

### My health record › Allergy: penicillin
- Heading: Allergy: penicillin
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My health record · Report a mistake · Print · Attach
- Status labels: Active

### My appointments › General consultation
- Heading: General consultation
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My appointments · Check in · Ask to move · Cancel · Print · Attach
- Status labels: Accepted

### Messages to the care team › My doctor
- Heading: My doctor
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Messages to the care team · Reply · Close · Correct details · Print · Attach
- Status labels: Sent

### Family access › Sarah Tamba
- Heading: Sarah Tamba
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Family access · Correct details · Print · Attach
- Status labels: Waiting for a second person

### My bills › FAC-#
- Heading: FAC-2026-811
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My bills · Ask about this bill · Print · Attach
- Status labels: Needs action now

### Preferences and corrections › Language
- Heading: Language
- Roles: Patient
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Preferences and corrections · Correct details · Print · Attach
- Status labels: Done

### My work › My appointments
- Heading: My appointments
- Roles: Family proxy
- Table columns: Service · Day · Time · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Open · Check in · Export · Print list
- Status labels: Accepted

### My tasks
- Heading: My tasks
- Roles: Staff member
- Table columns: Task · Patient · Due · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a task · All · New · Open · Done · Export · Print list
- Status labels: New

### Alerts
- Heading: Alerts
- Roles: Staff member
- Table columns: Alert · Patient · Sent · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Needs action now · Open · I have read it and will act · Export · Print list
- Status labels: Needs action now

### Rounds and notes
- Heading: Rounds and notes
- Roles: Staff member
- Table columns: Patient record · Bed · Note · State
- Inline fields: Search · Sort As listed By name
- Buttons: New note · All · New · Open · Sign · Export · Print list
- Status labels: New

### My staff card
- Heading: My staff card
- Roles: Staff member
- Table columns: Name · Staff ID · Job · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Report the card lost · Export · Print list
- Status labels: Active

### Clock in and out
- Heading: Clock in and out
- Roles: Staff member
- Table columns: Day · In · Out · State
- Inline fields: Search · Sort As listed By name
- Buttons: Clock in · All · In progress · Open · Clock out · Export · Print list
- Status labels: In progress

### My leave
- Heading: My leave
- Roles: Staff member
- Table columns: Kind · From · To · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for leave · All · Waiting for a second person · Open · Withdraw · Export · Print list
- Status labels: Waiting for a second person

### Results I ordered
- Heading: Results I ordered
- Roles: Staff member
- Table columns: Patient record · Test · Result · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Mark reviewed · Export · Print list
- Status labels: New

### My certificates
- Heading: My certificates
- Roles: Staff member
- Table columns: Name · Number · Expires · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add · All · Needs action now · Open · Send the renewal · Export · Print list
- Status labels: Needs action now

### Staff directory
- Heading: Staff directory
- Roles: Staff member
- Table columns: Name · Job · Service · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### My profile and settings
- Heading: My profile and settings
- Roles: Staff member
- Table columns: Telephone · Language · Text size · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Change my PIN · Export · Print list
- Status labels: Active

### Offline entries on this phone
- Heading: Offline entries on this phone
- Roles: Staff member
- Table columns: Entry · Entered at · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting to send · Open · Send now · Export · Print list
- Status labels: Waiting to send

### My work › My tasks
- Heading: My tasks
- Roles: Staff member
- Table columns: Task · Patient · Due · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a task · All · New · Open · Done · Export · Print list
- Status labels: New

### My work › Alerts
- Heading: Alerts
- Roles: Staff member
- Table columns: Alert · Patient · Sent · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Needs action now · Open · I have read it and will act · Export · Print list
- Status labels: Needs action now

### My work › Rounds and notes
- Heading: Rounds and notes
- Roles: Staff member
- Table columns: Patient record · Bed · Note · State
- Inline fields: Search · Sort As listed By name
- Buttons: New note · All · New · Open · Sign · Export · Print list
- Status labels: New

### My tasks › Observations bed MED-#
- Heading: Observations bed MED-2
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My tasks · Done · Start · Hand to colleague · Correct details · Print · Attach
- Status labels: New

### Alerts › Critical result: potassium #
- Heading: Critical result: potassium 6.4
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Alerts · I have read it and will act · Not my patient: forward · Print · Attach
- Status labels: Needs action now

### Rounds and notes › PP-#
- Heading: PP-001877
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Rounds and notes · Sign · Discard draft · Correct details · Print · Attach
- Status labels: New

### My staff card › Alice Tabi
- Heading: Alice Tabi
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My staff card · Report the card lost · Print · Attach
- Status labels: Active

### Clock in and out › #
- Heading: 2026-12-16
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Clock in and out · Clock out · Ask a correction · Correct details · Print · Attach
- Status labels: In progress

### My leave › Annual
- Heading: Annual
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My leave · Withdraw · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Results I ordered › PP-#
- Heading: PP-001877
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Results I ordered · Mark reviewed · Print · Attach
- Status labels: New

### My certificates › Nursing licence
- Heading: Nursing licence
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My certificates · Send the renewal · Correct details · Print · Attach
- Status labels: Needs action now

### Staff directory › Dr Carine Ewane
- Heading: Dr Carine Ewane
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Staff directory · Print · Attach
- Status labels: Active

### My profile and settings › +#
- Heading: +237 6 70 00 00 01
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: My profile and settings · Change my PIN · Lock the app now · Change · Print · Attach
- Status labels: Active

### Offline entries on this phone › Observations PP-#
- Heading: Observations PP-001877
- Roles: Staff member
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Offline entries on this phone · Send now · Discard · Print · Attach
- Status labels: Waiting to send

### Self check-in
- Heading: Self check-in
- Roles: Self check-in and public screens
- Inline fields: Search · Sort As listed By name
- Buttons: Check in · All · Export · Print list

### Waiting room display
- Heading: Waiting room display
- Roles: Self check-in and public screens
- Table columns: Number · Room · Status · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · In progress · Open · Export · Print list
- Status labels: In progress · Open

### Verify a document
- Heading: Verify a document
- Roles: Self check-in and public screens
- Inline fields: Search · Sort As listed By name
- Buttons: Enter a code · All · Export · Print list

### My work › Waiting room display
- Heading: Waiting room display
- Roles: Self check-in and public screens
- Table columns: Number · Room · Status · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · In progress · Open · Export · Print list
- Status labels: In progress · Open

### Waiting room display › A#
- Heading: A014
- Roles: Self check-in and public screens
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Waiting room display · Print · Attach
- Status labels: In progress

### Portal invitations
- Heading: Portal invitations
- Roles: Administrator
- Table columns: Patient record · Telephone · Identity checked with · State
- Inline fields: Search · Sort As listed By name
- Buttons: Invite a patient · All · New · Open · Send the invitation · Export · Print list
- Status labels: New

### Installer
- Heading: Installer
- Roles: Administrator
- Table columns: Step · Value or result · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a step · All · Accepted · Open · Export · Print list
- Status labels: Accepted

### Settings
- Heading: Settings
- Roles: Administrator
- Tabs: Patient portal
- Sections: Patient portal
- Inline fields: Portal open to patients · Release results after · Patients may ask for appointments · Reason
- Buttons: Discard · Send for approval

### My work › Portal invitations
- Heading: Portal invitations
- Roles: Administrator
- Table columns: Patient record · Telephone · Identity checked with · State
- Inline fields: Search · Sort As listed By name
- Buttons: Invite a patient · All · New · Open · Send the invitation · Export · Print list
- Status labels: New

### My work › Family access
- Heading: Family access
- Roles: Administrator
- Table columns: Person · Relationship · Evidence · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting for a second person · Open · Approve after checking · Export · Print list
- Status labels: Waiting for a second person

### My work › Installer
- Heading: Installer
- Roles: Administrator
- Table columns: Step · Value or result · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a step · All · Accepted · Open · Export · Print list
- Status labels: Accepted

### Portal invitations › PP-#
- Heading: PP-001877
- Roles: Administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Portal invitations · Send the invitation · Correct details · Print · Attach
- Status labels: New

### Installer › Server check
- Heading: Server check
- Roles: Administrator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Installer · Correct details · Print · Attach
- Status labels: Accepted

## Forms

### Report a mistake
Opened from: My health record › Report a mistake. Submit button: Report a mistake

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Ask for a slot
Opened from: Book an appointment › Ask for a slot. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Service | select | yes | —; General consultation; Antenatal; Dentistry |
| Day | date | yes |  |
| Time | time | yes |  |
| Telephone | tel | yes |  |
| Reason | textarea |  |  |

### Check in
Opened from: My appointments › Check in. Submit button: Check in

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Write
Opened from: Messages to the care team › Write. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| To | select | yes | —; Reception; My doctor; Cashier |
| Subject | text | yes |  |
| Message | textarea | yes |  |
| File | text |  |  |

### Reply
Opened from: Messages to the care team › Reply. Submit button: Reply

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add a proxy
Opened from: Family access › Add a proxy. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Person | text | yes |  |
| Relationship | text | yes |  |
| Evidence | text | yes |  |
| May see | select | yes | —; Appointments only; Appointments and bills; Full released record |
| Until | date | yes |  |

### Ask about this bill
Opened from: My bills › Ask about this bill. Submit button: Ask about this bill

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Ask for a change
Opened from: Preferences and corrections › Ask for a change. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Request | select | yes | —; Language; Contact channel; Privacy preference; Correct my details |
| New value | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Ask to move
Opened from: My appointments › Open › Ask to move. Submit button: Ask to move

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Cancel
Opened from: My appointments › Open › Cancel. Submit button: Cancel

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Correct details
Opened from: Messages to the care team › Open › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| To | select | yes | —; Reception; My doctor; Cashier |
| Subject | text | yes |  |
| Message | textarea | yes |  |
| File | text |  |  |
| Reason for the correction | textarea | yes |  |

### Add a task
Opened from: My tasks › Add a task. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Task | text | yes |  |
| Patient | text |  |  |
| Due | time | yes |  |
| Note | textarea |  |  |

### Done
Opened from: My tasks › Done. Submit button: Done

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### I have read it and will act
Opened from: Alerts › I have read it and will act. Submit button: I have read it and will act

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New note
Opened from: Rounds and notes › New note. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Bed | text | yes |  |
| Note | textarea | yes |  |

### Sign
Opened from: Rounds and notes › Sign. Submit button: Sign

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Report the card lost
Opened from: My staff card › Report the card lost. Submit button: Report the card lost

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Clock in
Opened from: Clock in and out › Clock in. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Day | date | yes |  |
| In | time | yes |  |
| Out | time |  |  |
| Where | text | yes |  |

### Clock out
Opened from: Clock in and out › Clock out. Submit button: Clock out

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Ask for leave
Opened from: My leave › Ask for leave. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Kind | select | yes | —; Annual; Sick; Family |
| From | date | yes |  |
| To | date | yes |  |
| Cover by | text |  |  |

### Withdraw
Opened from: My leave › Withdraw. Submit button: Withdraw

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Mark reviewed
Opened from: Results I ordered › Mark reviewed. Submit button: Mark reviewed

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Add
Opened from: My certificates › Add. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Number | text | yes |  |
| Expires | date | yes |  |
| Scan | text |  |  |

### Send the renewal
Opened from: My certificates › Send the renewal. Submit button: Send the renewal

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Change my PIN
Opened from: My profile and settings › Change my PIN. Submit button: Change my PIN

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Hand to colleague
Opened from: My tasks › Open › Hand to colleague. Submit button: Hand to colleague

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Not my patient: forward
Opened from: Alerts › Open › Not my patient: forward. Submit button: Not my patient: forward

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Discard draft
Opened from: Rounds and notes › Open › Discard draft. Submit button: Discard draft

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Ask a correction
Opened from: Clock in and out › Open › Ask a correction. Submit button: Ask a correction

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Change
Opened from: My profile and settings › Open › Change. Submit button: Change

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Discard
Opened from: Offline entries on this phone › Open › Discard. Submit button: Discard

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Enter a code
Opened from: Verify a document › Enter a code. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Code on the document | text | yes |  |

### Invite a patient
Opened from: Portal invitations › Invite a patient. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Telephone | tel | yes |  |
| Identity checked with | select | yes | —; National identity card; Passport; Known to staff |

### Send the invitation
Opened from: Portal invitations › Send the invitation. Submit button: Send the invitation

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Approve after checking
Opened from: Family access › Approve after checking. Submit button: Approve after checking

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Record a step
Opened from: Installer › Record a step. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Step | select | yes | —; Server check; Hospital details; First administrator; Services; Backup target; Certificate and network; Restore test |
| Value or result | textarea | yes |  |

## Documents, previews and other dialogs

- Mark as seen (from My care › Mark as seen): Close, Mark as seen
- HÔPITAL PADRE PIO (from My care › Print list): Print, Close
- Close (from Messages to the care team › Open › Close): Close
- Send now (from Offline entries on this phone › Send now): Close, Send now
- Start (from My tasks › Open › Start): Close, Start
- Lock the app now (from My profile and settings › Open › Lock the app now): Close, Lock the app now

## Items drawn

5 roles, 62 screens, 37 forms, 6 documents and dialogs.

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
- [ ] My care
- [ ] My health record
- [ ] Book an appointment
- [ ] My appointments
- [ ] Messages to the care team
- [ ] Family access
- [ ] My bills
- [ ] Preferences and corrections
- [ ] Reports
- [ ] Notifications
- [ ] Help
- [ ] My work › Consultation with Dr Ewane
- [ ] My work › My care
- [ ] My work › My health record
- [ ] My work › Book an appointment
- [ ] My care › Consultation with Dr Ewane
- [ ] My health record › Allergy: penicillin
- [ ] My appointments › General consultation
- [ ] Messages to the care team › My doctor
- [ ] Family access › Sarah Tamba
- [ ] My bills › FAC-#
- [ ] Preferences and corrections › Language
- [ ] My work › My appointments
- [ ] My tasks
- [ ] Alerts
- [ ] Rounds and notes
- [ ] My staff card
- [ ] Clock in and out
- [ ] My leave
- [ ] Results I ordered
- [ ] My certificates
- [ ] Staff directory
- [ ] My profile and settings
- [ ] Offline entries on this phone
- [ ] My work › My tasks
- [ ] My work › Alerts
- [ ] My work › Rounds and notes
- [ ] My tasks › Observations bed MED-#
- [ ] Alerts › Critical result: potassium #
- [ ] Rounds and notes › PP-#
- [ ] My staff card › Alice Tabi
- [ ] Clock in and out › #
- [ ] My leave › Annual
- [ ] Results I ordered › PP-#
- [ ] My certificates › Nursing licence
- [ ] Staff directory › Dr Carine Ewane
- [ ] My profile and settings › +#
- [ ] Offline entries on this phone › Observations PP-#
- [ ] Self check-in
- [ ] Waiting room display
- [ ] Verify a document
- [ ] My work › Waiting room display
- [ ] Waiting room display › A#
- [ ] Portal invitations
- [ ] Installer
- [ ] Settings
- [ ] My work › Portal invitations
- [ ] My work › Family access
- [ ] My work › Installer
- [ ] Portal invitations › PP-#
- [ ] Installer › Server check

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Report a mistake
- [ ] Ask for a slot
- [ ] Check in
- [ ] Write
- [ ] Reply
- [ ] Add a proxy
- [ ] Ask about this bill
- [ ] Ask for a change
- [ ] Attach a file
- [ ] Ask to move
- [ ] Cancel
- [ ] Correct details
- [ ] Add a task
- [ ] Done
- [ ] I have read it and will act
- [ ] New note
- [ ] Sign
- [ ] Report the card lost
- [ ] Clock in
- [ ] Clock out
- [ ] Ask for leave
- [ ] Withdraw
- [ ] Mark reviewed
- [ ] Add
- [ ] Send the renewal
- [ ] Change my PIN
- [ ] Hand to colleague
- [ ] Not my patient: forward
- [ ] Discard draft
- [ ] Ask a correction
- [ ] Change
- [ ] Discard
- [ ] Enter a code
- [ ] Invite a patient
- [ ] Send the invitation
- [ ] Approve after checking
- [ ] Record a step

### Documents and dialogs
- [ ] Mark as seen
- [ ] HÔPITAL PADRE PIO
- [ ] Close
- [ ] Send now
- [ ] Start
- [ ] Lock the app now

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
