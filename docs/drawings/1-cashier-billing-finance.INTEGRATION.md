# Integrator pack: 1-cashier-billing-finance

Source of truth: `1-cashier-billing-finance.html`. Open it, choose a role bottom left, and copy what you see. Read `INTEGRATOR-GUIDE.md` first.

## Copy these

- Styling: `1-cashier-billing-finance.theme.css` (tokens, layout, components, phone rules).
- Fonts and icon fonts: https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.19.0/dist/tabler-icons.min.css, https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap
- Icons: `1-cashier-billing-finance.icons.svg` (the inline SVGs, copy the paths)
- Forms: the field tables below, in this order, with these words.

Tabler icon names used: address-book, alert-triangle, archive, arrow-back-up, arrow-left, arrow-right, arrow-up, arrows-exchange, arrows-sort, baby-carriage, bandage, beach, bed, bell, book, briefcase, building-bank, building-community, building-hospital, calculator, calendar, calendar-dollar, calendar-time, camera, cash, cash-register, certificate, chart-bar, check, checks, chevron-down, chevron-left, chevron-right, circle-check, clock, clock-check, clock-dollar, coins, copy, cut, device-mobile, discount, dots, download, edit, eye, file-certificate, file-check, file-invoice, file-text, files, flag, flask, folder-plus, folders, heart-handshake, help-circle, history, home, hourglass, id-badge-2, info-circle, language, list-check, list-details, lock, lock-open, logout, message-report, mood-empty, pencil, pig-money, pill, player-play-filled, plus, point, printer, progress-check, qrcode, radioactive, receipt, school, search, send, settings, shield-check, shield-lock, shield-plus, stethoscope, tags, trending-up, urgent, user, user-circle, user-shield, users, wallet, x

## Roles and menus

| Role | Menu, in order |
|---|---|
| Cashier | My work, Cashier desk, Receipts & refunds, My shift, Check a document, Price list, Reports, Help |
| Billing officer | My work, Patient accounts, Charges, Invoices, Price list, Cover & permission, Claims, Insurers & rules, Reports, Help |
| Finance manager | My work, Approvals, Cover & permission, My shift, Receipts & refunds, Price list, Invoices, Claims, Insurers & rules, Ledger, Expenses, Bank reconciliation, Reports, Billing setup, Help |

## Screens

### My work
- Heading: My work
- Roles: Cashier, Billing officer, Finance manager
- Sections: Quick actions · Next to pay · My shift · Alerts · Latest receipts · To collect, by category · Claims needing action · To do today · Claims by state · Balance owed · Waiting for your decision · Closing the day · Money received, last 7 days · Money held
- Table columns: Patient · Bill · Balance · Receipt · How · Amount · State · Claim · Request · Asked by
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Take next payment · Find payment · Resume payment · Waiting to pay 8 1 emergency · Received today 5 000 FCFA 1 receipts · To collect 84 900 FCFA from 8 patients · Waiting for supervisor 0 my requests · Take a payment · My shift · Reprint or refund · Check a price · Print a report · View all · Take payment · Open my shift · 1 emergency patient waiting Treat first, pay after · Your shift is closed Open it before taking cash · Attend next claim · Find account · Resume claim · Charges to post 1 from departments · Draft invoices 1 need a second person · With insurers 14 800 FCFA waiting for answer · Denied claims 1 revise or appeal · Post charges 1 waiting · Issue invoices 1 drafts · Disputes 1 open · Permissions 2 open · Decide next request · Find document · Resume reconciliation · Waiting approval 1 discounts, refunds, credit · Still owed 94 900 FCFA by patients · Bills to pay 304 500 FCFA 1 overdue · Cashier shifts None waiting · Bank reconciliation 1 open · Overdue bills 1 bills · Price changes 1 to approve
- Status labels: Emergency · Paid · Draft · Validated · Submitted · Adjudicated

### Cashier desk
- Heading: Cashier desk
- Roles: Cashier
- Sections: Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · From · Bill by category · Balance · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Patient · From · Balance · Mark seen · Bill and settle · Direct payment (not built yet)
- Status labels: Emergency

### Receipts & refunds
- Heading: Receipts & refunds
- Roles: Cashier, Finance manager
- Sections: By way of paying · By category
- Table columns: Receipt · Patient · Category · How · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Receipt · Patient · How · Amount
- Status labels: Paid

### My shift
- Heading: My shift
- Roles: Cashier, Finance manager
- Sections: Earlier shifts · Reports and reprints · Expected against counted · Differences
- Table columns: Shift · Cashier · Opened · Closed · Expected · Counted · State · Closed by · Difference
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open shift · Daily cash report · Reprint
- Status labels: Closed

### Check a document
- Heading: Check a document
- Roles: Cashier
- Sections: Is this receipt or invoice real? · Recent documents
- Table columns: Document · Result · Copy · Fingerprint (SHA-256)
- Inline fields: Search patient · Number on the document, or scan its QR code
- Buttons: Lock screen · EN · My profile · Cancel · Check · Use camera or QR picture
- Status labels: Active · Disputed · Cancelled · Rejected

### Price list
- Heading: Price list
- Roles: Cashier, Billing officer, Finance manager
- Sections: Items by category · Price state
- Table columns: Code · Item · Unit · Price · Insurance · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Print list · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Other · Code · Item · Price · State · Previous · Next · New item
- Status labels: Active

### Reports
- Heading: Reports
- Roles: Cashier, Billing officer, Finance manager
- Tabs: Today · By way of paying · By service · Refunds & cancellations · Money owed · Insurance · Not invoiced
- Sections: Documents to preview and print · Issued documents and reprints · Charts and figures · Money received, last 7 days · By hour, today · By service · By department · Share · Top items
- Table columns: Code · Document · Paper · In platform · Number · Kind · Patient · Copies
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export to Excel · Print · Preview · Reprint · Today · By way of paying · By service · Refunds & cancellations · Money owed · Insurance · Not invoiced
- Status labels: Yes · To build

### Help
- Heading: Help
- Roles: Cashier, Billing officer, Finance manager
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile

### My work › Cashier desk
- Heading: Cashier desk
- Roles: Cashier
- Sections: Take payment · Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · From · Bill by category · Balance · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Paying for Choose Everything Consultation Pharmacy · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Amount (part payment allowed) · Cash received
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Patient · From · Balance · Bill and settle · Direct payment (not built yet)
- Status labels: Emergency

### My work › Cashier desk (2)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · From · Bill by category · Balance · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Patient · From · Balance · Bill and settle · Direct payment (not built yet)
- Status labels: Emergency

### My work › Reports
- Heading: Reports
- Roles: Cashier
- Tabs: Today · By way of paying · By service · Refunds & cancellations
- Sections: Documents to preview and print · Issued documents and reprints · Charts and figures · By reason
- Table columns: Code · Document · Paper · In platform · Number · Kind · Patient · Copies
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export to Excel · Print · Preview · Reprint · Today · By way of paying · By service · Refunds & cancellations
- Status labels: Yes · To build · Waiting

### My work › Receipts & refunds
- Heading: Receipts & refunds
- Roles: Cashier
- Sections: By way of paying · By category
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity

### My work › My shift
- Heading: My shift
- Roles: Cashier, Finance manager
- Sections: Earlier shifts · Reports and reprints · Expected against counted · Differences
- Table columns: Shift · Cashier · Opened · Closed · Expected · Counted · State · Closed by · Difference
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open shift · Daily cash report · Reprint
- Status labels: Closed

### My work › Price list
- Heading: Price list
- Roles: Cashier, Finance manager
- Sections: Items by category · Price state
- Table columns: Code · Item · Unit · Price · Insurance · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Print list · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Other · Code · Item · Price · State · Previous · Next · New item
- Status labels: Active

### Cashier desk › My shift
- Heading: My shift
- Roles: Cashier
- Sections: Earlier shifts · Reports and reprints · Expected against counted · Differences
- Table columns: Shift · Cashier · Opened · Closed · Expected · Counted · State · Closed by · Difference
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open shift · Daily cash report · Reprint
- Status labels: Closed

### Cashier desk › Cashier desk
- Heading: Cashier desk
- Roles: Cashier
- Sections: Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Bill and settle · Direct payment (not built yet)

