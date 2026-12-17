# Integrator pack: 16-blood-bank-mortuary

Source of truth: `16-blood-bank-mortuary.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `16-blood-bank-mortuary.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `16-blood-bank-mortuary.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, alert-triangle, arrow-back-up, arrow-right, arrows-exchange, bell, book, chart-bar, check, checks, circle-check, clipboard, clock, download, droplet, eye, file-certificate, file-plus, flask, heart-handshake, help-circle, home, lock, menu-2, paperclip, pencil, player-play, plus, printer, scan, search, send, settings, shield-check, test-pipe, trash, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Blood bank technician | My work, Donors and collection, Unit intake and screening, Blood unit inventory, Blood requests, Compatibility and reservation, Issue and return, Transfusion reactions, Discard register, Reports, Notifications (3), Help |
| Nurse | My work, Blood requests, Bedside verification, Transfusion monitoring, Transfusion reactions, Reports, Notifications, Help |
| Blood bank lead | My work, Blood unit inventory, Unit intake and screening, Compatibility and reservation, Transfusion reactions, Discard register, Donors and collection, Reports, Settings, Notifications (3), Help |
| Mortuary attendant | My work, Mortuary register, Mortuary intake, Storage and custody transfer, Release review, Handover record, Reports, Notifications, Help |
| Hospital director | My work, Mortuary register, Release review, Transfusion reactions, Reports, Settings, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: Blood bank technician, Nurse, Blood bank lead, Mortuary attendant, Hospital director
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · Donors and collection · Unit intake and screening · Waiting for me · Blood unit inventory · Open · Blood requests · Bedside verification · Transfusion monitoring · Compatibility and reservation · Mortuary register · Mortuary intake · Storage and custody transfer · Release review · Transfusion reactions
- Status labels: New · Held · Accepted · Needs action now · Waiting for a second person · Open · In progress

### Donors and collection
- Heading: Donors and collection
- Roles: Blood bank technician, Blood bank lead
- Table columns: Donor · Sex · Age · State
- Inline fields: Search · Sort As listed By name
- Buttons: New donor · All · New · Open · Record eligibility · Export · Print list
- Status labels: New

### Unit intake and screening
- Heading: Unit intake and screening
- Roles: Blood bank technician, Blood bank lead
- Table columns: Origin · Collected on · Component · State
- Inline fields: Search · Sort As listed By name
- Buttons: Receive a unit · All · Held · Open · Record screening results · Export · Print list · Reject unit
- Status labels: Held

### Blood unit inventory
- Heading: Blood unit inventory
- Roles: Blood bank technician, Blood bank lead
- Table columns: Unit number · Product · Group · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a unit · All · Accepted · Needs action now · Open · Hold the unit · Export · Print list
- Status labels: Accepted · Needs action now

### Blood requests
- Heading: Blood requests
- Roles: Blood bank technician, Nurse
- Table columns: Patient record · Ward · Product · State
- Inline fields: Search · Sort As listed By name
- Buttons: Request blood · All · New · Open · Accept request · Export · Print list
- Status labels: New

### Compatibility and reservation
- Heading: Compatibility and reservation
- Roles: Blood bank technician, Blood bank lead
- Table columns: Patient record · Sample number · Patient group · State
- Inline fields: Search · Sort As listed By name
- Buttons: New cross-match · All · Waiting for a second person · Open · Second check · Export · Print list
- Status labels: Waiting for a second person

### Issue and return
- Heading: Issue and return
- Roles: Blood bank technician
- Table columns: Unit number · Patient record · Carrier · State
- Inline fields: Search · Sort As listed By name
- Buttons: Issue a unit · All · New · Open · Hand over to ward · Export · Print list
- Status labels: New

### Transfusion reactions
- Heading: Transfusion reactions
- Roles: Blood bank technician, Nurse, Blood bank lead, Hospital director
- Table columns: Patient record · Unit number · Signs · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a reaction · All · Open · Start investigation · Export · Print list
- Status labels: Open

### Discard register
- Heading: Discard register
- Roles: Blood bank technician, Blood bank lead
- Table columns: Unit number · Reason · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a discard · All · Waiting for a second person · Open · Witness the destruction · Export · Print list
- Status labels: Waiting for a second person

### Reports
- Heading: Reports
- Roles: Blood bank technician, Nurse, Blood bank lead, Mortuary attendant, Hospital director
- Sections: Donors and collection · Unit intake and screening · Blood unit inventory · Blood requests · Compatibility and reservation · Issue and return · Transfusion reactions · Discard register · Bedside verification · Transfusion monitoring · Mortuary register · Mortuary intake · Storage and custody transfer · Release review · Handover record
- Buttons: Register

### Notifications
- Heading: Notifications
- Roles: Blood bank technician, Nurse, Blood bank lead, Mortuary attendant, Hospital director
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Blood bank technician, Nurse, Blood bank lead, Mortuary attendant, Hospital director
- Sections: Common tasks

### My work › Paul Ndi
- Heading: Paul Ndi
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Donors and collection · Record eligibility · Refuse donor · Correct details · Print · Attach
- Status labels: New

### My work › Donors and collection
- Heading: Donors and collection
- Roles: Blood bank technician
- Table columns: Donor · Sex · Age · State
- Inline fields: Search · Sort As listed By name
- Buttons: New donor · All · New · Open · Record eligibility · Export · Print list
- Status labels: New

### My work › Unit intake and screening
- Heading: Unit intake and screening
- Roles: Blood bank technician
- Table columns: Origin · Collected on · Component · State
- Inline fields: Search · Sort As listed By name
- Buttons: Receive a unit · All · Held · Open · Record screening results · Export · Print list
- Status labels: Held

### My work › Blood unit inventory
- Heading: Blood unit inventory
- Roles: Blood bank technician, Blood bank lead
- Table columns: Unit number · Product · Group · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a unit · All · Accepted · Needs action now · Open · Hold the unit · Export · Print list
- Status labels: Accepted · Needs action now

### Donors and collection › Paul Ndi
- Heading: Paul Ndi
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Donors and collection · Record eligibility · Refuse donor · Correct details · Print · Attach
- Status labels: New

### Unit intake and screening › Donor DON-#
- Heading: Donor DON-0001
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Unit intake and screening · Record screening results · Reject unit · Correct details · Print · Attach
- Status labels: Held

### Blood unit inventory › U-#
- Heading: U-26-1101
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Blood unit inventory · Hold the unit · Discard · Correct details · Print · Attach
- Status labels: Accepted

### Blood requests › PP-#
- Heading: PP-003980
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Blood requests · Accept request · Cannot supply · Correct details · Print · Attach
- Status labels: New

### Compatibility and reservation › PP-#
- Heading: PP-003980
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Compatibility and reservation · Second check · Release the reservation · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Issue and return › U-#
- Heading: U-26-1101
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Issue and return · Hand over to ward · Correct details · Print · Attach
- Status labels: New

### Transfusion reactions › PP-#
- Heading: PP-000954
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Transfusion reactions · Start investigation · Correct details · Print · Attach
- Status labels: Open

### Discard register › U-#
- Heading: U-26-0998
- Roles: Blood bank technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Discard register · Witness the destruction · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Bedside verification
- Heading: Bedside verification
- Roles: Nurse
- Table columns: Patient record · Unit number · Prescription · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a check · All · Waiting for a second person · Open · Witness confirms identity and group · Export · Print list
- Status labels: Waiting for a second person

### Transfusion monitoring
- Heading: Transfusion monitoring
- Roles: Nurse
- Table columns: Patient record · Unit number · Start · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a transfusion · All · In progress · Open · Record observations · Export · Print list
- Status labels: In progress

### My work › Blood requests
- Heading: Blood requests
- Roles: Nurse
- Table columns: Patient record · Ward · Product · State
- Inline fields: Search · Sort As listed By name
- Buttons: Request blood · All · New · Open · Export · Print list
- Status labels: New

### My work › Bedside verification
- Heading: Bedside verification
- Roles: Nurse
- Table columns: Patient record · Unit number · Prescription · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a check · All · Waiting for a second person · Open · Witness confirms identity and group · Export · Print list
- Status labels: Waiting for a second person

### My work › Transfusion monitoring
- Heading: Transfusion monitoring
- Roles: Nurse
- Table columns: Patient record · Unit number · Start · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a transfusion · All · In progress · Open · Record observations · Export · Print list
- Status labels: In progress

### Bedside verification › PP-#
- Heading: PP-003980
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Bedside verification · Witness confirms identity and group · Stop: does not match · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Transfusion monitoring › PP-#
- Heading: PP-003980
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Transfusion monitoring · Record observations · Finish · Suspected reaction: stop · Correct details · Print · Attach
- Status labels: In progress

### Settings
- Heading: Settings
- Roles: Blood bank lead, Hospital director
- Tabs: Blood bank · Mortuary
- Sections: Blood bank
- Inline fields: Warn before expiry · Keep a reservation for · Screening tests required · Reason
- Buttons: Remove HIV · Remove Hepatitis B · Remove Hepatitis C · Remove Syphilis · Discard · Send for approval

### My work › Compatibility and reservation
- Heading: Compatibility and reservation
- Roles: Blood bank lead
- Table columns: Patient record · Sample number · Patient group · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting for a second person · Open · Second check · Export · Print list
- Status labels: Waiting for a second person

### Settings › Settings
- Heading: Settings
- Roles: Blood bank lead
- Tabs: Blood bank · Mortuary
- Sections: Mortuary
- Inline fields: Cold places · Daily storage fee · Reason
- Buttons: Discard · Send for approval

### Mortuary register
- Heading: Mortuary register
- Roles: Mortuary attendant, Hospital director
- Table columns: Name · Record number · Received · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · In progress · Accepted · Open · Record identification · Export · Print list · Police notified
- Status labels: In progress · Accepted

### Mortuary intake
- Heading: Mortuary intake
- Roles: Mortuary attendant
- Table columns: Name · Sex · From · State
- Inline fields: Search · Sort As listed By name
- Buttons: New intake · All · New · Open · Receive the body · Export · Print list
- Status labels: New

### Storage and custody transfer
- Heading: Storage and custody transfer
- Roles: Mortuary attendant
- Table columns: Name · From · To · State
- Inline fields: Search · Sort As listed By name
- Buttons: Move a body · All · Waiting for a second person · Open · Receiver confirms · Export · Print list
- Status labels: Waiting for a second person

### Release review
- Heading: Release review
- Roles: Mortuary attendant, Hospital director
- Table columns: Name · Claimant · Relationship · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for release · All · Waiting for a second person · Open · Check the documents · Export · Print list · Refuse
- Status labels: Waiting for a second person

### Handover record
- Heading: Handover record
- Roles: Mortuary attendant
- Table columns: Name · Release reference · Recipient · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record handover · All · New · Open · Sign the handover · Export · Print list
- Status labels: New

### My work › Mortuary register
- Heading: Mortuary register
- Roles: Mortuary attendant
- Table columns: Name · Record number · Received · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · In progress · Accepted · Open · Record identification · Export · Print list
- Status labels: In progress · Accepted

### My work › Mortuary intake
- Heading: Mortuary intake
- Roles: Mortuary attendant
- Table columns: Name · Sex · From · State
- Inline fields: Search · Sort As listed By name
- Buttons: New intake · All · New · Open · Receive the body · Export · Print list
- Status labels: New

### My work › Storage and custody transfer
- Heading: Storage and custody transfer
- Roles: Mortuary attendant
- Table columns: Name · From · To · State
- Inline fields: Search · Sort As listed By name
- Buttons: Move a body · All · Waiting for a second person · Open · Receiver confirms · Export · Print list
- Status labels: Waiting for a second person

### Mortuary register › Mortuary register › Open
- Heading: Mortuary register › Open
- Roles: Mortuary attendant
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Mortuary register · Record identification · Police notified · Print · Attach
- Status labels: In progress · Accepted

### Mortuary intake › Ebenezer Tamba
- Heading: Ebenezer Tamba
- Roles: Mortuary attendant
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Mortuary intake · Receive the body · Refuse: document missing · Correct details · Print · Attach
- Status labels: New

### Storage and custody transfer › Ebenezer Tamba
- Heading: Ebenezer Tamba
- Roles: Mortuary attendant
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Storage and custody transfer · Receiver confirms · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Release review › Ebenezer Tamba
- Heading: Ebenezer Tamba
- Roles: Mortuary attendant
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Release review · Check the documents · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Handover record › Ebenezer Tamba
- Heading: Ebenezer Tamba
- Roles: Mortuary attendant
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Handover record · Sign the handover · Correct details · Print · Attach
- Status labels: New

### My work › Release review
- Heading: Release review
- Roles: Hospital director
- Table columns: Name · Claimant · Relationship · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Waiting for a second person · Open · Refuse · Export · Print list
- Status labels: Waiting for a second person

### My work › Transfusion reactions
- Heading: Transfusion reactions
- Roles: Hospital director
- Table columns: Patient record · Unit number · Signs · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Export · Print list
- Status labels: Open

## Forms

### New donor
Opened from: Donors and collection › New donor. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Donor | text | yes |  |
| Sex | select | yes | —; Male; Female |
| Age | number | yes |  |
| Telephone | tel |  |  |
| Screening answers | textarea | yes |  |
| Haemoglobin (g/dL) | number | yes |  |
| Bag number | text |  |  |

### Receive a unit
Opened from: Unit intake and screening › Receive a unit. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Origin | text | yes |  |
| Collected on | date | yes |  |
| Component | select | yes | —; Whole blood; Red cells; Plasma; Platelets |
| Blood group | select | yes | —; O+; O-; A+; A-; B+; B-; AB+; AB- |
| Storage | text | yes |  |

### Record screening results
Opened from: Unit intake and screening › Record screening results. Submit button: Record screening results

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Add a unit
Opened from: Blood unit inventory › Add a unit. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Unit number | text | yes |  |
| Product | select | yes | —; Whole blood; Red cells; Plasma; Platelets |
| Group | select | yes | —; O+; O-; A+; A-; B+; B-; AB+; AB- |
| Expiry | date | yes |  |
| Storage | text | yes |  |

### Hold the unit
Opened from: Blood unit inventory › Hold the unit. Submit button: Hold the unit

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Request blood
Opened from: Blood requests › Request blood. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Ward | text | yes |  |
| Product | select | yes | —; Whole blood; Red cells; Plasma; Platelets |
| Units | number | yes |  |
| Urgency | select | yes | —; Routine; Urgent; Life-threatening |
| Indication | textarea | yes |  |
| Prescriber | text | yes |  |

### New cross-match
Opened from: Compatibility and reservation › New cross-match. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Sample number | text | yes |  |
| Patient group | select | yes | —; O+; O-; A+; A-; B+; B-; AB+; AB- |
| Unit number | text | yes |  |
| Result | select | yes | —; Compatible; Not compatible |
| Reserved until | date | yes |  |

### Second check
Opened from: Compatibility and reservation › Second check. Submit button: Second check

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Issue a unit
Opened from: Issue and return › Issue a unit. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Unit number | text | yes |  |
| Patient record | text | yes |  |
| Carrier | text | yes |  |
| Issue time | time | yes |  |
| Transport box | text | yes |  |

### Hand over to ward
Opened from: Issue and return › Hand over to ward. Submit button: Hand over to ward

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Report a reaction
Opened from: Transfusion reactions › Report a reaction. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Unit number | text | yes |  |
| Signs | textarea | yes |  |
| Action taken | textarea | yes |  |

### Record a discard
Opened from: Discard register › Record a discard. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Unit number | text | yes |  |
| Reason | select | yes | —; Expired; Broken; Screening positive; Returned warm |

### Witness the destruction
Opened from: Discard register › Witness the destruction. Submit button: Witness the destruction

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Refuse donor
Opened from: My work › Next item › Refuse donor. Submit button: Refuse donor

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Correct details
Opened from: My work › Next item › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Donor | text | yes |  |
| Sex | select | yes | —; Male; Female |
| Age | number | yes |  |
| Telephone | tel |  |  |
| Screening answers | textarea | yes |  |
| Haemoglobin (g/dL) | number | yes |  |
| Bag number | text |  |  |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Reject unit
Opened from: Unit intake and screening › Open › Reject unit. Submit button: Reject unit

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Discard
Opened from: Blood unit inventory › Open › Discard. Submit button: Discard

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Cannot supply
Opened from: Blood requests › Open › Cannot supply. Submit button: Cannot supply

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Release the reservation
Opened from: Compatibility and reservation › Open › Release the reservation. Submit button: Release the reservation

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Start a check
Opened from: Bedside verification › Start a check. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Unit number | text | yes |  |
| Prescription | text | yes |  |
| First checker | text | yes |  |

### Witness confirms identity and group
Opened from: Bedside verification › Witness confirms identity and group. Submit button: Witness confirms identity and group

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Start a transfusion
Opened from: Transfusion monitoring › Start a transfusion. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Unit number | text | yes |  |
| Start | time | yes |  |
| Observations before | textarea | yes |  |
| Volume (mL) | number |  |  |

### Record observations
Opened from: Transfusion monitoring › Record observations. Submit button: Record observations

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Stop: does not match
Opened from: Bedside verification › Open › Stop: does not match. Submit button: Stop: does not match

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Finish
Opened from: Transfusion monitoring › Open › Finish. Submit button: Finish

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Suspected reaction: stop
Opened from: Transfusion monitoring › Open › Suspected reaction: stop. Submit button: Suspected reaction: stop

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Record identification
Opened from: Mortuary register › Record identification. Submit button: Record identification

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New intake
Opened from: Mortuary intake › New intake. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text |  |  |
| Sex | select | yes | —; Male; Female |
| From | text | yes |  |
| Authorising document | text | yes |  |
| Belongings | textarea | yes |  |
| Identity evidence | text |  |  |
| Time received | time | yes |  |

### Receive the body
Opened from: Mortuary intake › Receive the body. Submit button: Receive the body

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Move a body
Opened from: Storage and custody transfer › Move a body. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| From | text | yes |  |
| To | text | yes |  |
| Seal number | text | yes |  |
| Condition | textarea | yes |  |

### Receiver confirms
Opened from: Storage and custody transfer › Receiver confirms. Submit button: Receiver confirms

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Ask for release
Opened from: Release review › Ask for release. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Claimant | text | yes |  |
| Relationship | text | yes |  |
| Claimant identity document | text | yes |  |
| Death certificate number | text | yes |  |
| Police or court clearance | text |  |  |
| Fees receipt | text |  |  |

### Check the documents
Opened from: Release review › Check the documents. Submit button: Check the documents

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Record handover
Opened from: Handover record › Record handover. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Release reference | text | yes |  |
| Recipient | text | yes |  |
| Belongings returned | textarea | yes |  |
| Witness | text | yes |  |
| Time | time | yes |  |

### Sign the handover
Opened from: Handover record › Sign the handover. Submit button: Sign the handover

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Police notified
Opened from: Mortuary register › Open › Police notified. Submit button: Police notified

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Refuse: document missing
Opened from: Mortuary intake › Open › Refuse: document missing. Submit button: Refuse: document missing

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Refuse
Opened from: Release review › Refuse. Submit button: Refuse

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

## Documents, previews and other dialogs

- Record eligibility (from Donors and collection › Record eligibility): Close, Record eligibility
- HÔPITAL PADRE PIO (from Donors and collection › Print list): Print, Close
- Accept request (from Blood requests › Accept request): Close, Accept request
- Start investigation (from Transfusion reactions › Start investigation): Close, Start investigation

## Items drawn

5 roles, 49 screens, 39 forms, 4 documents and dialogs.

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
- [ ] Donors and collection
- [ ] Unit intake and screening
- [ ] Blood unit inventory
- [ ] Blood requests
- [ ] Compatibility and reservation
- [ ] Issue and return
- [ ] Transfusion reactions
- [ ] Discard register
- [ ] Reports
- [ ] Notifications
- [ ] Help
- [ ] My work › Paul Ndi
- [ ] My work › Donors and collection
- [ ] My work › Unit intake and screening
- [ ] My work › Blood unit inventory
- [ ] Donors and collection › Paul Ndi
- [ ] Unit intake and screening › Donor DON-#
- [ ] Blood unit inventory › U-#
- [ ] Blood requests › PP-#
- [ ] Compatibility and reservation › PP-#
- [ ] Issue and return › U-#
- [ ] Transfusion reactions › PP-#
- [ ] Discard register › U-#
- [ ] Bedside verification
- [ ] Transfusion monitoring
- [ ] My work › Blood requests
- [ ] My work › Bedside verification
- [ ] My work › Transfusion monitoring
- [ ] Bedside verification › PP-#
- [ ] Transfusion monitoring › PP-#
- [ ] Settings
- [ ] My work › Compatibility and reservation
- [ ] Settings › Settings
- [ ] Mortuary register
- [ ] Mortuary intake
- [ ] Storage and custody transfer
- [ ] Release review
- [ ] Handover record
- [ ] My work › Mortuary register
- [ ] My work › Mortuary intake
- [ ] My work › Storage and custody transfer
- [ ] Mortuary register › Mortuary register › Open
- [ ] Mortuary intake › Ebenezer Tamba
- [ ] Storage and custody transfer › Ebenezer Tamba
- [ ] Release review › Ebenezer Tamba
- [ ] Handover record › Ebenezer Tamba
- [ ] My work › Release review
- [ ] My work › Transfusion reactions

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] New donor
- [ ] Receive a unit
- [ ] Record screening results
- [ ] Add a unit
- [ ] Hold the unit
- [ ] Request blood
- [ ] New cross-match
- [ ] Second check
- [ ] Issue a unit
- [ ] Hand over to ward
- [ ] Report a reaction
- [ ] Record a discard
- [ ] Witness the destruction
- [ ] Refuse donor
- [ ] Correct details
- [ ] Attach a file
- [ ] Reject unit
- [ ] Discard
- [ ] Cannot supply
- [ ] Release the reservation
- [ ] Start a check
- [ ] Witness confirms identity and group
- [ ] Start a transfusion
- [ ] Record observations
- [ ] Stop: does not match
- [ ] Finish
- [ ] Suspected reaction: stop
- [ ] Record identification
- [ ] New intake
- [ ] Receive the body
- [ ] Move a body
- [ ] Receiver confirms
- [ ] Ask for release
- [ ] Check the documents
- [ ] Record handover
- [ ] Sign the handover
- [ ] Police notified
- [ ] Refuse: document missing
- [ ] Refuse

### Documents and dialogs
- [ ] Record eligibility
- [ ] HÔPITAL PADRE PIO
- [ ] Accept request
- [ ] Start investigation

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
