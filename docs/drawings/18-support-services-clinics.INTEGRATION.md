# Integrator pack: 18-support-services-clinics

Source of truth: `18-support-services-clinics.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `18-support-services-clinics.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `18-support-services-clinics.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: alert-circle, archive, arrow-back-up, arrow-right, bell, cash, certificate, chart-bar, chart-dots, check, checklist, checks, chef-hat, circle-check, clipboard, clock, device-desktop, download, eye, file-export, forms, help-circle, home, layout-grid, lock, menu-2, paperclip, pencil, player-play, plus, printer, report, search, send, settings, shield-check, stethoscope, tool, tray, users, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Dietitian | My work, Patients and diets, Diet orders, Meal production, Meal delivery, Reports, Notifications (3), Help |
| Kitchen lead | My work, Meal production, Meal delivery, Reports, Notifications (1), Help |
| Nurse | My work, Patients and diets, Diet orders, Meal delivery, Obstetrics and gynaecology, Paediatrics and neonatology, Cardiology, Dentistry, Dermatology, Chronic disease and endocrinology, Oncology, Rehabilitation, Work orders, Reports, Notifications (2), Help |
| Biomedical technician | My work, Equipment register, Commissioning, Work orders, Maintenance records, Return to service or retirement, Reports, Notifications, Help |
| Specialist doctor | My work, Obstetrics and gynaecology, Paediatrics and neonatology, Cardiology, Dentistry, Dermatology, Chronic disease and endocrinology, Oncology, Rehabilitation, Reports, Notifications, Help |
| Department head | My work, Equipment register, Commissioning, Work orders, Return to service or retirement, Hospital operations, Clinical analytics, Report exports, Reports, Settings, Notifications, Help |
| Hospital director | My work, Hospital operations, Clinical analytics, Financial analytics, Report catalogue, Report exports, Return to service or retirement, Prepare and submit reports, Reports, Settings, Notifications, Help |
| Statistician | My work, Hospital operations, Clinical analytics, Financial analytics, Report catalogue, Report exports, Reporting areas, Data needing attention, Prepare and submit reports, Report archive, Report forms, Reports, Notifications, Help |

## Screens

### My work
- Heading: My work
- Roles: Dietitian, Kitchen lead, Nurse, Biomedical technician, Specialist doctor, Department head, Hospital director, Statistician
- Sections: Work waiting · Waiting by area · Latest activity
- Table columns: What · Where · State
- Buttons: Next item · Patients and diets · Diet orders · Waiting for me · Meal production · Open · Meal delivery · Equipment register · Commissioning · Work orders · Obstetrics and gynaecology · Paediatrics and neonatology · Cardiology · Hospital operations · Clinical analytics · Financial analytics
- Status labels: Active · Waiting for a second person · New · Accepted · Open

### Patients and diets
- Heading: Patients and diets
- Roles: Dietitian, Nurse
- Table columns: Patient record · Location · Diet · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a patient · All · Active · Open · Update fasting · Export · Print list
- Status labels: Active

### Diet orders
- Heading: Diet orders
- Roles: Dietitian, Nurse
- Table columns: Patient record · Diet · Texture · State
- Inline fields: Search · Sort As listed By name
- Buttons: New diet order · All · Waiting for a second person · Open · Check restrictions and allergies · Export · Print list
- Status labels: Waiting for a second person

### Meal production
- Heading: Meal production
- Roles: Dietitian, Kitchen lead
- Table columns: Meal · Ward · Portions · State
- Inline fields: Search · Sort As listed By name
- Buttons: Plan a meal · All · New · Open · Close the list at cut-off · Export · Print list
- Status labels: New

### Meal delivery
- Heading: Meal delivery
- Roles: Dietitian, Kitchen lead, Nurse
- Table columns: Patient record · Meal · Diet on tray · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list · Confirm delivered
- Status labels: New

### Reports
- Heading: Reports
- Roles: Dietitian, Kitchen lead, Nurse, Biomedical technician, Specialist doctor, Department head, Hospital director, Statistician
- Sections: Patients and diets · Diet orders · Meal production · Meal delivery · Obstetrics and gynaecology · Paediatrics and neonatology · Cardiology · Dentistry · Dermatology · Chronic disease and endocrinology · Oncology · Rehabilitation · Work orders · Equipment register · Commissioning · Maintenance records · Return to service or retirement · Hospital operations · Clinical analytics · Report exports · Financial analytics · Report catalogue · Prepare and submit reports · Reporting areas · Data needing attention · Report archive · Report forms
- Buttons: Register

### Notifications
- Heading: Notifications
- Roles: Dietitian, Kitchen lead, Nurse, Biomedical technician, Specialist doctor, Department head, Hospital director, Statistician
- Table columns: When · Message · Priority
- Buttons: Settings · Mark all read · Open
- Status labels: Urgent · New

### Help
- Heading: Help
- Roles: Dietitian, Kitchen lead, Nurse, Biomedical technician, Specialist doctor, Department head, Hospital director, Statistician
- Sections: Common tasks

### My work › PP-#
- Heading: PP-000954
- Roles: Dietitian
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Patients and diets · Update fasting · Discharged: close · Correct details · Print · Attach
- Status labels: Active

### My work › Patients and diets
- Heading: Patients and diets
- Roles: Dietitian
- Table columns: Patient record · Location · Diet · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a patient · All · Active · Open · Update fasting · Export · Print list
- Status labels: Active

### My work › Diet orders
- Heading: Diet orders
- Roles: Dietitian
- Table columns: Patient record · Diet · Texture · State
- Inline fields: Search · Sort As listed By name
- Buttons: New diet order · All · Waiting for a second person · Open · Check restrictions and allergies · Export · Print list
- Status labels: Waiting for a second person

### My work › Meal production
- Heading: Meal production
- Roles: Dietitian, Kitchen lead
- Table columns: Meal · Ward · Portions · State
- Inline fields: Search · Sort As listed By name
- Buttons: Plan a meal · All · New · Open · Close the list at cut-off · Export · Print list
- Status labels: New

### Patients and diets › PP-#
- Heading: PP-000954
- Roles: Dietitian
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Patients and diets · Update fasting · Discharged: close · Correct details · Print · Attach
- Status labels: Active

### Diet orders › PP-#
- Heading: PP-000954
- Roles: Dietitian
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Diet orders · Check restrictions and allergies · Correct details · Print · Attach
- Status labels: Waiting for a second person

### Meal production › Lunch
- Heading: Lunch
- Roles: Dietitian
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Meal production · Close the list at cut-off · Correct details · Print · Attach
- Status labels: New

### Meal delivery › PP-#
- Heading: PP-000954
- Roles: Dietitian
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Meal delivery · Print · Attach
- Status labels: New

### My work › Meal delivery
- Heading: Meal delivery
- Roles: Kitchen lead
- Table columns: Patient record · Meal · Diet on tray · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Confirm delivered · Export · Print list
- Status labels: New

### Obstetrics and gynaecology
- Heading: Obstetrics and gynaecology
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Paediatrics and neonatology
- Heading: Paediatrics and neonatology
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Cardiology
- Heading: Cardiology
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Dentistry
- Heading: Dentistry
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Dermatology
- Heading: Dermatology
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Chronic disease and endocrinology
- Heading: Chronic disease and endocrinology
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Oncology
- Heading: Oncology
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Rehabilitation
- Heading: Rehabilitation
- Roles: Nurse, Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Export · Print list · Sign the assessment
- Status labels: New

### Work orders
- Heading: Work orders
- Roles: Nurse, Biomedical technician, Department head
- Table columns: Asset · Fault · Severity · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a fault · All · New · Open · Export · Print list · Start work
- Status labels: New

### Obstetrics and gynaecology › PP-#
- Heading: PP-001000
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Obstetrics and gynaecology · Correct details · Print · Attach
- Status labels: New

### Paediatrics and neonatology › PP-#
- Heading: PP-001001
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Paediatrics and neonatology · Correct details · Print · Attach
- Status labels: New

### Cardiology › PP-#
- Heading: PP-001002
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Cardiology · Correct details · Print · Attach
- Status labels: New

### Dentistry › PP-#
- Heading: PP-001003
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Dentistry · Correct details · Print · Attach
- Status labels: New

### Dermatology › PP-#
- Heading: PP-001004
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Dermatology · Correct details · Print · Attach
- Status labels: New

### Chronic disease and endocrinology › PP-#
- Heading: PP-001005
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Chronic disease and endocrinology · Correct details · Print · Attach
- Status labels: New

### Oncology › PP-#
- Heading: PP-001006
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Oncology · Correct details · Print · Attach
- Status labels: New

### Rehabilitation › PP-#
- Heading: PP-001007
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Rehabilitation · Correct details · Print · Attach
- Status labels: New

### Work orders › Suction pump #
- Heading: Suction pump 3
- Roles: Nurse
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Work orders · Correct details · Print · Attach
- Status labels: New

### Equipment register
- Heading: Equipment register
- Roles: Biomedical technician, Department head
- Table columns: Asset · Type · Serial · State
- Inline fields: Search · Sort As listed By name
- Buttons: Register equipment · All · Accepted · Not in use · Open · Mark unsafe · Export · Print list
- Status labels: Accepted · Not in use

### Commissioning
- Heading: Commissioning
- Roles: Biomedical technician, Department head
- Table columns: Asset · Supplier · Warranty until · State
- Inline fields: Search · Sort As listed By name
- Buttons: Commission · All · New · Open · Record tests · Export · Print list · Reject
- Status labels: New

### Maintenance records
- Heading: Maintenance records
- Roles: Biomedical technician
- Table columns: Work order · Findings · Parts used · State
- Inline fields: Search · Sort As listed By name
- Buttons: Write a record · All · New · Open · Sign the record · Export · Print list
- Status labels: New

### Return to service or retirement
- Heading: Return to service or retirement
- Roles: Biomedical technician, Department head, Hospital director
- Table columns: Asset · Safety tests · Restrictions · State
- Inline fields: Search · Sort As listed By name
- Buttons: Ask for return · All · Waiting for a second person · Open · Export · Print list · Return to service
- Status labels: Waiting for a second person

### My work › Equipment register
- Heading: Equipment register
- Roles: Biomedical technician
- Table columns: Asset · Type · Serial · State
- Inline fields: Search · Sort As listed By name
- Buttons: Register equipment · All · Accepted · Not in use · Open · Mark unsafe · Export · Print list
- Status labels: Accepted · Not in use

### My work › Commissioning
- Heading: Commissioning
- Roles: Biomedical technician
- Table columns: Asset · Supplier · Warranty until · State
- Inline fields: Search · Sort As listed By name
- Buttons: Commission · All · New · Open · Record tests · Export · Print list
- Status labels: New

### My work › Work orders
- Heading: Work orders
- Roles: Biomedical technician
- Table columns: Asset · Fault · Severity · State
- Inline fields: Search · Sort As listed By name
- Buttons: Report a fault · All · New · Open · Start work · Export · Print list
- Status labels: New

### Equipment register › Ultrasound #
- Heading: Ultrasound 1
- Roles: Biomedical technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Equipment register · Mark unsafe · Correct details · Print · Attach
- Status labels: Accepted · Not in use

### Commissioning › Ultrasound #
- Heading: Ultrasound 2
- Roles: Biomedical technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Commissioning · Record tests · Correct details · Print · Attach
- Status labels: New

### Maintenance records › WO-#
- Heading: WO-0001
- Roles: Biomedical technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Maintenance records · Sign the record · Correct details · Print · Attach
- Status labels: New

### Return to service or retirement › Suction pump #
- Heading: Suction pump 3
- Roles: Biomedical technician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Return to service or retirement · Correct details · Print · Attach
- Status labels: Waiting for a second person

### My work › Obstetrics and gynaecology
- Heading: Obstetrics and gynaecology
- Roles: Specialist doctor
- Table columns: Patient record · Sex · Referral · State
- Inline fields: Search · Sort As listed By name
- Buttons: Enrol a patient · All · New · Open · Sign the assessment · Export · Print list
- Status labels: New

### Hospital operations
- Heading: Hospital operations
- Roles: Department head, Hospital director, Statistician
- Table columns: Measure · Value · Definition · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### Clinical analytics
- Heading: Clinical analytics
- Roles: Department head, Hospital director, Statistician
- Table columns: Measure · Numerator · Denominator · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### Settings
- Heading: Settings
- Roles: Department head, Hospital director
- Tabs: Meals · Equipment · Specialty clinics · Reporting
- Sections: Meals · Reporting
- Inline fields: Lunch list closes at · Reason · Monthly report due on day
- Buttons: Discard · Send for approval

### Hospital operations › Outpatient visits
- Heading: Outpatient visits
- Roles: Department head
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Hospital operations · Print · Attach
- Status labels: Active

### Clinical analytics › Antenatal fourth visit
- Heading: Antenatal fourth visit
- Roles: Department head
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Clinical analytics · Print · Attach
- Status labels: Active

### Settings › Settings
- Heading: Settings
- Roles: Department head
- Tabs: Meals · Equipment · Specialty clinics · Reporting
- Sections: Specialty clinics
- Inline fields: Clinics switched on · Reason
- Buttons: Remove Obstetrics and gynaecology · Remove Paediatrics and neonatology · Remove Cardiology · Remove Dentistry · Remove Dermatology · Remove Chronic disease and endocrinology · Remove Oncology · Remove Rehabilitation · Discard · Send for approval

### Settings › Settings (2)
- Heading: Settings
- Roles: Department head
- Tabs: Meals · Equipment · Specialty clinics · Reporting
- Sections: Reporting
- Inline fields: Monthly report due on day · Reason
- Buttons: Discard · Send for approval

### Settings › Settings (3)
- Heading: Settings
- Roles: Department head
- Tabs: Meals · Equipment · Specialty clinics · Reporting
- Sections: Meals
- Inline fields: Lunch list closes at · Reason
- Buttons: Discard · Send for approval

### Settings › Settings (4)
- Heading: Settings
- Roles: Department head
- Tabs: Meals · Equipment · Specialty clinics · Reporting
- Sections: Equipment
- Inline fields: Warn before maintenance · Reason
- Buttons: Discard · Send for approval

### Financial analytics
- Heading: Financial analytics
- Roles: Hospital director, Statistician
- Table columns: Measure · Amount (XAF) · Reconciled · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### Report catalogue
- Heading: Report catalogue
- Roles: Hospital director, Statistician
- Table columns: Report · Who may run it · Parameters · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Run the report · Export · Print list · Add a report
- Status labels: Active

### Prepare and submit reports
- Heading: Prepare and submit reports
- Roles: Hospital director, Statistician
- Table columns: Report type · Period · Content · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · New · Open · Export · Print list · New report · Send for approval
- Status labels: New

### My work › Hospital operations
- Heading: Hospital operations
- Roles: Hospital director
- Table columns: Measure · Value · Definition · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### My work › Clinical analytics
- Heading: Clinical analytics
- Roles: Hospital director
- Table columns: Measure · Numerator · Denominator · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### My work › Financial analytics
- Heading: Financial analytics
- Roles: Hospital director
- Table columns: Measure · Amount (XAF) · Reconciled · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Active · Open · Export · Print list
- Status labels: Active

### Financial analytics › Receipts
- Heading: Receipts
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Financial analytics · Print · Attach
- Status labels: Active

### Report catalogue › Monthly activity
- Heading: Monthly activity
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Report catalogue · Run the report · Print · Attach
- Status labels: Active

### Prepare and submit reports › Monthly disease report
- Heading: Monthly disease report
- Roles: Hospital director
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Prepare and submit reports · Print · Attach
- Status labels: New

### Reporting areas
- Heading: Reporting areas
- Roles: Statistician
- Table columns: Area · Period · Figure · State
- Inline fields: Search · Sort As listed By name
- Buttons: Add a figure · All · Open · Enter paper register total · Export · Print list
- Status labels: Open

### Data needing attention
- Heading: Data needing attention
- Roles: Statistician
- Table columns: Check · Record or figure · Problem · State
- Inline fields: Search · Sort As listed By name
- Buttons: Raise a check · All · Open · Ask for correction · Export · Print list
- Status labels: Open

### Report archive
- Heading: Report archive
- Roles: Statistician
- Table columns: Report · Revision · Sent on · State
- Inline fields: Search · Sort As listed By name
- Buttons: All · Closed · Open · Export · Print list
- Status labels: Closed

### Report forms
- Heading: Report forms
- Roles: Statistician
- Table columns: Form · Version · Cells and codes · State
- Inline fields: Search · Sort As listed By name
- Buttons: New version · All · Active · Open · Retire · Export · Print list
- Status labels: Active

### Reporting areas › Maternity
- Heading: Maternity
- Roles: Statistician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Reporting areas · Enter paper register total · Validate · Correct details · Print · Attach
- Status labels: Open

### Data needing attention › Missing sex
- Heading: Missing sex
- Roles: Statistician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Data needing attention · Ask for correction · Corrected · Correct details · Print · Attach
- Status labels: Open

### Report archive › Monthly disease report October
- Heading: Monthly disease report October
- Roles: Statistician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Report archive · Print · Attach
- Status labels: Closed

### Report forms › Monthly disease report
- Heading: Monthly disease report
- Roles: Statistician
- Sections: Details · Attachments · History (added to, never edited)
- Buttons: Report forms · Retire · Correct details · Print · Attach
- Status labels: Active

## Forms

### Add a patient
Opened from: Patients and diets › Add a patient. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Location | text | yes |  |
| Diet | text | yes |  |
| Restrictions and allergies | text |  |  |
| Fasting | select | yes | —; No; Yes |

### Update fasting
Opened from: Patients and diets › Update fasting. Submit button: Update fasting

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New diet order
Opened from: Diet orders › New diet order. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Diet | select | yes | —; Normal; Diabetic; Low salt; Soft; Liquid; Nil by mouth |
| Texture | text | yes |  |
| Restrictions | textarea |  |  |
| From | date | yes |  |
| Prescriber | text | yes |  |

### Check restrictions and allergies
Opened from: Diet orders › Check restrictions and allergies. Submit button: Check restrictions and allergies

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Plan a meal
Opened from: Meal production › Plan a meal. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Meal | select | yes | —; Breakfast; Lunch; Dinner |
| Ward | text | yes |  |
| Portions | number | yes |  |
| Special diets | textarea | yes |  |
| Cut-off | time | yes |  |

### Close the list at cut-off
Opened from: Meal production › Close the list at cut-off. Submit button: Close the list at cut-off

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Discharged: close
Opened from: My work › Next item › Discharged: close. Submit button: Discharged: close

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Correct details
Opened from: My work › Next item › Correct details. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Location | text | yes |  |
| Diet | text | yes |  |
| Restrictions and allergies | text |  |  |
| Fasting | select | yes | —; No; Yes |
| Reason for the correction | textarea | yes |  |

### Attach a file
Opened from: My work › Next item › Attach. Submit button: Attach

| Field | Type | Required | Choices |
|---|---|---|---|
| File | file | yes |  |

### Confirm delivered
Opened from: Meal delivery › Confirm delivered. Submit button: Confirm delivered

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Enrol a patient
Opened from: Obstetrics and gynaecology › Enrol a patient. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient record | text | yes |  |
| Sex | select | yes | —; Male; Female |
| Referral | text |  |  |
| Team | text | yes |  |
| Assessment: Pregnancy dating, history, antenatal findings | textarea | yes |  |
| Treatment: Labour events or procedure | textarea |  |  |
| Follow-up: Postnatal outcome, newborn link | textarea |  |  |
| Next visit | date |  |  |

### Report a fault
Opened from: Work orders › Report a fault. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Asset | text | yes |  |
| Fault | textarea | yes |  |
| Severity | select | yes | —; Low; High; Unsafe |
| Technician | text |  |  |
| Due | date | yes |  |

### Register equipment
Opened from: Equipment register › Register equipment. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Asset | text | yes |  |
| Type | text | yes |  |
| Serial | text | yes |  |
| Location | text | yes |  |
| Next maintenance | date | yes |  |

### Mark unsafe
Opened from: Equipment register › Mark unsafe. Submit button: Mark unsafe

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Commission
Opened from: Commissioning › Commission. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Asset | text | yes |  |
| Supplier | text | yes |  |
| Warranty until | date | yes |  |
| Installed on | date | yes |  |
| Test evidence | textarea | yes |  |

### Record tests
Opened from: Commissioning › Record tests. Submit button: Record tests

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Write a record
Opened from: Maintenance records › Write a record. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Work order | text | yes |  |
| Findings | textarea | yes |  |
| Parts used | textarea |  |  |
| Calibration | text |  |  |
| Tests after | textarea | yes |  |

### Sign the record
Opened from: Maintenance records › Sign the record. Submit button: Sign the record

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Ask for return
Opened from: Return to service or retirement › Ask for return. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Asset | text | yes |  |
| Safety tests | textarea | yes |  |
| Restrictions | textarea |  |  |
| Disposal evidence | text |  |  |

### Sign the assessment
Opened from: Obstetrics and gynaecology › Sign the assessment. Submit button: Sign the assessment

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Reject
Opened from: Commissioning › Reject. Submit button: Reject

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Return to service
Opened from: Return to service or retirement › Return to service. Submit button: Return to service

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Run the report
Opened from: Report catalogue › Run the report. Submit button: Run the report

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Add a report
Opened from: Report catalogue › Add a report. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Report | text | yes |  |
| Who may run it | text | yes |  |
| Parameters | textarea | yes |  |
| Refresh | text | yes |  |

### Add a figure
Opened from: Reporting areas › Add a figure. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Area | text | yes |  |
| Period | text | yes |  |
| Figure | number | yes |  |
| Not captured | textarea |  |  |

### Enter paper register total
Opened from: Reporting areas › Enter paper register total. Submit button: Enter paper register total

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Raise a check
Opened from: Data needing attention › Raise a check. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Check | text | yes |  |
| Record or figure | text | yes |  |
| Problem | textarea | yes |  |
| Asked of | text | yes |  |

### Ask for correction
Opened from: Data needing attention › Ask for correction. Submit button: Ask for correction

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### New report
Opened from: Prepare and submit reports › New report. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Report type | text | yes |  |
| Period | text | yes |  |
| Content | textarea | yes |  |

### Send for approval
Opened from: Prepare and submit reports › Send for approval. Submit button: Send for approval

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### New version
Opened from: Report forms › New version. Submit button: Save

| Field | Type | Required | Choices |
|---|---|---|---|
| Form | text | yes |  |
| Version | text | yes |  |
| Cells and codes | textarea | yes |  |

### Retire
Opened from: Report forms › Retire. Submit button: Retire

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

### Validate
Opened from: Reporting areas › Open › Validate. Submit button: Validate

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked this | checkbox |  |  |

### Corrected
Opened from: Data needing attention › Open › Corrected. Submit button: Corrected

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason or note | textarea | yes |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Patients and diets › Print list): Print, Close
- Start work (from Work orders › Start work): Close, Start work

## Items drawn

8 roles, 73 screens, 34 forms, 2 documents and dialogs.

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
- [ ] Patients and diets
- [ ] Diet orders
- [ ] Meal production
- [ ] Meal delivery
- [ ] Reports
- [ ] Notifications
- [ ] Help
- [ ] My work › PP-#
- [ ] My work › Patients and diets
- [ ] My work › Diet orders
- [ ] My work › Meal production
- [ ] Patients and diets › PP-#
- [ ] Diet orders › PP-#
- [ ] Meal production › Lunch
- [ ] Meal delivery › PP-#
- [ ] My work › Meal delivery
- [ ] Obstetrics and gynaecology
- [ ] Paediatrics and neonatology
- [ ] Cardiology
- [ ] Dentistry
- [ ] Dermatology
- [ ] Chronic disease and endocrinology
- [ ] Oncology
- [ ] Rehabilitation
- [ ] Work orders
- [ ] Obstetrics and gynaecology › PP-#
- [ ] Paediatrics and neonatology › PP-#
- [ ] Cardiology › PP-#
- [ ] Dentistry › PP-#
- [ ] Dermatology › PP-#
- [ ] Chronic disease and endocrinology › PP-#
- [ ] Oncology › PP-#
- [ ] Rehabilitation › PP-#
- [ ] Work orders › Suction pump #
- [ ] Equipment register
- [ ] Commissioning
- [ ] Maintenance records
- [ ] Return to service or retirement
- [ ] My work › Equipment register
- [ ] My work › Commissioning
- [ ] My work › Work orders
- [ ] Equipment register › Ultrasound #
- [ ] Commissioning › Ultrasound #
- [ ] Maintenance records › WO-#
- [ ] Return to service or retirement › Suction pump #
- [ ] My work › Obstetrics and gynaecology
- [ ] Hospital operations
- [ ] Clinical analytics
- [ ] Settings
- [ ] Hospital operations › Outpatient visits
- [ ] Clinical analytics › Antenatal fourth visit
- [ ] Settings › Settings
- [ ] Settings › Settings (2)
- [ ] Settings › Settings (3)
- [ ] Settings › Settings (4)
- [ ] Financial analytics
- [ ] Report catalogue
- [ ] Prepare and submit reports
- [ ] My work › Hospital operations
- [ ] My work › Clinical analytics
- [ ] My work › Financial analytics
- [ ] Financial analytics › Receipts
- [ ] Report catalogue › Monthly activity
- [ ] Prepare and submit reports › Monthly disease report
- [ ] Reporting areas
- [ ] Data needing attention
- [ ] Report archive
- [ ] Report forms
- [ ] Reporting areas › Maternity
- [ ] Data needing attention › Missing sex
- [ ] Report archive › Monthly disease report October
- [ ] Report forms › Monthly disease report

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Add a patient
- [ ] Update fasting
- [ ] New diet order
- [ ] Check restrictions and allergies
- [ ] Plan a meal
- [ ] Close the list at cut-off
- [ ] Discharged: close
- [ ] Correct details
- [ ] Attach a file
- [ ] Confirm delivered
- [ ] Enrol a patient
- [ ] Report a fault
- [ ] Register equipment
- [ ] Mark unsafe
- [ ] Commission
- [ ] Record tests
- [ ] Write a record
- [ ] Sign the record
- [ ] Ask for return
- [ ] Sign the assessment
- [ ] Reject
- [ ] Return to service
- [ ] Run the report
- [ ] Add a report
- [ ] Add a figure
- [ ] Enter paper register total
- [ ] Raise a check
- [ ] Ask for correction
- [ ] New report
- [ ] Send for approval
- [ ] New version
- [ ] Retire
- [ ] Validate
- [ ] Corrected

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Start work

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.

## Added 17/12 (gaps found against the app's actions)
- [ ] Meal substitutions, Kitchen incidents (diet, kitchen).
- [ ] Indicators and Report schedules (statistician, director, department head).
- [ ] Diet orders: Change the diet. Work orders: Escalate overdue, Resume work.