### Cashier desk › Cashier desk (2)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Discharge clearance · Other payment · Direct payment (no invoice) · To collect, by category · Who is waiting
- Table columns: Patient · From · Bill by category · Balance · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Patient · Common charge Choose Consultation 5 000 Card 2 000 Dressing  · Category Choose Consultation Laboratory Imaging Pharmacy Pro · Description · Currency Choose XAF · Amount · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Cash received · Reference
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Patient · From · Balance · Bill and settle · Direct payment (not built yet) · Cancel · Record payment
- Status labels: Emergency

### Receipts & refunds › Receipts & refunds
- Heading: Receipts & refunds
- Roles: Cashier
- Sections: By way of paying · By category
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity

### My shift › My shift
- Heading: My shift
- Roles: Cashier
- Sections: Open a shift · Earlier shifts · Reports and reprints · Expected against counted · Differences
- Table columns: Shift · Cashier · Opened · Closed · Expected · Counted · State · Closed by · Difference
- Inline fields: Search patient · Currency Choose XAF · Cash in the drawer at the start · Search this list
- Buttons: Lock screen · EN · My profile · Open shift · Cancel · Daily cash report · Reprint
- Status labels: Closed

### My shift › My shift (2)
- Heading: My shift
- Roles: Cashier
- Sections: Earlier shifts · Reports and reprints · Daily cash report for a period · Expected against counted · Differences
- Table columns: Shift · Cashier · Opened · Closed · Expected · Counted · State · Closed by · Difference
- Inline fields: Search patient · Search this list · From · Until
- Buttons: Lock screen · EN · My profile · Open shift · Daily cash report · Cancel · Print · Reprint
- Status labels: Closed

### My work › Cashier desk (3)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Take payment · Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Paying for Choose Everything Consultation Pharmacy · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Amount (part payment allowed) · Cash received
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Bill and settle · Direct payment (not built yet)

### My work › Cashier desk (4)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Discharge clearance · Other payment · Direct payment (no invoice) · To collect, by category · Who is waiting
- Table columns: Patient · From · Bill by category · Balance · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Patient · Common charge Choose Consultation 5 000 Card 2 000 Dressing  · Category Choose Consultation Laboratory Imaging Pharmacy Pro · Description · Currency Choose XAF · Amount · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Cash received · Reference
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Patient · From · Balance · Bill and settle · Direct payment (not built yet) · Cancel · Record payment
- Status labels: Emergency

### My work › Receipts & refunds (2)
- Heading: Receipts & refunds
- Roles: Cashier, Finance manager
- Sections: By way of paying · By category
- Table columns: Receipt · Patient · Category · How · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Receipt · Patient · How · Amount
- Status labels: Paid

### Cashier desk › Cashier desk (3)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Discharge clearance · Other payment · Direct payment (no invoice) · To collect, by category · Who is waiting
- Table columns: Patient · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Patient · Common charge Choose Consultation 5 000 Card 2 000 Dressing  · Category Choose Consultation Laboratory Imaging Pharmacy Pro · Description · Currency Choose XAF · Amount · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Cash received · Reference
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Bill and settle · Direct payment (not built yet) · Cancel · Record payment

### Cashier desk › Cashier desk (4)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Take payment · Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · From · Bill by category · Balance · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Paying for Choose Everything Laboratory Pharmacy Ward · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Amount (part payment allowed) · Cash received
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Patient · From · Balance · Bill and settle · Direct payment (not built yet)
- Status labels: Emergency

### Cashier desk › Cashier desk (5)
- Heading: Cashier desk
- Roles: Cashier
- Sections: Take payment · Discharge clearance · Other payment · To collect, by category · Who is waiting
- Table columns: Patient · Ward and bed · Not yet billed (4181) · Billed, due (4111) · Outstanding
- Inline fields: Search patient · Search this list · Paying for Choose Everything Laboratory Pharmacy Ward · Way to pay Choose Cash MTN Mobile Money Orange Money Card Ba · Amount (part payment allowed) · Cash received
- Buttons: Lock screen · EN · My profile · My shift · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Emergency · Bill and settle · Direct payment (not built yet)

### Patient accounts
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State · Not yet billed · Billed due · Cleared
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Post +1 bed day · Credit or exemption · Verify funds
- Status labels: Open · Waiting

### Charges
- Heading: Charges
- Roles: Billing officer
- Sections: Not yet invoiced · Could not be priced · Charges by department · Charges by state
- Table columns: Patient · Item · Department · Qty · Amount · State · Account · Service · Reason
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Captured · Posted · Reversed · Patient · Item · Department · Amount · Previous · Next
- Status labels: Posted · Captured

### Invoices
- Heading: Invoices
- Roles: Billing officer, Finance manager
- Sections: Invoiced, by state · By payer
- Table columns: Invoice · Patient · Billed to · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Draft · Issued · Disputed · Paid · Cancelled · Invoice · Patient · Amount
- Status labels: Draft · Issued · Disputed · Paid

### Cover & permission
- Heading: Cover & permission
- Roles: Billing officer, Finance manager
- Tabs: Patient cover · Prior permission
- Sections: Eligibility history · Patients covered, by insurer · Cover state
- Table columns: Patient · Insurer · Card · Pays · Valid to · Eligibility · State · Checked · Answer · Reference
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register cover · Patient cover · Prior permission · All · CNPS · Activa · Chanas · Zenithe · Patient · Insurer · Valid to
- Status labels: Not checked · Recorded · Eligible · Active · Not eligible · Ended · Inconclusive

### Claims
- Heading: Claims
- Roles: Billing officer, Finance manager
- Sections: Claims by state · Claims by insurer
- Table columns: Claim · Patient · Insurer · Diagnosis · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New claim · All · Draft · Validated · Submitted · Adjudicated · Appealed · Settled · Cancelled · Claim · Patient · Insurer · Amount · State
- Status labels: Draft · Validated · Submitted · Adjudicated · Settled

### Insurers & rules
- Heading: Insurers & rules
- Roles: Billing officer, Finance manager
- Sections: Rules by insurer · Share each insurer pays · Days allowed to claim
- Table columns: Insurer · Pays · Permission needed for · Days to claim · State · Rule · System · Code · Description
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New insurer · All · Active · Proposed · Ended · Retire · Add rule
- Status labels: Active · Proposed · Retired

### My work › Claims
- Heading: Claims
- Roles: Billing officer
- Sections: Claims by state · Claims by insurer
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New claim · All · Draft · Validated · Submitted · Adjudicated · Appealed · Settled · Cancelled
- Status labels: Draft · Validated

### My work › Patient accounts
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds
- Status labels: Open

### My work › Charges
- Heading: Charges
- Roles: Billing officer
- Sections: Not yet invoiced · Could not be priced · Charges by department · Charges by state
- Table columns: Patient · Account · Amount · Service · Reason
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Captured · Posted · Reversed

### My work › Invoices
- Heading: Invoices
- Roles: Billing officer
- Sections: Invoiced, by state · By payer
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Draft · Issued · Disputed · Paid · Cancelled

### My work › Cover & permission
- Heading: Cover & permission
- Roles: Billing officer
- Tabs: Patient cover · Prior permission
- Sections: Requests by state · Amount asked, by insurer
- Table columns: Request · Patient · Insurer · Service · Cost · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New request · Patient cover · Prior permission · All · Draft · Submitted · Approved · Denied
- Status labels: Submitted · Draft

### Patient accounts › Patient accounts
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Open an account · Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Patient name or number · Kind Choose Outpatient Inpatient Emergency · Visit · Triage case or manual reference · Currency Choose XAF · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · Cancel · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds
- Status labels: Open

### Patient accounts › Patient accounts (2)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Charge today's ward days · Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Charge all inpatients for 4 December · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · Cancel · Charge bed days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds
- Status labels: Open

### Patient accounts › Patient accounts (3)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds
- Status labels: Open

### Patient accounts › Patient accounts (4)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Credit or exemption for routine clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Search this list · Account Choose AC-1040 Marie Tabi AC-1041 Paul Nkem AC-1042  · Type Choose Credit Exemption · Limit · Basis · Valid until
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds · Cancel · Send for approval
- Status labels: Open

### Patient accounts › Patient accounts (5)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Verify receipt of funds · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Search this list · Account Choose AC-1040 Marie Tabi AC-1041 Paul Nkem AC-1042  · Evidence reference · Triage case to link
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds · Cancel · Confirm funds received
- Status labels: Open

### Charges › Charges
- Heading: Charges
- Roles: Billing officer
- Sections: Not yet invoiced · Could not be priced · Charges by department · Charges by state
- Table columns: Patient · Account · Amount · Service · Reason
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Captured · Posted · Reversed

