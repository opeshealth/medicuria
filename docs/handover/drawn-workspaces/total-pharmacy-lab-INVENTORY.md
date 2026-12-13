# Inventory of the drawn pharmacy and laboratory screens

Made by clicking every sidebar page of D:\Medicuria-drawings\5-pharmacy.html and 6-laboratory.html (1672x941, Chrome, playwright-core), then every control on each page once from a fresh load. Raw data: `_inventory/pharmacy-controls.json`, `_inventory/lab-controls.json`; screenshots of the deeper crawl (state per click path, depth 4): `_inventory/pharmacy/s*.png` (124), `_inventory/lab/s*.png` (107).

The pharmacy Prescription Queue row and its dispense drawer (verify, check, safety, pick, label, counsel, hand over) were read from the drawing's own script (dispense(), ACT, docs) because the crawler's sidebar match missed the item with its count badge.

## Pharmacist (5-pharmacy.html)

### Dispensing — Dispensing

- `Given today (48)` → same page
- `To verify (8)` → same page
- `To prepare (1)` → same page
- `Awaiting second check (1)` → same page
- `Ready to hand over (2)` → same page
- `Exceptions (4)` → same page
- `Search this list` → field
- `All (48)` → same page
- `Handed over (42)` → same page
- `Reconciled (6)` → same page
- `Time` → same page
- `Patient` → same page
- `Medicine` → same page
- `Print label` → dialog: Close / Dispensing label
- `Previous` (disabled) → same page
- `Next` → same page
- `Check for overdue releases` → toast: Checked now. No overdue release (preview only)
- `Daily dispensing report` → dialog: Close / Daily dispensing report

### Patient Medications — Patient Medications

- `Search this list` → field
- `All (12)` → same page
- `Has allergy (1)` → same page
- `None known (11)` → same page
- `Patient` → same page
- `Current medicines` → same page
- `Allergy` → same page
- `Open record` → page: Prescription detail

### Drug Information — Drug Information

- `Search this list` → field
- `Medicine` → same page
- `Previous` (disabled) → same page
- `Next` → same page

### Inventory — Inventory

- `Receive delivery` → dialog: Close / Receive delivery
- `Adjust stock` → dialog: Close / Stock movement
- `Move between stores` → dialog: Close / Move between stores
- `Register batch` → dialog: Close / Register batch
- `Restock list` → dialog: Close / Restock list
- `Stock count` → page: Stock count
- `Expiry list` → page: Expiry
- `Stock (16)` → same page
- `Movements (4)` → same page
- `Out of stock (2)` → same page
- `Search this list` → field
- `All (16)` → same page
- `Low (7)` → same page
- `Expiring (1)` → same page
- `Expired (1)` → same page
- `Quarantined (0)` → same page
- `Recalled (1)` → same page
- `Medicine` → same page
- `Batch` → same page
- `Expires` → same page
- `In stock` → same page
- `State` → same page
- `Amoxicillin 500mg` → page: Drug detail
- `Open batch` → page: Batch detail
- `Paracetamol 500mg` → page: Drug detail
- `Omeprazole 20mg` → page: Drug detail
- `Metronidazole 400mg` → page: Drug detail
- `Amlodipine 5mg` → page: Drug detail
- `Metformin 850mg` → page: Drug detail
- `Salbutamol Inhaler` → page: Drug detail
- `Insulin Glargine` → page: Drug detail
- `Atorvastatin 20mg` → page: Drug detail
- `Artemether-lumefantrine` → page: Drug detail
- `Previous` (disabled) → same page
- `Next` → same page

### Procurement — Procurement

- `Request from stores` → dialog: Close / Request from stores
- `Search this list` → field
- `All (3)` → same page
- `Waiting for stores (1)` → same page
- `Approved (1)` → same page
- `Received (1)` → same page
- `Request` → same page
- `State` → same page

### Reports — Reports

- `Today` → same page
- `Week` → same page
- `Month` → same page
- `Print` → dialog: Close / Daily dispensing report
- `Download` → toast: Report exported (preview only)
- `Preview` → dialog: Close / Dispensing label

### Medication Review — Medication Review

- `Search this list` → field
- `All (3)` → same page
- `Waiting (3)` → same page
- `Done (0)` → same page
- `Patient` → same page
- `State` → same page
- `Approve` → toast: Approve recorded (preview only)
- `Hold` → dialog: Close / Hold · Nfor Esther
- `Cancel order` → dialog: Close / Cancel order · Nfor Esther
- `Approve or reject` → dialog: Close / Substitution

### Counselling — Counselling

