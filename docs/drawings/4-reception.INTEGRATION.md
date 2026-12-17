# Integrator pack: 4-reception

Source of truth: `4-reception.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `4-reception.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `4-reception.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: address-book, alert-octagon, alert-triangle, ambulance, arrow-down, arrow-left, arrow-right, arrow-up, arrows-exchange, arrows-sort, beach, bell, briefcase, building, building-hospital, calendar, calendar-time, cash, certificate, chart-bar, check, checklist, checks, chevron-down, click, clock, clock-check, device-mobile, device-tv, door, download, edit, eraser, external-link, eye, file-text, files, folder, folders, help-circle, history, home, id, id-badge-2, info-circle, language, lock, lock-open, logout, mail-opened, messages, mood-empty, nurse, pencil, player-play, player-play-filled, plus, point, printer, qrcode, rotate, school, search, send, settings, shield-check, stairs, stethoscope, ticket, user, user-check, user-circle, user-off, user-plus, user-search, users, users-group, volume, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Single role | My work, Arrivals, Register patient, Appointments, Today's queue, Check-in points, Patient phone, Waiting room screen, Patients, Patient documents, Messages, My workday, Tasks, Handover, Incidents, Team & roster, Reports, Help, Stock requests |

## Screens

### My work
- Heading: My work
- Roles: Single role
- Sections: Waiting at the desk · Next appointments · Self check-in · Arrivals by hour · How they came · Queue by service · Arrivals, last 7 days · Latest activity
- Table columns: Number · Person · Came by · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Take next arrival · Find patient · Resume · Alert emergency nurse · Open handover · To confirm 2 at the desk · At cashier 1 waiting to pay · In the queue 1 1 called · Appointments left 3 today · Arrivals today 6 1 seen · View all · Confirm identity · Cashier confirmed
- Status labels: Confirmed · Requested · Open · Closed

### Arrivals
- Heading: Arrivals
- Roles: Single role
- Sections: Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Call again · Gone in · Call · Remove · Confirm identity
- Status labels: Seen · Called · Waiting · To confirm · Removed

### Register patient
- Heading: Register patient
- Roles: Single role
- Sections: Who is the patient? · Contact and next of kin · Identity document and consent
- Inline fields: Search patient · Family name * · Given names * · Also known as · Date of birth is * Choose Known Age only Unknown · Date of birth (day/month/year) · Age in years, if the date is not known · Sex * Choose Female Male · Language * Choose English Français · Phone · Town and quarter · Next of kin · Next of kin phone · ID document Choose None shown National ID card Passport Birt · Document number · Issued by · Consent to keep this record * Choose Given Given by a relati
- Buttons: Lock screen · EN · My profile · Clear · Save patient

### Appointments
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Sections: Appointments today · Bookings by service
- Table columns: When · Patient · Service · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New appointment · Print today's list · Calendar · Waiting list · Clinic slots · All · Requested · Confirmed · Arrived · Completed · Cancelled · Missed · When · Patient · Service · State · Open
- Status labels: Arrived · Missed · Confirmed · Requested

### Today's queue
- Heading: Today's queue
- Roles: Single role
- Sections: Queue by service · Where today's arrivals are
- Table columns: Number · Person · Service · Payment · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Waiting room screen · Print queue list · All · Waiting · Called · Seen · Removed · Number · Person · Service · Ticket · Call · Remove · Call again · Gone in
- Status labels: Seen · Waiting · Called · Removed

### Check-in points
- Heading: Check-in points
- Roles: Single role
- Sections: Queue by service · Scans and desk arrivals
- Table columns: Point · Place · Doctor and nurse · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New point · All · Open · Closed · Point · Place · Poster · Door card · Edit · Close
- Status labels: Open · No doctor · Closed

### Patient phone
- Heading: Patient phone
- Roles: Single role
- Inline fields: Search patient · Your full name * · Phone number (optional) · What brings you today? *
- Buttons: Lock screen · EN · My profile · Français · Get my queue number

### Waiting room screen
- Heading: Waiting room screen
- Roles: Single role
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Play announcement · Voice: English · Voice: Français

### Patients
- Heading: Patients
- Roles: Single role
- Sections: Records by state · Records by sex
- Table columns: Patient · Born · Phone · Health ID · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register patient · All · Verified · Provisional · Merged · Patient · Born · State · Open record
- Status labels: Linked · Verified · Not linked · Provisional

### Patient documents
- Heading: Patient documents
- Roles: Single role
- Sections: Documents to preview and print · Documents printed today · How they came
- Table columns: Patient · Born · Action · Code · Document · Paper · Platform
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Patient · Patient card · Registration form · Appointment slip · Preview
- Status labels: In platform · To be built

### Messages
- Heading: Messages
- Roles: Single role
- Sections: Messages
- Table columns: From · Subject · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New message · All · Unread · Read · Sent · From · Subject · Open
- Status labels: Unread · Read

### My workday
- Heading: My workday
- Roles: Single role
- Sections: Arrivals by hour · Day progress
- Table columns: Time · Work · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · To do · Done · Time · Mark done
- Status labels: Done · To do

### Tasks
- Heading: Tasks
- Roles: Single role
- Sections: Tasks
- Table columns: Task · Due · Priority · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add task · All · To do · Doing · Done · Task · Due · Priority · Start · Reopen
- Status labels: Normal · To do · High · Done · Doing

### Handover
- Heading: Handover
- Roles: Single role
- Sections: Where today's arrivals are · Queue by service
- Table columns: Time · Note · By · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add note · Print handover sheet · All · To read · Read · To hand over · Time · By · I have read it
- Status labels: To read · Read

### Incidents
- Heading: Incidents
- Roles: Single role
- Sections: Incidents by kind
- Table columns: Number · Kind · Severity · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · All · Sent · Under review · Closed · Number · Kind · Open
- Status labels: Low · Under review

### Team & roster
- Heading: Team & roster
- Roles: Single role
- Sections: Team today
- Table columns: Name · Place · Hours · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · On duty · Off duty · Name · Place · Hours · Send message
- Status labels: On duty · Off duty

### Reports
- Heading: Reports
- Roles: Single role
- Tabs: Arrivals · Queue · Appointments · Registration
- Sections: Arrivals, last 7 days · Arrivals by hour · How they came · Where today's arrivals are · Documents to preview and print
- Table columns: Code · Document · Paper · Platform · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Print daily report · Export · Arrivals 6 today · Seen 4 gone in · Missed appointments 1 of 5 today · To verify 2 records · Arrivals · Queue · Appointments · Registration · Preview
- Status labels: To be built

### Help
- Heading: Help
- Roles: Single role
- Table columns: Task · Steps · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open

### Stock requests
- Heading: Arrivals
- Roles: Single role
- Sections: Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Confirm identity
- Status labels: Seen · To confirm

### My work › Confirm identity
- Heading: Confirm identity
- Roles: Single role
- Sections: 1. Is this person already registered?
- Table columns: Record · Born · Phone · Action
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Arrivals · Same person · Register as a new patient · Search by other details

### My work › Patients
- Heading: Patients
- Roles: Single role
- Sections: Records by state · Records by sex
- Table columns: Patient · Born · Phone · Health ID · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register patient · All · Verified · Provisional · Merged · Patient · Born · State · Open record
- Status labels: Not linked · Provisional · Linked · Verified

### My work › Confirm identity (2)
- Heading: Confirm identity
- Roles: Single role
- Sections: 1. Is this person already registered? · 2. Visit and payment
- Table columns: Record · Born · Phone · Action
- Inline fields: Search patient · Service Choose General medicine Maternity Paediatrics · Visit type Choose New problem Follow-up Emergency · Payment Choose Send to cashier Insurance card checked Emerge · Reason for payment later (emergency only)
- Buttons: Lock screen · EN · My profile · Arrivals · Patient left · Send to triage queue
- Status labels: Linked

### My work › Handover
- Heading: Handover
- Roles: Single role
- Sections: Where today's arrivals are · Queue by service
- Table columns: Time · Note · By · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add note · Print handover sheet · All · To read · Read · To hand over · Time · By · I have read it
- Status labels: Read · To read

### My work › Appointments
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Table columns: Date · Time · Service · Doctor · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Publish a slot · Calendar · Waiting list · Clinic slots · All · Open · Blocked · Date · Time · Block · Unblock
- Status labels: Open · Blocked

### My work › Arrivals
- Heading: Arrivals
- Roles: Single role
- Sections: Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Confirm identity
- Status labels: Seen · Removed · To confirm

### My work › Confirm identity (3)
- Heading: Confirm identity
- Roles: Single role
- Sections: 1. Is this person already registered?
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Arrivals · Register as a new patient · Search by other details

### Arrivals › Arrivals
- Heading: Arrivals
- Roles: Single role
- Sections: Walk-in · Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Full name · Phone (optional) · Service Choose General medicine Maternity Paediatrics · Reason for visit · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · Cancel · Add · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Confirm identity
- Status labels: Seen · Removed · To confirm

### Arrivals › Arrivals (2)
- Heading: Arrivals
- Roles: Single role
- Sections: Arrivals by hour · How they came
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · All · To confirm · At cashier · Waiting · Called · Seen · Removed

### Arrivals › Confirm identity
- Heading: Confirm identity
- Roles: Single role
- Sections: 1. Is this person already registered?
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Arrivals · Register as a new patient · Search by other details

### Appointments › Appointments
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Table columns: Priority · Patient · Service · Wanted · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add to waiting list · Calendar · Waiting list · Clinic slots · All · Waiting · Offered · Booked · Expired · Cancelled · Priority · Patient · Wanted · Open
- Status labels: Waiting · Offered

### Appointments › Appointments (2)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Table columns: Date · Time · Service · Doctor · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Publish a slot · Calendar · Waiting list · Clinic slots · All · Open · Blocked · Date · Time · Block · Unblock
- Status labels: Open · Blocked

### Today's queue › Waiting room screen
- Heading: Waiting room screen
- Roles: Single role
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Play announcement · Voice: Français · Voice: English

### Check-in points › New check-in point
- Heading: New check-in point
- Roles: Single role
- Sections: Point
- Inline fields: Search patient · Name in English * · Name in French * · Department * Choose Outpatients Maternal and child health Su
- Buttons: Lock screen · EN · My profile · Cancel · Continue · 1. Point · 2. Location · 3. Team · 4. Questions · 5. Review

### Patients › Register patient
- Heading: Register patient
- Roles: Single role
- Sections: Who is the patient? · Contact and next of kin · Identity document and consent
- Inline fields: Search patient · Family name * · Given names * · Also known as · Date of birth is * Choose Known Age only Unknown · Date of birth (day/month/year) · Age in years, if the date is not known · Sex * Choose Female Male · Language * Choose English Français · Phone · Town and quarter · Next of kin · Next of kin phone · ID document Choose None shown National ID card Passport Birt · Document number · Issued by · Consent to keep this record * Choose Given Given by a relati
- Buttons: Lock screen · EN · My profile · Clear · Save patient

### Patients › Patients
- Heading: Patients
- Roles: Single role
- Sections: Records by state · Records by sex
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register patient · All · Verified · Provisional · Merged

### Messages › Messages
- Heading: Messages
- Roles: Single role
- Sections: New message · Messages
- Table columns: From · Subject · State · Action
- Inline fields: Search patient · To Choose A. Essomba Brice Talla Grace Ndi Dr. Jean K. Mensa · Subject · Message · Search this list
- Buttons: Lock screen · EN · My profile · New message · Cancel · Send · All · Unread · Read · Sent · From · Subject · Open
- Status labels: Read · Unread

### Messages › Messages (2)
- Heading: Messages
- Roles: Single role
- Sections: Messages
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New message · All · Unread · Read · Sent

### Tasks › Tasks
- Heading: Tasks
- Roles: Single role
- Sections: Add a task · Tasks
- Table columns: Task · Due · Priority · State · Action
- Inline fields: Search patient · What to do · Due Choose Today Tomorrow This week · Priority Choose Normal High · Search this list
- Buttons: Lock screen · EN · My profile · Add task · Cancel · Save · All · To do · Doing · Done · Task · Due · Priority · Start · Reopen
- Status labels: High · Doing · Normal · To do · Done

### Handover › Handover
- Heading: Handover
- Roles: Single role
- Sections: Note for the next shift · Where today's arrivals are · Queue by service
- Table columns: Time · Note · By · State · Action
- Inline fields: Search patient · Note · Search this list
- Buttons: Lock screen · EN · My profile · Add note · Print handover sheet · Cancel · Save · All · To read · Read · To hand over · Time · By · I have read it
- Status labels: Read · To read

### Handover › Handover (2)
- Heading: Handover
- Roles: Single role
- Sections: Where today's arrivals are · Queue by service
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add note · Print handover sheet · All · To read · Read · To hand over

### Incidents › Incidents
- Heading: Incidents
- Roles: Single role
- Sections: Report an incident · Incidents by kind
- Table columns: Number · Kind · Severity · State · Action
- Inline fields: Search patient · Kind Choose Wrong record opened Patient fell Aggression Equi · Severity Choose Low Medium High · What happened · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · Cancel · Send report · All · Sent · Under review · Closed · Number · Kind · Open
- Status labels: Low · Under review

### Incidents › Incidents (2)
- Heading: Incidents
- Roles: Single role
- Sections: Incidents by kind
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · All · Sent · Under review · Closed

### Team & roster › Messages
- Heading: Messages
- Roles: Single role
- Sections: New message · Messages
- Table columns: From · Subject · State · Action
- Inline fields: Search patient · To Choose A. Essomba Brice Talla Grace Ndi Dr. Jean K. Mensa · Subject · Message · Search this list
- Buttons: Lock screen · EN · My profile · New message · Cancel · Send · All · Unread · Read · Sent · From · Subject · Open
- Status labels: Read · Unread

### Reports › Arrivals
- Heading: Arrivals
- Roles: Single role
- Sections: Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Confirm identity
- Status labels: Seen · Removed · To confirm

### Reports › Today's queue
- Heading: Today's queue
- Roles: Single role
- Sections: Queue by service · Where today's arrivals are
- Table columns: Number · Person · Service · Payment · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Waiting room screen · Print queue list · All · Waiting · Called · Seen · Removed · Number · Person · Service · Ticket
- Status labels: Seen · Removed

### Reports › Appointments
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Table columns: Date · Time · Service · Doctor · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Publish a slot · Calendar · Waiting list · Clinic slots · All · Open · Blocked · Date · Time · Block · Unblock
- Status labels: Open · Blocked

### Reports › Patients
- Heading: Patients
- Roles: Single role
- Sections: Records by state · Records by sex
- Table columns: Patient · Born · Phone · Health ID · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register patient · All · Verified · Provisional · Merged · Patient · Born · State · Open record
- Status labels: Not linked · Provisional · Linked · Verified

### Help › Arrivals
- Heading: Arrivals
- Roles: Single role
- Sections: Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Confirm identity
- Status labels: Seen · Removed · To confirm

### Stock requests › Arrivals
- Heading: Arrivals
- Roles: Single role
- Sections: Walk-in · Arrivals by hour · How they came
- Table columns: Number · Person · Came by · Arrived · State · Action
- Inline fields: Search patient · Full name · Phone (optional) · Service Choose General medicine Maternity Paediatrics · Reason for visit · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · Cancel · Add · All · To confirm · At cashier · Waiting · Called · Seen · Removed · Number · Person · Came by · Arrived · Ticket · Confirm identity
- Status labels: Seen · Removed · To confirm

### Stock requests › Arrivals (2)
- Heading: Arrivals
- Roles: Single role
- Sections: Walk-in · Arrivals by hour · How they came
- Inline fields: Search patient · Full name · Phone (optional) · Service Choose General medicine Maternity Paediatrics · Reason for visit · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · Cancel · Add · All · To confirm · At cashier · Waiting · Called · Seen · Removed

### My work › Appointments (2)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Sections: Publish a clinic slot
- Table columns: Date · Time · Service · Doctor · State · Action
- Inline fields: Search patient · Service Choose General medicine Maternity Paediatrics · Date · From · To · Repeats Choose Once Every week Every weekday · Search this list
- Buttons: Lock screen · EN · My profile · Publish a slot · Cancel · Publish · Calendar · Waiting list · Clinic slots · All · Open · Blocked · Date · Time · Block · Unblock
- Status labels: Open · Blocked

### My work › Appointments (3)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Sections: Appointments today · Bookings by service
- Table columns: When · Patient · Service · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New appointment · Print today's list · Calendar · Waiting list · Clinic slots · All · Requested · Confirmed · Arrived · Completed · Cancelled · Missed · When · Patient · Service · State · Open
- Status labels: Arrived · Missed · Confirmed · Requested

### My work › Appointments (4)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Table columns: Priority · Patient · Service · Wanted · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add to waiting list · Calendar · Waiting list · Clinic slots · All · Waiting · Offered · Booked · Expired · Cancelled · Priority · Patient · Wanted · Open
- Status labels: Waiting · Offered

### My work › Register patient
- Heading: Register patient
- Roles: Single role
- Sections: Who is the patient? · Contact and next of kin · Identity document and consent
- Inline fields: Search patient · Family name * · Given names * · Also known as · Date of birth is * Choose Known Age only Unknown · Date of birth (day/month/year) · Age in years, if the date is not known · Sex * Choose Female Male · Language * Choose English Français · Phone · Town and quarter · Next of kin · Next of kin phone · ID document Choose None shown National ID card Passport Birt · Document number · Issued by · Consent to keep this record * Choose Given Given by a relati
- Buttons: Lock screen · EN · My profile · Clear · Save patient

### My work › Patients (2)
- Heading: Patients
- Roles: Single role
- Sections: Records by state · Records by sex
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register patient · All · Verified · Provisional · Merged

### Arrivals › Arrivals (3)
- Heading: Arrivals
- Roles: Single role
- Sections: Walk-in · Arrivals by hour · How they came
- Inline fields: Search patient · Full name · Phone (optional) · Service Choose General medicine Maternity Paediatrics · Reason for visit · Search this list
- Buttons: Lock screen · EN · My profile · Add walk-in · Print arrivals register · Cancel · Add · All · To confirm · At cashier · Waiting · Called · Seen · Removed

### Appointments › Appointments (3)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Sections: Add to the waiting list
- Table columns: Priority · Patient · Service · Wanted · State · Action
- Inline fields: Search patient · Patient Choose Marie Tabi · MC-00124 Paul Nkem · MC-00125 Ru · Service Choose General medicine Maternity Paediatrics · Priority (1 is first) Choose 1 2 3 4 5 6 7 8 9 · Wanted from · Wanted until · Search this list
- Buttons: Lock screen · EN · My profile · Add to waiting list · Cancel · Save · Calendar · Waiting list · Clinic slots · All · Waiting · Offered · Booked · Expired · Cancelled · Priority · Patient · Wanted · Open
- Status labels: Waiting · Offered

### Appointments › Appointments (4)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Add to waiting list · Calendar · Waiting list · Clinic slots · All · Waiting · Offered · Booked · Expired · Cancelled

### Today's queue › Today's queue
- Heading: Today's queue
- Roles: Single role
- Sections: Queue by service · Where today's arrivals are
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Waiting room screen · Print queue list · All · Waiting · Called · Seen · Removed

### Check-in points › Edit check-in point
- Heading: Edit check-in point
- Roles: Single role
- Sections: Location
- Inline fields: Search patient · Block * Choose A B C D · Floor * Choose Ground floor 1st floor 2nd floor 3rd floor · Door number *
- Buttons: Lock screen · EN · My profile · Cancel · 1. Point · 2. Location · 3. Team · 4. Questions · 5. Review · Back · Continue

### Check-in points › Edit check-in point (2)
- Heading: Edit check-in point
- Roles: Single role
- Sections: Team
- Inline fields: Search patient · Doctor * Choose Dr. Jean K. Mensah Dr. A. Fon Dr. Amina Bell · Assisting nurse None Nurse Grace Ndi Nurse A. Bih Nurse P. T
- Buttons: Lock screen · EN · My profile · Cancel · 1. Point · 2. Location · 3. Team · 4. Questions · 5. Review · Back · Continue

### Check-in points › Edit check-in point (3)
- Heading: Edit check-in point
- Roles: Single role
- Sections: Questions
- Inline fields: Search patient · Also ask: Are you pregnant?
- Buttons: Lock screen · EN · My profile · Cancel · 1. Point · 2. Location · 3. Team · 4. Questions · 5. Review · Back · Continue

### Check-in points › Edit check-in point (4)
- Heading: Edit check-in point
- Roles: Single role
- Sections: Review
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Cancel · 1. Point · 2. Location · 3. Team · 4. Questions · 5. Review · Back · Save changes

### Messages › Messages (3)
- Heading: Messages
- Roles: Single role
- Sections: New message · Messages
- Inline fields: Search patient · To Choose A. Essomba Brice Talla Grace Ndi Dr. Jean K. Mensa · Subject · Message · Search this list
- Buttons: Lock screen · EN · My profile · New message · Cancel · Send · All · Unread · Read · Sent

### Messages › Messages (4)
- Heading: Messages
- Roles: Single role
- Sections: Missing ID document · Messages
- Table columns: From · Subject · State · Action
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New message · All · Unread · Read · Sent · From · Subject · Open
- Status labels: Read · Unread

### Handover › Handover (3)
- Heading: Handover
- Roles: Single role
- Sections: Note for the next shift · Where today's arrivals are · Queue by service
- Inline fields: Search patient · Note · Search this list
- Buttons: Lock screen · EN · My profile · Add note · Print handover sheet · Cancel · Save · All · To read · Read · To hand over

### Incidents › Incidents (3)
- Heading: Incidents
- Roles: Single role
- Sections: Report an incident · Incidents by kind
- Inline fields: Search patient · Kind Choose Wrong record opened Patient fell Aggression Equi · Severity Choose Low Medium High · What happened · Search this list
- Buttons: Lock screen · EN · My profile · Report incident · Cancel · Send report · All · Sent · Under review · Closed

### Appointments › Appointments (5)
- Heading: Appointments
- Roles: Single role
- Tabs: Calendar · Waiting list · Clinic slots
- Sections: Add to the waiting list
- Inline fields: Search patient · Patient Choose Marie Tabi · MC-00124 Paul Nkem · MC-00125 Ru · Service Choose General medicine Maternity Paediatrics · Priority (1 is first) Choose 1 2 3 4 5 6 7 8 9 · Wanted from · Wanted until · Search this list
- Buttons: Lock screen · EN · My profile · Add to waiting list · Cancel · Save · Calendar · Waiting list · Clinic slots · All · Waiting · Offered · Booked · Expired · Cancelled

## Forms

### Arrivals › Print arrivals register
Opened from: Arrivals › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Ticket
Opened from: Arrivals › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Appointments › Print today's list
Opened from: Appointments › Print today's list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Today's queue › Print queue list
Opened from: Today's queue › Print queue list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Today's queue › Ticket
Opened from: Today's queue › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Check-in points › Poster
Opened from: Check-in points › Poster. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Check-in points › Door card
Opened from: Check-in points › Door card. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Patient documents › Patient card
Opened from: Patient documents › Patient card. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Patient documents › Registration form
Opened from: Patient documents › Registration form. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Patient documents › Appointment slip
Opened from: Patient documents › Appointment slip. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Patient documents › Preview
Opened from: Patient documents › Preview. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Handover › Print handover sheet
Opened from: Handover › Print handover sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Reports › Print daily report
Opened from: Reports › Print daily report. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Reports › Preview
Opened from: Reports › Preview. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Stock requests › Print arrivals register
Opened from: Stock requests › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › Print arrivals register
Opened from: Arrivals › Add walk-in › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › Ticket
Opened from: Arrivals › Add walk-in › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › At cashier 0 › Print arrivals register
Opened from: Arrivals › At cashier 0 › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Person › Print arrivals register
Opened from: Arrivals › Person › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Person › Ticket
Opened from: Arrivals › Person › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Today's queue › Number › Print queue list
Opened from: Today's queue › Number › Print queue list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Today's queue › Number › Ticket
Opened from: Today's queue › Number › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Check-in points › Open 2 › Poster
Opened from: Check-in points › Open 2 › Poster. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Check-in points › Open 2 › Door card
Opened from: Check-in points › Open 2 › Door card. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Handover › Add note › Print handover sheet
Opened from: Handover › Add note › Print handover sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Handover › To hand over 0 › Print handover sheet
Opened from: Handover › To hand over 0 › Print handover sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Stock requests › At cashier 0 › Print arrivals register
Opened from: Stock requests › At cashier 0 › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Stock requests › Seen 4 › Print arrivals register
Opened from: Stock requests › Seen 4 › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Stock requests › Seen 4 › Ticket
Opened from: Stock requests › Seen 4 › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › To confirm 1 › Print arrivals register
Opened from: Arrivals › Add walk-in › To confirm 1 › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › Seen 4 › Print arrivals register
Opened from: Arrivals › Add walk-in › Seen 4 › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › Seen 4 › Ticket
Opened from: Arrivals › Add walk-in › Seen 4 › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › Person › Print arrivals register
Opened from: Arrivals › Add walk-in › Person › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › Add walk-in › Person › Ticket
Opened from: Arrivals › Add walk-in › Person › Ticket. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Arrivals › At cashier 0 › To confirm 1 › Print arrivals register
Opened from: Arrivals › At cashier 0 › To confirm 1 › Print arrivals register. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Today's queue › Number › Waiting 0 › Print queue list
Opened from: Today's queue › Number › Waiting 0 › Print queue list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Handover › Add note › Add note › Print handover sheet
Opened from: Handover › Add note › Add note › Print handover sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Handover › Add note › To hand over 0 › Print handover sheet
Opened from: Handover › Add note › To hand over 0 › Print handover sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

## Documents, previews and other dialogs

- My work › EN (from My work › EN): Close, English, Français
- My work › 2 (from My work › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › EN (from Arrivals › EN): Close, English, Français
- Arrivals › 2 (from Arrivals › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Register patient › EN (from Register patient › EN): Close, English, Français
- Register patient › 2 (from Register patient › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › EN (from Appointments › EN): Close, English, Français
- Appointments › 2 (from Appointments › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Today's queue › EN (from Today's queue › EN): Close, English, Français
- Today's queue › 2 (from Today's queue › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check-in points › EN (from Check-in points › EN): Close, English, Français
- Check-in points › 2 (from Check-in points › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient phone › EN (from Patient phone › EN): Close, English, Français
- Patient phone › 2 (from Patient phone › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Waiting room screen › EN (from Waiting room screen › EN): Close, English, Français
- Waiting room screen › 2 (from Waiting room screen › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › EN (from Patients › EN): Close, English, Français
- Patients › 2 (from Patients › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient documents › EN (from Patient documents › EN): Close, English, Français
- Patient documents › 2 (from Patient documents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Messages › EN (from Messages › EN): Close, English, Français
- Messages › 2 (from Messages › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My workday › EN (from My workday › EN): Close, English, Français
- My workday › 2 (from My workday › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › EN (from Tasks › EN): Close, English, Français
- Tasks › 2 (from Tasks › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › EN (from Handover › EN): Close, English, Français
- Handover › 2 (from Handover › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Incidents › EN (from Incidents › EN): Close, English, Français
- Incidents › 2 (from Incidents › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & roster › EN (from Team & roster › EN): Close, English, Français
- Team & roster › 2 (from Team & roster › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › EN (from Reports › EN): Close, English, Français
- Reports › 2 (from Reports › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Help › EN (from Help › EN): Close, English, Français
- Help › 2 (from Help › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Stock requests › EN (from Stock requests › EN): Close, English, Français
- Stock requests › 2 (from Stock requests › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Take next arrival › EN (from My work › Take next arrival › EN): Close, English, Français
- My work › Take next arrival › 2 (from My work › Take next arrival › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Resume › EN (from My work › Resume › EN): Close, English, Français
- My work › Resume › 2 (from My work › Resume › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Appointments left 3 today › EN (from My work › Appointments left 3 today › EN): Close, English, Français
- My work › Appointments left 3 today › 2 (from My work › Appointments left 3 today › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Confirm identity › EN (from My work › Confirm identity › EN): Close, English, Français
- My work › Confirm identity › 2 (from My work › Confirm identity › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › Add walk-in › EN (from Arrivals › Add walk-in › EN): Close, English, Français
- Arrivals › Add walk-in › 2 (from Arrivals › Add walk-in › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › At cashier 0 › EN (from Arrivals › At cashier 0 › EN): Close, English, Français
- Arrivals › At cashier 0 › 2 (from Arrivals › At cashier 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › Person › EN (from Arrivals › Person › EN): Close, English, Français
- Arrivals › Person › 2 (from Arrivals › Person › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Waiting list › EN (from Appointments › Waiting list › EN): Close, English, Français
- Appointments › Waiting list › 2 (from Appointments › Waiting list › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Today's queue › Waiting room screen › EN (from Today's queue › Waiting room screen › EN): Close, English, Français
- Today's queue › Waiting room screen › 2 (from Today's queue › Waiting room screen › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Today's queue › Number › EN (from Today's queue › Number › EN): Close, English, Français
- Today's queue › Number › 2 (from Today's queue › Number › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check-in points › New point › EN (from Check-in points › New point › EN): Close, English, Français
- Check-in points › New point › 2 (from Check-in points › New point › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check-in points › Open 2 › EN (from Check-in points › Open 2 › EN): Close, English, Français
- Check-in points › Open 2 › 2 (from Check-in points › Open 2 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check-in points › Edit › EN (from Check-in points › Edit › EN): Close, English, Français
- Check-in points › Edit › 2 (from Check-in points › Edit › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › Merged 0 › EN (from Patients › Merged 0 › EN): Close, English, Français
- Patients › Merged 0 › 2 (from Patients › Merged 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Messages › New message › EN (from Messages › New message › EN): Close, English, Français
- Messages › New message › 2 (from Messages › New message › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Messages › Sent 0 › EN (from Messages › Sent 0 › EN): Close, English, Français
- Messages › Sent 0 › 2 (from Messages › Sent 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Add task › EN (from Tasks › Add task › EN): Close, English, Français
- Tasks › Add task › 2 (from Tasks › Add task › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Done 1 › EN (from Tasks › Done 1 › EN): Close, English, Français
- Tasks › Done 1 › 2 (from Tasks › Done 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › Add note › EN (from Handover › Add note › EN): Close, English, Français
- Handover › Add note › 2 (from Handover › Add note › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › To hand over 0 › EN (from Handover › To hand over 0 › EN): Close, English, Français
- Handover › To hand over 0 › 2 (from Handover › To hand over 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Incidents › Report incident › EN (from Incidents › Report incident › EN): Close, English, Français
- Incidents › Report incident › 2 (from Incidents › Report incident › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Incidents › Sent 0 › EN (from Incidents › Sent 0 › EN): Close, English, Français
- Incidents › Sent 0 › 2 (from Incidents › Sent 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Stock requests › At cashier 0 › EN (from Stock requests › At cashier 0 › EN): Close, English, Français
- Stock requests › At cashier 0 › 2 (from Stock requests › At cashier 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Stock requests › Seen 4 › EN (from Stock requests › Seen 4 › EN): Close, English, Français
- Stock requests › Seen 4 › 2 (from Stock requests › Seen 4 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Appointments left 3 today › Publish a slot › EN (from My work › Appointments left 3 today › Publish a slot › EN): Close, English, Français
- My work › Appointments left 3 today › Publish a slot › 2 (from My work › Appointments left 3 today › Publish a slot › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Appointments left 3 today › Open 3 › EN (from My work › Appointments left 3 today › Open 3 › EN): Close, English, Français
- My work › Appointments left 3 today › Open 3 › 2 (from My work › Appointments left 3 today › Open 3 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › Add walk-in › To confirm 1 › EN (from Arrivals › Add walk-in › To confirm 1 › EN): Close, English, Français
- Arrivals › Add walk-in › To confirm 1 › 2 (from Arrivals › Add walk-in › To confirm 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › Add walk-in › Seen 4 › EN (from Arrivals › Add walk-in › Seen 4 › EN): Close, English, Français
- Arrivals › Add walk-in › Seen 4 › 2 (from Arrivals › Add walk-in › Seen 4 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › Add walk-in › Person › EN (from Arrivals › Add walk-in › Person › EN): Close, English, Français
- Arrivals › Add walk-in › Person › 2 (from Arrivals › Add walk-in › Person › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Arrivals › At cashier 0 › To confirm 1 › EN (from Arrivals › At cashier 0 › To confirm 1 › EN): Close, English, Français
- Arrivals › At cashier 0 › To confirm 1 › 2 (from Arrivals › At cashier 0 › To confirm 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Waiting list › Add to waiting list › EN (from Appointments › Waiting list › Add to waiting list › EN): Close, English, Français
- Appointments › Waiting list › Add to waiting list › 2 (from Appointments › Waiting list › Add to waiting list › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Waiting list › Booked 0 › EN (from Appointments › Waiting list › Booked 0 › EN): Close, English, Français
- Appointments › Waiting list › Booked 0 › 2 (from Appointments › Waiting list › Booked 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Today's queue › Number › Waiting 0 › EN (from Today's queue › Number › Waiting 0 › EN): Close, English, Français
- Today's queue › Number › Waiting 0 › 2 (from Today's queue › Number › Waiting 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check-in points › Edit › 2. Location › EN (from Check-in points › Edit › 2. Location › EN): Close, English, Français
- Check-in points › Edit › 2. Location › 2 (from Check-in points › Edit › 2. Location › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check-in points › Edit › 5. Review › EN (from Check-in points › Edit › 5. Review › EN): Close, English, Français
- Check-in points › Edit › 5. Review › 2 (from Check-in points › Edit › 5. Review › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Messages › New message › Sent 0 › EN (from Messages › New message › Sent 0 › EN): Close, English, Français
- Messages › New message › Sent 0 › 2 (from Messages › New message › Sent 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Add task › Add task › EN (from Tasks › Add task › Add task › EN): Close, English, Français
- Tasks › Add task › Add task › 2 (from Tasks › Add task › Add task › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Add task › Cancel › EN (from Tasks › Add task › Cancel › EN): Close, English, Français
- Tasks › Add task › Cancel › 2 (from Tasks › Add task › Cancel › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Add task › Doing 1 › EN (from Tasks › Add task › Doing 1 › EN): Close, English, Français
- Tasks › Add task › Doing 1 › 2 (from Tasks › Add task › Doing 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Add task › Task › EN (from Tasks › Add task › Task › EN): Close, English, Français
- Tasks › Add task › Task › 2 (from Tasks › Add task › Task › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Tasks › Add task › Priority › EN (from Tasks › Add task › Priority › EN): Close, English, Français
- Tasks › Add task › Priority › 2 (from Tasks › Add task › Priority › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › Add note › Add note › EN (from Handover › Add note › Add note › EN): Close, English, Français
- Handover › Add note › Add note › 2 (from Handover › Add note › Add note › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Handover › Add note › To hand over 0 › EN (from Handover › Add note › To hand over 0 › EN): Close, English, Français
- Handover › Add note › To hand over 0 › 2 (from Handover › Add note › To hand over 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Incidents › Report incident › Sent 0 › EN (from Incidents › Report incident › Sent 0 › EN): Close, English, Français
- Incidents › Report incident › Sent 0 › 2 (from Incidents › Report incident › Sent 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Appointments › Waiting list › Add to waiting list › Booked 0 › EN (from Appointments › Waiting list › Add to waiting list › Booked 0 › EN): Close, English, Français
- Appointments › Waiting list › Add to waiting list › Booked 0 › 2 (from Appointments › Waiting list › Add to waiting list › Booked 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications

## Items drawn

1 roles, 68 screens, 38 forms, 128 documents and dialogs.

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
- [ ] Arrivals
- [ ] Register patient
- [ ] Appointments
- [ ] Today's queue
- [ ] Check-in points
- [ ] Patient phone
- [ ] Waiting room screen
- [ ] Patients
- [ ] Patient documents
- [ ] Messages
- [ ] My workday
- [ ] Tasks
- [ ] Handover
- [ ] Incidents
- [ ] Team & roster
- [ ] Reports
- [ ] Help
- [ ] Stock requests
- [ ] My work › Confirm identity
- [ ] My work › Patients
- [ ] My work › Confirm identity (2)
- [ ] My work › Handover
- [ ] My work › Appointments
- [ ] My work › Arrivals
- [ ] My work › Confirm identity (3)
- [ ] Arrivals › Arrivals
- [ ] Arrivals › Arrivals (2)
- [ ] Arrivals › Confirm identity
- [ ] Appointments › Appointments
- [ ] Appointments › Appointments (2)
- [ ] Today's queue › Waiting room screen
- [ ] Check-in points › New check-in point
- [ ] Patients › Register patient
- [ ] Patients › Patients
- [ ] Messages › Messages
- [ ] Messages › Messages (2)
- [ ] Tasks › Tasks
- [ ] Handover › Handover
- [ ] Handover › Handover (2)
- [ ] Incidents › Incidents
- [ ] Incidents › Incidents (2)
- [ ] Team & roster › Messages
- [ ] Reports › Arrivals
- [ ] Reports › Today's queue
- [ ] Reports › Appointments
- [ ] Reports › Patients
- [ ] Help › Arrivals
- [ ] Stock requests › Arrivals
- [ ] Stock requests › Arrivals (2)
- [ ] My work › Appointments (2)
- [ ] My work › Appointments (3)
- [ ] My work › Appointments (4)
- [ ] My work › Register patient
- [ ] My work › Patients (2)
- [ ] Arrivals › Arrivals (3)
- [ ] Appointments › Appointments (3)
- [ ] Appointments › Appointments (4)
- [ ] Today's queue › Today's queue
- [ ] Check-in points › Edit check-in point
- [ ] Check-in points › Edit check-in point (2)
- [ ] Check-in points › Edit check-in point (3)
- [ ] Check-in points › Edit check-in point (4)
- [ ] Messages › Messages (3)
- [ ] Messages › Messages (4)
- [ ] Handover › Handover (3)
- [ ] Incidents › Incidents (3)
- [ ] Appointments › Appointments (5)

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Arrivals › Print arrivals register
- [ ] Arrivals › Ticket
- [ ] Appointments › Print today's list
- [ ] Today's queue › Print queue list
- [ ] Today's queue › Ticket
- [ ] Check-in points › Poster
- [ ] Check-in points › Door card
- [ ] Patient documents › Patient card
- [ ] Patient documents › Registration form
- [ ] Patient documents › Appointment slip
- [ ] Patient documents › Preview
- [ ] Handover › Print handover sheet
- [ ] Reports › Print daily report
- [ ] Reports › Preview
- [ ] Stock requests › Print arrivals register
- [ ] Arrivals › Add walk-in › Print arrivals register
- [ ] Arrivals › Add walk-in › Ticket
- [ ] Arrivals › At cashier 0 › Print arrivals register
- [ ] Arrivals › Person › Print arrivals register
- [ ] Arrivals › Person › Ticket
- [ ] Today's queue › Number › Print queue list
- [ ] Today's queue › Number › Ticket
- [ ] Check-in points › Open 2 › Poster
- [ ] Check-in points › Open 2 › Door card
- [ ] Handover › Add note › Print handover sheet
- [ ] Handover › To hand over 0 › Print handover sheet
- [ ] Stock requests › At cashier 0 › Print arrivals register
- [ ] Stock requests › Seen 4 › Print arrivals register
- [ ] Stock requests › Seen 4 › Ticket
- [ ] Arrivals › Add walk-in › To confirm 1 › Print arrivals register
- [ ] Arrivals › Add walk-in › Seen 4 › Print arrivals register
- [ ] Arrivals › Add walk-in › Seen 4 › Ticket
- [ ] Arrivals › Add walk-in › Person › Print arrivals register
- [ ] Arrivals › Add walk-in › Person › Ticket
- [ ] Arrivals › At cashier 0 › To confirm 1 › Print arrivals register
- [ ] Today's queue › Number › Waiting 0 › Print queue list
- [ ] Handover › Add note › Add note › Print handover sheet
- [ ] Handover › Add note › To hand over 0 › Print handover sheet

### Documents and dialogs
- [ ] My work › EN
- [ ] My work › 2
- [ ] Arrivals › EN
- [ ] Arrivals › 2
- [ ] Register patient › EN
- [ ] Register patient › 2
- [ ] Appointments › EN
- [ ] Appointments › 2
- [ ] Today's queue › EN
- [ ] Today's queue › 2
- [ ] Check-in points › EN
- [ ] Check-in points › 2
- [ ] Patient phone › EN
- [ ] Patient phone › 2
- [ ] Waiting room screen › EN
- [ ] Waiting room screen › 2
- [ ] Patients › EN
- [ ] Patients › 2
- [ ] Patient documents › EN
- [ ] Patient documents › 2
- [ ] Messages › EN
- [ ] Messages › 2
- [ ] My workday › EN
- [ ] My workday › 2
- [ ] Tasks › EN
- [ ] Tasks › 2
- [ ] Handover › EN
- [ ] Handover › 2
- [ ] Incidents › EN
- [ ] Incidents › 2
- [ ] Team & roster › EN
- [ ] Team & roster › 2
- [ ] Reports › EN
- [ ] Reports › 2
- [ ] Help › EN
- [ ] Help › 2
- [ ] Stock requests › EN
- [ ] Stock requests › 2
- [ ] My work › Take next arrival › EN
- [ ] My work › Take next arrival › 2
- [ ] My work › Resume › EN
- [ ] My work › Resume › 2
- [ ] My work › Appointments left 3 today › EN
- [ ] My work › Appointments left 3 today › 2
- [ ] My work › Confirm identity › EN
- [ ] My work › Confirm identity › 2
- [ ] Arrivals › Add walk-in › EN
- [ ] Arrivals › Add walk-in › 2
- [ ] Arrivals › At cashier 0 › EN
- [ ] Arrivals › At cashier 0 › 2
- [ ] Arrivals › Person › EN
- [ ] Arrivals › Person › 2
- [ ] Appointments › Waiting list › EN
- [ ] Appointments › Waiting list › 2
- [ ] Today's queue › Waiting room screen › EN
- [ ] Today's queue › Waiting room screen › 2
- [ ] Today's queue › Number › EN
- [ ] Today's queue › Number › 2
- [ ] Check-in points › New point › EN
- [ ] Check-in points › New point › 2
- [ ] Check-in points › Open 2 › EN
- [ ] Check-in points › Open 2 › 2
- [ ] Check-in points › Edit › EN
- [ ] Check-in points › Edit › 2
- [ ] Patients › Merged 0 › EN
- [ ] Patients › Merged 0 › 2
- [ ] Messages › New message › EN
- [ ] Messages › New message › 2
- [ ] Messages › Sent 0 › EN
- [ ] Messages › Sent 0 › 2
- [ ] Tasks › Add task › EN
- [ ] Tasks › Add task › 2
- [ ] Tasks › Done 1 › EN
- [ ] Tasks › Done 1 › 2
- [ ] Handover › Add note › EN
- [ ] Handover › Add note › 2
- [ ] Handover › To hand over 0 › EN
- [ ] Handover › To hand over 0 › 2
- [ ] Incidents › Report incident › EN
- [ ] Incidents › Report incident › 2
- [ ] Incidents › Sent 0 › EN
- [ ] Incidents › Sent 0 › 2
- [ ] Stock requests › At cashier 0 › EN
- [ ] Stock requests › At cashier 0 › 2
- [ ] Stock requests › Seen 4 › EN
- [ ] Stock requests › Seen 4 › 2
- [ ] My work › Appointments left 3 today › Publish a slot › EN
- [ ] My work › Appointments left 3 today › Publish a slot › 2
- [ ] My work › Appointments left 3 today › Open 3 › EN
- [ ] My work › Appointments left 3 today › Open 3 › 2
- [ ] Arrivals › Add walk-in › To confirm 1 › EN
- [ ] Arrivals › Add walk-in › To confirm 1 › 2
- [ ] Arrivals › Add walk-in › Seen 4 › EN
- [ ] Arrivals › Add walk-in › Seen 4 › 2
- [ ] Arrivals › Add walk-in › Person › EN
- [ ] Arrivals › Add walk-in › Person › 2
- [ ] Arrivals › At cashier 0 › To confirm 1 › EN
- [ ] Arrivals › At cashier 0 › To confirm 1 › 2
- [ ] Appointments › Waiting list › Add to waiting list › EN
- [ ] Appointments › Waiting list › Add to waiting list › 2
- [ ] Appointments › Waiting list › Booked 0 › EN
- [ ] Appointments › Waiting list › Booked 0 › 2
- [ ] Today's queue › Number › Waiting 0 › EN
- [ ] Today's queue › Number › Waiting 0 › 2
- [ ] Check-in points › Edit › 2. Location › EN
- [ ] Check-in points › Edit › 2. Location › 2
- [ ] Check-in points › Edit › 5. Review › EN
- [ ] Check-in points › Edit › 5. Review › 2
- [ ] Messages › New message › Sent 0 › EN
- [ ] Messages › New message › Sent 0 › 2
- [ ] Tasks › Add task › Add task › EN
- [ ] Tasks › Add task › Add task › 2
- [ ] Tasks › Add task › Cancel › EN
- [ ] Tasks › Add task › Cancel › 2
- [ ] Tasks › Add task › Doing 1 › EN
- [ ] Tasks › Add task › Doing 1 › 2
- [ ] Tasks › Add task › Task › EN
- [ ] Tasks › Add task › Task › 2
- [ ] Tasks › Add task › Priority › EN
- [ ] Tasks › Add task › Priority › 2
- [ ] Handover › Add note › Add note › EN
- [ ] Handover › Add note › Add note › 2
- [ ] Handover › Add note › To hand over 0 › EN
- [ ] Handover › Add note › To hand over 0 › 2
- [ ] Incidents › Report incident › Sent 0 › EN
- [ ] Incidents › Report incident › Sent 0 › 2
- [ ] Appointments › Waiting list › Add to waiting list › Booked 0 › EN
- [ ] Appointments › Waiting list › Add to waiting list › Booked 0 › 2

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