### Invoices › Invoices
- Heading: Invoices
- Roles: Billing officer
- Sections: Invoiced, by state · By payer
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Draft · Issued · Disputed · Paid · Cancelled

### Price list › Price list
- Heading: Price list
- Roles: Billing officer
- Sections: New item · Items by category · Price state
- Table columns: Code · Item · Unit · Price · Insurance · State
- Inline fields: Search patient · Name · Category Choose Consultation Laboratory Imaging Pharmacy Pro · Price · Unit Choose each per day per unit · Search this list
- Buttons: Lock screen · EN · My profile · New item · Cancel · Send for approval · Print list · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Other · Code · Item · Price · State · Previous · Next
- Status labels: Active

### Cover & permission › Cover & permission
- Heading: Cover & permission
- Roles: Billing officer
- Tabs: Patient cover · Prior permission
- Sections: Requests by state · Amount asked, by insurer
- Table columns: Request · Patient · Insurer · Service · Cost · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New request · Patient cover · Prior permission · All · Draft · Submitted · Approved · Denied
- Status labels: Submitted · Draft

### Claims › Claims
- Heading: Claims
- Roles: Billing officer
- Sections: New claim · Claims by state · Claims by insurer
- Inline fields: Search patient · Account with cover Choose AC-1045 Sarah Kede · Search this list
- Buttons: Lock screen · EN · My profile · New claim · Cancel · Create draft · All · Draft · Validated · Submitted · Adjudicated · Appealed · Settled · Cancelled

### Claims › Claims (2)
- Heading: Claims
- Roles: Billing officer
- Sections: Claims by state · Claims by insurer
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New claim · All · Draft · Validated · Submitted · Adjudicated · Appealed · Settled · Cancelled

### Insurers & rules › Insurers & rules
- Heading: Insurers & rules
- Roles: Billing officer
- Sections: New insurer · Rules by insurer · Share each insurer pays · Days allowed to claim
- Table columns: Insurer · Rule · System · Code · Description · State
- Inline fields: Search patient · Name · Code · Pays (%) · Days to send a claim · Search this list
- Buttons: Lock screen · EN · My profile · New insurer · Cancel · Send for approval · All · Active · Proposed · Ended · Retire · Add rule
- Status labels: Retired · Active

### Insurers & rules › Insurers & rules (2)
- Heading: Insurers & rules
- Roles: Billing officer
- Sections: Rules by insurer · Share each insurer pays · Days allowed to claim
- Table columns: Insurer · Rule · System · Code · Description · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New insurer · All · Active · Proposed · Ended · Retire · Add rule
- Status labels: Retired · Active

### Insurers & rules › Insurers & rules (3)
- Heading: Insurers & rules
- Roles: Billing officer
- Sections: Rules by insurer · Add a payer rule · Share each insurer pays · Days allowed to claim
- Table columns: Insurer · Rule · System · Code · Description · State
- Inline fields: Search patient · Search this list · Insurer Choose CNPS Activa Chanas Zenithe · Rule Choose CODE AUTH_REQUIRED APPEAL_GROUND · Code system Choose ICD-10 Tariff None · Code · Description
- Buttons: Lock screen · EN · My profile · New insurer · All · Active · Proposed · Ended · Add rule · Cancel · Send for approval
- Status labels: Retired

### My work › Claims (2)
- Heading: Claims
- Roles: Billing officer
- Sections: New claim · Claims by state · Claims by insurer
- Inline fields: Search patient · Account with cover Choose AC-1045 Sarah Kede · Search this list
- Buttons: Lock screen · EN · My profile · New claim · Cancel · Create draft · All · Draft · Validated · Submitted · Adjudicated · Appealed · Settled · Cancelled
- Status labels: Draft

### My work › Claims (3)
- Heading: Claims
- Roles: Billing officer
- Sections: Claims by state · Claims by insurer
- Table columns: Claim · Patient · Insurer · Diagnosis · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New claim · All · Draft · Validated · Submitted · Adjudicated · Appealed · Settled · Cancelled · Claim · Patient · Insurer · Amount · State
- Status labels: Draft · Validated · Submitted · Adjudicated · Settled

### My work › Patient accounts (2)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Open an account · Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Patient name or number · Kind Choose Outpatient Inpatient Emergency · Visit · Triage case or manual reference · Currency Choose XAF · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · Cancel · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds
- Status labels: Open

### My work › Patient accounts (3)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Charge today's ward days · Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Charge all inpatients for 4 December · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · Cancel · Charge bed days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds
- Status labels: Open

### My work › Patient accounts (4)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State · Not yet billed · Billed due · Cleared
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Post +1 bed day · Credit or exemption · Verify funds
- Status labels: Open · Waiting

### My work › Patient accounts (5)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Credit or exemption for routine clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Search this list · Account Choose AC-1040 Marie Tabi AC-1041 Paul Nkem AC-1042  · Type Choose Credit Exemption · Limit · Basis · Valid until
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds · Cancel · Send for approval
- Status labels: Open

### My work › Patient accounts (6)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Verify receipt of funds · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State
- Inline fields: Search patient · Search this list · Account Choose AC-1040 Marie Tabi AC-1041 Paul Nkem AC-1042  · Evidence reference · Triage case to link
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Credit or exemption · Verify funds · Cancel · Confirm funds received
- Status labels: Open

### My work › Charges (2)
- Heading: Charges
- Roles: Billing officer
- Sections: Not yet invoiced · Could not be priced · Charges by department · Charges by state
- Table columns: Patient · Item · Department · Qty · Amount · State · Account · Service · Reason
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Captured · Posted · Reversed · Patient · Item · Department · Amount · Previous · Next
- Status labels: Posted · Captured

### My work › Invoices (2)
- Heading: Invoices
- Roles: Billing officer, Finance manager
- Sections: Invoiced, by state · By payer
- Table columns: Invoice · Patient · Billed to · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Draft · Issued · Disputed · Paid · Cancelled · Invoice · Patient · Amount
- Status labels: Draft · Issued · Disputed · Paid

### My work › Cover & permission (2)
- Heading: Cover & permission
- Roles: Billing officer
- Tabs: Patient cover · Prior permission
- Sections: Ask for permission · Requests by state · Amount asked, by insurer
- Table columns: Request · Patient · Insurer · Service · Cost · State
- Inline fields: Search patient · Patient · Insurer Choose CNPS Activa Chanas Zenithe · Service Choose CT scan, head Intensive care, per day Appendi · Visit · Quantity · From · To · Clinical support reference · Clinical support file · Answer expected by · Search this list
- Buttons: Lock screen · EN · My profile · New request · Cancel · Save draft · Patient cover · Prior permission · All · Draft · Submitted · Approved · Denied
- Status labels: Submitted · Draft

### My work › Cover & permission (3)
- Heading: Cover & permission
- Roles: Billing officer
- Tabs: Patient cover · Prior permission
- Sections: Eligibility history · Patients covered, by insurer · Cover state
- Table columns: Patient · Insurer · Card · Pays · Valid to · Eligibility · State · Checked · Answer · Reference
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Register cover · Patient cover · Prior permission · All · CNPS · Activa · Chanas · Zenithe · Patient · Insurer · Valid to
- Status labels: Not checked · Recorded · Eligible · Active · Not eligible · Ended · Inconclusive

### My work › Cover & permission (4)
- Heading: Cover & permission
- Roles: Billing officer
- Tabs: Patient cover · Prior permission
- Sections: Requests by state · Amount asked, by insurer
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New request · Patient cover · Prior permission · All · Draft · Submitted · Approved · Denied

### Patient accounts › Patient accounts (6)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Open an account · Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State · Not yet billed · Billed due · Cleared
- Inline fields: Search patient · Patient name or number · Kind Choose Outpatient Inpatient Emergency · Visit · Triage case or manual reference · Currency Choose XAF · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · Cancel · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Post +1 bed day · Credit or exemption · Verify funds
- Status labels: Open · Waiting

### Patient accounts › Patient accounts (7)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Charge today's ward days · Folios and clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State · Not yet billed · Billed due · Cleared
- Inline fields: Search patient · Charge all inpatients for 4 December · Search this list
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · Cancel · Charge bed days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Post +1 bed day · Credit or exemption · Verify funds
- Status labels: Open · Waiting

