# Integrator pack: 14-wards-maternity

Source of truth: `14-wards-maternity.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `14-wards-maternity.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `14-wards-maternity.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, alert-triangle, arrow-back-up, arrow-right, arrow-up-circle, arrows-exchange, baby-carriage, ban, bed, bell, book, chart-bar, check, checks, circle-check, clipboard-heart, clock, door-exit, download, droplet, edit, eye, flask, folder, heart, heart-rate-monitor, heartbeat, help-circle, history, home, layout-dashboard, lock, menu-2, notebook, notes, package, paperclip, pencil, pill, player-play, plus, printer, refresh, report-medical, scalpel, search, settings, shield-check, sparkles, user-check, user-plus, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Ward nurse | My work, Inpatients, Admissions, Bed board, Transfers, Ward handover, Stock requests, Tests, imaging and blood, Notifications (1), Help |
| Ward manager | My work, Inpatients, Admissions, Bed board, Nurse assignments, Transfers, Discharges, Ward handover, Stock requests, Registers and reports, Ward settings, Tests, imaging and blood, Newborn records, Notifications (2), Help |
| Ward doctor | My work, Inpatients, Admissions, Bed board, Transfers, Discharges, Antenatal care, Labour ward, Births and newborns, Registers and reports, Ward settings, Tests, imaging and blood, Notifications (2), Help |
| Midwife | My work, Inpatients, Antenatal care, Labour ward, Births and newborns, Admissions, Bed board, Ward handover, Stock requests, Registers and reports, Tests, imaging and blood, Newborn records, Notifications (1), Help |
| Admissions clerk | My work, Admissions, Bed board, Inpatients, Registers and reports, Newborn records, Notifications (1), Help |

## Screens

### My work
- Heading: My work
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk
- Sections: Patients on the ward · Beds used by ward · Needs attention · In labour · Waiting for a bed
- Table columns: Bed · Patient · Reason · Alerts · State · Woman · Since · Dilation · Fetal heart · Ward asked
- Buttons: Next patient · Bed board · Admissions · On the wards · Free beds · Waiting for a bed · Open · Discharges to authorise · Labour ward · Antenatal clinic · In labour · Give a bed
- Status labels: Fever · Low oxygen · On the ward · No observations · Discharge to authorise · In labour

### Inpatients
- Heading: Inpatients
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk
- Table columns: Bed · Patient · Alerts · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Export · Print list
- Status labels: Fever · Low oxygen · On the ward · No observations · Discharge to authorise

### Admissions
- Heading: Admissions
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk
- Sections: Waiting for a bed
- Table columns: Patient · Ward asked · Reason · Ward and bed · Since · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Give a bed · All · On the ward · Discharge to authorise · Waiting for a bed · Export · Print list · Request an admission
- Status labels: On the ward · Discharge to authorise · Waiting for a bed

### Bed board
- Heading: Bed board
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk
- Sections: Medicine · Surgery · Paediatrics · Maternity
- Buttons: MED-1 · isolation Free · MED-2 Occupied Emmanuel Fon · MED-3 Occupied Rosine Kamga · MED-4 Free · MED-5 Free · MED-6 To clean · SUR-1 · isolation Free · SUR-2 Occupied Alain Mvondo · SUR-3 Free · SUR-4 Free · SUR-5 Free · SUR-6 To clean · PAE-1 · isolation Free · PAE-2 Free · PAE-3 Free · PAE-4 Free · PAE-5 Free · PAE-6 To clean · MAT-1 · isolation Free · MAT-2 Occupied Grace Amougou · MAT-3 Free · MAT-4 Free · MAT-5 Free · MAT-6 To clean · Add a bed · MED-6 Free · SUR-6 Free · PAE-6 Free · MAT-6 Free

### Transfers
- Heading: Transfers
- Roles: Ward nurse, Ward manager, Ward doctor

### Ward handover
- Heading: Ward handover
- Roles: Ward nurse, Ward manager, Midwife
- Table columns: Ward · From · State
- Buttons: Write handover · Open
- Status labels: Waiting · Accepted

### Stock requests
- Heading: Stock requests
- Roles: Ward nurse, Ward manager, Midwife
- Table columns: Reference · Ward · State
- Buttons: New request · Open

### Tests, imaging and blood
- Heading: Tests, imaging and blood
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife
- Table columns: Patient record · Kind · What is asked · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list · New order · Send
- Status labels: New

### Notifications
- Heading: Notifications
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: New · Urgent

### Help
- Heading: Help
- Roles: Ward nurse, Ward manager, Ward doctor, Midwife, Admissions clerk
- Sections: Common tasks

### My work › Emmanuel Fon
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Next action · Admission · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Escalate · Report a death · Change precautions and diet · Acknowledge · Record action
- Status labels: On the ward · Fever · Low oxygen · Not acknowledged · Sent to the on-duty team

### My work › Bed board
- Heading: Bed board
- Roles: Ward nurse
- Sections: Medicine · Surgery · Paediatrics · Maternity
- Buttons: MED-1 · isolation Free · MED-2 Occupied Emmanuel Fon · MED-3 Occupied Rosine Kamga · MED-4 Free · MED-5 Free · MED-6 To clean · SUR-1 · isolation Free · SUR-2 Occupied Alain Mvondo · SUR-3 Free · SUR-4 Free · SUR-5 Free · SUR-6 To clean · PAE-1 · isolation Free · PAE-2 Free · PAE-3 Free · PAE-4 Free · PAE-5 Free · PAE-6 To clean · MAT-1 · isolation Free · MAT-2 Occupied Grace Amougou · MAT-3 Free · MAT-4 Free · MAT-5 Free · MAT-6 To clean

### My work › Admissions
- Heading: Admissions
- Roles: Ward nurse
- Sections: Waiting for a bed
- Table columns: Patient · Ward asked · Reason · Ward and bed · Since · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Give a bed · All · On the ward · Discharge to authorise · Waiting for a bed · Export · Print list
- Status labels: On the ward · Discharge to authorise · Waiting for a bed

### My work › Inpatients
- Heading: Inpatients
- Roles: Ward nurse
- Table columns: Bed · Patient · Alerts · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Export · Print list
- Status labels: Fever · Low oxygen · On the ward · No observations · Discharge to authorise

### My work › Emmanuel Fon (2)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: History · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### Inpatients › Emmanuel Fon
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: History · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### Admissions › Yannick Djomo
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: History
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Bed board › Bed MED-#
- Heading: Bed MED-1
- Roles: Ward nurse
- Sections: Patient · History
- Buttons: Bed board · Take out of use · Open patient · Cleaned and ready
- Status labels: Free · Occupied · To clean

### Ward handover › Handover Medicine
- Heading: Handover Medicine
- Roles: Ward nurse
- Sections: Message · Patients on this ward
- Table columns: Bed · Patient · Reason · Alerts · State
- Buttons: Ward handover · Accept · Print · Open
- Status labels: Fever · Low oxygen · On the ward · No observations

### Stock requests › REQ-#
- Heading: REQ-0450
- Roles: Ward nurse
- Sections: Items · History
- Table columns: Item · Asked · Received
- Buttons: Stock requests · Cancel · Print
- Status labels: Submitted

### Tests, imaging and blood › PP-#
- Heading: PP-001877
- Roles: Ward nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Tests, imaging and blood · Print · Attach
- Status labels: New

### My work › Emmanuel Fon (3)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Observations · Temperature · Vital sign alerts
- Table columns: Time · Pressure · Pulse · Breathing · °C · SpO2 · By · Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record observations · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### My work › Emmanuel Fon (4)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Medicines · Vital sign alerts
- Table columns: Medicine · Dose · How often · Given · Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Give · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### My work › Emmanuel Fon (5)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Care plan · Tasks · Vital sign alerts
- Table columns: Need · Goal · Actions · Review · Task · Due · Result · Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Add to the plan · Review · New task · Record · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · To do · Sent to the on-duty team

### My work › Emmanuel Fon (6)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Ward rounds and notes · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Add a note · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### My work › Emmanuel Fon (7)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Fluid balance · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Add fluid · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### My work › Emmanuel Fon (8)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Transfer · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Request a transfer · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### My work › Emmanuel Fon (9)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Discharge plan · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### My work › Emmanuel Fon (10)
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Print for this patient · Attached files · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Wristband · Admission sheet · Observation chart · Medicine chart · Care plan · Attach file · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### Admissions › Inpatients
- Heading: Inpatients
- Roles: Ward nurse
- Table columns: Bed · Patient · Alerts · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Export · Print list
- Status labels: Fever · Low oxygen · On the ward · No observations · Discharge to authorise

### Admissions › Yannick Djomo (2)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Next action · Admission
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Give a bed
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (3)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Observations
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (4)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Print for this patient · Attached files
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Wristband · Admission sheet
- Status labels: Waiting for a bed · No observations

### Bed board › Emmanuel Fon
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: History · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate · Acknowledge
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team · Discharge to authorise · No observations · Not acknowledged

### Ward handover › Emmanuel Fon
- Heading: Emmanuel Fon
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: History · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: On the ward · Fever · Low oxygen · Sent to the on-duty team

### Admissions › Yannick Djomo (5)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Medicines
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (6)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Care plan · Tasks
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (7)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Ward rounds and notes
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (8)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Fluid balance
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (9)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Transfer
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Admissions › Yannick Djomo (10)
- Heading: Yannick Djomo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Discharge plan
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Status labels: Waiting for a bed · No observations

### Bed board › Inpatients
- Heading: Inpatients
- Roles: Ward nurse
- Table columns: Bed · Patient · Alerts · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Export · Print list
- Status labels: Fever · Low oxygen · On the ward · No observations · Discharge to authorise

### Bed board › Alain Mvondo
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Next action · Admission · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Escalate · Report a death · Change precautions and diet · Record action
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (2)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Observations · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record observations · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (3)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Medicines · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (4)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Care plan · Tasks · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Add to the plan · New task · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (5)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Ward rounds and notes · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Add a note · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (6)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Fluid balance · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Add fluid · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (7)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Transfer · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Request a transfer · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (8)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Discharge plan · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Bed board › Alain Mvondo (9)
- Heading: Alain Mvondo
- Roles: Ward nurse
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Print for this patient · Attached files · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Wristband · Admission sheet · Attach file · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team · On the ward

### Nurse assignments
- Heading: Nurse assignments
- Roles: Ward manager
- Sections: Load per nurse
- Table columns: Bed · Patient · Nurse
- Inline fields: Search · Sort As listed By name
- Buttons: Assign · Export · Print list

### Discharges
- Heading: Discharges
- Roles: Ward manager, Ward doctor
- Sections: To authorise · Left
- Table columns: Bed · Patient · Reason · Alerts · State
- Buttons: Open
- Status labels: No observations · Discharge to authorise

### Registers and reports
- Heading: Registers and reports
- Roles: Ward manager, Ward doctor, Midwife, Admissions clerk
- Sections: Documents · By ward · Bed states · Admission states
- Buttons: Admission and discharge register · Birth register · Death register · Daily ward census

### Ward settings
- Heading: Ward settings
- Roles: Ward manager, Ward doctor
- Tabs: Rounds and observations · Warning limits · Beds and admissions · Safety rules
- Sections: Rounds and observations · Wards, beds and ward access · Task category rules · Safety rules
- Table columns: Staff · Ward · As · Category · Overdue after · Escalates after · Second nurse · Policy document · State
- Inline fields: Hours between nursing rounds · A task is late after · Reason
- Buttons: Discard · Send for approval · Add a ward · Add a bed · Give ward access · Remove access · Propose a rule · Retire · Activate · Reject
- Status labels: Active · Proposed · Waiting for a second person

### Newborn records
- Heading: Newborn records
- Roles: Ward manager, Midwife, Admissions clerk
- Table columns: Mother record · Birth date · Time · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list · Register a birth · Check mother and tag
- Status labels: New

### My work › Discharges
- Heading: Discharges
- Roles: Ward manager
- Sections: To authorise · Left
- Table columns: Bed · Patient · Reason · Alerts · State
- Buttons: Open
- Status labels: No observations · Discharge to authorise

### Discharges › Alain Mvondo
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: History · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Ward settings › Ward settings
- Heading: Ward settings
- Roles: Ward manager
- Tabs: Rounds and observations · Warning limits · Beds and admissions · Safety rules
- Sections: Beds and admissions · Wards, beds and ward access · Task category rules
- Table columns: Staff · Ward · As · Category · Overdue after · Escalates after · Second nurse · Policy document · State
- Inline fields: A bed is cleaned before it is used again · Warn when an infectious patient gets a normal bed · Wards · Reason
- Buttons: Remove Medicine · Remove Surgery · Remove Paediatrics · Remove Maternity · Discard · Send for approval · Add a ward · Add a bed · Give ward access · Remove access · Propose a rule · Retire
- Status labels: Active · Proposed · Waiting for a second person

### Ward settings › Ward settings (2)
- Heading: Ward settings
- Roles: Ward manager
- Tabs: Rounds and observations · Warning limits · Beds and admissions · Safety rules
- Sections: Safety rules · Wards, beds and ward access · Task category rules
- Table columns: Staff · Ward · As · Category · Overdue after · Escalates after · Second nurse · Policy document · State
- Inline fields: Reason
- Buttons: Discard · Send for approval · Add a ward · Add a bed · Give ward access · Remove access · Propose a rule · Retire
- Status labels: Active · Proposed · Waiting for a second person

### Newborn records › PP-#
- Heading: PP-003980
- Roles: Ward manager
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Newborn records · Print · Attach
- Status labels: New

### Discharges › Inpatients
- Heading: Inpatients
- Roles: Ward manager
- Table columns: Bed · Patient · Alerts · State
- Inline fields: Search · Sort As listed By name
- Buttons: Open · Export · Print list
- Status labels: Fever · Low oxygen · On the ward · No observations · Discharge to authorise

### Discharges › Alain Mvondo (2)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Next action · Admission · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Assign nurse · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (3)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Observations · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (4)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Care plan · Tasks · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · New task · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (5)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Ward rounds and notes · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (6)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Transfer · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Request a transfer · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (7)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Discharge plan · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Authorise discharge · Send back · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (8)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Print for this patient · Attached files · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Wristband · Admission sheet · Attach file · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Ward settings › Ward settings (3)
- Heading: Ward settings
- Roles: Ward manager
- Tabs: Rounds and observations · Warning limits · Beds and admissions · Safety rules
- Sections: Rounds and observations · Wards, beds and ward access · Task category rules
- Table columns: Staff · Ward · As · Category · Overdue after · Escalates after · Second nurse · Policy document · State
- Inline fields: Hours between nursing rounds · A task is late after · Reason
- Buttons: Discard · Send for approval · Add a ward · Add a bed · Give ward access · Remove access · Propose a rule · Retire
- Status labels: Active · Proposed · Waiting for a second person

### Ward settings › Ward settings (4)
- Heading: Ward settings
- Roles: Ward manager
- Tabs: Rounds and observations · Warning limits · Beds and admissions · Safety rules
- Sections: Warning limits · Wards, beds and ward access · Task category rules
- Table columns: Staff · Ward · As · Category · Overdue after · Escalates after · Second nurse · Policy document · State
- Inline fields: Fever from · Low oxygen below · Slow pulse below · Fast pulse above · Fast breathing above · Reason
- Buttons: Discard · Send for approval · Add a ward · Add a bed · Give ward access · Remove access · Propose a rule · Retire
- Status labels: Active · Proposed · Waiting for a second person

### Discharges › Alain Mvondo (9)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Medicines · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Discharges › Alain Mvondo (10)
- Heading: Alain Mvondo
- Roles: Ward manager
- Tabs: Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History
- Sections: Fluid balance · Vital sign alerts
- Table columns: Alert · Recorded · State
- Buttons: Inpatients · Summary · Observations · Medicines · Care plan and tasks · Rounds and notes · Fluids · Transfer · Discharge · Documents · History · Record action · Escalate
- Status labels: Discharge to authorise · No observations · Sent to the on-duty team

### Antenatal care
- Heading: Antenatal care
- Roles: Ward doctor, Midwife
- Table columns: Woman · G/P · Due date · Risk · Visits
- Inline fields: Search · Sort As listed By name
- Buttons: Register a pregnancy · Open · Export · Print list
- Status labels: Previous caesarean

### Labour ward
- Heading: Labour ward
- Roles: Ward doctor, Midwife
- Table columns: Woman · Since · Dilation · Fetal heart · State
- Buttons: Open
- Status labels: In labour

### Births and newborns
- Heading: Births and newborns
- Roles: Ward doctor, Midwife
- Buttons: Birth register

### Antenatal care › Grace Amougou
- Heading: Grace Amougou
- Roles: Ward doctor
- Sections: Background · Visits
- Table columns: Date · Weeks · Pressure · Weight · Fundal height · Fetal heart · Note · Next
- Buttons: Antenatal care · Open labour · Antenatal card · Change · Record a visit

### Labour ward › Grace Amougou
- Heading: Grace Amougou
- Roles: Ward doctor
- Sections: Partograph · Readings · History
- Table columns: Time · Dilation · Fetal heart · Contractions per 10 min · Pressure · Note
- Buttons: Labour ward · Add a reading · Record the birth · Call for caesarean · Partograph
- Status labels: In labour

### Antenatal care › Grace Amougou (2)
- Heading: Grace Amougou
- Roles: Ward doctor
- Sections: Partograph · Readings · History
- Table columns: Time · Dilation · Fetal heart · Contractions per 10 min · Pressure · Note
- Buttons: Labour ward · Add a reading · Record the birth · Call for caesarean · Partograph
- Status labels: In labour

### My work › Labour ward
- Heading: Labour ward
- Roles: Midwife
- Table columns: Woman · Since · Dilation · Fetal heart · State
- Buttons: Open
- Status labels: In labour

### My work › Antenatal care
- Heading: Antenatal care
- Roles: Midwife
- Table columns: Woman · G/P · Due date · Risk · Visits
- Inline fields: Search · Sort As listed By name
- Buttons: Register a pregnancy · Open · Export · Print list
- Status labels: Previous caesarean

## Forms

### Give a bed
Opened from: Admissions › Give a bed. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Free bed | select | yes | —; PAE-1 · isolation; PAE-2; PAE-3; PAE-4; PAE-5 |
| Nurse | select | yes | —; Nurse Alice Tabi; Nurse Carl Ndong; Midwife Esther Ngwa |

### Ward handover
Opened from: Ward handover › Write handover. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward | select | yes | —; Medicine; Surgery; Paediatrics; Maternity |
| Risks, pending work and changes | textarea | yes |  |

### New stock request
Opened from: Stock requests › New request. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward | select | yes | —; Medicine; Surgery; Paediatrics; Maternity |
| Item | text | yes |  |
| Quantity | number | yes |  |
| Reason | textarea | yes |  |

### Action taken
Opened from: My work › Next patient › Record action. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What was done | textarea | yes |  |

### Take out of use
Opened from: Bed board › MED-1 · isolation Free › Take out of use. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Attach a file
Opened from: Tests, imaging and blood › Open › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Observations
Opened from: My work › Next patient › Observations › Record observations. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Blood pressure | text | yes |  |
| Pulse | number | yes |  |
| Breathing rate | number | yes |  |
| Temperature | number | yes |  |
| SpO2 % | number | yes |  |

### Record a dose
Opened from: My work › Next patient › Medicines › Give. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Result | select | yes | —; Given; Refused by patient; Not available; Held by doctor |
| Right patient, medicine, dose, route and time checked | checkbox |  |  |
| Note or reason | textarea |  |  |

### Care plan
Opened from: My work › Next patient › Care plan and tasks › Add to the plan. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Need | text | yes |  |
| Goal | text | yes |  |
| Actions and how often | textarea | yes |  |
| Review date | date | yes |  |

### Review the goal
Opened from: My work › Next patient › Care plan and tasks › Review. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Progress | select | yes | —; Goal met; Continue; Change the plan |
| Note | textarea | yes |  |

### New task
Opened from: My work › Next patient › Care plan and tasks › New task. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Task | text | yes |  |
| Due | time | yes |  |

### Task result
Opened from: My work › Next patient › Care plan and tasks › Record. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Outcome | select | yes | —; Done; Not done |
| Result or reason | textarea | yes |  |

### Note
Opened from: My work › Next patient › Rounds and notes › Add a note. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Findings and plan | textarea | yes |  |

### Fluid
Opened from: My work › Next patient › Fluids › Add fluid. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Way | select | yes | —; In; Out |
| What | text | yes |  |
| mL | number | yes |  |

### Request a transfer
Opened from: My work › Next patient › Transfer › Request a transfer. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| To bed | select | yes | —; Medicine · MED-1; Medicine · MED-4; Medicine · MED-5; Medicine · MED-6; Surgery · SUR-1; Surgery · SUR-3; Surgery · SUR-4; Surgery · SUR-5; Surgery · SUR-6; Paediatrics · PAE-1; Paediatrics · PAE-2; Paediatrics · PAE-3; Paediatrics · PAE-4; Paediatrics · PAE-5; Paediatrics · PAE-6; Maternity · MAT-1; Maternity · MAT-3; Maternity · MAT-4; Maternity · MAT-5; Maternity · MAT-6 |
| Handover: condition, risks, what is pending | textarea | yes |  |

### Attach file
Opened from: My work › Next patient › Documents › Attach file. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Escalate
Opened from: My work › Open › Summary › Escalate. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What worries you | textarea | yes |  |

### Record a death
Opened from: My work › Open › Summary › Report a death. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Time of death | time | yes |  |
| Cause as certified by the doctor | textarea | yes |  |

### Precautions and diet
Opened from: My work › Open › Summary › Change precautions and diet. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Precautions | select | yes | —; None; Contact; Droplet; Airborne |
| Diet | text |  |  |
| Resuscitation status | select | yes | —; Full treatment; Limited treatment (doctor’s order) |
| Allergies | text |  |  |

### Add a bed
Opened from: Bed board › Add a bed. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward | select | yes | —; Medicine; Surgery; Paediatrics; Maternity |
| Isolation bed | checkbox |  |  |

### Assign nurse
Opened from: Nurse assignments › Assign. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Nurse | select | yes | —; Nurse Alice Tabi; Nurse Carl Ndong; Midwife Esther Ngwa |

### Add a ward
Opened from: Ward settings › Add a ward. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward name | text | yes |  |
| Floor and wing | text | yes |  |

### Give ward access
Opened from: Ward settings › Give ward access. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Staff member | text | yes |  |
| Ward | text | yes |  |
| As | select | yes | —; Ward nurse; Ward doctor; Midwife |

### Remove ward access
Opened from: Ward settings › Remove access. Submit button: Remove

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Propose a rule
Opened from: Ward settings › Propose a rule. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| Category code | text | yes |  |
| Minutes before overdue | number | yes |  |
| Critical task (escalates) | checkbox |  |  |
| Minutes overdue before escalation | number |  |  |
| A second nurse must verify | checkbox |  |  |
| Hospital policy document | text | yes |  |

### Send back
Opened from: Discharges › Open › Discharge › Send back. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| What is missing | textarea | yes |  |

### Request an admission
Opened from: Admissions › Request an admission. Submit button: Send request

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient name | text | yes |  |
| Record number | text | yes |  |
| Sex | select | yes | —; Male; Female |
| Age | number | yes |  |
| Ward | select | yes | —; Medicine; Surgery; Paediatrics; Maternity |
| Doctor | select | yes | —; Dr Carine Ewane; Dr Paul Manga; Dr Sandrine Eto |
| Reason | textarea | yes |  |

### Register a pregnancy
Opened from: Antenatal care › Register a pregnancy. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Record number | text | yes |  |
| Age | number | yes |  |
| Pregnancies (gravida) | number | yes |  |
| Births (para) | number | yes |  |
| Due date | date | yes |  |
| Blood group | select | yes | —; O+; O-; A+; A-; B+; B-; AB+; AB-; Not yet known |

### New order
Opened from: Tests, imaging and blood › New order. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Kind | select | yes | —; Laboratory test; Imaging; Blood |
| What is asked | textarea | yes |  |
| Urgency | select | yes | —; Routine; Urgent |
| Result | textarea |  |  |

### Send
Opened from: Tests, imaging and blood › Send. Submit button: Send

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Background
Opened from: Antenatal care › Open › Change. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Risk | text |  |  |
| HIV | select | yes | —; Negative (sample); Positive (sample); Not tested |

### Antenatal visit
Opened from: Antenatal care › Open › Record a visit. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Weeks | number | yes |  |
| Blood pressure | text | yes |  |
| Weight (kg) | number | yes |  |
| Fundal height (cm) | number | yes |  |
| Fetal heart rate | number | yes |  |
| Note and advice | textarea | yes |  |
| Next visit | date | yes |  |

### Labour reading
Opened from: Labour ward › Open › Add a reading. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Time | time | yes |  |
| Dilation (cm, 0 to 10) | number | yes |  |
| Fetal heart rate | number | yes |  |
| Contractions in 10 minutes | number | yes |  |
| Blood pressure | text | yes |  |
| Note | textarea |  |  |

### Record the birth
Opened from: Labour ward › Open › Record the birth. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Time of birth | time | yes |  |
| How | select | yes | —; Vaginal; Vacuum; Caesarean |
| Outcome | select | yes | —; Live birth; Stillbirth |
| Sex of the baby | select | yes | —; Male; Female |
| Weight (g) | number | yes |  |
| Apgar 1 min | number | yes |  |
| Apgar 5 min | number | yes |  |
| Blood loss (mL) | number | yes |  |
| Placenta complete | select | yes | —; Yes; No |
| Perineum | select | yes | —; Intact; Tear repaired; Episiotomy |

### Call for caesarean
Opened from: Labour ward › Open › Call for caesarean. Submit button: Send to theatre

| Field | Type | Required | Choices |
|---|---|---|---|
| Indication | textarea | yes |  |

### Register a birth
Opened from: Newborn records › Register a birth. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Mother record | text | yes |  |
| Birth date | date | yes |  |
| Time | time | yes |  |
| Sex | select | yes | —; Male; Female |
| Weight (g) | number | yes |  |
| Baby name | text |  |  |
| Baby record number | text |  |  |

### Check mother and tag
Opened from: Newborn records › Check mother and tag. Submit button: Check mother and tag

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Inpatients › Print list): Print, Close
- Retire the rule (from Ward settings › Retire): Close, Retire
- Authorise discharge (from Discharges › Open › Discharge › Authorise discharge): Close, Authorise

## Items drawn

5 roles, 81 screens, 37 forms, 3 documents and dialogs.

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
- [ ] Inpatients
- [ ] Admissions
- [ ] Bed board
- [ ] Transfers
- [ ] Ward handover
- [ ] Stock requests
- [ ] Tests, imaging and blood
- [ ] Notifications
- [ ] Help
- [ ] My work › Emmanuel Fon
- [ ] My work › Bed board
- [ ] My work › Admissions
- [ ] My work › Inpatients
- [ ] My work › Emmanuel Fon (2)
- [ ] Inpatients › Emmanuel Fon
- [ ] Admissions › Yannick Djomo
- [ ] Bed board › Bed MED-#
- [ ] Ward handover › Handover Medicine
- [ ] Stock requests › REQ-#
- [ ] Tests, imaging and blood › PP-#
- [ ] My work › Emmanuel Fon (3)
- [ ] My work › Emmanuel Fon (4)
- [ ] My work › Emmanuel Fon (5)
- [ ] My work › Emmanuel Fon (6)
- [ ] My work › Emmanuel Fon (7)
- [ ] My work › Emmanuel Fon (8)
- [ ] My work › Emmanuel Fon (9)
- [ ] My work › Emmanuel Fon (10)
- [ ] Admissions › Inpatients
- [ ] Admissions › Yannick Djomo (2)
- [ ] Admissions › Yannick Djomo (3)
- [ ] Admissions › Yannick Djomo (4)
- [ ] Bed board › Emmanuel Fon
- [ ] Ward handover › Emmanuel Fon
- [ ] Admissions › Yannick Djomo (5)
- [ ] Admissions › Yannick Djomo (6)
- [ ] Admissions › Yannick Djomo (7)
- [ ] Admissions › Yannick Djomo (8)
- [ ] Admissions › Yannick Djomo (9)
- [ ] Admissions › Yannick Djomo (10)
- [ ] Bed board › Inpatients
- [ ] Bed board › Alain Mvondo
- [ ] Bed board › Alain Mvondo (2)
- [ ] Bed board › Alain Mvondo (3)
- [ ] Bed board › Alain Mvondo (4)
- [ ] Bed board › Alain Mvondo (5)
- [ ] Bed board › Alain Mvondo (6)
- [ ] Bed board › Alain Mvondo (7)
- [ ] Bed board › Alain Mvondo (8)
- [ ] Bed board › Alain Mvondo (9)
- [ ] Nurse assignments
- [ ] Discharges
- [ ] Registers and reports
- [ ] Ward settings
- [ ] Newborn records
- [ ] My work › Discharges
- [ ] Discharges › Alain Mvondo
- [ ] Ward settings › Ward settings
- [ ] Ward settings › Ward settings (2)
- [ ] Newborn records › PP-#
- [ ] Discharges › Inpatients
- [ ] Discharges › Alain Mvondo (2)
- [ ] Discharges › Alain Mvondo (3)
- [ ] Discharges › Alain Mvondo (4)
- [ ] Discharges › Alain Mvondo (5)
- [ ] Discharges › Alain Mvondo (6)
- [ ] Discharges › Alain Mvondo (7)
- [ ] Discharges › Alain Mvondo (8)
- [ ] Ward settings › Ward settings (3)
- [ ] Ward settings › Ward settings (4)
- [ ] Discharges › Alain Mvondo (9)
- [ ] Discharges › Alain Mvondo (10)
- [ ] Antenatal care
- [ ] Labour ward
- [ ] Births and newborns
- [ ] Antenatal care › Grace Amougou
- [ ] Labour ward › Grace Amougou
- [ ] Antenatal care › Grace Amougou (2)
- [ ] My work › Labour ward
- [ ] My work › Antenatal care

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Give a bed
- [ ] Ward handover
- [ ] New stock request
- [ ] Action taken
- [ ] Take out of use
- [ ] Attach a file
- [ ] Observations
- [ ] Record a dose
- [ ] Care plan
- [ ] Review the goal
- [ ] New task
- [ ] Task result
- [ ] Note
- [ ] Fluid
- [ ] Request a transfer
- [ ] Attach file
- [ ] Escalate
- [ ] Record a death
- [ ] Precautions and diet
- [ ] Add a bed
- [ ] Assign nurse
- [ ] Add a ward
- [ ] Give ward access
- [ ] Remove ward access
- [ ] Propose a rule
- [ ] Send back
- [ ] Request an admission
- [ ] Register a pregnancy
- [ ] New order
- [ ] Send
- [ ] Background
- [ ] Antenatal visit
- [ ] Labour reading
- [ ] Record the birth
- [ ] Call for caesarean
- [ ] Register a birth
- [ ] Check mother and tag

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Retire the rule
- [ ] Authorise discharge

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
