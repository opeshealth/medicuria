# Integrator pack: 2-doctor

Source of truth: `2-doctor.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `2-doctor.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `2-doctor.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, address-book, alert-circle, alert-octagon, alert-triangle, arrow-left, arrow-right, arrows-exchange, arrows-left-right, arrows-right-left, atom, bandage, beach, bed, bed-filled, bell, bookmark, brain, briefcase, bug, building-hospital, building-store, bulb, calendar, calendar-check, calendar-event, calendar-plus, calendar-stats, calendar-time, calendar-week, camera, cash, category, certificate, chart-bar, chart-pie, check, checklist, chevron-down, chevron-left, chevron-right, circle, circle-check, click, clipboard, clipboard-check, clipboard-heart, clipboard-list, clock, clock-check, clock-exclamation, coffee, cut, device-floppy, device-mobile, door-enter, door-exit, dots, dots-vertical, download, droplet, edit, external-link, eye, eye-exclamation, file, file-certificate, file-description, file-text, files, first-aid-kit, flag, flask, folder-open, gender-bigender, hand-click, hash, heart-rate-monitor, heartbeat, help, help-circle, history, home, id, id-badge-2, inbox, info-circle, key, language, layout-dashboard, lifebuoy, list, list-check, list-details, list-numbers, lock, lock-open, logout, lungs, map-pin, message, messages, moon, note, notes, number, package, paperclip, pencil, pencil-check, pencil-plus, phone, pill, pills, player-pause, player-play, player-play-filled, player-stop, plus, point, point-filled, prescription, printer, progress, progress-check, radioactive, receipt, repeat, report, report-medical, route, ruler-measure, scale, scan, school, search, send, settings, shield-check, signature, spray, square, stethoscope, switch-horizontal, temperature, test-pipe, timeline, tool, upload, user, user-circle, user-exclamation, user-off, user-plus, user-question, user-share, users, users-group, wave-sine, wind, writing-sign, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Single role | My work, Patient queue, Consultations, Appointments, Follow-ups, Inpatients, Ward & beds, Results inbox 7, Patients, Orders & prescriptions, Referrals, Clinical documents, My workday, Tasks, Team & roster, Reports, Handover, Incidents, Help, Stock requests |

## Screens

### My work
- Heading: My work
- Roles: Single role
- Table columns: # · Patient · MRN · Reason for visit · Waiting · Acuity · Action · Time · What happened
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Attend next patient · Find patient · Resume consultation · Review result · Waiting · In consultation · Awaiting investigations · Results to review · Today, 4 Dec · Results ready · Completed · Attend · More · Previous page · Next page · View all · Grace N. MRN: MC-00147 Laboratory result (critical) Review r · Marie T. MRN: MC-00124 Full blood count Unreviewed by you · Paul N. MRN: MC-00125 Troponin Unreviewed by you · Louis B. MRN: MC-00111 Review lab results 09: · Sarah K. MRN: MC-00116 Blood pressure follow-up 14: · Open record · All workflows
- Status labels: Urgent · Routine

### Patient queue
- Heading: Patient queue
- Roles: Single role
- Table columns: Patient · Reason for visit · Waiting · Acuity · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Today, 4 Dec · Triage queue · Queue and handover · Encounter worklist · Emergency intake · Triage assessment · Triage reassessment · Attend · More · All workflows
- Status labels: Urgent · Routine

### Consultations
- Heading: Consultations
- Roles: Single role
- Table columns: Patient · How far · Why paused · Since · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Specialty assessment · Attend next patient · In progress · Waiting · Signed today · Continue · Clinical workspace · Encounter overview · Note editor · Note signing review · Signed notes and amendments · Diagnosis and problem list · Observation capture · Observation verification queue · Observation verification · Longitudinal measurements · Allergy summary · Allergy entry · Allergy reconciliation · Specialty worklist · Specialty enrolment · Specialty overview · Specialty outcome and closure · Obstetrics and gynecology assessment · Pediatrics and neonatology assessment · Cardiology assessment · Dentistry assessment · Dermatology assessment · Endocrinology and chronic disease assessment · Oncology assessment · Rehabilitation assessment · All workflows

### Appointments
- Heading: Appointments
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Book appointment · Fri 4 Dec 6 booked · Sat 5 Dec 1 booked · Mon 7 Dec 1 booked · Tue 8 Dec 1 booked · Wed 9 Dec 0 booked · Thu 10 Dec 0 booked · Fri 11 Dec 0 booked · Day · List · Free — book this time · Louis B. Male · 55 years Review results Completed · Marie T. Female · 34 years Consultation With doctor · Paul N. Male · 58 years Consultation Arrived · Alice F. Female · 27 years Follow-up Booked · Daniel M. Male · 42 years Follow-up Booked · Sarah K. Female · 61 years Follow-up Booked · Appointment detail · All workflows · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: Completed · With doctor · Arrived · Booked · On duty · Licence active · Active · Due

### Follow-ups
- Heading: Follow-ups
- Roles: Single role
- Table columns: Patient · Why · Due · Where it stands · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Book follow-up · Today · Upcoming · Missed · Done · Start · Call · Details · Discharge planning · Discharge authorisation · All workflows

### Inpatients
- Heading: Inpatients
- Roles: Single role
- Table columns: Bed · Patient · MRN · Day · Diagnosis · Latest vitals · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Ward round · Theatre list · Death record · Admit or transfer · Discharge · Admit a patient · My patients · Ward & beds · Discharges · Open · Assignments · Bed board · Admission assessment · Transfer coordination · All workflows
- Status labels: Watch · Critical

### Ward & beds
- Heading: Inpatients
- Roles: Single role
- Inline fields: Search patient · yd1 · yd2 · No heart sounds or pulse · No breathing · Pupils fixed · Observed for 5 minutes · yd3 · yd4 · yd5 · yd6 · yd7 · Body transferred to mortuary · Belongings listed and handed over · Identity checked against the wristband or identity card · I examined the body myself · Witness name · Next steps explained to the family · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Ward round · Theatre list · Death record · Admit or transfer · Discharge · Admit a patient · My patients · Ward & beds · Discharges · Bed 1 Free Ready for a patient · Bed 2 Reserved Held for an admission · Bed 3 Occupied Ruth E. Day 3 · Severe hypertension · Bed 4 Occupied Samuel K. Day 2 · Chest infection · Bed 5 Free Ready for a patient · Bed 6 Cleaning Being cleaned · Bed 1 Occupied Grace N. Day 1 · High potassium · Bed 2 Free Ready for a patient · Bed 3 Free Ready for a patient · Bed 4 Cleaning Being cleaned · Bed 6 Free Ready for a patient · Assignments · Bed board · Admission assessment · Transfer coordination · All workflows · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · Back · Preview death confirmation · Sign death record · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: Occupied: 3 · Free: 6 · Reserved: 1 · Cleaning: 2 · On duty · Licence active · Active · Due · No known allergy

### Results inbox
- Heading: Results inbox
- Roles: Single role
- Table columns: # · Patient · MRN · Result · Time · Flag · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · To review · Critical · Waiting · Reviewed · All · Laboratory · Blood · X-ray & CT · Ultrasound · Heart · Open · All workflows
- Status labels: Critical · New

### Patients
- Heading: Patients
- Roles: Single role
- Table columns: Patient · Sex and age · Last visit · State · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Consent · Register patient · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · More · All workflows
- Status labels: Active

### Orders & prescriptions
- Heading: Orders & prescriptions
- Roles: Single role
- Table columns: Patient · Order · Ordered · Progress · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Transfusion · New order · All · Prescriptions · Laboratory · Imaging · Blood · Open · Result · Medication worklist · Medication safety review · Medication reconciliation · Medication order detail · Hold or cancel a medicine · Medication reassessment · Laboratory request · Laboratory orders · Imaging request and screening · Compatibility and reservation · Bedside transfusion check · Transfusion monitoring · All workflows

### Referrals
- Heading: Referrals
- Roles: Single role
- Table columns: Patient · Sent to · Reason · Date · Urgency · Where it is
- Inline fields: Search patient · Search patient, MRN or service, then Enter · Search this list
- Buttons: Lock screen · EN · My profile · Refer a patient · Sent · To answer · Declined · Closed · Open · Read reply · All workflows
- Status labels: Urgent · Sent · Received · Accepted · Seen · Routine · Declined

### Clinical documents
- Heading: Clinical documents
- Roles: Single role
- Table columns: Number · Document · Patient · Date · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New sick certificate · New discharge summary · New referral letter · New medical report · All · Draft · Signed · Open · All workflows
- Status labels: Draft · Signed

### My workday
- Heading: My workday · Friday 4 Dec
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Back · Open · Ask for leave or a swap · All workflows · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Tasks
- Heading: Tasks
- Roles: Single role
- Inline fields: Search patient · ik · Medicine and dose · Stage · iw · ip · iaff · iu · iname · What happened * · Time · What happened then · No harm Nothing happened to the person · Minor Small injury, simple care · Moderate Needed treatment or longer stay · Severe Lasting or serious injury · Death The person died · Injury or effect · ivit · What you did straight away * · iseen · iwt · Patient · Family · Nurse in charge · Head of department · Pharmacy · Maintenance · Heavy workload · Not enough staff · Poor communication or handover · Unclear instructions · Missing supply or equipment · Lighting, floor or space · Training needed · Patient condition · System or computer problem · Your view (optional) · How could it be prevented? (optional) · Photos or documents · Hide my name from the report · These are the facts as I know them * · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Report incident · New task · Assigned to me · Missed · I assigned · Completed · Done · Details · All workflows · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · Back · Save draft · Add a line · Send report · Cancel · Remind · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: Missed · 3 h 30 min late · Routine · On duty · Licence active · Active · Due · Missed · 2 h 30 min late · Urgent · Done

### Team & roster
- Heading: Team & roster
- Roles: Single role
- Table columns: Staff · Area · Shift today · Phone · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Assign task · All workflows
- Status labels: Morning 07–15 · Off · Afternoon 15–23 · Leave

### Reports
- Heading: My reports
- Roles: Single role
- Table columns: Work · Number · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Print · Export to spreadsheet · Today · This week · This month · Overview · Patients & waiting · Orders & results · Notes & referrals · Documents · Open · All workflows

### Handover
- Heading: Handover
- Roles: Single role
- Table columns: Number · Shift · From · To · Patients · Progress · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Write handover · For me · Sent by me · History · Open · All workflows
- Status labels: 1 Unstable · 1 Watch · 1 Stable

### Incidents
- Heading: Incidents
- Roles: Single role
- Table columns: Task · Patient · Given to · Late by · Action · Number · What · Where and when · Harm · Review
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · Open task · Report · Open · Reported by me · Closed · All workflows
- Status labels: 3 h 30 min · 2 h 30 min · Minor · No harm

### Help
- Heading: Help
- Roles: Single role
- Inline fields: Search patient · Describe the problem · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Back · Attend the next patient · Order a laboratory test · Acknowledge a critical result · Hand over at the end of a shift · Work without a connection · Send to support · All workflows · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Stock requests
- Heading: Stock requests
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows
- Status labels: On duty · Licence active · Active · Due

### My work › My work › My profile
- Heading: My work › My profile
- Roles: Single role
- Inline fields: Search patient · History — starts from the triage answers · Examination findings · Diagnosis · Plan and advice to the patient · Search medicines… · Search laboratory tests… · Search scans and X-rays… · Order blood or cross-match… · Search a workflow, then Enter · y1 · y2 · y3 · y4 · Why it is needed * · Patient consented after risks were explained
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Full record · Step view · Record · Send requests · Refer · Document · Follow-up · Admit · Pause · Save draft · Sign and finish · To review · Critical · Waiting · Reviewed · All · Laboratory · Blood · X-ray & CT · Ultrasound · Heart · Back to profile · English · Français · My work · Patient queue · Standard · Large · Critical only · Save · Print card · Previous week · This week · Next week · Request leave · Swap a duty · Print · Upload · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen · Back · Send to blood bank
- Status labels: On duty · Licence active · Active · Due · No known allergy · Notes · Tests · Diagnosis · Prescription · Allergy: Latex — itching · Medical A · Bed 3 · Medical B · Bed 1

### My work › My work › Find patient
- Heading: My work › Find patient
- Roles: Single role
- Table columns: Patient · Sex and age · Last visit · State · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Consent · Register patient · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · Open record · More · All workflows
- Status labels: Active

### My work › Orders & prescriptions
- Heading: Orders & prescriptions
- Roles: Single role
- Table columns: Patient · Order · Ordered · Progress · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Transfusion · New order · All · Prescriptions · Laboratory · Imaging · Blood · Open · Medication worklist · Medication safety review · Medication reconciliation · Medication order detail · Hold or cancel a medicine · Medication reassessment · Laboratory request · Laboratory orders · Imaging request and screening · Compatibility and reservation · Bedside transfusion check · Transfusion monitoring · All workflows · Result

### My work › My work › Awaiting investigations (#)
- Heading: My work › Awaiting investigations (3)
- Roles: Single role
- Table columns: # · Patient · MRN · Waiting for · State · Action · Time · What happened
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Attend next patient · Find patient · Resume consultation · Review result · Waiting · In consultation · Awaiting investigations · Results to review · Today, 4 Dec · Results ready · Completed · Open · Previous page · Next page · View all · Grace N. MRN: MC-00147 Laboratory result (critical) Review r · Marie T. MRN: MC-00124 Full blood count Unreviewed by you · Paul N. MRN: MC-00125 Troponin Unreviewed by you · Louis B. MRN: MC-00111 Review lab results 09: · Sarah K. MRN: MC-00116 Blood pressure follow-up 14: · Open record · All workflows
- Status labels: Requested

### My work › My work › Results ready (#)
- Heading: My work › Results ready (7)
- Roles: Single role
- Table columns: # · Patient · MRN · Result · State · Action · Time · What happened
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Attend next patient · Find patient · Resume consultation · Review result · Waiting · In consultation · Awaiting investigations · Results to review · Today, 4 Dec · Results ready · Completed · Open · Previous page · Next page · View all · Grace N. MRN: MC-00147 Laboratory result (critical) Review r · Marie T. MRN: MC-00124 Full blood count Unreviewed by you · Paul N. MRN: MC-00125 Troponin Unreviewed by you · Louis B. MRN: MC-00111 Review lab results 09: · Sarah K. MRN: MC-00116 Blood pressure follow-up 14: · Open record · All workflows
- Status labels: Critical · New

### My work › My work › Completed (#)
- Heading: My work › Completed (3)
- Roles: Single role
- Table columns: # · Patient · MRN · Diagnosis · State · Action · Time · What happened
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Attend next patient · Find patient · Resume consultation · Review result · Waiting · In consultation · Awaiting investigations · Results to review · Today, 4 Dec · Results ready · Completed · Open · Previous page · Next page · View all · Grace N. MRN: MC-00147 Laboratory result (critical) Review r · Marie T. MRN: MC-00124 Full blood count Unreviewed by you · Paul N. MRN: MC-00125 Troponin Unreviewed by you · Louis B. MRN: MC-00111 Review lab results 09: · Sarah K. MRN: MC-00116 Blood pressure follow-up 14: · Open record · All workflows
- Status labels: Signed 09:05 · Signed 09:25 · Signed 09:50

### My work › Follow-ups
- Heading: Follow-ups
- Roles: Single role
- Table columns: Patient · Why · Due · Where it stands · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Book follow-up · Today · Upcoming · Missed · Done · Details · Discharge planning · Discharge authorisation · All workflows · Start · Call

### My work › My work › Open record
- Heading: My work › Open record
- Roles: Single role
- Table columns: Time · Temp °C · Blood pressure · Pulse · SpO₂ · Weight · Problem · Status · Test · Result · Date · State · Medicine · Dose
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Triage answers · All · Preview · All workflows
- Status labels: No known allergy · Active · Requested · Verified · Done

### Patient queue › Patient queue › My profile
- Heading: Patient queue › My profile
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Today, 4 Dec · Triage queue · Queue and handover · Encounter worklist · Emergency intake · Triage assessment · Triage reassessment · Save draft · Register arrival · Sign triage · Save reassessment · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due · Allergy: Penicillin

### Patient queue › Patient queue › Queue and handover
- Heading: Patient queue › Queue and handover
- Roles: Single role
- Table columns: Patient · With · Service · State · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Today, 4 Dec · Triage queue · Queue and handover · Encounter worklist · Emergency intake · Triage assessment · Triage reassessment · Hand over · More · All workflows
- Status labels: Waiting · Accepted

### Patient queue › Patient queue › Encounter worklist
- Heading: Patient queue › Encounter worklist
- Roles: Single role
- Table columns: Patient · Visit · Started · State · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Today, 4 Dec · Triage queue · Queue and handover · Encounter worklist · Emergency intake · Triage assessment · Triage reassessment · Open · More · All workflows
- Status labels: Active · Awaiting investigations

### Consultations › Consultations › My profile
- Heading: Consultations › My profile
- Roles: Single role
- Inline fields: Search patient · Patient · Chest pain · Breathlessness (NYHA class) · Ankle swelling · Heart sounds · ECG finding · Ejection fraction % · Plan · History — starts from the triage answers · Examination findings · Diagnosis · Plan and advice to the patient · Search medicines… · Search laboratory tests… · Search scans and X-rays… · Order blood or cross-match…
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Heart · Pregnancy · Children · Dental · Skin · Diabetes and hormones · Cancer · Rehabilitation · Save assessment · Full record · Step view · Record · Send requests · Refer · Document · Follow-up · Admit · Pause · Save draft · Sign and finish
- Status labels: On duty · Licence active · Active · Due · Allergy: Penicillin — rash · Urgent · Notes · Tests · Diagnosis · Prescription

### Consultations › Consultations
- Heading: Consultations
- Roles: Single role
- Table columns: Patient · Diagnosis · Signed at · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Specialty assessment · Attend next patient · In progress · Waiting · Signed today · Open record · Clinical workspace · Encounter overview · Note editor · Note signing review · Signed notes and amendments · Diagnosis and problem list · Observation capture · Observation verification queue · Observation verification · Longitudinal measurements · Allergy summary · Allergy entry · Allergy reconciliation · Specialty worklist · Specialty enrolment · Specialty overview · Specialty outcome and closure · Obstetrics and gynecology assessment · Pediatrics and neonatology assessment · Cardiology assessment · Dentistry assessment · Dermatology assessment · Endocrinology and chronic disease assessment · Oncology assessment · Rehabilitation assessment · All workflows
- Status labels: Signed

### Appointments › Appointments
- Heading: Appointments
- Roles: Single role
- Table columns: Time · Patient · Type · Where they are · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Book appointment · Fri 4 Dec 6 booked · Sat 5 Dec 1 booked · Mon 7 Dec 1 booked · Tue 8 Dec 1 booked · Wed 9 Dec 0 booked · Thu 10 Dec 0 booked · Fri 11 Dec 0 booked · Day · List · Open · Appointment detail · All workflows

### Follow-ups › Follow-ups › My profile
- Heading: Follow-ups › My profile
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Inpatients › Inpatients › My profile
- Heading: Inpatients › My profile
- Roles: Single role
- Inline fields: Search patient · yd1 · yd2 · No heart sounds or pulse · No breathing · Pupils fixed · Observed for 5 minutes · yd3 · yd4 · yd5 · yd6 · yd7 · Body transferred to mortuary · Belongings listed and handed over · Identity checked against the wristband or identity card · I examined the body myself · Witness name · Next steps explained to the family · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Preview death confirmation · Sign death record · Ward round · Theatre list · Death record · Admit or transfer · Discharge · Admit a patient · My patients · Ward & beds · Discharges · Bed 1 Free Ready for a patient · Bed 2 Reserved Held for an admission · Bed 3 Occupied Ruth E. Day 3 · Severe hypertension · Bed 4 Occupied Samuel K. Day 2 · Chest infection · Bed 5 Free Ready for a patient · Bed 6 Cleaning Being cleaned · Bed 1 Occupied Grace N. Day 1 · High potassium · Bed 2 Free Ready for a patient · Bed 3 Free Ready for a patient · Bed 4 Cleaning Being cleaned · Bed 6 Free Ready for a patient · Assignments · Bed board · Admission assessment · Transfer coordination · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due · No known allergy · Occupied: 3 · Free: 6 · Reserved: 1 · Cleaning: 2

### Inpatients › Inpatients › Ward round
- Heading: Inpatients › Ward round
- Roles: Single role
- Table columns: Ward and bed · Patient · In for · To check today · Last entry · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · See patient · All workflows
- Status labels: Vital signs · 14:00 · Oxygen · 14:00 · Drip line · 14:00 · Blood sugar · 14:00 · Pain · 14:00 · Fluids · 14:00 · Wound care · 14:00

### Inpatients › Theatre list
- Heading: Theatre list
- Roles: Single role
- Table columns: Time · Patient · Operation · Surgeon · Safety checklist · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Back · Checklist · All workflows

### Inpatients › Admission and transfer
- Heading: Admission and transfer
- Roles: Single role
- Table columns: Patient · Type · Bed · State · Decision
- Inline fields: Search patient · gtp · gtu · gtw · gtd · Reason for admission * · History and examination · Plan for the first 24 hours * · gtf · gtv · gtk · Breathing /min · Oxygen % · Temperature °C · Systolic pressure · Pulse · Alert? · ziso · The patient or family consented to admission
- Buttons: Lock screen · EN · My profile · Back · Admit a patient · Transfer a patient · Medical A, bed · Medical B, bed · Request admission · Accept · Decline · All workflows
- Status labels: Waiting for bed cleaning

### Inpatients › Discharge
- Heading: Discharge
- Roles: Single role
- Table columns: Patient · Bed · Day · Progress · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Back · Start · Preview letter · All workflows

### Ward & beds › Ward & beds › Ward round
- Heading: Ward & beds › Ward round
- Roles: Single role
- Table columns: Ward and bed · Patient · In for · To check today · Last entry · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · See patient · All workflows
- Status labels: Vital signs · 14:00 · Oxygen · 14:00 · Drip line · 14:00 · Blood sugar · 14:00 · Pain · 14:00 · Fluids · 14:00 · Wound care · 14:00

### Ward & beds › Theatre list
- Heading: Theatre list
- Roles: Single role
- Table columns: Time · Patient · Operation · Surgeon · Safety checklist · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Back · Checklist · All workflows

### Ward & beds › Admission and transfer
- Heading: Admission and transfer
- Roles: Single role
- Table columns: Patient · Type · Bed · State · Decision
- Inline fields: Search patient · gtp · gtw · gtu · Reason for transfer * · Condition now and care during the move *
- Buttons: Lock screen · EN · My profile · Back · Admit a patient · Transfer a patient · Medical A, bed · Medical B, bed · Request transfer · All workflows
- Status labels: Waiting for bed cleaning · Accepted

### Ward & beds › Discharge
- Heading: Discharge
- Roles: Single role
- Table columns: Patient · Bed · Day · Progress · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Back · Start · Preview letter · All workflows

### Ward & beds › Inpatients
- Heading: Inpatients
- Roles: Single role
- Table columns: Bed · Patient · MRN · Day · Diagnosis · Latest vitals · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Ward round · Theatre list · Death record · Admit or transfer · Discharge · Admit a patient · My patients · Ward & beds · Discharges · Open · Assignments · Bed board · Admission assessment · Transfer coordination · All workflows
- Status labels: Watch · Critical

### Results inbox › Results inbox › My profile
- Heading: Results inbox › My profile
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · To review · Critical · Waiting · Reviewed · All · Laboratory · Blood · X-ray & CT · Ultrasound · Heart · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Results inbox › Results inbox
- Heading: Results inbox
- Roles: Single role
- Table columns: Patient · Request · Sent · Department
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · To review · Critical · Waiting · Reviewed · Remind · All workflows

### Patients › Patients › My profile
- Heading: Patients › My profile
- Roles: Single role
- Inline fields: Search patient · grf · grg · grs · grd · gra · grl · grp · grt · grn · grh · grk · grr · grkp · gry · gri · Photo (optional) · The patient agreed that the hospital keeps and uses this inf · The patient agrees to share the record with other hospitals  · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Unknown emergency patient · Check for duplicates · Register patient · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Patients › Patient consent
- Heading: Patient consent
- Roles: Single role
- Table columns: Patient · For · Decision · Date
- Inline fields: Search patient · yc1 · yc2 · yc3 · What was explained: procedure, risks, alternatives * · yc5 · yc6 · yc7
- Buttons: Lock screen · EN · My profile · Back · Record consent · All workflows

### Patients › Health record
- Heading: Health record
- Roles: Single role
- Table columns: Allergy · Reaction · Severity · State · Action
- Inline fields: Search patient · Patient · ghn · ghr · ghs
- Buttons: Lock screen · EN · My profile · Back · Allergies · Diagnoses · Vital signs · Open · Add · All workflows
- Status labels: Allergy: Penicillin — rash · Active

### Patients › Emergency access
- Heading: Emergency access
- Roles: Single role
- Table columns: Patient · Reason · Opened · Ended · State · Doctor · Decision
- Inline fields: Search patient · gap · gar · What you need and why · gad · Your PIN again * · I understand this is recorded under my name
- Buttons: Lock screen · EN · My profile · Back · Open record now · Justified · Question it · All workflows
- Status labels: Ended

### Patients › Patients › Patient identity profile
- Heading: Patients › Patient identity profile
- Roles: Single role
- Table columns: Field · Value · Source · State · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Consent · Register patient · Health record · Emergency access · Today, 4 Dec · Patient search · Patient identity profile · View history · More · All workflows
- Status labels: Verified · Active

### Patients › Patients › Open record
- Heading: Patients › Open record
- Roles: Single role
- Table columns: Time · Temp °C · Blood pressure · Pulse · SpO₂ · Weight · Problem · Status · Test · Result · Date · State · Medicine · Dose
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Triage answers · All · Preview · All workflows
- Status labels: Allergy: Penicillin — rash · Urgent · Active · Requested · Verified · Done

### Orders & prescriptions › Orders & prescriptions › My profile
- Heading: Orders & prescriptions › My profile
- Roles: Single role
- Inline fields: Search patient · y1 · y2 · y3 · y4 · Why it is needed * · Patient consented after risks were explained · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Send to blood bank · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due · No known allergy

### Referrals › Referrals › My profile
- Heading: Referrals › My profile
- Roles: Single role
- Inline fields: Search patient · Search patient, MRN or service, then Enter · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Refer a patient · Sent · To answer · Declined · Closed · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Referrals › Referrals › To answer (#)
- Heading: Referrals › To answer (1)
- Roles: Single role
- Table columns: Patient · From · Reason · Date · Urgency · Where it is
- Inline fields: Search patient · Search patient, MRN or service, then Enter
- Buttons: Lock screen · EN · My profile · Refer a patient · Sent · To answer · Declined · Closed · Answer · All workflows
- Status labels: Urgent · Sent · Received · Accepted · Seen

### Clinical documents › Clinical documents › My profile
- Heading: Clinical documents › My profile
- Roles: Single role
- Inline fields: Search patient · gdp · gd1 · gd2 · gd3 · Text * · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Preview and sign · Save draft · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Clinical documents › Discharge summary · DOC-#
- Heading: Discharge summary · DOC-201
- Roles: Single role
- Sections: DISCHARGE SUMMARY
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Back · Amend · Print · Show in French · Send to patient · All workflows

### My workday › My workday › Back
- Heading: My workday › Back
- Roles: Single role
- Table columns: # · Patient · MRN · Diagnosis · State · Action · Time · What happened
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Attend next patient · Find patient · Resume consultation · Review result · Waiting · In consultation · Awaiting investigations · Results to review · Today, 4 Dec · Results ready · Completed · Open · Previous page · Next page · View all · Grace N. MRN: MC-00147 Laboratory result (critical) Review r · Marie T. MRN: MC-00124 Full blood count Unreviewed by you · Paul N. MRN: MC-00125 Troponin Unreviewed by you · Louis B. MRN: MC-00111 Review lab results 09: · Sarah K. MRN: MC-00116 Blood pressure follow-up 14: · Open record · All workflows
- Status labels: Signed 09:05 · Signed 09:25 · Signed 09:50

### My workday › Inpatients
- Heading: Inpatients
- Roles: Single role
- Table columns: Bed · Patient · MRN · Day · Diagnosis · Latest vitals · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Ward round · Theatre list · Death record · Admit or transfer · Discharge · Admit a patient · My patients · Ward & beds · Discharges · Open · Assignments · Bed board · Admission assessment · Transfer coordination · All workflows
- Status labels: Watch · Critical

### My workday › Team & roster
- Heading: Team & roster
- Roles: Single role
- Table columns: Date · My shift · Cover by · State
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Ask for a swap · All workflows

### Team & roster › Team & roster › My profile
- Heading: Team & roster › My profile
- Roles: Single role
- Inline fields: Search patient · ymt · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Nurse Grace Ndi · Laboratory · Dr. Amina Bello · Send · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Team & roster › Team & roster
- Heading: Team & roster
- Roles: Single role
- Table columns: Staff · Mon 30 · Tue 1 · Wed 2 · Thu 3 · Fri 4 · Sat 5 · Sun 6
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Print roster · All workflows
- Status labels: Morning 07–15 · Afternoon 15–23 · Off · Night 23–07 · Leave

### Team & roster › Team & roster (2)
- Heading: Team & roster
- Roles: Single role
- Table columns: Date · My shift · Cover by · State
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Messages · On duty now · Week roster · All staff · Cover & swaps · Ask for a swap · All workflows

### Reports › Reports › My profile
- Heading: Reports › My profile
- Roles: Single role
- Inline fields: Search patient · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Print · Export to spreadsheet · Today · This week · This month · Patients & waiting · Orders & results · Notes & referrals · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Reports › My reports
- Heading: My reports
- Roles: Single role
- Table columns: Document · French · Kind · Action
- Inline fields: Search patient · Search a document
- Buttons: Lock screen · EN · My profile · Print · Export to spreadsheet · Today · This week · This month · Overview · Patients & waiting · Orders & results · Notes & referrals · Documents · All · Prescriptions & orders · Notes · Results · Certificates & letters · Inpatient · Appointments · Reports · Preview · All workflows

### Handover › Handover › My profile
- Heading: Handover › My profile
- Roles: Single role
- Inline fields: Search patient · hosh · howa · hoto · General message · Include · Condition of Grace N. · Situation * · Background · Assessment · What to do * · To do (one per line) · Waiting for · Condition of Ruth E. · Condition of Samuel K. · hoq · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Save draft · Send handover · Cancel · All handovers · Print · Record · Reply · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due · 1 Watch · Watch

### Incidents › Incidents › My profile
- Heading: Incidents › My profile
- Roles: Single role
- Inline fields: Search patient · ik · Medicine and dose · Stage · iw · ip · iaff · iu · iname · What happened * · Time · What happened then · No harm Nothing happened to the person · Minor Small injury, simple care · Moderate Needed treatment or longer stay · Severe Lasting or serious injury · Death The person died · Injury or effect · ivit · What you did straight away * · iseen · iwt · Patient · Family · Nurse in charge · Head of department · Pharmacy · Maintenance · Heavy workload · Not enough staff · Poor communication or handover · Unclear instructions · Missing supply or equipment · Lighting, floor or space · Training needed · Patient condition · System or computer problem · Your view (optional) · How could it be prevented? (optional) · Photos or documents · Hide my name from the report · These are the facts as I know them * · Task or care that was missed · Main reason · Search a workflow, then Enter
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request a change · All workflows · Back · Save draft · Add a line · Send report · Cancel · Queue, triage and consultation · Orders, medicines and results · Patients, referrals, admission, discharge and more · See the screen
- Status labels: On duty · Licence active · Active · Due

### Incidents › INC-#· Near miss
- Heading: INC-025 · Near miss
- Roles: Single role
- Table columns: Action · Owner · By · State · Item · Detail
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All incidents · Print report · Record · Open · All workflows
- Status labels: Harm: No harm · Closed · Busy clinic · Done · Allergy: Penicillin — rash

### Help › Help › Back
- Heading: Help › Back
- Roles: Single role
- Table columns: # · Patient · MRN · Diagnosis · State · Action · Time · What happened
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Attend next patient · Find patient · Resume consultation · Review result · Waiting · In consultation · Awaiting investigations · Results to review · Today, 4 Dec · Results ready · Completed · Open · Previous page · Next page · View all · Grace N. MRN: MC-00147 Laboratory result (critical) Review r · Marie T. MRN: MC-00124 Full blood count Unreviewed by you · Paul N. MRN: MC-00125 Troponin Unreviewed by you · Louis B. MRN: MC-00111 Review lab results 09: · Sarah K. MRN: MC-00116 Blood pressure follow-up 14: · Open record · All workflows
- Status labels: Signed 09:05 · Signed 09:25 · Signed 09:50

### My work › My work › My profile › Leave
- Heading: My work › My profile › Leave
- Roles: Single role
- Table columns: Type · From · To · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Request leave · All workflows
- Status labels: On duty · Licence active · Done · Pending

### My work › My work › My profile › Employment contract
- Heading: My work › My profile › Employment contract
- Roles: Single role
- Table columns: Date · What happened
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Ask HR · All · Contract · Pay · Agreements · Licences · Reviews · Employment contract Contract · 28 Jan 2022 Signed · Appointment letter Contract · 20 Jan 2022 Signed · Job description Contract · 28 Jan 2022 Signed · Salary amendment Pay · 1 Jan 2025 Signed · Night duty agreement Agreements · 4 Mar 2025 Signed · Code of conduct Agreements · 28 Jan 2022 Signed · Confidentiality agreement Agreements · 28 Jan 2022 Signed · Medical council registration Licences · 15 Jan 2026 Valid to · Professional indemnity cover Licences · 1 Jan 2026 Valid to · Basic life support certificate Training · 10 Jun 2025 Valid · Annual appraisal 2025 Reviews · 12 Dec 2025 Signed · All workflows
- Status labels: On duty · Licence active · Signed · Valid to 14 Jan 2027 · Valid to 31 Dec 2026 · Valid to 9 Jun 2027

### My work › My work › My profile › My pay
- Heading: My work › My profile › My pay
- Roles: Single role
- Table columns: Month · Gross · Deductions · Net pay · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Ask HR about my pay · Show amounts · View payslip · All workflows
- Status labels: On duty · Licence active · Done

### My work › My work › My profile › Licence & qualifications
- Heading: My work › My profile › Licence & qualifications
- Roles: Single role
- Table columns: Year · Training or post
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · Upload · All workflows
- Status labels: On duty · Licence active · Active · Due

### My work › My work › My profile › Privileges
- Heading: My work › My profile › Privileges
- Roles: Single role
- Table columns: Allowed to · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · All workflows
- Status labels: On duty · Licence active · Active

### My work › My work › My profile › Activity
- Heading: My work › My profile › Activity
- Roles: Single role
- Table columns: Time · Action · Patient
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Change PIN · Sign out · Mobile view · Overview · Staff ID card · Schedule · Leave · Employment contract · My pay · Licence & qualifications · Privileges · Signature & stamp · Activity · Preferences · Security · Attendance · Training · Documents · Contact & emergency · Language & notifications · All workflows
- Status labels: On duty · Licence active

### My work › Results inbox
- Heading: Results inbox
- Roles: Single role
- Table columns: # · Patient · MRN · Result · Time · Flag · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · To review · Critical · Waiting · Reviewed · All · Laboratory · Blood · X-ray & CT · Ultrasound · Heart · Open · All workflows
- Status labels: New

### My work › Results inbox (2)
- Heading: Results inbox
- Roles: Single role
- Table columns: Patient · Request · Sent · Department
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · To review · Critical · Waiting · Reviewed · Remind · All workflows

### My work › My work › Awaiting investigations (#) › Attend next patient
- Heading: My work › Awaiting investigations (3) › Attend next patient
- Roles: Single role
- Table columns: Patient · Reason for visit · Waiting · Acuity · Action
- Inline fields: Search patient · Search patient or MRN
- Buttons: Lock screen · EN · My profile · Today, 4 Dec · Triage queue · Queue and handover · Encounter worklist · Emergency intake · Triage assessment · Triage reassessment · Attend · More · All workflows
- Status labels: Urgent · Routine

### My work › My work › Open record › Triage
- Heading: My work › Open record › Triage
- Roles: Single role
- Table columns: Question asked at triage · Answer
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Repeat triage · All workflows
- Status labels: No known allergy

### My work › My work › Open record › Vitals
- Heading: My work › Open record › Vitals
- Roles: Single role
- Table columns: Time · Temp °C · Blood pressure · Pulse · SpO₂ · Weight
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · All workflows
- Status labels: No known allergy

### My work › My work › Open record › Results
- Heading: My work › Open record › Results
- Roles: Single role
- Table columns: Test · Result · Date · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Preview · All workflows
- Status labels: No known allergy · Requested · Verified

### My work › My work › Open record › Orders & prescriptions
- Heading: My work › Open record › Orders & prescriptions
- Roles: Single role
- Table columns: Medicine · Dose · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Preview · Laboratory test · Imaging · Blood · All workflows
- Status labels: No known allergy · Active · Done

### My work › My work › Open record › Problems & allergies
- Heading: My work › Open record › Problems & allergies
- Roles: Single role
- Table columns: Problem · Status
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Add diagnosis · Add allergy · All workflows
- Status labels: No known allergy · Active

### My work › My work › Open record › Notes
- Heading: My work › Open record › Notes
- Roles: Single role
- Table columns: Date · Note · Author · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Consult · Record vitals · Order lab · Order imaging · Prescribe · Issue document · Refer · Follow-up · Admit · Print summary · Summary · Triage · Consultations · Vitals · Results · Orders & prescriptions · Problems & allergies · Notes · Visits · Documents & referrals · Admission · Bills & payments · Preview · All workflows
- Status labels: No known allergy · Draft · Signed

## Forms

### My work › Today, 4 Dec 2026
Opened from: My work › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Patient queue › Today, 4 Dec 2026
Opened from: Patient queue › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Patient queue › Attend
Opened from: Patient queue › Attend. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |

### Follow-ups › Book follow-up
Opened from: Follow-ups › Book follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| fp | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
| fd | date |  |  |
| fr | text |  |  |

### Inpatients › Admit a patient
Opened from: Inpatients › Admit a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| ap | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Esther M.; Joseph B.; Peter A.; Louis B.; Sarah K. |
| aw | select |  | Medical A; Medical B |
| ar | text |  |  |

### Inpatients › Open
Opened from: Inpatients › Open. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward round note | textarea |  |  |

### Ward & beds › Admit a patient
Opened from: Ward & beds › Admit a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| ap | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Esther M.; Joseph B.; Peter A.; Louis B.; Sarah K. |
| aw | select |  | Medical A; Medical B |
| ar | text |  |  |

### Ward & beds › Bed 1 Free Ready for a patient
Opened from: Ward & beds › Bed 1 Free Ready for a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| bp | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Esther M.; Joseph B.; Peter A.; Louis B.; Sarah K. |
| br | text |  |  |

### Ward & beds › Bed 2 Reserved Held for an admission
Opened from: Ward & beds › Bed 2 Reserved Held for an admission. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| bp | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Esther M.; Joseph B.; Peter A.; Louis B.; Sarah K. |
| br | text |  |  |

### Ward & beds › Bed 3 Occupied Ruth E. Day 3 · Severe hypertension
Opened from: Ward & beds › Bed 3 Occupied Ruth E. Day 3 · Severe hypertension. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward round note | textarea |  |  |

### Ward & beds › Bed 4 Occupied Samuel K. Day 2 · Chest infection
Opened from: Ward & beds › Bed 4 Occupied Samuel K. Day 2 · Chest infection. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward round note | textarea |  |  |

### Ward & beds › Bed 1 Occupied Grace N. Day 1 · High potassium
Opened from: Ward & beds › Bed 1 Occupied Grace N. Day 1 · High potassium. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Ward round note | textarea |  |  |

### Patients › Today, 4 Dec 2026
Opened from: Patients › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Orders & prescriptions › New order
Opened from: Orders & prescriptions › New order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| op | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |

### Orders & prescriptions › Open
Opened from: Orders & prescriptions › Open. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| oc | text |  |  |

### Referrals › Refer a patient
Opened from: Referrals › Refer a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### Tasks › New task
Opened from: Tasks › New task. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tt | text |  |  |
| Instructions | textarea |  |  |
| tp | select |  | No patient; Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
| ta | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |
| trp | select |  | Once; Every 2 hours; Every 4 hours; Every 8 hours; Once a day; Twice a day |
| th | select |  | 08; 10; 12; 14; 16; 18; 20 |
| tnum | select |  | 1; 2; 3; 4; 6; 8; 12 |
| tpr | select |  | Routine; Urgent |

### Tasks › Details
Opened from: Tasks › Details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tc | text |  |  |

### Incidents › Open task
Opened from: Incidents › Open task. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tv | text |  |  |
| tn | text |  |  |
| tc | text |  |  |
| tm | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |

### My work › My profile › Request a change
Opened from: My work › My profile › Request a change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Awaiting investigations 3 › New order
Opened from: My work › Awaiting investigations 3 › New order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| op | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |

### My work › Awaiting investigations 3 › Open
Opened from: My work › Awaiting investigations 3 › Open. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| oc | text |  |  |

### My work › Awaiting investigations (3) › Today, 4 Dec 2026
Opened from: My work › Awaiting investigations (3) › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### My work › Results ready (7) › Today, 4 Dec 2026
Opened from: My work › Results ready (7) › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### My work › Completed (3) › Today, 4 Dec 2026
Opened from: My work › Completed (3) › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### My work › Louis B. MRN: MC-00111 Review lab results 09:30 › Book follow-up
Opened from: My work › Louis B. MRN: MC-00111 Review lab results 09:30 › Book follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| fp | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
| fd | date |  |  |
| fr | text |  |  |

### My work › Open record › Record vitals
Opened from: My work › Open record › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Issue document
Opened from: My work › Open record › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Refer
Opened from: My work › Open record › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Follow-up
Opened from: My work › Open record › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Admit
Opened from: My work › Open record › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Patient queue › Queue and handover › Today, 4 Dec 2026
Opened from: Patient queue › Queue and handover › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Patient queue › Queue and handover › Hand over
Opened from: Patient queue › Queue and handover › Hand over. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Patient queue › Encounter worklist › Today, 4 Dec 2026
Opened from: Patient queue › Encounter worklist › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Patient queue › Encounter worklist › Open
Opened from: Patient queue › Encounter worklist › Open. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |

### Patient queue › Emergency intake › Today, 4 Dec 2026
Opened from: Patient queue › Emergency intake › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Patient queue › Triage assessment › Today, 4 Dec 2026
Opened from: Patient queue › Triage assessment › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Patient queue › Triage reassessment › Today, 4 Dec 2026
Opened from: Patient queue › Triage reassessment › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Appointments › Sat 5 Dec 1 booked › Open
Opened from: Appointments › Sat 5 Dec 1 booked › Open. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| acr | text |  |  |

### Inpatients › Theatre list › Checklist
Opened from: Inpatients › Theatre list › Checklist. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Sign in: identity, site, consent, allergy | checkbox |  |  |
| Time out: team names, procedure, antibiotic | checkbox |  |  |
| Sign out: counts correct, samples labelled | checkbox |  |  |

### Inpatients › Discharges (0) › Admit a patient
Opened from: Inpatients › Discharges (0) › Admit a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| ap | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Esther M.; Joseph B.; Peter A.; Louis B.; Sarah K. |
| aw | select |  | Medical A; Medical B |
| ar | text |  |  |

### Patients › Patient identity profile › Today, 4 Dec 2026
Opened from: Patients › Patient identity profile › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### Referrals › To answer (1) › Refer a patient
Opened from: Referrals › To answer (1) › Refer a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### Referrals › To answer (1) › Answer
Opened from: Referrals › To answer (1) › Answer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | textarea |  |  |

### Referrals › Declined (1) › Refer a patient
Opened from: Referrals › Declined (1) › Refer a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### Referrals › Closed (0) › Refer a patient
Opened from: Referrals › Closed (0) › Refer a patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### Clinical documents › Open › Send to patient
Opened from: Clinical documents › Open › Send to patient. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| zsm | select |  | Patient portal; SMS link; Printed copy handed over |
| I confirmed the patient's contact details | checkbox |  |  |

### My workday › Ask for leave or a swap › Ask for a swap
Opened from: My workday › Ask for leave or a swap › Ask for a swap. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| sd | date |  |  |
| ss | select |  | Morning 07–15; Afternoon 15–23; Night 23–07 |
| sc | select |  | Dr. Amina Bello; Dr. Eric Tanyi |

### Tasks › Missed (2) › New task
Opened from: Tasks › Missed (2) › New task. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tt | text |  |  |
| Instructions | textarea |  |  |
| tp | select |  | No patient; Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
| ta | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |
| trp | select |  | Once; Every 2 hours; Every 4 hours; Every 8 hours; Once a day; Twice a day |
| th | select |  | 08; 10; 12; 14; 16; 18; 20 |
| tnum | select |  | 1; 2; 3; 4; 6; 8; 12 |
| tpr | select |  | Routine; Urgent |

### Tasks › Missed (2) › Done
Opened from: Tasks › Missed (2) › Done. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tv | text |  |  |
| tn | text |  |  |
| tc | text |  |  |
| tm | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |

### Tasks › Missed (2) › Details
Opened from: Tasks › Missed (2) › Details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tv | text |  |  |
| tn | text |  |  |
| tc | text |  |  |
| tm | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |

### Tasks › I assigned (2) › New task
Opened from: Tasks › I assigned (2) › New task. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tt | text |  |  |
| Instructions | textarea |  |  |
| tp | select |  | No patient; Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
| ta | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |
| trp | select |  | Once; Every 2 hours; Every 4 hours; Every 8 hours; Once a day; Twice a day |
| th | select |  | 08; 10; 12; 14; 16; 18; 20 |
| tnum | select |  | 1; 2; 3; 4; 6; 8; 12 |
| tpr | select |  | Routine; Urgent |

### Tasks › I assigned (2) › Details
Opened from: Tasks › I assigned (2) › Details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tc | text |  |  |
| tm | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |

### Tasks › Completed (1) › New task
Opened from: Tasks › Completed (1) › New task. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tt | text |  |  |
| Instructions | textarea |  |  |
| tp | select |  | No patient; Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
| ta | select |  | Dr. Amina Bello; Dr. Eric Tanyi; Grace Ndi; Peter Ashu; Mary Fon |
| trp | select |  | Once; Every 2 hours; Every 4 hours; Every 8 hours; Once a day; Twice a day |
| th | select |  | 08; 10; 12; 14; 16; 18; 20 |
| tnum | select |  | 1; 2; 3; 4; 6; 8; 12 |
| tpr | select |  | Routine; Urgent |

### Tasks › Completed (1) › Details
Opened from: Tasks › Completed (1) › Details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| tc | text |  |  |

### My work › My profile › Employment contract › Ask HR
Opened from: My work › My profile › Employment contract › Ask HR. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Your question | textarea |  |  |

### My work › My profile › My pay › Show amounts
Opened from: My work › My profile › My pay › Show amounts. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| •••• | password |  |  |

### My work › My profile › My pay › View payslip
Opened from: My work › My profile › My pay › View payslip. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| •••• | password |  |  |

### My work › My profile › Licence & qualifications › Upload
Opened from: My work › My profile › Licence & qualifications › Upload. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |

### My work › My profile › Signature & stamp › Upload
Opened from: My work › My profile › Signature & stamp › Upload. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |

### My work › Awaiting investigations (3) › Waiting (0) › Today, 4 Dec 2026
Opened from: My work › Awaiting investigations (3) › Waiting (0) › Today, 4 Dec 2026. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Another date | date |  |  |

### My work › Open record › Triage › Record vitals
Opened from: My work › Open record › Triage › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Triage › Issue document
Opened from: My work › Open record › Triage › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Triage › Refer
Opened from: My work › Open record › Triage › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Triage › Follow-up
Opened from: My work › Open record › Triage › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Triage › Admit
Opened from: My work › Open record › Triage › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Vitals › Record vitals
Opened from: My work › Open record › Vitals › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Vitals › Issue document
Opened from: My work › Open record › Vitals › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Vitals › Refer
Opened from: My work › Open record › Vitals › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Vitals › Follow-up
Opened from: My work › Open record › Vitals › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Vitals › Admit
Opened from: My work › Open record › Vitals › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Results › Record vitals
Opened from: My work › Open record › Results › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Results › Issue document
Opened from: My work › Open record › Results › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Results › Refer
Opened from: My work › Open record › Results › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Results › Follow-up
Opened from: My work › Open record › Results › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Results › Admit
Opened from: My work › Open record › Results › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Orders & prescriptions › Record vitals
Opened from: My work › Open record › Orders & prescriptions › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Orders & prescriptions › Issue document
Opened from: My work › Open record › Orders & prescriptions › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Orders & prescriptions › Refer
Opened from: My work › Open record › Orders & prescriptions › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Orders & prescriptions › Follow-up
Opened from: My work › Open record › Orders & prescriptions › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Orders & prescriptions › Admit
Opened from: My work › Open record › Orders & prescriptions › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Problems & allergies › Record vitals
Opened from: My work › Open record › Problems & allergies › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Problems & allergies › Issue document
Opened from: My work › Open record › Problems & allergies › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Problems & allergies › Refer
Opened from: My work › Open record › Problems & allergies › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Problems & allergies › Follow-up
Opened from: My work › Open record › Problems & allergies › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Problems & allergies › Admit
Opened from: My work › Open record › Problems & allergies › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Notes › Record vitals
Opened from: My work › Open record › Notes › Record vitals. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Notes › Issue document
Opened from: My work › Open record › Notes › Issue document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Ambulance dispatch order; Ambulance clinical run sheet; Patient interfacility transport authorization; Ambulance equipment safety checklist; Medical oxygen usage log; Medical transport passenger manifest; Transport recipient acknowledgment; Medical transport billing voucher; Ambulance decontamination record; Transfusion record; Blood component request; Transfusion consent form; Pretransfusion compatibility report; Crossmatch verification worksheet; Blood issue and collection register; Blood product bag identification label; Suspected transfusion reaction report; Blood component stock and temperature log; Blood unit return and quarantine record; Transfusion traceability and recipient reconciliation; Signed consent copy; General consent to examination and treatment; Surgical procedure consent; Anesthesia consent; Blood transfusion consent; Contrast medium consent; Infectious disease test consent where required; Clinical research participation consent; Telemedicine consultation consent; Health data sharing consent |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |
|  | textarea |  |  |

### My work › Open record › Notes › Refer
Opened from: My work › Open record › Notes › Refer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Marie T.; Paul N.; Alice F.; Daniel M.; Ruth E.; Samuel K.; Esther M.; Joseph B.; Grace N.; Peter A.; Louis B.; Sarah K. |
|  | select |  | Cardiology · Regional Hospital; Surgery · this hospital; Obstetrics · this hospital; Paediatrics · this hospital; Radiology · Central Hospital; Physiotherapy · this hospital |
|  | textarea |  |  |

### My work › Open record › Notes › Follow-up
Opened from: My work › Open record › Notes › Follow-up. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### My work › Open record › Notes › Admit
Opened from: My work › Open record › Notes › Admit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

## Documents, previews and other dialogs

- 1 (from Consultations › Clinical workspace): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 2 (from Consultations › Encounter overview): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 3 (from Consultations › Note editor): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 4 (from Consultations › Note signing review): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 5 (from Consultations › Signed notes and amendments): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 6 (from Consultations › Diagnosis and problem list): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 7 (from Consultations › Observation capture): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 8 (from Consultations › Observation verification queue): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 9 (from Consultations › Observation verification): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 10 (from Consultations › Longitudinal measurements): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 11 (from Consultations › Allergy summary): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 12 (from Consultations › Allergy entry): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 13 (from Consultations › Allergy reconciliation): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 14 (from Consultations › Specialty worklist): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 15 (from Consultations › Specialty enrolment): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 16 (from Consultations › Specialty overview): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 17 (from Consultations › Specialty outcome and closure): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 18 (from Consultations › Obstetrics and gynecology assessment): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 19 (from Consultations › Pediatrics and neonatology assessment): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- 20 (from Consultations › Cardiology assessment): Close, View triage summary, Hand over to a colleague, Mark as did not attend
- My work › EN (from My work › EN): Close, English, Français
- My work › 2 (from My work › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Resume consultation (from My work › Resume consultation): Close, Marie T. Female · 34 years · MRN MC-00124 · Fever and headache Paused Notes Tests sent Results Diagnosis Prescription Resume, Louis B. Male · 55 years · MRN MC-00111 · Result review Waiting for laboratory Notes Tests sent Results Diagnosis Prescription Resume · since 09:40
- My work › Review result (from My work › Review result): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Grace N. MRN: MC-00147 Laboratory result (critical) Review required (from My work › Grace N. MRN: MC-00147 Laboratory result (critical) Review required): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- Patient queue › EN (from Patient queue › EN): Close, English, Français
- Patient queue › 2 (from Patient queue › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient queue › More (from Patient queue › More): Close, Open record, Health record, Start consultation, Prescribe or order, Book appointment, Refer, Message a colleague
- Consultations › EN (from Consultations › EN): Close, English, Français
- Consultations › 2 (from Consultations › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › EN (from Appointments › EN): Close, English, Français
- Appointments › 2 (from Appointments › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Book appointment (from Appointments › Book appointment): Close, Marie T. Female · 34 years, Paul N. Male · 58 years, Alice F. Female · 27 years, Daniel M. Male · 42 years, Ruth E. Female · 51 years, Samuel K. Male · 66 years, Esther M. Female · 9 years, Joseph B. Male · 8 years, Grace N. Female · 47 years, Peter A. Male · 39 years, Louis B. Male · 55 years
- Follow-ups › EN (from Follow-ups › EN): Close, English, Français
- Follow-ups › 2 (from Follow-ups › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Follow-ups › Details (from Follow-ups › Details): Close
- Inpatients › EN (from Inpatients › EN): Close, English, Français
- Inpatients › 2 (from Inpatients › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ward & beds › EN (from Ward & beds › EN): Close, English, Français
- Ward & beds › 2 (from Ward & beds › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ward & beds › Bed 6 Cleaning Being cleaned (from Ward & beds › Bed 6 Cleaning Being cleaned): Close, Cleaning finished
- Results inbox › EN (from Results inbox › EN): Close, English, Français
- Results inbox › 2 (from Results inbox › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › EN (from Patients › EN): Close, English, Français
- Patients › 2 (from Patients › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › More (from Patients › More): Close, Open record, Health record, Start consultation, Prescribe or order, Book appointment, Refer, Message a colleague
- Orders & prescriptions › EN (from Orders & prescriptions › EN): Close, English, Français
- Orders & prescriptions › 2 (from Orders & prescriptions › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Referrals › EN (from Referrals › EN): Close, English, Français
- Referrals › 2 (from Referrals › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Clinical documents › EN (from Clinical documents › EN): Close, English, Français
- Clinical documents › 2 (from Clinical documents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My workday › EN (from My workday › EN): Close, English, Français
- My workday › 2 (from My workday › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › EN (from Tasks › EN): Close, English, Français
- Tasks › 2 (from Tasks › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › EN (from Team & roster › EN): Close, English, Français
- Team & roster › 2 (from Team & roster › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › EN (from Reports › EN): Close, English, Français
- Reports › 2 (from Reports › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Print (from Reports › Print): Close, A4, A5, 80 mm, FR + EN, Français, English, Original, Duplicate, Print, Export a copy
- Handover › EN (from Handover › EN): Close, English, Français
- Handover › 2 (from Handover › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Incidents › EN (from Incidents › EN): Close, English, Français
- Incidents › 2 (from Incidents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Help › EN (from Help › EN): Close, English, Français
- Help › 2 (from Help › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Stock requests › EN (from Stock requests › EN): Close, English, Français
- Stock requests › 2 (from Stock requests › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › EN (from My work › My profile › EN): Close, English, Français
- My work › My profile › 2 (from My work › My profile › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Attend next patient › EN (from My work › Attend next patient › EN): Close, English, Français
- My work › Attend next patient › 2 (from My work › Attend next patient › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Awaiting investigations 3 › EN (from My work › Awaiting investigations 3 › EN): Close, English, Français
- My work › Awaiting investigations 3 › 2 (from My work › Awaiting investigations 3 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Results to review 7 › EN (from My work › Results to review 7 › EN): Close, English, Français
- My work › Results to review 7 › 2 (from My work › Results to review 7 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Awaiting investigations (3) › EN (from My work › Awaiting investigations (3) › EN): Close, English, Français
- My work › Awaiting investigations (3) › 2 (from My work › Awaiting investigations (3) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Awaiting investigations (3) › Resume consultation (from My work › Awaiting investigations (3) › Resume consultation): Close, Joseph B. Male · 8 years · MRN MC-00138 · Wound dressing review Paused Notes Tests sent Results Diagnosis Prescription Resume, Louis B. Male · 55 years · MRN MC-00111 · Result review Waiting for laboratory Notes Tests sent Results Diagnosis Prescription Resume · since 09:40, Marie T. Female · 34 years · MRN MC-00124 · Fever and headache Paused Notes Tests sent Results Diagnosis Prescription Resume, Paul N. Male · 58 years · MRN MC-00125 · Chest discomfort Paused Notes Tests sent Results Diagnosis Prescription Resume, Alice F. Female · 27 years · MRN MC-00128 · Abdominal pain Paused Notes Tests sent Results Diagnosis Prescription Resume, Daniel M. Male · 42 years · MRN MC-00129 · Persistent cough Paused Notes Tests sent Results Diagnosis Prescription Resume, Ruth E. Female · 51 years · MRN MC-00131 · Dizziness Paused Notes Tests sent Results Diagnosis Prescription Resume, Samuel K. Male · 66 years · MRN MC-00133 · Blood pressure check Paused Notes Tests sent Results Diagnosis Prescription Resume, Esther M. Female · 9 years · MRN MC-00136 · Sore throat Paused Notes Tests sent Results Diagnosis Prescription Resume
- My work › Awaiting investigations (3) › Review result (from My work › Awaiting investigations (3) › Review result): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Awaiting investigations (3) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required (from My work › Awaiting investigations (3) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Results ready (7) › EN (from My work › Results ready (7) › EN): Close, English, Français
- My work › Results ready (7) › 2 (from My work › Results ready (7) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Results ready (7) › Resume consultation (from My work › Results ready (7) › Resume consultation): Close, Ruth E. Female · 51 years · MRN MC-00131 · Dizziness Paused Notes Tests sent Results Diagnosis Prescription Resume, Louis B. Male · 55 years · MRN MC-00111 · Result review Waiting for laboratory Notes Tests sent Results Diagnosis Prescription Resume · since 09:40, Marie T. Female · 34 years · MRN MC-00124 · Fever and headache Paused Notes Tests sent Results Diagnosis Prescription Resume, Paul N. Male · 58 years · MRN MC-00125 · Chest discomfort Paused Notes Tests sent Results Diagnosis Prescription Resume, Alice F. Female · 27 years · MRN MC-00128 · Abdominal pain Paused Notes Tests sent Results Diagnosis Prescription Resume, Daniel M. Male · 42 years · MRN MC-00129 · Persistent cough Paused Notes Tests sent Results Diagnosis Prescription Resume, Samuel K. Male · 66 years · MRN MC-00133 · Blood pressure check Paused Notes Tests sent Results Diagnosis Prescription Resume, Esther M. Female · 9 years · MRN MC-00136 · Sore throat Paused Notes Tests sent Results Diagnosis Prescription Resume, Joseph B. Male · 8 years · MRN MC-00138 · Wound dressing review Paused Notes Tests sent Results Diagnosis Prescription Resume
- My work › Results ready (7) › Review result (from My work › Results ready (7) › Review result): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Results ready (7) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required (from My work › Results ready (7) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Completed (3) › EN (from My work › Completed (3) › EN): Close, English, Français
- My work › Completed (3) › 2 (from My work › Completed (3) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Completed (3) › Resume consultation (from My work › Completed (3) › Resume consultation): Close, Grace N. Female · 47 years · MRN MC-00147 · Weakness Paused Notes Tests sent Results Diagnosis Prescription Resume, Louis B. Male · 55 years · MRN MC-00111 · Result review Waiting for laboratory Notes Tests sent Results Diagnosis Prescription Resume · since 09:40, Marie T. Female · 34 years · MRN MC-00124 · Fever and headache Paused Notes Tests sent Results Diagnosis Prescription Resume, Paul N. Male · 58 years · MRN MC-00125 · Chest discomfort Paused Notes Tests sent Results Diagnosis Prescription Resume, Alice F. Female · 27 years · MRN MC-00128 · Abdominal pain Paused Notes Tests sent Results Diagnosis Prescription Resume, Daniel M. Male · 42 years · MRN MC-00129 · Persistent cough Paused Notes Tests sent Results Diagnosis Prescription Resume, Samuel K. Male · 66 years · MRN MC-00133 · Blood pressure check Paused Notes Tests sent Results Diagnosis Prescription Resume, Esther M. Female · 9 years · MRN MC-00136 · Sore throat Paused Notes Tests sent Results Diagnosis Prescription Resume, Joseph B. Male · 8 years · MRN MC-00138 · Wound dressing review Paused Notes Tests sent Results Diagnosis Prescription Resume, Ruth E. Female · 51 years · MRN MC-00131 · Dizziness Paused Notes Tests sent Results Diagnosis Prescription Resume
- My work › Completed (3) › Review result (from My work › Completed (3) › Review result): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Completed (3) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required (from My work › Completed (3) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Louis B. MRN: MC-00111 Review lab results 09:30 › EN (from My work › Louis B. MRN: MC-00111 Review lab results 09:30 › EN): Close, English, Français
- My work › Louis B. MRN: MC-00111 Review lab results 09:30 › 2 (from My work › Louis B. MRN: MC-00111 Review lab results 09:30 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Louis B. MRN: MC-00111 Review lab results 09:30 › Details (from My work › Louis B. MRN: MC-00111 Review lab results 09:30 › Details): Close
- My work › Open record › EN (from My work › Open record › EN): Close, English, Français
- My work › Open record › 2 (from My work › Open record › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Print summary (from My work › Open record › Print summary): Close, Print
- My work › Open record › Preview (from My work › Open record › Preview): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- Patient queue › Queue and handover › EN (from Patient queue › Queue and handover › EN): Close, English, Français
- Patient queue › Queue and handover › 2 (from Patient queue › Queue and handover › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient queue › Queue and handover › More (from Patient queue › Queue and handover › More): Close, Open record, Health record, Start consultation, Prescribe or order, Book appointment, Refer, Message a colleague
- Patient queue › Encounter worklist › EN (from Patient queue › Encounter worklist › EN): Close, English, Français
- Patient queue › Encounter worklist › 2 (from Patient queue › Encounter worklist › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient queue › Encounter worklist › More (from Patient queue › Encounter worklist › More): Close, Open record, Health record, Start consultation, Prescribe or order, Book appointment, Refer, Message a colleague
- Patient queue › Emergency intake › EN (from Patient queue › Emergency intake › EN): Close, English, Français
- Patient queue › Emergency intake › 2 (from Patient queue › Emergency intake › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient queue › Triage assessment › EN (from Patient queue › Triage assessment › EN): Close, English, Français
- Patient queue › Triage assessment › 2 (from Patient queue › Triage assessment › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient queue › Triage reassessment › EN (from Patient queue › Triage reassessment › EN): Close, English, Français
- Patient queue › Triage reassessment › 2 (from Patient queue › Triage reassessment › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Consultations › Specialty assessment › EN (from Consultations › Specialty assessment › EN): Close, English, Français
- Consultations › Specialty assessment › 2 (from Consultations › Specialty assessment › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Consultations › Signed today (3) › EN (from Consultations › Signed today (3) › EN): Close, English, Français
- Consultations › Signed today (3) › 2 (from Consultations › Signed today (3) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Sat 5 Dec 1 booked › EN (from Appointments › Sat 5 Dec 1 booked › EN): Close, English, Français
- Appointments › Sat 5 Dec 1 booked › 2 (from Appointments › Sat 5 Dec 1 booked › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Sat 5 Dec 1 booked › Book appointment (from Appointments › Sat 5 Dec 1 booked › Book appointment): Close, Marie T. Female · 34 years, Paul N. Male · 58 years, Alice F. Female · 27 years, Daniel M. Male · 42 years, Ruth E. Female · 51 years, Samuel K. Male · 66 years, Esther M. Female · 9 years, Joseph B. Male · 8 years, Grace N. Female · 47 years, Peter A. Male · 39 years, Louis B. Male · 55 years
- Appointments › Wed 9 Dec 0 booked › EN (from Appointments › Wed 9 Dec 0 booked › EN): Close, English, Français
- Appointments › Wed 9 Dec 0 booked › 2 (from Appointments › Wed 9 Dec 0 booked › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Wed 9 Dec 0 booked › Book appointment (from Appointments › Wed 9 Dec 0 booked › Book appointment): Close, Marie T. Female · 34 years, Paul N. Male · 58 years, Alice F. Female · 27 years, Daniel M. Male · 42 years, Ruth E. Female · 51 years, Samuel K. Male · 66 years, Esther M. Female · 9 years, Joseph B. Male · 8 years, Grace N. Female · 47 years, Peter A. Male · 39 years, Louis B. Male · 55 years
- Inpatients › Ward round › EN (from Inpatients › Ward round › EN): Close, English, Français
- Inpatients › Ward round › 2 (from Inpatients › Ward round › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inpatients › Theatre list › EN (from Inpatients › Theatre list › EN): Close, English, Français
- Inpatients › Theatre list › 2 (from Inpatients › Theatre list › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inpatients › Death record › EN (from Inpatients › Death record › EN): Close, English, Français
- Inpatients › Death record › 2 (from Inpatients › Death record › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- HÔPITAL PADRE PIO (from Inpatients › Death record › Preview death confirmation): Paper copy, Close
- Inpatients › Admit or transfer › EN (from Inpatients › Admit or transfer › EN): Close, English, Français
- Inpatients › Admit or transfer › 2 (from Inpatients › Admit or transfer › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inpatients › Discharge › EN (from Inpatients › Discharge › EN): Close, English, Français
- Inpatients › Discharge › 2 (from Inpatients › Discharge › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inpatients › Discharges (0) › EN (from Inpatients › Discharges (0) › EN): Close, English, Français
- Inpatients › Discharges (0) › 2 (from Inpatients › Discharges (0) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ward & beds › Admit or transfer › EN (from Ward & beds › Admit or transfer › EN): Close, English, Français
- Ward & beds › Admit or transfer › 2 (from Ward & beds › Admit or transfer › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Results inbox › Waiting (2) › EN (from Results inbox › Waiting (2) › EN): Close, English, Français
- Results inbox › Waiting (2) › 2 (from Results inbox › Waiting (2) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Consent › EN (from Patients › Consent › EN): Close, English, Français
- Patients › Consent › 2 (from Patients › Consent › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Register patient › EN (from Patients › Register patient › EN): Close, English, Français
- Patients › Register patient › 2 (from Patients › Register patient › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Health record › EN (from Patients › Health record › EN): Close, English, Français
- Patients › Health record › 2 (from Patients › Health record › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Emergency access › EN (from Patients › Emergency access › EN): Close, English, Français
- Patients › Emergency access › 2 (from Patients › Emergency access › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Patient identity profile › EN (from Patients › Patient identity profile › EN): Close, English, Français
- Patients › Patient identity profile › 2 (from Patients › Patient identity profile › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Patient identity profile › View history (from Patients › Patient identity profile › View history): Close
- Patients › Patient identity profile › More (from Patients › Patient identity profile › More): Close, Open record, Health record, Start consultation, Prescribe or order, Book appointment, Refer, Message a colleague
- Orders & prescriptions › Transfusion › EN (from Orders & prescriptions › Transfusion › EN): Close, English, Français
- Orders & prescriptions › Transfusion › 2 (from Orders & prescriptions › Transfusion › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Referrals › To answer (1) › EN (from Referrals › To answer (1) › EN): Close, English, Français
- Referrals › To answer (1) › 2 (from Referrals › To answer (1) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Referrals › Declined (1) › EN (from Referrals › Declined (1) › EN): Close, English, Français
- Referrals › Declined (1) › 2 (from Referrals › Declined (1) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Referrals › Declined (1) › Open (from Referrals › Declined (1) › Open): Close, Correct and send again, Close referral, Print letter, Open patient record
- Referrals › Closed (0) › EN (from Referrals › Closed (0) › EN): Close, English, Français
- Referrals › Closed (0) › 2 (from Referrals › Closed (0) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Clinical documents › New sick certificate › EN (from Clinical documents › New sick certificate › EN): Close, English, Français
- Clinical documents › New sick certificate › 2 (from Clinical documents › New sick certificate › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Clinical documents › New discharge summary › EN (from Clinical documents › New discharge summary › EN): Close, English, Français
- Clinical documents › New discharge summary › 2 (from Clinical documents › New discharge summary › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Clinical documents › New referral letter › EN (from Clinical documents › New referral letter › EN): Close, English, Français
- Clinical documents › New referral letter › 2 (from Clinical documents › New referral letter › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Clinical documents › New medical report › EN (from Clinical documents › New medical report › EN): Close, English, Français
- Clinical documents › New medical report › 2 (from Clinical documents › New medical report › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Clinical documents › Open › EN (from Clinical documents › Open › EN): Close, English, Français
- Clinical documents › Open › 2 (from Clinical documents › Open › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- DISCHARGE SUMMARY (from Clinical documents › Open › Print): Close, Print
- My workday › Ask for leave or a swap › EN (from My workday › Ask for leave or a swap › EN): Close, English, Français
- My workday › Ask for leave or a swap › 2 (from My workday › Ask for leave or a swap › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Report incident › EN (from Tasks › Report incident › EN): Close, English, Français
- Tasks › Report incident › 2 (from Tasks › Report incident › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Missed (2) › EN (from Tasks › Missed (2) › EN): Close, English, Français
- Tasks › Missed (2) › 2 (from Tasks › Missed (2) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › I assigned (2) › EN (from Tasks › I assigned (2) › EN): Close, English, Français
- Tasks › I assigned (2) › 2 (from Tasks › I assigned (2) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Completed (1) › EN (from Tasks › Completed (1) › EN): Close, English, Français
- Tasks › Completed (1) › 2 (from Tasks › Completed (1) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › Messages › EN (from Team & roster › Messages › EN): Close, English, Français
- Team & roster › Messages › 2 (from Team & roster › Messages › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › Week roster › EN (from Team & roster › Week roster › EN): Close, English, Français
- Team & roster › Week roster › 2 (from Team & roster › Week roster › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › Week roster › Print roster (from Team & roster › Week roster › Print roster): Close, Print
- Reports › Patients & waiting › EN (from Reports › Patients & waiting › EN): Close, English, Français
- Reports › Patients & waiting › 2 (from Reports › Patients & waiting › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Patients & waiting › Print (from Reports › Patients & waiting › Print): Close, A4, A5, 80 mm, FR + EN, Français, English, Original, Duplicate, Print, Export a copy
- Reports › Documents › EN (from Reports › Documents › EN): Close, English, Français
- Reports › Documents › 2 (from Reports › Documents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Documents › Print (from Reports › Documents › Print): Close, A4, A5, 80 mm, FR + EN, Français, English, Original, Duplicate, Print, Export a copy
- Reports › Documents › Preview (from Reports › Documents › Preview): Close, A4, A5, 80 mm, FR + EN, Français, English, Original, Duplicate, Print, Export a copy
- Handover › Write handover › EN (from Handover › Write handover › EN): Close, English, Français
- Handover › Write handover › 2 (from Handover › Write handover › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › Open › EN (from Handover › Open › EN): Close, English, Français
- Handover › Open › 2 (from Handover › Open › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › Open › Print (from Handover › Open › Print): Close, Print
- Incidents › Open › EN (from Incidents › Open › EN): Close, English, Français
- Incidents › Open › 2 (from Incidents › Open › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Incidents › Open › Print report (from Incidents › Open › Print report): Close, Print
- Incidents › Open › Open (from Incidents › Open › Open): Close
- My work › My profile › Mobile view › EN (from My work › My profile › Mobile view › EN): Close, English, Français
- My work › My profile › Mobile view › 2 (from My work › My profile › Mobile view › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Staff ID card › EN (from My work › My profile › Staff ID card › EN): Close, English, Français
- My work › My profile › Staff ID card › 2 (from My work › My profile › Staff ID card › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Staff ID card › Print card (from My work › My profile › Staff ID card › Print card): Close, Print
- My work › My profile › Schedule › EN (from My work › My profile › Schedule › EN): Close, English, Français
- My work › My profile › Schedule › 2 (from My work › My profile › Schedule › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Schedule › Print (from My work › My profile › Schedule › Print): Close, Print
- My work › My profile › Leave › EN (from My work › My profile › Leave › EN): Close, English, Français
- My work › My profile › Leave › 2 (from My work › My profile › Leave › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Employment contract › EN (from My work › My profile › Employment contract › EN): Close, English, Français
- My work › My profile › Employment contract › 2 (from My work › My profile › Employment contract › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › My pay › EN (from My work › My profile › My pay › EN): Close, English, Français
- My work › My profile › My pay › 2 (from My work › My profile › My pay › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Licence & qualifications › EN (from My work › My profile › Licence & qualifications › EN): Close, English, Français
- My work › My profile › Licence & qualifications › 2 (from My work › My profile › Licence & qualifications › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Privileges › EN (from My work › My profile › Privileges › EN): Close, English, Français
- My work › My profile › Privileges › 2 (from My work › My profile › Privileges › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Signature & stamp › EN (from My work › My profile › Signature & stamp › EN): Close, English, Français
- My work › My profile › Signature & stamp › 2 (from My work › My profile › Signature & stamp › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Activity › EN (from My work › My profile › Activity › EN): Close, English, Français
- My work › My profile › Activity › 2 (from My work › My profile › Activity › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Preferences › EN (from My work › My profile › Preferences › EN): Close, English, Français
- My work › My profile › Preferences › 2 (from My work › My profile › Preferences › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › My profile › Security › EN (from My work › My profile › Security › EN): Close, English, Français
- My work › My profile › Security › 2 (from My work › My profile › Security › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Awaiting investigations (3) › Waiting (0) › EN (from My work › Awaiting investigations (3) › Waiting (0) › EN): Close, English, Français
- My work › Awaiting investigations (3) › Waiting (0) › 2 (from My work › Awaiting investigations (3) › Waiting (0) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Awaiting investigations (3) › Waiting (0) › Resume consultation (from My work › Awaiting investigations (3) › Waiting (0) › Resume consultation): Close, Marie T. Female · 34 years · MRN MC-00124 · Fever and headache Paused Notes Tests sent Results Diagnosis Prescription Resume, Louis B. Male · 55 years · MRN MC-00111 · Result review Waiting for laboratory Notes Tests sent Results Diagnosis Prescription Resume · since 09:40, Paul N. Male · 58 years · MRN MC-00125 · Chest discomfort Paused Notes Tests sent Results Diagnosis Prescription Resume, Alice F. Female · 27 years · MRN MC-00128 · Abdominal pain Paused Notes Tests sent Results Diagnosis Prescription Resume, Samuel K. Male · 66 years · MRN MC-00133 · Blood pressure check Paused Notes Tests sent Results Diagnosis Prescription Resume, Esther M. Female · 9 years · MRN MC-00136 · Sore throat Paused Notes Tests sent Results Diagnosis Prescription Resume, Joseph B. Male · 8 years · MRN MC-00138 · Wound dressing review Paused Notes Tests sent Results Diagnosis Prescription Resume, Ruth E. Female · 51 years · MRN MC-00131 · Dizziness Paused Notes Tests sent Results Diagnosis Prescription Resume, Grace N. Female · 47 years · MRN MC-00147 · Weakness Paused Notes Tests sent Results Diagnosis Prescription Resume, Peter A. Male · 39 years · MRN MC-00139 · Abdominal pain Paused Notes Tests sent Results Diagnosis Prescription Resume, Daniel M. Male · 42 years · MRN MC-00129 · Persistent cough Paused Notes Tests sent Results Diagnosis Prescription Resume
- My work › Awaiting investigations (3) › Waiting (0) › Review result (from My work › Awaiting investigations (3) › Waiting (0) › Review result): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Awaiting investigations (3) › Waiting (0) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required (from My work › Awaiting investigations (3) › Waiting (0) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Open record › Triage › EN (from My work › Open record › Triage › EN): Close, English, Français
- My work › Open record › Triage › 2 (from My work › Open record › Triage › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Triage › Print summary (from My work › Open record › Triage › Print summary): Close, Print
- My work › Open record › Vitals › EN (from My work › Open record › Vitals › EN): Close, English, Français
- My work › Open record › Vitals › 2 (from My work › Open record › Vitals › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Vitals › Print summary (from My work › Open record › Vitals › Print summary): Close, Print
- My work › Open record › Results › EN (from My work › Open record › Results › EN): Close, English, Français
- My work › Open record › Results › 2 (from My work › Open record › Results › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Results › Print summary (from My work › Open record › Results › Print summary): Close, Print
- My work › Open record › Results › Preview (from My work › Open record › Results › Preview): Close, Acknowledge critical result, Prescribe, Order a repeat test, Write a note, Call the patient back, Refer, Open patient record, Print
- My work › Open record › Orders & prescriptions › EN (from My work › Open record › Orders & prescriptions › EN): Close, English, Français
- My work › Open record › Orders & prescriptions › 2 (from My work › Open record › Orders & prescriptions › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Orders & prescriptions › Print summary (from My work › Open record › Orders & prescriptions › Print summary): Close, Print
- My work › Open record › Orders & prescriptions › Preview (from My work › Open record › Orders & prescriptions › Preview): Close, Sign and send to pharmacy, Change, Hold, Cancel, Print
- My work › Open record › Problems & allergies › EN (from My work › Open record › Problems & allergies › EN): Close, English, Français
- My work › Open record › Problems & allergies › 2 (from My work › Open record › Problems & allergies › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Problems & allergies › Print summary (from My work › Open record › Problems & allergies › Print summary): Close, Print
- My work › Open record › Notes › EN (from My work › Open record › Notes › EN): Close, English, Français
- My work › Open record › Notes › 2 (from My work › Open record › Notes › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Open record › Notes › Print summary (from My work › Open record › Notes › Print summary): Close, Print
- My work › Open record › Notes › Preview (from My work › Open record › Notes › Preview): Close, Sign note, Edit, Add amendment, Print

## Items drawn

1 roles, 85 screens, 91 forms, 253 documents and dialogs.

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
- [ ] Patient queue
- [ ] Consultations
- [ ] Appointments
- [ ] Follow-ups
- [ ] Inpatients
- [ ] Ward & beds
- [ ] Results inbox
- [ ] Patients
- [ ] Orders & prescriptions
- [ ] Referrals
- [ ] Clinical documents
- [ ] My workday
- [ ] Tasks
- [ ] Team & roster
- [ ] Reports
- [ ] Handover
- [ ] Incidents
- [ ] Help
- [ ] Stock requests
- [ ] My work › My work › My profile
- [ ] My work › My work › Find patient
- [ ] My work › Orders & prescriptions
- [ ] My work › My work › Awaiting investigations (#)
- [ ] My work › My work › Results ready (#)
- [ ] My work › My work › Completed (#)
- [ ] My work › Follow-ups
- [ ] My work › My work › Open record
- [ ] Patient queue › Patient queue › My profile
- [ ] Patient queue › Patient queue › Queue and handover
- [ ] Patient queue › Patient queue › Encounter worklist
- [ ] Consultations › Consultations › My profile
- [ ] Consultations › Consultations
- [ ] Appointments › Appointments
- [ ] Follow-ups › Follow-ups › My profile
- [ ] Inpatients › Inpatients › My profile
- [ ] Inpatients › Inpatients › Ward round
- [ ] Inpatients › Theatre list
- [ ] Inpatients › Admission and transfer
- [ ] Inpatients › Discharge
- [ ] Ward & beds › Ward & beds › Ward round
- [ ] Ward & beds › Theatre list
- [ ] Ward & beds › Admission and transfer
- [ ] Ward & beds › Discharge
- [ ] Ward & beds › Inpatients
- [ ] Results inbox › Results inbox › My profile
- [ ] Results inbox › Results inbox
- [ ] Patients › Patients › My profile
- [ ] Patients › Patient consent
- [ ] Patients › Health record
- [ ] Patients › Emergency access
- [ ] Patients › Patients › Patient identity profile
- [ ] Patients › Patients › Open record
- [ ] Orders & prescriptions › Orders & prescriptions › My profile
- [ ] Referrals › Referrals › My profile
- [ ] Referrals › Referrals › To answer (#)
- [ ] Clinical documents › Clinical documents › My profile
- [ ] Clinical documents › Discharge summary · DOC-#
- [ ] My workday › My workday › Back
- [ ] My workday › Inpatients
- [ ] My workday › Team & roster
- [ ] Team & roster › Team & roster › My profile
- [ ] Team & roster › Team & roster
- [ ] Team & roster › Team & roster (2)
- [ ] Reports › Reports › My profile
- [ ] Reports › My reports
- [ ] Handover › Handover › My profile
- [ ] Incidents › Incidents › My profile
- [ ] Incidents › INC-#· Near miss
- [ ] Help › Help › Back
- [ ] My work › My work › My profile › Leave
- [ ] My work › My work › My profile › Employment contract
- [ ] My work › My work › My profile › My pay
- [ ] My work › My work › My profile › Licence & qualifications
- [ ] My work › My work › My profile › Privileges
- [ ] My work › My work › My profile › Activity
- [ ] My work › Results inbox
- [ ] My work › Results inbox (2)
- [ ] My work › My work › Awaiting investigations (#) › Attend next patient
- [ ] My work › My work › Open record › Triage
- [ ] My work › My work › Open record › Vitals
- [ ] My work › My work › Open record › Results
- [ ] My work › My work › Open record › Orders & prescriptions
- [ ] My work › My work › Open record › Problems & allergies
- [ ] My work › My work › Open record › Notes

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] My work › Today, 4 Dec 2026
- [ ] Patient queue › Today, 4 Dec 2026
- [ ] Patient queue › Attend
- [ ] Follow-ups › Book follow-up
- [ ] Inpatients › Admit a patient
- [ ] Inpatients › Open
- [ ] Ward & beds › Admit a patient
- [ ] Ward & beds › Bed 1 Free Ready for a patient
- [ ] Ward & beds › Bed 2 Reserved Held for an admission
- [ ] Ward & beds › Bed 3 Occupied Ruth E. Day 3 · Severe hypertension
- [ ] Ward & beds › Bed 4 Occupied Samuel K. Day 2 · Chest infection
- [ ] Ward & beds › Bed 1 Occupied Grace N. Day 1 · High potassium
- [ ] Patients › Today, 4 Dec 2026
- [ ] Orders & prescriptions › New order
- [ ] Orders & prescriptions › Open
- [ ] Referrals › Refer a patient
- [ ] Tasks › New task
- [ ] Tasks › Details
- [ ] Incidents › Open task
- [ ] My work › My profile › Request a change
- [ ] My work › Awaiting investigations 3 › New order
- [ ] My work › Awaiting investigations 3 › Open
- [ ] My work › Awaiting investigations (3) › Today, 4 Dec 2026
- [ ] My work › Results ready (7) › Today, 4 Dec 2026
- [ ] My work › Completed (3) › Today, 4 Dec 2026
- [ ] My work › Louis B. MRN: MC-00111 Review lab results 09:30 › Book follow-up
- [ ] My work › Open record › Record vitals
- [ ] My work › Open record › Issue document
- [ ] My work › Open record › Refer
- [ ] My work › Open record › Follow-up
- [ ] My work › Open record › Admit
- [ ] Patient queue › Queue and handover › Today, 4 Dec 2026
- [ ] Patient queue › Queue and handover › Hand over
- [ ] Patient queue › Encounter worklist › Today, 4 Dec 2026
- [ ] Patient queue › Encounter worklist › Open
- [ ] Patient queue › Emergency intake › Today, 4 Dec 2026
- [ ] Patient queue › Triage assessment › Today, 4 Dec 2026
- [ ] Patient queue › Triage reassessment › Today, 4 Dec 2026
- [ ] Appointments › Sat 5 Dec 1 booked › Open
- [ ] Inpatients › Theatre list › Checklist
- [ ] Inpatients › Discharges (0) › Admit a patient
- [ ] Patients › Patient identity profile › Today, 4 Dec 2026
- [ ] Referrals › To answer (1) › Refer a patient
- [ ] Referrals › To answer (1) › Answer
- [ ] Referrals › Declined (1) › Refer a patient
- [ ] Referrals › Closed (0) › Refer a patient
- [ ] Clinical documents › Open › Send to patient
- [ ] My workday › Ask for leave or a swap › Ask for a swap
- [ ] Tasks › Missed (2) › New task
- [ ] Tasks › Missed (2) › Done
- [ ] Tasks › Missed (2) › Details
- [ ] Tasks › I assigned (2) › New task
- [ ] Tasks › I assigned (2) › Details
- [ ] Tasks › Completed (1) › New task
- [ ] Tasks › Completed (1) › Details
- [ ] My work › My profile › Employment contract › Ask HR
- [ ] My work › My profile › My pay › Show amounts
- [ ] My work › My profile › My pay › View payslip
- [ ] My work › My profile › Licence & qualifications › Upload
- [ ] My work › My profile › Signature & stamp › Upload
- [ ] My work › Awaiting investigations (3) › Waiting (0) › Today, 4 Dec 2026
- [ ] My work › Open record › Triage › Record vitals
- [ ] My work › Open record › Triage › Issue document
- [ ] My work › Open record › Triage › Refer
- [ ] My work › Open record › Triage › Follow-up
- [ ] My work › Open record › Triage › Admit
- [ ] My work › Open record › Vitals › Record vitals
- [ ] My work › Open record › Vitals › Issue document
- [ ] My work › Open record › Vitals › Refer
- [ ] My work › Open record › Vitals › Follow-up
- [ ] My work › Open record › Vitals › Admit
- [ ] My work › Open record › Results › Record vitals
- [ ] My work › Open record › Results › Issue document
- [ ] My work › Open record › Results › Refer
- [ ] My work › Open record › Results › Follow-up
- [ ] My work › Open record › Results › Admit
- [ ] My work › Open record › Orders & prescriptions › Record vitals
- [ ] My work › Open record › Orders & prescriptions › Issue document
- [ ] My work › Open record › Orders & prescriptions › Refer
- [ ] My work › Open record › Orders & prescriptions › Follow-up
- [ ] My work › Open record › Orders & prescriptions › Admit
- [ ] My work › Open record › Problems & allergies › Record vitals
- [ ] My work › Open record › Problems & allergies › Issue document
- [ ] My work › Open record › Problems & allergies › Refer
- [ ] My work › Open record › Problems & allergies › Follow-up
- [ ] My work › Open record › Problems & allergies › Admit
- [ ] My work › Open record › Notes › Record vitals
- [ ] My work › Open record › Notes › Issue document
- [ ] My work › Open record › Notes › Refer
- [ ] My work › Open record › Notes › Follow-up
- [ ] My work › Open record › Notes › Admit

### Documents and dialogs
- [ ] 1
- [ ] 2
- [ ] 3
- [ ] 4
- [ ] 5
- [ ] 6
- [ ] 7
- [ ] 8
- [ ] 9
- [ ] 10
- [ ] 11
- [ ] 12
- [ ] 13
- [ ] 14
- [ ] 15
- [ ] 16
- [ ] 17
- [ ] 18
- [ ] 19
- [ ] 20
- [ ] My work › EN
- [ ] My work › 2
- [ ] My work › Resume consultation
- [ ] My work › Review result
- [ ] My work › Grace N. MRN: MC-00147 Laboratory result (critical) Review required
- [ ] Patient queue › EN
- [ ] Patient queue › 2
- [ ] Patient queue › More
- [ ] Consultations › EN
- [ ] Consultations › 2
- [ ] Appointments › EN
- [ ] Appointments › 2
- [ ] Appointments › Book appointment
- [ ] Follow-ups › EN
- [ ] Follow-ups › 2
- [ ] Follow-ups › Details
- [ ] Inpatients › EN
- [ ] Inpatients › 2
- [ ] Ward & beds › EN
- [ ] Ward & beds › 2
- [ ] Ward & beds › Bed 6 Cleaning Being cleaned
- [ ] Results inbox › EN
- [ ] Results inbox › 2
- [ ] Patients › EN
- [ ] Patients › 2
- [ ] Patients › More
- [ ] Orders & prescriptions › EN
- [ ] Orders & prescriptions › 2
- [ ] Referrals › EN
- [ ] Referrals › 2
- [ ] Clinical documents › EN
- [ ] Clinical documents › 2
- [ ] My workday › EN
- [ ] My workday › 2
- [ ] Tasks › EN
- [ ] Tasks › 2
- [ ] Team & roster › EN
- [ ] Team & roster › 2
- [ ] Reports › EN
- [ ] Reports › 2
- [ ] Reports › Print
- [ ] Handover › EN
- [ ] Handover › 2
- [ ] Incidents › EN
- [ ] Incidents › 2
- [ ] Help › EN
- [ ] Help › 2
- [ ] Stock requests › EN
- [ ] Stock requests › 2
- [ ] My work › My profile › EN
- [ ] My work › My profile › 2
- [ ] My work › Attend next patient › EN
- [ ] My work › Attend next patient › 2
- [ ] My work › Awaiting investigations 3 › EN
- [ ] My work › Awaiting investigations 3 › 2
- [ ] My work › Results to review 7 › EN
- [ ] My work › Results to review 7 › 2
- [ ] My work › Awaiting investigations (3) › EN
- [ ] My work › Awaiting investigations (3) › 2
- [ ] My work › Awaiting investigations (3) › Resume consultation
- [ ] My work › Awaiting investigations (3) › Review result
- [ ] My work › Awaiting investigations (3) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required
- [ ] My work › Results ready (7) › EN
- [ ] My work › Results ready (7) › 2
- [ ] My work › Results ready (7) › Resume consultation
- [ ] My work › Results ready (7) › Review result
- [ ] My work › Results ready (7) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required
- [ ] My work › Completed (3) › EN
- [ ] My work › Completed (3) › 2
- [ ] My work › Completed (3) › Resume consultation
- [ ] My work › Completed (3) › Review result
- [ ] My work › Completed (3) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required
- [ ] My work › Louis B. MRN: MC-00111 Review lab results 09:30 › EN
- [ ] My work › Louis B. MRN: MC-00111 Review lab results 09:30 › 2
- [ ] My work › Louis B. MRN: MC-00111 Review lab results 09:30 › Details
- [ ] My work › Open record › EN
- [ ] My work › Open record › 2
- [ ] My work › Open record › Print summary
- [ ] My work › Open record › Preview
- [ ] Patient queue › Queue and handover › EN
- [ ] Patient queue › Queue and handover › 2
- [ ] Patient queue › Queue and handover › More
- [ ] Patient queue › Encounter worklist › EN
- [ ] Patient queue › Encounter worklist › 2
- [ ] Patient queue › Encounter worklist › More
- [ ] Patient queue › Emergency intake › EN
- [ ] Patient queue › Emergency intake › 2
- [ ] Patient queue › Triage assessment › EN
- [ ] Patient queue › Triage assessment › 2
- [ ] Patient queue › Triage reassessment › EN
- [ ] Patient queue › Triage reassessment › 2
- [ ] Consultations › Specialty assessment › EN
- [ ] Consultations › Specialty assessment › 2
- [ ] Consultations › Signed today (3) › EN
- [ ] Consultations › Signed today (3) › 2
- [ ] Appointments › Sat 5 Dec 1 booked › EN
- [ ] Appointments › Sat 5 Dec 1 booked › 2
- [ ] Appointments › Sat 5 Dec 1 booked › Book appointment
- [ ] Appointments › Wed 9 Dec 0 booked › EN
- [ ] Appointments › Wed 9 Dec 0 booked › 2
- [ ] Appointments › Wed 9 Dec 0 booked › Book appointment
- [ ] Inpatients › Ward round › EN
- [ ] Inpatients › Ward round › 2
- [ ] Inpatients › Theatre list › EN
- [ ] Inpatients › Theatre list › 2
- [ ] Inpatients › Death record › EN
- [ ] Inpatients › Death record › 2
- [ ] HÔPITAL PADRE PIO
- [ ] Inpatients › Admit or transfer › EN
- [ ] Inpatients › Admit or transfer › 2
- [ ] Inpatients › Discharge › EN
- [ ] Inpatients › Discharge › 2
- [ ] Inpatients › Discharges (0) › EN
- [ ] Inpatients › Discharges (0) › 2
- [ ] Ward & beds › Admit or transfer › EN
- [ ] Ward & beds › Admit or transfer › 2
- [ ] Results inbox › Waiting (2) › EN
- [ ] Results inbox › Waiting (2) › 2
- [ ] Patients › Consent › EN
- [ ] Patients › Consent › 2
- [ ] Patients › Register patient › EN
- [ ] Patients › Register patient › 2
- [ ] Patients › Health record › EN
- [ ] Patients › Health record › 2
- [ ] Patients › Emergency access › EN
- [ ] Patients › Emergency access › 2
- [ ] Patients › Patient identity profile › EN
- [ ] Patients › Patient identity profile › 2
- [ ] Patients › Patient identity profile › View history
- [ ] Patients › Patient identity profile › More
- [ ] Orders & prescriptions › Transfusion › EN
- [ ] Orders & prescriptions › Transfusion › 2
- [ ] Referrals › To answer (1) › EN
- [ ] Referrals › To answer (1) › 2
- [ ] Referrals › Declined (1) › EN
- [ ] Referrals › Declined (1) › 2
- [ ] Referrals › Declined (1) › Open
- [ ] Referrals › Closed (0) › EN
- [ ] Referrals › Closed (0) › 2
- [ ] Clinical documents › New sick certificate › EN
- [ ] Clinical documents › New sick certificate › 2
- [ ] Clinical documents › New discharge summary › EN
- [ ] Clinical documents › New discharge summary › 2
- [ ] Clinical documents › New referral letter › EN
- [ ] Clinical documents › New referral letter › 2
- [ ] Clinical documents › New medical report › EN
- [ ] Clinical documents › New medical report › 2
- [ ] Clinical documents › Open › EN
- [ ] Clinical documents › Open › 2
- [ ] DISCHARGE SUMMARY
- [ ] My workday › Ask for leave or a swap › EN
- [ ] My workday › Ask for leave or a swap › 2
- [ ] Tasks › Report incident › EN
- [ ] Tasks › Report incident › 2
- [ ] Tasks › Missed (2) › EN
- [ ] Tasks › Missed (2) › 2
- [ ] Tasks › I assigned (2) › EN
- [ ] Tasks › I assigned (2) › 2
- [ ] Tasks › Completed (1) › EN
- [ ] Tasks › Completed (1) › 2
- [ ] Team & roster › Messages › EN
- [ ] Team & roster › Messages › 2
- [ ] Team & roster › Week roster › EN
- [ ] Team & roster › Week roster › 2
- [ ] Team & roster › Week roster › Print roster
- [ ] Reports › Patients & waiting › EN
- [ ] Reports › Patients & waiting › 2
- [ ] Reports › Patients & waiting › Print
- [ ] Reports › Documents › EN
- [ ] Reports › Documents › 2
- [ ] Reports › Documents › Print
- [ ] Reports › Documents › Preview
- [ ] Handover › Write handover › EN
- [ ] Handover › Write handover › 2
- [ ] Handover › Open › EN
- [ ] Handover › Open › 2
- [ ] Handover › Open › Print
- [ ] Incidents › Open › EN
- [ ] Incidents › Open › 2
- [ ] Incidents › Open › Print report
- [ ] Incidents › Open › Open
- [ ] My work › My profile › Mobile view › EN
- [ ] My work › My profile › Mobile view › 2
- [ ] My work › My profile › Staff ID card › EN
- [ ] My work › My profile › Staff ID card › 2
- [ ] My work › My profile › Staff ID card › Print card
- [ ] My work › My profile › Schedule › EN
- [ ] My work › My profile › Schedule › 2
- [ ] My work › My profile › Schedule › Print
- [ ] My work › My profile › Leave › EN
- [ ] My work › My profile › Leave › 2
- [ ] My work › My profile › Employment contract › EN
- [ ] My work › My profile › Employment contract › 2
- [ ] My work › My profile › My pay › EN
- [ ] My work › My profile › My pay › 2
- [ ] My work › My profile › Licence & qualifications › EN
- [ ] My work › My profile › Licence & qualifications › 2
- [ ] My work › My profile › Privileges › EN
- [ ] My work › My profile › Privileges › 2
- [ ] My work › My profile › Signature & stamp › EN
- [ ] My work › My profile › Signature & stamp › 2
- [ ] My work › My profile › Activity › EN
- [ ] My work › My profile › Activity › 2
- [ ] My work › My profile › Preferences › EN
- [ ] My work › My profile › Preferences › 2
- [ ] My work › My profile › Security › EN
- [ ] My work › My profile › Security › 2
- [ ] My work › Awaiting investigations (3) › Waiting (0) › EN
- [ ] My work › Awaiting investigations (3) › Waiting (0) › 2
- [ ] My work › Awaiting investigations (3) › Waiting (0) › Resume consultation
- [ ] My work › Awaiting investigations (3) › Waiting (0) › Review result
- [ ] My work › Awaiting investigations (3) › Waiting (0) › Grace N. MRN: MC-00147 Laboratory result (critical) Review required
- [ ] My work › Open record › Triage › EN
- [ ] My work › Open record › Triage › 2
- [ ] My work › Open record › Triage › Print summary
- [ ] My work › Open record › Vitals › EN
- [ ] My work › Open record › Vitals › 2
- [ ] My work › Open record › Vitals › Print summary
- [ ] My work › Open record › Results › EN
- [ ] My work › Open record › Results › 2
- [ ] My work › Open record › Results › Print summary
- [ ] My work › Open record › Results › Preview
- [ ] My work › Open record › Orders & prescriptions › EN
- [ ] My work › Open record › Orders & prescriptions › 2
- [ ] My work › Open record › Orders & prescriptions › Print summary
- [ ] My work › Open record › Orders & prescriptions › Preview
- [ ] My work › Open record › Problems & allergies › EN
- [ ] My work › Open record › Problems & allergies › 2
- [ ] My work › Open record › Problems & allergies › Print summary
- [ ] My work › Open record › Notes › EN
- [ ] My work › Open record › Notes › 2
- [ ] My work › Open record › Notes › Print summary
- [ ] My work › Open record › Notes › Preview

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.

## Changes 17/12 (audit)
- [ ] "Attend" is now "Consult" (stethoscope icon); every Consult opens that patient's consultation
- [ ] Every page: title card first, its actions in one row under it (`mc-tidy`)
- [ ] "Ward & beds" has its own title and menu highlight; no second "Ward & beds" button on the page
- [ ] List titles and search stack on phones; row buttons 32px desktop, 44px phone

## Consultations (17/12, `mc-visits`)
- [ ] Every Consult button starts that patient's consultation (vitals first)
- [ ] Consultations page: patients with their consultation count, search, See all
- [ ] Patient record, Consultations tab: all consultations; View opens the detail page
- [ ] Detail page: doctor, reason, history, examination, diagnosis, vitals, medicines ordered, laboratory tests and results, imaging and results, plan, follow-up, signature; print summary. Read only once signed
- [ ] Detail page also shows the doctor's notes, what was decided and the patient's state at the end
- [ ] Preview and print: hospital letterhead, seal, reference and QR code; On screen and Print preview views. The QR in the drawing is a sample pattern; the app must encode the real verification link
- [ ] Page and document name, with date and time: nurse who took vitals, prescriber, pharmacist who dispensed and who received, who requested / sampled / performed / verified each test and scan, and the electronic signature. All from the records, never typed; names in the drawing are samples
- [ ] Health record page merged into the patient record (Problems & allergies tab: allergies, diagnoses, vital signs). One record per patient
- [ ] Patient Print summary: everything (contents, allergies, diagnoses, vitals history, admission, every consultation as on the consultation record, referrals, documents, bills, check code); tables stack on phones
- [ ] My reports > Print: letterhead, period, every tab's figures and charts, signature, check code
- [ ] Reports page: Printable reports first (activity report, today's patient list, handover sheet), figures and charts below
- [ ] Patient record > Admission: Ward round opens Inpatients, Transfer opens Admit & transfer (carry the patient over in the app)
- [ ] Reports shows the daily report sheet on the page (all rows: waiting, paused consultations, orders, results, inpatients, referrals, follow-ups, documents), with preview and print
- [ ] No pie or ring charts in the doctor's pages: the same figures as short tables
- [ ] The report is a written document for the director and inspectors (14 sections: summary in sentences, matters needing action with owner and time, figures with definitions, cases, limits, two signatures). Patients by record number, sex and age only. Every sentence and figure generated from records; French version required
- [ ] Reports layout: one filter bar on top (Today, This week, This month, date) and a Report / Figures / Documents switch; other printouts under the report. Week and month are totals reports; the period and date must filter real records
- [ ] Report chooser: consolidated (everything), general, consultations (with register), prescriptions, laboratory orders and results, imaging, blood, inpatients, referrals and follow-ups, safety, documents; each for the chosen period, preview and print. Week and month must list real records, not totals only
- [ ] Critical is always red: table rows, tabs holding a critical item (including the patient's Results tab) and report lines; keep the word as well, never colour alone
- [ ] Consultations: extra screens are one closed "More screens" list in three groups. Most belong to a patient, so in the app reach them from the patient record
- [ ] Buttons and cards (17/12): 44px page actions and tabs, 32px rows and filter chips, 48px phone; screens as underlined tabs, filters as chips; one filled button per list; row menu says More; icons on every button; Open record wording; Book on free slots; red for urgent and critical, amber for missed (see COLOURS.md); one card corner and spacing; no charts by sex; Task tiles filter the list
- [ ] Unselected tabs and filters are clearly visible: white, dark text, icons in the sidebar navy (no tinted fill); selected is solid; critical stays red