### Patient accounts › Patient accounts (8)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Credit or exemption for routine clearance · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State · Not yet billed · Billed due · Cleared
- Inline fields: Search patient · Search this list · Account Choose AC-1040 Marie Tabi AC-1041 Paul Nkem AC-1042  · Type Choose Credit Exemption · Limit · Basis · Valid until
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Post +1 bed day · Credit or exemption · Verify funds · Cancel · Send for approval
- Status labels: Open · Waiting

### Patient accounts › Patient accounts (9)
- Heading: Patient accounts
- Roles: Billing officer
- Sections: Folios and clearance · Verify receipt of funds · Balance owed · Largest balances
- Table columns: Patient · Account · Charges · Deposits · Balance · State · Not yet billed · Billed due · Cleared
- Inline fields: Search patient · Search this list · Account Choose AC-1040 Marie Tabi AC-1041 Paul Nkem AC-1042  · Evidence reference · Triage case to link
- Buttons: Lock screen · EN · My profile · Open account · Charge ward days · All · Outpatient · Inpatient · Emergency · Patient · Account · Charges · Deposits · Balance · Inpatients · Not cleared · Credit balance · Post +1 bed day · Credit or exemption · Verify funds · Cancel · Confirm funds received
- Status labels: Open · Waiting

### Approvals
- Heading: Approvals
- Roles: Finance manager
- Sections: Mobile money, card and bank payments to check · Requests by kind · Amount asked, by state
- Table columns: Request · Patient · Amount · Reason · Asked by · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Shifts to close: · Draft invoices: · Disputes: · Price changes: · Setup proposals: · All · Waiting · Approved · Refused · Request · Amount
- Status labels: Waiting · Approved

### Ledger
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Date · Entry · Journal · Label · Debit · Credit · Balance
- Inline fields: Search patient · Account 1010 Capital / dotation (102) 4011 Suppliers 4111 Pa · From · To
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · CA- · Preview and print

### Expenses
- Heading: Expenses
- Roles: Finance manager
- Sections: What patients and insurers owe, by age · Bills by supplier · Bills by state
- Table columns: Bill · Supplier · Due · Amount · State · Who · 0–30 days · 31–60 · 61–90 · Over 90
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New bill · All · Draft · Approved · Paid · Supplier · Due · Amount · Collect
- Status labels: Paid · Approved · Draft

### Bank reconciliation
- Heading: Bank reconciliation
- Roles: Finance manager
- Sections: Book balance by account · Reconciliations
- Table columns: Account · Period ends · Books · Statement · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New
- Status labels: Closed · Open

### Billing setup
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: Code · Name or value · State · When · Tariff item · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Code · Change settings
- Status labels: Active · Proposed · Ended

### My work › Approvals
- Heading: Approvals
- Roles: Finance manager
- Sections: Decide · Mobile money, card and bank payments to check · Requests by kind · Amount asked, by state
- Inline fields: Search patient · Search this list · Decision Choose Approve Refuse · Note
- Buttons: Lock screen · EN · My profile · Shifts to close: · Draft invoices: · Disputes: · Price changes: · Setup proposals: · All · Waiting · Approved · Refused
- Status labels: Waiting

### My work › Bank reconciliation
- Heading: Bank reconciliation
- Roles: Finance manager
- Sections: MTN Mobile Money · Book balance by account · Reconciliations
- Table columns: Account · Period ends · Books · Statement · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New
- Status labels: Closed · Open

### My work › Approvals (2)
- Heading: Approvals
- Roles: Finance manager
- Sections: Mobile money, card and bank payments to check · Requests by kind · Amount asked, by state
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Shifts to close: · Draft invoices: · Disputes: · Price changes: · Setup proposals: · All · Waiting · Approved · Refused

### My work › Reports (2)
- Heading: Reports
- Roles: Finance manager
- Tabs: Today · By way of paying · By service · Money owed · Insurance · Refunds & cancellations
- Sections: Documents to preview and print · Issued documents and reprints · Charts and figures · Money received, last 7 days · By hour, today · By service
- Table columns: Code · Document · Paper · In platform · Number · Kind · Patient · Copies
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export to Excel · Print · Preview · Reprint · Today · By way of paying · By service · Money owed · Insurance · Refunds & cancellations
- Status labels: Yes · To build

### My work › Expenses
- Heading: Expenses
- Roles: Finance manager
- Sections: What patients and insurers owe, by age · Bills by supplier · Bills by state
- Table columns: Bill · Supplier · Due · Amount · State · Who · 0–30 days · 31–60 · 61–90 · Over 90
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New bill · All · Draft · Approved · Paid · Supplier · Due · Amount · Collect
- Status labels: Paid

### My work › Bank reconciliation (2)
- Heading: Bank reconciliation
- Roles: Finance manager
- Sections: Book balance by account · Reconciliations
- Table columns: Account · Period ends · Books · Statement · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New
- Status labels: Closed · Open

### Approvals › My shift
- Heading: My shift
- Roles: Finance manager
- Sections: Earlier shifts · Reports and reprints · Expected against counted · Differences
- Table columns: Shift · Cashier · Opened · Closed · Expected · Counted · State · Closed by · Difference
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Daily cash report · Reprint
- Status labels: Closed

### Approvals › Invoices
- Heading: Invoices
- Roles: Finance manager
- Sections: Invoiced, by state · By payer
- Table columns: Invoice · Patient · Billed to · Amount · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · All · Draft · Issued · Disputed · Paid · Cancelled · Invoice · Patient · Amount
- Status labels: Draft · Issued · Disputed · Paid

### Approvals › Price list
- Heading: Price list
- Roles: Finance manager
- Sections: Items by category · Price state
- Table columns: Code · Item · Unit · Price · Insurance · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · New item · Print list · All · Consultation · Laboratory · Imaging · Pharmacy · Procedures · Ward · Theatre · Maternity · Other · Code · Item · Price · State · Previous · Next
- Status labels: Active

### Approvals › Billing setup
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: When · Tariff item · State · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Change settings
- Status labels: Active · Ended

### Approvals › Approvals
- Heading: Approvals
- Roles: Finance manager
- Sections: Mobile money, card and bank payments to check · Requests by kind · Amount asked, by state
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Shifts to close: · Draft invoices: · Disputes: · Price changes: · Setup proposals: · All · Waiting · Approved · Refused

### Ledger › Ledger
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Account · Opening debit · Opening credit · Debit · Credit · Closing debit · Closing credit
- Inline fields: Search patient · From · To
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · All classes · Class · Preview and print

### Ledger › Ledger (2)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Entry · Journal · Label · Amount · By
- Inline fields: Search patient · From · To · Search this list
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · All · CA · BQ · VT · AC · PA · OD · AN · Manual entry · Opening balance · Entry · Amount

### Ledger › Ledger (3)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Number · Name · Kind · Normal side · State
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · New account · All · Class 1 · Class 4 · Class 5 · Class 6 · Class 7 · Number
- Status labels: Active

### Ledger › Ledger (4)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Patient · Reference · Debit · Credit · Balance
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Patients · Insurers · Suppliers · Aged balance

### Ledger › Ledger (5)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Inline fields: Search patient · From · To · Search this list
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Move money · Cash book · Count sheet · Deposit slip · Petty cash voucher · All · CA · BQ · VT · AC · PA · OD · AN · Manual entry · Opening balance

### Ledger › Ledger (6)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Month · State · Entries
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Lock a month
- Status labels: Closed · Open

### Ledger › Ledger (7)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Bilan · Balance sheet · Assets · Equity and debts · Compte de résultat · Income statement · Income · Expenses · Balances by account · Money held
- Inline fields: Search patient · From · To
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Preview and print

### Expenses › Expenses
- Heading: Expenses
- Roles: Finance manager
- Sections: Record a supplier bill · What patients and insurers owe, by age · Bills by supplier · Bills by state
- Table columns: Bill · Supplier · Due · Amount · State · Who · 0–30 days · 31–60 · 61–90 · Over 90
- Inline fields: Search patient · Supplier · What for · Amount · Due date · Supplier invoice number · Expense account Choose 6011 Medicines 6051 Water 6052 Electr · Bill date · VAT Choose 19.25% Exempt Custom · VAT amount · Search this list
- Buttons: Lock screen · EN · My profile · New bill · Cancel · Save · All · Draft · Approved · Paid · Supplier · Due · Amount · Collect
- Status labels: Paid

