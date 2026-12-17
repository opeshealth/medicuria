# Integrator pack: 5-pharmacy

Source of truth: `5-pharmacy.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `5-pharmacy.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap
- Icons: `5-pharmacy.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: address-book, adjustments, alert-triangle, archive, arrow-back-up, arrow-down-right, arrow-left, arrows-exchange, arrows-sort, ban, barcode, bell, book, book-2, building-hospital, building-store, calendar, calendar-due, chart-bar, check, checks, chevron-down, chevron-left, chevron-right, circle, circle-check, circle-half-2, clipboard-check, clipboard-plus, clock, coin, coins, device-floppy, dots, download, eye, file-description, file-invoice, file-text, files, filter, folder-open, gender-female, hand-move, hand-stop, history, info-circle, layout-dashboard, link, list, lock, logout, map-pin, message-2, message-circle, message-question, package, phone, pill, player-pause, player-play, plus, printer, refresh, replace, search, send, settings, shield-check, shield-check-filled, shield-half, shopping-cart, sort-ascending, sort-descending, trash, trending-up, truck-delivery, user, users, users-group, vaccine-bottle, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Pharmacist | Dashboard, Prescription Queue 12, Dispensing, Patient Medications, Drug Information, Inventory, Reports, Medication Review, Counselling, Drug Interactions, Stock & Expiry, Returns & Waste |
| Head of pharmacy | Dashboard, Prescription Queue 12, Dispensing, Patient Medications, Drug Information, Inventory, Procurement, Reports, Medication Review, Counselling, Drug Interactions, Stock & Expiry, Returns & Waste, Users & Roles, Settings |
| Dispensing technician | Dashboard, Prescription Queue 12, Dispensing, Patient Medications, Drug Information, Inventory, Counselling, Stock & Expiry |

## Screens

### Dashboard
- Heading: Dashboard
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Inline fields: Search · Search in queue · Select all · Select Alice T. Mbarga · Select Jean N. Kaya · Select Lucie M. Tchinda · Select Patrick T. Ewane · Select Sandra M. Ebong · Select David B. Nguimatsia · Select Fatou K. Ali · Select Charles M. Ondoa · Search medicine · Select Owona Jean · Select Abega Marthe · Select Nfor Esther · Select Biya Samuel · Note
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Prescription Queue 12 6 Urgent · 4 Normal · 2 couns. · Dispensed Today 48 +12% vs yesterday · Low Stock Items 7 Requires attention · Patients Served 36 +9% Today · Refresh · All · Urgent · Normal · Counselling · Filter · Dispense · More for Alice T. Mbarga · More for Jean N. Kaya · More for Lucie M. Tchinda · More for Patrick T. Ewane · More for Sandra M. Ebong · More for David B. Nguimatsia · More for Fatou K. Ali · More for Charles M. Ondoa · Previous page · Next page · Alice T. Mbarga · CNPS · Prescription · Patient History · Allergies · Notes · Amoxicillin 500mg details · Amoxicillin 500mg · Paracetamol 500mg details · Paracetamol 500mg · Omeprazole 20mg details · Omeprazole 20mg · Scan Prescription F2 · Find Patient F3 · Dispense F4 · Patient Counselling F5 · Scan medicine · View All · Paracetamol 500mg Tablet · Amoxicillin 500mg Capsule · Metronidazole 400mg Tablet · Omeprazole 20mg Capsule · Amlodipine 5mg Tablet · Amoxicillin 500mg stock · Metformin 850mg stock · Metformin 850mg · Salbutamol Inhaler stock · Salbutamol Inhaler · Insulin Glargine stock · Insulin Glargine · Atorvastatin 20mg stock · Atorvastatin 20mg · Pharm. A. Nshome Head of pharmacy · Fatou K. Ali · Check · More for Owona Jean · More for Abega Marthe · Stop · More for Nfor Esther · Hand over · More for Biya Samuel · Save note · Artemether-lumefantrine details · Artemether-lumefantrine · Oral rehydration salts details · Oral rehydration salts
- Status labels: Urgent · Pending · Normal · Verifying · Counselling · Patient Verified · Low · Reorder · 2nd check · Stop · Ready

### Prescription Queue
- Heading: Prescription Queue
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Sections: Prescription Queue
- Table columns: Time · Patient · Prescription · Priority · Status
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Take next prescription · All · Urgent · Normal · Counselling · Time · Patient · Prescription · Priority · Status · Dispense · More · Check · Stop · Hand over · Pharm. A. Nshome Head of pharmacy · Pharm. A. Nshome Dispensing technician
- Status labels: Urgent · To verify · Awaiting second check · Stop requested · Normal · To prepare · Counselling · Ready to hand over

### Dispensing
- Heading: Dispensing
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Tabs: Given today · To verify · To prepare · Awaiting second check · Ready to hand over · Exceptions
- Sections: Dispensing
- Table columns: Time · Patient · Medicine · Given to · Number · Kind · What happened · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Given today · To verify · To prepare · Awaiting second check · Ready to hand over · Exceptions · All · Handed over · Reconciled · Time · Patient · Medicine · Print label · Previous · Next · Check for overdue releases · Daily dispensing report · Pharm. A. Nshome Head of pharmacy · Open · Proposed · Resolved · Number · Kind · State · Propose outcome · Confirm outcome · Pharm. A. Nshome Dispensing technician
- Status labels: Stop requested · Open · Stock discrepancy · Unconfirmed handover · Outcome unknown · Proposed

### Patient Medications
- Heading: Patient Medications
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Sections: Patient Medications
- Table columns: Patient · Current medicines · Allergy
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · All · Has allergy · None known · Patient · Current medicines · Allergy · Open record · Pharm. A. Nshome Head of pharmacy · Pharm. A. Nshome Dispensing technician

### Drug Information
- Heading: Drug Information
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Sections: Drug Information
- Table columns: Medicine · Usual adult dose · Caution
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Medicine · Amoxicillin 500mg · Paracetamol 500mg · Omeprazole 20mg · Metronidazole 400mg · Amlodipine 5mg · Metformin 850mg · Salbutamol Inhaler · Insulin Glargine · Atorvastatin 20mg · Artemether-lumefantrine · Previous · Next · Pharm. A. Nshome Head of pharmacy · Diazepam 5mg · Ceftriaxone 1g · Pharm. A. Nshome Dispensing technician

### Inventory
- Heading: Inventory
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Tabs: Stock · Movements · Out of stock
- Sections: Inventory
- Table columns: Medicine · Batch · Expires · In stock · State · Why · Waiting on it
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Receive delivery · Adjust stock · Move between stores · Register batch · Restock list · Stock count · Expiry list · Stock · Movements · Out of stock · All · Low · Expiring · Expired · Quarantined · Recalled · Medicine · Batch · Expires · In stock · State · Amoxicillin 500mg · AX- · Open batch · Paracetamol 500mg · PA- · Omeprazole 20mg · OM- · Metronidazole 400mg · MZ- · Amlodipine 5mg · AM- · Metformin 850mg · MF- · Salbutamol Inhaler · SB- · Insulin Glargine · IG- · Atorvastatin 20mg · AT- · Artemether-lumefantrine · AL- · Previous · Next · Pharm. A. Nshome Head of pharmacy · Oral rehydration salts · Fatou K. Ali · Substitute · Request from stores · Ranitidine 150mg · Pharm. A. Nshome Dispensing technician
- Status labels: Low · OK

### Reports
- Heading: Reports
- Roles: Pharmacist, Head of pharmacy
- Sections: Reports · Documents · Given by medicine group · Not fully given · Stock movement and controlled drugs · Units given, by medicine group · Handed over, last 7 days · How medicines were filled
- Table columns: Document · French title · Paper · Group · Prescriptions · Units · Patient · Medicine · Given · Why · Item · Quantity
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Today · Week · Month · Print · Download · Preview · Ferrous sulfate 200mg · Pharm. A. Nshome Head of pharmacy

### Medication Review
- Heading: Medication Review
- Roles: Pharmacist, Head of pharmacy
- Sections: Medication Review · Substitutions waiting for approval
- Table columns: Patient · Why it needs review · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · All · Waiting · Done · Patient · State · Approve · Hold · Cancel order · Approve or reject · Pharm. A. Nshome Head of pharmacy
- Status labels: Waiting · Proposed

### Counselling
- Heading: Counselling
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Sections: Counselling
- Table columns: Patient · Topic · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · All · Waiting · Done · Patient · State · Mark done · Pharm. A. Nshome Head of pharmacy · Pharm. A. Nshome Dispensing technician
- Status labels: Waiting

### Drug Interactions
- Heading: Drug Interactions
- Roles: Pharmacist, Head of pharmacy
- Sections: Drug Interactions
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Interaction list · Review prescription · Pharm. A. Nshome Head of pharmacy

### Stock & Expiry
- Heading: Stock & Expiry
- Roles: Pharmacist, Head of pharmacy, Dispensing technician
- Tabs: Needs attention · Out of stock
- Sections: Stock & Expiry · Controlled register
- Table columns: Medicine · Problem · Why · Waiting on it
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Expiry list · Stock count · Needs attention · Out of stock · All · Low · Expiring · Expired · Quarantined · Recalled · Medicine · Problem · Amoxicillin 500mg · Request from stores · Metformin 850mg · Salbutamol Inhaler · Insulin Glargine · Atorvastatin 20mg · Ferrous sulfate 200mg · Ceftriaxone 1g · Diazepam 5mg · Open batch · Oral rehydration salts · Write off · Ranitidine 150mg · Quarantine · Expiry and recall list · Controlled register · Restock list · Pharm. A. Nshome Head of pharmacy · Fatou K. Ali · Substitute · Pharm. A. Nshome Dispensing technician

### Returns & Waste
- Heading: Returns & Waste
- Roles: Pharmacist, Head of pharmacy
- Sections: Returns & Waste · Returns and write-offs waiting
- Table columns: Date · Medicine · Type · Quantity
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Record a return · Record waste · Stock movement report · Medicine · Type · Quantity · Paracetamol 500mg · Insulin Glargine · Approve or reject · Pharm. A. Nshome Head of pharmacy
- Status labels: Proposed

### Dashboard › Dashboard › Prescription Queue #Urgent · #Normal · #couns.
- Heading: Dashboard › Prescription Queue 12 6 Urgent · 4 Normal · 2 couns.
- Roles: Pharmacist, Head of pharmacy
- Sections: Prescription Queue
- Table columns: Time · Patient · Prescription · Priority · Status
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Take next prescription · All · Urgent · Normal · Counselling · Time · Patient · Prescription · Priority · Status · Dispense · More · Pharm. A. Nshome Head of pharmacy
- Status labels: Counselling · To verify

### Dashboard › Dashboard › Dispensed Today #+#% vs yesterday
- Heading: Dashboard › Dispensed Today 48 +12% vs yesterday
- Roles: Pharmacist, Head of pharmacy
- Sections: Reports · Documents · Given by medicine group · Not fully given · Stock movement and controlled drugs · Units given, by medicine group · Handed over, last 7 days · How medicines were filled
- Table columns: Document · French title · Paper · Group · Prescriptions · Units · Patient · Medicine · Given · Why · Item · Quantity
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Today · Week · Month · Print · Download · Preview · Ferrous sulfate 200mg · Pharm. A. Nshome Head of pharmacy

### Dashboard › Dashboard › Low Stock Items #Requires attention
- Heading: Dashboard › Low Stock Items 7 Requires attention
- Roles: Pharmacist, Head of pharmacy
- Tabs: Needs attention · Out of stock
- Sections: Stock & Expiry
- Table columns: Medicine · Why · Waiting on it
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Expiry list · Stock count · Needs attention · Out of stock · Oral rehydration salts · Fatou K. Ali · Substitute · Request from stores · Ranitidine 150mg · Pharm. A. Nshome Head of pharmacy

### Dashboard › Dashboard › Patients Served #+#% Today
- Heading: Dashboard › Patients Served 36 +9% Today
- Roles: Pharmacist, Head of pharmacy
- Sections: Patient Medications
- Table columns: Patient · Current medicines · Allergy
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · All · Has allergy · None known · Patient · Current medicines · Allergy · Open record · Pharm. A. Nshome Head of pharmacy

### Dispensing › Dispensing › To verify (#)
- Heading: Dispensing › To verify (8)
- Roles: Pharmacist
- Tabs: Given today · To verify · To prepare · Awaiting second check · Ready to hand over · Exceptions
- Sections: Dispensing
- Table columns: Time · Patient · Prescription · Priority · Status
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Given today · To verify · To prepare · Awaiting second check · Ready to hand over · Exceptions · All · Urgent · Normal · Counselling · Time · Patient · Prescription · Priority · Status · Dispense · More · Check for overdue releases · Daily dispensing report · Check · Stop · Hand over
- Status labels: Urgent · To verify · Normal · Counselling · Awaiting second check · Stop requested · Ready to hand over

### Dispensing › Dispensing › Exceptions (#)
- Heading: Dispensing › Exceptions (4)
- Roles: Pharmacist, Head of pharmacy
- Tabs: Given today · To verify · To prepare · Awaiting second check · Ready to hand over · Exceptions
- Sections: Dispensing
- Table columns: Number · Kind · Patient · What happened · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Given today · To verify · To prepare · Awaiting second check · Ready to hand over · Exceptions · All · Open · Proposed · Resolved · Number · Kind · Patient · State · Propose outcome · Confirm outcome · Check for overdue releases · Daily dispensing report · Pharm. A. Nshome Head of pharmacy
- Status labels: Stop requested · Open · Stock discrepancy · Unconfirmed handover · Outcome unknown · Proposed

### Patient Medications › Patient Medications › Open record
- Heading: Patient Medications › Open record
- Roles: Pharmacist
- Sections: Prescription detail · Patient · Prescription · Medicines · Safety checks · Payment and cover · Timeline and history
- Table columns: Medicine · Dose · Route · Frequency · Duration · Ordered · Given · Remaining · In stock · Batch
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to the queue · Dispense · Give part only · Substitute · Put on hold · Ask the doctor · Label preview · Patient instructions · Print prescription · Amlodipine 5mg · AM- · Metformin 850mg · MF- · Atorvastatin 20mg · AT- · Paracetamol 500mg · PA- · Omeprazole 20mg · OM-
- Status labels: Urgent · To verify

### Drug Information › Drug Information › Amoxicillin #mg
- Heading: Drug Information › Amoxicillin 500mg
- Roles: Pharmacist
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Medicine · Stock · Dosing information
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · CENAME Littoral
- Status labels: Low

### Drug Information › Drug Information › Amlodipine #mg
- Heading: Drug Information › Amlodipine 5mg
- Roles: Pharmacist, Head of pharmacy
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Interactions · Substitutes · Documents · Approved interaction list, version 2
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · Metformin 850mg · Insulin Glargine · Atorvastatin 20mg · Restock list · Expiry and recall list · Stock movement report · Open the interaction list · Amlodipine 5mg · Pharm. A. Nshome Head of pharmacy · Morphine 10mg · Controlled register · Amoxicillin 500mg · Metronidazole 400mg
- Status labels: OK · Sample · MODERATE · Low · Expiring · MAJOR

### Inventory › Inventory › Stock count
- Heading: Inventory › Stock count
- Roles: Pharmacist
- Sections: Stock count
- Table columns: Count · Scope · Started · Counted by · Batches · Differences · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Stock & Expiry · Start a count · All · Counting · Needs reasons · Waiting approval · Approved · Rejected · Count · Scope · Open
- Status labels: Waiting approval · Approved

### Inventory › Inventory › Expiry list
- Heading: Inventory › Expiry list
- Roles: Pharmacist
- Tabs: Expired · 30 days · 60 days · 90 days · All
- Sections: Expiry
- Table columns: Medicine · Batch · Expires · Days left · Quantity · Location · Value
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Stock & Expiry · Print expiry report · Expired · 30 days · 60 days · 90 days · All · Medicine · Batch · Days left · Quantity · Value · Ceftriaxone 1g · CF- · Open · Amoxicillin 500mg · AX- · Atorvastatin 20mg · AT- · Ferrous sulfate 200mg · FS- · Diazepam 5mg · DZ-

### Inventory › Inventory › Movements (#)
- Heading: Inventory › Movements (4)
- Roles: Pharmacist
- Tabs: Stock · Movements · Out of stock
- Sections: Inventory
- Table columns: Number · Type · Medicine · By · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Receive delivery · Adjust stock · Move between stores · Register batch · Restock list · Stock count · Expiry list · Stock · Movements · Out of stock · All · Proposed · Approved · Rejected · Number · Type · By · State · Approve or reject
- Status labels: Proposed · Approved

### Inventory › Inventory › Out of stock (#)
- Heading: Inventory › Out of stock (2)
- Roles: Pharmacist
- Tabs: Stock · Movements · Out of stock
- Sections: Inventory
- Table columns: Medicine · Why · Waiting on it
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Receive delivery · Adjust stock · Move between stores · Register batch · Restock list · Stock count · Expiry list · Stock · Movements · Out of stock · Oral rehydration salts · Fatou K. Ali · Substitute · Request from stores · Ranitidine 150mg

### Reports › Reports › Ferrous sulfate #mg
- Heading: Reports › Ferrous sulfate 200mg
- Roles: Pharmacist
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Interactions · Substitutes · Documents · Approved interaction list, version 2
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · Restock list · Expiry and recall list · Stock movement report · Open the interaction list
- Status labels: Low

### Drug Interactions › Drug Interactions › Interaction list
- Heading: Drug Interactions › Interaction list
- Roles: Pharmacist
- Sections: Interaction list · Versions (the whole list is approved as one)
- Table columns: Pair · Severity · Action · Advice · Source · Version · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Drug Interactions · Propose a pair · All · ACTIVE · DRAFT · RETIRED · MAJOR · MODERATE · Pair · Severity · Version · State · Morphine 10mg · Diazepam 5mg · Retire · Amlodipine 5mg · Atorvastatin 20mg · Metronidazole 400mg · Paracetamol 500mg · Approve this version · Retire the list
- Status labels: MAJOR · MODERATE · MINOR

### Stock & Expiry › Stock & Expiry › Expiry list
- Heading: Stock & Expiry › Expiry list
- Roles: Pharmacist
- Tabs: Expired · 30 days · 60 days · 90 days · All
- Sections: Expiry
- Table columns: Medicine · Batch · Expires · Days left · Quantity · Location · Value
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Pharmacist · Back to Stock & Expiry · Print expiry report · Expired · 30 days · 60 days · 90 days · All · Medicine · Batch · Days left · Quantity · Value · Ferrous sulfate 200mg · FS- · Open · Metformin 850mg · MF- · Atorvastatin 20mg · AT- · Amoxicillin 500mg · AX- · Oral rehydration salts · OR- · Diazepam 5mg · DZ- · Ranitidine 150mg · RN- · Salbutamol Inhaler · SB- · Insulin Glargine · IG- · Metronidazole 400mg · MZ- · Amlodipine 5mg · AM- · Ceftriaxone 1g · CF- · Previous · Next
- Status labels: Expired

### Procurement
- Heading: Procurement
- Roles: Head of pharmacy
- Sections: Procurement
- Table columns: Request · Items · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Request from stores · All · Waiting for stores · Approved · Received · Request · State
- Status labels: Waiting for stores · Received · Approved

### Users & Roles
- Heading: Users & Roles
- Roles: Head of pharmacy
- Sections: Users & Roles
- Table columns: Name · Job · State
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Ask the administrator for a change

### Settings
- Heading: Settings
- Roles: Head of pharmacy
- Sections: Settings
- Table columns: Group · Rule · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · All · In use · Waiting for review · Group · State
- Status labels: In use · Waiting for review

### Dashboard › Dashboard › Fatou K. Ali
- Heading: Dashboard › Fatou K. Ali
- Roles: Head of pharmacy
- Sections: Prescription detail · Patient · Prescription · Medicines · Safety checks · Payment and cover · Timeline and history
- Table columns: Medicine · Dose · Route · Frequency · Duration · Ordered · Given · Remaining · In stock · Batch
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to the queue · Dispense · Give part only · Substitute · Put on hold · Ask the doctor · Label preview · Patient instructions · Print prescription · Artemether-lumefantrine · AL- · Paracetamol 500mg · PA- · Oral rehydration salts
- Status labels: Normal · To verify

### Dashboard › Dashboard › Patient Counselling F#
- Heading: Dashboard › Patient Counselling F5
- Roles: Head of pharmacy
- Sections: Counselling
- Table columns: Patient · Topic · State
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · All · Waiting · Done · Patient · State

### Dashboard › Dashboard › View All
- Heading: Dashboard › View All
- Roles: Head of pharmacy, Dispensing technician
- Sections: Drug Information
- Table columns: Medicine · Usual adult dose · Caution
- Inline fields: Search · Search this list
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Medicine · Diazepam 5mg · Ceftriaxone 1g · Atorvastatin 20mg · Artemether-lumefantrine · Amoxicillin 500mg · Amlodipine 5mg · Previous · Next · Pharm. A. Nshome Dispensing technician

### Dashboard › Dashboard › Paracetamol #mg Tablet
- Heading: Dashboard › Paracetamol 500mg Tablet
- Roles: Head of pharmacy, Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Interactions · Substitutes · Documents · Approved interaction list, version 2
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · Restock list · Expiry and recall list · Stock movement report · Open the interaction list · Omeprazole 20mg · Ranitidine 150mg · Pharm. A. Nshome Dispensing technician · Metronidazole 400mg · Ceftriaxone 1g · Amoxicillin 500mg
- Status labels: OK · Expired · Low

### Inventory › Inventory › Oral rehydration salts
- Heading: Inventory › Oral rehydration salts
- Roles: Head of pharmacy
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Interactions · Substitutes · Documents · Approved interaction list, version 2
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · Omeprazole 20mg · Ranitidine 150mg · Restock list · Expiry and recall list · Stock movement report · Open the interaction list · Oral rehydration salts
- Status labels: Expired · Recalled

### Inventory › Inventory › Fatou K. Ali
- Heading: Inventory › Fatou K. Ali
- Roles: Head of pharmacy
- Sections: Prescription detail · Patient · Prescription · Medicines · Safety checks · Payment and cover · Timeline and history
- Table columns: Medicine · Dose · Route · Frequency · Duration · Ordered · Given · Remaining · In stock · Batch
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to the queue · Dispense · Give part only · Substitute · Put on hold · Ask the doctor · Label preview · Patient instructions · Print prescription · Artemether-lumefantrine · AL- · Paracetamol 500mg · PA- · Oral rehydration salts
- Status labels: Normal · To verify

### Stock & Expiry › Stock & Expiry › Fatou K. Ali
- Heading: Stock & Expiry › Fatou K. Ali
- Roles: Head of pharmacy
- Sections: Prescription detail · Patient · Prescription · Medicines · Safety checks · Payment and cover · Timeline and history
- Table columns: Medicine · Dose · Route · Frequency · Duration · Ordered · Given · Remaining · In stock · Batch
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to the queue · Dispense · Give part only · Substitute · Put on hold · Ask the doctor · Label preview · Patient instructions · Print prescription · Artemether-lumefantrine · AL- · Paracetamol 500mg · PA- · Oral rehydration salts
- Status labels: Normal · To verify

### Dashboard › Dashboard › Fatou K. Ali › AL-#
- Heading: Dashboard › Fatou K. Ali › AL-908
- Roles: Head of pharmacy
- Tabs: Overview · Stock by location · Supplier and receipt · Movements · Dispensing · Price
- Sections: Batch detail · Batch
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to the medicine · Manage batch · Adjust stock · Print expiry and recall list · Overview · Stock by location · Supplier and receipt · Movements · Dispensing · Price · Artemether-lumefantrine · AL- · CENAME Littoral
- Status labels: OK

### Dashboard › Dashboard › Fatou K. Ali › PA-#
- Heading: Dashboard › Fatou K. Ali › PA-3310
- Roles: Head of pharmacy
- Tabs: Overview · Stock by location · Supplier and receipt · Movements · Dispensing · Price
- Sections: Batch detail · Price · Purchase cost by batch
- Table columns: Batch · Supplier · Cost each · Margin each
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Head of pharmacy · Back to the medicine · Manage batch · Adjust stock · Print expiry and recall list · Overview · Stock by location · Supplier and receipt · Movements · Dispensing · Price · PA- · CENAME Littoral
- Status labels: OK

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Overview
- Heading: Dashboard › Amoxicillin 500mg Capsule › Overview
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Medicine · Stock · Dosing information
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · CENAME Littoral
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Batches and expiry
- Heading: Dashboard › Amoxicillin 500mg Capsule › Batches and expiry
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Batches and expiry
- Table columns: Batch · Expires · Location · Available · Supplier · State
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · AX- · CENAME Littoral · Open batch
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Stock by location
- Heading: Dashboard › Amoxicillin 500mg Capsule › Stock by location
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Stock by location
- Table columns: Location · Batch · On the shelf · Reserved · State
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · AX-
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Suppliers
- Heading: Dashboard › Amoxicillin 500mg Capsule › Suppliers
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Suppliers
- Table columns: Supplier · Batches · Contact
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · CENAME Littoral · AX- · Open supplier
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Orders and receipts
- Heading: Dashboard › Amoxicillin 500mg Capsule › Orders and receipts
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Purchase orders and goods received
- Table columns: Purchase order · Goods received note · Batch · Supplier · Received · Quantity
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · AX- · CENAME Littoral
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Movements
- Heading: Dashboard › Amoxicillin 500mg Capsule › Movements
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Movements
- Table columns: Date · Movement · Batch · Quantity · Source or person
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents · AX-
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Dispensing
- Heading: Dashboard › Amoxicillin 500mg Capsule › Dispensing
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Dispensing today
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Overview › Price
- Heading: Dashboard › Amoxicillin 500mg Capsule › Overview › Price
- Roles: Dispensing technician
- Tabs: Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Sections: Drug detail · Price
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Drug Information · Receive delivery · Adjust stock · Register batch · Request from stores · Print medicine sheet · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Dispensing · Price · Safety and documents
- Status labels: Low

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Overview › CENAME Littoral
- Heading: Dashboard › Amoxicillin 500mg Capsule › Overview › CENAME Littoral
- Roles: Dispensing technician
- Tabs: Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Returns and claims · Documents
- Sections: Supplier profile · Business information
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to Inventory · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Returns and claims · Documents · CENAME Littoral
- Status labels: Approved

### Dashboard › Dashboard › Amoxicillin #mg Capsule › Batches and expiry › AX-#
- Heading: Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › AX-1180
- Roles: Dispensing technician
- Tabs: Overview · Stock by location · Supplier and receipt · Movements · Dispensing · Price
- Sections: Batch detail · Price
- Inline fields: Search
- Buttons: Scan barcode · Padre Pio Hospital · Pharm. A. Nshome Dispensing technician · Back to the medicine · Manage batch · Adjust stock · Print expiry and recall list · Overview · Stock by location · Supplier and receipt · Movements · Dispensing · Price
- Status labels: Low

## Forms

### Pharm. A. Nshome
Opened from: Dashboard › Pharm. A. Nshome Pharmacist. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Show state (preview) Normal Loading Offline Signed out Not allowed | select |  | Normal; Loading; Offline; Signed out; Not allowed |

### Give medicine · David B. Nguimatsia
Opened from: Dashboard › Dispense. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I reviewed this interaction | checkbox |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Reason if you give less Choose… Low stock Patient asked for part Doctor changed it | select |  | Choose…; Low stock; Patient asked for part; Doctor changed it |
| Preparation checked: right patient, medicine, dose and expiry | checkbox |  |  |

### Give medicine · Alice T. Mbarga
Opened from: Prescription Queue › Take next prescription. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Quantity | number |  |  |
| Quantity | number |  |  |
| Why not the full quantity Choose… Allergy, doctor asked Low stock Patient asked for part D | select |  | Choose…; Allergy, doctor asked; Low stock; Patient asked for part; Doctor changed it |
| Preparation checked: right patient, medicine, dose and expiry | checkbox |  |  |

### Receive delivery
Opened from: Inventory › Receive delivery. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Batch Choose… AX-1180 · Amoxicillin 500mg PA-3310 · Paracetamol 500mg OM-0712 · Omeprazole | select |  | Choose…; AX-1180 · Amoxicillin 500mg; PA-3310 · Paracetamol 500mg; OM-0712 · Omeprazole 20mg; MZ-145 · Metronidazole 400mg; AM-77 · Amlodipine 5mg; MF-220 · Metformin 850mg; SB-31 · Salbutamol Inhaler; IG-55 · Insulin Glargine; AT-12 · Atorvastatin 20mg; AL-908 · Artemether-lumefantrine; FS-41 · Ferrous sulfate 200mg; CF-63 · Ceftriaxone 1g; MO-09 · Morphine 10mg; DZ-15 · Diazepam 5mg; OR-02 · Oral rehydration salts; RN-88 · Ranitidine 150mg |
| Quantity | number |  |  |
| Source or location Choose… Central stores Supplier Ward Medical A Count Fridge Main shelve | select |  | Choose…; Central stores; Supplier; Ward Medical A; Count; Fridge; Main shelves |
| Reason code Choose… RCV · supplier delivery RTN · unused on ward DMG · broken or damaged E | select |  | Choose…; RCV · supplier delivery; RTN · unused on ward; DMG · broken or damaged; EXP · expired; CNT · count difference |

### Stock movement
Opened from: Inventory › Adjust stock. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Movement Choose… Return Adjustment in Adjustment out | select |  | Choose…; Return; Adjustment in; Adjustment out |
| Batch Choose… AX-1180 · Amoxicillin 500mg PA-3310 · Paracetamol 500mg OM-0712 · Omeprazole | select |  | Choose…; AX-1180 · Amoxicillin 500mg; PA-3310 · Paracetamol 500mg; OM-0712 · Omeprazole 20mg; MZ-145 · Metronidazole 400mg; AM-77 · Amlodipine 5mg; MF-220 · Metformin 850mg; SB-31 · Salbutamol Inhaler; IG-55 · Insulin Glargine; AT-12 · Atorvastatin 20mg; AL-908 · Artemether-lumefantrine; FS-41 · Ferrous sulfate 200mg; CF-63 · Ceftriaxone 1g; MO-09 · Morphine 10mg; DZ-15 · Diazepam 5mg; OR-02 · Oral rehydration salts; RN-88 · Ranitidine 150mg |
| Quantity | number |  |  |
| Source or location Choose… Central stores Supplier Ward Medical A Count Fridge Main shelve | select |  | Choose…; Central stores; Supplier; Ward Medical A; Count; Fridge; Main shelves |
| Reason code Choose… RCV · supplier delivery RTN · unused on ward DMG · broken or damaged E | select |  | Choose…; RCV · supplier delivery; RTN · unused on ward; DMG · broken or damaged; EXP · expired; CNT · count difference |

### Register batch
Opened from: Inventory › Register batch. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Medicine Choose… Amoxicillin 500mg Paracetamol 500mg Omeprazole 20mg Metronidazole 400mg A | select |  | Choose…; Amoxicillin 500mg; Paracetamol 500mg; Omeprazole 20mg; Metronidazole 400mg; Amlodipine 5mg; Metformin 850mg; Salbutamol Inhaler; Insulin Glargine; Atorvastatin 20mg; Artemether-lumefantrine; Ferrous sulfate 200mg; Ceftriaxone 1g; Morphine 10mg; Diazepam 5mg; Oral rehydration salts; Ranitidine 150mg |
| Batch number | text |  |  |
| Expiry (MM/YYYY) | text |  |  |
| Unit Choose… Tablet Capsule Vial Ampoule Inhaler Sachet | select |  | Choose…; Tablet; Capsule; Vial; Ampoule; Inhaler; Sachet |

### Substitution
Opened from: Medication Review › Approve or reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Decision Choose… Approve Reject | select |  | Choose…; Approve; Reject |
| Note | textarea |  |  |

### Give medicine · Patrick T. Ewane
Opened from: Drug Interactions › Review prescription. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I reviewed this interaction | checkbox |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Reason if you give less Choose… Low stock Patient asked for part Doctor changed it | select |  | Choose…; Low stock; Patient asked for part; Doctor changed it |
| Preparation checked: right patient, medicine, dose and expiry | checkbox |  |  |

### Request from stores
Opened from: Stock & Expiry › Request from stores. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Medicine Choose… Amoxicillin 500mg Paracetamol 500mg Omeprazole 20mg Metronidazole 400mg A | select |  | Choose…; Amoxicillin 500mg; Paracetamol 500mg; Omeprazole 20mg; Metronidazole 400mg; Amlodipine 5mg; Metformin 850mg; Salbutamol Inhaler; Insulin Glargine; Atorvastatin 20mg; Artemether-lumefantrine; Ferrous sulfate 200mg; Ceftriaxone 1g; Morphine 10mg; Diazepam 5mg; Oral rehydration salts; Ranitidine 150mg |
| Quantity | number |  |  |

### MV-030 · Adjustment out
Opened from: Returns & Waste › Approve or reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Decision Choose… Approve Reject | select |  | Choose…; Approve; Reject |
| Note | textarea |  |  |

### Change medicine · Fatou K. Ali
Opened from: Dashboard › Low Stock Items 7 Requires attention › Substitute. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Medicine to replace Choose… Artemether-lumefantrine Paracetamol 500mg Oral rehydration sal | select |  | Choose…; Artemether-lumefantrine; Paracetamol 500mg; Oral rehydration salts |
| Replace with Choose… Amoxicillin 500mg Paracetamol 500mg Omeprazole 20mg Metronidazole 400 | select |  | Choose…; Amoxicillin 500mg; Paracetamol 500mg; Omeprazole 20mg; Metronidazole 400mg; Amlodipine 5mg; Metformin 850mg; Salbutamol Inhaler; Insulin Glargine; Atorvastatin 20mg; Artemether-lumefantrine; Ferrous sulfate 200mg; Ceftriaxone 1g; Morphine 10mg; Diazepam 5mg; Oral rehydration salts; Ranitidine 150mg |
| Reason (3 letters or more) | textarea |  |  |

### Second check · Owona Jean
Opened from: Dashboard › Urgent (6) › Check. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Second person Choose… Grace Ndi (nurse) Dr. Samuel N. Eko A. Nshome (me) | select |  | Choose…; Grace Ndi (nurse); Dr. Samuel N. Eko; A. Nshome (me) |
| Right patient, medicine, dose and expiry checked | checkbox |  |  |

### Stop requested · Nfor Esther
Opened from: Dashboard › Urgent (6) › Stop. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What was done | textarea |  |  |

### Give medicine · Lucie M. Tchinda
Opened from: Dashboard › Normal (4) › Dispense. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Quantity | number |  |  |
| Quantity | number |  |  |
| Reason if you give less Choose… Low stock Patient asked for part Doctor changed it | select |  | Choose…; Low stock; Patient asked for part; Doctor changed it |
| Preparation checked: right patient, medicine, dose and expiry | checkbox |  |  |

### Hand over · Biya Samuel
Opened from: Dashboard › Normal (4) › Hand over. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Received by Choose… The patient A relative Ward nurse | select |  | Choose…; The patient; A relative; Ward nurse |
| Identity check Choose… Identity card Ward band Known to staff | select |  | Choose…; Identity card; Ward band; Known to staff |
| Instructions explained to the patient | checkbox |  |  |

### Give medicine · Fatou K. Ali
Opened from: Dashboard › Normal (4) › Dispense F4. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Quantity | number |  |  |
| Quantity | number |  |  |
| Why not the full quantity Choose… Allergy, doctor asked Low stock Patient asked for part D | select |  | Choose…; Allergy, doctor asked; Low stock; Patient asked for part; Doctor changed it |
| Preparation checked: right patient, medicine, dose and expiry | checkbox |  |  |

### EXC-14 · Stop requested
Opened from: Dispensing › Exceptions (4) › Propose outcome. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Outcome Choose… Handed over Not handed over No effect on stock | select |  | Choose…; Handed over; Not handed over; No effect on stock |
| Evidence (3 to 1000 letters) | textarea |  |  |

### Give medicine · Jean N. Kaya
Opened from: Patient Medications › Open record › Dispense. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I reviewed this interaction | checkbox |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Quantity | number |  |  |
| Why not the full quantity Choose… Allergy, doctor asked Low stock Patient asked for part D | select |  | Choose…; Allergy, doctor asked; Low stock; Patient asked for part; Doctor changed it |
| Preparation checked: right patient, medicine, dose and expiry | checkbox |  |  |

### Change medicine · Jean N. Kaya
Opened from: Patient Medications › Open record › Substitute. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Medicine to replace Choose… Amlodipine 5mg Metformin 850mg Atorvastatin 20mg Paracetamol 5 | select |  | Choose…; Amlodipine 5mg; Metformin 850mg; Atorvastatin 20mg; Paracetamol 500mg; Omeprazole 20mg |
| Replace with Choose… Amoxicillin 500mg Paracetamol 500mg Omeprazole 20mg Metronidazole 400 | select |  | Choose…; Amoxicillin 500mg; Paracetamol 500mg; Omeprazole 20mg; Metronidazole 400mg; Amlodipine 5mg; Metformin 850mg; Salbutamol Inhaler; Insulin Glargine; Atorvastatin 20mg; Artemether-lumefantrine; Ferrous sulfate 200mg; Ceftriaxone 1g; Morphine 10mg; Diazepam 5mg; Oral rehydration salts; Ranitidine 150mg |
| Reason (3 letters or more) | textarea |  |  |

### Put on hold
Opened from: Patient Medications › Open record › Put on hold. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Ask Dr. Samuel N. Eko
Opened from: Patient Medications › Open record › Ask the doctor. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Start a stock count
Opened from: Inventory › Stock count › Start a count. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What to count Choose… All medicines Shelf: Main shelves Shelf: Fridge Shelf: Controlled cu | select |  | Choose…; All medicines; Shelf: Main shelves; Shelf: Fridge; Shelf: Controlled cupboard; Category: Antibiotics; Category: Pain and fever; Category: Stomach; Category: Blood pressure and diabetes; Category: Breathing; Category: Malaria; Category: Blood; Category: Controlled |

### MV-031 · Receipt
Opened from: Inventory › Movements (4) › Approve or reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Decision Choose… Approve Reject | select |  | Choose…; Approve; Reject |
| Note | textarea |  |  |

### Retire the interaction list
Opened from: Drug Interactions › Interaction list › Retire the list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Ask the administrator
Opened from: Users & Roles › Ask the administrator for a change. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Staff member — B. Fotso J. Manga | select |  | —; B. Fotso; J. Manga |
| Change asked | textarea |  |  |

### Artemether-lumefantrine · AL-908
Opened from: Dashboard › Fatou K. Ali › AL-908 › Manage batch. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason (quarantine or recall) | textarea |  |  |

### Paracetamol 500mg · PA-3310
Opened from: Dashboard › Fatou K. Ali › PA-3310 › Manage batch. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason (quarantine or recall) | textarea |  |  |

### Amoxicillin 500mg · AX-1180
Opened from: Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › AX-1180 › Manage batch. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason (quarantine or recall) | textarea |  |  |

## Documents, previews and other dialogs

- Scan barcode (from Dashboard › Scan barcode): Close, Use the next prescription as example
- Dashboard › 6 (from Dashboard › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Hospital (from Dashboard › Padre Pio Hospital): Close
- Filter (from Dashboard › Filter): Close, All, Urgent, Normal, Counselling
- David B. Nguimatsia (from Dashboard › More for David B. Nguimatsia): Close, Dispense, Show details, Ask the doctor, Put on hold
- Charles M. Ondoa (from Dashboard › More for Charles M. Ondoa): Close, Dispense, Show details, Ask the doctor, Put on hold
- CNPS cover (from Dashboard › CNPS): Close
- Prescription Queue › 6 (from Prescription Queue › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing › 6 (from Dispensing › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Daily dispensing report (from Dispensing › Daily dispensing report): Close, Print
- Patient Medications › 6 (from Patient Medications › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Drug Information › 6 (from Drug Information › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › 6 (from Inventory › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Move between stores (from Inventory › Move between stores): Close
- Restock list (from Inventory › Restock list): Close, Print
- Reports › 6 (from Reports › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing label (from Reports › Preview): Close, Print
- Medication Review › 6 (from Medication Review › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Counselling › 6 (from Counselling › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Drug Interactions › 6 (from Drug Interactions › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Stock & Expiry › 6 (from Stock & Expiry › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Returns & Waste › 6 (from Returns & Waste › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Stock movement report (from Returns & Waste › Stock movement report): Close, Print
- Dashboard › Prescription Queue 12 6 Urgent · 4 Normal · 2 couns. › 6 (from Dashboard › Prescription Queue 12 6 Urgent · 4 Normal · 2 couns. › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Low Stock Items 7 Requires attention › 6 (from Dashboard › Low Stock Items 7 Requires attention › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Urgent (6) › 6 (from Dashboard › Urgent (6) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Alice T. Mbarga (from Dashboard › Urgent (6) › More for Alice T. Mbarga): Close, Dispense, Show details, Ask the doctor, Put on hold
- Jean N. Kaya (from Dashboard › Urgent (6) › More for Jean N. Kaya): Close, Dispense, Show details, Ask the doctor, Put on hold
- Patrick T. Ewane (from Dashboard › Urgent (6) › More for Patrick T. Ewane): Close, Dispense, Show details, Ask the doctor, Put on hold
- Owona Jean (from Dashboard › Urgent (6) › More for Owona Jean): Close, Second check, Show details, Ask the doctor, Put on hold
- Abega Marthe (from Dashboard › Urgent (6) › More for Abega Marthe): Close, Dispense, Show details, Ask the doctor, Put on hold
- Nfor Esther (from Dashboard › Urgent (6) › More for Nfor Esther): Close, See stop request, Show details, Ask the doctor, Put on hold
- Dashboard › Normal (4) › 6 (from Dashboard › Normal (4) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Lucie M. Tchinda (from Dashboard › Normal (4) › More for Lucie M. Tchinda): Close, Prepare, Show details, Ask the doctor, Put on hold
- Sandra M. Ebong (from Dashboard › Normal (4) › More for Sandra M. Ebong): Close, Dispense, Show details, Ask the doctor, Put on hold
- Fatou K. Ali (from Dashboard › Normal (4) › More for Fatou K. Ali): Close, Dispense, Show details, Ask the doctor, Put on hold
- Biya Samuel (from Dashboard › Normal (4) › More for Biya Samuel): Close, Hand over, Show details, Ask the doctor, Put on hold
- Dashboard › Counselling (2) › 6 (from Dashboard › Counselling (2) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Patient History › 6 (from Dashboard › Patient History › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Prescription Queue › Urgent (6) › 6 (from Prescription Queue › Urgent (6) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Prescription Queue › Normal (4) › 6 (from Prescription Queue › Normal (4) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing › To verify (8) › 6 (from Dispensing › To verify (8) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing › Awaiting second check (1) › 6 (from Dispensing › Awaiting second check (1) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing › Ready to hand over (2) › 6 (from Dispensing › Ready to hand over (2) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing › Exceptions (4) › 6 (from Dispensing › Exceptions (4) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- EXC-11 · confirm (from Dispensing › Exceptions (4) › Confirm outcome): Close, Confirm
- Patient Medications › Open record › 6 (from Patient Medications › Open record › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient instructions (from Patient Medications › Open record › Patient instructions): Close, Print
- Prescription sheet (from Patient Medications › Open record › Print prescription): Close, Print
- Drug Information › Medicine › 6 (from Drug Information › Medicine › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Drug Information › Amoxicillin 500mg › 6 (from Drug Information › Amoxicillin 500mg › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Medicine sheet (from Drug Information › Amoxicillin 500mg › Print medicine sheet): Close, Print
- Drug Information › Amlodipine 5mg › 6 (from Drug Information › Amlodipine 5mg › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Expiry and recall list (from Drug Information › Amlodipine 5mg › Expiry and recall list): Close, Print
- Drug Information › Atorvastatin 20mg › 6 (from Drug Information › Atorvastatin 20mg › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Drug Information › Artemether-lumefantrine › 6 (from Drug Information › Artemether-lumefantrine › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › Stock count › 6 (from Inventory › Stock count › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › Expiry list › 6 (from Inventory › Expiry list › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › Movements (4) › 6 (from Inventory › Movements (4) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › Out of stock (2) › 6 (from Inventory › Out of stock (2) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Medication Review › Done (0) › 6 (from Medication Review › Done (0) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Counselling › Done (0) › 6 (from Counselling › Done (0) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Drug Interactions › Interaction list › 6 (from Drug Interactions › Interaction list › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Approve version 3 (from Drug Interactions › Interaction list › Approve this version): Close, Approve
- Stock & Expiry › Expiry list › 6 (from Stock & Expiry › Expiry list › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Procurement › 6 (from Procurement › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Users & Roles › 6 (from Users & Roles › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Settings › 6 (from Settings › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Fatou K. Ali › 6 (from Dashboard › Fatou K. Ali › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Notes › 6 (from Dashboard › Notes › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Paracetamol 500mg Tablet › 6 (from Dashboard › Paracetamol 500mg Tablet › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dispensing › Open (3) › 6 (from Dispensing › Open (3) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Drug Information › Diazepam 5mg › 6 (from Drug Information › Diazepam 5mg › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Controlled drugs register (from Drug Information › Diazepam 5mg › Controlled register): Close, Print
- Drug Information › Ceftriaxone 1g › 6 (from Drug Information › Ceftriaxone 1g › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › Oral rehydration salts › 6 (from Inventory › Oral rehydration salts › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Inventory › Ranitidine 150mg › 6 (from Inventory › Ranitidine 150mg › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Fatou K. Ali › AL-908 › 6 (from Dashboard › Fatou K. Ali › AL-908 › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Fatou K. Ali › PA-3310 › 6 (from Dashboard › Fatou K. Ali › PA-3310 › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Notes › All (12) › 6 (from Dashboard › Notes › All (12) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Notes › Urgent (6) › 6 (from Dashboard › Notes › Urgent (6) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Notes › Normal (4) › 6 (from Dashboard › Notes › Normal (4) › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Notes › Prescription › 6 (from Dashboard › Notes › Prescription › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › 6 (from Dashboard › Amoxicillin 500mg Capsule › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Overview › 6 (from Dashboard › Amoxicillin 500mg Capsule › Overview › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › 6 (from Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Stock by location › 6 (from Dashboard › Amoxicillin 500mg Capsule › Stock by location › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Suppliers › 6 (from Dashboard › Amoxicillin 500mg Capsule › Suppliers › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Orders and receipts › 6 (from Dashboard › Amoxicillin 500mg Capsule › Orders and receipts › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Movements › 6 (from Dashboard › Amoxicillin 500mg Capsule › Movements › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Dispensing › 6 (from Dashboard › Amoxicillin 500mg Capsule › Dispensing › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Metronidazole 400mg › 6 (from Dashboard › Amoxicillin 500mg Capsule › Metronidazole 400mg › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Overview › CENAME Littoral › 6 (from Dashboard › Amoxicillin 500mg Capsule › Overview › CENAME Littoral › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › AX-1180 › 6 (from Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › AX-1180 › 6): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications

## Items drawn

3 roles, 50 screens, 28 forms, 94 documents and dialogs.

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
- [ ] Dashboard
- [ ] Prescription Queue
- [ ] Dispensing
- [ ] Patient Medications
- [ ] Drug Information
- [ ] Inventory
- [ ] Reports
- [ ] Medication Review
- [ ] Counselling
- [ ] Drug Interactions
- [ ] Stock & Expiry
- [ ] Returns & Waste
- [ ] Dashboard › Dashboard › Prescription Queue #Urgent · #Normal · #couns.
- [ ] Dashboard › Dashboard › Dispensed Today #+#% vs yesterday
- [ ] Dashboard › Dashboard › Low Stock Items #Requires attention
- [ ] Dashboard › Dashboard › Patients Served #+#% Today
- [ ] Dispensing › Dispensing › To verify (#)
- [ ] Dispensing › Dispensing › Exceptions (#)
- [ ] Patient Medications › Patient Medications › Open record
- [ ] Drug Information › Drug Information › Amoxicillin #mg
- [ ] Drug Information › Drug Information › Amlodipine #mg
- [ ] Inventory › Inventory › Stock count
- [ ] Inventory › Inventory › Expiry list
- [ ] Inventory › Inventory › Movements (#)
- [ ] Inventory › Inventory › Out of stock (#)
- [ ] Reports › Reports › Ferrous sulfate #mg
- [ ] Drug Interactions › Drug Interactions › Interaction list
- [ ] Stock & Expiry › Stock & Expiry › Expiry list
- [ ] Procurement
- [ ] Users & Roles
- [ ] Settings
- [ ] Dashboard › Dashboard › Fatou K. Ali
- [ ] Dashboard › Dashboard › Patient Counselling F#
- [ ] Dashboard › Dashboard › View All
- [ ] Dashboard › Dashboard › Paracetamol #mg Tablet
- [ ] Inventory › Inventory › Oral rehydration salts
- [ ] Inventory › Inventory › Fatou K. Ali
- [ ] Stock & Expiry › Stock & Expiry › Fatou K. Ali
- [ ] Dashboard › Dashboard › Fatou K. Ali › AL-#
- [ ] Dashboard › Dashboard › Fatou K. Ali › PA-#
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Overview
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Batches and expiry
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Stock by location
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Suppliers
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Orders and receipts
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Movements
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Dispensing
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Overview › Price
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Overview › CENAME Littoral
- [ ] Dashboard › Dashboard › Amoxicillin #mg Capsule › Batches and expiry › AX-#

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Pharm. A. Nshome
- [ ] Give medicine · David B. Nguimatsia
- [ ] Give medicine · Alice T. Mbarga
- [ ] Receive delivery
- [ ] Stock movement
- [ ] Register batch
- [ ] Substitution
- [ ] Give medicine · Patrick T. Ewane
- [ ] Request from stores
- [ ] MV-030 · Adjustment out
- [ ] Change medicine · Fatou K. Ali
- [ ] Second check · Owona Jean
- [ ] Stop requested · Nfor Esther
- [ ] Give medicine · Lucie M. Tchinda
- [ ] Hand over · Biya Samuel
- [ ] Give medicine · Fatou K. Ali
- [ ] EXC-14 · Stop requested
- [ ] Give medicine · Jean N. Kaya
- [ ] Change medicine · Jean N. Kaya
- [ ] Put on hold
- [ ] Ask Dr. Samuel N. Eko
- [ ] Start a stock count
- [ ] MV-031 · Receipt
- [ ] Retire the interaction list
- [ ] Ask the administrator
- [ ] Artemether-lumefantrine · AL-908
- [ ] Paracetamol 500mg · PA-3310
- [ ] Amoxicillin 500mg · AX-1180

### Documents and dialogs
- [ ] Scan barcode
- [ ] Dashboard › 6
- [ ] Hospital
- [ ] Filter
- [ ] David B. Nguimatsia
- [ ] Charles M. Ondoa
- [ ] CNPS cover
- [ ] Prescription Queue › 6
- [ ] Dispensing › 6
- [ ] Daily dispensing report
- [ ] Patient Medications › 6
- [ ] Drug Information › 6
- [ ] Inventory › 6
- [ ] Move between stores
- [ ] Restock list
- [ ] Reports › 6
- [ ] Dispensing label
- [ ] Medication Review › 6
- [ ] Counselling › 6
- [ ] Drug Interactions › 6
- [ ] Stock & Expiry › 6
- [ ] Returns & Waste › 6
- [ ] Stock movement report
- [ ] Dashboard › Prescription Queue 12 6 Urgent · 4 Normal · 2 couns. › 6
- [ ] Dashboard › Low Stock Items 7 Requires attention › 6
- [ ] Dashboard › Urgent (6) › 6
- [ ] Alice T. Mbarga
- [ ] Jean N. Kaya
- [ ] Patrick T. Ewane
- [ ] Owona Jean
- [ ] Abega Marthe
- [ ] Nfor Esther
- [ ] Dashboard › Normal (4) › 6
- [ ] Lucie M. Tchinda
- [ ] Sandra M. Ebong
- [ ] Fatou K. Ali
- [ ] Biya Samuel
- [ ] Dashboard › Counselling (2) › 6
- [ ] Dashboard › Patient History › 6
- [ ] Prescription Queue › Urgent (6) › 6
- [ ] Prescription Queue › Normal (4) › 6
- [ ] Dispensing › To verify (8) › 6
- [ ] Dispensing › Awaiting second check (1) › 6
- [ ] Dispensing › Ready to hand over (2) › 6
- [ ] Dispensing › Exceptions (4) › 6
- [ ] EXC-11 · confirm
- [ ] Patient Medications › Open record › 6
- [ ] Patient instructions
- [ ] Prescription sheet
- [ ] Drug Information › Medicine › 6
- [ ] Drug Information › Amoxicillin 500mg › 6
- [ ] Medicine sheet
- [ ] Drug Information › Amlodipine 5mg › 6
- [ ] Expiry and recall list
- [ ] Drug Information › Atorvastatin 20mg › 6
- [ ] Drug Information › Artemether-lumefantrine › 6
- [ ] Inventory › Stock count › 6
- [ ] Inventory › Expiry list › 6
- [ ] Inventory › Movements (4) › 6
- [ ] Inventory › Out of stock (2) › 6
- [ ] Medication Review › Done (0) › 6
- [ ] Counselling › Done (0) › 6
- [ ] Drug Interactions › Interaction list › 6
- [ ] Approve version 3
- [ ] Stock & Expiry › Expiry list › 6
- [ ] Procurement › 6
- [ ] Users & Roles › 6
- [ ] Settings › 6
- [ ] Dashboard › Fatou K. Ali › 6
- [ ] Dashboard › Notes › 6
- [ ] Dashboard › Paracetamol 500mg Tablet › 6
- [ ] Dispensing › Open (3) › 6
- [ ] Drug Information › Diazepam 5mg › 6
- [ ] Controlled drugs register
- [ ] Drug Information › Ceftriaxone 1g › 6
- [ ] Inventory › Oral rehydration salts › 6
- [ ] Inventory › Ranitidine 150mg › 6
- [ ] Dashboard › Fatou K. Ali › AL-908 › 6
- [ ] Dashboard › Fatou K. Ali › PA-3310 › 6
- [ ] Dashboard › Notes › All (12) › 6
- [ ] Dashboard › Notes › Urgent (6) › 6
- [ ] Dashboard › Notes › Normal (4) › 6
- [ ] Dashboard › Notes › Prescription › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Overview › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Stock by location › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Suppliers › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Orders and receipts › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Movements › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Dispensing › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Metronidazole 400mg › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Overview › CENAME Littoral › 6
- [ ] Dashboard › Amoxicillin 500mg Capsule › Batches and expiry › AX-1180 › 6

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
