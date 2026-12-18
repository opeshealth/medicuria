# Verify checklist: staff phone drawing (mobile/22-staff-phone-app)

Code-level check of every desk, screen and form in `D:\Medicuria-drawings\mobile\22-staff-phone-app.INTEGRATION.md` against `apps/workforce-mobile` (screens render from `src/drawn/spec.generated.json`, extracted from the drawing by `tools/extract-phone-drawing.cjs` and `tools/merge-phone-acts.cjs`), 18 December 2026. Forms with no service save nothing and say "Not connected". Device screenshots are the main session's step.

Totals: OK 666 · BUILT 7 · N/A 4 · OPEN 0

| ID | Item | App file | Status | Reason |
|---|---|---|---|---|
| P22-001 | Desk: Reception | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-002 | Desk: Triage | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-003 | Desk: Doctor | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-004 | Desk: Laboratory | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-005 | Desk: Pharmacy | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-006 | Desk: Stock office | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-007 | Desk: Cashier | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-008 | Desk: Kiosk | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-009 | Desk: Management | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-010 | Desk: Ward nurse | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-011 | Desk: Radiology | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-012 | Desk: Echography | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-013 | Desk: Paediatrics | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-014 | Desk: Obstetrics | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-015 | Desk: Gate | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-016 | Desk: Procurement | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-017 | Desk: Emergency | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-018 | Desk: Theatre | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-019 | Desk: Maternity | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-020 | Desk: Blood bank | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-021 | Desk: Medical records | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-022 | Desk: Insurance and referrals | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-023 | Desk: Billing | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-024 | Desk: Finance | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-025 | Desk: Human resources | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-026 | Desk: Payroll | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-027 | Desk: Director | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-028 | Desk: Maintenance | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-029 | Desk: Kitchen and diets | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-030 | Desk: Health programmes | src/drawn/spec.generated.json desks; app/(staff)/desk/index.tsx | OK | bottom bar and menu rendered from the drawing |
| P22-031 | Screen: Arrivals | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-032 | Screen: Register a patient | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-033 | Screen: Appointments | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-034 | Screen: Today’s patients | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-035 | Screen: Check-in points | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-036 | Screen: Patient phone | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-037 | Screen: Waiting room screen | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-038 | Screen: Patients | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-039 | Screen: Patient documents | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-040 | Screen: Messages | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-041 | Screen: Visitors | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-042 | Screen: My workday | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-043 | Screen: Tasks | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-044 | Screen: Handover | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-045 | Screen: Incidents | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-046 | Screen: Team & roster | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-047 | Screen: Reports | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-048 | Screen: Stock requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-049 | Screen: Help | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-050 | Screen: Emergency status | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-051 | Screen: Emergency access | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-052 | Screen: Casualty board | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-053 | Screen: Staff directory | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-054 | Screen: Gate attendance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-055 | Screen: Offline sync | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-056 | Screen: User manual | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-057 | Screen: About | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-058 | Screen: My shifts | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-059 | Screen: My leave | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-060 | Screen: Language and accessibility | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-061 | Screen: Change PIN | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-062 | Screen: Lock now | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-063 | Screen: Sign out | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-064 | Screen: Patient consent | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-065 | Screen: My payslips | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-066 | Screen: Print documents | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-067 | Screen: Staff profile | app/(staff)/desk/[screen].tsx (spec `<desk>:w-staff360`, added by tools/merge-phone-acts.cjs) | BUILT | page title and Not connected notice on every desk; the drawing adds it after the crawl |
| P22-068 | Screen: Patient profile | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-069 | Screen: Supplier profile | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-070 | Screen: Reception | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-071 | Screen: My check-in code | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-072 | Screen: My attendance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-073 | Screen: Attendance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-074 | Screen: Colour guide | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-075 | Screen: My performance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-076 | Screen: My certifications | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-077 | Screen: Find a patient | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-078 | Screen: Walk-in arrival | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-079 | Screen: Record vital signs | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-080 | Screen: Red flags | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-081 | Screen: Room balance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-082 | Screen: Clinical documents | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-083 | Screen: Report a fault | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-084 | Screen: Nursing | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-085 | Screen: Consultation | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-086 | Screen: Patient chart | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-087 | Screen: Patients in line | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-088 | Screen: Results inbox | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-089 | Screen: Follow-ups | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-090 | Screen: Inpatients | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-091 | Screen: Ward round | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-092 | Screen: Ward & beds | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-093 | Screen: Orders & prescriptions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-094 | Screen: Referrals | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-095 | Screen: Theatre today | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-096 | Screen: In theatre now | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-097 | Screen: Blood transfusion | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-098 | Screen: Diet orders | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-099 | Screen: Doctor | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-100 | Screen: Collect specimen | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-101 | Screen: Enter results | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-102 | Screen: Settings | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-103 | Screen: Results to validate | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-104 | Screen: Samples on the bench | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-105 | Screen: Critical results | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-106 | Screen: Blood bank | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-107 | Screen: Grouping and crossmatch | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-108 | Screen: Test Catalog | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-109 | Screen: Quality Control | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-110 | Screen: Equipment | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-111 | Screen: Reagents & Inventory | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-112 | Screen: Team & Tasks | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-113 | Screen: Results | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-114 | Screen: Analyser results | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-115 | Screen: Sent out tests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-116 | Screen: Laboratory | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-117 | Screen: Dispense | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-118 | Screen: Stock by category | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-119 | Screen: Prescriptions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-120 | Screen: Patient Medications | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-121 | Screen: Drug Information | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-122 | Screen: Medication Review | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-123 | Screen: Counselling | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-124 | Screen: Drug Interactions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-125 | Screen: Stock & Expiry | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-126 | Screen: Returns & Waste | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-127 | Screen: Dispensing steps | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-128 | Screen: Inventory | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-129 | Screen: Pharmacy | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-130 | Screen: Requests to approve | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-131 | Screen: Suppliers | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-132 | Screen: Requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-133 | Screen: Picking | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-134 | Screen: Items | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-135 | Screen: Scan | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-136 | Screen: Issue notes | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-137 | Screen: Ward par levels | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-138 | Screen: Transfers | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-139 | Screen: Returns | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-140 | Screen: Loans and consignment | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-141 | Screen: Batches and expiry | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-142 | Screen: Stores and bins | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-143 | Screen: Cold chain | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-144 | Screen: Kits | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-145 | Screen: Receiving | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-146 | Screen: Supplier returns | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-147 | Screen: Donations | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-148 | Screen: Stock counts | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-149 | Screen: Adjustments | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-150 | Screen: Recall and quarantine | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-151 | Screen: Disposal | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-152 | Screen: Quality complaints | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-153 | Screen: Store inspections | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-154 | Screen: Count reconciliation | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-155 | Screen: Issued vs received | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-156 | Screen: Controlled register | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-157 | Screen: Batch trace | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-158 | Screen: Counts and adjustments | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-159 | Screen: Ledger and month end | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-160 | Screen: Stock office | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-161 | Screen: Invoice | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-162 | Screen: Take payment | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-163 | Screen: My shift | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-164 | Screen: Direct payment | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-165 | Screen: Receipts & refunds | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-166 | Screen: Refunds | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-167 | Screen: Check a document | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-168 | Screen: Price list | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-169 | Screen: Waiting to pay | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-170 | Screen: Cash desk | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-171 | Screen: Get my ticket | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-172 | Screen: Kiosk | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-173 | Screen: Hospital today | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-174 | Screen: Check a staff badge | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-175 | Screen: Privacy requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-176 | Screen: Facility setup | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-177 | Screen: Staff records | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-178 | Screen: Insurance claims | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-179 | Screen: Sessions and access | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-180 | Screen: IT incidents | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-181 | Screen: Backups | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-182 | Screen: Audit search | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-183 | Screen: Accounts | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-184 | Screen: Staff attendance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-185 | Screen: Access and privileges | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-186 | Screen: Privacy and consent | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-187 | Screen: Devices and system health | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-188 | Screen: Administration | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-189 | Screen: Medication round | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-190 | Screen: Wards and beds | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-191 | Screen: Check round | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-192 | Screen: Doctor’s orders | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-193 | Screen: Awaiting my witness | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-194 | Screen: Duty timetable | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-195 | Screen: Nursing round | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-196 | Screen: Samples to collect | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-197 | Screen: Vital signs due | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-198 | Screen: Imaging requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-199 | Screen: Reports to write | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-200 | Screen: Reports to verify | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-201 | Screen: Screening review | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-202 | Screen: Critical findings | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-203 | Screen: Schedule | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-204 | Screen: Studies and images | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-205 | Screen: Radiation dose log | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-206 | Screen: Repeat and reject | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-207 | Screen: Registers | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-208 | Screen: Arrivals and scanning | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-209 | Screen: Release and payment | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-210 | Screen: Rooms and machines | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-211 | Screen: Dose badges | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-212 | Screen: Contrast and consumables | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-213 | Screen: Imaging | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-214 | Screen: Examinations | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-215 | Screen: Maintenance and QC | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-216 | Screen: Staff dose badges | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-217 | Screen: Scan reports | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-218 | Screen: Ultrasound | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-219 | Screen: Children in line | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-220 | Screen: Growth and vaccines | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-221 | Screen: Sick child and dosing | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-222 | Screen: Paediatrics | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-223 | Screen: Women in line | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-224 | Screen: Antenatal (ANC) | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-225 | Screen: Labour ward | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-226 | Screen: Pregnancy risk and labour | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-227 | Screen: After birth | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-228 | Screen: Obstetrics and gynaecology | src/drawn/spec.generated.json desks | N/A | desk heading in the drawing's screen list, not a page; the desk and its pages are present |
| P22-229 | Screen: Visitor check | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-230 | Screen: Scan staff badges | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-231 | Screen: Roll call | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-232 | Screen: Gate passes and vehicles | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-233 | Screen: Rounds, incidents and keys | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-234 | Screen: Security | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-235 | Screen: Reorder | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-236 | Screen: Purchase requisitions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-237 | Screen: Purchase orders | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-238 | Screen: Quotations | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-239 | Screen: Invoice matching | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-240 | Screen: Supplier categories | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-241 | Screen: Contracts | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-242 | Screen: Budgets | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-243 | Screen: Three-way match | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-244 | Screen: Supplier statements | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-245 | Screen: Quotes and deliveries | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-246 | Screen: Supplier follow-up and budgets | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-247 | Screen: Purchasing | src/drawn/spec.generated.json desks | N/A | desk heading in the drawing's screen list, not a page; the desk and its pages are present |
| P22-248 | Screen: Waiting casualties | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-249 | Screen: Resuscitation | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-250 | Screen: Triage | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-251 | Screen: Emergency patients | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-252 | Screen: Observation beds | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-253 | Screen: Mass casualty | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-254 | Screen: Emergency | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-255 | Screen: Theatre list | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-256 | Screen: Sterilisation | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-257 | Screen: Anaesthesia records | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-258 | Screen: Booking and readiness | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-259 | Screen: Instrument sets and sterilisers | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-260 | Screen: Operating theatre | src/drawn/spec.generated.json desks | N/A | desk heading in the drawing's screen list, not a page; the desk and its pages are present |
| P22-261 | Screen: Births | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-262 | Screen: Admissions and transfers | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-263 | Screen: Newborns | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-264 | Screen: Maternity | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-265 | Screen: Donors and units | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-266 | Screen: Blood requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-267 | Screen: Unit inventory | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-268 | Screen: Donors, reactions and discards | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-269 | Screen: Record corrections | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-270 | Screen: Duplicate records | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-271 | Screen: Request a merge | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-272 | Screen: Documents waiting | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-273 | Screen: Copies and paper files | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-274 | Screen: Medical records | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-275 | Screen: Cover checks | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-276 | Screen: Claims and shift report | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-277 | Screen: Transport | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-278 | Screen: Authorisations | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-279 | Screen: Payers, answers and appeals | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-280 | Screen: Insurance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-281 | Screen: Patient accounts | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-282 | Screen: Charges | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-283 | Screen: Invoices | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-284 | Screen: Billing | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-285 | Screen: Director approvals | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-286 | Screen: Ledger entries | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-287 | Screen: Bank reconciliation | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-288 | Screen: Waiting for my approval | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-289 | Screen: Expenses and bills | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-290 | Screen: Months and statements | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-291 | Screen: Billing setup | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-292 | Screen: Finance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-293 | Screen: Leave requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-294 | Screen: Rosters | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-295 | Screen: Expiring certificates | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-296 | Screen: Waiting for me | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-297 | Screen: Recruitment | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-298 | Screen: Contracts and letters | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-299 | Screen: Attendance and on-call | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-300 | Screen: Leave balances | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-301 | Screen: Pay changes | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-302 | Screen: Training | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-303 | Screen: Conduct and grievances | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-304 | Screen: Health and safety | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-305 | Screen: Exit and clearance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-306 | Screen: Access requests | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-307 | Screen: Human resources | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-308 | Screen: Monthly run | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-309 | Screen: Payroll exceptions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-310 | Screen: Bank files | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-311 | Screen: Pay approvals | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-312 | Screen: Changes this month | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-313 | Screen: Grades and deductions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-314 | Screen: Declarations and journal | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-315 | Screen: Final settlements and questions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-316 | Screen: Payroll | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-317 | Screen: Money | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-318 | Screen: Activity and departments | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-319 | Screen: Staff summary | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-320 | Screen: Action follow-up | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-321 | Screen: Announcements and delegation | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-322 | Screen: Director’s account | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-323 | Screen: Management | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-324 | Screen: Work orders | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-325 | Screen: Commissioning and safety | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-326 | Screen: Maintenance and calibration | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-327 | Screen: Biomedical engineering | src/drawn/spec.generated.json desks | N/A | desk heading in the drawing's screen list, not a page; the desk and its pages are present |
| P22-328 | Screen: Kitchen trays | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-329 | Screen: Meal delivery | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-330 | Screen: Meal production | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-331 | Screen: Kitchen | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-332 | Screen: Programme reports | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-333 | Screen: Vaccination sessions | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-334 | Screen: Malaria | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-335 | Screen: Disease surveillance | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-336 | Screen: Community work | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-337 | Screen: Health programmes | app/(staff)/desk/[screen].tsx | OK | title, steps, tabs, buttons from the drawing; lists show Not connected until a service exists |
| P22-338 | Form: Arrivals › Confirm arrival | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-339 | Form: Arrivals › Emergency: skip payment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-340 | Form: Register a patient › Register | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-341 | Form: Appointments › Book appointment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-342 | Form: Appointments › Patient has arrived | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-343 | Form: Appointments › Reschedule | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-344 | Form: Appointments › Cancel appointment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-345 | Form: Today’s patients › Call patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-346 | Form: Check-in points › Report a fault | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-347 | Form: Patient phone › Verify identity | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-348 | Form: Waiting room screen › Call next ticket | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-349 | Form: Patients › Start a visit today | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-350 | Form: Patients › Open the record | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-351 | Form: Patients › Book an appointment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-352 | Form: Patients › Print patient card | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-353 | Form: Patients › Release a copy | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-354 | Form: Patient documents › Sign document | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-355 | Form: Patient documents › Print or share | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-356 | Form: Messages › New message | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-357 | Form: Messages › Reply | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-358 | Form: Visitors › Sign a visitor in | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-359 | Form: Visitors › Sign visitor out | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-360 | Form: My workday › Check in or out | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-361 | Form: Tasks › New task | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-362 | Form: Tasks › Mark done | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-363 | Form: Tasks › Add a comment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-364 | Form: Tasks › Stop repeating | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-365 | Form: Handover › Write handover | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-366 | Form: Handover › Accept handover | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-367 | Form: Handover › Hand over the whole ward | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-368 | Form: Incidents › Report an incident | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-369 | Form: Incidents › Add follow-up | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-370 | Form: Incidents › Close after review | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-371 | Form: Team & roster › Ask to swap a shift | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-372 | Form: Reports › Send as PDF | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-373 | Form: Stock requests › New request | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-374 | Form: Stock requests › Submit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-375 | Form: Stock requests › Confirm receipt | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-376 | Form: Stock requests › Cancel request | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-377 | Form: Help › Report a problem | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-378 | Form: Emergency status › Declare an incident | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-379 | Form: Emergency access › Open a record in an emergency | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-380 | Form: Casualty board › Update casualty | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-381 | Form: Staff directory › New staff member | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-382 | Form: Staff directory › Update contact details | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-383 | Form: Staff directory › Record a certificate | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-384 | Form: Staff directory › Print work certificate | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-385 | Form: Staff directory › End employment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-386 | Form: Gate attendance › Check badge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-387 | Form: Offline sync › Send now | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-388 | Form: User manual › Report a problem | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-389 | Form: About › Report a problem | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-390 | Form: My shifts › Ask to swap | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-391 | Form: My leave › Request leave | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-392 | Form: Language and accessibility › Change preferences | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-393 | Form: Change PIN › Change PIN | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-394 | Form: Lock now › Lock the app | src/drawn/register20.tsx:219 and w-lock-now | BUILT | added 18 Dec; fields and wording from the drawing, EN+FR |
| P22-395 | Form: Sign out › Sign out | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-396 | Form: My performance › Ask for a review meeting | merge-phone-acts.cjs SHARED.perf | BUILT | added 18 Dec; fields and wording from the drawing, EN+FR |
| P22-397 | Form: My certifications › Add a certificate | merge-phone-acts.cjs SHARED.cert | BUILT | added 18 Dec; fields and wording from the drawing, EN+FR |
| P22-398 | Form: Find a patient › Search by number | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-399 | Form: Walk-in arrival › Send to cashier | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-400 | Form: Record vital signs › Save readings | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-401 | Form: Red flags › Acknowledge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-402 | Form: Room balance › Move a patient here | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-403 | Form: Clinical documents › Sign document | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-404 | Form: Clinical documents › Print or share | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-405 | Form: Report a fault › Report a fault | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-406 | Form: Consultation › Write note and diagnosis | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-407 | Form: Consultation › Order laboratory test | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-408 | Form: Consultation › Prescribe | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-409 | Form: Consultation › Finish consultation | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-410 | Form: Patient chart › Correct intake answers | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-411 | Form: Patients in line › Call patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-412 | Form: Results inbox › Mark read and act | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-413 | Form: Results inbox › Print result | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-414 | Form: Follow-ups › Record follow-up | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-415 | Form: Inpatients › Ward round note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-416 | Form: Inpatients › Discharge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-417 | Form: Inpatients › Confirm death | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-418 | Form: Inpatients › Move to another bed | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-419 | Form: Inpatients › Print ward round sheet | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-420 | Form: Ward round › Record the round | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-421 | Form: Ward round › Write care plan | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-422 | Form: Ward & beds › Admit to this ward | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-423 | Form: Orders & prescriptions › Answer pharmacy | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-424 | Form: Orders & prescriptions › Stop this order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-425 | Form: Referrals › New referral | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-426 | Form: Referrals › Send referral | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-427 | Form: Referrals › Print referral letter | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-428 | Form: Theatre today › Sign in | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-429 | Form: In theatre now › Time out | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-430 | Form: In theatre now › Sign out | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-431 | Form: Blood transfusion › Bedside check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-432 | Form: Blood transfusion › Start transfusion | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-433 | Form: Blood transfusion › Record observations | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-434 | Form: Blood transfusion › Complete | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-435 | Form: Blood transfusion › Report a reaction | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-436 | Form: Diet orders › New diet order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-437 | Form: Diet orders › Stop the order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-438 | Form: Collect specimen › Confirm collection | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-439 | Form: Enter results › Save result | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-440 | Form: Settings › Ask to change a setting | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-441 | Form: Results to validate › Validate and release | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-442 | Form: Results to validate › Send back | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-443 | Form: Samples on the bench › Accept sample | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-444 | Form: Samples on the bench › Reject sample | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-445 | Form: Critical results › Record the phone call | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-446 | Form: Blood bank › Record donation | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-447 | Form: Blood bank › Issue a unit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-448 | Form: Grouping and crossmatch › Record crossmatch | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-449 | Form: Test Catalog › Propose a change | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-450 | Form: Quality Control › Record control | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-451 | Form: Equipment › Log maintenance | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-452 | Form: Equipment › Report a fault | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-453 | Form: Reagents & Inventory › Receive a lot | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-454 | Form: Reagents & Inventory › Record use | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-455 | Form: Team & Tasks › Ask to swap a shift | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-456 | Form: Dispense › Dispense | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-457 | Form: Prescriptions › Verify | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-458 | Form: Prescriptions › Ask the doctor | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-459 | Form: Prescriptions › Propose a substitute | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-460 | Form: Prescriptions › Put on hold | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-461 | Form: Prescriptions › Release hold | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-462 | Form: Prescriptions › Print medicine label | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-463 | Form: Patient Medications › Add a pharmacy note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-464 | Form: Drug Information › Check an interaction | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-465 | Form: Medication Review › Record decision | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-466 | Form: Counselling › Record counselling | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-467 | Form: Drug Interactions › Check two medicines | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-468 | Form: Stock & Expiry › Use first | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-469 | Form: Stock & Expiry › Transfer to another point | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-470 | Form: Stock & Expiry › Count this batch | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-471 | Form: Returns & Waste › Return to supplier | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-472 | Form: Returns & Waste › Record destruction | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-473 | Form: Requests to approve › Approve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-474 | Form: Requests to approve › Reject | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-475 | Form: Suppliers › New supplier | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-476 | Form: Requests › Approve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-477 | Form: Requests › Reject | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-478 | Form: Picking › Pick | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-479 | Form: Picking › Issue | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-480 | Form: Picking › Undo pick | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-481 | Form: Items › New item | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-482 | Form: Items › Edit item profile | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-483 | Form: Scan › Find by barcode | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-484 | Form: Issue notes › Print issue note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-485 | Form: Ward par levels › Top up | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-486 | Form: Transfers › New transfer | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-487 | Form: Transfers › Approve and send | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-488 | Form: Transfers › Receive | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-489 | Form: Returns › Accept into stock | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-490 | Form: Loans and consignment › Record return | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-491 | Form: Batches and expiry › Use first | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-492 | Form: Stores and bins › Move stock | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-493 | Form: Cold chain › Record temperature | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-494 | Form: Cold chain › Report an excursion | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-495 | Form: Kits › Assemble a kit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-496 | Form: Receiving › Receive goods | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-497 | Form: Receiving › Inspect and release | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-498 | Form: Supplier returns › Record supplier credit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-499 | Form: Donations › Record donation | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-500 | Form: Stock counts › Freeze and start | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-501 | Form: Stock counts › Enter count | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-502 | Form: Stock counts › Sign the count | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-503 | Form: Adjustments › Approve adjustment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-504 | Form: Recall and quarantine › Trace and block | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-505 | Form: Recall and quarantine › Close recall | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-506 | Form: Disposal › Record destruction | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-507 | Form: Quality complaints › Send to supplier | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-508 | Form: Store inspections › Record inspection | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-509 | Form: Count reconciliation › Explain difference | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-510 | Form: Issued vs received › Resolve difference | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-511 | Form: Controlled register › Witnessed check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-512 | Form: Batch trace › Trace a batch | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-513 | Form: Invoice › Take payment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-514 | Form: Invoice › Defer payment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-515 | Form: Invoice › Ask for a discount | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-516 | Form: Invoice › Insurance settlement | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-517 | Form: Take payment › Take payment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-518 | Form: Take payment › Part payment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-519 | Form: My shift › Cash up and close | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-520 | Form: My shift › Print shift report | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-521 | Form: Direct payment › Take a direct payment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-522 | Form: Receipts & refunds › Print receipt | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-523 | Form: Receipts & refunds › Ask for a refund | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-524 | Form: Receipts & refunds › Cancel receipt | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-525 | Form: Receipts & refunds › Raise a credit note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-526 | Form: Refunds › Pay the refund | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-527 | Form: Check a document › Check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-528 | Form: Price list › Ask to change a price | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-529 | Form: Price list › Print price list | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-530 | Form: Get my ticket › Get my ticket | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-531 | Form: Get my ticket › I am new | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-532 | Form: Get my ticket › Urgent help | src/drawn/custom.tsx:293 | BUILT | added 18 Dec; fields and wording from the drawing, EN+FR |
| P22-533 | Form: Hospital today › Print today’s summary | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-534 | Form: Check a staff badge › Check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-535 | Form: Privacy requests › Decide | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-536 | Form: Facility setup › Change setting | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-537 | Form: Staff records › New staff member | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-538 | Form: Staff records › Update contact details | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-539 | Form: Staff records › Record a certificate | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-540 | Form: Staff records › Print work certificate | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-541 | Form: Staff records › End employment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-542 | Form: Insurance claims › Send claim | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-543 | Form: Sessions and access › End this session | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-544 | Form: IT incidents › Resolve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-545 | Form: Backups › Ask for a restore test | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-546 | Form: Audit search › Search the audit trail | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-547 | Form: Accounts › New account | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-548 | Form: Accounts › Change job | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-549 | Form: Accounts › Reset PIN | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-550 | Form: Accounts › Disable account | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-551 | Form: Accounts › Enable account | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-552 | Form: Medication round › Give dose | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-553 | Form: Medication round › Give with witness | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-554 | Form: Medication round › Not given | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-555 | Form: Wards and beds › Ward round note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-556 | Form: Wards and beds › Report a death to the doctor | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-557 | Form: Wards and beds › Move to another bed | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-558 | Form: Wards and beds › Print ward round sheet | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-559 | Form: Check round › Record the round | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-560 | Form: Check round › Write care plan | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-561 | Form: Doctor’s orders › Acknowledge order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-562 | Form: Doctor’s orders › Mark carried out | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-563 | Form: Awaiting my witness › Confirm as witness | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-564 | Form: Duty timetable › Ask for a change | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-565 | Form: Imaging requests › Accept request | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-566 | Form: Imaging requests › Return request | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-567 | Form: Reports to write › Write report | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-568 | Form: Reports to verify › Verify and release | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-569 | Form: Screening review › Decide | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-570 | Form: Critical findings › Record the phone call | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-571 | Form: Schedule › Book appointment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-572 | Form: Schedule › Patient has arrived | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-573 | Form: Schedule › Reschedule | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-574 | Form: Schedule › Cancel appointment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-575 | Form: Studies and images › Release to the patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-576 | Form: Radiation dose log › Add a dose | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-577 | Form: Radiation dose log › Print dose log | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-578 | Form: Repeat and reject › Record a repeat | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-579 | Form: Registers › Print register | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-580 | Form: Arrivals › Record arrival | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-581 | Form: Examinations › Record exam | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-582 | Form: Examinations › Repeat or reject an image | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-583 | Form: Rooms and machines › Report a fault | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-584 | Form: Maintenance and QC › Log maintenance | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-585 | Form: Maintenance and QC › Report a fault | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-586 | Form: Contrast and consumables › Record use | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-587 | Form: Staff dose badges › Record reading | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-588 | Form: Children in line › Call patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-589 | Form: Women in line › Call patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-590 | Form: Antenatal (ANC) › Record visit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-591 | Form: Labour ward › Decide delivery | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-592 | Form: Visitor check › Check visitor | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-593 | Form: Scan staff badges › Check badge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-594 | Form: Reorder › Create requisition | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-595 | Form: Purchase requisitions › Approve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-596 | Form: Purchase requisitions › Refuse | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-597 | Form: Purchase requisitions › Create purchase order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-598 | Form: Purchase orders › Send order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-599 | Form: Quotations › Choose supplier | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-600 | Form: Invoice matching › Record decision | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-601 | Form: Supplier categories › Add a category | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-602 | Form: Contracts › Start renewal | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-603 | Form: Budgets › Ask for more budget | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-604 | Form: Three-way match › Record decision | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-605 | Form: Supplier statements › Confirm statement | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-606 | Form: Waiting casualties › New casualty | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-607 | Form: Waiting casualties › Assess now | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-608 | Form: Resuscitation › Record intervention | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-609 | Form: Resuscitation › Decide where the patient goes | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-610 | Form: Triage › Set priority | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-611 | Form: Triage › Triage again | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-612 | Form: Theatre list › Sign in | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-613 | Form: In theatre now › Operation note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-614 | Form: In theatre now › Recovery check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-615 | Form: In theatre now › Send to the ward | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-616 | Form: Sterilisation › Record result | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-617 | Form: Anaesthesia records › Record observation | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-618 | Form: Labour ward › Record partograph | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-619 | Form: Labour ward › Call the doctor | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-620 | Form: Labour ward › Record the birth | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-621 | Form: Labour ward › Postnatal check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-622 | Form: Births › Register birth | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-623 | Form: Grouping and crossmatch › Issue the unit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-624 | Form: Grouping and crossmatch › Unit came back unused | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-625 | Form: Grouping and crossmatch › Report a reaction | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-626 | Form: Donors and units › Record a donation | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-627 | Form: Donors and units › Test the unit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-628 | Form: Donors and units › Discard the unit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-629 | Form: Donors and units › Call a donor | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-630 | Form: Record corrections › New correction request | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-631 | Form: Record corrections › Approve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-632 | Form: Record corrections › Reject | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-633 | Form: Duplicate records › Send for merge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-634 | Form: Duplicate records › Not the same person | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-635 | Form: Duplicate records › Approve the merge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-636 | Form: Request a merge › Request merge | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-637 | Form: Cover checks › New cover check | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-638 | Form: Cover checks › Record cover | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-639 | Form: Cover checks › Record permission | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-640 | Form: Claims and shift report › New claim | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-641 | Form: Claims and shift report › Send claim | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-642 | Form: Claims and shift report › Record the insurer’s answer | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-643 | Form: Claims and shift report › Correct and send again | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-644 | Form: Transport › Start trip | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-645 | Form: Transport › End trip | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-646 | Form: Patient accounts › Raise invoice | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-647 | Form: Patient accounts › Print statement | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-648 | Form: Director approvals › Approve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-649 | Form: Director approvals › Refuse | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-650 | Form: Ledger entries › New journal entry | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-651 | Form: Ledger entries › Post entry | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-652 | Form: Bank reconciliation › Match lines | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-653 | Form: Leave requests › Approve | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-654 | Form: Leave requests › Refuse | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-655 | Form: Rosters › Fill a shift | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-656 | Form: Rosters › Publish roster | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-657 | Form: Expiring certificates › Send reminder | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-658 | Form: Monthly run › Add an adjustment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-659 | Form: Monthly run › Send for approval | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-660 | Form: Payroll exceptions › Accept or correct | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-661 | Form: Bank files › Prepare file | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-662 | Form: Bank files › Release payslips | merge-phone-acts.cjs (confirm-only) | BUILT | added 18 Dec; fields and wording from the drawing, EN+FR |
| P22-663 | Form: Hospital today › Add a note | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-664 | Form: Work orders › Start work | merge-phone-acts.cjs (confirm-only) | BUILT | added 18 Dec; fields and wording from the drawing, EN+FR |
| P22-665 | Form: Work orders › Close work order | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-666 | Form: Equipment › Add equipment | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-667 | Form: Equipment › Record calibration | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-668 | Form: Equipment › Retire | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-669 | Form: Kitchen trays › Mark ready | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-670 | Form: Kitchen trays › Give to the patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-671 | Form: Meal delivery › Mark delivered | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-672 | Form: Programme reports › Submit report | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-673 | Form: Vaccination sessions › Record a child | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-674 | Form: Vaccination sessions › Close the session | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-675 | Form: Follow-ups › Enrol a patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-676 | Form: Follow-ups › Record the visit | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
| P22-677 | Form: Follow-ups › Trace a missed patient | app/(staff)/desk/form.tsx | OK | fields, choices and required marks from the drawing |