### Expenses › Reports
- Heading: Reports
- Roles: Finance manager
- Tabs: Today · By way of paying · By service · Money owed · Insurance · Refunds & cancellations
- Sections: Documents to preview and print · Issued documents and reprints · Charts and figures · Money received, last 7 days · By hour, today · By service
- Table columns: Code · Document · Paper · In platform · Number · Kind · Patient · Copies
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export to Excel · Print · Preview · Reprint · Today · By way of paying · By service · Money owed · Insurance · Refunds & cancellations
- Status labels: Yes · To build

### Bank reconciliation › Bank reconciliation
- Heading: Bank reconciliation
- Roles: Finance manager
- Sections: Start a reconciliation · Book balance by account · Reconciliations
- Table columns: Account · Period ends · Books · Statement · State
- Inline fields: Search patient · Account Choose Bank BICEC MTN Mobile Money Orange Money · Search this list
- Buttons: Lock screen · EN · My profile · New · Cancel · Start
- Status labels: Closed · Open

### Billing setup › Billing setup
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Propose: print templates · Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: When · Tariff item · State · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Code · Name or value · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Cancel · Send for approval · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Change settings
- Status labels: Active · Ended

### Billing setup › Billing setup (2)
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: When · Tariff item · State · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Change settings
- Status labels: Active · Ended

### Billing setup › Billing setup (3)
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings · Cashier settings
- Table columns: When · Tariff item · State · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list · Cash notes and coins counted · Currency shown as
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Change settings · Cancel · Save settings
- Status labels: Active · Ended

### My work › Billing setup
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: When · Tariff item · State · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Change settings
- Status labels: Active · Ended

### My work › Approvals (3)
- Heading: Approvals
- Roles: Finance manager
- Sections: Decide · Mobile money, card and bank payments to check · Requests by kind · Amount asked, by state
- Table columns: Request · Patient · Amount · Reason · Asked by · State
- Inline fields: Search patient · Search this list · Decision Choose Approve Refuse · Note
- Buttons: Lock screen · EN · My profile · Shifts to close: · Draft invoices: · Disputes: · Price changes: · Setup proposals: · All · Waiting · Approved · Refused · Request · Amount
- Status labels: Waiting · Approved

### Approvals › Billing setup (2)
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Propose: print templates · Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: When · Tariff item · State · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Code · Name or value · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Cancel · Send for approval · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Change settings
- Status labels: Active · Ended

### Approvals › Billing setup (3)
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings
- Table columns: Code · Name or value · State · When · Tariff item · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Code · Change settings
- Status labels: Active · Proposed · Ended

### Approvals › Billing setup (4)
- Heading: Billing setup
- Roles: Finance manager
- Tabs: Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates
- Sections: Services charged automatically · Receipt and invoice templates · Module settings · Cashier settings
- Table columns: Code · Name or value · State · When · Tariff item · Document · Language · Issuer · Tax ID, address, legal notice
- Inline fields: Search patient · Search this list · Cash notes and coins counted · Currency shown as
- Buttons: Lock screen · EN · My profile · Propose new · Currencies · Ledger accounts · System accounts · Tax rates · Charge codes · Ways to pay · Clearance rules · Print templates · All · Active · Proposed · Retired · Code · Change settings · Cancel · Save settings
- Status labels: Active · Proposed · Ended

### Ledger › Ledger (8)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Supplier · Reference · Debit · Credit · Balance
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Patients · Insurers · Suppliers · Aged balance

### Ledger › Ledger (9)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Manual entry · Balances by account · Money held
- Table columns: Entry · Journal · Label · Amount · By
- Inline fields: Search patient · From · To · Reference · Date · Currency Choose XAF · Journal Choose OD AC BQ CA PA · Label · Line 1 account Choose 1010 Capital / dotation (102) 4011 Sup · Debit · Credit · Line 2 account Choose 1010 Capital / dotation (102) 4011 Sup · Line 3 account Choose 1010 Capital / dotation (102) 4011 Sup · Line 4 account Choose 1010 Capital / dotation (102) 4011 Sup · Search this list
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · All · CA · BQ · VT · AC · PA · OD · AN · Manual entry · Opening balance · Cancel · Post entry · Entry · Amount

### Ledger › Ledger (10)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Opening balance · Balances by account · Money held
- Table columns: Entry · Journal · Label · Amount · By
- Inline fields: Search patient · From · To · Account Choose 1010 Capital / dotation (102) 4011 Suppliers  · Amount · Source document · Search this list
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · All · CA · BQ · VT · AC · PA · OD · AN · Manual entry · Opening balance · Cancel · Save for approval · Entry · Amount

### Ledger › Ledger (11)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: New account · Balances by account · Money held
- Table columns: Number · Name · Kind · Normal side · State
- Inline fields: Search patient · Number (SYSCOHADA class first) · Name · Kind Choose Asset Liability Equity Income Expense · Search this list
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · New account · Cancel · Send for approval · All · Class 1 · Class 4 · Class 5 · Class 6 · Class 7 · Number
- Status labels: Active

### Ledger › Ledger (12)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Balances by account · Money held
- Table columns: Insurer · Reference · Debit · Credit · Balance
- Inline fields: Search patient
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Patients · Insurers · Suppliers · Aged balance

### Ledger › Ledger (13)
- Heading: Ledger
- Roles: Finance manager
- Tabs: General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements
- Sections: Move money · Balances by account · Money held
- Inline fields: Search patient · From Choose 5711 Cash, cashier drawer 5712 Cash, hospital sa · To Choose 5711 Cash, cashier drawer 5712 Cash, hospital safe · Amount · Fee · Slip or transaction number
- Buttons: Lock screen · EN · My profile · Export · General ledger · Trial balance · Journals · Chart of accounts · Patients, insurers, suppliers · Cash & transfers · Months · Statements · Move money · Cancel · Record transfer · Cash book · Count sheet · Deposit slip · Petty cash voucher

## Forms

### My shift › Reprint
Opened from: My shift › Reprint. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Scan the receipt code
Opened from: Check a document › Use camera or QR picture. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Or choose a picture of the code | file |  |  |

### Price list › Print list
Opened from: Price list › Print list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Reports › Print
Opened from: Reports › Print. Submit button: (in form)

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

### Reports › Reprint
Opened from: Reports › Reprint. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### My work › Check a price › Print list
Opened from: My work › Check a price › Print list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### My shift › Open shift › Reprint
Opened from: My shift › Open shift › Reprint. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### My shift › Daily cash report › Reprint
Opened from: My shift › Daily cash report › Reprint. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Price list › New item › Print list
Opened from: Price list › New item › Print list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Price list › New item › New item › Print list
Opened from: Price list › New item › New item › Print list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Price list › New item › Consultation 5 › Print list
Opened from: Price list › New item › Consultation 5 › Print list. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Preview and print
Opened from: Ledger › Preview and print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Patients, insurers, suppliers › Aged balance
Opened from: Ledger › Patients, insurers, suppliers › Aged balance. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Cash book
Opened from: Ledger › Cash & transfers › Cash book. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Count sheet
Opened from: Ledger › Cash & transfers › Count sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Deposit slip
Opened from: Ledger › Cash & transfers › Deposit slip. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Petty cash voucher
Opened from: Ledger › Cash & transfers › Petty cash voucher. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Statements › Preview and print
Opened from: Ledger › Statements › Preview and print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Trial balance › Patients, insurers, suppliers › Aged balance
Opened from: Ledger › Trial balance › Patients, insurers, suppliers › Aged balance. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Trial balance › Class 1 › Preview and print
Opened from: Ledger › Trial balance › Class 1 › Preview and print. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Patients, insurers, suppliers › Insurers › Aged balance
Opened from: Ledger › Patients, insurers, suppliers › Insurers › Aged balance. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Move money › Cash book
Opened from: Ledger › Cash & transfers › Move money › Cash book. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Move money › Count sheet
Opened from: Ledger › Cash & transfers › Move money › Count sheet. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Move money › Deposit slip
Opened from: Ledger › Cash & transfers › Move money › Deposit slip. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

### Ledger › Cash & transfers › Move money › Petty cash voucher
Opened from: Ledger › Cash & transfers › Move money › Petty cash voucher. Submit button: (in form)

| Field | Type | Required | Choices |
|---|---|---|---|
| Paper A4 A5 80mm | select |  | A4; A5; 80mm |
| Language FR + EN FR EN | select |  | FR + EN; FR; EN |

## Documents, previews and other dialogs

