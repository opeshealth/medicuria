# Integrator pack: 6-laboratory

Source of truth: `6-laboratory.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `6-laboratory.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap
- Icons: `6-laboratory.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: alert-triangle, arrow-up-right, barcode, bell, building-hospital, calendar, calendar-plus, calendar-time, calendar-x, cash, chart-bar, chart-line, check, checkbox, checks, chevron-down, circle-check, clipboard-check, clock, clock-hour-4, cpu, device-desktop, device-desktop-analytics, dna-2, download, eye, file, file-import, file-text, filter, flask, fridge, history, home, id-badge, info-circle, language, list, list-details, logout, menu-2, microscope, package, package-import, phone, plus, printer, qrcode, refresh, scan, search, send, settings, shield-check, test-pipe, tool, trash, truck, user, users, users-group, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Lab technician | Menu, Dashboard, Samples, Worklist, Results, Analyser results, Sent out tests, Patients, Test Catalog, Quality Control, Equipment, Reagents & Inventory, Reports, Team & Tasks |
| Lab supervisor | Menu, Dashboard, Samples, Worklist, Results, Analyser results, Sent out tests, Patients, Test Catalog, Quality Control, Equipment, Reagents & Inventory, Reports, Team & Tasks, Settings |

## Screens

### Menu
- Heading: Menu
- Roles: Lab technician, Lab supervisor
- Table columns: Time · Patient · Test(s) · Priority · Status · Next step · Result
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Samples received 6 +14% Today · trendnew · Tests in progress 4 +6% Active · trendnew · Results validated 2 +20% Today · trendnew · Pending (time) 6 2 late Since receipt · trendnew · Register Sample · Scan Barcodenew · View Worklist · Enter Results · Validate Results · Print Report · Manage QCnew · Patient Search · View All · All · Routine · Urgent · STAT · AT Alice T. Mbarga P-20261212- · Enter result · JN Jean N. Kaya P-20261212- · Validate · LM Lucie M. Tchinda P-20261212- · PT Patrick T. Ewane P-20261212- · Receive · SM Sandra M. Ebong P-20261212- · EN Eric N. Fotso P-20261212- · Collect · GA Grace A. Njoya P-20261212- · BK Bernard K. Atangana P-20261212- · Accept · MK Mireille K. Onana P-20261212- · Release · Hematology analyzer Normal · Biochemistry analyzer Normal · Immunoassay analyzer Busy · PCR machine Normal · Microscope Normal · Refrigerator (2–8°C) 4.2°C · Open · Reagents in stock · Low stock · Expired · Expiring within 30 days · STAT samples waiting Need immediate attention 10: · 2 samples past time Check the worklist 09: · Quality control due today Run the daily control 08: · Reagent low: CRP kit 2 tests remaining 08: · Maintenance today Biochemistry analyzer, 14:00 07: · MT Marie N. Tchinda Lab supervisor
- Status labels: Urgent · Received · Routine · Entered · Collected · STAT · To collect · Requested · Validated · Normal · Busy · 4.2°C · Released

### Dashboard
- Heading: Dashboard
- Roles: Lab technician, Lab supervisor
- Table columns: Time · Patient · Test(s) · Priority · Status · Next step · Result
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Samples received 6 +14% Today · trendnew · Tests in progress 4 +6% Active · trendnew · Results validated 2 +20% Today · trendnew · Pending (time) 6 2 late Since receipt · trendnew · Register Sample · Scan Barcodenew · View Worklist · Enter Results · Validate Results · Print Report · Manage QCnew · Patient Search · View All · All · Routine · Urgent · STAT · AT Alice T. Mbarga P-20261212- · Enter result · JN Jean N. Kaya P-20261212- · Validate · LM Lucie M. Tchinda P-20261212- · PT Patrick T. Ewane P-20261212- · Receive · SM Sandra M. Ebong P-20261212- · EN Eric N. Fotso P-20261212- · Collect · GA Grace A. Njoya P-20261212- · BK Bernard K. Atangana P-20261212- · Accept · MK Mireille K. Onana P-20261212- · Release · Hematology analyzer Normal · Biochemistry analyzer Normal · Immunoassay analyzer Busy · PCR machine Normal · Microscope Normal · Refrigerator (2–8°C) 4.2°C · Open · Reagents in stock · Low stock · Expired · Expiring within 30 days · STAT samples waiting Need immediate attention 10: · 2 samples past time Check the worklist 09: · Quality control due today Run the daily control 08: · Reagent low: CRP kit 2 tests remaining 08: · Maintenance today Biochemistry analyzer, 14:00 07: · MT Marie N. Tchinda Lab supervisor
- Status labels: Urgent · Received · Routine · Entered · Collected · STAT · To collect · Requested · Validated · Normal · Busy · 4.2°C · Released

### Samples
- Heading: Samples
- Roles: Lab technician, Lab supervisor
- Sections: Samples
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · All · New requests · To collect · To receive · Received · Scan new · Register sample · PT Patrick T. Ewane P-20261212-004 · Male, · Receive · Reject · EN Eric N. Fotso P-20261212-006 · Male, · Collect · GA Grace A. Njoya P-20261212-007 · Female, · BK Bernard K. Atangana P-20261212-008 · Male, · Accept · MT Marie N. Tchinda Lab supervisor · AT Alice T. Mbarga P-20261212-001 · Female, · Enter result · JN Jean N. Kaya P-20261212-002 · Male, · Validate · LM Lucie M. Tchinda P-20261212-003 · Female, · SM Sandra M. Ebong P-20261212-005 · Female, · MK Mireille K. Onana P-20261212-009 · Female, · Release · DF Daniel F. Biya P-20261212-010 · Male, · View report
- Status labels: Urgent · Collected · Routine · To collect · STAT · Requested · Received · Entered · Validated · Released

### Worklist
- Heading: Worklist
- Roles: Lab technician, Lab supervisor
- Sections: Bench worklist
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · All · To enter · To validate · STAT and urgent · Print worklist new · SM Sandra M. Ebong P-20261212-005 · Female, · Validate · AT Alice T. Mbarga P-20261212-001 · Female, · Enter result · JN Jean N. Kaya P-20261212-002 · Male, · LM Lucie M. Tchinda P-20261212-003 · Female, · MT Marie N. Tchinda Lab supervisor
- Status labels: STAT · Entered · Urgent · Received · Routine

### Results
- Heading: Results
- Roles: Lab technician, Lab supervisor
- Sections: Results
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · To validate · To release · Released · Critical · Awaited results follow-up · Escalate overdue critical results · JN Jean N. Kaya P-20261212-002 · Male, · Validate · Preview · SM Sandra M. Ebong P-20261212-005 · Female, · MT Marie N. Tchinda Lab supervisor · DF Daniel F. Biya P-20261212-010 · Male, · View report · Correct · MK Mireille K. Onana P-20261212-009 · Female, · Release · Call doctor
- Status labels: Entered · Released · Validated

### Analyser results
- Heading: Analyser results
- Roles: Lab technician, Lab supervisor
- Sections: Analyser results
- Table columns: Received · Analyser · Sample · Patient · Values · Machine note · State
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Review · Connection log · Print worklist of analyser results · MT Marie N. Tchinda Lab supervisor

### Sent out tests
- Heading: Sent out tests
- Roles: Lab technician, Lab supervisor
- Sections: Tests sent to outside laboratories · Outside laboratories
- Table columns: N° · Patient · Test · Outside laboratory · Result due · State · Name · Does · Telephone
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · All · To send · Sent · Result received · Reviewed · New send-out · Record the result · Open · Review and attach · Hand to courier · Add a laboratory · MT Marie N. Tchinda Lab supervisor

### Patients
- Heading: Patients
- Roles: Lab technician, Lab supervisor
- Sections: Patients
- Inline fields: Search · Name or patient number
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · AT Alice T. Mbarga P-20261212-001 · Female, · Open history · JN Jean N. Kaya P-20261212-002 · Male, · LM Lucie M. Tchinda P-20261212-003 · Female, · PT Patrick T. Ewane P-20261212-004 · Male, · SM Sandra M. Ebong P-20261212-005 · Female, · EN Eric N. Fotso P-20261212-006 · Male, · GA Grace A. Njoya P-20261212-007 · Female, · BK Bernard K. Atangana P-20261212-008 · Male, · MK Mireille K. Onana P-20261212-009 · Female, · DF Daniel F. Biya P-20261212-010 · Male, · MT Marie N. Tchinda Lab supervisor
- Status labels: Received · Entered · Collected · To collect · Requested · Validated · Released

### Test Catalog
- Heading: Test Catalog
- Roles: Lab technician, Lab supervisor
- Sections: Test catalog
- Table columns: Code · Test · Section · Sample · Analytes · Price · Ready innew · State · Analyte · Unit · Critical when · Source
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Open · MT Marie N. Tchinda Lab supervisor · Propose change
- Status labels: Active

### Quality Control
- Heading: Quality Control
- Roles: Lab technician, Lab supervisor
- Sections: Quality controlnew
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Record control · Chart · MT Marie N. Tchinda Lab supervisor
- Status labels: Passed · Due

### Equipment
- Heading: Equipment
- Roles: Lab technician, Lab supervisor
- Sections: Equipmentnew
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Log · Report fault · MT Marie N. Tchinda Lab supervisor
- Status labels: Normal · Busy · 4.2°C

### Reagents & Inventory
- Heading: Reagents & Inventory
- Roles: Lab technician, Lab supervisor
- Sections: Reagents and inventory
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Stock count · Receive delivery · Request from store · Request more · Discard · MT Marie N. Tchinda Lab supervisor
- Status labels: Low · OK · Expiring · Expired

### Reports
- Heading: Reports
- Roles: Lab technician, Lab supervisor
- Sections: Reportsnew
- Table columns: Section · Requested · Released · Waiting · Rejected · Median time · Where the request came from · Requests · STAT · Urgent · Routine · Tests billed · Amount · Paid · Insurance · Free programmesnew
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money · MT Marie N. Tchinda Lab supervisor

### Team & Tasks
- Heading: Team & Tasks
- Roles: Lab technician, Lab supervisor
- Sections: Team and tasksnew
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tasks · Timetable · Technicians · Assign a task · Change · Assign · MT Marie N. Tchinda Lab supervisor · Set a shift · Week of 7–13 December · Send for approval · M · Off · A · N · Leave
- Status labels: Done · In progress · Assigned · Not assigned · M · Off · A · N · Leave

### Test Catalog › Test Catalog › Reference ranges
- Heading: Test Catalog › Reference ranges
- Roles: Lab technician
- Sections: Test catalog
- Table columns: Test · Analyte · Unit · Reference range · Source · State
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Propose change
- Status labels: Active

### Test Catalog › Test Catalog › Critical limits
- Heading: Test Catalog › Critical limits
- Roles: Lab technician
- Sections: Test catalog
- Table columns: Test · Analyte · Unit · Critical when · Source · State
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Propose change
- Status labels: Active

### Test Catalog › Test Catalog › Rejection reasons
- Heading: Test Catalog › Rejection reasons
- Roles: Lab technician
- Sections: Test catalog
- Table columns: Code · Reason shown to staff · State
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Propose change
- Status labels: Active

### Test Catalog › Test Catalog › Escalation timer
- Heading: Test Catalog › Escalation timer
- Roles: Lab technician
- Sections: Test catalog
- Table columns: Critical result not acknowledged after · Escalate to · State
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Propose change
- Status labels: Active

### Test Catalog › Test Catalog › Waiting for approval (#)
- Heading: Test Catalog › Waiting for approval (2)
- Roles: Lab technician
- Sections: Test catalog
- Table columns: What · Proposed change · Proposed by · Source
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Approve · Reject

### Reports › Reports › Tests done
- Heading: Reports › Tests done
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Code · Test · Section · Done · Abnormal · Critical · Not done
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Time taken
- Heading: Reports › Time taken
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Priority · Request → collect · Collect → receive · Receive → result · Result → verify · Verify → release · Total · Within targetnew · Late sample · Test · Waited · Where it waited
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Rejected samples
- Heading: Reports › Rejected samples
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Time · Sample · Patient · Reason · From · Rejected by · Collected again · Count · Share
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Critical results
- Heading: Reports › Critical results
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Time · Patient · Result · Doctor reached · Attempts · Read back · Time to acknowledge · Escalated
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Still pending
- Heading: Reports › Still pending
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Specimen · Patient · Tests · Priority · Step · Waiting
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money
- Status labels: Urgent · Received · Routine · Entered · Collected · STAT · To collect · Requested · Validated

### Reports › Reports › Staff activity
- Heading: Reports › Staff activity
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Staff · Collected · Received · Results entered · Verified · Rejected · Critical calls
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Quality control
- Heading: Reports › Quality control
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Analyzer · Control · Runs · Passed · Warnings · Failed · Action takennew
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Reagent use
- Heading: Reports › Reagent use
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Reagent · Lot · Opening · Received · Used · Discarded · Left · Days leftnew
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Reports › Reports › Money
- Heading: Reports › Money
- Roles: Lab technician
- Sections: Reportsnew
- Table columns: Section · Tests billed · Amount · Paid · Insurance · Waiting · Free programmesnew
- Inline fields: Search · From · To · Section
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Today · This week · This month · Print · PDF · Excel · Daily summary · Tests done · Time taken · Rejected samples · Critical results · Still pending · Staff activity · Quality control · Reagent use · Money

### Results › Results › Awaited results follow-up › Awaited results follow-up
- Heading: Results › Awaited results follow-up › Awaited results follow-up
- Roles: Lab technician
- Sections: Results I am waiting for
- Table columns: Patient · Test · Due · State
- Inline fields: Search
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Awaited results follow-up · Set due date · Record follow-up · Hand over
- Status labels: On time · Late · No due date

### Test Catalog › Test Catalog › Reference ranges › Tests (#)
- Heading: Test Catalog › Reference ranges › Tests (22)
- Roles: Lab technician
- Sections: Test catalog
- Table columns: Code · Test · Section · Sample · Analytes · Price · Ready innew · State
- Inline fields: Search · Find by code, name or LOINC
- Buttons: Scan barcode · MT Marie N. Tchinda Lab technician · Tests · Reference ranges · Critical limits · Rejection reasons · Escalation timer · Waiting for approval · All sections · Hematology · Blood bank · Biochemistry · Parasitology · Serology · Microscopy · Microbiology · Propose new test · Open
- Status labels: Active

### Settings
- Heading: Settings
- Roles: Lab supervisor
- Sections: Laboratory settings
- Inline fields: Search · Who may validate and release results
- Buttons: Scan barcode · MT Marie N. Tchinda Lab supervisor · Change
- Status labels: On · Off · 30 min · 1 h · Set

## Forms

### Menu › Scan barcode
Opened from: Menu › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Menu › Receive
Opened from: Menu › Receive. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Label matches the request | checkbox |  |  |
| Enough volume | checkbox |  |  |
| No clot or haemolysis | checkbox |  |  |

### Menu › Collect
Opened from: Menu › Collect. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Full name | checkbox |  |  |
| Date of birth | checkbox |  |  |
| Hospital number | checkbox |  |  |
| National identity number | checkbox |  |  |
|  | select |  | Urine; Serum; Urine; Swab |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Samples › Scan barcode
Opened from: Samples › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › Scan new
Opened from: Samples › Scan new. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › Register sample
Opened from: Samples › Register sample. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Search by name or number | text |  |  |
|  | select |  | Full blood count; C-reactive protein; Random blood sugar; Glycated haemoglobin; Liver function tests; Malaria test; HIV screening; Urinalysis |
|  | select |  | Routine; Urgent; STAT |
|  | select |  | Blood (EDTA); Serum; Urine; Swab |

### Worklist › Scan barcode
Opened from: Worklist › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Worklist › Enter result
Opened from: Worklist › Enter result. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| value and unit | text |  |  |
| value and unit | text |  |  |
|  | select |  | Hematology analyzer; Biochemistry analyzer; Manual |
|  | select |  | Number; Text; Not done (give reason) |
| optional | text |  |  |
|  | text |  |  |

### Results › Scan barcode
Opened from: Results › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Analyser results › Scan barcode
Opened from: Analyser results › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Sent out tests › Scan barcode
Opened from: Sent out tests › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### New send-out
Opened from: Sent out tests › New send-out. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Patient — Alice T. Mbarga Jean N. Kaya Lucie M. Tchinda Patrick T. Ewane Sandra M. Ebong E | select |  | —; Alice T. Mbarga; Jean N. Kaya; Lucie M. Tchinda; Patrick T. Ewane; Sandra M. Ebong; Eric N. Fotso; Grace A. Njoya; Bernard K. Atangana; Mireille K. Onana; Daniel F. Biya |
| Test | text |  |  |
| Outside laboratory — Centre Pasteur, Douala Laboratoire central de référence, Yaoundé | select |  | —; Centre Pasteur, Douala; Laboratoire central de référence, Yaoundé |
| Reason — Not done on site Analyzer out of service Confirmation Doctor asked | select |  | —; Not done on site; Analyzer out of service; Confirmation; Doctor asked |
| Result expected | date |  |  |
| Price told to the patient (FCFA) | number |  |  |

### Patients › Scan barcode
Opened from: Patients › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Scan barcode
Opened from: Test Catalog › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Quality Control › Scan barcode
Opened from: Quality Control › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Quality Control › Record control
Opened from: Quality Control › Record control. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Level 1; Level 2 |
|  | text |  |  |
| target 5.5 ± 0.3 | text |  |  |

### Equipment › Scan barcode
Opened from: Equipment › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Equipment › Report fault
Opened from: Equipment › Report fault. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Hematology analyzer; Biochemistry analyzer; Immunoassay analyzer; PCR machine; Microscope; Refrigerator (2–8°C) |
|  | text |  |  |
|  | select |  | No, take out of service; Yes, with care |

### Reagents & Inventory › Scan barcode
Opened from: Reagents & Inventory › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reagents & Inventory › Stock count
Opened from: Reagents & Inventory › Stock count. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| counted | text |  |  |
| counted | text |  |  |
| counted | text |  |  |
| counted | text |  |  |
| counted | text |  |  |

### Reagents & Inventory › Receive delivery
Opened from: Reagents & Inventory › Receive delivery. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | CRP kit; Malaria RDT; Glucose reagent; HIV test strips; EDTA tubes; Liver panel reagent; Urine strips |
|  | text |  |  |
| MM/YYYY | text |  |  |
|  | text |  |  |

### Reagents & Inventory › Request from store
Opened from: Reagents & Inventory › Request from store. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | CRP kit; Malaria RDT; Glucose reagent; HIV test strips; EDTA tubes; Liver panel reagent; Urine strips |
|  | text |  |  |
|  | select |  | This week; Today |
|  | text |  |  |

### Reagents & Inventory › Request more
Opened from: Reagents & Inventory › Request more. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | CRP kit; Malaria RDT; Glucose reagent; HIV test strips; EDTA tubes; Liver panel reagent; Urine strips |
|  | text |  |  |
|  | select |  | This week; Today |
|  | text |  |  |

### Reagents & Inventory › Discard
Opened from: Reagents & Inventory › Discard. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |

### Reports › Scan barcode
Opened from: Reports › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Print
Opened from: Reports › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Team & Tasks › Scan barcode
Opened from: Team & Tasks › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › New requests (1) › Scan barcode
Opened from: Samples › New requests (1) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › New requests (1) › Scan new
Opened from: Samples › New requests (1) › Scan new. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › New requests (1) › Register sample
Opened from: Samples › New requests (1) › Register sample. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Search by name or number | text |  |  |
|  | select |  | Full blood count; C-reactive protein; Random blood sugar; Glycated haemoglobin; Liver function tests; Malaria test; HIV screening; Urinalysis |
|  | select |  | Routine; Urgent; STAT |
|  | select |  | Blood (EDTA); Serum; Urine; Swab |

### Samples › To collect (2) › Scan barcode
Opened from: Samples › To collect (2) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › To collect (2) › Scan new
Opened from: Samples › To collect (2) › Scan new. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › To collect (2) › Register sample
Opened from: Samples › To collect (2) › Register sample. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Search by name or number | text |  |  |
|  | select |  | Full blood count; C-reactive protein; Random blood sugar; Glycated haemoglobin; Liver function tests; Malaria test; HIV screening; Urinalysis |
|  | select |  | Routine; Urgent; STAT |
|  | select |  | Blood (EDTA); Serum; Urine; Swab |

### Samples › To collect (2) › Collect
Opened from: Samples › To collect (2) › Collect. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Full name | checkbox |  |  |
| Date of birth | checkbox |  |  |
| Hospital number | checkbox |  |  |
| National identity number | checkbox |  |  |
|  | select |  | Urine; Serum; Urine; Swab |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Samples › To receive (1) › Scan barcode
Opened from: Samples › To receive (1) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › To receive (1) › Scan new
Opened from: Samples › To receive (1) › Scan new. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › To receive (1) › Register sample
Opened from: Samples › To receive (1) › Register sample. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Search by name or number | text |  |  |
|  | select |  | Full blood count; C-reactive protein; Random blood sugar; Glycated haemoglobin; Liver function tests; Malaria test; HIV screening; Urinalysis |
|  | select |  | Routine; Urgent; STAT |
|  | select |  | Blood (EDTA); Serum; Urine; Swab |

### Samples › To receive (1) › Receive
Opened from: Samples › To receive (1) › Receive. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Label matches the request | checkbox |  |  |
| Enough volume | checkbox |  |  |
| No clot or haemolysis | checkbox |  |  |

### Samples › To receive (1) › Reject
Opened from: Samples › To receive (1) › Reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Haemolysed; Clotted; Not enough volume; Wrong tube; Label does not match |
|  | text |  |  |

### Samples › Received (6) › Scan barcode
Opened from: Samples › Received (6) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › Received (6) › Scan new
Opened from: Samples › Received (6) › Scan new. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Samples › Received (6) › Register sample
Opened from: Samples › Received (6) › Register sample. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Search by name or number | text |  |  |
|  | select |  | Full blood count; C-reactive protein; Random blood sugar; Glycated haemoglobin; Liver function tests; Malaria test; HIV screening; Urinalysis |
|  | select |  | Routine; Urgent; STAT |
|  | select |  | Blood (EDTA); Serum; Urine; Swab |

### Samples › Received (6) › Enter result
Opened from: Samples › Received (6) › Enter result. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| value and unit | text |  |  |
| value and unit | text |  |  |
|  | select |  | Hematology analyzer; Biochemistry analyzer; Manual |
|  | select |  | Number; Text; Not done (give reason) |
| optional | text |  |  |
|  | text |  |  |

### Worklist › To enter (2) › Scan barcode
Opened from: Worklist › To enter (2) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Worklist › To enter (2) › Enter result
Opened from: Worklist › To enter (2) › Enter result. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| value and unit | text |  |  |
| value and unit | text |  |  |
|  | select |  | Hematology analyzer; Biochemistry analyzer; Manual |
|  | select |  | Number; Text; Not done (give reason) |
| optional | text |  |  |
|  | text |  |  |

### Worklist › To validate (2) › Scan barcode
Opened from: Worklist › To validate (2) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Worklist › STAT and urgent (2) › Scan barcode
Opened from: Worklist › STAT and urgent (2) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Worklist › STAT and urgent (2) › Enter result
Opened from: Worklist › STAT and urgent (2) › Enter result. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| value and unit | text |  |  |
| value and unit | text |  |  |
|  | select |  | Hematology analyzer; Biochemistry analyzer; Manual |
|  | select |  | Number; Text; Not done (give reason) |
| optional | text |  |  |
|  | text |  |  |

### Results › Awaited results follow-up › Scan barcode
Opened from: Results › Awaited results follow-up › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Sent out tests › To send (1) › Scan barcode
Opened from: Sent out tests › To send (1) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Hand to courier
Opened from: Sent out tests › To send (1) › Hand to courier. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Courier name | text |  |  |
| Transport temperature — 2–8 °C Room temperature Frozen | select |  | —; 2–8 °C; Room temperature; Frozen |
| Number of tubes or containers | number |  |  |

### Sent out tests › Sent (1) › Scan barcode
Opened from: Sent out tests › Sent (1) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Record the outside result
Opened from: Sent out tests › Sent (1) › Record the result. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Result as written on their report | textarea |  |  |
| Their report number | text |  |  |
| Scan of their report | file |  |  |

### Sent out tests › Result received (1) › Scan barcode
Opened from: Sent out tests › Result received (1) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Review and attach to the record
Opened from: Sent out tests › Result received (1) › Review and attach. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Report matches the patient and the request — Yes No | select |  | —; Yes; No |
| Comment for the doctor | textarea |  |  |

### Sent out tests › Reviewed (0) › Scan barcode
Opened from: Sent out tests › Reviewed (0) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Reference ranges › Scan barcode
Opened from: Test Catalog › Reference ranges › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Reference ranges › Propose change
Opened from: Test Catalog › Reference ranges › Propose change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Reference range; Critical limit |
|  | select |  | FBC; HB; ESR; BG; CRP; RBS; FBS; HBA1C; UE; CREA; LFT; LIPID; MAL; STOOL; HIV; HBSAG; WIDAL; CD4; UA; UCULT; BCULT; PREG |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Test Catalog › Critical limits › Scan barcode
Opened from: Test Catalog › Critical limits › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Critical limits › Propose change
Opened from: Test Catalog › Critical limits › Propose change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Reference range; Critical limit |
|  | select |  | FBC; HB; ESR; BG; CRP; RBS; FBS; HBA1C; UE; CREA; LFT; LIPID; MAL; STOOL; HIV; HBSAG; WIDAL; CD4; UA; UCULT; BCULT; PREG |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Test Catalog › Rejection reasons › Scan barcode
Opened from: Test Catalog › Rejection reasons › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Rejection reasons › Propose change
Opened from: Test Catalog › Rejection reasons › Propose change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Test Catalog › Escalation timer › Scan barcode
Opened from: Test Catalog › Escalation timer › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Escalation timer › Propose change
Opened from: Test Catalog › Escalation timer › Propose change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | select |  | Department head; Medical director |
|  | text |  |  |

### Test Catalog › Waiting for approval (2) › Scan barcode
Opened from: Test Catalog › Waiting for approval (2) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Tests done › Scan barcode
Opened from: Reports › Tests done › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Tests done › Print
Opened from: Reports › Tests done › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Time taken › Scan barcode
Opened from: Reports › Time taken › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Time taken › Print
Opened from: Reports › Time taken › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Rejected samples › Scan barcode
Opened from: Reports › Rejected samples › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Rejected samples › Print
Opened from: Reports › Rejected samples › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Critical results › Scan barcode
Opened from: Reports › Critical results › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Critical results › Print
Opened from: Reports › Critical results › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Still pending › Scan barcode
Opened from: Reports › Still pending › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Still pending › Print
Opened from: Reports › Still pending › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Staff activity › Scan barcode
Opened from: Reports › Staff activity › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Staff activity › Print
Opened from: Reports › Staff activity › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Quality control › Scan barcode
Opened from: Reports › Quality control › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Quality control › Print
Opened from: Reports › Quality control › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Reagent use › Scan barcode
Opened from: Reports › Reagent use › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Reagent use › Print
Opened from: Reports › Reagent use › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Reports › Money › Scan barcode
Opened from: Reports › Money › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Reports › Money › Print
Opened from: Reports › Money › Print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Patient result report; Bench worklist; Sample labels; Daily laboratory report |
|  | select |  | Daniel F. Biya |
|  | select |  | Laboratory A4; Label printer |

### Team & Tasks › Timetable › Scan barcode
Opened from: Team & Tasks › Timetable › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Team & Tasks › Technicians (4) › Scan barcode
Opened from: Team & Tasks › Technicians (4) › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Results › Awaited results follow-up › Awaited results follow-up › Scan barcode
Opened from: Results › Awaited results follow-up › Awaited results follow-up › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Test Catalog › Critical limits › Blood bank › Scan barcode
Opened from: Test Catalog › Critical limits › Blood bank › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

### Results › Correct
Opened from: Results › Correct. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | text |  |  |
|  | select |  | Wrong value typed; Repeated analysis; Wrong patient sample |

### Test Catalog › Propose change
Opened from: Test Catalog › Propose change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
|  | select |  | Reference range; Critical limit |
|  | select |  | FBC; HB; ESR; BG; CRP; RBS; FBS; HBA1C; UE; CREA; LFT; LIPID; MAL; STOOL; HIV; HBSAG; WIDAL; CD4; UA; UCULT; BCULT; PREG |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |
|  | text |  |  |

### Settings › Scan barcode
Opened from: Settings › Scan barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| LAB-26-104 | text |  |  |

## Documents, previews and other dialogs

- Menu › 5 (from Menu › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Marie N. Tchinda (from Menu › MT Marie N. Tchinda Lab technician): Close, My profile, Sign out
- Samples › 5 (from Samples › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Worklist › 5 (from Worklist › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Print preview (from Worklist › Print worklist new): FR + EN, Français, English, A4, A5, 80 mm, Print, Close
- Worklist › SM Sandra M. Ebong P-20261212-005 · Female, 36 (from Worklist › SM Sandra M. Ebong P-20261212-005 · Female, 36): Close, Validate
- Worklist › Validate (from Worklist › Validate): Close, Verify, Verify all entered results, Return for re-entry
- Worklist › AT Alice T. Mbarga P-20261212-001 · Female, 32 (from Worklist › AT Alice T. Mbarga P-20261212-001 · Female, 32): Close, Enter result
- Results › 5 (from Results › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Analyser results › 5 (from Analyser results › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- AR-118 · Biochemistry analyzer (from Analyser results › Review): Close, Accept into the result, Run again, Reject
- Connection log (from Analyser results › Connection log): Close
- Sent out tests › 5 (from Sent out tests › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › 5 (from Patients › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patients › AT Alice T. Mbarga P-20261212-001 · Female, 32 (from Patients › AT Alice T. Mbarga P-20261212-001 · Female, 32): Close, Enter result
- Patients › Open history (from Patients › Open history): Close, Enter result
- Patients › JN Jean N. Kaya P-20261212-002 · Male, 54 (from Patients › JN Jean N. Kaya P-20261212-002 · Male, 54): Close, Validate
- Patients › LM Lucie M. Tchinda P-20261212-003 · Female, 41 (from Patients › LM Lucie M. Tchinda P-20261212-003 · Female, 41): Close, Enter result
- Patients › PT Patrick T. Ewane P-20261212-004 · Male, 27 (from Patients › PT Patrick T. Ewane P-20261212-004 · Male, 27): Close, Receive
- Patients › SM Sandra M. Ebong P-20261212-005 · Female, 36 (from Patients › SM Sandra M. Ebong P-20261212-005 · Female, 36): Close, Validate
- Patients › EN Eric N. Fotso P-20261212-006 · Male, 45 (from Patients › EN Eric N. Fotso P-20261212-006 · Male, 45): Close, Collect
- Patients › GA Grace A. Njoya P-20261212-007 · Female, 29 (from Patients › GA Grace A. Njoya P-20261212-007 · Female, 29): Close, Collect
- Patients › BK Bernard K. Atangana P-20261212-008 · Male, 63 (from Patients › BK Bernard K. Atangana P-20261212-008 · Male, 63): Close, Accept
- Patients › MK Mireille K. Onana P-20261212-009 · Female, 58 (from Patients › MK Mireille K. Onana P-20261212-009 · Female, 58): Close, Release
- Patients › DF Daniel F. Biya P-20261212-010 · Male, 19 (from Patients › DF Daniel F. Biya P-20261212-010 · Male, 19): Close
- Test Catalog › 5 (from Test Catalog › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Quality Control › 5 (from Quality Control › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Quality Control › Chart (from Quality Control › Chart): Close
- Equipment › 5 (from Equipment › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Equipment › Log (from Equipment › Log): Close
- Reagents & Inventory › 5 (from Reagents & Inventory › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › 5 (from Reports › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & Tasks › 5 (from Team & Tasks › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Samples › New requests (1) › 5 (from Samples › New requests (1) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Samples › New requests (1) › BK Bernard K. Atangana P-20261212-008 · Male, 63 (from Samples › New requests (1) › BK Bernard K. Atangana P-20261212-008 · Male, 63): Close, Accept
- Samples › New requests (1) › Accept (from Samples › New requests (1) › Accept): Close, Accept, Return to doctor
- Samples › To collect (2) › 5 (from Samples › To collect (2) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Samples › To collect (2) › EN Eric N. Fotso P-20261212-006 · Male, 45 (from Samples › To collect (2) › EN Eric N. Fotso P-20261212-006 · Male, 45): Close, Collect
- Samples › To collect (2) › GA Grace A. Njoya P-20261212-007 · Female, 29 (from Samples › To collect (2) › GA Grace A. Njoya P-20261212-007 · Female, 29): Close, Collect
- Samples › To receive (1) › 5 (from Samples › To receive (1) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Samples › To receive (1) › PT Patrick T. Ewane P-20261212-004 · Male, 27 (from Samples › To receive (1) › PT Patrick T. Ewane P-20261212-004 · Male, 27): Close, Receive
- Samples › Received (6) › 5 (from Samples › Received (6) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Samples › Received (6) › AT Alice T. Mbarga P-20261212-001 · Female, 32 (from Samples › Received (6) › AT Alice T. Mbarga P-20261212-001 · Female, 32): Close, Enter result
- Samples › Received (6) › JN Jean N. Kaya P-20261212-002 · Male, 54 (from Samples › Received (6) › JN Jean N. Kaya P-20261212-002 · Male, 54): Close, Validate
- Samples › Received (6) › Validate (from Samples › Received (6) › Validate): Close, Verify, Verify all entered results, Return for re-entry
- Samples › Received (6) › LM Lucie M. Tchinda P-20261212-003 · Female, 41 (from Samples › Received (6) › LM Lucie M. Tchinda P-20261212-003 · Female, 41): Close, Enter result
- Samples › Received (6) › SM Sandra M. Ebong P-20261212-005 · Female, 36 (from Samples › Received (6) › SM Sandra M. Ebong P-20261212-005 · Female, 36): Close, Validate
- Samples › Received (6) › MK Mireille K. Onana P-20261212-009 · Female, 58 (from Samples › Received (6) › MK Mireille K. Onana P-20261212-009 · Female, 58): Close, Release
- Samples › Received (6) › Release (from Samples › Received (6) › Release): Close, Release to doctor
- Samples › Received (6) › DF Daniel F. Biya P-20261212-010 · Male, 19 (from Samples › Received (6) › DF Daniel F. Biya P-20261212-010 · Male, 19): Close
- Samples › Received (6) › View report (from Samples › Received (6) › View report): Close, English, Français, Correct report, Doctor: sign off, Print A4
- Worklist › To enter (2) › 5 (from Worklist › To enter (2) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Worklist › To enter (2) › AT Alice T. Mbarga P-20261212-001 · Female, 32 (from Worklist › To enter (2) › AT Alice T. Mbarga P-20261212-001 · Female, 32): Close, Enter result
- Worklist › To enter (2) › LM Lucie M. Tchinda P-20261212-003 · Female, 41 (from Worklist › To enter (2) › LM Lucie M. Tchinda P-20261212-003 · Female, 41): Close, Enter result
- Worklist › To validate (2) › 5 (from Worklist › To validate (2) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Worklist › To validate (2) › SM Sandra M. Ebong P-20261212-005 · Female, 36 (from Worklist › To validate (2) › SM Sandra M. Ebong P-20261212-005 · Female, 36): Close, Validate
- Worklist › To validate (2) › Validate (from Worklist › To validate (2) › Validate): Close, Verify, Verify all entered results, Return for re-entry
- Worklist › To validate (2) › JN Jean N. Kaya P-20261212-002 · Male, 54 (from Worklist › To validate (2) › JN Jean N. Kaya P-20261212-002 · Male, 54): Close, Validate
- Worklist › STAT and urgent (2) › 5 (from Worklist › STAT and urgent (2) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Worklist › STAT and urgent (2) › SM Sandra M. Ebong P-20261212-005 · Female, 36 (from Worklist › STAT and urgent (2) › SM Sandra M. Ebong P-20261212-005 · Female, 36): Close, Validate
- Worklist › STAT and urgent (2) › Validate (from Worklist › STAT and urgent (2) › Validate): Close, Verify, Verify all entered results, Return for re-entry
- Worklist › STAT and urgent (2) › AT Alice T. Mbarga P-20261212-001 · Female, 32 (from Worklist › STAT and urgent (2) › AT Alice T. Mbarga P-20261212-001 · Female, 32): Close, Enter result
- Results › Awaited results follow-up › 5 (from Results › Awaited results follow-up › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Results › Awaited results follow-up › Preview (from Results › Awaited results follow-up › Preview): Close, English, Français, Correct report, Doctor: sign off, Print A4
- Sent out tests › To send (1) › 5 (from Sent out tests › To send (1) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- SO-039 (from Sent out tests › To send (1) › Open): Close, Request form, Dispatch list, Cancel send-out
- Sent out tests › Sent (1) › 5 (from Sent out tests › Sent (1) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- SO-041 (from Sent out tests › Sent (1) › Open): Close, Request form, Dispatch list, Cancel send-out
- Sent out tests › Result received (1) › 5 (from Sent out tests › Result received (1) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- SO-040 (from Sent out tests › Result received (1) › Open): Close, Request form, Dispatch list, Result report
- Sent out tests › Reviewed (0) › 5 (from Sent out tests › Reviewed (0) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Test Catalog › Reference ranges › 5 (from Test Catalog › Reference ranges › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Test Catalog › Critical limits › 5 (from Test Catalog › Critical limits › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Test Catalog › Rejection reasons › 5 (from Test Catalog › Rejection reasons › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Test Catalog › Escalation timer › 5 (from Test Catalog › Escalation timer › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Test Catalog › Waiting for approval (2) › 5 (from Test Catalog › Waiting for approval (2) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Tests done › 5 (from Reports › Tests done › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Time taken › 5 (from Reports › Time taken › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Rejected samples › 5 (from Reports › Rejected samples › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Critical results › 5 (from Reports › Critical results › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Still pending › 5 (from Reports › Still pending › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Staff activity › 5 (from Reports › Staff activity › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Quality control › 5 (from Reports › Quality control › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Reagent use › 5 (from Reports › Reagent use › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › Money › 5 (from Reports › Money › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & Tasks › Timetable › 5 (from Team & Tasks › Timetable › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Team & Tasks › Technicians (4) › 5 (from Team & Tasks › Technicians (4) › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Results › Awaited results follow-up › Awaited results follow-up › 5 (from Results › Awaited results follow-up › Awaited results follow-up › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Test Catalog › Critical limits › Blood bank › 5 (from Test Catalog › Critical limits › Blood bank › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Results › DF Daniel F. Biya P-20261212-010 · Male, 19 (from Results › DF Daniel F. Biya P-20261212-010 · Male, 19): Close
- Results › View report (from Results › View report): Close, English, Français, Correct report, Doctor: sign off, Print A4
- Settings › 5 (from Settings › 5): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications

## Items drawn

2 roles, 31 screens, 90 forms, 92 documents and dialogs.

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
- [ ] Menu
- [ ] Dashboard
- [ ] Samples
- [ ] Worklist
- [ ] Results
- [ ] Analyser results
- [ ] Sent out tests
- [ ] Patients
- [ ] Test Catalog
- [ ] Quality Control
- [ ] Equipment
- [ ] Reagents & Inventory
- [ ] Reports
- [ ] Team & Tasks
- [ ] Test Catalog › Test Catalog › Reference ranges
- [ ] Test Catalog › Test Catalog › Critical limits
- [ ] Test Catalog › Test Catalog › Rejection reasons
- [ ] Test Catalog › Test Catalog › Escalation timer
- [ ] Test Catalog › Test Catalog › Waiting for approval (#)
- [ ] Reports › Reports › Tests done
- [ ] Reports › Reports › Time taken
- [ ] Reports › Reports › Rejected samples
- [ ] Reports › Reports › Critical results
- [ ] Reports › Reports › Still pending
- [ ] Reports › Reports › Staff activity
- [ ] Reports › Reports › Quality control
- [ ] Reports › Reports › Reagent use
- [ ] Reports › Reports › Money
- [ ] Results › Results › Awaited results follow-up › Awaited results follow-up
- [ ] Test Catalog › Test Catalog › Reference ranges › Tests (#)
- [ ] Settings

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Menu › Scan barcode
- [ ] Menu › Receive
- [ ] Menu › Collect
- [ ] Samples › Scan barcode
- [ ] Samples › Scan new
- [ ] Samples › Register sample
- [ ] Worklist › Scan barcode
- [ ] Worklist › Enter result
- [ ] Results › Scan barcode
- [ ] Analyser results › Scan barcode
- [ ] Sent out tests › Scan barcode
- [ ] New send-out
- [ ] Patients › Scan barcode
- [ ] Test Catalog › Scan barcode
- [ ] Quality Control › Scan barcode
- [ ] Quality Control › Record control
- [ ] Equipment › Scan barcode
- [ ] Equipment › Report fault
- [ ] Reagents & Inventory › Scan barcode
- [ ] Reagents & Inventory › Stock count
- [ ] Reagents & Inventory › Receive delivery
- [ ] Reagents & Inventory › Request from store
- [ ] Reagents & Inventory › Request more
- [ ] Reagents & Inventory › Discard
- [ ] Reports › Scan barcode
- [ ] Reports › Print
- [ ] Team & Tasks › Scan barcode
- [ ] Samples › New requests (1) › Scan barcode
- [ ] Samples › New requests (1) › Scan new
- [ ] Samples › New requests (1) › Register sample
- [ ] Samples › To collect (2) › Scan barcode
- [ ] Samples › To collect (2) › Scan new
- [ ] Samples › To collect (2) › Register sample
- [ ] Samples › To collect (2) › Collect
- [ ] Samples › To receive (1) › Scan barcode
- [ ] Samples › To receive (1) › Scan new
- [ ] Samples › To receive (1) › Register sample
- [ ] Samples › To receive (1) › Receive
- [ ] Samples › To receive (1) › Reject
- [ ] Samples › Received (6) › Scan barcode
- [ ] Samples › Received (6) › Scan new
- [ ] Samples › Received (6) › Register sample
- [ ] Samples › Received (6) › Enter result
- [ ] Worklist › To enter (2) › Scan barcode
- [ ] Worklist › To enter (2) › Enter result
- [ ] Worklist › To validate (2) › Scan barcode
- [ ] Worklist › STAT and urgent (2) › Scan barcode
- [ ] Worklist › STAT and urgent (2) › Enter result
- [ ] Results › Awaited results follow-up › Scan barcode
- [ ] Sent out tests › To send (1) › Scan barcode
- [ ] Hand to courier
- [ ] Sent out tests › Sent (1) › Scan barcode
- [ ] Record the outside result
- [ ] Sent out tests › Result received (1) › Scan barcode
- [ ] Review and attach to the record
- [ ] Sent out tests › Reviewed (0) › Scan barcode
- [ ] Test Catalog › Reference ranges › Scan barcode
- [ ] Test Catalog › Reference ranges › Propose change
- [ ] Test Catalog › Critical limits › Scan barcode
- [ ] Test Catalog › Critical limits › Propose change
- [ ] Test Catalog › Rejection reasons › Scan barcode
- [ ] Test Catalog › Rejection reasons › Propose change
- [ ] Test Catalog › Escalation timer › Scan barcode
- [ ] Test Catalog › Escalation timer › Propose change
- [ ] Test Catalog › Waiting for approval (2) › Scan barcode
- [ ] Reports › Tests done › Scan barcode
- [ ] Reports › Tests done › Print
- [ ] Reports › Time taken › Scan barcode
- [ ] Reports › Time taken › Print
- [ ] Reports › Rejected samples › Scan barcode
- [ ] Reports › Rejected samples › Print
- [ ] Reports › Critical results › Scan barcode
- [ ] Reports › Critical results › Print
- [ ] Reports › Still pending › Scan barcode
- [ ] Reports › Still pending › Print
- [ ] Reports › Staff activity › Scan barcode
- [ ] Reports › Staff activity › Print
- [ ] Reports › Quality control › Scan barcode
- [ ] Reports › Quality control › Print
- [ ] Reports › Reagent use › Scan barcode
- [ ] Reports › Reagent use › Print
- [ ] Reports › Money › Scan barcode
- [ ] Reports › Money › Print
- [ ] Team & Tasks › Timetable › Scan barcode
- [ ] Team & Tasks › Technicians (4) › Scan barcode
- [ ] Results › Awaited results follow-up › Awaited results follow-up › Scan barcode
- [ ] Test Catalog › Critical limits › Blood bank › Scan barcode
- [ ] Results › Correct
- [ ] Test Catalog › Propose change
- [ ] Settings › Scan barcode

### Documents and dialogs
- [ ] Menu › 5
- [ ] Marie N. Tchinda
- [ ] Samples › 5
- [ ] Worklist › 5
- [ ] Print preview
- [ ] Worklist › SM Sandra M. Ebong P-20261212-005 · Female, 36
- [ ] Worklist › Validate
- [ ] Worklist › AT Alice T. Mbarga P-20261212-001 · Female, 32
- [ ] Results › 5
- [ ] Analyser results › 5
- [ ] AR-118 · Biochemistry analyzer
- [ ] Connection log
- [ ] Sent out tests › 5
- [ ] Patients › 5
- [ ] Patients › AT Alice T. Mbarga P-20261212-001 · Female, 32
- [ ] Patients › Open history
- [ ] Patients › JN Jean N. Kaya P-20261212-002 · Male, 54
- [ ] Patients › LM Lucie M. Tchinda P-20261212-003 · Female, 41
- [ ] Patients › PT Patrick T. Ewane P-20261212-004 · Male, 27
- [ ] Patients › SM Sandra M. Ebong P-20261212-005 · Female, 36
- [ ] Patients › EN Eric N. Fotso P-20261212-006 · Male, 45
- [ ] Patients › GA Grace A. Njoya P-20261212-007 · Female, 29
- [ ] Patients › BK Bernard K. Atangana P-20261212-008 · Male, 63
- [ ] Patients › MK Mireille K. Onana P-20261212-009 · Female, 58
- [ ] Patients › DF Daniel F. Biya P-20261212-010 · Male, 19
- [ ] Test Catalog › 5
- [ ] Quality Control › 5
- [ ] Quality Control › Chart
- [ ] Equipment › 5
- [ ] Equipment › Log
- [ ] Reagents & Inventory › 5
- [ ] Reports › 5
- [ ] Team & Tasks › 5
- [ ] Samples › New requests (1) › 5
- [ ] Samples › New requests (1) › BK Bernard K. Atangana P-20261212-008 · Male, 63
- [ ] Samples › New requests (1) › Accept
- [ ] Samples › To collect (2) › 5
- [ ] Samples › To collect (2) › EN Eric N. Fotso P-20261212-006 · Male, 45
- [ ] Samples › To collect (2) › GA Grace A. Njoya P-20261212-007 · Female, 29
- [ ] Samples › To receive (1) › 5
- [ ] Samples › To receive (1) › PT Patrick T. Ewane P-20261212-004 · Male, 27
- [ ] Samples › Received (6) › 5
- [ ] Samples › Received (6) › AT Alice T. Mbarga P-20261212-001 · Female, 32
- [ ] Samples › Received (6) › JN Jean N. Kaya P-20261212-002 · Male, 54
- [ ] Samples › Received (6) › Validate
- [ ] Samples › Received (6) › LM Lucie M. Tchinda P-20261212-003 · Female, 41
- [ ] Samples › Received (6) › SM Sandra M. Ebong P-20261212-005 · Female, 36
- [ ] Samples › Received (6) › MK Mireille K. Onana P-20261212-009 · Female, 58
- [ ] Samples › Received (6) › Release
- [ ] Samples › Received (6) › DF Daniel F. Biya P-20261212-010 · Male, 19
- [ ] Samples › Received (6) › View report
- [ ] Worklist › To enter (2) › 5
- [ ] Worklist › To enter (2) › AT Alice T. Mbarga P-20261212-001 · Female, 32
- [ ] Worklist › To enter (2) › LM Lucie M. Tchinda P-20261212-003 · Female, 41
- [ ] Worklist › To validate (2) › 5
- [ ] Worklist › To validate (2) › SM Sandra M. Ebong P-20261212-005 · Female, 36
- [ ] Worklist › To validate (2) › Validate
- [ ] Worklist › To validate (2) › JN Jean N. Kaya P-20261212-002 · Male, 54
- [ ] Worklist › STAT and urgent (2) › 5
- [ ] Worklist › STAT and urgent (2) › SM Sandra M. Ebong P-20261212-005 · Female, 36
- [ ] Worklist › STAT and urgent (2) › Validate
- [ ] Worklist › STAT and urgent (2) › AT Alice T. Mbarga P-20261212-001 · Female, 32
- [ ] Results › Awaited results follow-up › 5
- [ ] Results › Awaited results follow-up › Preview
- [ ] Sent out tests › To send (1) › 5
- [ ] SO-039
- [ ] Sent out tests › Sent (1) › 5
- [ ] SO-041
- [ ] Sent out tests › Result received (1) › 5
- [ ] SO-040
- [ ] Sent out tests › Reviewed (0) › 5
- [ ] Test Catalog › Reference ranges › 5
- [ ] Test Catalog › Critical limits › 5
- [ ] Test Catalog › Rejection reasons › 5
- [ ] Test Catalog › Escalation timer › 5
- [ ] Test Catalog › Waiting for approval (2) › 5
- [ ] Reports › Tests done › 5
- [ ] Reports › Time taken › 5
- [ ] Reports › Rejected samples › 5
- [ ] Reports › Critical results › 5
- [ ] Reports › Still pending › 5
- [ ] Reports › Staff activity › 5
- [ ] Reports › Quality control › 5
- [ ] Reports › Reagent use › 5
- [ ] Reports › Money › 5
- [ ] Team & Tasks › Timetable › 5
- [ ] Team & Tasks › Technicians (4) › 5
- [ ] Results › Awaited results follow-up › Awaited results follow-up › 5
- [ ] Test Catalog › Critical limits › Blood bank › 5
- [ ] Results › DF Daniel F. Biya P-20261212-010 · Male, 19
- [ ] Results › View report
- [ ] Settings › 5

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