- `Search this list` → field
- `All (3)` → same page
- `Waiting (3)` → same page
- `Done (0)` → same page
- `Patient` → same page
- `State` → same page
- `Mark done` → dialog: Close / Counselling · David B. Nguimatsia

### Drug Interactions — Drug Interactions

- `Interaction list` → page: Interaction list
- `Review prescription` → dialog: Close / Give medicine · Patrick T. Ewane

### Stock & Expiry — Stock & Expiry

- `Expiry list` → page: Expiry
- `Stock count` → page: Stock count
- `Needs attention (10)` → same page
- `Out of stock (2)` → same page
- `Search this list` → field
- `All (10)` → same page
- `Low (7)` → same page
- `Expiring (1)` → same page
- `Expired (1)` → same page
- `Quarantined (0)` → same page
- `Recalled (1)` → same page
- `Medicine` → same page
- `Problem` → same page
- `Amoxicillin 500mg` → page: Drug detail
- `Request from stores` → dialog: Close / Request from stores
- `Metformin 850mg` → page: Drug detail
- `Salbutamol Inhaler` → page: Drug detail
- `Insulin Glargine` → page: Drug detail
- `Atorvastatin 20mg` → page: Drug detail
- `Ferrous sulfate 200mg` → page: Drug detail
- `Ceftriaxone 1g` → page: Drug detail
- `Diazepam 5mg` → page: Drug detail
- `Open batch` → page: Batch detail
- `Oral rehydration salts` → page: Drug detail
- `Write off` → dialog: Close / Write off Oral rehydration salts
- `Ranitidine 150mg` → page: Drug detail
- `Quarantine` → page: Batch detail
- `Expiry and recall list` → dialog: Close / Expiry and recall list
- `Controlled register` → dialog: Close / Controlled drugs register
- `Restock list` → dialog: Close / Restock list

### Returns & Waste — Returns & Waste

- `Record a return` → dialog: Close / Stock movement
- `Record waste` → dialog: Close / Stock movement
- `Stock movement report` → dialog: Close / Stock movement report
- `Search this list` → field
- `Medicine` → same page
- `Type` → same page
- `Quantity` → same page
- `Approve or reject` → dialog: Close / MV-030 · Adjustment out

### Users & Roles — Users & Roles


### Settings — Settings

- `Search this list` → field
- `All (7)` → same page
- `In use (6)` → same page
- `Waiting for review (1)` → same page
- `Group` → same page
- `State` → same page

### Stock requests — Stock requests

- `New request` → same page
- `All 0` → dialog: Choose items
- `Draft 0` → same page
- `Submitted 0` → same page
- `Approved 0` → same page
- `Picking 0` → same page
- `Issued 0` → same page
- `Part issued 0` → same page
- `Received 0` → same page
- `Rejected 0` → same page
- `Cancelled 0` → same page
- `Search requests` → field

## Laboratory (6-laboratory.html)

### Samples — Samples

- `All (4)` → same page
- `New requests (1)` → same page
- `To collect (2)` → same page
- `To receive (1)` → same page
- `Received (6)` → same page
- `Scan new` → dialog: Scan barcodenew / Or type the sample number
- `Register sample` → dialog: Register sample / 1 Request
- `PT Patrick T. Ewane P-20261212-004 · Male, 27` → dialog: Patient / PT
- `Receive` → dialog: Receive sample / 1 Request
- `Reject` → dialog: Reject sample / PT
- `EN Eric N. Fotso P-20261212-006 · Male, 45` → dialog: Patient / EN
- `Collect` → dialog: Collect sample / 1 Request
- `GA Grace A. Njoya P-20261212-007 · Female, 29` → dialog: Patient / GA
- `BK Bernard K. Atangana P-20261212-008 · Male, 63` → dialog: Patient / BK
- `Accept` → dialog: Accept request / 1 Request

### Worklist — Bench worklist

- `All (4)` → same page
- `To enter (2)` → same page
- `To validate (2)` → same page
- `STAT and urgent (2)` → same page
- `Print worklist new` → dialog: Print / What
- `SM Sandra M. Ebong P-20261212-005 · Female, 36` → dialog: Patient / SM
- `Validate` → dialog: Validate result / 1 Request
- `AT Alice T. Mbarga P-20261212-001 · Female, 32` → dialog: Patient / AT
- `Enter result` → dialog: Enter result / 1 Request
- `JN Jean N. Kaya P-20261212-002 · Male, 54` → dialog: Patient / JN
- `LM Lucie M. Tchinda P-20261212-003 · Female, 41` → dialog: Patient / LM