- My work › EN (from My work › EN): Close, English, Français
- My work › 2 (from My work › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Cashier desk › EN (from Cashier desk › EN): Close, English, Français
- Cashier desk › 2 (from Cashier desk › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Receipts & refunds › EN (from Receipts & refunds › EN): Close, English, Français
- Receipts & refunds › 2 (from Receipts & refunds › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My shift › EN (from My shift › EN): Close, English, Français
- My shift › 2 (from My shift › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Check a document › EN (from Check a document › EN): Close, English, Français
- Check a document › 2 (from Check a document › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Price list › EN (from Price list › EN): Close, English, Français
- Price list › 2 (from Price list › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Reports › EN (from Reports › EN): Close, English, Français
- Reports › 2 (from Reports › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Help › EN (from Help › EN): Close, English, Français
- Help › 2 (from Help › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Take next payment › EN (from My work › Take next payment › EN): Close, English, Français
- My work › Take next payment › 2 (from My work › Take next payment › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Waiting for supervisor 0 my requests › EN (from My work › Waiting for supervisor 0 my requests › EN): Close, English, Français
- My work › Waiting for supervisor 0 my requests › 2 (from My work › Waiting for supervisor 0 my requests › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Check a price › EN (from My work › Check a price › EN): Close, English, Français
- My work › Check a price › 2 (from My work › Check a price › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Cashier desk › Theatre 0 › EN (from Cashier desk › Theatre 0 › EN): Close, English, Français
- Cashier desk › Theatre 0 › 2 (from Cashier desk › Theatre 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Cashier desk › Direct payment (not built yet) › EN (from Cashier desk › Direct payment (not built yet) › EN): Close, English, Français
- Cashier desk › Direct payment (not built yet) › 2 (from Cashier desk › Direct payment (not built yet) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My shift › Open shift › EN (from My shift › Open shift › EN): Close, English, Français
- My shift › Open shift › 2 (from My shift › Open shift › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My shift › Daily cash report › EN (from My shift › Daily cash report › EN): Close, English, Français
- My shift › Daily cash report › 2 (from My shift › Daily cash report › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Cashier desk › Theatre 0 › Direct payment (not built yet) › EN (from Cashier desk › Theatre 0 › Direct payment (not built yet) › EN): Close, English, Français
- Cashier desk › Theatre 0 › Direct payment (not built yet) › 2 (from Cashier desk › Theatre 0 › Direct payment (not built yet) › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › EN (from Patient accounts › EN): Close, English, Français
- Patient accounts › 2 (from Patient accounts › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Charges › EN (from Charges › EN): Close, English, Français
- Charges › 2 (from Charges › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Invoices › EN (from Invoices › EN): Close, English, Français
- Invoices › 2 (from Invoices › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Cover & permission › EN (from Cover & permission › EN): Close, English, Français
- Cover & permission › 2 (from Cover & permission › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Claims › EN (from Claims › EN): Close, English, Français
- Claims › 2 (from Claims › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Insurers & rules › EN (from Insurers & rules › EN): Close, English, Français
- Insurers & rules › 2 (from Insurers & rules › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Attend next claim › EN (from My work › Attend next claim › EN): Close, English, Français
- My work › Attend next claim › 2 (from My work › Attend next claim › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Find account › EN (from My work › Find account › EN): Close, English, Français
- My work › Find account › 2 (from My work › Find account › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Charges to post 1 from departments › EN (from My work › Charges to post 1 from departments › EN): Close, English, Français
- My work › Charges to post 1 from departments › 2 (from My work › Charges to post 1 from departments › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Draft invoices 1 need a second person › EN (from My work › Draft invoices 1 need a second person › EN): Close, English, Français
- My work › Draft invoices 1 need a second person › 2 (from My work › Draft invoices 1 need a second person › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Permissions 2 open › EN (from My work › Permissions 2 open › EN): Close, English, Français
- My work › Permissions 2 open › 2 (from My work › Permissions 2 open › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Open account › EN (from Patient accounts › Open account › EN): Close, English, Français
- Patient accounts › Open account › 2 (from Patient accounts › Open account › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Charge ward days › EN (from Patient accounts › Charge ward days › EN): Close, English, Français
- Patient accounts › Charge ward days › 2 (from Patient accounts › Charge ward days › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Credit or exemption › EN (from Patient accounts › Credit or exemption › EN): Close, English, Français
- Patient accounts › Credit or exemption › 2 (from Patient accounts › Credit or exemption › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Verify funds › EN (from Patient accounts › Verify funds › EN): Close, English, Français
- Patient accounts › Verify funds › 2 (from Patient accounts › Verify funds › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Charges › Captured 1 › EN (from Charges › Captured 1 › EN): Close, English, Français
- Charges › Captured 1 › 2 (from Charges › Captured 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Price list › New item › EN (from Price list › New item › EN): Close, English, Français
- Price list › New item › 2 (from Price list › New item › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Claims › New claim › EN (from Claims › New claim › EN): Close, English, Français
- Claims › New claim › 2 (from Claims › New claim › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Insurers & rules › New insurer › EN (from Insurers & rules › New insurer › EN): Close, English, Français
- Insurers & rules › New insurer › 2 (from Insurers & rules › New insurer › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Insurers & rules › Ended 0 › EN (from Insurers & rules › Ended 0 › EN): Close, English, Français
- Insurers & rules › Ended 0 › 2 (from Insurers & rules › Ended 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Insurers & rules › Add rule › EN (from Insurers & rules › Add rule › EN): Close, English, Français
- Insurers & rules › Add rule › 2 (from Insurers & rules › Add rule › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Permissions 2 open › New request › EN (from My work › Permissions 2 open › New request › EN): Close, English, Français
- My work › Permissions 2 open › New request › 2 (from My work › Permissions 2 open › New request › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Permissions 2 open › Approved 0 › EN (from My work › Permissions 2 open › Approved 0 › EN): Close, English, Français
- My work › Permissions 2 open › Approved 0 › 2 (from My work › Permissions 2 open › Approved 0 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Open account › All › EN (from Patient accounts › Open account › All › EN): Close, English, Français
- Patient accounts › Open account › All › 2 (from Patient accounts › Open account › All › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Charge ward days › All › EN (from Patient accounts › Charge ward days › All › EN): Close, English, Français
- Patient accounts › Charge ward days › All › 2 (from Patient accounts › Charge ward days › All › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Credit or exemption › All › EN (from Patient accounts › Credit or exemption › All › EN): Close, English, Français
- Patient accounts › Credit or exemption › All › 2 (from Patient accounts › Credit or exemption › All › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Patient accounts › Verify funds › All › EN (from Patient accounts › Verify funds › All › EN): Close, English, Français
- Patient accounts › Verify funds › All › 2 (from Patient accounts › Verify funds › All › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Price list › New item › New item › EN (from Price list › New item › New item › EN): Close, English, Français
- Price list › New item › New item › 2 (from Price list › New item › New item › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Price list › New item › Consultation 5 › EN (from Price list › New item › Consultation 5 › EN): Close, English, Français
- Price list › New item › Consultation 5 › 2 (from Price list › New item › Consultation 5 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Approvals › EN (from Approvals › EN): Close, English, Français
- Approvals › 2 (from Approvals › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › EN (from Ledger › EN): Close, English, Français
- Ledger › 2 (from Ledger › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Expenses › EN (from Expenses › EN): Close, English, Français
- Expenses › 2 (from Expenses › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Bank reconciliation › EN (from Bank reconciliation › EN): Close, English, Français
- Bank reconciliation › 2 (from Bank reconciliation › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Billing setup › EN (from Billing setup › EN): Close, English, Français
- Billing setup › 2 (from Billing setup › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- My work › Decide next request › EN (from My work › Decide next request › EN): Close, English, Français
- My work › Decide next request › 2 (from My work › Decide next request › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Approvals › Setup proposals: 1 › EN (from Approvals › Setup proposals: 1 › EN): Close, English, Français
- Approvals › Setup proposals: 1 › 2 (from Approvals › Setup proposals: 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Trial balance › EN (from Ledger › Trial balance › EN): Close, English, Français
- Ledger › Trial balance › 2 (from Ledger › Trial balance › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Journals › EN (from Ledger › Journals › EN): Close, English, Français
- Ledger › Journals › 2 (from Ledger › Journals › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Chart of accounts › EN (from Ledger › Chart of accounts › EN): Close, English, Français
- Ledger › Chart of accounts › 2 (from Ledger › Chart of accounts › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Patients, insurers, suppliers › EN (from Ledger › Patients, insurers, suppliers › EN): Close, English, Français
- Ledger › Patients, insurers, suppliers › 2 (from Ledger › Patients, insurers, suppliers › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Cash & transfers › EN (from Ledger › Cash & transfers › EN): Close, English, Français
- Ledger › Cash & transfers › 2 (from Ledger › Cash & transfers › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Months › EN (from Ledger › Months › EN): Close, English, Français
- Ledger › Months › 2 (from Ledger › Months › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Statements › EN (from Ledger › Statements › EN): Close, English, Français
- Ledger › Statements › 2 (from Ledger › Statements › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Expenses › New bill › EN (from Expenses › New bill › EN): Close, English, Français
- Expenses › New bill › 2 (from Expenses › New bill › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Bank reconciliation › New › EN (from Bank reconciliation › New › EN): Close, English, Français
- Bank reconciliation › New › 2 (from Bank reconciliation › New › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Billing setup › Propose new › EN (from Billing setup › Propose new › EN): Close, English, Français
- Billing setup › Propose new › 2 (from Billing setup › Propose new › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Billing setup › Change settings › EN (from Billing setup › Change settings › EN): Close, English, Français
- Billing setup › Change settings › 2 (from Billing setup › Change settings › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Approvals › Setup proposals: 1 › Change settings › EN (from Approvals › Setup proposals: 1 › Change settings › EN): Close, English, Français
- Approvals › Setup proposals: 1 › Change settings › 2 (from Approvals › Setup proposals: 1 › Change settings › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Trial balance › Patients, insurers, suppliers › EN (from Ledger › Trial balance › Patients, insurers, suppliers › EN): Close, English, Français
- Ledger › Trial balance › Patients, insurers, suppliers › 2 (from Ledger › Trial balance › Patients, insurers, suppliers › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Trial balance › Class 1 › EN (from Ledger › Trial balance › Class 1 › EN): Close, English, Français
- Ledger › Trial balance › Class 1 › 2 (from Ledger › Trial balance › Class 1 › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Journals › PA › EN (from Ledger › Journals › PA › EN): Close, English, Français
- Ledger › Journals › PA › 2 (from Ledger › Journals › PA › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Journals › Manual entry › EN (from Ledger › Journals › Manual entry › EN): Close, English, Français
- Ledger › Journals › Manual entry › 2 (from Ledger › Journals › Manual entry › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Journals › Opening balance › EN (from Ledger › Journals › Opening balance › EN): Close, English, Français
- Ledger › Journals › Opening balance › 2 (from Ledger › Journals › Opening balance › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Chart of accounts › New account › EN (from Ledger › Chart of accounts › New account › EN): Close, English, Français
- Ledger › Chart of accounts › New account › 2 (from Ledger › Chart of accounts › New account › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Patients, insurers, suppliers › Insurers › EN (from Ledger › Patients, insurers, suppliers › Insurers › EN): Close, English, Français
- Ledger › Patients, insurers, suppliers › Insurers › 2 (from Ledger › Patients, insurers, suppliers › Insurers › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications
- Ledger › Cash & transfers › Move money › EN (from Ledger › Cash & transfers › Move money › EN): Close, English, Français
- Ledger › Cash & transfers › Move money › 2 (from Ledger › Cash & transfers › Move money › 2): Close notifications, Critical laboratory result: Grace N. Today 10:41 · Results · Critical, Critical imaging finding: Marie T. chest X-ray Today 10:30 · Imaging · Critical, 2 urgent patients are waiting Today 10:20 · Patients · Urgent, Results ready: Marie T. full blood count Today 10:05 · Results, Imaging report released: abdomen ultrasound Today 10:00 · Imaging, See all notifications

## Items drawn

3 roles, 107 screens, 26 forms, 144 documents and dialogs.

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
- [ ] Cashier desk
- [ ] Receipts & refunds
- [ ] My shift
- [ ] Check a document
- [ ] Price list
- [ ] Reports
- [ ] Help
- [ ] My work › Cashier desk
- [ ] My work › Cashier desk (2)
- [ ] My work › Reports
- [ ] My work › Receipts & refunds
- [ ] My work › My shift
- [ ] My work › Price list
- [ ] Cashier desk › My shift
- [ ] Cashier desk › Cashier desk
- [ ] Cashier desk › Cashier desk (2)
- [ ] Receipts & refunds › Receipts & refunds
- [ ] My shift › My shift
- [ ] My shift › My shift (2)
- [ ] My work › Cashier desk (3)
- [ ] My work › Cashier desk (4)
- [ ] My work › Receipts & refunds (2)
- [ ] Cashier desk › Cashier desk (3)
- [ ] Cashier desk › Cashier desk (4)
- [ ] Cashier desk › Cashier desk (5)
- [ ] Patient accounts
- [ ] Charges
- [ ] Invoices
- [ ] Cover & permission
- [ ] Claims
- [ ] Insurers & rules
- [ ] My work › Claims
- [ ] My work › Patient accounts
- [ ] My work › Charges
- [ ] My work › Invoices
- [ ] My work › Cover & permission
- [ ] Patient accounts › Patient accounts
- [ ] Patient accounts › Patient accounts (2)
- [ ] Patient accounts › Patient accounts (3)
- [ ] Patient accounts › Patient accounts (4)
- [ ] Patient accounts › Patient accounts (5)
- [ ] Charges › Charges
- [ ] Invoices › Invoices
- [ ] Price list › Price list
- [ ] Cover & permission › Cover & permission
- [ ] Claims › Claims
- [ ] Claims › Claims (2)
- [ ] Insurers & rules › Insurers & rules
- [ ] Insurers & rules › Insurers & rules (2)
- [ ] Insurers & rules › Insurers & rules (3)
- [ ] My work › Claims (2)
- [ ] My work › Claims (3)
- [ ] My work › Patient accounts (2)
- [ ] My work › Patient accounts (3)
- [ ] My work › Patient accounts (4)
- [ ] My work › Patient accounts (5)
- [ ] My work › Patient accounts (6)
- [ ] My work › Charges (2)
- [ ] My work › Invoices (2)
- [ ] My work › Cover & permission (2)
- [ ] My work › Cover & permission (3)
- [ ] My work › Cover & permission (4)
- [ ] Patient accounts › Patient accounts (6)
- [ ] Patient accounts › Patient accounts (7)
- [ ] Patient accounts › Patient accounts (8)
- [ ] Patient accounts › Patient accounts (9)
- [ ] Approvals
- [ ] Ledger
- [ ] Expenses
- [ ] Bank reconciliation
- [ ] Billing setup
- [ ] My work › Approvals
- [ ] My work › Bank reconciliation
- [ ] My work › Approvals (2)
- [ ] My work › Reports (2)
- [ ] My work › Expenses
- [ ] My work › Bank reconciliation (2)
- [ ] Approvals › My shift
- [ ] Approvals › Invoices
- [ ] Approvals › Price list
- [ ] Approvals › Billing setup
- [ ] Approvals › Approvals
- [ ] Ledger › Ledger
- [ ] Ledger › Ledger (2)
- [ ] Ledger › Ledger (3)
- [ ] Ledger › Ledger (4)
- [ ] Ledger › Ledger (5)
- [ ] Ledger › Ledger (6)
- [ ] Ledger › Ledger (7)
- [ ] Expenses › Expenses
- [ ] Expenses › Reports
- [ ] Bank reconciliation › Bank reconciliation
- [ ] Billing setup › Billing setup
- [ ] Billing setup › Billing setup (2)
- [ ] Billing setup › Billing setup (3)
- [ ] My work › Billing setup
- [ ] My work › Approvals (3)
- [ ] Approvals › Billing setup (2)
- [ ] Approvals › Billing setup (3)
- [ ] Approvals › Billing setup (4)
- [ ] Ledger › Ledger (8)
- [ ] Ledger › Ledger (9)
- [ ] Ledger › Ledger (10)
- [ ] Ledger › Ledger (11)
- [ ] Ledger › Ledger (12)
- [ ] Ledger › Ledger (13)

### Forms (save, reload, refuse bad input, no duplicate on retry)
- [ ] My shift › Reprint
- [ ] Scan the receipt code
- [ ] Price list › Print list
- [ ] Reports › Print
- [ ] Reports › Preview
- [ ] Reports › Reprint
- [ ] My work › Check a price › Print list
- [ ] My shift › Open shift › Reprint
- [ ] My shift › Daily cash report › Reprint
- [ ] Price list › New item › Print list
- [ ] Price list › New item › New item › Print list
- [ ] Price list › New item › Consultation 5 › Print list
- [ ] Ledger › Preview and print
- [ ] Ledger › Patients, insurers, suppliers › Aged balance
- [ ] Ledger › Cash & transfers › Cash book
- [ ] Ledger › Cash & transfers › Count sheet
- [ ] Ledger › Cash & transfers › Deposit slip
- [ ] Ledger › Cash & transfers › Petty cash voucher
- [ ] Ledger › Statements › Preview and print
- [ ] Ledger › Trial balance › Patients, insurers, suppliers › Aged balance
- [ ] Ledger › Trial balance › Class 1 › Preview and print
- [ ] Ledger › Patients, insurers, suppliers › Insurers › Aged balance
- [ ] Ledger › Cash & transfers › Move money › Cash book
- [ ] Ledger › Cash & transfers › Move money › Count sheet
- [ ] Ledger › Cash & transfers › Move money › Deposit slip
- [ ] Ledger › Cash & transfers › Move money › Petty cash voucher

### Documents and dialogs
- [ ] My work › EN
- [ ] My work › 2
- [ ] Cashier desk › EN
- [ ] Cashier desk › 2
- [ ] Receipts & refunds › EN
- [ ] Receipts & refunds › 2
- [ ] My shift › EN
- [ ] My shift › 2
- [ ] Check a document › EN
- [ ] Check a document › 2
- [ ] Price list › EN
- [ ] Price list › 2
- [ ] Reports › EN
- [ ] Reports › 2
- [ ] Help › EN
- [ ] Help › 2
- [ ] My work › Take next payment › EN
- [ ] My work › Take next payment › 2
- [ ] My work › Waiting for supervisor 0 my requests › EN
- [ ] My work › Waiting for supervisor 0 my requests › 2
- [ ] My work › Check a price › EN
- [ ] My work › Check a price › 2
- [ ] Cashier desk › Theatre 0 › EN
- [ ] Cashier desk › Theatre 0 › 2
- [ ] Cashier desk › Direct payment (not built yet) › EN
- [ ] Cashier desk › Direct payment (not built yet) › 2
- [ ] My shift › Open shift › EN
- [ ] My shift › Open shift › 2
- [ ] My shift › Daily cash report › EN
- [ ] My shift › Daily cash report › 2
- [ ] Cashier desk › Theatre 0 › Direct payment (not built yet) › EN
- [ ] Cashier desk › Theatre 0 › Direct payment (not built yet) › 2
- [ ] Patient accounts › EN
- [ ] Patient accounts › 2
- [ ] Charges › EN
- [ ] Charges › 2
- [ ] Invoices › EN
- [ ] Invoices › 2
- [ ] Cover & permission › EN
- [ ] Cover & permission › 2
- [ ] Claims › EN
- [ ] Claims › 2
- [ ] Insurers & rules › EN
- [ ] Insurers & rules › 2
- [ ] My work › Attend next claim › EN
- [ ] My work › Attend next claim › 2
- [ ] My work › Find account › EN
- [ ] My work › Find account › 2
- [ ] My work › Charges to post 1 from departments › EN
- [ ] My work › Charges to post 1 from departments › 2
- [ ] My work › Draft invoices 1 need a second person › EN
- [ ] My work › Draft invoices 1 need a second person › 2
- [ ] My work › Permissions 2 open › EN
- [ ] My work › Permissions 2 open › 2
- [ ] Patient accounts › Open account › EN
- [ ] Patient accounts › Open account › 2
- [ ] Patient accounts › Charge ward days › EN
- [ ] Patient accounts › Charge ward days › 2
- [ ] Patient accounts › Credit or exemption › EN
- [ ] Patient accounts › Credit or exemption › 2
- [ ] Patient accounts › Verify funds › EN
- [ ] Patient accounts › Verify funds › 2
- [ ] Charges › Captured 1 › EN
- [ ] Charges › Captured 1 › 2
- [ ] Price list › New item › EN
- [ ] Price list › New item › 2
- [ ] Claims › New claim › EN
- [ ] Claims › New claim › 2
- [ ] Insurers & rules › New insurer › EN
- [ ] Insurers & rules › New insurer › 2
- [ ] Insurers & rules › Ended 0 › EN
- [ ] Insurers & rules › Ended 0 › 2
- [ ] Insurers & rules › Add rule › EN
- [ ] Insurers & rules › Add rule › 2
- [ ] My work › Permissions 2 open › New request › EN
- [ ] My work › Permissions 2 open › New request › 2
- [ ] My work › Permissions 2 open › Approved 0 › EN
- [ ] My work › Permissions 2 open › Approved 0 › 2
- [ ] Patient accounts › Open account › All › EN
- [ ] Patient accounts › Open account › All › 2
- [ ] Patient accounts › Charge ward days › All › EN
- [ ] Patient accounts › Charge ward days › All › 2
- [ ] Patient accounts › Credit or exemption › All › EN
- [ ] Patient accounts › Credit or exemption › All › 2
- [ ] Patient accounts › Verify funds › All › EN
- [ ] Patient accounts › Verify funds › All › 2
- [ ] Price list › New item › New item › EN
- [ ] Price list › New item › New item › 2
- [ ] Price list › New item › Consultation 5 › EN
- [ ] Price list › New item › Consultation 5 › 2
- [ ] Approvals › EN
- [ ] Approvals › 2
- [ ] Ledger › EN
- [ ] Ledger › 2
- [ ] Expenses › EN
- [ ] Expenses › 2
- [ ] Bank reconciliation › EN
- [ ] Bank reconciliation › 2
- [ ] Billing setup › EN
- [ ] Billing setup › 2
- [ ] My work › Decide next request › EN
- [ ] My work › Decide next request › 2
- [ ] Approvals › Setup proposals: 1 › EN
- [ ] Approvals › Setup proposals: 1 › 2
- [ ] Ledger › Trial balance › EN
- [ ] Ledger › Trial balance › 2
- [ ] Ledger › Journals › EN
- [ ] Ledger › Journals › 2
- [ ] Ledger › Chart of accounts › EN
- [ ] Ledger › Chart of accounts › 2
- [ ] Ledger › Patients, insurers, suppliers › EN
- [ ] Ledger › Patients, insurers, suppliers › 2
- [ ] Ledger › Cash & transfers › EN
- [ ] Ledger › Cash & transfers › 2
- [ ] Ledger › Months › EN
- [ ] Ledger › Months › 2
- [ ] Ledger › Statements › EN
- [ ] Ledger › Statements › 2
- [ ] Expenses › New bill › EN
- [ ] Expenses › New bill › 2
- [ ] Bank reconciliation › New › EN
- [ ] Bank reconciliation › New › 2
- [ ] Billing setup › Propose new › EN
- [ ] Billing setup › Propose new › 2
- [ ] Billing setup › Change settings › EN
- [ ] Billing setup › Change settings › 2
- [ ] Approvals › Setup proposals: 1 › Change settings › EN
- [ ] Approvals › Setup proposals: 1 › Change settings › 2
- [ ] Ledger › Trial balance › Patients, insurers, suppliers › EN
- [ ] Ledger › Trial balance › Patients, insurers, suppliers › 2
- [ ] Ledger › Trial balance › Class 1 › EN
- [ ] Ledger › Trial balance › Class 1 › 2
- [ ] Ledger › Journals › PA › EN
- [ ] Ledger › Journals › PA › 2
- [ ] Ledger › Journals › Manual entry › EN
- [ ] Ledger › Journals › Manual entry › 2
- [ ] Ledger › Journals › Opening balance › EN
- [ ] Ledger › Journals › Opening balance › 2
- [ ] Ledger › Chart of accounts › New account › EN
- [ ] Ledger › Chart of accounts › New account › 2
- [ ] Ledger › Patients, insurers, suppliers › Insurers › EN
- [ ] Ledger › Patients, insurers, suppliers › Insurers › 2
- [ ] Ledger › Cash & transfers › Move money › EN
- [ ] Ledger › Cash & transfers › Move money › 2

> This list was read from the drawing by walking its buttons. A dialog that only appears after a particular chain of steps may not be listed: if the drawing shows it, build it and add it here.
