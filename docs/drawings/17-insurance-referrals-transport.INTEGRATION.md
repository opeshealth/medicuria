# Integrator pack: 17-insurance-referrals-transport

Source of truth: `17-insurance-referrals-transport.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `17-insurance-referrals-transport.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `17-insurance-referrals-transport.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: alert-triangle, ambulance, arrow-back-up, arrow-right, bell, building-bank, car, chart-bar, check, checklist, checks, circle-check, clock, download, eye, file-check, file-text, gavel, help-circle, home, id-badge, list-check, lock, map-2, menu-2, paperclip, pencil, phone-call, player-play, plus, printer, receipt, refresh, route, search, send, settings, truck, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Insurance officer | My work, Payers and plans, Eligibility, Authorisation requests, Authorisation tracking, Claim preparation, Submission and answers, Appeals and settlement, Reports, Settings, Notifications (3), Help |
| Hospital director | My work, Payers and plans, Claim preparation, Appeals and settlement, Reports, Settings, Notifications (1), Help |
| Doctor | My work, Authorisation requests, Referral preparation, Referral worklist, Acceptance, Follow-up and closure, Reports, Notifications (1), Help |
| Referral coordinator | My work, Referral worklist, Referral preparation, Acceptance, Transition handover, Follow-up and closure, Transport requests, Reports, Notifications, Help |
| Transport dispatcher | My work, Dispatch board, Transport requests, Dispatch assignment, Trips and handover, Delays and exceptions, Fleet, Reports, Notifications, Help |
| Ambulance crew | My work, Dispatch board, Trips and handover, Delays and exceptions, Vehicle checks, Reports, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: Insurance officer, Hospital director, Doctor, Referral coordinator, Transport dispatcher, Ambulance crew
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · Payers and plans · Eligibility · Waiting for me · Authorisation requests · Open · Claim preparation · Appeals and settlement · Referral preparation · Referral worklist · Acceptance · Dispatch board · Transport requests · Dispatch assignment · Trips and handover · Delays and exceptions
- Status labels: Active · New · In progress · Sent · Waiting for a second person · Open · Accepted

### Payers and plans
- Heading: Payers and plans
- Roles: Insurance officer, Hospital director
- Table columns: Payer · Plan · Covers · State
- Inline fields: Search · Sort As listed By name
- Buttons: New payer or plan · All · Active · Open · Suspend · Export · Print list
- Status labels: Active

### Eligibility
- Heading: Eligibility
- Roles: Insurance officer
- Table columns: Patient record · Payer · Policy number · State
- Inline fields: Search · Sort As listed By name
- Buttons: Check eligibility · All · New · Open · Record covered · Export · Print list
- Status labels: New

### Authorisation requests
- Heading: Authorisation requests
- Roles: Insurance officer, Doctor
- Table columns: Patient record · Payer · Services asked · State
- Inline fields: Search · Sort As listed By name
- Buttons: New request · All · New · Open · Send to payer · Export · Print list
- Status labels: New

### Authorisation tracking
- Heading: Authorisation tracking
- Roles: Insurance officer
- Table columns: Request · Answer due · Approved limit (XAF) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Follow a request · All · In progress · Open · Chase the payer · Export · Print list
- Status labels: In progress

### Claim preparation
- Heading: Claim preparation
- Roles: Insurance officer, Hospital director
- Table columns: Patient record · Payer · Encounter · State
- Inline fields: Search · Sort As listed By name
- Buttons: New claim · All · New · Open · Check the claim · Export · Print list
- Status labels: New

### Submission and answers
- Heading: Submission and answers
- Roles: Insurance officer
- Table columns: Claim · Version · Sent on · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a submission · All · Sent · Open · Paid in full · Export · Print list
- Status labels: Sent

### Appeals and settlement
- Heading: Appeals and settlement
- Roles: Insurance officer, Hospital director
- Table columns: Claim · Refused items · Grounds · State
- Inline fields: Search · Sort As listed By name
- Buttons: New appeal · All · New · Open · Send appeal · Export · Print list
- Status labels: New

### Reports
- Heading: Reports
- Roles: Insurance officer, Hospital director, Doctor, Referral coordinator, Transport dispatcher, Ambulance crew
- Sections: Payers and plans · Eligibility · Authorisation requests · Authorisation tracking · Claim preparation · Submission and answers · Appeals and settlement · Referral preparation · Referral worklist · Acceptance · Follow-up and closure · Transition handover · Transport requests · Dispatch board · Dispatch assignment · Trips and handover · Delays and exceptions · Fleet · Vehicle checks
- Buttons: Register

### Settings
- Heading: Settings
- Roles: Insurance officer, Hospital director
- Tabs: Insurance · Referrals and transport
- Sections: Insurance · Referrals and transport
- Inline fields: Chase a payer after · A second person approves claims · Reason · Urgent referral answered within · Vehicle check needed before dispatch
- Buttons: Discard · Send for approval

### Notifications
- Heading: Notifications
- Roles: Insurance officer, Hospital director, Doctor, Referral coordinator, Transport dispatcher, Ambulance crew
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Insurance officer, Hospital director, Doctor, Referral coordinator, Transport dispatcher, Ambulance crew
- Sections: Common tasks

### My work › CNPS
- Heading: CNPS
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Payers and plans · Suspend · Correct details · Print · Attach
- Status labels: Active

### My work › Payers and plans
- Heading: Payers and plans
- Roles: Insurance officer
- Table columns: Payer · Plan · Covers · State
- Inline fields: Search · Sort As listed By name
- Buttons: New payer or plan · All · Active · Open · Suspend · Export · Print list
- Status labels: Active

### My work › Eligibility
- Heading: Eligibility
- Roles: Insurance officer
- Table columns: Patient record · Payer · Policy number · State
- Inline fields: Search · Sort As listed By name
- Buttons: Check eligibility · All · New · Open · Record covered · Export · Print list
- Status labels: New

### My work › Authorisation requests
- Heading: Authorisation requests
- Roles: Insurance officer, Doctor
- Table columns: Patient record · Payer · Services asked · State
- Inline fields: Search · Sort As listed By name
- Buttons: New request · All · New · Open · Send to payer · Export · Print list
- Status labels: New

### Payers and plans › CNPS
- Heading: CNPS
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Payers and plans · Suspend · Correct details · Print · Attach
- Status labels: Active

### Eligibility › PP-#
- Heading: PP-001877
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Eligibility · Record covered · Record not covered · Correct details · Print · Attach
- Status labels: New

### Authorisation requests › PP-#
- Heading: PP-004518
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Authorisation requests · Send to payer · Correct details · Print · Attach
- Status labels: New

### Authorisation tracking › PA-#
- Heading: PA-0001
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Authorisation tracking · Chase the payer · Record the answer · Correct details · Print · Attach
- Status labels: In progress

### Claim preparation › PP-#
- Heading: PP-001877
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Claim preparation · Check the claim · Correct details · Print · Attach
- Status labels: New

### Submission and answers › CLM-#
- Heading: CLM-0001
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Submission and answers · Paid in full · Partly paid or refused · Correct details · Print · Attach
- Status labels: Sent

### Appeals and settlement › CLM-#
- Heading: CLM-0001
- Roles: Insurance officer
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Appeals and settlement · Send appeal · Correct details · Print · Attach
- Status labels: New

### My work › Claim preparation
- Heading: Claim preparation
- Roles: Hospital director
- Table columns: Patient record · Payer · Encounter · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list
- Status labels: New

### My work › Appeals and settlement
- Heading: Appeals and settlement
- Roles: Hospital director
- Table columns: Claim · Refused items · Grounds · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list
- Status labels: New

### Referral preparation
- Heading: Referral preparation
- Roles: Doctor, Referral coordinator
- Table columns: Patient record · To · Reason · State
- Inline fields: Search · Sort As listed By name
- Buttons: Prepare a referral · All · New · Open · Sign the referral · Export · Print list
- Status labels: New

### Referral worklist
- Heading: Referral worklist
- Roles: Doctor, Referral coordinator
- Table columns: Patient record · Direction · Other hospital · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a referral · All · New · Open · Take charge · Export · Print list
- Status labels: New

### Acceptance
- Heading: Acceptance
- Roles: Doctor, Referral coordinator
- Table columns: Referral · Receiving person · Bed or slot · State
- Inline fields: Search · Sort As listed By name
- Buttons: Review a referral · All · Waiting for a second person · Open · Accept · Export · Print list
- Status labels: Waiting for a second person

### Follow-up and closure
- Heading: Follow-up and closure
- Roles: Doctor, Referral coordinator
- Table columns: Referral · Attended · Advice returned · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Open · Record news · Export · Print list · New follow-up
- Status labels: Open

### My work › Referral preparation
- Heading: Referral preparation
- Roles: Doctor
- Table columns: Patient record · To · Reason · State
- Inline fields: Search · Sort As listed By name
- Buttons: Prepare a referral · All · New · Open · Sign the referral · Export · Print list
- Status labels: New

### My work › Referral worklist
- Heading: Referral worklist
- Roles: Doctor, Referral coordinator
- Table columns: Patient record · Direction · Other hospital · State
- Inline fields: Search · Sort As listed By name
- Buttons: Record a referral · All · New · Open · Take charge · Export · Print list
- Status labels: New

### Referral preparation › PP-#
- Heading: PP-001877
- Roles: Doctor
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Referral preparation · Sign the referral · Patient refuses · Correct details · Print · Attach
- Status labels: New

### Referral worklist › PP-#
- Heading: PP-004518
- Roles: Doctor
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Referral worklist · Take charge · Correct details · Print · Attach
- Status labels: New

### Acceptance › RFL-#
- Heading: RFL-0001
- Roles: Doctor
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Acceptance · Accept · Refuse · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Follow-up and closure › RPR-#
- Heading: RPR-0001
- Roles: Doctor
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Follow-up and closure · Record news · Close · Print · Attach
- Status labels: Open

### Transition handover
- Heading: Transition handover
- Roles: Referral coordinator
- Table columns: Patient record · Transport · Clinical risks · State
- Inline fields: Search · Sort As listed By name
- Buttons: New handover · All · New · Open · Patient leaves · Export · Print list
- Status labels: New

### Transport requests
- Heading: Transport requests
- Roles: Referral coordinator, Transport dispatcher
- Table columns: Patient record · Pickup · Destination · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for transport · All · New · Open · Cancel · Export · Print list · Accept
- Status labels: New

### My work › Acceptance
- Heading: Acceptance
- Roles: Referral coordinator
- Table columns: Referral · Receiving person · Bed or slot · State
- Inline fields: Search · Sort As listed By name
- Buttons: Review a referral · All · Waiting for a second person · Open · Accept · Export · Print list
- Status labels: Waiting for a second person

### Transition handover › PP-#
- Heading: PP-001877
- Roles: Referral coordinator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Transition handover · Patient leaves · Correct details · Print · Attach
- Status labels: New

### Transport requests › PP-#
- Heading: PP-001877
- Roles: Referral coordinator
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Transport requests · Cancel · Correct details · Print · Attach
- Status labels: New

### Dispatch board
- Heading: Dispatch board
- Roles: Transport dispatcher, Ambulance crew
- Table columns: Vehicle · Crew · Last position · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Open · Mark busy · Export · Print list
- Status labels: Accepted

### Dispatch assignment
- Heading: Dispatch assignment
- Roles: Transport dispatcher
- Table columns: Request · Vehicle · Crew · State
- Inline fields: Search · Sort As listed By name
- Buttons: New assignment · All · New · Open · Equipment checked · Export · Print list
- Status labels: New

### Trips and handover
- Heading: Trips and handover
- Roles: Transport dispatcher, Ambulance crew
- Table columns: Assignment · Departure · Arrival · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a trip · All · Sent · Open · Export · Print list · Add an event
- Status labels: Sent

### Delays and exceptions
- Heading: Delays and exceptions
- Roles: Transport dispatcher, Ambulance crew
- Table columns: Trip or vehicle · What happened · Delay (minutes) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report · All · Open · Escalate · Export · Print list
- Status labels: Open

### Fleet
- Heading: Fleet
- Roles: Transport dispatcher
- Table columns: Registration · Type · Insurance until · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a vehicle · All · Accepted · Open · Send for service · Export · Print list
- Status labels: Accepted

### My work › Dispatch board
- Heading: Dispatch board
- Roles: Transport dispatcher
- Table columns: Vehicle · Crew · Last position · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Accepted · Open · Mark busy · Export · Print list
- Status labels: Accepted

### My work › Transport requests
- Heading: Transport requests
- Roles: Transport dispatcher
- Table columns: Patient record · Pickup · Destination · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for transport · All · New · Open · Accept · Export · Print list
- Status labels: New

### My work › Dispatch assignment
- Heading: Dispatch assignment
- Roles: Transport dispatcher
- Table columns: Request · Vehicle · Crew · State
- Inline fields: Search · Sort As listed By name
- Buttons: New assignment · All · New · Open · Equipment checked · Export · Print list
- Status labels: New

### Dispatch board › AMB-#
- Heading: AMB-1
- Roles: Transport dispatcher
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Dispatch board · Mark busy · Out of service · Print · Attach
- Status labels: Accepted

### Dispatch assignment › TRQ-#
- Heading: TRQ-0001
- Roles: Transport dispatcher
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Dispatch assignment · Equipment checked · Correct details · Print · Attach
- Status labels: New

### Trips and handover › ASN-#
- Heading: ASN-0001
- Roles: Transport dispatcher
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Trips and handover · Correct details · Print · Attach
- Status labels: Sent

### Delays and exceptions › AMB-#
- Heading: AMB-1
- Roles: Transport dispatcher
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Delays and exceptions · Escalate · Resolve · Correct details · Print · Attach
- Status labels: Open

### Fleet › LT-#AA
- Heading: LT-221-AA
- Roles: Transport dispatcher
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Fleet · Send for service · Correct details · Print · Attach
- Status labels: Accepted

### Vehicle checks
- Heading: Vehicle checks
- Roles: Ambulance crew
- Table columns: Vehicle · Fuel · Oxygen · State
- Inline fields: Search · Sort As listed By name
- Buttons: New check · All · New · Open · Sign the check · Export · Print list
- Status labels: New

### My work › Trips and handover
- Heading: Trips and handover
- Roles: Ambulance crew
- Table columns: Assignment · Departure · Arrival · State
- Inline fields: Search · Sort As listed By name
- Buttons: Start a trip · All · Sent · Open · Add an event · Export · Print list
- Status labels: Sent

### My work › Delays and exceptions
- Heading: Delays and exceptions
- Roles: Ambulance crew
- Table columns: Trip or vehicle · What happened · Delay (minutes) · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report · All · Open · Escalate · Export · Print list
- Status labels: Open

### Vehicle checks › AMB-#
- Heading: AMB-1
- Roles: Ambulance crew
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Vehicle checks · Sign the check · Report a fault · Correct details · Print · Attach
- Status labels: New

## Forms

### New payer or plan
Opened from: Payers and plans › New payer or plan. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Payer | text | yes |  |
| Plan | text | yes |  |
| Covers | textarea | yes |  |
| Patient share (%) | number | yes |  |
| Exclusions | textarea |  |  |

### Suspend
Opened from: Payers and plans › Suspend. Submit button: Suspend

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Check eligibility
Opened from: Eligibility › Check eligibility. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Payer | text | yes |  |
| Policy number | text | yes |  |
| Beneficiary | text | yes |  |
| Valid from | date | yes |  |
| Valid to | date | yes |  |

### Record covered
Opened from: Eligibility › Record covered. Submit button: Record covered

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New request
Opened from: Authorisation requests › New request. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Payer | text | yes |  |
| Services asked | textarea | yes |  |
| Clinical reason | textarea | yes |  |
| Estimate (XAF) | number | yes |  |
| Wanted date | date | yes |  |

### Send to payer
Opened from: Authorisation requests › Send to payer. Submit button: Send to payer

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Follow a request
Opened from: Authorisation tracking › Follow a request. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Request | text | yes |  |
| Answer due | date | yes |  |
| Approved limit (XAF) | number |  |  |
| Valid until | date |  |  |

### Chase the payer
Opened from: Authorisation tracking › Chase the payer. Submit button: Chase the payer

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New claim
Opened from: Claim preparation › New claim. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Payer | text | yes |  |
| Encounter | text | yes |  |
| Diagnosis code | text | yes |  |
| Itemised charges | textarea | yes |  |
| Total (XAF) | number | yes |  |
| Authorisation reference | text |  |  |

### Check the claim
Opened from: Claim preparation › Check the claim. Submit button: Check the claim

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Record a submission
Opened from: Submission and answers › Record a submission. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Claim | text | yes |  |
| Version | number | yes |  |
| Sent on | date | yes |  |
| Payer answer | textarea |  |  |
| Paid (XAF) | number |  |  |

### Paid in full
Opened from: Submission and answers › Paid in full. Submit button: Paid in full

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New appeal
Opened from: Appeals and settlement › New appeal. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Claim | text | yes |  |
| Refused items | textarea | yes |  |
| Grounds | textarea | yes |  |
| Amount claimed (XAF) | number | yes |  |

### Send appeal
Opened from: Appeals and settlement › Send appeal. Submit button: Send appeal

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Correct details
Opened from: My work › Next item › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Payer | text | yes |  |
| Plan | text | yes |  |
| Covers | textarea | yes |  |
| Patient share (%) | number | yes |  |
| Exclusions | textarea |  |  |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Record not covered
Opened from: Eligibility › Open › Record not covered. Submit button: Record not covered

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Record the answer
Opened from: Authorisation tracking › Open › Record the answer. Submit button: Record the answer

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Partly paid or refused
Opened from: Submission and answers › Open › Partly paid or refused. Submit button: Partly paid or refused

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Prepare a referral
Opened from: Referral preparation › Prepare a referral. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| To | text | yes |  |
| Reason | textarea | yes |  |
| Clinical summary | textarea | yes |  |
| Current treatment | textarea | yes |  |
| Disclosure basis | select | yes | —; Patient consent; Emergency |

### Sign the referral
Opened from: Referral preparation › Sign the referral. Submit button: Sign the referral

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Record a referral
Opened from: Referral worklist › Record a referral. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Direction | select | yes | —; Outgoing; Incoming |
| Other hospital | text | yes |  |
| Urgency | select | yes | —; Routine; Urgent; Emergency |
| Answer by | date | yes |  |

### Review a referral
Opened from: Acceptance › Review a referral. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Referral | text | yes |  |
| Receiving person | text | yes |  |
| Bed or slot | text | yes |  |

### Accept
Opened from: Acceptance › Accept. Submit button: Accept

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Record news
Opened from: Follow-up and closure › Record news. Submit button: Record news

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Patient refuses
Opened from: Referral preparation › Open › Patient refuses. Submit button: Patient refuses

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Refuse
Opened from: Acceptance › Open › Refuse. Submit button: Refuse

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Close
Opened from: Follow-up and closure › Open › Close. Submit button: Close

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New handover
Opened from: Transition handover › New handover. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Transport | text | yes |  |
| Clinical risks | textarea | yes |  |
| Results still awaited | textarea |  |  |
| Receiver | text | yes |  |

### Patient leaves
Opened from: Transition handover › Patient leaves. Submit button: Patient leaves

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New follow-up
Opened from: Follow-up and closure › New follow-up. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Referral | text | yes |  |
| Attended | select | yes | —; Yes; No; Unknown |
| Advice returned | textarea |  |  |
| Open tasks | textarea |  |  |

### Ask for transport
Opened from: Transport requests › Ask for transport. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text |  |  |
| Pickup | text | yes |  |
| Destination | text | yes |  |
| Clinical needs | textarea | yes |  |
| Time wanted | time | yes |  |
| Requester | text | yes |  |

### Cancel
Opened from: Transport requests › Cancel. Submit button: Cancel

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New assignment
Opened from: Dispatch assignment › New assignment. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Request | text | yes |  |
| Vehicle | select | yes | —; AMB-1; AMB-2 |
| Crew | text | yes |  |
| Route | text | yes |  |
| Receiving site | text | yes |  |

### Equipment checked
Opened from: Dispatch assignment › Equipment checked. Submit button: Equipment checked

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Start a trip
Opened from: Trips and handover › Start a trip. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Assignment | text | yes |  |
| Departure | time | yes |  |
| Arrival | time |  |  |
| Events and care | textarea |  |  |
| Receiver | text |  |  |

### Report
Opened from: Delays and exceptions › Report. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Trip or vehicle | text | yes |  |
| What happened | textarea | yes |  |
| Delay (minutes) | number |  |  |

### Escalate
Opened from: Delays and exceptions › Escalate. Submit button: Escalate

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add a vehicle
Opened from: Fleet › Add a vehicle. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Registration | text | yes |  |
| Type | select | yes | —; Ambulance; Utility |
| Insurance until | date | yes |  |
| Next service | date | yes |  |

### Send for service
Opened from: Fleet › Send for service. Submit button: Send for service

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Out of service
Opened from: Dispatch board › Open › Out of service. Submit button: Out of service

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Resolve
Opened from: Delays and exceptions › Open › Resolve. Submit button: Resolve

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add an event
Opened from: Trips and handover › Add an event. Submit button: Add an event

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New check
Opened from: Vehicle checks › New check. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Vehicle | text | yes |  |
| Fuel | select | yes | —; Full; Half; Low |
| Oxygen | select | yes | —; Full; Low |
| Kit complete | select | yes | —; Yes; No |
| Faults | textarea |  |  |

### Sign the check
Opened from: Vehicle checks › Sign the check. Submit button: Sign the check

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Report a fault
Opened from: Vehicle checks › Open › Report a fault. Submit button: Report a fault

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Payers and plans › Print list): Print, Close
- Take charge (from Referral worklist › Take charge): Close, Take charge
- Mark busy (from Dispatch board › Mark busy): Close, Mark busy
- Accept (from Transport requests › Accept): Close, Accept

## Items drawn

6 roles, 57 screens, 46 forms, 4 documents and dialogs.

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
- [ ] Payers and plans
- [ ] Eligibility
- [ ] Authorisation requests
- [ ] Authorisation tracking
- [ ] Claim preparation
- [ ] Submission and answers
- [ ] Appeals and settlement
- [ ] Reports
- [ ] Settings
- [ ] Notifications
- [ ] Help
- [ ] My work › CNPS
- [ ] My work › Payers and plans
- [ ] My work › Eligibility
- [ ] My work › Authorisation requests
- [ ] Payers and plans › CNPS
- [ ] Eligibility › PP-#
- [ ] Authorisation requests › PP-#
- [ ] Authorisation tracking › PA-#
- [ ] Claim preparation › PP-#
- [ ] Submission and answers › CLM-#
- [ ] Appeals and settlement › CLM-#
- [ ] My work › Claim preparation
- [ ] My work › Appeals and settlement
- [ ] Referral preparation
- [ ] Referral worklist
- [ ] Acceptance
- [ ] Follow-up and closure
- [ ] My work › Referral preparation
- [ ] My work › Referral worklist
- [ ] Referral preparation › PP-#
- [ ] Referral worklist › PP-#
- [ ] Acceptance › RFL-#
- [ ] Follow-up and closure › RPR-#
- [ ] Transition handover
- [ ] Transport requests
- [ ] My work › Acceptance
- [ ] Transition handover › PP-#
- [ ] Transport requests › PP-#
- [ ] Dispatch board
- [ ] Dispatch assignment
- [ ] Trips and handover
- [ ] Delays and exceptions
- [ ] Fleet
- [ ] My work › Dispatch board
- [ ] My work › Transport requests
- [ ] My work › Dispatch assignment
- [ ] Dispatch board › AMB-#
- [ ] Dispatch assignment › TRQ-#
- [ ] Trips and handover › ASN-#
- [ ] Delays and exceptions › AMB-#
- [ ] Fleet › LT-#AA
- [ ] Vehicle checks
- [ ] My work › Trips and handover
- [ ] My work › Delays and exceptions
- [ ] Vehicle checks › AMB-#

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] New payer or plan
- [ ] Suspend
- [ ] Check eligibility
- [ ] Record covered
- [ ] New request
- [ ] Send to payer
- [ ] Follow a request
- [ ] Chase the payer
- [ ] New claim
- [ ] Check the claim
- [ ] Record a submission
- [ ] Paid in full
- [ ] New appeal
- [ ] Send appeal
- [ ] Correct details
- [ ] Attach a file
- [ ] Record not covered
- [ ] Record the answer
- [ ] Partly paid or refused
- [ ] Prepare a referral
- [ ] Sign the referral
- [ ] Record a referral
- [ ] Review a referral
- [ ] Accept
- [ ] Record news
- [ ] Patient refuses
- [ ] Refuse
- [ ] Close
- [ ] New handover
- [ ] Patient leaves
- [ ] New follow-up
- [ ] Ask for transport
- [ ] Cancel
- [ ] New assignment
- [ ] Equipment checked
- [ ] Start a trip
- [ ] Report
- [ ] Escalate
- [ ] Add a vehicle
- [ ] Send for service
- [ ] Out of service
- [ ] Resolve
- [ ] Add an event
- [ ] New check
- [ ] Sign the check
- [ ] Report a fault

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Take charge
- [ ] Mark busy
- [ ] Accept

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.

## Added 17/12 (gaps found against the app's actions)
- [ ] Trip costs (dispatcher, crew, director): add, approve by another person.
- [ ] Referral follow-up: Escalate and Answered steps.
