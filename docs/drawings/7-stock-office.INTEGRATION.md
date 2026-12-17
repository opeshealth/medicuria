# Integrator pack: 7-stock-office

Source of truth: `7-stock-office.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `7-stock-office.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `7-stock-office.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: activity, address-book, adjustments, adjustments-horizontal, alert-circle, alert-octagon, alert-triangle, apple, archive, arrow-back-up, arrow-right, arrows-diff, arrows-exchange, arrows-left-right, ban, barcode, basket, bed, bell, bolt, book, box, building-store, building-warehouse, calculator, calendar-due, category-2, chart-bar, check, checkbox, checks, chevron-down, chevron-left, chevron-right, chevron-up, circle, circle-check, circle-plus, clipboard-check, clipboard-list, clock, coins, cut, database-plus, device-floppy, device-heart-monitor, download, droplet, edit, file-alert, file-certificate, file-check, file-export, file-invoice, file-plus, file-spreadsheet, files, first-aid-kit, flask, gas-station, git-compare, heart-handshake, help-circle, history, home, inbox, info-circle, keyboard, layout-dashboard, list, list-check, list-numbers, lock, lock-check, lock-square-rounded, map-pin, menu-2, message-plus, message-report, package, package-export, package-import, packages, pencil, pig-money, pill, player-play, plus, power, printer, radioactive, receipt, receipt-2, repeat, replace, restore, route, scale, search, selector, send, settings, shield-check, shopping-cart, shopping-cart-plus, signature, spray, square-plus, stack-2, temperature, tool, trash, trending-down, truck, truck-delivery, truck-loading, user-plus, vaccine, writing, x, zoom-check, zzz

## Roles and menus

| Role | Menu, in order |
|---|---|
| Storekeeper | My work, Scan, Request queue, Picking queue, Issue notes, Ward par levels, Transfers, Returns, Loans and consignment, Items, Batches and expiry, Stores and bins, Cold chain, Kits, Receiving queue, Suppliers, Donations, Stock counts, Adjustments, Recall and quarantine, Disposal, Quality complaints, Store inspections, Count reconciliation, Issued vs received, Controlled register, Batch trace, Reports, Help |
| Stores manager | My work, Scan, Request queue, Approval queue, Issue notes, Ward par levels, Transfers, Returns, Loans and consignment, Items, Batches and expiry, Stores and bins, Cold chain, Kits, Reorder, Purchase requisitions, Purchase orders, Receiving queue, Suppliers, Supplier categories, Stock counts, Adjustments, Recall and quarantine, Disposal, Stock ledger, Period close, Quality complaints, Store inspections, Count reconciliation, Issued vs received, Three-way match, Ward consumption, Controlled register, Supplier statements, Stock and accounts, Batch trace, Reports, Settings, Help |
| Procurement officer | My work, Items, Batches and expiry, Reorder, Purchase requisitions, Quotations, Purchase orders, Receiving queue, Invoice matching, Suppliers, Supplier categories, Budgets, Donations, Reports, Help, Three-way match, Supplier statements |
| Department requester | My work, New request, My requests, Deliveries to confirm, Ward par levels, Returns, Recall and quarantine, Reports, Help |
| Auditor / approver | My work, Approval queue, Stock counts, Stock ledger, Period close, Audit trail, Loans and consignment, Quality complaints, Store inspections, Issue notes, Count reconciliation, Issued vs received, Three-way match, Ward consumption, Controlled register, Supplier statements, Stock and accounts, Batch trace, Items, Batches and expiry, Suppliers, Purchase orders, Budgets, Reports, Help |

## Screens

### My work
- Heading: My work
- Roles: Storekeeper, Stores manager, Procurement officer, Department requester, Auditor / approver
- Sections: Request queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity · Approval queue · Buying queue · Budget used, % · Supplier on-time delivery · Your requests by status · Cupboard against par
- Table columns: Record · State · When · Who · What
- Buttons: Take next request · Find · Resume · To pick 2 approved requests · To issue 0 picked · Deliveries due 1 purchase orders · Low stock 15 items · Expiring or expired 5 batches · Request queue · Picking queue · Receiving queue · Return queue · Transfer queue · Count and disposal queue · REQ- · Open · Pick · See · Take next approval · Open requests 8 all departments · Stock value 4 232 250 FCFA at batch cost · Approval queue · Inspection queue · Review · PR- · ADJ- · Approve · SC- · DSP- · Take next purchase · To buy 10 low and not ordered · Orders open 2 378 000 FCFA · Invoices to match · Budget left 10 096 000 FCFA all categories · Buying queue · Quotation queue · Order queue · Delivery queue · Invoice queue · Haematology diluent 20 L · Requisition · Sterile surgical gown · Patient gown · Chlorine solution 5 L · Oxygen cylinder, 10 m3 · Staff file folders · Badge holders and lanyards · Laminating pouches A6 · Sterile gloves, size 7. · Suture kit · New request · Open requests 1 Nursing ward · To confirm 0 deliveries
- Status labels: Urgent · Issued · Submitted · Approved · Reorder · Below minimum · Out of stock

### Scan
- Heading: Scan
- Roles: Storekeeper, Stores manager
- Sections: Sample barcodes
- Table columns: Item · Barcode
- Buttons: Enter a barcode · Paracetamol 1 g injection · Open · Ceftriaxone 1 g injection · Amoxicillin 500 mg capsule · Sodium chloride 0.9% 500 mL · Insulin, soluble 10 mL · Morphine 10 mg ampoule

### Request queue
- Heading: Request queue
- Roles: Storekeeper, Stores manager
- Table columns: Request · Department · Needed by · Lines · Status
- Inline fields: Search this list · Category All Lab reagents Medical consumables Medicines Stat · Department All Emergency Human resources Laboratory Nursing  · From · To
- Buttons: All · Urgent · Draft · Submitted · Approved · Picked · Issued · Part received · Received · Rejected · Back-order · Request · Department · Needed by · Lines · Status · REQ- · Open · Pick · Urgent issue without a request · Approve
- Status labels: Urgent · Issued · Submitted · Approved

### Picking queue
- Heading: Picking queue
- Roles: Storekeeper
- Table columns: Request · Department · Needed by · Waiting · Status
- Inline fields: Search this list · Category All Medical consumables Medicines · Department All Nursing ward Pharmacy · From · To
- Buttons: All · To pick · To issue · Urgent · Request · Department · Needed by · Waiting · Status · REQ- · Pick
- Status labels: To pick

### Issue notes
- Heading: Issue notes
- Roles: Storekeeper, Stores manager, Auditor / approver
- Table columns: Issue note · Department · Lines · Value · Status
- Inline fields: Search this list · Category All Cleaning Medical consumables Medicines Surgical · Store All Central store Medical store Theatre store · Department All Emergency Housekeeping Nursing ward Pharmacy  · From · To
- Buttons: All · Awaiting receipt · Received · Part received · Issue note · Department · Lines · Value · Status · SIV- · Open
- Status labels: Received

### Ward par levels
- Heading: Ward par levels
- Roles: Storekeeper, Stores manager, Department requester
- Sections: Top-up days
- Table columns: Item · Department · Par level · In cupboard · To top up · Top-up day
- Inline fields: Search this list · Category All Cleaning Food Imaging supplies Lab reagents Lin · Store All Central store Laboratory store Medical store Theat
- Buttons: All · Below par · At par · Item · Department · Par level · In cupboard · To top up · Syringe 5 mL · Stock card · Examination gloves, medium · Gauze compress 10 x · Sodium chloride 0.9% 500 mL · Bed sheet, single · IV cannula 20 G · Next · Set par · Request what is below par · Count
- Status labels: 65 · 140 · 10 · 28 · 8 · 36 · 12 · At par

### Transfers
- Heading: Transfers
- Roles: Storekeeper, Stores manager
- Table columns: Transfer · Item · From and to · Quantity · Status
- Inline fields: Search this list · From · To
- Buttons: New transfer · All · In transit · Received · Transfer · Item · From and to · Quantity · Status · TR- · Malaria rapid test · MRT2610 · Accept · Print
- Status labels: In transit

### Returns
- Heading: Returns
- Roles: Storekeeper, Stores manager, Department requester
- Table columns: Return · Item · Department · Quantity · Status
- Inline fields: Search this list · From · To
- Buttons: All · Waiting inspection · Restocked · Quarantine · Return · Item · Department · Quantity · Status · RET- · Gauze compress 10 x · Inspect · Return stock
- Status labels: Waiting inspection

### Loans and consignment
- Heading: Loans and consignment
- Roles: Storekeeper, Stores manager, Auditor / approver
- Inline fields: Search this list
- Buttons: New record · All · Waiting approval · Open · Returned · We lend · We borrow · Consignment

### Items
- Heading: Items
- Roles: Storekeeper, Stores manager, Procurement officer, Auditor / approver
- Table columns: Item · Category · Unit and pack · Available · State
- Inline fields: State · Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s
- Buttons: Stock value 4 232 250 FCFA at batch cost · All · Medicines · Medical consumables · Lab reagents · Imaging supplies · Surgical and theatre · Linen · Cleaning · Stationery · Food · Fuel and gases · Maintenance spares · Equipment and assets · Blood bank supplies · Item · Category · Unit and pack · Available · State · Paracetamol 1 g injection · Open · Ceftriaxone 1 g injection · Amoxicillin 500 mg capsule · Sodium chloride 0.9% 500 mL · Insulin, soluble 10 mL · Morphine 10 mg ampoule · Oxytocin 10 IU ampoule · Syringe 5 mL · Examination gloves, medium · Gauze compress 10 x · IV cannula 20 G · Umbilical cord clamp · Next · New item
- Status labels: In stock · Reorder · Below minimum

### Batches and expiry
- Heading: Batches and expiry
- Roles: Storekeeper, Stores manager, Procurement officer, Auditor / approver
- Sections: Controlled medicines
- Table columns: Item · Batch · Expiry · Quantity · Status · Balance · Last balance check
- Inline fields: Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s · From · To
- Buttons: Expiry list · All · Expired · Expiring · Quarantine · Recalled · Available · Item · Batch · Expiry · Quantity · IV cannula 20 G · IV2509 · Open · Glucose reagent · GLU2608 · Therapeutic milk F- · TM2601 · Ceftriaxone 1 g injection · CEF2504 · Malaria rapid test · MRT2606 · Insulin, soluble 10 mL · INS2607 · Chlorine solution 5 L · CL2610 · Rice 25 kg · RC2611 · Amoxicillin 500 mg capsule · AMX2602 · Haematology diluent 20 L · HD2607 · Next · Morphine 10 mg ampoule · Balance check · Register
- Status labels: Quarantine · Expired · Available

### Stores and bins
- Heading: Stores and bins
- Roles: Storekeeper, Stores manager
- Sections: Central store · Medical store · Cold room · Laboratory store · Theatre store
- Table columns: Bin · Batches · Units
- Buttons: Open · Add bin

### Cold chain
- Heading: Cold chain
- Roles: Storekeeper, Stores manager
- Sections: Readings · Stock in the cold room
- Table columns: Date and time · Unit · Temperature · Recorded by · Result · Item · Batch · Quantity · Status
- Buttons: Record temperature · Insulin, soluble 10 mL · INS2607 · Glucose reagent · GLU2608 · Oxytocin 10 IU ampoule · OXY2605 · Anti-D grouping reagent · AD2602 · Temperature log
- Status labels: In range · Available

### Kits
- Heading: Kits
- Roles: Storekeeper, Stores manager
- Sections: Dressing kit · Delivery kit · Minor surgery tray
- Table columns: Item · Per kit · Available
- Buttons: Open · Gauze compress 10 x · Examination gloves, medium · Sodium chloride 0.9% 500 mL · Suture, absorbable 2/ · Sterile surgical gown · Umbilical cord clamp · Oxytocin 10 IU ampoule · Syringe 5 mL · New kit

### Receiving queue
- Heading: Receiving queue
- Roles: Storekeeper, Stores manager, Procurement officer
- Sections: Orders waiting for delivery
- Table columns: Order · Supplier · Due · Note · Received by · Status
- Inline fields: Search this list · From · To
- Buttons: Sotramed Cameroun · Receive goods · All · To inspect · Released · Rejected · Note · Supplier · Order · Received by · Status · GRN- · BioLab Afrique · Open · PO-
- Status labels: Released

### Suppliers
- Heading: Suppliers
- Roles: Storekeeper, Stores manager, Procurement officer, Auditor / approver
- Table columns: Supplier · Category · Score · Contract · Status
- Inline fields: Search this list · Supplier category All Fuel and gases General goods Laborator · Contract All Contract ending soon No contract Under contract
- Buttons: Supplier list · All · Approved · Pending · Suspended · Supplier · Category · Score · Contract · Status · CENAME Littoral · Open · Sotramed Cameroun · BioLab Afrique · Douala Office Supplies · PetroGaz Services · Littoral Medical Import · Supplier returns: all suppliers · Register supplier · Contracts: all suppliers
- Status labels: Approved · Suspended · Documents expired · Pending

### Donations
- Heading: Donations
- Roles: Storekeeper, Procurement officer
- Table columns: Donation · Donor · Item · Quantity · Value · Restriction
- Inline fields: Search this list · From · To
- Buttons: Receive donation · All · Linen · Donation · Donor · Item · Quantity · Value · DON- · Bed sheet, single

### Stock counts
- Heading: Stock counts
- Roles: Storekeeper, Stores manager, Auditor / approver
- Table columns: Count · What · Store · Lines · Status
- Inline fields: Search this list · Category All Cleaning Linen · From · To
- Buttons: Plan a count · All · To count · Waiting approval · Closed · Cycle · Full · Count · What · Store · Lines · Status · SC- · Open · Review
- Status labels: Waiting approval · To count

### Adjustments
- Heading: Adjustments
- Roles: Storekeeper, Stores manager
- Table columns: Adjustment · Item and batch · Change · Reason · Status
- Inline fields: Search this list · From · To
- Buttons: New adjustment · All · Waiting · Open · Approved · Rejected · Adjustment · Item and batch · Change · Reason · Status · ADJ- · Rice 25 kg · Approve · Reject
- Status labels: Waiting

### Recall and quarantine
- Heading: Recall and quarantine
- Roles: Storekeeper, Stores manager, Department requester
- Sections: Recalls · Held batches
- Table columns: Item · Batch · Quantity · Status
- Inline fields: Search this list · From · To
- Buttons: Start a recall · All · Quarantine · Recalled · Item · Batch · Quantity · IV cannula 20 G · IV2509 · Open
- Status labels: Quarantine

### Disposal
- Heading: Record not found
- Roles: Storekeeper, Stores manager

### Quality complaints
- Heading: Quality complaints
- Roles: Storekeeper, Stores manager, Auditor / approver
- Inline fields: Search this list
- Buttons: Report a product · All · Open · Reported · Closed

### Store inspections
- Heading: Store inspections
- Roles: Storekeeper, Stores manager, Auditor / approver
- Table columns: Inspection · Store · Result · Note
- Inline fields: Search this list · From · To
- Buttons: Record inspection · All · Passed · Action needed · Temperature mapping · Pest control · Inspection · Store · Result · Note
- Status labels: Passed · Action needed

### Count reconciliation
- Heading: Count reconciliation
- Roles: Storekeeper, Stores manager, Auditor / approver
- Table columns: Item or account · Reference · Ledger · Counted · Difference · State
- Inline fields: Search this list · From · To
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Ledger · Counted · Bed sheet, single · SC- · Record reason · Patient gown
- Status labels: Difference · Balanced

### Issued vs received
- Heading: Issued vs received
- Roles: Storekeeper, Stores manager, Auditor / approver
- Inline fields: Search this list
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting

### Controlled register
- Heading: Controlled register
- Roles: Storekeeper, Stores manager, Auditor / approver
- Table columns: Item or account · Reference · Register · Cupboard · Difference · State
- Inline fields: Search this list
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Register · Cupboard · Morphine 10 mg ampoule · Count the cupboard
- Status labels: Waiting

### Batch trace
- Heading: Batch trace
- Roles: Storekeeper, Stores manager, Auditor / approver
- Table columns: Item or account · Reference · Ledger total · On shelf · Difference · State
- Inline fields: Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s · From · To
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Ledger total · On shelf · Paracetamol 1 g injection · PCM2601 · Ceftriaxone 1 g injection · CEF2504 · CEF2608 · Amoxicillin 500 mg capsule · AMX2602 · Sodium chloride 0.9% 500 mL · NS2611 · Insulin, soluble 10 mL · INS2607 · Morphine 10 mg ampoule · MOR2603 · Syringe 5 mL · SY2605 · Examination gloves, medium · GL2601 · Gauze compress 10 x · GZ2602 · Next
- Status labels: Balanced

### Reports
- Heading: Reports
- Roles: Storekeeper, Stores manager, Procurement officer, Department requester, Auditor / approver
- Sections: Documents · Value by category · Value by store · ABC by value: number of items · Highest value with no issue · Ordered by supplier, FCFA · On time delivery, % · Budget used, % · By status · By department
- Table columns: Document · For
- Buttons: Preview · Morphine 10 mg ampoule · Stock · Usage · Expiry · Requests · Buying · Diesel, generator · Bed sheet, single · X-ray film 35 x · Printer toner · Oxygen cylinder, 10 m3 · Blood collection bag 450 mL · Finance posting preview · CENAME Littoral · Sotramed Cameroun · BioLab Afrique

### Help
- Heading: Help
- Roles: Storekeeper, Stores manager, Procurement officer, Department requester, Auditor / approver
- Sections: Your day · Assumptions in this drawing

### My work › REQ-#
- Heading: REQ-0430
- Roles: Storekeeper, Stores manager
- Sections: Lines · Record · Linked records · History
- Table columns: Item · Asked · Approved · Available · Batches picked · Issued · Received · When · Who · What
- Buttons: Requisition · Pick list · Suture kit · Item: Suture kit · Approve · Reject · IV cannula 20 G · Sodium chloride 0.9% 500 mL · Item: IV cannula 20 G · Item: Sodium chloride 0.9% 500 mL
- Status labels: Issued · Urgent · Submitted

### My work › Request queue
- Heading: Request queue
- Roles: Storekeeper, Procurement officer, Department requester
- Inline fields: Search this list · Category All Lab reagents Medical consumables Medicines Stat · Department All Emergency Human resources Laboratory Nursing  · From · To · Category All Medical consumables Medicines
- Buttons: All · Urgent · Draft · Submitted · Approved · Picked · Issued · Part received · Received · Rejected · Back-order · Urgent issue without a request · Enter supplier invoice · To match · Matched · Does not match · New request

### My work › Receiving queue
- Heading: Receiving queue
- Roles: Storekeeper
- Sections: Orders waiting for delivery
- Table columns: Order · Supplier · Due
- Inline fields: Search this list · From · To
- Buttons: Sotramed Cameroun · Receive goods · All · To inspect · Released · Rejected

### My work › Items
- Heading: Items
- Roles: Storekeeper
- Table columns: Item · Category · Unit and pack · Available · State
- Inline fields: State · Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s
- Buttons: Stock value 4 232 250 FCFA at batch cost · All · Medicines · Medical consumables · Lab reagents · Imaging supplies · Surgical and theatre · Linen · Cleaning · Stationery · Food · Fuel and gases · Maintenance spares · Equipment and assets · Blood bank supplies · Item · Category · Unit and pack · Available · State · Blood collection bag 450 mL · Open · Anti-D grouping reagent
- Status labels: In stock

### My work › Batches and expiry
- Heading: Batches and expiry
- Roles: Storekeeper, Auditor / approver
- Sections: Controlled medicines
- Table columns: Item · Batch · Expiry · Quantity · Status · Balance · Last balance check
- Inline fields: Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s · From · To
- Buttons: Expiry list · All · Expired · Expiring · Quarantine · Recalled · Available · Item · Batch · Expiry · Quantity · Haematology diluent 20 L · HD2607 · Open · Ultrasound gel 250 mL · UG2602 · Pulse oximeter · No batch · Cooking gas bottle 12.5 kg · Glucose reagent · GLU2608 · Printer toner · Anti-D grouping reagent · AD2602 · Oxygen cylinder, 10 m3 · Rice 25 kg · RC2611 · Insulin, soluble 10 mL · INS2607 · Next · Morphine 10 mg ampoule · Balance check · Register · Patient gown · Chlorine solution 5 L · CL2610 · Ceftriaxone 1 g injection · CEF2504 · Label roll, thermal · LED tube 18 W · Sterile surgical gown · GWN2605 · A4 paper · MOR2603 · Suture, absorbable 2/ · SUT2604 · Malaria rapid test · MRT2606 · Previous · IV cannula 20 G · IV2509 · Therapeutic milk F- · TM2601 · Amoxicillin 500 mg capsule · AMX2602
- Status labels: Available · Quarantine · Expired

### My work › My work › Picking queue #
- Heading: My work › Picking queue 2
- Roles: Storekeeper
- Sections: Picking queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next request · Find · Resume batch INS2607 · To pick 2 approved requests · To issue 0 picked · Deliveries due 1 purchase orders · Low stock 15 items · Expiring or expired 5 batches · Request queue · Picking queue · Receiving queue · Return queue · Transfer queue · Count and disposal queue · Pick for REQ- · Pick · See
- Status labels: To pick

### My work › My work › Receiving queue #
- Heading: My work › Receiving queue 1
- Roles: Storekeeper
- Sections: Receiving queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next request · Find · Resume REQ- · To pick 2 approved requests · To issue 0 picked · Deliveries due 1 purchase orders · Low stock 15 items · Expiring or expired 5 batches · Request queue · Picking queue · Receiving queue · Return queue · Transfer queue · Count and disposal queue · Receive · See
- Status labels: Delivery due

### My work › My work › Return queue #
- Heading: My work › Return queue 1
- Roles: Storekeeper
- Sections: Return queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next request · Find · Resume REQ- · To pick 2 approved requests · To issue 0 picked · Deliveries due 1 purchase orders · Low stock 15 items · Expiring or expired 5 batches · Request queue · Picking queue · Receiving queue · Return queue · Transfer queue · Count and disposal queue · RET- · Inspect · See
- Status labels: Waiting inspection

### My work › My work › Transfer queue #
- Heading: My work › Transfer queue 1
- Roles: Storekeeper
- Sections: Transfer queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next request · Find · Resume RET- · To pick 2 approved requests · To issue 0 picked · Deliveries due 1 purchase orders · Low stock 15 items · Expiring or expired 5 batches · Request queue · Picking queue · Receiving queue · Return queue · Transfer queue · Count and disposal queue · TR- · Accept · See
- Status labels: In transit

### My work › My work › Count and disposal queue #
- Heading: My work › Count and disposal queue 1
- Roles: Storekeeper
- Sections: Count and disposal queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next request · Find · Resume TR- · To pick 2 approved requests · To issue 0 picked · Deliveries due 1 purchase orders · Low stock 15 items · Expiring or expired 5 batches · Request queue · Picking queue · Receiving queue · Return queue · Transfer queue · Count and disposal queue · SC- · Count · See
- Status labels: To count

### Approval queue
- Heading: Approval queue
- Roles: Stores manager, Auditor / approver
- Table columns: Record · What · Asked by · Value
- Inline fields: Search this list · Category All Food Imaging supplies Lab reagents Linen Medica · Department All Emergency Laboratory · From · To · Category All Cleaning Food Fuel and gases Imaging supplies L
- Buttons: All · Request · Purchase requisition · Adjustment · Stock count · Disposal · Record · What · Asked by · Value · REQ- · Review · PR- · ADJ- · Approve · SC- · DSP- · IV cannula 20 G · Purchase order · PO- · CENAME Littoral
- Status labels: Urgent

### Reorder
- Heading: Reorder
- Roles: Stores manager, Procurement officer
- Table columns: Item · Available · Reorder point · On order · Suggested
- Inline fields: Search this list · Category All Cleaning Fuel and gases Imaging supplies Lab re · Store All Central store Cold room Laboratory store Medical s
- Buttons: Reorder list · All · Not yet bought · Being bought · Item · Available · Reorder point · On order · Suggested · Ceftriaxone 1 g injection · Insulin, soluble 10 mL · Examination gloves, medium · Haematology diluent 20 L · Open · Ultrasound gel 250 mL · Sterile surgical gown · Patient gown · Chlorine solution 5 L · Next · Create requisition for all · Requisition · Staff file folders · Badge holders and lanyards · Laminating pouches A6 · Sterile gloves, size 7. · Suture kit · Water tap cartridge · Oxygen cylinder, 10 m3
- Status labels: Being bought

### Purchase requisitions
- Heading: Purchase requisitions
- Roles: Stores manager, Procurement officer
- Table columns: Requisition · Reason · Lines · Estimate · Status
- Inline fields: Search this list · Category All Imaging supplies Maintenance spares · From · To · Category All Cleaning Fuel and gases Imaging supplies Lab re
- Buttons: All · Submitted · Approved · Closed · Rejected · Requisition · Reason · Lines · Estimate · Status · PR- · Open · New requisition
- Status labels: Submitted · Approved

### Purchase orders
- Heading: Purchase orders
- Roles: Stores manager, Procurement officer, Auditor / approver
- Table columns: Order · Supplier · Due · Value · Status
- Inline fields: Search this list · Category All Lab reagents Medical consumables Medicines · Supplier All BioLab Afrique CENAME Littoral Sotramed Camerou · From · To
- Buttons: All · Waiting approval · Due now · Approved · Sent · Part received · Received · Order · Supplier · Due · Value · Status · PO- · Sotramed Cameroun · Open · BioLab Afrique · CENAME Littoral
- Status labels: Sent · Received · Waiting approval

### Supplier categories
- Heading: Supplier categories
- Roles: Stores manager, Procurement officer
- Table columns: Category · Item categories covered · Suppliers · State
- Inline fields: Search this list
- Buttons: Add category · All · Active · Retired · Category · Item categories covered · Suppliers · State · Edit · Retire
- Status labels: Active

### Stock ledger
- Heading: Stock ledger
- Roles: Stores manager, Auditor / approver
- Table columns: Date · Item · Movement · Quantity · Balance · Reference and person
- Inline fields: Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s · From · To
- Buttons: Finance posting preview · All · Opening balance · Issue · Goods received · Transfer out · Date · Item · Movement · Quantity · Printer toner · Cooking gas bottle 12.5 kg · Anti-D grouping reagent · Blood collection bag 450 mL · Umbilical cord clamp · Oxytocin 10 IU ampoule · Malaria rapid test · EDTA tube 4 mL · Sterile surgical gown · Suture, absorbable 2/ · Next

### Period close
- Heading: Period close
- Roles: Stores manager, Auditor / approver
- Sections: Months · Checklist
- Table columns: Month · State · Closed by · Signed by · Check · Result
- Buttons: Close month
- Status labels: Open · Closed · 1 open · Clear

### Three-way match
- Heading: Three-way match
- Roles: Stores manager, Procurement officer, Auditor / approver
- Table columns: Item or account · Reference · Ordered · Received · Invoiced · Difference · State
- Inline fields: Search this list · From · To
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Ordered · Received · EDTA tube 4 mL · PO-
- Status labels: Balanced

### Ward consumption
- Heading: Ward consumption
- Roles: Stores manager, Auditor / approver
- Table columns: Item or account · Reference · Par level · In cupboard · Difference · State
- Inline fields: Search this list · Category All Cleaning Food Imaging supplies Lab reagents Lin · Store All Central store Laboratory store Medical store Theat
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Par level · In cupboard · Syringe 5 mL · Record reason · Examination gloves, medium · Gauze compress 10 x · Sodium chloride 0.9% 500 mL · Bed sheet, single · IV cannula 20 G · Patient gown · Next
- Status labels: Difference · Balanced

### Supplier statements
- Heading: Supplier statements
- Roles: Stores manager, Procurement officer, Auditor / approver
- Table columns: Item or account · Reference · Our records · Their statement · Difference · State
- Inline fields: Search this list · Supplier All BioLab Afrique CENAME Littoral Douala Office Su · Supplier category All Fuel and gases General goods Laborator · Contract All Contract ending soon No contract Under contract
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Our records · Their statement · CENAME Littoral · Enter statement total · Sotramed Cameroun · BioLab Afrique · Douala Office Supplies · PetroGaz Services · Littoral Medical Import
- Status labels: Waiting

### Stock and accounts
- Heading: Stock and accounts
- Roles: Stores manager, Auditor / approver
- Table columns: Item or account · Reference · Stock ledger · Finance account · Difference · State
- Inline fields: Search this list
- Buttons: Prepare for sign-off · Report · All · Difference · Reason recorded · Balanced · Waiting · Item or account · Reference · Stock ledger · Finance account · Enter account balance
- Status labels: Waiting

### Settings
- Heading: Settings
- Roles: Stores manager
- Sections: Rules and approval steps · Categories and subcategories · Stores · Reorder rules
- Table columns: Category · Subcategories · Items · Store · Keeper · Bins · Item · Minimum · Reorder · Maximum
- Buttons: Change rules · Add category · Add subcategory · Add store · Add bin · Ceftriaxone 1 g injection · Edit · Insulin, soluble 10 mL · Examination gloves, medium · Haematology diluent 20 L · Ultrasound gel 250 mL · Sterile surgical gown · Patient gown · Chlorine solution 5 L

### My work › Approval queue
- Heading: Approval queue
- Roles: Stores manager
- Table columns: Record · What · Asked by · Value
- Inline fields: Search this list · Category All Food Imaging supplies Lab reagents Linen Medica · Department All Emergency Laboratory · From · To
- Buttons: All · Request · Purchase requisition · Adjustment · Stock count · Disposal · Record · What · Asked by · Value · DSP- · IV cannula 20 G · Approve

### My work › Reports
- Heading: Reports
- Roles: Stores manager, Auditor / approver
- Sections: Documents · Value by category · Value by store · ABC by value: number of items · Highest value with no issue
- Table columns: Document · For
- Buttons: Finance posting preview · Preview · Morphine 10 mg ampoule · Stock · Usage · Expiry · Requests · Buying · Diesel, generator · Bed sheet, single · X-ray film 35 x · Printer toner · Oxygen cylinder, 10 m3 · Blood collection bag 450 mL

### My work › My work › Inspection queue #
- Heading: My work › Inspection queue 0
- Roles: Stores manager
- Sections: Inspection queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: When · Who · What
- Buttons: Take next approval · Find · Resume IV cannula 20 G · Open requests 8 all departments · Low stock 15 items · Expiring or expired 5 batches · Stock value 4 232 250 FCFA at batch cost · Approval queue · Request queue · Inspection queue · See

### Request queue › REQ-#
- Heading: REQ-0207
- Roles: Stores manager
- Sections: Lines · Record · Linked records · History
- Table columns: Item · Asked · Approved · Available · Batches picked · Issued · Received · When · Who · What
- Buttons: Approve · Reject · Requisition · IV cannula 20 G · Sodium chloride 0.9% 500 mL · Item: IV cannula 20 G · Item: Sodium chloride 0.9% 500 mL
- Status labels: Submitted · Urgent

### Approval queue › Disposal
- Heading: Disposal
- Roles: Stores manager
- Sections: Linked records · History · Documents
- Table columns: Disposal · Item and batch · Quantity · Value · Status · When · Who · What
- Inline fields: Search this list · From · To
- Buttons: New disposal · All · Waiting approval · To destroy · Disposed · Disposal · Item and batch · Quantity · Value · Status · IV cannula 20 G · Approve · Certificate · Batch: IV2509 · IV cannula 20 G · Item: IV cannula 20 G
- Status labels: Waiting approval

### Approval queue › IV cannula #G
- Heading: IV cannula 20 G
- Roles: Stores manager, Auditor / approver
- Sections: Settings of this item · Stock position · Batches · Stock card: every movement · Linked records · History · Levels per store
- Table columns: Batch · Store and bin · Quantity · Status · Date · Item · Movement · Balance · Reference and person · When · Who · What · Store · On hand · Minimum · Maximum · State
- Inline fields: Search this list · From · To
- Buttons: Edit item · Deactivate · Stock card · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Issued to services · Price · IV2509 · Open · IV2604 · All · Opening balance · Date · Item · Movement · Quantity · IV cannula 20 G · Batch: IV2509 · IV cannula 20 G · Batch: IV2604 · IV cannula 20 G · Stores request: REQ- · Purchase order: PO- · Disposal: DSP- · Set store levels · Central store · CEF2504 · CEF2608 · Issue · Ceftriaxone 1 g injection · Batch: CEF2504 · Ceftriaxone 1 g injection · Batch: CEF2608 · Ceftriaxone 1 g injection
- Status labels: Expired · Available · Not set

### Reorder › Ceftriaxone #g injection
- Heading: Ceftriaxone 1 g injection
- Roles: Stores manager
- Sections: Price · Cost by batch · Pack prices ordered
- Table columns: Batch · Supplier · Cost per unit · Value · Order · Pack price
- Buttons: Edit item · Deactivate · Stock card · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Issued to services · Price · CEF2504 · CENAME Littoral · CEF2608 · PO- · INS2607 · GL2601 · Sotramed Cameroun

### Reorder › Ultrasound gel #mL
- Heading: Ultrasound gel 250 mL
- Roles: Stores manager
- Sections: Price · Cost by batch · Pack prices ordered
- Table columns: Batch · Supplier · Cost per unit · Value
- Buttons: Edit item · Deactivate · Stock card · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Issued to services · Price · UG2602 · BioLab Afrique

### Purchase requisitions › Purchase requisitions
- Heading: Purchase requisitions
- Roles: Stores manager
- Inline fields: Search this list · Category All Imaging supplies Maintenance spares · From · To
- Buttons: All · Submitted · Approved · Closed · Rejected

### Quotations
- Heading: Quotations
- Roles: Procurement officer
- Table columns: Requisition · Items · Quotations · Lowest
- Inline fields: Search this list · From · To
- Buttons: All · Waiting for quotes · Ready to compare · Ordered · Requisition · Items · Quotations · PR- · Water tap cartridge · Compare

### Invoice matching
- Heading: Invoice matching
- Roles: Procurement officer
- Table columns: Invoice · Order value · Received value · Invoice value · Status
- Inline fields: Search this list · From · To
- Buttons: Enter supplier invoice · All · To match · Matched · Does not match · Invoice · Order value · Received value · Invoice value · Status · PO- · Match
- Status labels: To match

### Budgets
- Heading: Budgets
- Roles: Procurement officer, Auditor / approver
- Sections: By category
- Table columns: Category · Budget · Spent · On order · Left
- Buttons: Medicines · Medical consumables · Lab reagents · Imaging supplies · Surgical and theatre · Linen · Cleaning · Stationery · Food · Fuel and gases · Maintenance spares · Equipment and assets · Blood bank supplies · Set budget

### My work › Comparison for PR-#
- Heading: Comparison for PR-0050
- Roles: Procurement officer
- Sections: Comparison · Linked records · History
- Table columns: Supplier · Total · Delivery · On time record · When · Who · What
- Buttons: Add quotation · Request for quotation · Douala Office Supplies · Choose · Sotramed Cameroun · Comparison · Purchase requisition: PR- · Supplier: Douala Office Supplies · Supplier: Sotramed Cameroun
- Status labels: Lowest

### My work › Purchase orders
- Heading: Purchase orders
- Roles: Procurement officer
- Table columns: Order · Supplier · Due · Value · Status
- Inline fields: Search this list · Category All Lab reagents Medical consumables Medicines · Supplier All BioLab Afrique CENAME Littoral Sotramed Camerou · From · To
- Buttons: All · Waiting approval · Due now · Approved · Sent · Part received · Received · Order · Supplier · Due · Value · Status · PO- · Sotramed Cameroun · Open · BioLab Afrique · CENAME Littoral
- Status labels: Sent · Received · Waiting approval

### My work › Budgets
- Heading: Budgets
- Roles: Procurement officer, Auditor / approver
- Sections: By category
- Table columns: Category · Budget · Spent · On order · Left
- Buttons: Medicines · Medical consumables · Lab reagents · Imaging supplies · Surgical and theatre · Linen · Cleaning · Stationery · Food · Fuel and gases · Maintenance spares · Equipment and assets · Blood bank supplies · Set budget

### My work › My work › Quotation queue #
- Heading: My work › Quotation queue 1
- Roles: Procurement officer
- Sections: Quotation queue · Alerts · Budget used, % · Supplier on-time delivery · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next purchase · Find · Resume Sotramed Cameroun · To buy 0 low and not ordered · Orders open 2 378 000 FCFA · Invoices to match · Budget left 10 096 000 FCFA all categories · Buying queue · Quotation queue · Order queue · Delivery queue · Invoice queue · PR- · Compare · See · Resume PR-
- Status labels: Get quotations

### My work › My work › Order queue #
- Heading: My work › Order queue 0
- Roles: Procurement officer
- Sections: Order queue · Alerts · Budget used, % · Supplier on-time delivery · Latest activity
- Table columns: When · Who · What
- Buttons: Take next purchase · Find · Resume PR- · To buy 0 low and not ordered · Orders open 2 378 000 FCFA · Invoices to match · Budget left 10 096 000 FCFA all categories · Buying queue · Quotation queue · Order queue · Delivery queue · Invoice queue · See

### My work › My work › Delivery queue #
- Heading: My work › Delivery queue 1
- Roles: Procurement officer
- Sections: Delivery queue · Alerts · Budget used, % · Supplier on-time delivery · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next purchase · Find · Resume PR- · To buy 0 low and not ordered · Orders open 2 378 000 FCFA · Invoices to match · Budget left 10 096 000 FCFA all categories · Buying queue · Quotation queue · Order queue · Delivery queue · Invoice queue · PO- · Open · See
- Status labels: Sent

### My work › My work › Invoice queue #
- Heading: My work › Invoice queue 1
- Roles: Procurement officer
- Sections: Invoice queue · Alerts · Budget used, % · Supplier on-time delivery · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next purchase · Find · Resume PO- · To buy 0 low and not ordered · Orders open 2 378 000 FCFA · Invoices to match · Budget left 10 096 000 FCFA all categories · Buying queue · Quotation queue · Order queue · Delivery queue · Invoice queue · SI- · BioLab Afrique · Match · See · Resume PR-
- Status labels: To match

### Quotations › Quotations
- Heading: Quotations
- Roles: Procurement officer
- Inline fields: Search this list · From · To
- Buttons: All · Waiting for quotes · Ready to compare · Ordered

### Invoice matching › Invoice matching
- Heading: Invoice matching
- Roles: Procurement officer
- Inline fields: Search this list · From · To
- Buttons: Enter supplier invoice · All · To match · Matched · Does not match

### Suppliers › Contracts
- Heading: Contracts
- Roles: Procurement officer
- Table columns: Contract · Supplier · Period · Value · State
- Inline fields: Search this list · Supplier All CENAME Littoral Douala Office Supplies · From · To
- Buttons: New contract · All · Running · Ending soon · Ended · Contract · Supplier · Period · Value · CT- · CENAME Littoral · Douala Office Supplies
- Status labels: Ending soon · Running

### Budgets › Category budget Medicines
- Heading: Category budget Medicines
- Roles: Procurement officer
- Sections: Details · Lines · Linked records · History
- Table columns: Order · Status · Value in this category · When · Who · What
- Buttons: PO- · Purchase order: PO-
- Status labels: Within budget · Waiting approval · Sent · Received

### Budgets › Category budget Imaging supplies
- Heading: Category budget Imaging supplies
- Roles: Procurement officer
- Sections: Details · Lines · Linked records · History
- Table columns: When · Who · What
- Status labels: Within budget

### Reports › CENAME Littoral
- Heading: CENAME Littoral
- Roles: Procurement officer
- Sections: Business information · Performance
- Buttons: Request suspension · Edit details · Add or renew document · Enter statement total · Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · CENAME Littoral
- Status labels: Approved

### Reports › Sotramed Cameroun
- Heading: Sotramed Cameroun
- Roles: Procurement officer
- Sections: Documents
- Table columns: Document · Valid until · State
- Buttons: Request suspension · Edit details · Add or renew document · Enter statement total · Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · Statement preview
- Status labels: Valid · Expiring

### My work › Douala Office Supplies
- Heading: Douala Office Supplies
- Roles: Procurement officer
- Sections: Documents
- Table columns: Document · Valid until · State
- Buttons: Request suspension · Edit details · Add or renew document · Enter statement total · Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · Statement preview
- Status labels: Valid · Expiring

### My work › PR-#
- Heading: PR-0050
- Roles: Procurement officer, Auditor / approver
- Sections: Lines · Budget check · Record · Linked records · History
- Table columns: Item · Packs · Pack price · Total · Category · Budget left · This purchase · Result · When · Who · What
- Buttons: Quotations · Print · Water tap cartridge · Quotation comparison: Quotations for PR- · Item: Water tap cartridge · Approve · Reject · Sterile surgical gown · Patient gown · Chlorine solution 5 L · Oxygen cylinder, 10 m3 · Staff file folders · Badge holders and lanyards · Laminating pouches A6 · Sterile gloves, size 7. · Suture kit · Item: Sterile surgical gown · Item: Patient gown · Item: Chlorine solution 5 L · Item: Oxygen cylinder, 10 m3 · Item: Staff file folders · Item: Badge holders and lanyards · Item: Laminating pouches A6 · Item: Sterile gloves, size 7. · Item: Suture kit
- Status labels: Approved · Within budget · Submitted · Over budget

### My work › Invoice matching
- Heading: Invoice matching
- Roles: Procurement officer
- Table columns: Invoice · Order value · Received value · Invoice value · Status
- Inline fields: Search this list · From · To
- Buttons: Enter supplier invoice · All · To match · Matched · Does not match · Invoice · Order value · Received value · Invoice value · Status · PO- · Match
- Status labels: To match

### My work › Reorder
- Heading: Reorder
- Roles: Procurement officer
- Table columns: Item · Available · Reorder point · On order · Suggested
- Inline fields: Search this list · Category All Cleaning Fuel and gases Imaging supplies Lab re · Store All Central store Cold room Laboratory store Medical s
- Buttons: Create requisition for all · Reorder list · All · Not yet bought · Being bought · Item · Available · Reorder point · On order · Suggested · Haematology diluent 20 L · Sterile surgical gown · Patient gown · Chlorine solution 5 L · Oxygen cylinder, 10 m3 · Water tap cartridge · Examination gloves, medium · Previous · Staff file folders · Badge holders and lanyards · Laminating pouches A6 · Sterile gloves, size 7. · Suture kit · Ceftriaxone 1 g injection · Ultrasound gel 250 mL · Insulin, soluble 10 mL · Next
- Status labels: Being bought

### My work › My work › Quotation queue #› Buying queue #
- Heading: My work › Quotation queue 1 › Buying queue 0
- Roles: Procurement officer
- Sections: Buying queue · Alerts · Budget used, % · Supplier on-time delivery · Latest activity
- Table columns: When · Who · What
- Buttons: Take next purchase · Find · Resume PR- · To buy 0 low and not ordered · Orders open 2 378 000 FCFA · Invoices to match · Budget left 10 096 000 FCFA all categories · Buying queue · Quotation queue · Order queue · Delivery queue · Invoice queue · See · Resume Insulin, soluble 10 mL

### My work › Batches and expiry (2)
- Heading: Batches and expiry
- Roles: Procurement officer
- Table columns: Item · Batch · Expiry · Quantity · Status
- Inline fields: Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s · From · To
- Buttons: Expiry list · All · Expired · Expiring · Quarantine · Recalled · Available · Item · Batch · Expiry · Quantity · IV cannula 20 G · IV2509 · Open · Glucose reagent · GLU2608 · Therapeutic milk F- · TM2601 · Ceftriaxone 1 g injection · CEF2504 · Malaria rapid test · MRT2606 · Insulin, soluble 10 mL · INS2607 · Chlorine solution 5 L · CL2610 · Rice 25 kg · RC2611 · Amoxicillin 500 mg capsule · AMX2602 · Haematology diluent 20 L · HD2607 · Next
- Status labels: Quarantine · Expired · Available

### My work › PO-#
- Heading: PO-0088
- Roles: Procurement officer
- Sections: Lines · Documents · Linked records · History
- Table columns: Item · Ordered · Received · Pack price · Total · When · Who · What
- Buttons: Purchase order · IV cannula 20 G · Examination gloves, medium · Supplier: Sotramed Cameroun · Item: IV cannula 20 G · Item: Examination gloves, medium
- Status labels: Sent

### My work › Supplier invoice SI-#
- Heading: Supplier invoice SI-4410
- Roles: Procurement officer
- Sections: Details · Lines · Linked records · History
- Table columns: Item · Invoiced quantity · Unit price · Total · When · Who · What
- Buttons: Match · BioLab Afrique · EDTA tube 4 mL · Purchase order: PO- · Supplier: BioLab Afrique · Goods received note: GRN-
- Status labels: To match

### Reorder › Reorder
- Heading: Reorder
- Roles: Procurement officer
- Inline fields: Search this list · Category All Cleaning Fuel and gases Imaging supplies Lab re · Store All Central store Cold room Laboratory store Medical s
- Buttons: Create requisition for all · Reorder list · All · Not yet bought · Being bought

### Suppliers › Contracts (2)
- Heading: Contracts
- Roles: Procurement officer
- Inline fields: Search this list · Supplier All CENAME Littoral Douala Office Supplies · From · To
- Buttons: New contract · All · Running · Ending soon · Ended

### Budgets › PO-#
- Heading: PO-0089
- Roles: Procurement officer
- Sections: Lines · Budget check · Documents · Linked records · History
- Table columns: Item · Ordered · Received · Pack price · Total · Category · Budget left · This purchase · Result · When · Who · What
- Buttons: Cancel order · Purchase order · Ceftriaxone 1 g injection · Insulin, soluble 10 mL · Supplier: CENAME Littoral · Item: Ceftriaxone 1 g injection · Item: Insulin, soluble 10 mL · Supplier contract: CT-
- Status labels: Waiting approval · Within budget

### Budgets › PO-# (2)
- Heading: PO-0088
- Roles: Procurement officer
- Sections: Lines · Documents · Linked records · History
- Table columns: Item · Ordered · Received · Pack price · Total · When · Who · What
- Buttons: Purchase order · IV cannula 20 G · Examination gloves, medium · Supplier: Sotramed Cameroun · Item: IV cannula 20 G · Item: Examination gloves, medium
- Status labels: Sent

### New request
- Heading: New request
- Roles: Department requester
- Sections: Items on this request
- Buttons: Add item · Add a kit · Add items below par

### My requests
- Heading: My requests
- Roles: Department requester
- Table columns: Request · Department · Needed by · Lines · Status
- Inline fields: Search this list · Category All Medical consumables Medicines · From · To
- Buttons: New request · All · Urgent · Draft · Submitted · Approved · Picked · Issued · Part received · Received · Rejected · Back-order · Request · Department · Needed by · Lines · Status · REQ- · Open
- Status labels: Approved

### Deliveries to confirm
- Heading: Deliveries to confirm
- Roles: Department requester
- Inline fields: Search this list
- Buttons: All · Urgent · Draft · Submitted · Approved · Picked · Issued · Part received · Received · Rejected · Back-order

### My work › New request
- Heading: New request
- Roles: Department requester
- Sections: Items on this request
- Table columns: Item · Quantity · In your cupboard · Store has
- Buttons: Add item · Add a kit · Add items below par · Remove · Send request · Save as draft
- Status labels: Available · Low

### My work › Ward par levels
- Heading: Ward par levels
- Roles: Department requester
- Sections: Top-up days
- Table columns: Item · Department · Par level · In cupboard · To top up · Top-up day
- Inline fields: Search this list
- Buttons: Request what is below par · All · Below par · At par · Item · Department · Par level · In cupboard · To top up · Count
- Status labels: 65 · 140 · 10 · 28 · 8

### My work › My work › Top-up queue #
- Heading: My work › Top-up queue 5
- Roles: Department requester
- Sections: Top-up queue · Alerts · Your requests by status · Cupboard against par
- Table columns: Record · State
- Buttons: New request · Find · Resume · Open requests 1 Nursing ward · To confirm 0 deliveries · Below par 5 cupboard items · Back-orders 0 still owed to you · Request queue · Delivery queue · Top-up queue · Request
- Status labels: Below par

### New request › New request
- Heading: New request
- Roles: Department requester
- Sections: Items on this request
- Table columns: Item · Quantity · In your cupboard · Store has
- Buttons: Add item · Add a kit · Add items below par · Remove · Send request · Save as draft
- Status labels: Low · Available

### My requests › New request
- Heading: New request
- Roles: Department requester
- Sections: Items on this request
- Table columns: Item · Quantity · In your cupboard · Store has
- Buttons: Add item · Add a kit · Add items below par · Remove · Send request · Save as draft
- Status labels: Low · Available

### My requests › My requests
- Heading: My requests
- Roles: Department requester
- Inline fields: Search this list · Category All Medical consumables Medicines · From · To
- Buttons: New request · All · Urgent · Draft · Submitted · Approved · Picked · Issued · Part received · Received · Rejected · Back-order

### Ward par levels › New request
- Heading: New request
- Roles: Department requester
- Sections: Items on this request
- Table columns: Item · Quantity · In your cupboard · Store has
- Buttons: Add item · Add a kit · Add items below par · Remove · Send request · Save as draft
- Status labels: Low · Available

### My work › My requests
- Heading: My requests
- Roles: Department requester
- Table columns: Request · Department · Needed by · Lines · Status
- Inline fields: Search this list · Category All Medical consumables Medicines · From · To
- Buttons: New request · All · Urgent · Draft · Submitted · Approved · Picked · Issued · Part received · Received · Rejected · Back-order · Request · Department · Needed by · Lines · Status · REQ- · Open
- Status labels: Approved

### My work › My work › Top-up queue #› Request queue #
- Heading: My work › Top-up queue 5 › Request queue 1
- Roles: Department requester
- Sections: Request queue · Alerts · Your requests by status · Cupboard against par
- Table columns: Record · State
- Buttons: New request · Find · Resume · Open requests 1 Nursing ward · To confirm 0 deliveries · Below par 5 cupboard items · Back-orders 0 still owed to you · Request queue · Delivery queue · Top-up queue · REQ- · Follow
- Status labels: Approved

### My work › My work › Top-up queue #› Delivery queue #
- Heading: My work › Top-up queue 5 › Delivery queue 0
- Roles: Department requester
- Sections: Delivery queue · Alerts · Your requests by status · Cupboard against par
- Buttons: New request · Find · Resume · Open requests 1 Nursing ward · To confirm 0 deliveries · Below par 5 cupboard items · Back-orders 0 still owed to you · Request queue · Delivery queue · Top-up queue

### Audit trail
- Heading: Audit trail
- Roles: Auditor / approver
- Table columns: When · Who · What
- Inline fields: Search this list
- Buttons: All · Patrick Nana · Joel Mbarga · Grace Ndi

### My work › Stock ledger
- Heading: Stock ledger
- Roles: Auditor / approver
- Table columns: Date · Item · Movement · Quantity · Balance · Reference and person
- Inline fields: Search this list · Category All Blood bank supplies Cleaning Equipment and asse · Store All Central store Cold room Laboratory store Medical s · From · To
- Buttons: Finance posting preview · All · Opening balance · Issue · Goods received · Transfer out · Date · Item · Movement · Quantity · Printer toner · Cooking gas bottle 12.5 kg · Anti-D grouping reagent · Blood collection bag 450 mL · Umbilical cord clamp · Oxytocin 10 IU ampoule · Malaria rapid test · EDTA tube 4 mL · Sterile surgical gown · Suture, absorbable 2/ · Next

### My work › My work › Sign-off queue #
- Heading: My work › Sign-off queue 0
- Roles: Auditor / approver
- Sections: Sign-off queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: When · Who · What
- Buttons: Take next approval · Find · Resume CENAME Littoral · Stock value 4 232 250 FCFA at batch cost · Losses this month 0 FCFA counts, damage, disposal · Budget left 10 096 000 FCFA all categories · Approval queue · Sign-off queue · See

### Approval queue › PO-#
- Heading: PO-0089
- Roles: Auditor / approver
- Sections: Lines · Budget check · Documents · Linked records · History
- Table columns: Item · Ordered · Received · Pack price · Total · Category · Budget left · This purchase · Result · When · Who · What
- Buttons: Approve order · Reject · Purchase order · Ceftriaxone 1 g injection · Insulin, soluble 10 mL · Supplier: CENAME Littoral · Item: Ceftriaxone 1 g injection · Item: Insulin, soluble 10 mL
- Status labels: Waiting approval · Within budget

### Approval queue › CENAME Littoral
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Business information · Performance
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · CENAME Littoral
- Status labels: Approved

### My work › My work › Sign-off queue #› Approval queue #
- Heading: My work › Sign-off queue 0 › Approval queue 7
- Roles: Auditor / approver
- Sections: Approval queue · Alerts · Stock value by category · Issued to departments, FCFA · Latest activity
- Table columns: Record · State · When · Who · What
- Buttons: Take next approval · Find · Resume Suture kit · Stock value 4 232 250 FCFA at batch cost · Losses this month 0 FCFA counts, damage, disposal · Budget left 10 096 000 FCFA all categories · Approval queue · Sign-off queue · PR- · Review · PO- · ADJ- · Approve · SC- · DSP- · See

### Approval queue › CENAME Littoral (2)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Documents
- Table columns: Document · Valid until · State
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · Statement preview
- Status labels: Valid

### Approval queue › Insulin, soluble #mL
- Heading: Insulin, soluble 10 mL
- Roles: Auditor / approver
- Sections: Price · Cost by batch · Pack prices ordered
- Table columns: Batch · Supplier · Cost per unit · Value · Order · Pack price
- Buttons: Stock card · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Issued to services · Price · INS2607 · CENAME Littoral · PO- · CEF2504 · CEF2608

### Approval queue › CENAME Littoral (3)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Contacts
- Table columns: Person · Role · Telephone · Email
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · Edit details

### Approval queue › CENAME Littoral (4)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Every product supplied
- Table columns: Item · Batches · On hand · Last order · Last pack price
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · Ceftriaxone 1 g injection · CEF2504 · CEF2608 · PO- · Insulin, soluble 10 mL · INS2607 · Paracetamol 1 g injection · PCM2601 · Amoxicillin 500 mg capsule · AMX2602 · Sodium chloride 0.9% 500 mL · NS2611 · Morphine 10 mg ampoule · MOR2603 · Oxytocin 10 IU ampoule · OXY2605

### Approval queue › CENAME Littoral (5)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Goods received notes · Batches from this supplier
- Table columns: Batch · Item · Location · Quantity · Expiry · Supplier · Status
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · PCM2601 · Paracetamol 1 g injection · CENAME Littoral · CEF2504 · Ceftriaxone 1 g injection · CEF2608 · AMX2602 · Amoxicillin 500 mg capsule · NS2611 · Sodium chloride 0.9% 500 mL · INS2607 · Insulin, soluble 10 mL · MOR2603 · Morphine 10 mg ampoule · OXY2605 · Oxytocin 10 IU ampoule
- Status labels: Available

### Approval queue › CENAME Littoral (6)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Next expected supplies
- Table columns: Order · Due · Still to come · Status
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · PO-
- Status labels: Waiting approval

### Approval queue › CENAME Littoral (7)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Purchase orders · Contracts
- Table columns: Order · Date · Due · Value · Status · Contract · Period
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · PO-
- Status labels: Waiting approval

### Approval queue › CENAME Littoral (8)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Balance · Payments · Balance and statement reconciliation
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents

### Approval queue › CENAME Littoral (9)
- Heading: CENAME Littoral
- Roles: Auditor / approver
- Sections: Returns to this supplier · Quality claims
- Buttons: Statement · Business information · Contacts · Products supplied · Supply history · Expected next · Purchase orders · Balance and payments · Invoices · Receipts · Returns and claims · Documents · Quality complaints

### My work › Sterile surgical gown
- Heading: Sterile surgical gown
- Roles: Auditor / approver
- Sections: Price · Cost by batch · Pack prices ordered
- Table columns: Batch · Supplier · Cost per unit · Value
- Buttons: Stock card · Overview · Batches and expiry · Stock by location · Suppliers · Orders and receipts · Movements · Issued to services · Price · GWN2605 · Sotramed Cameroun · No batch · Douala Office Supplies · CL2610

## Forms

### Find
Opened from: My work › Find. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Item, request, batch, order or supplier | text |  |  |

### Scan
Opened from: Scan › Enter a barcode. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Barcode, item code or batch | text |  |  |

### Urgent or after-hours issue
Opened from: Request queue › Urgent issue without a request. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Department Choose… Nursing ward Laboratory Pharmacy Theatre Emergency Maternity Imaging Ki | select |  | Choose…; Nursing ward; Laboratory; Pharmacy; Theatre; Emergency; Maternity; Imaging; Kitchen; Maintenance; Housekeeping; Administration; Blood bank; Outpatients / doctor; Reception; Cashier; Human resources |
| Item Choose… Paracetamol 1 g injection (340 available) Ceftriaxone 1 g injection (120 avai | select |  | Choose…; Paracetamol 1 g injection (340 available); Ceftriaxone 1 g injection (120 available); Amoxicillin 500 mg capsule (2600 available); Sodium chloride 0.9% 500 mL (300 available); Insulin, soluble 10 mL (14 available); Syringe 5 mL (1800 available); Examination gloves, medium (400 available); Gauze compress 10 x 10 (900 available); IV cannula 20 G (220 available); Malaria rapid test (225 available); Haematology diluent 20 L (2 available); EDTA tube 4 mL (1400 available); Glucose reagent (6 available); X-ray film 35 x 43 (260 available); Ultrasound gel 250 mL (4 available); Suture, absorbable 2/0 (60 available); Sterile surgical gown (38 available); Bed sheet, single (90 available); Patient gown (18 available); Chlorine solution 5 L (20 available); Yellow waste bag (650 available); A4 paper (44 available); Label roll, thermal (32 available); Rice 25 kg (9 available); Therapeutic milk F-75 (140 available); Oxygen cylinder, 10 m3 (8 available); Diesel, generator (1150 available); LED tube 18 W (36 available); Pulse oximeter (4 available) |
| Quantity | text |  |  |
| Collected by | text |  |  |
| Reason | textarea |  |  |

### New transfer
Opened from: Transfers › New transfer. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Batch to move Choose… Paracetamol 1 g injection · PCM2601 · Medical store M-01 · 340 Ceftr | select |  | Choose…; Paracetamol 1 g injection · PCM2601 · Medical store M-01 · 340; Ceftriaxone 1 g injection · CEF2504 · Medical store M-01 · 30; Ceftriaxone 1 g injection · CEF2608 · Medical store M-02 · 90; Amoxicillin 500 mg capsule · AMX2602 · Medical store M-02 · 2 600; Sodium chloride 0.9% 500 mL · NS2611 · Central store A-01 · 300; Insulin, soluble 10 mL · INS2607 · Cold room CR-1 · 14; Morphine 10 mg ampoule · MOR2603 · Medical store M-CTL · 55; Syringe 5 mL · SY2605 · Central store A-02 · 1 800; Examination gloves, medium · GL2601 · Central store A-02 · 400; Gauze compress 10 x 10 · GZ2602 · Central store A-03 · 900; IV cannula 20 G · IV2604 · Central store A-03 · 220; Malaria rapid test · MRT2606 · Laboratory store L-01 · 75; Malaria rapid test · MRT2610 · Central store B-01 · 150; Haematology diluent 20 L · HD2607 · Laboratory store L-02 · 2; EDTA tube 4 mL · ED2603 · Central store B-01 · 900; Glucose reagent · GLU2608 · Cold room CR-2 · 6; X-ray film 35 x 43 · XF2601 · Central store B-02 · 260; Ultrasound gel 250 mL · UG2602 · Central store B-02 · 4; Suture, absorbable 2/0 · SUT2604 · Theatre store T-01 · 60; Sterile surgical gown · GWN2605 · Central store C-01 · 38; Bed sheet, single · no batch · Central store C-01 · 90; Patient gown · no batch · Central store C-02 · 18; Chlorine solution 5 L · CL2610 · Central store D-01 · 20; Yellow waste bag · no batch · Central store D-01 · 650; A4 paper · no batch · Central store C-02 · 44; Label roll, thermal · no batch · Central store C-02 · 32; Rice 25 kg · RC2611 · Central store D-01 · 9; Therapeutic milk F-75 · TM2601 · Central store D-01 · 140; Oxygen cylinder, 10 m3 · no batch · Central store D-01 · 8 |
| To store Choose… Central store Medical store Cold room Laboratory store Theatre store | select |  | Choose…; Central store; Medical store; Cold room; Laboratory store; Theatre store |
| Quantity | text |  |  |

### New loan or consignment
Opened from: Loans and consignment › New record. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Type Choose… We lend We borrow Consignment | select |  | Choose…; We lend; We borrow; Consignment |
| Partner institution or supplier | text |  |  |
| Item Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injection (MED-002) Amoxi | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Malaria rapid test (LAB-001); Haematology diluent 20 L (LAB-002); EDTA tube 4 mL (LAB-003); Glucose reagent (LAB-004); X-ray film 35 x 43 (IMG-001); Ultrasound gel 250 mL (IMG-002); Suture, absorbable 2/0 (SUR-001); Sterile surgical gown (SUR-002); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Rice 25 kg (FOO-001); Therapeutic milk F-75 (FOO-002); Oxygen cylinder, 10 m3 (GAS-001); Diesel, generator (GAS-002); LED tube 18 W (MNT-001) |
| Quantity | text |  |  |
| Return or settlement date | date |  |  |
| Batch of incoming stock (optional) | text |  |  |
| Expiry of incoming stock (optional) | date |  |  |

### Record temperature
Opened from: Cold chain › Record temperature. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Unit Choose… Cold room Laboratory freezer | select |  | Choose…; Cold room; Laboratory freezer |
| Temperature, °C | text |  |  |

### Receive goods: PO-0088
Opened from: Receiving queue › Receive goods. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Delivery note number | text |  |  |
| Delivered by (name) | text |  |  |
| Packaging, labels and certificate of analysis checked | checkbox |  |  |
| Freight and handling, FCFA (optional) | text |  |  |
| Reason for accepting short-dated stock (optional) | textarea |  |  |
| Quantity accepted | text |  |  |
| Quantity rejected or damaged | text |  |  |
| Batch number (optional for items without batches) | text |  |  |
| Expiry date (optional for items without expiry) | date |  |  |
| Bin Choose… Central store A-01 Central store A-02 Central store A-03 Central store B-01 Ce | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Quantity accepted | text |  |  |
| Quantity rejected or damaged | text |  |  |
| Batch number (optional for items without batches) | text |  |  |
| Expiry date (optional for items without expiry) | date |  |  |
| Bin Choose… Central store A-01 Central store A-02 Central store A-03 Central store B-01 Ce | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |

### Receive donation
Opened from: Donations › Receive donation. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Donor | text |  |  |
| Item Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injection (MED-002) Amoxi | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Malaria rapid test (LAB-001); Haematology diluent 20 L (LAB-002); EDTA tube 4 mL (LAB-003); Glucose reagent (LAB-004); X-ray film 35 x 43 (IMG-001); Ultrasound gel 250 mL (IMG-002); Suture, absorbable 2/0 (SUR-001); Sterile surgical gown (SUR-002); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Rice 25 kg (FOO-001); Therapeutic milk F-75 (FOO-002); Oxygen cylinder, 10 m3 (GAS-001); Diesel, generator (GAS-002); LED tube 18 W (MNT-001) |
| Quantity | text |  |  |
| Declared value, FCFA | text |  |  |
| Batch (optional) | text |  |  |
| Expiry (optional) | date |  |  |
| Restriction (optional) | text |  |  |
| Programme (optional) | text |  |  |
| Reason if less than one year of shelf life (optional) | textarea |  |  |

### Plan a count
Opened from: Stock counts › Plan a count. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Type Choose… Cycle Full | select |  | Choose…; Cycle; Full |
| Store Choose… Central store Medical store Cold room Laboratory store Theatre store | select |  | Choose…; Central store; Medical store; Cold room; Laboratory store; Theatre store |
| Category (ignored for a full count) Choose… All categories Medicines Medical consumables L | select |  | Choose…; All categories; Medicines; Medical consumables; Lab reagents; Imaging supplies; Surgical and theatre; Linen; Cleaning; Stationery; Food; Fuel and gases; Maintenance spares; Equipment and assets; Blood bank supplies |

### New adjustment
Opened from: Adjustments › New adjustment. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Batch Choose… Paracetamol 1 g injection · PCM2601 · Medical store M-01 · 340 Ceftriaxone 1 | select |  | Choose…; Paracetamol 1 g injection · PCM2601 · Medical store M-01 · 340; Ceftriaxone 1 g injection · CEF2504 · Medical store M-01 · 30; Ceftriaxone 1 g injection · CEF2608 · Medical store M-02 · 90; Amoxicillin 500 mg capsule · AMX2602 · Medical store M-02 · 2 600; Sodium chloride 0.9% 500 mL · NS2611 · Central store A-01 · 300; Insulin, soluble 10 mL · INS2607 · Cold room CR-1 · 14; Morphine 10 mg ampoule · MOR2603 · Medical store M-CTL · 55; Syringe 5 mL · SY2605 · Central store A-02 · 1 800; Examination gloves, medium · GL2601 · Central store A-02 · 400; Gauze compress 10 x 10 · GZ2602 · Central store A-03 · 900; IV cannula 20 G · IV2509 · Central store A-03 · 40; IV cannula 20 G · IV2604 · Central store A-03 · 220; Malaria rapid test · MRT2606 · Laboratory store L-01 · 75; Malaria rapid test · MRT2610 · Central store B-01 · 150; Haematology diluent 20 L · HD2607 · Laboratory store L-02 · 2; EDTA tube 4 mL · ED2603 · Central store B-01 · 900; Glucose reagent · GLU2608 · Cold room CR-2 · 6; X-ray film 35 x 43 · XF2601 · Central store B-02 · 260; Ultrasound gel 250 mL · UG2602 · Central store B-02 · 4; Suture, absorbable 2/0 · SUT2604 · Theatre store T-01 · 60; Sterile surgical gown · GWN2605 · Central store C-01 · 38; Bed sheet, single · no batch · Central store C-01 · 90; Patient gown · no batch · Central store C-02 · 18; Chlorine solution 5 L · CL2610 · Central store D-01 · 20; Yellow waste bag · no batch · Central store D-01 · 650; A4 paper · no batch · Central store C-02 · 44; Label roll, thermal · no batch · Central store C-02 · 32; Rice 25 kg · RC2611 · Central store D-01 · 9; Therapeutic milk F-75 · TM2601 · Central store D-01 · 140 |
| Reason Choose… Damaged Lost Theft Found Data entry error Expired | select |  | Choose…; Damaged; Lost; Theft; Found; Data entry error; Expired |
| Quantity | text |  |  |
| What happened | textarea |  |  |
| Evidence reference: report or photo number (optional) | text |  |  |

### Start a recall
Opened from: Recall and quarantine › Start a recall. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Batch Choose… Paracetamol 1 g injection · PCM2601 · Medical store M-01 · 340 Ceftriaxone 1 | select |  | Choose…; Paracetamol 1 g injection · PCM2601 · Medical store M-01 · 340; Ceftriaxone 1 g injection · CEF2504 · Medical store M-01 · 30; Ceftriaxone 1 g injection · CEF2608 · Medical store M-02 · 90; Amoxicillin 500 mg capsule · AMX2602 · Medical store M-02 · 2 600; Sodium chloride 0.9% 500 mL · NS2611 · Central store A-01 · 300; Insulin, soluble 10 mL · INS2607 · Cold room CR-1 · 14; Morphine 10 mg ampoule · MOR2603 · Medical store M-CTL · 55; Syringe 5 mL · SY2605 · Central store A-02 · 1 800; Examination gloves, medium · GL2601 · Central store A-02 · 400; Gauze compress 10 x 10 · GZ2602 · Central store A-03 · 900; IV cannula 20 G · IV2509 · Central store A-03 · 40; IV cannula 20 G · IV2604 · Central store A-03 · 220; Malaria rapid test · MRT2606 · Laboratory store L-01 · 75; Malaria rapid test · MRT2610 · Central store B-01 · 150; Haematology diluent 20 L · HD2607 · Laboratory store L-02 · 2; EDTA tube 4 mL · ED2603 · Central store B-01 · 900; Glucose reagent · GLU2608 · Cold room CR-2 · 6; X-ray film 35 x 43 · XF2601 · Central store B-02 · 260; Ultrasound gel 250 mL · UG2602 · Central store B-02 · 4; Suture, absorbable 2/0 · SUT2604 · Theatre store T-01 · 60; Sterile surgical gown · GWN2605 · Central store C-01 · 38; Chlorine solution 5 L · CL2610 · Central store D-01 · 20; Rice 25 kg · RC2611 · Central store D-01 · 9; Therapeutic milk F-75 · TM2601 · Central store D-01 · 140; EDTA tube 4 mL · ED2611 · Central store B-01 · 500; Oxytocin 10 IU ampoule · OXY2605 · Cold room CR-1 · 80; Umbilical cord clamp · CC2601 · Central store A-03 · 180; Blood collection bag 450 mL · BB2604 · Central store B-01 · 100; Anti-D grouping reagent · AD2602 · Cold room CR-2 · 8 |

### Report a suspect product
Opened from: Quality complaints › Report a product. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Batch Choose… Paracetamol 1 g injection · PCM2601 Ceftriaxone 1 g injection · CEF2504 Ceft | select |  | Choose…; Paracetamol 1 g injection · PCM2601; Ceftriaxone 1 g injection · CEF2504; Ceftriaxone 1 g injection · CEF2608; Amoxicillin 500 mg capsule · AMX2602; Sodium chloride 0.9% 500 mL · NS2611; Insulin, soluble 10 mL · INS2607; Morphine 10 mg ampoule · MOR2603; Syringe 5 mL · SY2605; Examination gloves, medium · GL2601; Gauze compress 10 x 10 · GZ2602; IV cannula 20 G · IV2509; IV cannula 20 G · IV2604; Malaria rapid test · MRT2606; Malaria rapid test · MRT2610; Haematology diluent 20 L · HD2607; EDTA tube 4 mL · ED2603; Glucose reagent · GLU2608; X-ray film 35 x 43 · XF2601; Ultrasound gel 250 mL · UG2602; Suture, absorbable 2/0 · SUT2604; Sterile surgical gown · GWN2605; Chlorine solution 5 L · CL2610; Rice 25 kg · RC2611; Therapeutic milk F-75 · TM2601; EDTA tube 4 mL · ED2611; Oxytocin 10 IU ampoule · OXY2605; Umbilical cord clamp · CC2601; Blood collection bag 450 mL · BB2604; Anti-D grouping reagent · AD2602 |
| Supplier Choose… CENAME Littoral Sotramed Cameroun BioLab Afrique Douala Office Supplies P | select |  | Choose…; CENAME Littoral; Sotramed Cameroun; BioLab Afrique; Douala Office Supplies; PetroGaz Services; Littoral Medical Import |
| What was seen | textarea |  |  |

### Record inspection
Opened from: Store inspections › Record inspection. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Store Choose… Central store Medical store Cold room Laboratory store Theatre store | select |  | Choose…; Central store; Medical store; Cold room; Laboratory store; Theatre store |
| Inspection Choose… Housekeeping Pest control Temperature mapping | select |  | Choose…; Housekeeping; Pest control; Temperature mapping |
| Result Choose… Passed Action needed | select |  | Choose…; Passed; Action needed |
| What was seen and done | textarea |  |  |

### Prepare Count reconciliation
Opened from: Count reconciliation › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Prepare Issued vs received
Opened from: Issued vs received › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Prepare Controlled register
Opened from: Controlled register › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Count the cupboard
Opened from: Controlled register › Count the cupboard. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Figure | text |  |  |

### Prepare Batch trace
Opened from: Batch trace › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Pick REQ-0206
Opened from: My work › Picking queue 2 › Pick. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Examination gloves, medium (approved 150) | text |  |  |
| Batch for Examination gloves, medium (optional) Choose… First expiry first GL2601 · 31 Mar | select |  | Choose…; First expiry first; GL2601 · 31 Mar 2028 · A-02 · 400 |
| Syringe 5 mL (approved 60) | text |  |  |
| Batch for Syringe 5 mL (optional) Choose… First expiry first SY2605 · 31 Jan 2029 · A-02 · | select |  | Choose…; First expiry first; SY2605 · 31 Jan 2029 · A-02 · 1800 |
| Sodium chloride 0.9% 500 mL (approved 24) | text |  |  |
| Batch for Sodium chloride 0.9% 500 mL (optional) Choose… First expiry first NS2611 · 31 Ma | select |  | Choose…; First expiry first; NS2611 · 31 May 2028 · A-01 · 300 |
| Reason for not following first expiry (optional) | textarea |  |  |

### Inspect RET-0012
Opened from: My work › Return queue 1 › Inspect. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Result Choose… Restock Quarantine | select |  | Choose…; Restock; Quarantine |
| Condition seen | textarea |  |  |

### Accept TR-0031
Opened from: My work › Transfer queue 1 › Accept. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Received by Choose… Joel Mbarga Ngwa Terence Ebot Carine Mireille Ekane | select |  | Choose…; Joel Mbarga; Ngwa Terence; Ebot Carine; Mireille Ekane |
| Bin Choose… L-01 L-02 L-FR | select |  | Choose…; L-01; L-02; L-FR |

### Count SC-0019
Opened from: My work › Count and disposal queue 1 › Count. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Chlorine solution 5 L · CL2610 · bin D-01 | text |  |  |
| Remark (optional) | text |  |  |
| Yellow waste bag · - · bin D-01 | text |  |  |
| Remark (optional) | text |  |  |

### Approve DSP-0007
Opened from: Approval queue › Approve. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Note (optional) | textarea |  |  |

### Set par level
Opened from: Ward par levels › Set par. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Par level | text |  |  |

### New item
Opened from: Items › New item. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Item code | text |  |  |
| Name in English | text |  |  |
| Name in French | text |  |  |
| Category and subcategory Choose… Medicines › Injectables Medicines › Tablets and capsules  | select |  | Choose…; Medicines › Injectables; Medicines › Tablets and capsules; Medicines › Infusions; Medicines › Controlled medicines; Medical consumables › Syringes and needles; Medical consumables › Dressings; Medical consumables › Gloves and protection; Medical consumables › Catheters and tubes; Lab reagents › Haematology; Lab reagents › Biochemistry; Lab reagents › Rapid tests; Lab reagents › Collection tubes; Imaging supplies › Film and paper; Imaging supplies › Contrast media; Imaging supplies › Ultrasound supplies; Surgical and theatre › Sutures; Surgical and theatre › Drapes and gowns; Surgical and theatre › Instruments (single use); Linen › Bed linen; Linen › Patient gowns; Cleaning › Disinfectants; Cleaning › Detergents; Cleaning › Waste bags; Stationery › Paper and forms; Stationery › Printer supplies; Food › Dry goods; Food › Nutrition supplements; Fuel and gases › Medical gases; Fuel and gases › Generator fuel |
| Stock and issue unit | text |  |  |
| Purchase pack | text |  |  |
| Stock units in one purchase pack | text |  |  |
| Minimum | text |  |  |
| Reorder point | text |  |  |
| Maximum | text |  |  |
| Standard cost per unit, FCFA | text |  |  |
| Safety stock (optional) | text |  |  |
| Supplier lead time, days (optional) | text |  |  |
| Storage condition Choose… Room temperature Cool, dry Cold 2 to 8 °C Frozen -20 °C or colde | select |  | Choose…; Room temperature; Cool, dry; Cold 2 to 8 °C; Frozen -20 °C or colder; Locked cupboard; Flammable or gas area |
| Default store and bin Choose… Central store A-01 Central store A-02 Central store A-03 Cen | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Vital item (stock-out raises a critical alert) | checkbox |  |  |
| Hazardous | checkbox |  |  |
| Sterile | checkbox |  |  |
| Batch and expiry tracked | checkbox |  |  |
| Cold chain | checkbox |  |  |
| Controlled (witness needed) | checkbox |  |  |
| Equipment or asset | checkbox |  |  |

### Add bin
Opened from: Stores and bins › Add bin. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Store Choose… Central store Medical store Cold room Laboratory store Theatre store | select |  | Choose…; Central store; Medical store; Cold room; Laboratory store; Theatre store |
| Bin code | text |  |  |

### New kit
Opened from: Kits › New kit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Kit name | text |  |  |
| First item Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injection (MED-002) | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Malaria rapid test (LAB-001); Haematology diluent 20 L (LAB-002); EDTA tube 4 mL (LAB-003); Glucose reagent (LAB-004); X-ray film 35 x 43 (IMG-001); Ultrasound gel 250 mL (IMG-002); Suture, absorbable 2/0 (SUR-001); Sterile surgical gown (SUR-002); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Rice 25 kg (FOO-001); Therapeutic milk F-75 (FOO-002); Oxygen cylinder, 10 m3 (GAS-001); Diesel, generator (GAS-002); LED tube 18 W (MNT-001) |
| Quantity of first item | text |  |  |
| Second item Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injection (MED-002 | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Malaria rapid test (LAB-001); Haematology diluent 20 L (LAB-002); EDTA tube 4 mL (LAB-003); Glucose reagent (LAB-004); X-ray film 35 x 43 (IMG-001); Ultrasound gel 250 mL (IMG-002); Suture, absorbable 2/0 (SUR-001); Sterile surgical gown (SUR-002); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Rice 25 kg (FOO-001); Therapeutic milk F-75 (FOO-002); Oxygen cylinder, 10 m3 (GAS-001); Diesel, generator (GAS-002); LED tube 18 W (MNT-001) |
| Quantity of second item | text |  |  |

### Register supplier
Opened from: Suppliers › Register supplier. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Legal name | text |  |  |
| What they supply | text |  |  |
| Supplier category Choose… Medicines and pharmaceuticals Medical and surgical consumables L | select |  | Choose…; Medicines and pharmaceuticals; Medical and surgical consumables; Laboratory and imaging; General goods; Fuel and gases; Maintenance and equipment |
| Contact person | text |  |  |
| Telephone | text |  |  |
| Email (optional) | email |  |  |
| Address | text |  |  |
| Tax number (NIU) | text |  |  |
| Registration document valid until | date |  |  |

### Add supplier category
Opened from: Supplier categories › Add category. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Category name | text |  |  |
| Covers Medicines | checkbox |  |  |
| Covers Medical consumables | checkbox |  |  |
| Covers Lab reagents | checkbox |  |  |
| Covers Imaging supplies | checkbox |  |  |
| Covers Surgical and theatre | checkbox |  |  |
| Covers Linen | checkbox |  |  |
| Covers Cleaning | checkbox |  |  |
| Covers Stationery | checkbox |  |  |
| Covers Food | checkbox |  |  |
| Covers Fuel and gases | checkbox |  |  |
| Covers Maintenance spares | checkbox |  |  |
| Covers Equipment and assets | checkbox |  |  |
| Covers Blood bank supplies | checkbox |  |  |

### Approve ADJ-0044
Opened from: Adjustments › Approve. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Note (optional) | textarea |  |  |

### Reject ADJ-0044
Opened from: Adjustments › Reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Close month
Opened from: Period close › Close month. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Cut-off note | textarea |  |  |

### Prepare Three-way match
Opened from: Three-way match › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Prepare Ward consumption
Opened from: Ward consumption › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Prepare Supplier statements
Opened from: Supplier statements › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Enter statement total
Opened from: Supplier statements › Enter statement total. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Figure | text |  |  |

### Prepare Stock and accounts
Opened from: Stock and accounts › Prepare for sign-off. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| I have checked the figures | checkbox |  |  |

### Enter account balance
Opened from: Stock and accounts › Enter account balance. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Figure | text |  |  |

### Change rules
Opened from: Settings › Change rules. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Warn before expiry, days | text |  |  |
| Quotations needed | text |  |  |
| Invoice tolerance, percent | text |  |  |
| Director approves orders above, FCFA | text |  |  |
| Request needs approval | checkbox |  |  |
| Goods need inspection | checkbox |  |  |
| Count differences need a second person | checkbox |  |  |
| Head of department approves requests | checkbox |  |  |
| Minimum shelf life at receipt, days | text |  |  |
| Stock value method Choose… FIFO (cost of the batch issued, first expiry first) Weighted av | select |  | Choose…; FIFO (cost of the batch issued, first expiry first); Weighted average |

### Add category
Opened from: Settings › Add category. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Category | text |  |  |
| First subcategory | text |  |  |

### Add subcategory
Opened from: Settings › Add subcategory. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Category Choose… Medicines Medical consumables Lab reagents Imaging supplies Surgical and  | select |  | Choose…; Medicines; Medical consumables; Lab reagents; Imaging supplies; Surgical and theatre; Linen; Cleaning; Stationery; Food; Fuel and gases; Maintenance spares; Equipment and assets; Blood bank supplies |
| Subcategory | text |  |  |

### Add store
Opened from: Settings › Add store. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Store name | text |  |  |
| Keeper | text |  |  |
| First bin | text |  |  |

### Edit MED-002
Opened from: Settings › Edit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name in English | text |  |  |
| Name in French | text |  |  |
| Category and subcategory Choose… Medicines › Injectables Medicines › Tablets and capsules  | select |  | Choose…; Medicines › Injectables; Medicines › Tablets and capsules; Medicines › Infusions; Medicines › Controlled medicines; Medical consumables › Syringes and needles; Medical consumables › Dressings; Medical consumables › Gloves and protection; Medical consumables › Catheters and tubes; Lab reagents › Haematology; Lab reagents › Biochemistry; Lab reagents › Rapid tests; Lab reagents › Collection tubes; Imaging supplies › Film and paper; Imaging supplies › Contrast media; Imaging supplies › Ultrasound supplies; Surgical and theatre › Sutures; Surgical and theatre › Drapes and gowns; Surgical and theatre › Instruments (single use); Linen › Bed linen; Linen › Patient gowns; Cleaning › Disinfectants; Cleaning › Detergents; Cleaning › Waste bags; Stationery › Paper and forms; Stationery › Printer supplies; Food › Dry goods; Food › Nutrition supplements; Fuel and gases › Medical gases; Fuel and gases › Generator fuel |
| Stock and issue unit | text |  |  |
| Purchase pack | text |  |  |
| Stock units in one purchase pack | text |  |  |
| Minimum | text |  |  |
| Reorder point | text |  |  |
| Maximum | text |  |  |
| Standard cost per unit, FCFA | text |  |  |
| Safety stock (optional) | text |  |  |
| Supplier lead time, days (optional) | text |  |  |
| Storage condition Choose… Room temperature Cool, dry Cold 2 to 8 °C Frozen -20 °C or colde | select |  | Choose…; Room temperature; Cool, dry; Cold 2 to 8 °C; Frozen -20 °C or colder; Locked cupboard; Flammable or gas area |
| Default store and bin Choose… Central store A-01 Central store A-02 Central store A-03 Cen | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Vital item (stock-out raises a critical alert) | checkbox |  |  |
| Hazardous | checkbox |  |  |
| Sterile | checkbox |  |  |
| Batch and expiry tracked | checkbox |  |  |
| Cold chain | checkbox |  |  |
| Controlled (witness needed) | checkbox |  |  |
| Equipment or asset | checkbox |  |  |

### Approve REQ-0207
Opened from: My work › Take next approval › Approve. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| IV cannula 20 G (asked 100, store has 220) | text |  |  |
| Substitute for IV cannula 20 G (optional) Choose… Umbilical cord clamp | select |  | Choose…; Umbilical cord clamp |
| Sodium chloride 0.9% 500 mL (asked 48, store has 300) | text |  |  |
| Substitute for Sodium chloride 0.9% 500 mL (optional) Choose… | select |  | Choose… |
| Reason (optional, required if you reduce or substitute) | textarea |  |  |

### Reject REQ-0207
Opened from: My work › Take next approval › Reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason (the department sees it) | textarea |  |  |

### New disposal
Opened from: Approval queue › DSP-0007 › New disposal. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Batch (held or expired only) Choose… IV cannula 20 G · IV2509 · Central store A-03 · 40 | select |  | Choose…; IV cannula 20 G · IV2509 · Central store A-03 · 40 |
| Method Choose… Incineration Return to licensed handler Crushing and landfill | select |  | Choose…; Incineration; Return to licensed handler; Crushing and landfill |
| Reason Choose… Expired Damaged Recalled Failed inspection | select |  | Choose…; Expired; Damaged; Recalled; Failed inspection |

### Edit CON-004
Opened from: Approval queue › IV cannula 20 G › Edit item. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name in English | text |  |  |
| Name in French | text |  |  |
| Category and subcategory Choose… Medicines › Injectables Medicines › Tablets and capsules  | select |  | Choose…; Medicines › Injectables; Medicines › Tablets and capsules; Medicines › Infusions; Medicines › Controlled medicines; Medical consumables › Syringes and needles; Medical consumables › Dressings; Medical consumables › Gloves and protection; Medical consumables › Catheters and tubes; Lab reagents › Haematology; Lab reagents › Biochemistry; Lab reagents › Rapid tests; Lab reagents › Collection tubes; Imaging supplies › Film and paper; Imaging supplies › Contrast media; Imaging supplies › Ultrasound supplies; Surgical and theatre › Sutures; Surgical and theatre › Drapes and gowns; Surgical and theatre › Instruments (single use); Linen › Bed linen; Linen › Patient gowns; Cleaning › Disinfectants; Cleaning › Detergents; Cleaning › Waste bags; Stationery › Paper and forms; Stationery › Printer supplies; Food › Dry goods; Food › Nutrition supplements; Fuel and gases › Medical gases; Fuel and gases › Generator fuel |
| Stock and issue unit | text |  |  |
| Purchase pack | text |  |  |
| Stock units in one purchase pack | text |  |  |
| Minimum | text |  |  |
| Reorder point | text |  |  |
| Maximum | text |  |  |
| Standard cost per unit, FCFA | text |  |  |
| Safety stock (optional) | text |  |  |
| Supplier lead time, days (optional) | text |  |  |
| Storage condition Choose… Room temperature Cool, dry Cold 2 to 8 °C Frozen -20 °C or colde | select |  | Choose…; Room temperature; Cool, dry; Cold 2 to 8 °C; Frozen -20 °C or colder; Locked cupboard; Flammable or gas area |
| Default store and bin Choose… Central store A-01 Central store A-02 Central store A-03 Cen | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Vital item (stock-out raises a critical alert) | checkbox |  |  |
| Hazardous | checkbox |  |  |
| Sterile | checkbox |  |  |
| Batch and expiry tracked | checkbox |  |  |
| Cold chain | checkbox |  |  |
| Controlled (witness needed) | checkbox |  |  |
| Equipment or asset | checkbox |  |  |

### Edit MED-005
Opened from: Reorder › Insulin, soluble 10 mL › Edit item. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name in English | text |  |  |
| Name in French | text |  |  |
| Category and subcategory Choose… Medicines › Injectables Medicines › Tablets and capsules  | select |  | Choose…; Medicines › Injectables; Medicines › Tablets and capsules; Medicines › Infusions; Medicines › Controlled medicines; Medical consumables › Syringes and needles; Medical consumables › Dressings; Medical consumables › Gloves and protection; Medical consumables › Catheters and tubes; Lab reagents › Haematology; Lab reagents › Biochemistry; Lab reagents › Rapid tests; Lab reagents › Collection tubes; Imaging supplies › Film and paper; Imaging supplies › Contrast media; Imaging supplies › Ultrasound supplies; Surgical and theatre › Sutures; Surgical and theatre › Drapes and gowns; Surgical and theatre › Instruments (single use); Linen › Bed linen; Linen › Patient gowns; Cleaning › Disinfectants; Cleaning › Detergents; Cleaning › Waste bags; Stationery › Paper and forms; Stationery › Printer supplies; Food › Dry goods; Food › Nutrition supplements; Fuel and gases › Medical gases; Fuel and gases › Generator fuel |
| Stock and issue unit | text |  |  |
| Purchase pack | text |  |  |
| Stock units in one purchase pack | text |  |  |
| Minimum | text |  |  |
| Reorder point | text |  |  |
| Maximum | text |  |  |
| Standard cost per unit, FCFA | text |  |  |
| Safety stock (optional) | text |  |  |
| Supplier lead time, days (optional) | text |  |  |
| Storage condition Choose… Room temperature Cool, dry Cold 2 to 8 °C Frozen -20 °C or colde | select |  | Choose…; Room temperature; Cool, dry; Cold 2 to 8 °C; Frozen -20 °C or colder; Locked cupboard; Flammable or gas area |
| Default store and bin Choose… Central store A-01 Central store A-02 Central store A-03 Cen | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Vital item (stock-out raises a critical alert) | checkbox |  |  |
| Hazardous | checkbox |  |  |
| Sterile | checkbox |  |  |
| Batch and expiry tracked | checkbox |  |  |
| Cold chain | checkbox |  |  |
| Controlled (witness needed) | checkbox |  |  |
| Equipment or asset | checkbox |  |  |

### Edit CON-002
Opened from: Reorder › Examination gloves, medium › Edit item. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name in English | text |  |  |
| Name in French | text |  |  |
| Category and subcategory Choose… Medicines › Injectables Medicines › Tablets and capsules  | select |  | Choose…; Medicines › Injectables; Medicines › Tablets and capsules; Medicines › Infusions; Medicines › Controlled medicines; Medical consumables › Syringes and needles; Medical consumables › Dressings; Medical consumables › Gloves and protection; Medical consumables › Catheters and tubes; Lab reagents › Haematology; Lab reagents › Biochemistry; Lab reagents › Rapid tests; Lab reagents › Collection tubes; Imaging supplies › Film and paper; Imaging supplies › Contrast media; Imaging supplies › Ultrasound supplies; Surgical and theatre › Sutures; Surgical and theatre › Drapes and gowns; Surgical and theatre › Instruments (single use); Linen › Bed linen; Linen › Patient gowns; Cleaning › Disinfectants; Cleaning › Detergents; Cleaning › Waste bags; Stationery › Paper and forms; Stationery › Printer supplies; Food › Dry goods; Food › Nutrition supplements; Fuel and gases › Medical gases; Fuel and gases › Generator fuel |
| Stock and issue unit | text |  |  |
| Purchase pack | text |  |  |
| Stock units in one purchase pack | text |  |  |
| Minimum | text |  |  |
| Reorder point | text |  |  |
| Maximum | text |  |  |
| Standard cost per unit, FCFA | text |  |  |
| Safety stock (optional) | text |  |  |
| Supplier lead time, days (optional) | text |  |  |
| Storage condition Choose… Room temperature Cool, dry Cold 2 to 8 °C Frozen -20 °C or colde | select |  | Choose…; Room temperature; Cool, dry; Cold 2 to 8 °C; Frozen -20 °C or colder; Locked cupboard; Flammable or gas area |
| Default store and bin Choose… Central store A-01 Central store A-02 Central store A-03 Cen | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Vital item (stock-out raises a critical alert) | checkbox |  |  |
| Hazardous | checkbox |  |  |
| Sterile | checkbox |  |  |
| Batch and expiry tracked | checkbox |  |  |
| Cold chain | checkbox |  |  |
| Controlled (witness needed) | checkbox |  |  |
| Equipment or asset | checkbox |  |  |

### Edit IMG-002
Opened from: Reorder › Ultrasound gel 250 mL › Edit item. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Name in English | text |  |  |
| Name in French | text |  |  |
| Category and subcategory Choose… Medicines › Injectables Medicines › Tablets and capsules  | select |  | Choose…; Medicines › Injectables; Medicines › Tablets and capsules; Medicines › Infusions; Medicines › Controlled medicines; Medical consumables › Syringes and needles; Medical consumables › Dressings; Medical consumables › Gloves and protection; Medical consumables › Catheters and tubes; Lab reagents › Haematology; Lab reagents › Biochemistry; Lab reagents › Rapid tests; Lab reagents › Collection tubes; Imaging supplies › Film and paper; Imaging supplies › Contrast media; Imaging supplies › Ultrasound supplies; Surgical and theatre › Sutures; Surgical and theatre › Drapes and gowns; Surgical and theatre › Instruments (single use); Linen › Bed linen; Linen › Patient gowns; Cleaning › Disinfectants; Cleaning › Detergents; Cleaning › Waste bags; Stationery › Paper and forms; Stationery › Printer supplies; Food › Dry goods; Food › Nutrition supplements; Fuel and gases › Medical gases; Fuel and gases › Generator fuel |
| Stock and issue unit | text |  |  |
| Purchase pack | text |  |  |
| Stock units in one purchase pack | text |  |  |
| Minimum | text |  |  |
| Reorder point | text |  |  |
| Maximum | text |  |  |
| Standard cost per unit, FCFA | text |  |  |
| Safety stock (optional) | text |  |  |
| Supplier lead time, days (optional) | text |  |  |
| Storage condition Choose… Room temperature Cool, dry Cold 2 to 8 °C Frozen -20 °C or colde | select |  | Choose…; Room temperature; Cool, dry; Cold 2 to 8 °C; Frozen -20 °C or colder; Locked cupboard; Flammable or gas area |
| Default store and bin Choose… Central store A-01 Central store A-02 Central store A-03 Cen | select |  | Choose…; Central store A-01; Central store A-02; Central store A-03; Central store B-01; Central store B-02; Central store C-01; Central store C-02; Central store D-01; Medical store M-01; Medical store M-02; Medical store M-03; Medical store M-CTL; Cold room CR-1; Cold room CR-2; Laboratory store L-01; Laboratory store L-02; Laboratory store L-FR; Theatre store T-01; Theatre store T-02 |
| Vital item (stock-out raises a critical alert) | checkbox |  |  |
| Hazardous | checkbox |  |  |
| Sterile | checkbox |  |  |
| Batch and expiry tracked | checkbox |  |  |
| Cold chain | checkbox |  |  |
| Controlled (witness needed) | checkbox |  |  |
| Equipment or asset | checkbox |  |  |

### New purchase requisition
Opened from: Purchase requisitions › New requisition. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Item Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injection (MED-002) Amoxi | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Malaria rapid test (LAB-001); Haematology diluent 20 L (LAB-002); EDTA tube 4 mL (LAB-003); Glucose reagent (LAB-004); X-ray film 35 x 43 (IMG-001); Ultrasound gel 250 mL (IMG-002); Suture, absorbable 2/0 (SUR-001); Sterile surgical gown (SUR-002); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Rice 25 kg (FOO-001); Therapeutic milk F-75 (FOO-002); Oxygen cylinder, 10 m3 (GAS-001); Diesel, generator (GAS-002); LED tube 18 W (MNT-001) |
| Number of purchase packs | text |  |  |
| Estimated price per pack, FCFA | text |  |  |
| Second item (optional) Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injecti | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Malaria rapid test (LAB-001); Haematology diluent 20 L (LAB-002); EDTA tube 4 mL (LAB-003); Glucose reagent (LAB-004); X-ray film 35 x 43 (IMG-001); Ultrasound gel 250 mL (IMG-002); Suture, absorbable 2/0 (SUR-001); Sterile surgical gown (SUR-002); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Rice 25 kg (FOO-001); Therapeutic milk F-75 (FOO-002); Oxygen cylinder, 10 m3 (GAS-001); Diesel, generator (GAS-002); LED tube 18 W (MNT-001) |
| Packs of second item (optional) | text |  |  |
| Price per pack of second item (optional) | text |  |  |
| Reason | textarea |  |  |

### Supplier invoice: choose the order
Opened from: Invoice matching › Enter supplier invoice. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Purchase order Choose… PO-0087 · BioLab Afrique | select |  | Choose…; PO-0087 · BioLab Afrique |

### Add quotation
Opened from: My work › Take next purchase › Add quotation. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Supplier Choose… CENAME Littoral Sotramed Cameroun BioLab Afrique Douala Office Supplies | select |  | Choose…; CENAME Littoral; Sotramed Cameroun; BioLab Afrique; Douala Office Supplies |
| Total price, FCFA | text |  |  |
| Delivery days | text |  |  |
| I have no personal interest in this supplier | checkbox |  |  |

### Choose Douala Office Supplies
Opened from: My work › Take next purchase › Choose. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason for this choice | textarea |  |  |
| Payment terms Choose… 30 days after delivery On delivery 60 days after delivery | select |  | Choose…; 30 days after delivery; On delivery; 60 days after delivery |
| Tax, percent | text |  |  |

### Match SI-4410
Opened from: My work › Invoice queue 1 › Match. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Note (optional) | textarea |  |  |

### New contract
Opened from: Suppliers › Contracts: all suppliers › New contract. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Supplier Choose… CENAME Littoral Sotramed Cameroun BioLab Afrique Douala Office Supplies | select |  | Choose…; CENAME Littoral; Sotramed Cameroun; BioLab Afrique; Douala Office Supplies |
| What it covers | text |  |  |
| From | date |  |  |
| To | date |  |  |
| Value, FCFA | text |  |  |

### Suspend CENAME Littoral
Opened from: Reports › CENAME Littoral › Request suspension. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Edit CENAME Littoral
Opened from: Reports › CENAME Littoral › Edit details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What they supply | text |  |  |
| Supplier category Choose… Medicines and pharmaceuticals Medical and surgical consumables L | select |  | Choose…; Medicines and pharmaceuticals; Medical and surgical consumables; Laboratory and imaging; General goods; Fuel and gases; Maintenance and equipment |
| Contact person | text |  |  |
| Telephone | text |  |  |
| Email (optional) | email |  |  |
| Address | text |  |  |
| Tax number (NIU) | text |  |  |

### Add or renew document
Opened from: Reports › CENAME Littoral › Add or renew document. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Document Choose… Business registration Tax clearance Product authorisation Quality certifi | select |  | Choose…; Business registration; Tax clearance; Product authorisation; Quality certificate |
| Valid until | date |  |  |

### Suspend Sotramed Cameroun
Opened from: Reports › Sotramed Cameroun › Request suspension. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Edit Sotramed Cameroun
Opened from: Reports › Sotramed Cameroun › Edit details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What they supply | text |  |  |
| Supplier category Choose… Medicines and pharmaceuticals Medical and surgical consumables L | select |  | Choose…; Medicines and pharmaceuticals; Medical and surgical consumables; Laboratory and imaging; General goods; Fuel and gases; Maintenance and equipment |
| Contact person | text |  |  |
| Telephone | text |  |  |
| Email (optional) | email |  |  |
| Address | text |  |  |
| Tax number (NIU) | text |  |  |

### Suspend BioLab Afrique
Opened from: Reports › BioLab Afrique › Request suspension. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Edit BioLab Afrique
Opened from: Reports › BioLab Afrique › Edit details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What they supply | text |  |  |
| Supplier category Choose… Medicines and pharmaceuticals Medical and surgical consumables L | select |  | Choose…; Medicines and pharmaceuticals; Medical and surgical consumables; Laboratory and imaging; General goods; Fuel and gases; Maintenance and equipment |
| Contact person | text |  |  |
| Telephone | text |  |  |
| Email (optional) | email |  |  |
| Address | text |  |  |
| Tax number (NIU) | text |  |  |

### Suspend Douala Office Supplies
Opened from: My work › Take next purchase › Douala Office Supplies › Request suspension. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Edit Douala Office Supplies
Opened from: My work › Take next purchase › Douala Office Supplies › Edit details. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| What they supply | text |  |  |
| Supplier category Choose… Medicines and pharmaceuticals Medical and surgical consumables L | select |  | Choose…; Medicines and pharmaceuticals; Medical and surgical consumables; Laboratory and imaging; General goods; Fuel and gases; Maintenance and equipment |
| Contact person | text |  |  |
| Telephone | text |  |  |
| Email (optional) | email |  |  |
| Address | text |  |  |
| Tax number (NIU) | text |  |  |

### Cancel PO-0089
Opened from: Budgets › Medicines › PO-0089 › Cancel order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Add item
Opened from: New request › Add item. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Item Choose… Paracetamol 1 g injection (MED-001) Ceftriaxone 1 g injection (MED-002) Amoxi | select |  | Choose…; Paracetamol 1 g injection (MED-001); Ceftriaxone 1 g injection (MED-002); Amoxicillin 500 mg capsule (MED-003); Sodium chloride 0.9% 500 mL (MED-004); Insulin, soluble 10 mL (MED-005); Morphine 10 mg ampoule (MED-006); Syringe 5 mL (CON-001); Examination gloves, medium (CON-002); Gauze compress 10 x 10 (CON-003); IV cannula 20 G (CON-004); Bed sheet, single (LIN-001); Patient gown (LIN-002); Chlorine solution 5 L (CLN-001); Yellow waste bag (CLN-002); A4 paper (STA-001); Label roll, thermal (STA-002); Oxytocin 10 IU ampoule (MED-007); Umbilical cord clamp (CON-005); Printer toner (STA-003); Staff file folders (ITM-103); Badge holders and lanyards (ITM-105); Laminating pouches A6 (ITM-106); Sterile gloves, size 7.5 (ITM-201); Suture kit (ITM-203) |
| Quantity (in the item's unit) | text |  |  |

### Add a kit
Opened from: New request › Add a kit. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Kit Choose… Dressing kit Delivery kit Minor surgery tray | select |  | Choose…; Dressing kit; Delivery kit; Minor surgery tray |
| How many kits | text |  |  |

### Return stock
Opened from: Returns › Return stock. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Item and batch received Choose… Sodium chloride 0.9% 500 mL · NS2611 Syringe 5 mL · SY2605 | select |  | Choose…; Sodium chloride 0.9% 500 mL · NS2611; Syringe 5 mL · SY2605; Examination gloves, medium · GL2601; Gauze compress 10 x 10 · GZ2602; Bed sheet, single · No batch |
| Quantity | text |  |  |
| Reason Choose… Not needed Wrong item Damaged Near expiry Recall | select |  | Choose…; Not needed; Wrong item; Damaged; Near expiry; Recall |

### Send request
Opened from: My work › New request › Send request. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Needed by | date |  |  |
| Reason | textarea |  |  |
| Urgent (shown first to the store) | checkbox |  |  |

### Save draft
Opened from: My work › New request › Save as draft. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Needed by | date |  |  |
| Reason | textarea |  |  |
| Urgent (shown first to the store) | checkbox |  |  |

### Set budget
Opened from: Budgets › Set budget. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Category Choose… Medicines Medical consumables Lab reagents Imaging supplies Surgical and  | select |  | Choose…; Medicines; Medical consumables; Lab reagents; Imaging supplies; Surgical and theatre; Linen; Cleaning; Stationery; Food; Fuel and gases; Maintenance spares; Equipment and assets; Blood bank supplies |
| Budget, FCFA | text |  |  |
| Reason | textarea |  |  |

### Approve PO-0089
Opened from: Approval queue › PO-0089 › Approve order. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Note (optional) | textarea |  |  |

### Reject PO-0089
Opened from: Approval queue › PO-0089 › Reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

### Approve PR-0053
Opened from: My work › Sign-off queue 0 › Take next approval › Approve. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Note (optional) | textarea |  |  |

### Reject PR-0053
Opened from: My work › Sign-off queue 0 › Take next approval › Reject. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Reason | textarea |  |  |

## Documents, previews and other dialogs

- HÔPITAL PADRE PIO (from Ward par levels › Stock card): Print, Export CSV, Close
- Finance posting, December 2026 (from Stock ledger › Finance posting preview): Close

## Items drawn

5 roles, 118 screens, 76 forms, 2 documents and dialogs.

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
- [ ] Scan
- [ ] Request queue
- [ ] Picking queue
- [ ] Issue notes
- [ ] Ward par levels
- [ ] Transfers
- [ ] Returns
- [ ] Loans and consignment
- [ ] Items
- [ ] Batches and expiry
- [ ] Stores and bins
- [ ] Cold chain
- [ ] Kits
- [ ] Receiving queue
- [ ] Suppliers
- [ ] Donations
- [ ] Stock counts
- [ ] Adjustments
- [ ] Recall and quarantine
- [ ] Disposal
- [ ] Quality complaints
- [ ] Store inspections
- [ ] Count reconciliation
- [ ] Issued vs received
- [ ] Controlled register
- [ ] Batch trace
- [ ] Reports
- [ ] Help
- [ ] My work › REQ-#
- [ ] My work › Request queue
- [ ] My work › Receiving queue
- [ ] My work › Items
- [ ] My work › Batches and expiry
- [ ] My work › My work › Picking queue #
- [ ] My work › My work › Receiving queue #
- [ ] My work › My work › Return queue #
- [ ] My work › My work › Transfer queue #
- [ ] My work › My work › Count and disposal queue #
- [ ] Approval queue
- [ ] Reorder
- [ ] Purchase requisitions
- [ ] Purchase orders
- [ ] Supplier categories
- [ ] Stock ledger
- [ ] Period close
- [ ] Three-way match
- [ ] Ward consumption
- [ ] Supplier statements
- [ ] Stock and accounts
- [ ] Settings
- [ ] My work › Approval queue
- [ ] My work › Reports
- [ ] My work › My work › Inspection queue #
- [ ] Request queue › REQ-#
- [ ] Approval queue › Disposal
- [ ] Approval queue › IV cannula #G
- [ ] Reorder › Ceftriaxone #g injection
- [ ] Reorder › Ultrasound gel #mL
- [ ] Purchase requisitions › Purchase requisitions
- [ ] Quotations
- [ ] Invoice matching
- [ ] Budgets
- [ ] My work › Comparison for PR-#
- [ ] My work › Purchase orders
- [ ] My work › Budgets
- [ ] My work › My work › Quotation queue #
- [ ] My work › My work › Order queue #
- [ ] My work › My work › Delivery queue #
- [ ] My work › My work › Invoice queue #
- [ ] Quotations › Quotations
- [ ] Invoice matching › Invoice matching
- [ ] Suppliers › Contracts
- [ ] Budgets › Category budget Medicines
- [ ] Budgets › Category budget Imaging supplies
- [ ] Reports › CENAME Littoral
- [ ] Reports › Sotramed Cameroun
- [ ] My work › Douala Office Supplies
- [ ] My work › PR-#
- [ ] My work › Invoice matching
- [ ] My work › Reorder
- [ ] My work › My work › Quotation queue #› Buying queue #
- [ ] My work › Batches and expiry (2)
- [ ] My work › PO-#
- [ ] My work › Supplier invoice SI-#
- [ ] Reorder › Reorder
- [ ] Suppliers › Contracts (2)
- [ ] Budgets › PO-#
- [ ] Budgets › PO-# (2)
- [ ] New request
- [ ] My requests
- [ ] Deliveries to confirm
- [ ] My work › New request
- [ ] My work › Ward par levels
- [ ] My work › My work › Top-up queue #
- [ ] New request › New request
- [ ] My requests › New request
- [ ] My requests › My requests
- [ ] Ward par levels › New request
- [ ] My work › My requests
- [ ] My work › My work › Top-up queue #› Request queue #
- [ ] My work › My work › Top-up queue #› Delivery queue #
- [ ] Audit trail
- [ ] My work › Stock ledger
- [ ] My work › My work › Sign-off queue #
- [ ] Approval queue › PO-#
- [ ] Approval queue › CENAME Littoral
- [ ] My work › My work › Sign-off queue #› Approval queue #
- [ ] Approval queue › CENAME Littoral (2)
- [ ] Approval queue › Insulin, soluble #mL
- [ ] Approval queue › CENAME Littoral (3)
- [ ] Approval queue › CENAME Littoral (4)
- [ ] Approval queue › CENAME Littoral (5)
- [ ] Approval queue › CENAME Littoral (6)
- [ ] Approval queue › CENAME Littoral (7)
- [ ] Approval queue › CENAME Littoral (8)
- [ ] Approval queue › CENAME Littoral (9)
- [ ] My work › Sterile surgical gown

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] Find
- [ ] Scan
- [ ] Urgent or after-hours issue
- [ ] New transfer
- [ ] New loan or consignment
- [ ] Record temperature
- [ ] Receive goods: PO-0088
- [ ] Receive donation
- [ ] Plan a count
- [ ] New adjustment
- [ ] Start a recall
- [ ] Report a suspect product
- [ ] Record inspection
- [ ] Prepare Count reconciliation
- [ ] Prepare Issued vs received
- [ ] Prepare Controlled register
- [ ] Count the cupboard
- [ ] Prepare Batch trace
- [ ] Pick REQ-0206
- [ ] Inspect RET-0012
- [ ] Accept TR-0031
- [ ] Count SC-0019
- [ ] Approve DSP-0007
- [ ] Set par level
- [ ] New item
- [ ] Add bin
- [ ] New kit
- [ ] Register supplier
- [ ] Add supplier category
- [ ] Approve ADJ-0044
- [ ] Reject ADJ-0044
- [ ] Close month
- [ ] Prepare Three-way match
- [ ] Prepare Ward consumption
- [ ] Prepare Supplier statements
- [ ] Enter statement total
- [ ] Prepare Stock and accounts
- [ ] Enter account balance
- [ ] Change rules
- [ ] Add category
- [ ] Add subcategory
- [ ] Add store
- [ ] Edit MED-002
- [ ] Approve REQ-0207
- [ ] Reject REQ-0207
- [ ] New disposal
- [ ] Edit CON-004
- [ ] Edit MED-005
- [ ] Edit CON-002
- [ ] Edit IMG-002
- [ ] New purchase requisition
- [ ] Supplier invoice: choose the order
- [ ] Add quotation
- [ ] Choose Douala Office Supplies
- [ ] Match SI-4410
- [ ] New contract
- [ ] Suspend CENAME Littoral
- [ ] Edit CENAME Littoral
- [ ] Add or renew document
- [ ] Suspend Sotramed Cameroun
- [ ] Edit Sotramed Cameroun
- [ ] Suspend BioLab Afrique
- [ ] Edit BioLab Afrique
- [ ] Suspend Douala Office Supplies
- [ ] Edit Douala Office Supplies
- [ ] Cancel PO-0089
- [ ] Add item
- [ ] Add a kit
- [ ] Return stock
- [ ] Send request
- [ ] Save draft
- [ ] Set budget
- [ ] Approve PO-0089
- [ ] Reject PO-0089
- [ ] Approve PR-0053
- [ ] Reject PR-0053

### Documents and dialogs
- [ ] HÔPITAL PADRE PIO
- [ ] Finance posting, December 2026

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
