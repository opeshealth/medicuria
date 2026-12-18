# Integrator pack: 8-imaging

Source of truth: `8-imaging.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `8-imaging.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `8-imaging.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: adjustments, alert-circle, alert-triangle, archive, arrow-left, arrows-sort, ban, bell, book, calendar, calendar-plus, calendar-repeat, calendar-week, cash, chart-bar, chart-donut, chart-histogram, check, checks, chevron-down, chevron-up, circle-half-2, clipboard, clipboard-check, clipboard-heart, clock, columns-2, contrast, device-desktop, door-enter, download, droplet, external-link, eye, file-description, file-pencil, file-plus, file-settings, file-text, hammer, hand-stop, help-circle, history, home, id-badge-2, inbox, list-check, menu-2, message, minus, paperclip, pencil, phone-call, photo, player-play, plug, plus, printer, radioactive, refresh, repeat, rotate-clockwise, route, ruler-2, scan, search, send, settings, shield-check, shield-half, tag, tool, user, user-circle, user-off, users, writing-sign, x, zoom-in

## Roles and menus

| Role | Menu, in order |
|---|---|
| Imaging reception | My work, Request queue, Arrival queue, Results to release, Schedule, New order, Patients, Payment and cover, Tariffs, Registers, Reports, Help |
| Radiographer | My work, Arrival queue, Scanning queue, Schedule, Patients, Studies and images, Radiation dose log, Repeat and reject, Registers, Reports, Rooms and machines, Maintenance and QC, Staff dose badges, Contrast and consumables, Help |
| Sonographer | My work, Arrival queue, Scanning queue, Reporting queue, Schedule, Patients, Studies and images, Repeat and reject, Registers, Reports, Rooms and machines, Maintenance and QC, Contrast and consumables, Help |
| Radiologist | My work, Request queue, Screening review, Reporting queue, Verification queue, Critical findings, Schedule, Patients, Studies and images, Radiation dose log, Repeat and reject, Registers, Reports, Help |
| Head of imaging | My work, Approvals, Request queue, Screening review, Arrival queue, Scanning queue, Reporting queue, Verification queue, Critical findings, Results to release, Schedule, Patients, Rooms and machines, Maintenance and QC, Radiation dose log, Staff dose badges, Contrast and consumables, Repeat and reject, Payment and cover, Tariffs, Studies and images, Registers, Reports, Audit trail, Settings, Help |
| Ordering doctor (preview) | My work, New order, My imaging results, Help |

## Screens

### My work
- Heading: My work
- Roles: Imaging reception, Radiographer, Sonographer, Radiologist, Head of imaging, Ordering doctor (preview)
- Sections: My work queue · Aminatou Bello · Today's orders by stage · Orders by modality · Latest activity · Robert Kamga · Florence Abena · Marie Tabi · All clear
- Table columns: Patient · Examination · Priority · Status · Next step
- Buttons: Attend next · Find · Resume · 3 Request queue · 6 Arrival queue · 2 Results to release · Schedule · Check in · Release · Take next · 3 Arrival queue · 1 Scanning queue · Safety screening · Record scan · 2 Reporting queue · Measure and draft · Finish report · Open · 1 Screening review · 4 Reporting queue · 2 Verification queue · 1 Critical findings · Record call · Vet order · Review screening · Write report · Verify · 2 Scanning queue · 2 Approvals · 6 Maintenance and QC · New order · 0 My imaging results
- Status labels: Routine · To schedule · Scheduled · Verified · Emergency · Arrived · Ready · Urgent · To report · Draft · New · Review · To verify

### Request queue
- Heading: Request queue
- Roles: Imaging reception, Radiologist, Head of imaging
- Sections: Paul Eyoa · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · New · Returned to doctor · Urgent or emergency · Order · Patient · Examination · Priority · Slot · Status · Open · Vet order
- Status labels: Urgent · New · Routine

### Arrival queue
- Heading: Arrival queue
- Roles: Imaging reception, Radiographer, Sonographer, Head of imaging
- Sections: Robert Kamga · This queue by modality · By priority · Aminatou Bello
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Open · Schedule · Check in · Safety screening
- Status labels: Emergency · Arrived · Routine · To schedule · Scheduled

### Results to release
- Heading: Results to release
- Roles: Imaging reception, Head of imaging
- Sections: Marie Tabi · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Payment settled · Payment outstanding · Order · Patient · Examination · Priority · Slot · Status · Open · Release · Record call
- Status labels: Urgent · Verified · Routine

### Schedule
- Heading: Schedule
- Roles: Imaging reception, Radiographer, Sonographer, Radiologist, Head of imaging
- Sections: Waiting to be scheduled · Booked slots by machine
- Table columns: Time · X-ray room 1 Room R1 · Mobile X-ray Wards · CT scanner Room CT · Ultrasound A Echo room 1 · Ultrasound B Echo room 2 Restricted · Patient · Examination · Priority
- Inline fields: Day
- Buttons: Marie Tabi Chest X-ray, two views · Verified · Esther Nkou Obstetric ultrasound · Draft · Ibrahim Sali Knee X-ray · To verify · Aminatou Bello Thyroid ultrasound (small parts) · To report · Michel Onana Abdominal ultrasound · To verify · Paul Eyoa Abdomen X-ray · To report · Robert Kamga CT head, without contrast · Arrived · Robert Kamga Chest X-ray, two views · To report · Esther Nkou Abdominal ultrasound · Scheduled · Brigitte Ewane Chest X-ray, two views · Ready · Florence Abena Lower limb venous Doppler · Ready · Claudine Mengue Breast ultrasound (small parts) · Scheduled · Michel Onana Lumbar spine X-ray · Scheduled · Jean Fotso CT abdomen with contrast · Review · Schedule · Open
- Status labels: Restricted · Routine

### New order
- Heading: New order
- Roles: Imaging reception, Ordering doctor (preview)
- Sections: How orders arrive
- Buttons: Register an order · New order

### Patients
- Heading: Patients
- Roles: Imaging reception, Radiographer, Sonographer, Radiologist, Head of imaging
- Sections: Marie Tabi
- Table columns: Patient · Sex · Age · Cover · Orders · Action
- Inline fields: Search this list · Sort
- Buttons: All · Female · Male · Insured · Patient · Sex · Age · Cover · Orders · Open

### Payment and cover
- Heading: Payment and cover
- Roles: Imaging reception, Head of imaging
- Sections: Marie Tabi · Amount by payment status
- Table columns: Order · Patient · Examination · Price · Payment · Action
- Inline fields: Search this list · Sort
- Buttons: All · Paid · Insurance cover · Not paid · Sent to cashier · Order · Patient · Examination · Price · Payment · Send to cashier · Open
- Status labels: Not paid · Paid · Insurance cover · New · Routine · Sent to cashier

### Tariffs
- Heading: Tariffs
- Roles: Imaging reception, Head of imaging
- Sections: Chest X-ray, two views
- Table columns: Code · Examination · Group · Cash price · Insurance price · Action
- Inline fields: Search this list · Sort
- Buttons: Print tariff list · All · X-ray · CT · Obstetric · Abdominal · Cardiac echo · Small parts · Doppler · Code · Examination · Group · Cash price · Insurance price · Open

### Registers
- Heading: Registers
- Roles: Imaging reception, Radiographer, Sonographer, Radiologist, Head of imaging
- Sections: Robert Kamga
- Table columns: Date · Order · Patient · Examination · Status · Action
- Inline fields: Search this list · Sort · Register
- Buttons: Print examination register · All · Today · X-ray · CT · Ultrasound · Date · Order · Patient · Examination · Status · Open
- Status labels: To report · Draft · To verify · Verified · Urgent

### Reports
- Heading: Reports
- Roles: Imaging reception, Radiographer, Sonographer, Radiologist, Head of imaging
- Sections: Documents · Orders by examination · Orders by modality · Orders by status · Screening results · Scans with radiation
- Buttons: Activity · Turnaround · Quality · Safety and dose · Money · Daily activity sheet · Examination register · Request register · Monthly imaging report · Radiation dose register · Contrast register · Contrast and consumables stock sheet · Staff dose statement

### Help
- Heading: Help
- Roles: Imaging reception, Radiographer, Sonographer, Radiologist, Head of imaging, Ordering doctor (preview)
- Sections: The chain · Not built in the platform yet
- Table columns: Step · Who · Where

### My work › IM-#· Obstetric ultrasound
- Heading: IM-000116 · Obstetric ultrasound
- Roles: Imaging reception, Sonographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Obstetric) · Report versions · Version 1: Report Draft · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Payment notice for cashier · Finish report · Log repeat or reject
- Status labels: Draft · Routine · Insurance cover

### My work › Request queue
- Heading: Request queue
- Roles: Imaging reception
- Sections: Paul Eyoa · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · New · Returned to doctor · Urgent or emergency · Order · Patient · Examination · Priority · Slot · Status · Open
- Status labels: Urgent · New

### My work › Arrival queue
- Heading: Arrival queue
- Roles: Imaging reception
- Sections: Robert Kamga · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Open · Check in · Schedule
- Status labels: Emergency · Arrived · Routine · Scheduled · To schedule

### My work › Results to release
- Heading: Results to release
- Roles: Imaging reception, Radiographer, Radiologist, Ordering doctor (preview)
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Payment settled · Payment outstanding · Order · Patient · Examination · Priority · Slot · Status · X-ray · CT · Ultrasound · Emergency · Urgent · Routine · X-ray and CT · Amendments · New order · Waiting · To confirm · Returned to me

### Request queue › Request queue
- Heading: Request queue
- Roles: Imaging reception
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · New · Returned to doctor · Urgent or emergency · Order · Patient · Examination · Priority · Slot · Status

### Request queue › IM-#· CT abdomen with contrast
- Heading: IM-000102 · CT abdomen with contrast
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Documents · Timeline
- Buttons: Cancel order · Back · Request form · Payment notice for cashier
- Status labels: New · Urgent · Not paid

### Arrival queue › Arrival queue
- Heading: Arrival queue
- Roles: Imaging reception
- Sections: Aminatou Bello · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Schedule · Open
- Status labels: Routine · To schedule

### Arrival queue › Arrival queue (2)
- Heading: Arrival queue
- Roles: Imaging reception
- Sections: Esther Nkou · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Check in · Open
- Status labels: Routine · Scheduled

### Arrival queue › Arrival queue (3)
- Heading: Arrival queue
- Roles: Imaging reception
- Sections: Robert Kamga · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Open · Check in · Schedule
- Status labels: Emergency · Arrived · Routine · Scheduled · To schedule

### Arrival queue › IM-#· CT head, without contrast
- Heading: IM-000109 · CT head, without contrast
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Documents · Timeline
- Buttons: Cancel order · Back · Request form · Appointment slip · Work label (80 mm) · Schedule · Payment notice for cashier · Check in · Reschedule · No show
- Status labels: Arrived · Emergency · Paid · To schedule · Routine · Not paid · Scheduled

### Results to release › Results to release
- Heading: Results to release
- Roles: Imaging reception
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Payment settled · Payment outstanding · Order · Patient · Examination · Priority · Slot · Status

### Schedule › IM-#· Chest X-ray, two views
- Heading: IM-000119 · Chest X-ray, two views
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Version 1: Report Verified Critical · Critical finding communication · Documents · Timeline
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Radiology report · Critical finding record · Radiation dose record · Payment notice for cashier
- Status labels: Verified · Urgent · Insurance cover · Critical

### Schedule › IM-#· Obstetric ultrasound
- Heading: IM-000116 · Obstetric ultrasound
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Obstetric) · Report versions · Version 1: Report Draft · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Payment notice for cashier
- Status labels: Draft · Routine · Insurance cover

### Schedule › IM-#· Knee X-ray
- Heading: IM-000117 · Knee X-ray
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Version 1: Report To verify · Documents · Timeline
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Radiation dose record
- Status labels: To verify · Routine · Paid

### Schedule › IM-#· Thyroid ultrasound (small parts)
- Heading: IM-000114 · Thyroid ultrasound (small parts)
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Small parts) · Report versions · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent
- Status labels: To report · Routine · Paid

### Schedule › IM-#· Abdominal ultrasound
- Heading: IM-000118 · Abdominal ultrasound
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Abdominal) · Report versions · Version 1: Report To verify · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent
- Status labels: To verify · Urgent · Paid

### Schedule › IM-#· Abdomen X-ray
- Heading: IM-000115 · Abdomen X-ray
- Roles: Imaging reception, Radiographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Documents · Timeline
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Radiation dose record · Cancel order · Payment notice for cashier · Check in · Reschedule · No show
- Status labels: To report · Routine · Paid · Arrived · Emergency · Urgent · Insurance cover · Scheduled · Ready · Review · To schedule · Not paid

### Patients › Patients
- Heading: Patients
- Roles: Imaging reception
- Sections: Claudine Mengue
- Table columns: Patient · Sex · Age · Cover · Orders · Action
- Inline fields: Search this list · Sort
- Buttons: All · Female · Male · Insured · Patient · Sex · Age · Cover · Orders · Open

### Patients › Claudine Mengue
- Heading: Claudine Mengue
- Roles: Imaging reception
- Sections: Identity and cover · Imaging history · Cumulative recorded radiation examinations
- Table columns: Order · Examination · Date · Status
- Buttons: Back · Open
- Status labels: Scheduled

### Payment and cover › Payment and cover
- Heading: Payment and cover
- Roles: Imaging reception
- Sections: Esther Nkou · Amount by payment status
- Table columns: Order · Patient · Examination · Price · Payment · Action
- Inline fields: Search this list · Sort
- Buttons: All · Paid · Insurance cover · Not paid · Sent to cashier · Order · Patient · Examination · Price · Payment · Open
- Status labels: Paid · Scheduled · Routine

### Payment and cover › Payment and cover (2)
- Heading: Payment and cover
- Roles: Imaging reception
- Sections: Claudine Mengue · Amount by payment status
- Table columns: Order · Patient · Examination · Price · Payment · Action
- Inline fields: Search this list · Sort
- Buttons: All · Paid · Insurance cover · Not paid · Sent to cashier · Order · Patient · Examination · Price · Payment · Open · Send to cashier
- Status labels: Insurance cover · Scheduled · Routine · Not paid

### Tariffs › Tariffs
- Heading: Tariffs
- Roles: Imaging reception
- Sections: Knee X-ray
- Table columns: Code · Examination · Group · Cash price · Insurance price · Action
- Inline fields: Search this list · Sort
- Buttons: Print tariff list · All · X-ray · CT · Obstetric · Abdominal · Cardiac echo · Small parts · Doppler · Code · Examination · Group · Cash price · Insurance price · Open

### Tariffs › Knee X-ray
- Heading: Knee X-ray
- Roles: Imaging reception
- Sections: Price · Timeline
- Buttons: Ask finance for a change · Back

### Registers › Registers
- Heading: Registers
- Roles: Imaging reception
- Sections: Esther Nkou
- Table columns: Date · Order · Patient · Examination · Status · Action
- Inline fields: Search this list · Sort · Register
- Buttons: Print examination register · All · Today · X-ray · CT · Ultrasound · Date · Order · Patient · Examination · Status · Open
- Status labels: Draft · To report · To verify · Verified · Routine · Released

### Registers › Registers (2)
- Heading: Registers
- Roles: Imaging reception
- Table columns: Date · Order · Patient · Examination · Status · Action
- Inline fields: Search this list · Sort · Register
- Buttons: Print examination register · All · Today · X-ray · CT · Ultrasound · Date · Order · Patient · Examination · Status

### Registers › IM-#· Obstetric ultrasound
- Heading: IM-000116 · Obstetric ultrasound
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Obstetric) · Report versions · Version 1: Report Draft · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Payment notice for cashier
- Status labels: Draft · Routine · Insurance cover

### Reports › Reports
- Heading: Reports
- Roles: Imaging reception
- Sections: Documents · Open orders waiting at each step · Orders by priority
- Buttons: Activity · Turnaround · Quality · Safety and dose · Money · Turnaround report · Results release register

### Reports › Reports (2)
- Heading: Reports
- Roles: Imaging reception
- Sections: Documents · Rejects by reason · Quality checks
- Buttons: Activity · Turnaround · Quality · Safety and dose · Money · Repeat and reject analysis · Critical findings register · Machine and QC summary

### Reports › Reports (3)
- Heading: Reports
- Roles: Imaging reception
- Sections: Documents · Screening results · Scans with radiation
- Buttons: Activity · Turnaround · Quality · Safety and dose · Money · Radiation dose register · Contrast register · Contrast and consumables stock sheet

### Reports › Reports (4)
- Heading: Reports
- Roles: Imaging reception
- Sections: Documents · Value of orders by payment status
- Buttons: Activity · Turnaround · Quality · Safety and dose · Money · Tariff list · Payment and cover status list

### My work › Arrival queue (2)
- Heading: Arrival queue
- Roles: Imaging reception, Sonographer
- Sections: Aminatou Bello · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Schedule · Open · Check in · To report · My drafts · Ultrasound · Measure and draft · Finish report
- Status labels: Routine · To schedule · Scheduled · Emergency · Arrived · To report · Draft

### My work › Arrival queue (3)
- Heading: Arrival queue
- Roles: Imaging reception, Sonographer, Ordering doctor (preview)
- Sections: Esther Nkou · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Check in · Open · Schedule · To report · My drafts · Ultrasound · Finish report · Measure and draft · New order · Waiting · To confirm · Returned to me
- Status labels: Routine · Scheduled · To schedule · Emergency · Arrived · Draft · To report · New · Released · Urgent · Review · Verified

### My work › IM-#· CT head, without contrast
- Heading: IM-000109 · CT head, without contrast
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Documents · Timeline
- Buttons: Cancel order · Back · Request form · Appointment slip · Work label (80 mm)
- Status labels: Arrived · Emergency · Paid

### My work › Results to release (2)
- Heading: Results to release
- Roles: Imaging reception
- Sections: Marie Tabi · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Payment settled · Payment outstanding · Order · Patient · Examination · Priority · Slot · Status · Open · Release
- Status labels: Urgent · Verified · Routine

### Schedule › Results to release
- Heading: Results to release
- Roles: Imaging reception
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Payment settled · Payment outstanding · Order · Patient · Examination · Priority · Slot · Status

### Schedule › Request queue
- Heading: Request queue
- Roles: Imaging reception
- Sections: Paul Eyoa · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · New · Returned to doctor · Urgent or emergency · Order · Patient · Examination · Priority · Slot · Status · Open
- Status labels: Urgent · New

### Schedule › Arrival queue
- Heading: Arrival queue
- Roles: Imaging reception
- Sections: Esther Nkou · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Check in · Open
- Status labels: Routine · Scheduled

### Patients › IM-#· Breast ultrasound (small parts)
- Heading: IM-000107 · Breast ultrasound (small parts)
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Documents · Timeline
- Buttons: Check in · Cancel order · Reschedule · No show · Back · Request form · Appointment slip · Work label (80 mm) · Payment notice for cashier
- Status labels: Scheduled · Routine · Insurance cover

### Payment and cover › IM-#· Abdominal ultrasound
- Heading: IM-000106 · Abdominal ultrasound
- Roles: Imaging reception
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Documents · Timeline
- Buttons: Check in · Cancel order · Reschedule · No show · Back · Request form · Appointment slip · Work label (80 mm) · Payment notice for cashier
- Status labels: Scheduled · Routine · Paid · Insurance cover

### Registers › Registers (3)
- Heading: Registers
- Roles: Imaging reception
- Sections: Samuel Ndoumbe
- Table columns: Date · Order · Patient · Examination · Status · Action
- Inline fields: Search this list · Sort · Register
- Buttons: Print examination register · All · Today · X-ray · CT · Ultrasound · Date · Order · Patient · Examination · Status · Open
- Status labels: Released · To report · To verify · Verified · Routine

### Reports › Reports (5)
- Heading: Reports
- Roles: Imaging reception
- Sections: Documents · Orders by examination · Orders by modality · Orders by status
- Buttons: Activity · Turnaround · Quality · Safety and dose · Money · Daily activity sheet · Examination register · Request register · Monthly imaging report

### Payment and cover › Payment and cover (3)
- Heading: Payment and cover
- Roles: Imaging reception
- Sections: Aminatou Bello · Amount by payment status
- Table columns: Order · Patient · Examination · Price · Payment · Action
- Inline fields: Search this list · Sort
- Buttons: All · Paid · Insurance cover · Not paid · Sent to cashier · Order · Patient · Examination · Price · Payment · Send to cashier · Open
- Status labels: Not paid · Paid · Insurance cover · To schedule · Routine

### Payment and cover › Payment and cover (4)
- Heading: Payment and cover
- Roles: Imaging reception
- Sections: Paul Eyoa · Amount by payment status
- Table columns: Order · Patient · Examination · Price · Payment · Action
- Inline fields: Search this list · Sort
- Buttons: All · Paid · Insurance cover · Not paid · Sent to cashier · Order · Patient · Examination · Price · Payment · Open · Send to cashier
- Status labels: Paid · Insurance cover · Not paid · To report · Routine

### Payment and cover › Payment and cover (5)
- Heading: Payment and cover
- Roles: Imaging reception
- Sections: Ibrahim Sali · Amount by payment status
- Table columns: Order · Patient · Examination · Price · Payment · Action
- Inline fields: Search this list · Sort
- Buttons: All · Paid · Insurance cover · Not paid · Sent to cashier · Order · Patient · Examination · Price · Payment · Send to cashier · Open
- Status labels: Not paid · Paid · Insurance cover · To schedule · Routine

### Scanning queue
- Heading: Scanning queue
- Roles: Radiographer, Sonographer, Head of imaging
- Sections: Brigitte Ewane · This queue by modality · By priority · Florence Abena
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Order · Patient · Examination · Priority · Slot · Status · Record scan · Open
- Status labels: Routine · Ready · Urgent

### Studies and images
- Heading: Studies and images
- Roles: Radiographer, Sonographer, Radiologist, Head of imaging
- Sections: Robert Kamga · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Images · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Not yet reported · Order · Patient · Examination · Images · Status · Open · Measure and draft · Finish report · Write report · Verify · Record call · Release
- Status labels: To report · Draft · To verify · Verified · Urgent

### Radiation dose log
- Heading: Radiation dose log
- Roles: Radiographer, Radiologist, Head of imaging
- Sections: Robert Kamga · Examinations by type
- Table columns: Order · Patient · Examination · Dose · By · Action
- Inline fields: Search this list · Sort
- Buttons: Print dose register · All · X-ray · CT · Children · Order · Patient · Examination · Dose · By · Open
- Status labels: To report · Urgent

### Repeat and reject
- Heading: Repeat and reject
- Roles: Radiographer, Sonographer, Radiologist, Head of imaging
- Sections: RJ-031 · By reason · By radiographer · RJ-032 · RJ-034
- Table columns: Entry · Order · Modality · Reason · By · Action
- Inline fields: Search this list · Sort
- Buttons: Print analysis · All · X-ray · CT · Ultrasound · Entry · Order · Modality · Reason · By · Open

### Rooms and machines
- Heading: Rooms and machines
- Roles: Radiographer, Sonographer, Head of imaging
- Sections: X-ray room 1
- Table columns: Machine · Room · Type · Next service · State · Action
- Inline fields: Search this list · Sort
- Buttons: All · In service · Restricted · Out of service · Machine · Room · Type · Next service · State · Open · Add machine
- Status labels: In service · Restricted

### Maintenance and QC
- Heading: Maintenance and QC
- Roles: Radiographer, Sonographer, Head of imaging
- Sections: MNT-021 · Records by state · Records by machine · MNT-018 · MNT-020
- Table columns: Record · Machine · What · Date · State · Action
- Inline fields: Search this list · Sort
- Buttons: Report a fault · All · Work orders open · QC due · Done · Failed · Record · Machine · What · Date · State · Update · Open · Record result
- Status labels: Open · Planned · Closed · Due · Passed

### Staff dose badges
- Heading: Staff dose badges
- Roles: Radiographer, Head of imaging
- Sections: Sandrine Ateba · Year to date, mSv
- Table columns: Badge · Wearer · Job · Last month · This year · State · Action
- Inline fields: Search this list · Sort
- Buttons: All · Worn · Sent for reading · Badge · Wearer · Job · Last month · This year · State · Open · Enter readings · Print statement
- Status labels: Worn

### Contrast and consumables
- Heading: Contrast and consumables
- Roles: Radiographer, Sonographer, Head of imaging
- Sections: Iodinated contrast 300 mgI/mL, 100 mL · On hand
- Table columns: Item · Kind · On hand · Minimum · Lot and expiry · State · Action
- Inline fields: Search this list · Sort
- Buttons: Record use or count · All · Contrast · Consumable · Low · Item · Kind · On hand · Minimum · Lot and expiry · State · Open
- Status labels: OK · Low

### Scanning queue › Scanning queue
- Heading: Scanning queue
- Roles: Radiographer
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Order · Patient · Examination · Priority · Slot · Status

### Studies and images › Studies and images
- Heading: Studies and images
- Roles: Radiographer
- Sections: Samuel Ndoumbe · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Images · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Not yet reported · Order · Patient · Examination · Images · Status · Open
- Status labels: Released · To report · To verify · Verified · Routine

### Studies and images › Studies and images (2)
- Heading: Studies and images
- Roles: Radiographer
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Images · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Not yet reported · Order · Patient · Examination · Images · Status

### Studies and images › Studies and images (3)
- Heading: Studies and images
- Roles: Radiographer
- Sections: Esther Nkou · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Images · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Not yet reported · Order · Patient · Examination · Images · Status · Open
- Status labels: Draft · Released · To report · To verify · Verified · Routine

### Studies and images › IM-#· Obstetric ultrasound
- Heading: IM-000116 · Obstetric ultrasound
- Roles: Radiographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Obstetric) · Report versions · Version 1: Report Draft · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Log repeat or reject · Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Payment notice for cashier
- Status labels: Draft · Routine · Insurance cover

### Radiation dose log › Radiation dose log
- Heading: Radiation dose log
- Roles: Radiographer
- Sections: Examinations by type
- Table columns: Order · Patient · Examination · Dose · By · Action
- Inline fields: Search this list · Sort
- Buttons: Print dose register · All · X-ray · CT · Children · Order · Patient · Examination · Dose · By

### Radiation dose log › Radiation dose log (2)
- Heading: Radiation dose log
- Roles: Radiographer
- Sections: Samuel Ndoumbe · Examinations by type
- Table columns: Order · Patient · Examination · Dose · By · Action
- Inline fields: Search this list · Sort
- Buttons: Print dose register · All · X-ray · CT · Children · Order · Patient · Examination · Dose · By · Open
- Status labels: Released · Routine

### Radiation dose log › IM-#· Knee X-ray
- Heading: IM-000121 · Knee X-ray
- Roles: Radiographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Version 1: Report Verified · Release · Documents · Timeline
- Buttons: Log repeat or reject · Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Radiology report · Results handover receipt · Image copy (CD) release note · Radiation dose record
- Status labels: Released · Routine · Paid · Verified

### Repeat and reject › Repeat and reject
- Heading: Repeat and reject
- Roles: Radiographer
- Sections: By reason · By radiographer
- Table columns: Entry · Order · Modality · Reason · By · Action
- Inline fields: Search this list · Sort
- Buttons: Print analysis · All · X-ray · CT · Ultrasound · Entry · Order · Modality · Reason · By

### Rooms and machines › Rooms and machines
- Heading: Rooms and machines
- Roles: Radiographer
- Table columns: Machine · Room · Type · Next service · State · Action
- Inline fields: Search this list · Sort
- Buttons: All · In service · Restricted · Out of service · Machine · Room · Type · Next service · State

### Maintenance and QC › Maintenance and QC
- Heading: Maintenance and QC
- Roles: Radiographer
- Sections: QC-101 · Records by state · Records by machine
- Table columns: Record · Machine · What · Date · State · Action
- Inline fields: Search this list · Sort
- Buttons: Report a fault · All · Work orders open · QC due · Done · Failed · Record · Machine · What · Date · State · Record result
- Status labels: Due

### Maintenance and QC › Maintenance and QC (2)
- Heading: Maintenance and QC
- Roles: Radiographer
- Sections: Records by state · Records by machine
- Table columns: Record · Machine · What · Date · State · Action
- Inline fields: Search this list · Sort
- Buttons: Report a fault · All · Work orders open · QC due · Done · Failed · Record · Machine · What · Date · State

### Staff dose badges › Staff dose badges
- Heading: Staff dose badges
- Roles: Radiographer
- Sections: Year to date, mSv
- Table columns: Badge · Wearer · Job · Last month · This year · State · Action
- Inline fields: Search this list · Sort
- Buttons: All · Worn · Sent for reading · Badge · Wearer · Job · Last month · This year · State

### Contrast and consumables › Barium sulfate suspension #mL
- Heading: Barium sulfate suspension 300 mL
- Roles: Radiographer
- Sections: Stock · Timeline
- Buttons: Record use or count · Print stock sheet · Back
- Status labels: Low

### My work › Scanning queue
- Heading: Scanning queue
- Roles: Radiographer
- Sections: Brigitte Ewane · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · X-ray · CT · Ultrasound · Order · Patient · Examination · Priority · Slot · Status · Record scan · Open
- Status labels: Routine · Ready

### Schedule › Arrival queue (2)
- Heading: Arrival queue
- Roles: Radiographer
- Sections: Robert Kamga · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Safety screening · Open · Check in
- Status labels: Emergency · Arrived · Routine · To schedule · Scheduled

### Studies and images › IM-#· Knee X-ray
- Heading: IM-000121 · Knee X-ray
- Roles: Radiographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Version 1: Report Verified · Release · Documents · Timeline
- Buttons: Log repeat or reject · Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Radiology report · Results handover receipt · Image copy (CD) release note · Radiation dose record
- Status labels: Released · Routine · Paid · Verified

### Studies and images › Arrival queue
- Heading: Arrival queue
- Roles: Radiographer
- Sections: Robert Kamga · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Safety screening · Open · Check in
- Status labels: Emergency · Arrived · Routine · To schedule · Scheduled

### Radiation dose log › Arrival queue
- Heading: Arrival queue
- Roles: Radiographer
- Sections: Robert Kamga · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To schedule · Expected · Arrived · Order · Patient · Examination · Priority · Slot · Status · Safety screening · Open · Check in
- Status labels: Emergency · Arrived · Routine · To schedule · Scheduled

### Rooms and machines › Rooms and machines (2)
- Heading: Rooms and machines
- Roles: Radiographer
- Sections: Ultrasound B
- Table columns: Machine · Room · Type · Next service · State · Action
- Inline fields: Search this list · Sort
- Buttons: All · In service · Restricted · Out of service · Machine · Room · Type · Next service · State · Open
- Status labels: Restricted

### Maintenance and QC › MNT-#· Battery would not hold charge
- Heading: MNT-018 · Battery would not hold charge
- Roles: Radiographer
- Sections: Work order · Timeline
- Buttons: Print · Back
- Status labels: Closed

### Contrast and consumables › Contrast and consumables
- Heading: Contrast and consumables
- Roles: Radiographer
- Sections: Barium sulfate suspension 300 mL · On hand
- Table columns: Item · Kind · On hand · Minimum · Lot and expiry · State · Action
- Inline fields: Search this list · Sort
- Buttons: Record use or count · All · Contrast · Consumable · Low · Item · Kind · On hand · Minimum · Lot and expiry · State · Open
- Status labels: Low

### Reporting queue
- Heading: Reporting queue
- Roles: Sonographer, Radiologist, Head of imaging
- Sections: Aminatou Bello · This queue by modality · By priority · Robert Kamga
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To report · My drafts · Ultrasound · Order · Patient · Examination · Priority · Slot · Status · Measure and draft · Open · Finish report · Write report
- Status labels: Routine · To report · Draft · Urgent

### Reporting queue › Reporting queue
- Heading: Reporting queue
- Roles: Sonographer
- Sections: Aminatou Bello · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To report · My drafts · Ultrasound · Order · Patient · Examination · Priority · Slot · Status · Measure and draft · Open · Finish report
- Status labels: Routine · To report · Draft

### Reporting queue › Reporting queue (2)
- Heading: Reporting queue
- Roles: Sonographer
- Sections: Esther Nkou · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · To report · My drafts · Ultrasound · Order · Patient · Examination · Priority · Slot · Status · Finish report · Open · Measure and draft
- Status labels: Routine · Draft · To report

### Reporting queue › IM-#· Obstetric ultrasound
- Heading: IM-000116 · Obstetric ultrasound
- Roles: Sonographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Obstetric) · Report versions · Version 1: Report Draft · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Finish report · Log repeat or reject · Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Payment notice for cashier
- Status labels: Draft · Routine · Insurance cover

### Reporting queue › IM-#· Thyroid ultrasound (small parts)
- Heading: IM-000114 · Thyroid ultrasound (small parts)
- Roles: Sonographer
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Measurements (Small parts) · Report versions · Documents · Timeline
- Table columns: Measurement · Value · Unit
- Buttons: Measure and draft · Log repeat or reject · Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent
- Status labels: To report · Routine · Paid

### Screening review
- Heading: Screening review
- Roles: Radiologist, Head of imaging
- Sections: Jean Fotso · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Emergency · Urgent · Routine · Order · Patient · Examination · Priority · Slot · Status · Review screening · Open
- Status labels: Urgent · Review

### Verification queue
- Heading: Verification queue
- Roles: Radiologist, Head of imaging
- Sections: Michel Onana · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Ultrasound · X-ray and CT · Amendments · Order · Patient · Examination · Priority · Slot · Status · Verify · Open
- Status labels: Urgent · To verify · Routine

### Critical findings
- Heading: Critical findings
- Roles: Radiologist, Head of imaging
- Sections: Marie Tabi · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Communication · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Not communicated · Waiting acknowledgement · Acknowledged · Order · Patient · Examination · Communication · Status · Record call · Open
- Status labels: Not communicated · Verified · Urgent

### My work › IM-#· Chest X-ray, two views
- Heading: IM-000119 · Chest X-ray, two views
- Roles: Radiologist
- Sections: Order · Appointment and payment · Safety screening · Scan · Images · Report versions · Version 1: Report Verified Critical · Critical finding communication · Documents · Timeline
- Buttons: Record call · Add addendum or amendment · Back · Pan · Zoom · Window · Measure · Annotate · Compare · Invert · Cine · Open in hospital PACS viewer · Attach images · Request form · Appointment slip · Work label (80 mm) · Safety screening and consent · Radiology report · Critical finding record · Radiation dose record · Payment notice for cashier
- Status labels: Verified · Urgent · Insurance cover · Critical

### My work › Critical findings
- Heading: Critical findings
- Roles: Radiologist
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Communication · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Not communicated · Waiting acknowledgement · Acknowledged · Order · Patient · Examination · Communication · Status

### Screening review › Screening review
- Heading: Screening review
- Roles: Radiologist
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Emergency · Urgent · Routine · Order · Patient · Examination · Priority · Slot · Status

### Verification queue › Verification queue
- Heading: Verification queue
- Roles: Radiologist
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Ultrasound · X-ray and CT · Amendments · Order · Patient · Examination · Priority · Slot · Status

### Critical findings › Critical findings
- Heading: Critical findings
- Roles: Radiologist
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Communication · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Not communicated · Waiting acknowledgement · Acknowledged · Order · Patient · Examination · Communication · Status

### My work › Screening review
- Heading: Screening review
- Roles: Radiologist
- Sections: Jean Fotso · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Emergency · Urgent · Routine · Order · Patient · Examination · Priority · Slot · Status · Review screening · Open
- Status labels: Urgent · Review

### My work › Verification queue
- Heading: Verification queue
- Roles: Radiologist
- Sections: Michel Onana · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Ultrasound · X-ray and CT · Amendments · Order · Patient · Examination · Priority · Slot · Status · Verify · Open
- Status labels: Urgent · To verify · Routine

### My work › Critical findings (2)
- Heading: Critical findings
- Roles: Radiologist
- Sections: Marie Tabi · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Communication · Status · Action
- Inline fields: Search this list · Sort
- Buttons: All · Not communicated · Waiting acknowledgement · Acknowledged · Order · Patient · Examination · Communication · Status · Record call · Open
- Status labels: Not communicated · Verified · Urgent

### Approvals
- Heading: Approvals
- Roles: Head of imaging
- Sections: X-ray safety screening v2
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State · Open · Decide
- Status labels: Active · Waiting approval

### Audit trail
- Heading: Audit trail
- Roles: Head of imaging
- Sections: Entry
- Table columns: When · Who · Action
- Inline fields: Search this list · Sort
- Buttons: All · Orders · Other · When · Who · Action · Open order

### Settings
- Heading: Settings
- Roles: Head of imaging
- Sections: Workflow rules · Image system (PACS) and scanners · Rooms, protocols, templates and screening questions
- Inline fields: A report is verified by a different person from its author · A risky screening is reviewed by someone other than the requ · Only the ordering doctor may acknowledge · Imaging without an appointment · Payment before the scan (never for emergencies) · Sonographer writes preliminary echography reports
- Buttons: Edit connection · Send worklist to scanners · Rooms and machines · Approvals · Draft a new version

### My work › Approvals
- Heading: Approvals
- Roles: Head of imaging
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State

### My work › Maintenance and QC
- Heading: Maintenance and QC
- Roles: Head of imaging
- Sections: MNT-021 · Records by state · Records by machine
- Table columns: Record · Machine · What · Date · State · Action
- Inline fields: Search this list · Sort
- Buttons: Report a fault · All · Work orders open · QC due · Done · Failed · Record · Machine · What · Date · State · Update · Open · Record result
- Status labels: Open · Planned · Closed · Due · Passed

### Approvals › Approvals
- Heading: Approvals
- Roles: Head of imaging
- Sections: Obstetric ultrasound report v2
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State · Decide
- Status labels: Waiting approval

### Approvals › Approvals (2)
- Heading: Approvals
- Roles: Head of imaging
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State

### Audit trail › Audit trail
- Heading: Audit trail
- Roles: Head of imaging
- Table columns: When · Who · Action
- Inline fields: Search this list · Sort
- Buttons: All · Orders · Other · When · Who · Action

### Settings › Rooms and machines
- Heading: Rooms and machines
- Roles: Head of imaging
- Sections: X-ray room 1
- Table columns: Machine · Room · Type · Next service · State · Action
- Inline fields: Search this list · Sort
- Buttons: Add machine · All · In service · Restricted · Out of service · Machine · Room · Type · Next service · State · Open
- Status labels: In service · Restricted

### Settings › Approvals
- Heading: Approvals
- Roles: Head of imaging
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State

### My work › Approvals (2)
- Heading: Approvals
- Roles: Head of imaging
- Sections: X-ray safety screening v2
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State · Open · Decide
- Status labels: Active · Waiting approval

### My work › Approvals (3)
- Heading: Approvals
- Roles: Head of imaging
- Sections: Obstetric ultrasound report v2
- Table columns: Item · Kind · Drafted by · State · Action
- Inline fields: Search this list · Sort
- Buttons: Draft a new version · All · Waiting approval · Active · Retired · Item · Kind · Drafted by · State · Decide
- Status labels: Waiting approval

### Approvals › X-ray safety screening v#
- Heading: X-ray safety screening v2
- Roles: Head of imaging
- Sections: Version · Timeline
- Buttons: Retire · Back
- Status labels: Active

### My imaging results
- Heading: My imaging results
- Roles: Ordering doctor (preview)
- Sections: Marie Tabi · This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: New order · All · Waiting · To confirm · Returned to me · Order · Patient · Examination · Priority · Slot · Status · Open
- Status labels: Routine · New · To schedule · Scheduled · Urgent · Review · To report · Draft · Verified · Released

### My imaging results › My imaging results
- Heading: My imaging results
- Roles: Ordering doctor (preview)
- Sections: This queue by modality · By priority
- Table columns: Order · Patient · Examination · Priority · Slot · Status · Action
- Inline fields: Search this list · Sort
- Buttons: New order · All · Waiting · To confirm · Returned to me · Order · Patient · Examination · Priority · Slot · Status

## Forms

### Schedule IM-000104
Opened from: My work › Attend next. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Room and machine * Choose… Ultrasound A · Echo room 1 Ultrasound B · Echo room 2 (restrict | select | yes | Choose…; Ultrasound A · Echo room 1; Ultrasound B · Echo room 2 (restricted) |
| Date | date | yes |  |
| Time * Choose… 08:00 08:30 09:00 09:30 10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30 | select | yes | Choose…; 08:00; 08:30; 09:00; 09:30; 10:00; 10:30; 11:00; 11:30; 14:00; 14:30; 15:00; 15:30 |
| Preparation explained to the patient | checkbox | yes |  |

### Find a patient or order
Opened from: My work › Find. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name, patient number or order number | text | yes |  |

### Arrival and identity check: IM-000106
Opened from: My work › Check in. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient said their full name and it matches | checkbox | yes |  |
| Date of birth or age matches | checkbox | yes |  |
| Examination and side confirmed with the patient | checkbox | yes |  |
| Preparation followed * Choose… Yes No Not needed | select | yes | Choose…; Yes; No; Not needed |

### Release results: IM-000120
Opened from: My work › Release. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Release to * Choose… Ordering doctor Ordering doctor and patient Ordering doctor and patie | select | yes | Choose…; Ordering doctor; Ordering doctor and patient; Ordering doctor and patient's representative |
| Name of the person collecting (patient copy) | text |  |  |
| Identity of the collector checked | checkbox | yes |  |

### Register an order (paper request or walk-in)
Opened from: New order › Register an order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient * Choose… Marie Tabi · MC-00124 Paul Eyoa · MC-00131 Esther Nkou · MC-00140 Jean F | select | yes | Choose…; Marie Tabi · MC-00124; Paul Eyoa · MC-00131; Esther Nkou · MC-00140; Jean Fotso · MC-00152; Aminatou Bello · MC-00163; Samuel Ndoumbe · MC-00170; Claudine Mengue · MC-00188; Robert Kamga · MC-00195; Florence Abena · MC-00201; Ibrahim Sali · MC-00217; Brigitte Ewane · MC-00222; Michel Onana · MC-00236 |
| Examination * Choose… Chest X-ray, two views · X-ray Knee X-ray · X-ray Abdomen X-ray · X- | select | yes | Choose…; Chest X-ray, two views · X-ray; Knee X-ray · X-ray; Abdomen X-ray · X-ray; Lumbar spine X-ray · X-ray; CT head, without contrast · CT scanner; CT abdomen with contrast · CT scanner; Obstetric ultrasound · Ultrasound; Abdominal ultrasound · Ultrasound; Cardiac echo (transthoracic) · Ultrasound; Thyroid ultrasound (small parts) · Ultrasound; Breast ultrasound (small parts) · Ultrasound; Lower limb venous Doppler · Ultrasound |
| Priority * Choose… Routine Urgent Emergency | select | yes | Choose…; Routine; Urgent; Emergency |
| Ordering doctor * Choose… Dr. Jean K. Mensah Dr. Sylvie Atangana Dr. Peter Ngwa | select | yes | Choose…; Dr. Jean K. Mensah; Dr. Sylvie Atangana; Dr. Peter Ngwa |
| Contrast required | checkbox |  |  |
| Clinical question | textarea | yes |  |

### Attach images to IM-000116
Opened from: My work › Resume › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Cancel IM-000102
Opened from: Request queue › Open › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Cancel IM-000109
Opened from: Arrival queue › Open › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Attach images to IM-000119
Opened from: Schedule › Marie Tabi Chest X-ray, two views · Verified › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Attach images to IM-000117
Opened from: Schedule › Ibrahim Sali Knee X-ray · To verify › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Attach images to IM-000114
Opened from: Schedule › Aminatou Bello Thyroid ultrasound (small parts) · To report › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Attach images to IM-000118
Opened from: Schedule › Michel Onana Abdominal ultrasound · To verify › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Attach images to IM-000115
Opened from: Schedule › Paul Eyoa Abdomen X-ray · To report › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Attach images to IM-000113
Opened from: Schedule › Robert Kamga Chest X-ray, two views · To report › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Cancel IM-000106
Opened from: Schedule › Esther Nkou Abdominal ultrasound · Scheduled › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Schedule IM-000106
Opened from: Schedule › Esther Nkou Abdominal ultrasound · Scheduled › Reschedule. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Room and machine * Choose… Ultrasound A · Echo room 1 Ultrasound B · Echo room 2 (restrict | select | yes | Choose…; Ultrasound A · Echo room 1; Ultrasound B · Echo room 2 (restricted) |
| Date | date | yes |  |
| Time * Choose… 08:00 08:30 09:00 09:30 10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30 | select | yes | Choose…; 08:00; 08:30; 09:00; 09:30; 10:00; 10:30; 11:00; 11:30; 14:00; 14:30; 15:00; 15:30 |
| Preparation explained to the patient | checkbox | yes |  |

### Patient did not come
Opened from: Schedule › Esther Nkou Abdominal ultrasound · Scheduled › No show. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What was tried (call, message) | textarea | yes |  |

### Cancel IM-000112
Opened from: Schedule › Brigitte Ewane Chest X-ray, two views · Ready › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Cancel IM-000111
Opened from: Schedule › Florence Abena Lower limb venous Doppler · Ready › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Arrival and identity check: IM-000107
Opened from: Schedule › Claudine Mengue Breast ultrasound (small parts) · Scheduled › Check in. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient said their full name and it matches | checkbox | yes |  |
| Date of birth or age matches | checkbox | yes |  |
| Examination and side confirmed with the patient | checkbox | yes |  |
| Preparation followed * Choose… Yes No Not needed | select | yes | Choose…; Yes; No; Not needed |

### Cancel IM-000107
Opened from: Schedule › Claudine Mengue Breast ultrasound (small parts) · Scheduled › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Schedule IM-000107
Opened from: Schedule › Claudine Mengue Breast ultrasound (small parts) · Scheduled › Reschedule. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Room and machine * Choose… Ultrasound A · Echo room 1 Ultrasound B · Echo room 2 (restrict | select | yes | Choose…; Ultrasound A · Echo room 1; Ultrasound B · Echo room 2 (restricted) |
| Date | date | yes |  |
| Time * Choose… 08:00 08:30 09:00 09:30 10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30 | select | yes | Choose…; 08:00; 08:30; 09:00; 09:30; 10:00; 10:30; 11:00; 11:30; 14:00; 14:30; 15:00; 15:30 |
| Preparation explained to the patient | checkbox | yes |  |

### Arrival and identity check: IM-000108
Opened from: Schedule › Michel Onana Lumbar spine X-ray · Scheduled › Check in. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient said their full name and it matches | checkbox | yes |  |
| Date of birth or age matches | checkbox | yes |  |
| Examination and side confirmed with the patient | checkbox | yes |  |
| Preparation followed * Choose… Yes No Not needed | select | yes | Choose…; Yes; No; Not needed |

### Cancel IM-000108
Opened from: Schedule › Michel Onana Lumbar spine X-ray · Scheduled › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Schedule IM-000108
Opened from: Schedule › Michel Onana Lumbar spine X-ray · Scheduled › Reschedule. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Room and machine * Choose… X-ray room 1 · Room R1 Mobile X-ray · Wards | select | yes | Choose…; X-ray room 1 · Room R1; Mobile X-ray · Wards |
| Date | date | yes |  |
| Time * Choose… 08:00 08:30 09:00 09:30 10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30 | select | yes | Choose…; 08:00; 08:30; 09:00; 09:30; 10:00; 10:30; 11:00; 11:30; 14:00; 14:30; 15:00; 15:30 |
| Preparation explained to the patient | checkbox | yes |  |

### Cancel IM-000110
Opened from: Schedule › Jean Fotso CT abdomen with contrast · Review › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Ask finance for a price change
Opened from: Tariffs › Open › Ask finance for a change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Proposed cash price (FCFA) | number | yes |  |
| Reason | textarea | yes |  |

### Cancel IM-000104
Opened from: Arrival queue › To schedule 2 › Open › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### Safety screening: IM-000109
Opened from: My work › Take next. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Allergy (contrast, drugs, latex) * Choose… None known Contrast allergy Other allergy | select | yes | Choose…; None known; Contrast allergy; Other allergy |
| Screening result * Choose… Cleared Needs radiologist review | select | yes | Choose…; Cleared; Needs radiologist review |

### Record scan: IM-000112
Opened from: My work › Record scan. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Machine used * Choose… X-ray room 1 Mobile X-ray | select | yes | Choose…; X-ray room 1; Mobile X-ray |
| I checked the patient's identity again at the machine | checkbox | yes |  |
| Outcome * Choose… Completed Partial | select | yes | Choose…; Completed; Partial |
| Number of series | number | yes |  |
| Number of images | number | yes |  |
| Attach images | file |  |  |
| Dose-area product (Gy·cm²) | number | yes |  |
| Consumable used Choose… Ultrasound gel 250 mL IV cannula 20 G Contrast injector syringe se | select |  | Choose…; Ultrasound gel 250 mL; IV cannula 20 G; Contrast injector syringe set; Probe cover, sterile; Thermal printer roll (ultrasound) |
| Rejected / repeated images | number |  |  |
| Reason for rejects Choose… Patient moved Wrong positioning Under-exposed Over-exposed Arte | select |  | Choose…; Patient moved; Wrong positioning; Under-exposed; Over-exposed; Artefact; Contrast timing |

### Report a fault
Opened from: Maintenance and QC › Report a fault. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Machine * Choose… X-ray room 1 Mobile X-ray CT scanner Ultrasound A Ultrasound B | select | yes | Choose…; X-ray room 1; Mobile X-ray; CT scanner; Ultrasound A; Ultrasound B |
| What is wrong | textarea | yes |  |
| Can the machine still be used? * Choose… In service Restricted Out of service | select | yes | Choose…; In service; Restricted; Out of service |

### Record use, wastage or count
Opened from: Contrast and consumables › Record use or count. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Item * Choose… Iodinated contrast 300 mgI/mL, 100 mL Barium sulfate suspension 300 mL Ultr | select | yes | Choose…; Iodinated contrast 300 mgI/mL, 100 mL; Barium sulfate suspension 300 mL; Ultrasound gel 250 mL; IV cannula 20 G; Contrast injector syringe set; Probe cover, sterile; Thermal printer roll (ultrasound) |
| Movement * Choose… Used Wasted or expired Counted (new quantity) | select | yes | Choose…; Used; Wasted or expired; Counted (new quantity) |
| Quantity | number | yes |  |
| Order number or reason | text | yes |  |

### Repeat or reject: IM-000116
Opened from: Studies and images › Open › Log repeat or reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason * Choose… Patient moved Wrong positioning Under-exposed Over-exposed Artefact Contr | select | yes | Choose…; Patient moved; Wrong positioning; Under-exposed; Over-exposed; Artefact; Contrast timing |
| Note | textarea |  |  |

### Repeat or reject: IM-000121
Opened from: Radiation dose log › Open › Log repeat or reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason * Choose… Patient moved Wrong positioning Under-exposed Over-exposed Artefact Contr | select | yes | Choose…; Patient moved; Wrong positioning; Under-exposed; Over-exposed; Artefact; Contrast timing |
| Note | textarea |  |  |

### Attach images to IM-000121
Opened from: Radiation dose log › Open › Attach images. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Image files from the machine | file |  |  |
| Number of images | number | yes |  |

### Update MNT-021
Opened from: Maintenance and QC › Work orders open 2 › Update. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| State * Choose… Open Planned Closed | select | yes | Choose…; Open; Planned; Closed |
| Work done or next step | textarea | yes |  |
| Return the machine to service | checkbox |  |  |

### Quality check: Tube warm-up and image check
Opened from: Maintenance and QC › QC due 4 › Record result. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Result * Choose… Passed Failed | select | yes | Choose…; Passed; Failed |
| Measured values or observation | text | yes |  |
| Action if failed | textarea |  |  |

### Update MNT-020
Opened from: Maintenance and QC › Work orders open 2 › All 8 › Machine › Update. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| State * Choose… Open Planned Closed | select | yes | Choose…; Open; Planned; Closed |
| Work done or next step | textarea | yes |  |
| Return the machine to service | checkbox |  |  |

### Echography measurements and report: IM-000114
Opened from: My work › Measure and draft. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Right lobe / side (mm) | text |  |  |
| Left lobe / side (mm) | text |  |  |
| Isthmus (mm) | text |  |  |
| Nodules counted | text |  |  |
| Largest nodule (mm) | text |  |  |
| Vascularity | text |  |  |
| Report template * Choose… Chest X-ray report v4 Echocardiography report v2 General Ultraso | select | yes | Choose…; Chest X-ray report v4; Echocardiography report v2; General Ultrasound report |
| Technique | textarea | yes |  |
| Findings | textarea | yes |  |
| Impression | textarea | yes |  |
| Comparison | textarea |  |  |
| Critical finding: the doctor must be telephoned | checkbox |  |  |
| Sign and send for verification (leave unticked to keep a draft) | checkbox |  |  |

### Echography measurements and report: IM-000116
Opened from: My work › Finish report. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Number of fetuses | text |  |  |
| Presentation | text |  |  |
| Fetal heart rate (bpm) | text |  |  |
| Biparietal diameter (mm) | text |  |  |
| Head circumference (mm) | text |  |  |
| Abdominal circumference (mm) | text |  |  |
| Femur length (mm) | text |  |  |
| Estimated gestational age (weeks) | text |  |  |
| Estimated fetal weight (g) | text |  |  |
| Placenta position | text |  |  |
| Amniotic fluid index (cm) | text |  |  |
| Report template * Choose… Chest X-ray report v4 Echocardiography report v2 General Ultraso | select | yes | Choose…; Chest X-ray report v4; Echocardiography report v2; General Ultrasound report |
| Technique | textarea | yes |  |
| Findings | textarea | yes |  |
| Impression | textarea | yes |  |
| Comparison | textarea |  |  |
| Critical finding: the doctor must be telephoned | checkbox |  |  |
| Sign and send for verification (leave unticked to keep a draft) | checkbox |  |  |

### Repeat or reject: IM-000114
Opened from: Reporting queue › To report 1 › Open › Log repeat or reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason * Choose… Patient moved Wrong positioning Under-exposed Over-exposed Artefact Contr | select | yes | Choose…; Patient moved; Wrong positioning; Under-exposed; Over-exposed; Artefact; Contrast timing |
| Note | textarea |  |  |

### Critical finding call: IM-000119
Opened from: My work › Record call. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Person told | text | yes |  |
| Method * Choose… Telephone In person Staff app message | select | yes | Choose…; Telephone; In person; Staff app message |
| Time | time | yes |  |
| The person read the finding back | checkbox | yes |  |
| Words said | textarea | yes |  |

### Vet and set protocol: IM-000102
Opened from: My work › Vet order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Decision * Choose… Accept Return to doctor | select | yes | Choose…; Accept; Return to doctor |
| Protocol Choose… Chest X-ray, PA and lateral Standard CT abdomen with contrast protocol | select |  | Choose…; Chest X-ray, PA and lateral; Standard CT abdomen with contrast protocol |
| Priority * Choose… Routine Urgent Emergency | select | yes | Choose…; Routine; Urgent; Emergency |
| Contrast required | checkbox |  |  |
| Note or reason for return | textarea |  |  |

### Screening review: IM-000110
Opened from: My work › Review screening. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Decision * Choose… Approve Decline | select | yes | Choose…; Approve; Decline |
| Reason and precautions | textarea | yes |  |

### Report: IM-000113
Opened from: My work › Write report. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Report template * Choose… Chest X-ray report v4 Echocardiography report v2 General X-ray r | select | yes | Choose…; Chest X-ray report v4; Echocardiography report v2; General X-ray report |
| Technique | textarea | yes |  |
| Findings | textarea | yes |  |
| Impression | textarea | yes |  |
| Comparison | textarea |  |  |
| Critical finding: the doctor must be telephoned | checkbox |  |  |
| Sign and send for verification (leave unticked to keep a draft) | checkbox |  |  |

### Verify report: IM-000118
Opened from: My work › Verify. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have reviewed the images and the report | checkbox | yes |  |

### Verify report: IM-000117
Opened from: Studies and images › Verify. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have reviewed the images and the report | checkbox | yes |  |

### Change a verified report: IM-000119
Opened from: My work › Open › Add addendum or amendment. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Type * Choose… Addendum Amendment | select | yes | Choose…; Addendum; Amendment |
| Reason | textarea | yes |  |

### Draft a configuration version
Opened from: Approvals › Draft a new version. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Kind * Choose… Protocol Report template Screening questions Critical finding list | select | yes | Choose…; Protocol; Report template; Screening questions; Critical finding list |
| Name | text | yes |  |
| Content | textarea | yes |  |

### Add a room and machine
Opened from: Rooms and machines › Add machine. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name | text | yes |  |
| Room | text | yes |  |
| Type * Choose… X-ray Ultrasound CT scanner | select | yes | Choose…; X-ray; Ultrasound; CT scanner |
| Model | text | yes |  |
| Serial number | text | yes |  |
| Scanner title | text |  |  |

### Enter a badge reading
Opened from: Staff dose badges › Enter readings. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Badge * Choose… DB-01 · Sandrine Ateba DB-02 · Eric Manga DB-03 · Dr. Alain Biya DB-04 · H | select | yes | Choose…; DB-01 · Sandrine Ateba; DB-02 · Eric Manga; DB-03 · Dr. Alain Biya; DB-04 · Head of imaging: Dr. Vivian Ngassa; DB-05 · Ward nurse on mobile X-ray |
| Reading (mSv) | number | yes |  |
| Period | text | yes |  |

### Image system connection
Opened from: Settings › Edit connection. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Viewer address (https) | url | yes |  |
| DICOM worklist address | url |  |  |

### Approve Obstetric ultrasound report v2
Opened from: Approvals › Waiting approval 2 › Decide. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Decision * Choose… Approve Reject | select | yes | Choose…; Approve; Reject |
| Note | textarea |  |  |

### Retire X-ray safety screening v2
Opened from: Approvals › Active 7 › Open › Retire. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea | yes |  |

### New imaging order
Opened from: My work › New order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient * Choose… Marie Tabi · MC-00124 Paul Eyoa · MC-00131 Esther Nkou · MC-00140 Jean F | select | yes | Choose…; Marie Tabi · MC-00124; Paul Eyoa · MC-00131; Esther Nkou · MC-00140; Jean Fotso · MC-00152; Aminatou Bello · MC-00163; Samuel Ndoumbe · MC-00170; Claudine Mengue · MC-00188; Robert Kamga · MC-00195; Florence Abena · MC-00201; Ibrahim Sali · MC-00217; Brigitte Ewane · MC-00222; Michel Onana · MC-00236 |
| Examination * Choose… Chest X-ray, two views · X-ray Knee X-ray · X-ray Abdomen X-ray · X- | select | yes | Choose…; Chest X-ray, two views · X-ray; Knee X-ray · X-ray; Abdomen X-ray · X-ray; Lumbar spine X-ray · X-ray; CT head, without contrast · CT scanner; CT abdomen with contrast · CT scanner; Obstetric ultrasound · Ultrasound; Abdominal ultrasound · Ultrasound; Cardiac echo (transthoracic) · Ultrasound; Thyroid ultrasound (small parts) · Ultrasound; Breast ultrasound (small parts) · Ultrasound; Lower limb venous Doppler · Ultrasound |
| Priority * Choose… Routine Urgent Emergency | select | yes | Choose…; Routine; Urgent; Emergency |
| Contrast required | checkbox |  |  |
| Clinical question | textarea | yes |  |

## Documents, previews and other dialogs

- Print preview (from Tariffs › Print tariff list): Close, Print, Export

## Items drawn

6 roles, 117 screens, 55 forms, 1 documents and dialogs.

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
- [ ] Request queue
- [ ] Arrival queue
- [ ] Results to release
- [ ] Schedule
- [ ] New order
- [ ] Patients
- [ ] Payment and cover
- [ ] Tariffs
- [ ] Registers
- [ ] Reports
- [ ] Help
- [ ] My work › IM-#· Obstetric ultrasound
- [ ] My work › Request queue
- [ ] My work › Arrival queue
- [ ] My work › Results to release
- [ ] Request queue › Request queue
- [ ] Request queue › IM-#· CT abdomen with contrast
- [ ] Arrival queue › Arrival queue
- [ ] Arrival queue › Arrival queue (2)
- [ ] Arrival queue › Arrival queue (3)
- [ ] Arrival queue › IM-#· CT head, without contrast
- [ ] Results to release › Results to release
- [ ] Schedule › IM-#· Chest X-ray, two views
- [ ] Schedule › IM-#· Obstetric ultrasound
- [ ] Schedule › IM-#· Knee X-ray
- [ ] Schedule › IM-#· Thyroid ultrasound (small parts)
- [ ] Schedule › IM-#· Abdominal ultrasound
- [ ] Schedule › IM-#· Abdomen X-ray
- [ ] Patients › Patients
- [ ] Patients › Claudine Mengue
- [ ] Payment and cover › Payment and cover
- [ ] Payment and cover › Payment and cover (2)
- [ ] Tariffs › Tariffs
- [ ] Tariffs › Knee X-ray
- [ ] Registers › Registers
- [ ] Registers › Registers (2)
- [ ] Registers › IM-#· Obstetric ultrasound
- [ ] Reports › Reports
- [ ] Reports › Reports (2)
- [ ] Reports › Reports (3)
- [ ] Reports › Reports (4)
- [ ] My work › Arrival queue (2)
- [ ] My work › Arrival queue (3)
- [ ] My work › IM-#· CT head, without contrast
- [ ] My work › Results to release (2)
- [ ] Schedule › Results to release
- [ ] Schedule › Request queue
- [ ] Schedule › Arrival queue
- [ ] Patients › IM-#· Breast ultrasound (small parts)
- [ ] Payment and cover › IM-#· Abdominal ultrasound
- [ ] Registers › Registers (3)
- [ ] Reports › Reports (5)
- [ ] Payment and cover › Payment and cover (3)
- [ ] Payment and cover › Payment and cover (4)
- [ ] Payment and cover › Payment and cover (5)
- [ ] Scanning queue
- [ ] Studies and images
- [ ] Radiation dose log
- [ ] Repeat and reject
- [ ] Rooms and machines
- [ ] Maintenance and QC
- [ ] Staff dose badges
- [ ] Contrast and consumables
- [ ] Scanning queue › Scanning queue
- [ ] Studies and images › Studies and images
- [ ] Studies and images › Studies and images (2)
- [ ] Studies and images › Studies and images (3)
- [ ] Studies and images › IM-#· Obstetric ultrasound
- [ ] Radiation dose log › Radiation dose log
- [ ] Radiation dose log › Radiation dose log (2)
- [ ] Radiation dose log › IM-#· Knee X-ray
- [ ] Repeat and reject › Repeat and reject
- [ ] Rooms and machines › Rooms and machines
- [ ] Maintenance and QC › Maintenance and QC
- [ ] Maintenance and QC › Maintenance and QC (2)
- [ ] Staff dose badges › Staff dose badges
- [ ] Contrast and consumables › Barium sulfate suspension #mL
- [ ] My work › Scanning queue
- [ ] Schedule › Arrival queue (2)
- [ ] Studies and images › IM-#· Knee X-ray
- [ ] Studies and images › Arrival queue
- [ ] Radiation dose log › Arrival queue
- [ ] Rooms and machines › Rooms and machines (2)
- [ ] Maintenance and QC › MNT-#· Battery would not hold charge
- [ ] Contrast and consumables › Contrast and consumables
- [ ] Reporting queue
- [ ] Reporting queue › Reporting queue
- [ ] Reporting queue › Reporting queue (2)
- [ ] Reporting queue › IM-#· Obstetric ultrasound
- [ ] Reporting queue › IM-#· Thyroid ultrasound (small parts)
- [ ] Screening review
- [ ] Verification queue
- [ ] Critical findings
- [ ] My work › IM-#· Chest X-ray, two views
- [ ] My work › Critical findings
- [ ] Screening review › Screening review
- [ ] Verification queue › Verification queue
- [ ] Critical findings › Critical findings
- [ ] My work › Screening review
- [ ] My work › Verification queue
- [ ] My work › Critical findings (2)
- [ ] Approvals
- [ ] Audit trail
- [ ] Settings
- [ ] My work › Approvals
- [ ] My work › Maintenance and QC
- [ ] Approvals › Approvals
- [ ] Approvals › Approvals (2)
- [ ] Audit trail › Audit trail
- [ ] Settings › Rooms and machines
- [ ] Settings › Approvals
- [ ] My work › Approvals (2)
- [ ] My work › Approvals (3)
- [ ] Approvals › X-ray safety screening v#
- [ ] My imaging results
- [ ] My imaging results › My imaging results

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Schedule IM-000104
- [ ] Find a patient or order
- [ ] Arrival and identity check: IM-000106
- [ ] Release results: IM-000120
- [ ] Register an order (paper request or walk-in)
- [ ] Attach images to IM-000116
- [ ] Cancel IM-000102
- [ ] Cancel IM-000109
- [ ] Attach images to IM-000119
- [ ] Attach images to IM-000117
- [ ] Attach images to IM-000114
- [ ] Attach images to IM-000118
- [ ] Attach images to IM-000115
- [ ] Attach images to IM-000113
- [ ] Cancel IM-000106
- [ ] Schedule IM-000106
- [ ] Patient did not come
- [ ] Cancel IM-000112
- [ ] Cancel IM-000111
- [ ] Arrival and identity check: IM-000107
- [ ] Cancel IM-000107
- [ ] Schedule IM-000107
- [ ] Arrival and identity check: IM-000108
- [ ] Cancel IM-000108
- [ ] Schedule IM-000108
- [ ] Cancel IM-000110
- [ ] Ask finance for a price change
- [ ] Cancel IM-000104
- [ ] Safety screening: IM-000109
- [ ] Record scan: IM-000112
- [ ] Report a fault
- [ ] Record use, wastage or count
- [ ] Repeat or reject: IM-000116
- [ ] Repeat or reject: IM-000121
- [ ] Attach images to IM-000121
- [ ] Update MNT-021
- [ ] Quality check: Tube warm-up and image check
- [ ] Update MNT-020
- [ ] Echography measurements and report: IM-000114
- [ ] Echography measurements and report: IM-000116
- [ ] Repeat or reject: IM-000114
- [ ] Critical finding call: IM-000119
- [ ] Vet and set protocol: IM-000102
- [ ] Screening review: IM-000110
- [ ] Report: IM-000113
- [ ] Verify report: IM-000118
- [ ] Verify report: IM-000117
- [ ] Change a verified report: IM-000119
- [ ] Draft a configuration version
- [ ] Add a room and machine
- [ ] Enter a badge reading
- [ ] Image system connection
- [ ] Approve Obstetric ultrasound report v2
- [ ] Retire X-ray safety screening v2
- [ ] New imaging order

### Documents and dialogs
- [ ] Print preview

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