### Results — Results

- `To validate (2)` → same page
- `To release (1)` → same page
- `Released (1)` → same page
- `Critical (1)` → same page
- `Awaited results follow-up` → page: Results I am waiting for
- `Escalate overdue critical results` → toast: Overdue critical results escalated (preview)
- `JN Jean N. Kaya P-20261212-002 · Male, 54` → dialog: Patient / JN
- `Validate` → dialog: Validate result / 1 Request
- `Preview` → dialog: Print preview / English
- `SM Sandra M. Ebong P-20261212-005 · Female, 36` → dialog: Patient / SM

### Patients — Patients

- `Name or patient number` → field
- `AT Alice T. Mbarga P-20261212-001 · Female, 32` → dialog: Patient / AT
- `Open history` → dialog: Patient / AT
- `JN Jean N. Kaya P-20261212-002 · Male, 54` → dialog: Patient / JN
- `LM Lucie M. Tchinda P-20261212-003 · Female, 41` → dialog: Patient / LM
- `PT Patrick T. Ewane P-20261212-004 · Male, 27` → dialog: Patient / PT
- `SM Sandra M. Ebong P-20261212-005 · Female, 36` → dialog: Patient / SM
- `EN Eric N. Fotso P-20261212-006 · Male, 45` → dialog: Patient / EN
- `GA Grace A. Njoya P-20261212-007 · Female, 29` → dialog: Patient / GA
- `BK Bernard K. Atangana P-20261212-008 · Male, 63` → dialog: Patient / BK
- `MK Mireille K. Onana P-20261212-009 · Female, 58` → dialog: Patient / MK
- `DF Daniel F. Biya P-20261212-010 · Male, 19` → dialog: Patient / DF

### Test Catalog — Test catalog

- `Tests (22)` → same page
- `Reference ranges` → same page
- `Critical limits` → same page
- `Rejection reasons` → same page
- `Escalation timer` → same page
- `Waiting for approval (2)` → same page
- `Find by code, name or LOINC` → field
- `All sections` → same page
- `Hematology` → same page
- `Blood bank` → same page
- `Biochemistry` → same page
- `Parasitology` → same page
- `Serology` → same page
- `Microscopy` → same page
- `Microbiology` → same page
- `Propose new test` → dialog: Propose a test / Test code
- `Open` → dialog: Full blood count / FBC · LOINC 58410-2

### Quality Control — Quality control (marked new)

- `Record control` → dialog: Record controlnew / Control level
- `Chart` → dialog: Control chart, last 10 daysnew / +2 SD

### Equipment — Equipment (marked new)

- `Log` → dialog: Machine lognew / Daily control passed
- `Report fault` → dialog: Report a faultnew / Machine

### Reagents & Inventory — Reagents and inventory

- `Stock count` → dialog: Stock count / CRP kit (lot CR-2231) — system says 2 tests
- `Receive delivery` → dialog: Receive delivery / Item
- `Request from store` → dialog: Request from store / Item
- `Request more` → dialog: Request from store / Item
- `Discard` → dialog: Discard expired item / Urine strips, lot US-31, expired 30/11/2026.

### Reports — Reports (marked new)

- `Today` → same page
- `This week` → same page
- `This month` → same page
- `From` → field
- `To` → field
- `All sections Hematology Biochemistry Parasitology Serology M` → field
- `Print` → dialog: Print / What
- `PDF` → toast: PDF saved (preview)
- `Excel` → toast: Spreadsheet saved (preview)
- `Daily summary` → same page
- `Tests done` → same page
- `Time taken` → same page
- `Rejected samples` → same page
- `Critical results` → same page
- `Still pending` → same page
- `Staff activity` → same page
- `Quality control` → same page
- `Reagent use` → same page
- `Money` → same page

### Team & Tasks — Team and tasks (marked new)

- `Tasks (4)` → same page
- `Timetable` → same page
- `Technicians (4)` → same page
- `Assign a task` → dialog: Assign a tasknew / What to do
- `Change` → dialog: Assign a tasknew / What to do
- `Assign` → dialog: Assign a tasknew / What to do

### Settings — Laboratory settings

- `Change` → toast: Change saved for approval (preview)

### Stock requests — Stock requests

- `New request` → same page
- `All 0` → dialog: Choose items
- `Draft 0` → same page
- `Submitted 0` → same page
- `Approved 0` → same page
- `Picking 0` → same page
- `Issued 0` → same page
- `Part issued 0` → same page
- `Received 0` → same page
- `Rejected 0` → same page
- `Cancelled 0` → same page
- `Search requests` → field
