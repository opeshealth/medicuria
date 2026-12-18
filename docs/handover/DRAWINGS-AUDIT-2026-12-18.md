# Drawings audit, 18 December 2026 (drawings 3,4,7,9–12,15–22)

Method: every checklist line of each `*.INTEGRATION.md` (excluding "Once") was given an ID (`<drawing>-S/F/D<nnn>` = screen/form/document). The drawn label (last meaningful segment) was searched in apps/web source. **Built** = label in a file inside a folder that renders the drawing wrapper `DwN`; **Drawn-only** = that file also carries a "Not connected" panel; **Old-CSS?** = label found only outside drawn folders (likely old screen or shared label — verify); **Missing** = label nowhere in apps/web. Heuristic text match: verify before quoting as exact. "› 2" documents map to the screen's detail/preview dialog, so a Built screen label does not prove its dialog exists.

## Totals

| Built | Drawn-only | Detail (verify) | Old-CSS? | Missing |
|---|---|---|---|---|
| 963 | 365 | 236 | 115 | 147 |

| Drawing | Built | Drawn-only | Detail (verify) | Old-CSS? | Missing | Reuse engine |
|---|---|---|---|---|---|---|
| 3-nurse | 91 | 43 | 0 | 6 | 2 | components/dashboards (nurse drawn pages) |
| 4-reception | 18 | 216 | 0 | 0 | 0 | reception drawn pages |
| 7-stock-office | 80 | 1 | 27 | 11 | 77 | stock-office drawn pages |
| 9-hr | 71 | 24 | 17 | 0 | 3 | lib/hr/people/catalogue.ts |
| 10-emergency | 23 | 2 | 41 | 23 | 0 | emergency drawn pages |
| 11-payroll | 35 | 4 | 13 | 11 | 2 | payroll drawn pages |
| 12-director | 32 | 5 | 5 | 16 | 3 | DirectorWorkspace |
| 15-administration-it | 159 | 7 | 27 | 4 | 10 | lib/identity-and-access/admin-it/spec.ts |
| 16-blood-bank-mortuary | 73 | 4 | 15 | 0 | 0 | components/drawn-support/register (spec16) |
| 17-insurance-referrals-transport | 85 | 4 | 18 | 0 | 2 | components/drawn-support/register (spec17) |
| 18-support-services-clinics | 79 | 6 | 17 | 1 | 9 | components/support-clinics (spec-18) |
| 19-health-programmes | 156 | 8 | 35 | 1 | 11 | lib/programmes/drawn/spec.generated.ts |
| 20-patient-portal-staff-phone | 21 | 36 | 8 | 14 | 26 | portal drawn pages |
| 21-records-corrections | 36 | 5 | 13 | 28 | 2 | components/support-clinics (spec-21) |
| 22-account-recovery-and-role | 4 | 0 | 0 | 0 | 0 | staff-signin drawn-22 pages |

## Not built (build first; reuse engine per drawing)

### 3-nurse — 8 items; engine: components/dashboards (nurse drawn pages)

- 3-F001 Team & roster › Cover & swaps (1) › Ask for a swap — Old-CSS? (apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx)
- 3-F002 Équipe et planning › Ask for a swap — Old-CSS? (apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx)
- 3-F003 Signaler un décès au médecin — Missing
- 3-F004 Report a death to the doctor — Missing
- 3-F005 Team & roster › Ask for a swap — Old-CSS? (apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx)
- 3-D015 Team & roster › All staff (6) › 2 — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 3-D016 Team & roster › Cover & swaps (1) › 2 — Old-CSS? (apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx)
- 3-D028 Équipe et planning › All staff (6) › 2 — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)

### 4-reception — 0 items; engine: reception drawn pages


### 7-stock-office — 115 items; engine: stock-office drawn pages

- 7-S030 My work › REQ-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S035 My work › My work › Picking queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S036 My work › My work › Receiving queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S037 My work › My work › Return queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S038 My work › My work › Transfer queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S039 My work › My work › Count and disposal queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S040 Approval queue — Old-CSS? (apps/web/app/workforce/stores/approval-queue/page.tsx)
- 7-S052 My work › Approval queue — Old-CSS? (apps/web/app/workforce/stores/approval-queue/page.tsx)
- 7-S054 My work › My work › Inspection queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S055 Request queue › REQ-# — Detail (register found; verify record page) (apps/web/components/stock-office/StockOfficePages.tsx)
- 7-S057 Approval queue › IV cannula #G — Detail (register found; verify record page) (apps/web/app/workforce/stores/approval-queue/page.tsx)
- 7-S058 Reorder › Ceftriaxone #g injection — Detail (register found; verify record page) (apps/web/components/stock-office/stock-office-text.ts)
- 7-S059 Reorder › Ultrasound gel #mL — Detail (register found; verify record page) (apps/web/components/stock-office/stock-office-text.ts)
- 7-S064 My work › Comparison for PR-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S067 My work › My work › Quotation queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S068 My work › My work › Order queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S069 My work › My work › Delivery queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S070 My work › My work › Invoice queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S074 Budgets › Category budget Medicines — Missing
- 7-S075 Budgets › Category budget Imaging supplies — Missing
- 7-S076 Reports › CENAME Littoral — Missing
- 7-S077 Reports › Sotramed Cameroun — Detail (register found; verify record page) (apps/web/components/drawn-support/register/RegisterPage.tsx)
- 7-S078 My work › Douala Office Supplies — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S079 My work › PR-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S082 My work › My work › Quotation queue #› Buying queue # — Missing
- 7-S084 My work › PO-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S085 My work › Supplier invoice SI-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S088 Budgets › PO-# — Detail (register found; verify record page) (apps/web/components/stock-office/stock-office-text.ts)
- 7-S089 Budgets › PO-# (2) — Detail (register found; verify record page) (apps/web/components/stock-office/stock-office-text.ts)
- 7-S091 My requests — Old-CSS? (apps/web/app/workforce/stores/my-requests/page.tsx)
- 7-S092 Deliveries to confirm — Old-CSS? (apps/web/app/workforce/stores/deliveries-to-confirm/page.tsx)
- 7-S095 My work › My work › Top-up queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S098 My requests › My requests — Old-CSS? (apps/web/app/workforce/stores/my-requests/page.tsx)
- 7-S100 My work › My requests — Old-CSS? (apps/web/app/workforce/stores/my-requests/page.tsx)
- 7-S101 My work › My work › Top-up queue #› Request queue # — Missing
- 7-S102 My work › My work › Top-up queue #› Delivery queue # — Missing
- 7-S105 My work › My work › Sign-off queue # — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 7-S106 Approval queue › PO-# — Detail (register found; verify record page) (apps/web/app/workforce/stores/approval-queue/page.tsx)
- 7-S107 Approval queue › CENAME Littoral — Missing
- 7-S108 My work › My work › Sign-off queue #› Approval queue # — Missing
- 7-S109 Approval queue › CENAME Littoral (2) — Missing
- 7-S110 Approval queue › Insulin, soluble #mL — Detail (register found; verify record page) (apps/web/app/workforce/stores/approval-queue/page.tsx)
- 7-S111 Approval queue › CENAME Littoral (3) — Missing
- 7-S112 Approval queue › CENAME Littoral (4) — Missing
- 7-S113 Approval queue › CENAME Littoral (5) — Missing
- 7-S114 Approval queue › CENAME Littoral (6) — Missing
- 7-S115 Approval queue › CENAME Littoral (7) — Missing
- 7-S116 Approval queue › CENAME Littoral (8) — Missing
- 7-S117 Approval queue › CENAME Littoral (9) — Missing
- 7-S118 My work › Sterile surgical gown — Missing
- 7-F003 Urgent or after-hours issue — Missing
- 7-F005 New loan or consignment — Missing
- 7-F007 Receive goods: PO-0088 — Missing
- 7-F012 Report a suspect product — Missing
- 7-F014 Prepare Count reconciliation — Missing
- 7-F015 Prepare Issued vs received — Missing
- 7-F016 Prepare Controlled register — Missing
- 7-F017 Count the cupboard — Missing
- 7-F018 Prepare Batch trace — Missing
- 7-F019 Pick REQ-0206 — Missing
- 7-F020 Inspect RET-0012 — Missing
- 7-F021 Accept TR-0031 — Missing
- 7-F022 Count SC-0019 — Missing
- 7-F023 Approve DSP-0007 — Missing
- 7-F024 Set par level — Missing
- 7-F025 New item — Old-CSS? (apps/web/components/billing-and-cashier/cx/PriceListPage.tsx)
- 7-F026 Add bin — Missing
- 7-F027 New kit — Missing
- 7-F028 Register supplier — Missing
- 7-F029 Add supplier category — Missing
- 7-F030 Approve ADJ-0044 — Missing
- 7-F031 Reject ADJ-0044 — Missing
- 7-F033 Prepare Three-way match — Missing
- 7-F034 Prepare Ward consumption — Missing
- 7-F035 Prepare Supplier statements — Missing
- 7-F036 Enter statement total — Missing
- 7-F037 Prepare Stock and accounts — Missing
- 7-F038 Enter account balance — Missing
- 7-F039 Change rules — Old-CSS? (apps/web/components/billing-and-cashier/cx/Insurance.tsx)
- 7-F041 Add subcategory — Missing
- 7-F042 Add store — Missing
- 7-F043 Edit MED-002 — Missing
- 7-F044 Approve REQ-0207 — Missing
- 7-F045 Reject REQ-0207 — Missing
- 7-F046 New disposal — Missing
- 7-F047 Edit CON-004 — Missing
- 7-F048 Edit MED-005 — Missing
- 7-F049 Edit CON-002 — Missing
- 7-F050 Edit IMG-002 — Missing
- 7-F051 New purchase requisition — Missing
- 7-F052 Supplier invoice: choose the order — Missing
- 7-F053 Add quotation — Missing
- 7-F054 Choose Douala Office Supplies — Missing
- 7-F055 Match SI-4410 — Missing
- 7-F057 Suspend CENAME Littoral — Missing
- 7-F058 Edit CENAME Littoral — Missing
- 7-F059 Add or renew document — Missing
- 7-F060 Suspend Sotramed Cameroun — Missing
- 7-F061 Edit Sotramed Cameroun — Missing
- 7-F062 Suspend BioLab Afrique — Missing
- 7-F063 Edit BioLab Afrique — Missing
- 7-F064 Suspend Douala Office Supplies — Missing
- 7-F065 Edit Douala Office Supplies — Missing
- 7-F066 Cancel PO-0089 — Missing
- 7-F067 Add item — Old-CSS? (apps/web/lib/stock-requests/labels.ts)
- 7-F068 Add a kit — Missing
- 7-F069 Return stock — Missing
- 7-F070 Send request — Old-CSS? (apps/web/components/dashboards/doctor/drawn/ProfileTabs.tsx)
- 7-F071 Save draft — Old-CSS? (apps/web/components/billing-and-cashier/cx/Insurance.tsx)
- 7-F072 Set budget — Missing
- 7-F073 Approve PO-0089 — Missing
- 7-F074 Reject PO-0089 — Missing
- 7-F075 Approve PR-0053 — Missing
- 7-F076 Reject PR-0053 — Missing
- 7-D002 Finance posting, December 2026 — Missing

### 9-hr — 20 items; engine: lib/hr/people/catalogue.ts

- 9-S015 My work › Aline Meka — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S018 My work › Aline Meka (2) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S019 Waiting for me › Clarisse Fotso — Detail (register found; verify record page) (apps/web/components/drawn-support/support-text.ts)
- 9-S020 Waiting for me › Clarisse Fotso (2) — Detail (register found; verify record page) (apps/web/components/drawn-support/support-text.ts)
- 9-S037 Waiting for me › Clarisse Fotso (3) — Detail (register found; verify record page) (apps/web/components/drawn-support/support-text.ts)
- 9-S038 Waiting for me › Clarisse Fotso (4) — Detail (register found; verify record page) (apps/web/components/drawn-support/support-text.ts)
- 9-S039 Waiting for me › Clarisse Fotso (5) — Detail (register found; verify record page) (apps/web/components/drawn-support/support-text.ts)
- 9-S040 Waiting for me › Clarisse Fotso (6) — Detail (register found; verify record page) (apps/web/components/drawn-support/support-text.ts)
- 9-S048 My work › Hervé Kenfack — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S049 My work › Hervé Kenfack (2) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S050 My work › Hervé Kenfack (3) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S051 My work › Hervé Kenfack (4) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S052 My work › Hervé Kenfack (5) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S053 My work › Yves Ekambi — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S054 My work › Yves Ekambi (2) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S055 My work › Yves Ekambi (3) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 9-S057 Waiting for me › Waiting for me › Medical fitness and vaccinations #› Clarisse Fotso — Missing
- 9-S058 Health and safety › Health and safety › Medical fitness and vaccinations #records · #waiting › Clarisse Fotso — Missing
- 9-S059 Health and safety › Clarisse Fotso — Detail (register found; verify record page) (apps/web/components/hr/people/StaffFile.tsx)
- 9-F009 Edit QUA-1001 — Missing

### 10-emergency — 64 items; engine: emergency drawn pages

- 10-S007 My work › Unknown patient PROV-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 10-S010 Emergency patients › Unknown patient PROV-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S012 My work › Unknown patient PROV-# (2) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 10-S013 My work › Unknown patient PROV-# (3) — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 10-S015 Shift handover › Shift handover H-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S016 Shift handover › Solange Abena — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S018 Shift handover › Solange Abena (2) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S019 Shift handover › Solange Abena (3) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S020 Shift handover › Solange Abena (4) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S021 Shift handover › Solange Abena (5) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S022 Shift handover › Solange Abena (6) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S023 Shift handover › Solange Abena (7) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S024 Shift handover › Solange Abena (8) — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 10-S031 Resuscitation › Unknown patient PROV-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S032 Observation beds › Solange Abena — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S033 Leaving the department › Rosine Kamga — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S034 Stock requests › REQ-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S036 Resuscitation › Unknown patient PROV-# (2) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S037 Resuscitation › Unknown patient PROV-# (3) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S038 Resuscitation › Unknown patient PROV-# (4) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S039 Resuscitation › Unknown patient PROV-# (5) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S040 Resuscitation › Unknown patient PROV-# (6) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S041 Resuscitation › Unknown patient PROV-# (7) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S042 Resuscitation › Unknown patient PROV-# (8) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S044 Observation beds › Solange Abena (2) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S045 Observation beds › Solange Abena (3) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S046 Observation beds › Solange Abena (4) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S047 Observation beds › Solange Abena (5) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S048 Observation beds › Solange Abena (6) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S049 Observation beds › Solange Abena (7) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S050 Observation beds › Solange Abena (8) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S052 Leaving the department › Rosine Kamga (2) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S053 Leaving the department › Rosine Kamga (3) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S054 Leaving the department › Rosine Kamga (4) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S055 Leaving the department › Rosine Kamga (5) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S056 Leaving the department › Rosine Kamga (6) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S057 Leaving the department › Rosine Kamga (7) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S058 Leaving the department › Rosine Kamga (8) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S059 Resuscitation › Unknown patient PROV-# (9) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S060 Observation beds › Solange Abena (9) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S061 Leaving the department › Rosine Kamga (9) — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 10-S062 Reports and registers — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-config.ts)
- 10-S063 Emergency settings — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-config.ts)
- 10-S064 Emergency settings › Emergency settings — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-config.ts)
- 10-S065 Emergency settings › Emergency settings (2) — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-config.ts)
- 10-S066 Emergency settings › Emergency settings (3) — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-config.ts)
- 10-S067 Emergency settings › Emergency settings (4) — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-config.ts)
- 10-F001 Ambulance pre-alert — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F002 Identity and contacts — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F003 Link to an existing record — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F004 Attach file — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F005 Write handover — Old-CSS? (apps/web/components/dashboards/doctor/drawn/DoctorHandover.tsx)
- 10-F006 Reassessment — Old-CSS? (apps/web/app/ui/printables/catalog-emr.json)
- 10-F007 Second opinion on priority — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F010 Start resuscitation — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F011 Change bed — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F012 Back to treatment — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F015 Care note — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F016 Timed entry — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F017 End resuscitation — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F018 Record dose given — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F019 Observation review — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F020 Declare incident alert — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)
- 10-F021 Declare mass casualty — Old-CSS? (apps/web/components/dashboards/triage/emergency/ed-forms.ts)

### 11-payroll — 26 items; engine: payroll drawn pages

- 11-S027 Approvals › Overtime OT-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S028 Staff pay files › Aline Ngo Bassong — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S029 Salary structures › A#· Support staff — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S030 Allowances › Allowance AL-T# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S031 Overtime › Overtime OT-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S032 Changes this month › Change of the month ADJ-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S033 Advances and court › Advance or deduction LN-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S034 Account changes › Account change ACC-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S035 Pay questions › Question Q-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S036 Part-month pay › Joseph Ekwalla — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S037 Final settlement calculation › Paul Essono — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S038 Bank file layouts › Sample bank — Missing
- 11-S040 Salary structures › Aline Meka — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-S042 Salary structures › Allowance AL-T# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 11-F001 Calculate a month — Old-CSS? (apps/web/lib/hr/pay-i18n.ts)
- 11-F002 Propose a grade — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F003 New allowance type — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F004 Give an allowance — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F006 Change of the month — Old-CSS? (apps/web/lib/hr/pay-i18n.ts)
- 11-F007 Advance or deduction — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F008 Propose new rates — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F011 New settlement — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F012 Add a bank — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F013 Change grade or step — Old-CSS? (apps/web/components/hr/pay/forms.tsx)
- 11-F015 Change grade A1 — Missing
- 11-F022 Ask about my pay — Old-CSS? (apps/web/components/hr/pay/forms.tsx)

### 12-director — 24 items; engine: DirectorWorkspace

- 12-S017 My work › December payroll, #staff — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 12-S025 Approvals › December payroll, #staff — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 12-S026 Money › Closing of # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 12-S028 Supplies › Anaesthesia consumables, #months — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 12-S029 Quality and safety › Patient fall in ward B — Missing
- 12-S030 Reports › Monthly activity report to the district — Missing
- 12-S031 Director’s account › # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 12-F001 New action — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F003 Review emergency access — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F004 Mark done — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F005 New announcement — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F006 Name an acting director — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F007 Record an entry — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F010 Ask for more information — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-F011 Change head of department — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D002 Revenue this month — Missing
- 12-D003 Cash and bank — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D004 Owed by insurers — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D005 Owed to suppliers — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D007 Emergencies — Old-CSS? (apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx)
- 12-D010 Employed — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D011 On duty now — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D012 On leave today — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 12-D013 Posts vacant — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)

### 15-administration-it — 41 items; engine: lib/identity-and-access/admin-it/spec.ts

- 15-S019 My work › Yves Kamdem — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 15-S023 Staff accounts › Alice Tabi — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S024 Onboarding and verification › Yves Kamdem — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S026 Clinical privileges › Dr Paul Manga — Detail (register found; verify record page) (apps/web/components/identity-and-access/ScreensWorkbench.tsx)
- 15-S027 Access reviews › Marc Ondoa — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 15-S028 Sessions and devices signed in › Alice Tabi — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S029 Emergency access review › Dr Paul Manga — Detail (register found; verify record page) (apps/web/components/identity-and-access/ScreensWorkbench.tsx)
- 15-S030 Access requests › Alice Tabi — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S031 Facility hierarchy › Padre Pio Hospital — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S033 Service catalogue › General consultation — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 15-S034 Configuration changes › Cashier shift length #h → #h — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S035 Forms and document templates › Discharge summary — Old-CSS? (apps/web/app/ui/catalog/screen-contract.mjs)
- 15-S044 Audit search › Alice Tabi — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 15-S045 Clinical record history › Consultation PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S046 Retention, holds and disposal › Cashier receipts # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S047 Consent directives › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S058 Terminology › ICD-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 15-S059 Formulary › Paracetamol — Old-CSS? (apps/web/lib/synthetic-preview/backend.mjs)
- 15-S060 Clinical rule packages › Allergy and interaction checks — Missing
- 15-S061 Content validation › Allergy and interaction checks — Missing
- 15-S087 Devices and gateways › Vital signs monitor VS-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 15-S088 Device enrolment and mapping › SN-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 15-S089 Patient and device links › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S090 Device data held back › RAW-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S092 Developer applications › Lab analyser bridge — Missing
- 15-S093 Message monitor › c-# — Detail (register found; verify record page) (apps/web/lib/app-shell/job-nav.json)
- 15-S094 Mapping and contract checks › Lab result to OHN — Missing
- 15-S095 Held messages and replay › result.verified # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S096 Offline and pending changes › PP-#observations — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S097 Sync conflicts › PP-#contact — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S098 Ownership transfer and history › Ward server A — Missing
- 15-S099 Service interruptions › Internet link — Missing
- 15-S101 IT incidents › Slow operations service — Missing
- 15-S102 Backups › # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S103 Recovery › # — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 15-S104 Delivery failures › Appointment reminder — Missing
- 15-S105 Sites and cells › Padre Pio Hospital — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-S106 New hospital set-up › New clinic — Old-CSS? (apps/web/lib/nutrition/i18n.ts)
- 15-S107 Version rollout › # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 15-D012 Data erasure requests (security officer, director, admin): record, approve by another person, carry out. — Missing
- 15-D013 Module competency (admin, content lead, director): add, confirm by another person, withdraw. — Missing

### 16-blood-bank-mortuary — 15 items; engine: components/drawn-support/register (spec16)

- 16-S013 My work › Paul Ndi — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S017 Donors and collection › Paul Ndi — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec16.ts)
- 16-S018 Unit intake and screening › Donor DON-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S019 Blood unit inventory › U-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S020 Blood requests › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec16.ts)
- 16-S021 Compatibility and reservation › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S022 Issue and return › U-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S023 Transfusion reactions › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S024 Discard register › U-# — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec16.ts)
- 16-S030 Bedside verification › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S031 Transfusion monitoring › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S044 Mortuary intake › Ebenezer Tamba — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec16.ts)
- 16-S045 Storage and custody transfer › Ebenezer Tamba — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S046 Release review › Ebenezer Tamba — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 16-S047 Handover record › Ebenezer Tamba — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)

### 17-insurance-referrals-transport — 20 items; engine: components/drawn-support/register (spec17)

- 17-S018 Eligibility › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S019 Authorisation requests › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S020 Authorisation tracking › PA-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S021 Claim preparation › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S022 Submission and answers › CLM-# — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec17.ts)
- 17-S023 Appeals and settlement › CLM-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S032 Referral preparation › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S033 Referral worklist › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S034 Acceptance › RFL-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S035 Follow-up and closure › RPR-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S039 Transition handover › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S040 Transport requests › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec17.ts)
- 17-S049 Dispatch board › AMB-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S050 Dispatch assignment › TRQ-# — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec17.ts)
- 17-S051 Trips and handover › ASN-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S052 Delays and exceptions › AMB-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 17-S053 Fleet › LT-#AA — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec17.ts)
- 17-S057 Vehicle checks › AMB-# — Detail (register found; verify record page) (apps/web/components/drawn-support/register/spec17.ts)
- 17-D005 Trip costs (dispatcher, crew, director): add, approve by another person. — Missing
- 17-D006 Referral follow-up: Escalate and Answered steps. — Missing

### 18-support-services-clinics — 27 items; engine: components/support-clinics (spec-18)

- 18-S009 My work › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 18-S013 Patients and diets › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 18-S014 Diet orders › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 18-S016 Meal delivery › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S027 Obstetrics and gynaecology › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S028 Paediatrics and neonatology › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S029 Cardiology › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S030 Dentistry › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S031 Dermatology › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S032 Chronic disease and endocrinology › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S033 Oncology › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S034 Rehabilitation › PP-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S035 Work orders › Suction pump # — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S043 Equipment register › Ultrasound # — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S044 Commissioning › Ultrasound # — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S045 Maintenance records › WO-# — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S046 Return to service or retirement › Suction pump # — Detail (register found; verify record page) (apps/web/components/support-clinics/spec-18.ts)
- 18-S051 Hospital operations › Outpatient visits — Missing
- 18-S052 Clinical analytics › Antenatal fourth visit — Missing
- 18-S064 Report catalogue › Monthly activity — Old-CSS? (apps/web/components/statistics/i18n-reports.ts)
- 18-S065 Prepare and submit reports › Monthly disease report — Missing
- 18-S071 Data needing attention › Missing sex — Missing
- 18-S072 Report archive › Monthly disease report October — Missing
- 18-S073 Report forms › Monthly disease report — Missing
- 18-D003 Meal substitutions, Kitchen incidents (diet, kitchen). — Missing
- 18-D004 Indicators and Report schedules (statistician, director, department head). — Missing
- 18-D005 Diet orders: Change the diet. Work orders: Escalate overdue, Resume work. — Missing

### 19-health-programmes — 47 items; engine: lib/programmes/drawn/spec.generated.ts

- 19-S015 My work › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 19-S020 Fever screening › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S021 Malaria test and result › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S022 Malaria case register › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S023 Case classification › MAL-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S024 Treatment and care plan › MAL-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S025 Severe case admission › MAL-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S026 Outcome and follow-up › MAL-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S027 Malaria prevention in pregnancy › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S028 Malaria vaccine › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S044 Disease surveillance › Cholera — Missing
- 19-S046 Notifiable case › Measles — Missing
- 19-S047 Case list › Measles — Missing
- 19-S048 Notifiable laboratory results › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S049 Investigation and assignment › MAL-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S050 Contacts and exposure › NOT-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S051 Outcome, death and referral link › NOT-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S052 Weekly and zero reporting › #W# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S053 Facility malaria report › November # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S055 Test and medicine stock › Rapid tests — Missing
- 19-S062 Community and event surveillance › Bonanjo — Missing
- 19-S063 Community interventions › Bonanjo — Missing
- 19-S064 Community visits › Bonanjo — Missing
- 19-S078 My work › Health ID and coverage lookup — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 19-S080 Coverage dashboard › Patients covered — Old-CSS? (apps/web/components/billing-and-cashier/cx/Insurance.tsx)
- 19-S081 Health ID and coverage lookup › OHN-# — Detail (register found; verify record page) (apps/web/lib/app-shell/job-nav.json)
- 19-S082 Assisted enrolment › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/job-nav.json)
- 19-S083 Coverage on service date › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S084 Benefit estimate › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S085 Pre-authorisation and reservation › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S086 Check-in coverage exceptions › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S087 Covered services used › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S088 Waiver and social support › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S089 Membership and renewal › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S090 Coverage complaints and appeals › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S091 Use and access report › November # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S102 Charges, invoices and claims › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 19-S106 Credit notes and recoveries › CLM-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S108 Financing and spending report › November # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S119 National exchange connection › PPH-DLA — Missing
- 19-S120 Data sharing and consent › Disease reports — Missing
- 19-S121 Code and national mappings › Malaria confirmed — Missing
- 19-S122 Outgoing messages and receipts › Weekly report W# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S123 Exchange errors › OBX-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 19-S125 Exchange reconciliation and ownership › November # — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-S126 Patient linkage and merge review › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 19-D003 Cover tariffs (finance, coverage, director): propose, approve by another person, retire. — Missing

### 20-patient-portal-staff-phone — 48 items; engine: portal drawn pages

- 20-S013 My work › Consultation with Dr Ewane — Missing
- 20-S017 My care › Consultation with Dr Ewane — Missing
- 20-S018 My health record › Allergy: penicillin — Missing
- 20-S019 My appointments › General consultation — Old-CSS? (apps/web/components/analytics/director/DirectorWorkspace.tsx)
- 20-S020 Messages to the care team › My doctor — Missing
- 20-S021 Family access › Sarah Tamba — Detail (register found; verify record page) (apps/web/components/patient-portal/portal-text.ts)
- 20-S022 My bills › FAC-# — Detail (register found; verify record page) (apps/web/components/patient-portal/portal-text.ts)
- 20-S025 My tasks — Old-CSS? (apps/web/components/nursing/MyNursingTasks.tsx)
- 20-S026 Alerts — Old-CSS? (apps/web/app/api/clinical/observation-governance/alerts/route.ts)
- 20-S027 Rounds and notes — Old-CSS? (apps/web/components/wards-maternity/ward-record-spec.ts)
- 20-S028 My staff card — Missing
- 20-S029 Clock in and out — Missing
- 20-S030 My leave — Old-CSS? (apps/web/components/hr/MyLeave.tsx)
- 20-S031 Results I ordered — Missing
- 20-S032 My certificates — Missing
- 20-S034 My profile and settings — Missing
- 20-S035 Offline entries on this phone — Missing
- 20-S036 My work › My tasks — Old-CSS? (apps/web/components/nursing/MyNursingTasks.tsx)
- 20-S037 My work › Alerts — Old-CSS? (apps/web/app/api/clinical/observation-governance/alerts/route.ts)
- 20-S038 My work › Rounds and notes — Old-CSS? (apps/web/components/wards-maternity/ward-record-spec.ts)
- 20-S039 My tasks › Observations bed MED-# — Detail (register found; verify record page) (apps/web/components/nursing/MyNursingTasks.tsx)
- 20-S040 Alerts › Critical result: potassium # — Detail (register found; verify record page) (apps/web/app/api/clinical/observation-governance/alerts/route.ts)
- 20-S041 Rounds and notes › PP-# — Detail (register found; verify record page) (apps/web/components/wards-maternity/ward-record-spec.ts)
- 20-S042 My staff card › Alice Tabi — Missing
- 20-S043 Clock in and out › # — Missing
- 20-S045 Results I ordered › PP-# — Missing
- 20-S046 My certificates › Nursing licence — Missing
- 20-S047 Staff directory › Dr Carine Ewane — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 20-S048 My profile and settings › +# — Missing
- 20-S049 Offline entries on this phone › Observations PP-# — Missing
- 20-S054 Waiting room display › A# — Detail (register found; verify record page) (apps/web/components/patient-portal/PortalPublic.tsx)
- 20-S061 Portal invitations › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 20-S062 Installer › Server check — Old-CSS? (apps/web/components/record-detail/guard.ts)
- 20-F013 Add a task — Missing
- 20-F015 I have read it and will act — Missing
- 20-F018 Report the card lost — Missing
- 20-F019 Clock in — Old-CSS? (apps/web/app/ui/printables/catalog-hr.json)
- 20-F020 Clock out — Old-CSS? (apps/web/components/hr/AttendanceImport.tsx)
- 20-F021 Ask for leave — Old-CSS? (apps/web/components/dashboards/doctor/drawn/DoctorWorkday.tsx)
- 20-F023 Mark reviewed — Missing
- 20-F025 Send the renewal — Missing
- 20-F026 Change my PIN — Old-CSS? (apps/web/components/profile/profile-ui.tsx)
- 20-F027 Hand to colleague — Missing
- 20-F028 Not my patient: forward — Missing
- 20-F029 Discard draft — Old-CSS? (apps/web/components/OperationsWorkbench.tsx)
- 20-F030 Ask a correction — Missing
- 20-F036 Approve after checking — Missing
- 20-D006 Lock the app now — Missing

### 21-records-corrections — 43 items; engine: components/support-clinics (spec-21)

- 21-S010 My work › PP-# — Detail (register found; verify record page) (apps/web/components/drawn-support/area-homes.ts)
- 21-S014 Possible duplicate patients › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 21-S015 Merge approval and history › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 21-S016 Document workbench › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/job-nav.json)
- 21-S017 Signature and amendment › DOC-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 21-S018 Document archive and print › DOC-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 21-S024 Allergy status correction › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 21-S025 Medication reassessment › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 21-S026 Observations to verify — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-S029 My work › Observations to verify — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-S032 Observations to verify › PP-# — Detail (register found; verify record page) (apps/web/components/records/spec-21.ts)
- 21-S033 Observation correction › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 21-S034 Administration correction › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/catalog.json)
- 21-S039 Doctor and room availability › Dr Carine Ewane — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 21-S040 Waiting list and moves › PP-# — Detail (register found; verify record page) (apps/web/lib/app-shell/role-nav.json)
- 21-S041 Stock transfer between stores — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-S042 Return to store or supplier — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-S043 My work › Stock transfer between stores — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-S044 My work › Return to store or supplier — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-S045 Stock transfer between stores › Main store — Missing
- 21-S046 Return to store or supplier › Medicine ward — Missing
- 21-F001 Report a duplicate — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F002 Same person: propose merge — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F003 Propose a merge — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F004 Approve the merge — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F005 New document — Old-CSS? (apps/web/components/clinical-documents/ClinicalDocuments.tsx)
- 21-F006 Print a copy — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F012 Release to patient — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F014 Ask to correct — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F015 Confirm the correction — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F017 Change dose or route — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F020 Correct a reading — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F021 Correct an entry — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F022 Countersign — Old-CSS? (apps/web/components/forms-and-documents/DocumentSigningPanel.tsx)
- 21-F024 Measure again — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F025 Add a slot — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F026 Stop bookings — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F027 Add to the list — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F028 Give a slot — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F032 New return — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F033 Accept into stock — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-F034 Accept to quarantine — Old-CSS? (apps/web/components/records/spec-21.ts)
- 21-D002 Ready to sign — Old-CSS? (apps/web/components/records/spec-21.ts)

### 22-account-recovery-and-role — 0 items; engine: staff-signin drawn-22 pages


## Full tables

### 3-nurse

Drawn wrapper used by: apps/web/components/drawn/Dw3.tsx, apps/web/components/nursing/Dw3Page.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 3-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S002 | Triage queue | apps/web/components/nursing/NurseTriage.tsx | Built |
| 3-S003 | Vital signs | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S004 | Doctor's orders | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S005 | Samples | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-S006 | Inpatients | apps/web/components/nursing/NurseInpatientExtras.tsx | Built |
| 3-S007 | Medication round | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S008 | Ward round | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S009 | Patients | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S010 | Clinical documents | apps/web/lib/app-shell/catalog.json | Built |
| 3-S011 | My workday | apps/web/components/nursing/NursePage.tsx | Built |
| 3-S012 | Tasks | apps/web/components/drawn-support/register/RegisterPages.tsx | Drawn-only |
| 3-S013 | Handover | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S014 | Incidents | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S015 | Team & roster | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S016 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S017 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 3-S018 | Triage queue › Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 3-S019 | Vital signs › Vital signs › EN | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S020 | Doctor's orders › Doctor's orders › FR | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S021 | Doctor's orders › Doctor's orders › Patient | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S022 | Samples › Samples › Patient | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-S023 | Samples › Samples › Tube | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-S024 | Medication round › Medication round › EN | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S025 | Ward round › Ward round › FR | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S026 | Patients › Patients › EN | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S027 | Clinical documents › Clinical documents › FR | apps/web/lib/app-shell/catalog.json | Built |
| 3-S028 | My workday › Ma journée · Friday #Dec | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S029 | Tasks › My workday · Friday #Dec | apps/web/components/nursing/NursePage.tsx | Built |
| 3-S030 | Handover › Transmissions | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S031 | Incidents › Incidents | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S032 | Team & roster › Équipe et planning | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S033 | Team & roster › Équipe et planning (2) | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S034 | Team & roster › Team & roster | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S035 | Reports › Team & roster | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S036 | Help › Aide | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S037 | Mon travail | apps/web/lib/app-shell/job-nav.json | Built |
| 3-S038 | File de triage | apps/web/components/nursing/NurseTriage.tsx | Built |
| 3-S039 | Signes vitaux | apps/web/components/nursing/NursePatientRecord.tsx | Built |
| 3-S040 | Prescriptions médicales | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S041 | Prélèvements | apps/web/components/nursing/NurseSamples.tsx | Built |
| 3-S042 | Hospitalisés | apps/web/components/nursing/NurseNewTask.tsx | Drawn-only |
| 3-S043 | Tournée des médicaments | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S044 | Tour de salle | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S045 | Documents cliniques | apps/web/lib/app-shell/catalog.json | Built |
| 3-S046 | Ma journée | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S047 | Tâches | apps/web/components/drawn-support/register/spec17.ts | Built |
| 3-S048 | Transmissions | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S049 | Équipe et planning | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S050 | Rapports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S051 | Aide | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S052 | File de triage › Aide | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S053 | Signes vitaux › Signes vitaux › FR | apps/web/components/nursing/NursePatientRecord.tsx | Built |
| 3-S054 | Prescriptions médicales › Prescriptions médicales › EN | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S055 | Prescriptions médicales › Prescriptions médicales › Patient | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S056 | Prélèvements › Prélèvements › Patient | apps/web/components/nursing/NurseSamples.tsx | Built |
| 3-S057 | Prélèvements › Prélèvements › Tube | apps/web/components/nursing/NurseSamples.tsx | Built |
| 3-S058 | Tournée des médicaments › Tournée des médicaments › FR | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S059 | Tour de salle › Tour de salle › EN | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S060 | Patients › Patients › FR | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S061 | Documents cliniques › Documents cliniques › EN | apps/web/lib/app-shell/catalog.json | Built |
| 3-S062 | Ma journée › My workday · Friday #Dec | apps/web/components/nursing/NursePage.tsx | Built |
| 3-S063 | Tâches › Ma journée · Friday #Dec | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S064 | Transmissions › Handover | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S065 | Incidents › Incidents (2) | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S066 | Équipe et planning › Team & roster | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S067 | Équipe et planning › Team & roster (2) | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S068 | Équipe et planning › Équipe et planning | apps/web/lib/app-shell/role-nav.json | Built |
| 3-S069 | Aide › Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 3-S070 | Vital signs › Incidents | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S071 | Doctor's orders › Doctor's orders › EN | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S072 | Samples › Samples › FR | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-S073 | Inpatients › Inpatients › EN | apps/web/components/nursing/NurseInpatientExtras.tsx | Built |
| 3-S074 | Inpatients › Inpatients › Admission | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-S075 | Medication round › Medication round › FR | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S076 | Ward round › Ward round › EN | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S077 | Signes vitaux › Incidents | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-S078 | Prescriptions médicales › Prescriptions médicales › FR | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S079 | Prélèvements › Prélèvements › EN | apps/web/components/nursing/NurseSamples.tsx | Built |
| 3-S080 | Hospitalisés › Hospitalisés › FR | apps/web/components/nursing/NurseNewTask.tsx | Drawn-only |
| 3-S081 | Hospitalisés › Hospitalisés › Admission | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-S082 | Tournée des médicaments › Tournée des médicaments › EN | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-S083 | Tour de salle › Tour de salle › FR | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-S084 | Clinical documents › Documents cliniques | apps/web/lib/app-shell/catalog.json | Built |
| 3-S085 | My workday › Clinical documents | apps/web/lib/app-shell/catalog.json | Built |
| 3-S086 | Tasks › Tâches | apps/web/components/drawn-support/register/spec17.ts | Built |
| 3-S087 | Reports › Rapports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S088 | Help › Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S089 | Tasks › Tasks | apps/web/components/drawn-support/register/RegisterPages.tsx | Drawn-only |
| 3-S090 | Documents cliniques › Clinical documents | apps/web/lib/app-shell/catalog.json | Built |
| 3-S091 | Ma journée › Documents cliniques | apps/web/lib/app-shell/catalog.json | Built |
| 3-S092 | Tâches › Tasks | apps/web/components/drawn-support/register/RegisterPages.tsx | Drawn-only |
| 3-S093 | Rapports › Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S094 | Aide › Rapports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-S095 | Tâches › Tâches | apps/web/components/drawn-support/register/spec17.ts | Built |
| 3-F001 | Team & roster › Cover & swaps (1) › Ask for a swap | apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx | Old-CSS? |
| 3-F002 | Équipe et planning › Ask for a swap | apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx | Old-CSS? |
| 3-F003 | Signaler un décès au médecin | — | Missing |
| 3-F004 | Report a death to the doctor | — | Missing |
| 3-F005 | Team & roster › Ask for a swap | apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx | Old-CSS? |
| 3-D001 | My work › 2 | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-D002 | Vital signs › 2 | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-D003 | Samples › 2 | apps/web/components/drawn-support/register/spec16.ts | Built |
| 3-D004 | Medication round › 2 | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-D005 | Patients › 2 | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-D006 | Patients › More | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-D007 | Clinical documents › 2 | apps/web/lib/app-shell/catalog.json | Built |
| 3-D008 | My workday › 2 | apps/web/components/nursing/NursePage.tsx | Built |
| 3-D009 | Handover › 2 | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-D010 | Incidents › 2 | apps/web/components/drawn-support/area-homes.ts | Built |
| 3-D011 | Team & roster › 2 | apps/web/lib/app-shell/role-nav.json | Built |
| 3-D012 | Reports › 2 | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-D013 | Help › 2 | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 3-D014 | Doctor's orders › Patient › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D015 | Team & roster › All staff (6) › 2 | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 3-D016 | Team & roster › Cover & swaps (1) › 2 | apps/web/components/dashboards/doctor/drawn/DoctorTeam.tsx | Old-CSS? |
| 3-D017 | Mon travail › 2 | apps/web/lib/app-shell/job-nav.json | Built |
| 3-D018 | Signes vitaux › 2 | apps/web/components/nursing/NursePatientRecord.tsx | Built |
| 3-D019 | Prélèvements › 2 | apps/web/components/nursing/NurseSamples.tsx | Built |
| 3-D020 | Tournée des médicaments › 2 | apps/web/components/nursing/nurse-medication-round-i18n.ts | Drawn-only |
| 3-D021 | Documents cliniques › 2 | apps/web/lib/app-shell/catalog.json | Built |
| 3-D022 | Ma journée › 2 | apps/web/lib/app-shell/role-nav.json | Built |
| 3-D023 | Transmissions › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D024 | Équipe et planning › 2 | apps/web/lib/app-shell/role-nav.json | Built |
| 3-D025 | Rapports › 2 | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-D026 | Aide › 2 | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 3-D027 | Prescriptions médicales › Patient › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D028 | Équipe et planning › All staff (6) › 2 | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 3-D029 | Triage queue › 2 | apps/web/components/nursing/NurseTriage.tsx | Built |
| 3-D030 | Doctor's orders › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D031 | Inpatients › 2 | apps/web/components/nursing/NurseInpatientExtras.tsx | Built |
| 3-D032 | Ward round › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D033 | File de triage › 2 | apps/web/components/nursing/NurseTriage.tsx | Built |
| 3-D034 | Prescriptions médicales › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D035 | Hospitalisés › 2 | apps/web/components/nursing/NurseNewTask.tsx | Drawn-only |
| 3-D036 | Tour de salle › 2 | apps/web/components/nursing/NurseDoctorOrders.tsx | Drawn-only |
| 3-D037 | Tasks › 2 | apps/web/components/drawn-support/register/RegisterPages.tsx | Drawn-only |
| 3-D038 | Tasks › Patient › 2 | apps/web/components/drawn-support/register/RegisterPages.tsx | Drawn-only |
| 3-D039 | Tasks › Patient › Patient › 2 | apps/web/components/drawn-support/register/RegisterPages.tsx | Drawn-only |
| 3-D040 | Tâches › 2 | apps/web/components/drawn-support/register/spec17.ts | Built |
| 3-D041 | Tâches › Patient › 2 | apps/web/components/drawn-support/register/spec17.ts | Built |
| 3-D042 | Tâches › Patient › Patient › 2 | apps/web/components/drawn-support/register/spec17.ts | Built |

### 4-reception

Drawn wrapper used by: apps/web/components/dashboards/office/reception-kit.tsx, apps/web/components/drawn/Dw4.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 4-S001 | My work | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S002 | Arrivals | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S003 | Register patient | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S004 | Appointments | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S005 | Today's queue | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S006 | Check-in points | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S007 | Patient phone | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S008 | Waiting room screen | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S009 | Patients | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S010 | Patient documents | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S011 | Messages | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S012 | My workday | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S013 | Tasks | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S014 | Handover | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S015 | Incidents | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S016 | Team & roster | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S017 | Reports | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S018 | Help | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S019 | Stock requests | apps/web/components/dashboards/office/ReceptionStock.tsx | Built |
| 4-S020 | My work › Confirm identity | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-S021 | My work › Patients | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S022 | My work › Confirm identity (2) | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-S023 | My work › Handover | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S024 | My work › Appointments | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S025 | My work › Arrivals | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S026 | My work › Confirm identity (3) | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-S027 | Arrivals › Arrivals | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S028 | Arrivals › Arrivals (2) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S029 | Arrivals › Confirm identity | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-S030 | Appointments › Appointments | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S031 | Appointments › Appointments (2) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S032 | Today's queue › Waiting room screen | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S033 | Check-in points › New check-in point | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-S034 | Patients › Register patient | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S035 | Patients › Patients | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S036 | Messages › Messages | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S037 | Messages › Messages (2) | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S038 | Tasks › Tasks | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S039 | Handover › Handover | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S040 | Handover › Handover (2) | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S041 | Incidents › Incidents | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S042 | Incidents › Incidents (2) | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S043 | Team & roster › Messages | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S044 | Reports › Arrivals | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S045 | Reports › Today's queue | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S046 | Reports › Appointments | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S047 | Reports › Patients | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S048 | Help › Arrivals | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S049 | Stock requests › Arrivals | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S050 | Stock requests › Arrivals (2) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S051 | My work › Appointments (2) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S052 | My work › Appointments (3) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S053 | My work › Appointments (4) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S054 | My work › Register patient | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S055 | My work › Patients (2) | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S056 | Arrivals › Arrivals (3) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S057 | Appointments › Appointments (3) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S058 | Appointments › Appointments (4) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S059 | Today's queue › Today's queue | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-S060 | Check-in points › Edit check-in point | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-S061 | Check-in points › Edit check-in point (2) | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-S062 | Check-in points › Edit check-in point (3) | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-S063 | Check-in points › Edit check-in point (4) | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-S064 | Messages › Messages (3) | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S065 | Messages › Messages (4) | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S066 | Handover › Handover (3) | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-S067 | Incidents › Incidents (3) | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-S068 | Appointments › Appointments (5) | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-F001 | Arrivals › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F002 | Arrivals › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F003 | Appointments › Print today's list | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F004 | Today's queue › Print queue list | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F005 | Today's queue › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F006 | Check-in points › Poster | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-F007 | Check-in points › Door card | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-F008 | Patient documents › Patient card | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F009 | Patient documents › Registration form | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F010 | Patient documents › Appointment slip | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F011 | Patient documents › Preview | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-F012 | Handover › Print handover sheet | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F013 | Reports › Print daily report | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F014 | Reports › Preview | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-F015 | Stock requests › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F016 | Arrivals › Add walk-in › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F017 | Arrivals › Add walk-in › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F018 | Arrivals › At cashier 0 › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F019 | Arrivals › Person › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F020 | Arrivals › Person › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F021 | Today's queue › Number › Print queue list | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F022 | Today's queue › Number › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F023 | Check-in points › Open 2 › Poster | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-F024 | Check-in points › Open 2 › Door card | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-F025 | Handover › Add note › Print handover sheet | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F026 | Handover › To hand over 0 › Print handover sheet | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F027 | Stock requests › At cashier 0 › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F028 | Stock requests › Seen 4 › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F029 | Stock requests › Seen 4 › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F030 | Arrivals › Add walk-in › To confirm 1 › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F031 | Arrivals › Add walk-in › Seen 4 › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F032 | Arrivals › Add walk-in › Seen 4 › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F033 | Arrivals › Add walk-in › Person › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F034 | Arrivals › Add walk-in › Person › Ticket | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F035 | Arrivals › At cashier 0 › To confirm 1 › Print arrivals register | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F036 | Today's queue › Number › Waiting 0 › Print queue list | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F037 | Handover › Add note › Add note › Print handover sheet | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-F038 | Handover › Add note › To hand over 0 › Print handover sheet | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D001 | My work › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D002 | My work › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D003 | Arrivals › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D004 | Arrivals › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D005 | Register patient › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D006 | Register patient › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D007 | Appointments › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D008 | Appointments › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D009 | Today's queue › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D010 | Today's queue › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D011 | Check-in points › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D012 | Check-in points › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D013 | Patient phone › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D014 | Patient phone › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D015 | Waiting room screen › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D016 | Waiting room screen › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D017 | Patients › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D018 | Patients › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D019 | Patient documents › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D020 | Patient documents › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D021 | Messages › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D022 | Messages › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D023 | My workday › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D024 | My workday › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D025 | Tasks › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D026 | Tasks › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D027 | Handover › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D028 | Handover › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D029 | Incidents › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D030 | Incidents › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D031 | Team & roster › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D032 | Team & roster › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D033 | Reports › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D034 | Reports › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D035 | Help › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D036 | Help › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D037 | Stock requests › EN | apps/web/components/dashboards/office/ReceptionStock.tsx | Built |
| 4-D038 | Stock requests › 2 | apps/web/components/dashboards/office/ReceptionStock.tsx | Built |
| 4-D039 | My work › Take next arrival › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D040 | My work › Take next arrival › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D041 | My work › Resume › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D042 | My work › Resume › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D043 | My work › Appointments left 3 today › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D044 | My work › Appointments left 3 today › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D045 | My work › Confirm identity › EN | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-D046 | My work › Confirm identity › 2 | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-D047 | Arrivals › Add walk-in › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D048 | Arrivals › Add walk-in › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D049 | Arrivals › At cashier 0 › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D050 | Arrivals › At cashier 0 › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D051 | Arrivals › Person › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D052 | Arrivals › Person › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D053 | Appointments › Waiting list › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D054 | Appointments › Waiting list › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D055 | Today's queue › Waiting room screen › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D056 | Today's queue › Waiting room screen › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D057 | Today's queue › Number › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D058 | Today's queue › Number › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D059 | Check-in points › New point › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D060 | Check-in points › New point › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D061 | Check-in points › Open 2 › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D062 | Check-in points › Open 2 › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D063 | Check-in points › Edit › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D064 | Check-in points › Edit › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D065 | Patients › Merged 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D066 | Patients › Merged 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D067 | Messages › New message › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D068 | Messages › New message › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D069 | Messages › Sent 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D070 | Messages › Sent 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D071 | Tasks › Add task › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D072 | Tasks › Add task › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D073 | Tasks › Done 1 › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D074 | Tasks › Done 1 › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D075 | Handover › Add note › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D076 | Handover › Add note › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D077 | Handover › To hand over 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D078 | Handover › To hand over 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D079 | Incidents › Report incident › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D080 | Incidents › Report incident › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D081 | Incidents › Sent 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D082 | Incidents › Sent 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D083 | Stock requests › At cashier 0 › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D084 | Stock requests › At cashier 0 › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D085 | Stock requests › Seen 4 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D086 | Stock requests › Seen 4 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D087 | My work › Appointments left 3 today › Publish a slot › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D088 | My work › Appointments left 3 today › Publish a slot › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D089 | My work › Appointments left 3 today › Open 3 › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D090 | My work › Appointments left 3 today › Open 3 › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D091 | Arrivals › Add walk-in › To confirm 1 › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D092 | Arrivals › Add walk-in › To confirm 1 › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D093 | Arrivals › Add walk-in › Seen 4 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D094 | Arrivals › Add walk-in › Seen 4 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D095 | Arrivals › Add walk-in › Person › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D096 | Arrivals › Add walk-in › Person › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D097 | Arrivals › At cashier 0 › To confirm 1 › EN | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D098 | Arrivals › At cashier 0 › To confirm 1 › 2 | apps/web/components/dashboards/office/ReceptionDesk.tsx | Drawn-only |
| 4-D099 | Appointments › Waiting list › Add to waiting list › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D100 | Appointments › Waiting list › Add to waiting list › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D101 | Appointments › Waiting list › Booked 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D102 | Appointments › Waiting list › Booked 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D103 | Today's queue › Number › Waiting 0 › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D104 | Today's queue › Number › Waiting 0 › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D105 | Check-in points › Edit › 2. Location › EN | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-D106 | Check-in points › Edit › 2. Location › 2 | apps/web/components/dashboards/office/ReceptionWorkflows.tsx | Built |
| 4-D107 | Check-in points › Edit › 5. Review › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D108 | Check-in points › Edit › 5. Review › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D109 | Messages › New message › Sent 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D110 | Messages › New message › Sent 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D111 | Tasks › Add task › Add task › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D112 | Tasks › Add task › Add task › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D113 | Tasks › Add task › Cancel › EN | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-D114 | Tasks › Add task › Cancel › 2 | apps/web/components/dashboards/office/reception-kit.tsx | Built |
| 4-D115 | Tasks › Add task › Doing 1 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D116 | Tasks › Add task › Doing 1 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D117 | Tasks › Add task › Task › EN | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D118 | Tasks › Add task › Task › 2 | apps/web/components/dashboards/office/OfficeDashboard.tsx | Drawn-only |
| 4-D119 | Tasks › Add task › Priority › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D120 | Tasks › Add task › Priority › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D121 | Handover › Add note › Add note › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D122 | Handover › Add note › Add note › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D123 | Handover › Add note › To hand over 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D124 | Handover › Add note › To hand over 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D125 | Incidents › Report incident › Sent 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D126 | Incidents › Report incident › Sent 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D127 | Appointments › Waiting list › Add to waiting list › Booked 0 › EN | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |
| 4-D128 | Appointments › Waiting list › Add to waiting list › Booked 0 › 2 | apps/web/components/dashboards/office/ReceptionPages.tsx | Drawn-only |

### 7-stock-office

Drawn wrapper used by: apps/web/components/drawn/Dw7.tsx, apps/web/components/record-detail/drawn-kit.tsx, apps/web/components/stock-office/StockShell.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 7-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 7-S002 | Scan | apps/web/components/drawn-support/register/icons.ts | Built |
| 7-S003 | Request queue | apps/web/components/stock-office/StockOfficePages.tsx | Built |
| 7-S004 | Picking queue | apps/web/components/stock-office/StockOfficePages.tsx | Built |
| 7-S005 | Issue notes | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S006 | Ward par levels | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S007 | Transfers | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S008 | Returns | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S009 | Loans and consignment | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S010 | Items | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S011 | Batches and expiry | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S012 | Stores and bins | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S013 | Cold chain | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S014 | Kits | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S015 | Receiving queue | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S016 | Suppliers | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S017 | Donations | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S018 | Stock counts | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S019 | Adjustments | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S020 | Recall and quarantine | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S021 | Disposal | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S022 | Quality complaints | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S023 | Store inspections | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S024 | Count reconciliation | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S025 | Issued vs received | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S026 | Controlled register | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S027 | Batch trace | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S028 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 7-S029 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 7-S030 | My work › REQ-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S031 | My work › Request queue | apps/web/components/stock-office/StockOfficePages.tsx | Built |
| 7-S032 | My work › Receiving queue | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S033 | My work › Items | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S034 | My work › Batches and expiry | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S035 | My work › My work › Picking queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S036 | My work › My work › Receiving queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S037 | My work › My work › Return queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S038 | My work › My work › Transfer queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S039 | My work › My work › Count and disposal queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S040 | Approval queue | apps/web/app/workforce/stores/approval-queue/page.tsx | Old-CSS? |
| 7-S041 | Reorder | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S042 | Purchase requisitions | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S043 | Purchase orders | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S044 | Supplier categories | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S045 | Stock ledger | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S046 | Period close | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S047 | Three-way match | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S048 | Ward consumption | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S049 | Supplier statements | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S050 | Stock and accounts | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S051 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 7-S052 | My work › Approval queue | apps/web/app/workforce/stores/approval-queue/page.tsx | Old-CSS? |
| 7-S053 | My work › Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 7-S054 | My work › My work › Inspection queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S055 | Request queue › REQ-# | apps/web/components/stock-office/StockOfficePages.tsx | Detail (register found; verify record page) |
| 7-S056 | Approval queue › Disposal | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S057 | Approval queue › IV cannula #G | apps/web/app/workforce/stores/approval-queue/page.tsx | Detail (register found; verify record page) |
| 7-S058 | Reorder › Ceftriaxone #g injection | apps/web/components/stock-office/stock-office-text.ts | Detail (register found; verify record page) |
| 7-S059 | Reorder › Ultrasound gel #mL | apps/web/components/stock-office/stock-office-text.ts | Detail (register found; verify record page) |
| 7-S060 | Purchase requisitions › Purchase requisitions | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S061 | Quotations | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S062 | Invoice matching | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S063 | Budgets | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S064 | My work › Comparison for PR-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S065 | My work › Purchase orders | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S066 | My work › Budgets | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S067 | My work › My work › Quotation queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S068 | My work › My work › Order queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S069 | My work › My work › Delivery queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S070 | My work › My work › Invoice queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S071 | Quotations › Quotations | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S072 | Invoice matching › Invoice matching | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S073 | Suppliers › Contracts | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S074 | Budgets › Category budget Medicines | — | Missing |
| 7-S075 | Budgets › Category budget Imaging supplies | — | Missing |
| 7-S076 | Reports › CENAME Littoral | — | Missing |
| 7-S077 | Reports › Sotramed Cameroun | apps/web/components/drawn-support/register/RegisterPage.tsx | Detail (register found; verify record page) |
| 7-S078 | My work › Douala Office Supplies | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S079 | My work › PR-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S080 | My work › Invoice matching | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S081 | My work › Reorder | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S082 | My work › My work › Quotation queue #› Buying queue # | — | Missing |
| 7-S083 | My work › Batches and expiry (2) | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S084 | My work › PO-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S085 | My work › Supplier invoice SI-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S086 | Reorder › Reorder | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S087 | Suppliers › Contracts (2) | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S088 | Budgets › PO-# | apps/web/components/stock-office/stock-office-text.ts | Detail (register found; verify record page) |
| 7-S089 | Budgets › PO-# (2) | apps/web/components/stock-office/stock-office-text.ts | Detail (register found; verify record page) |
| 7-S090 | New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 7-S091 | My requests | apps/web/app/workforce/stores/my-requests/page.tsx | Old-CSS? |
| 7-S092 | Deliveries to confirm | apps/web/app/workforce/stores/deliveries-to-confirm/page.tsx | Old-CSS? |
| 7-S093 | My work › New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 7-S094 | My work › Ward par levels | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S095 | My work › My work › Top-up queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S096 | New request › New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 7-S097 | My requests › New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 7-S098 | My requests › My requests | apps/web/app/workforce/stores/my-requests/page.tsx | Old-CSS? |
| 7-S099 | Ward par levels › New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 7-S100 | My work › My requests | apps/web/app/workforce/stores/my-requests/page.tsx | Old-CSS? |
| 7-S101 | My work › My work › Top-up queue #› Request queue # | — | Missing |
| 7-S102 | My work › My work › Top-up queue #› Delivery queue # | — | Missing |
| 7-S103 | Audit trail | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S104 | My work › Stock ledger | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-S105 | My work › My work › Sign-off queue # | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 7-S106 | Approval queue › PO-# | apps/web/app/workforce/stores/approval-queue/page.tsx | Detail (register found; verify record page) |
| 7-S107 | Approval queue › CENAME Littoral | — | Missing |
| 7-S108 | My work › My work › Sign-off queue #› Approval queue # | — | Missing |
| 7-S109 | Approval queue › CENAME Littoral (2) | — | Missing |
| 7-S110 | Approval queue › Insulin, soluble #mL | apps/web/app/workforce/stores/approval-queue/page.tsx | Detail (register found; verify record page) |
| 7-S111 | Approval queue › CENAME Littoral (3) | — | Missing |
| 7-S112 | Approval queue › CENAME Littoral (4) | — | Missing |
| 7-S113 | Approval queue › CENAME Littoral (5) | — | Missing |
| 7-S114 | Approval queue › CENAME Littoral (6) | — | Missing |
| 7-S115 | Approval queue › CENAME Littoral (7) | — | Missing |
| 7-S116 | Approval queue › CENAME Littoral (8) | — | Missing |
| 7-S117 | Approval queue › CENAME Littoral (9) | — | Missing |
| 7-S118 | My work › Sterile surgical gown | — | Missing |
| 7-F001 | Find | apps/web/components/record-detail/ImagingRequestDetail.tsx | Built |
| 7-F002 | Scan | apps/web/components/drawn-support/register/icons.ts | Built |
| 7-F003 | Urgent or after-hours issue | — | Missing |
| 7-F004 | New transfer | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F005 | New loan or consignment | — | Missing |
| 7-F006 | Record temperature | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F007 | Receive goods: PO-0088 | — | Missing |
| 7-F008 | Receive donation | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F009 | Plan a count | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F010 | New adjustment | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F011 | Start a recall | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F012 | Report a suspect product | — | Missing |
| 7-F013 | Record inspection | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F014 | Prepare Count reconciliation | — | Missing |
| 7-F015 | Prepare Issued vs received | — | Missing |
| 7-F016 | Prepare Controlled register | — | Missing |
| 7-F017 | Count the cupboard | — | Missing |
| 7-F018 | Prepare Batch trace | — | Missing |
| 7-F019 | Pick REQ-0206 | — | Missing |
| 7-F020 | Inspect RET-0012 | — | Missing |
| 7-F021 | Accept TR-0031 | — | Missing |
| 7-F022 | Count SC-0019 | — | Missing |
| 7-F023 | Approve DSP-0007 | — | Missing |
| 7-F024 | Set par level | — | Missing |
| 7-F025 | New item | apps/web/components/billing-and-cashier/cx/PriceListPage.tsx | Old-CSS? |
| 7-F026 | Add bin | — | Missing |
| 7-F027 | New kit | — | Missing |
| 7-F028 | Register supplier | — | Missing |
| 7-F029 | Add supplier category | — | Missing |
| 7-F030 | Approve ADJ-0044 | — | Missing |
| 7-F031 | Reject ADJ-0044 | — | Missing |
| 7-F032 | Close month | apps/web/components/stock-office/StockDrawnPages.tsx | Built |
| 7-F033 | Prepare Three-way match | — | Missing |
| 7-F034 | Prepare Ward consumption | — | Missing |
| 7-F035 | Prepare Supplier statements | — | Missing |
| 7-F036 | Enter statement total | — | Missing |
| 7-F037 | Prepare Stock and accounts | — | Missing |
| 7-F038 | Enter account balance | — | Missing |
| 7-F039 | Change rules | apps/web/components/billing-and-cashier/cx/Insurance.tsx | Old-CSS? |
| 7-F040 | Add category | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F041 | Add subcategory | — | Missing |
| 7-F042 | Add store | — | Missing |
| 7-F043 | Edit MED-002 | — | Missing |
| 7-F044 | Approve REQ-0207 | — | Missing |
| 7-F045 | Reject REQ-0207 | — | Missing |
| 7-F046 | New disposal | — | Missing |
| 7-F047 | Edit CON-004 | — | Missing |
| 7-F048 | Edit MED-005 | — | Missing |
| 7-F049 | Edit CON-002 | — | Missing |
| 7-F050 | Edit IMG-002 | — | Missing |
| 7-F051 | New purchase requisition | — | Missing |
| 7-F052 | Supplier invoice: choose the order | — | Missing |
| 7-F053 | Add quotation | — | Missing |
| 7-F054 | Choose Douala Office Supplies | — | Missing |
| 7-F055 | Match SI-4410 | — | Missing |
| 7-F056 | New contract | apps/web/components/stock-office/stock-office-text.ts | Built |
| 7-F057 | Suspend CENAME Littoral | — | Missing |
| 7-F058 | Edit CENAME Littoral | — | Missing |
| 7-F059 | Add or renew document | — | Missing |
| 7-F060 | Suspend Sotramed Cameroun | — | Missing |
| 7-F061 | Edit Sotramed Cameroun | — | Missing |
| 7-F062 | Suspend BioLab Afrique | — | Missing |
| 7-F063 | Edit BioLab Afrique | — | Missing |
| 7-F064 | Suspend Douala Office Supplies | — | Missing |
| 7-F065 | Edit Douala Office Supplies | — | Missing |
| 7-F066 | Cancel PO-0089 | — | Missing |
| 7-F067 | Add item | apps/web/lib/stock-requests/labels.ts | Old-CSS? |
| 7-F068 | Add a kit | — | Missing |
| 7-F069 | Return stock | — | Missing |
| 7-F070 | Send request | apps/web/components/dashboards/doctor/drawn/ProfileTabs.tsx | Old-CSS? |
| 7-F071 | Save draft | apps/web/components/billing-and-cashier/cx/Insurance.tsx | Old-CSS? |
| 7-F072 | Set budget | — | Missing |
| 7-F073 | Approve PO-0089 | — | Missing |
| 7-F074 | Reject PO-0089 | — | Missing |
| 7-F075 | Approve PR-0053 | — | Missing |
| 7-F076 | Reject PR-0053 | — | Missing |
| 7-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 7-D002 | Finance posting, December 2026 | — | Missing |

### 9-hr

Drawn wrapper used by: apps/web/components/drawn/Dw9.tsx, apps/web/components/hr/dw/Dw.tsx, apps/web/components/hr/people/Frame.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 9-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 9-S002 | Waiting for me | apps/web/components/drawn-support/support-text.ts | Built |
| 9-S003 | Staff | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-S004 | Recruitment | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S005 | Contracts and letters | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S006 | Time and rosters | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S007 | Leave | apps/web/components/hr/people/Home.tsx | Drawn-only |
| 9-S008 | Pay and benefits | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-S009 | Training and performance | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S010 | Conduct and relations | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S011 | Health and safety | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-S012 | Exit | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S013 | Access and requests | apps/web/lib/app-shell/role-nav.json | Built |
| 9-S014 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 9-S015 | My work › Aline Meka | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S016 | My work › Staff | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-S017 | My work › Waiting for me | apps/web/components/drawn-support/support-text.ts | Built |
| 9-S018 | My work › Aline Meka (2) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S019 | Waiting for me › Clarisse Fotso | apps/web/components/drawn-support/support-text.ts | Detail (register found; verify record page) |
| 9-S020 | Waiting for me › Clarisse Fotso (2) | apps/web/components/drawn-support/support-text.ts | Detail (register found; verify record page) |
| 9-S021 | Staff › Profile changes | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S022 | Staff › ID cards and badges | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S023 | Staff › Personnel documents | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S024 | Contracts and letters › Contracts | apps/web/components/hr/people/Home.tsx | Drawn-only |
| 9-S025 | Contracts and letters › Expiry reminders | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S026 | Leave › Leave requests | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-S027 | Pay and benefits › CNPS benefit claims | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S028 | Pay and benefits › Staff housing | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S029 | Training and performance › Training | apps/web/components/hr/people/Reports.tsx | Drawn-only |
| 9-S030 | Training and performance › Secondments and multi-site duty | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S031 | Conduct and relations › Harassment and whistleblowing reports | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S032 | Health and safety › Blood exposure and PEP | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S033 | Health and safety › Safety incidents, hazards and PPE | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S034 | Health and safety › Radiation dose records | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S035 | Exit › Final settlements | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S036 | Waiting for me › Staff register | apps/web/components/hr/people/Reports.tsx | Drawn-only |
| 9-S037 | Waiting for me › Clarisse Fotso (3) | apps/web/components/drawn-support/support-text.ts | Detail (register found; verify record page) |
| 9-S038 | Waiting for me › Clarisse Fotso (4) | apps/web/components/drawn-support/support-text.ts | Detail (register found; verify record page) |
| 9-S039 | Waiting for me › Clarisse Fotso (5) | apps/web/components/drawn-support/support-text.ts | Detail (register found; verify record page) |
| 9-S040 | Waiting for me › Clarisse Fotso (6) | apps/web/components/drawn-support/support-text.ts | Detail (register found; verify record page) |
| 9-S041 | Recruitment › Workforce plan and staff budget | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S042 | Time and rosters › Attendance | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-S043 | Pay and benefits › Pay periods | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S044 | Pay and benefits › Payroll journals (OHADA) | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S045 | Pay and benefits › Bonuses and awards | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S046 | Exit › Death in service | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S047 | My work › Staff register | apps/web/components/hr/people/Reports.tsx | Drawn-only |
| 9-S048 | My work › Hervé Kenfack | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S049 | My work › Hervé Kenfack (2) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S050 | My work › Hervé Kenfack (3) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S051 | My work › Hervé Kenfack (4) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S052 | My work › Hervé Kenfack (5) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S053 | My work › Yves Ekambi | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S054 | My work › Yves Ekambi (2) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S055 | My work › Yves Ekambi (3) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 9-S056 | Health and safety › Medical fitness and vaccinations | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S057 | Waiting for me › Waiting for me › Medical fitness and vaccinations #› Clarisse Fotso | — | Missing |
| 9-S058 | Health and safety › Health and safety › Medical fitness and vaccinations #records · #waiting › Clarisse Fotso | — | Missing |
| 9-S059 | Health and safety › Clarisse Fotso | apps/web/components/hr/people/StaffFile.tsx | Detail (register found; verify record page) |
| 9-S060 | Waiting for me › Medical fitness and vaccinations | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S061 | Waiting for me › Blood exposure and PEP | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S062 | Staff › Interns, locums and consultants | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S063 | Recruitment › Departments and units | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S064 | Recruitment › Positions | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S065 | Recruitment › Establishment (approved posts) | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S066 | Recruitment › Vacancies | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S067 | Recruitment › Onboarding | apps/web/components/hr/people/StaffRegister.tsx | Built |
| 9-S068 | Contracts and letters › Fixed-term renewals | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S069 | Pay and benefits › Salary scale and allowances | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S070 | Training and performance › Training plan | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S071 | Conduct and relations › Precautionary suspensions | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-S072 | Conduct and relations › Staff delegates and inspector matters | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F001 | Renew | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-F002 | Add note | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-F003 | Attach file | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-F004 | Edit details | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-F005 | Request leave | apps/web/components/hr/people/Home.tsx | Drawn-only |
| 9-F006 | Start exit | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-F007 | Propose suspension | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-F008 | Withdraw | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F009 | Edit QUA-1001 | — | Missing |
| 9-F010 | Propose a change | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F011 | Request a card | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F012 | File a document | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F013 | Open a claim | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F014 | Apply for housing | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F015 | Request training | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F016 | Report in confidence | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F017 | Report an exposure | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F018 | Report | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 9-F019 | Declare a change | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F020 | Declare a dependant | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F021 | Family member | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-F022 | Add licence | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F023 | Add qualification | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F024 | Request privileges | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F025 | Qualification | apps/web/components/hr/people/forms.ts | Drawn-only |
| 9-F026 | Request a letter | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-F027 | Request a transfer | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-F028 | Request a mission | apps/web/components/hr/people/StaffFile.tsx | Drawn-only |
| 9-F029 | Request a swap | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F030 | Log a call-back | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F031 | Request overtime | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F032 | Ask for recovery | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F033 | Ask permission | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F034 | Open a period | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F035 | Prepare journal | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F036 | Compute a settlement | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F037 | Request adjustment | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F038 | Record a payment case | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F039 | Schedule a visit | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F040 | Record outcome | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F041 | Assess and start PEP | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-F042 | Schedule tests | apps/web/lib/hr/people/catalogue.ts | Built |
| 9-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |

### 10-emergency

Drawn wrapper used by: apps/web/components/dashboards/dw/dw.tsx, apps/web/components/drawn/Dw10.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 10-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 10-S002 | New arrival | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S003 | Emergency patients | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S004 | Mass casualty | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S005 | Notifications | apps/web/components/dashboards/dw/dw-inbox.tsx | Drawn-only |
| 10-S006 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 10-S007 | My work › Unknown patient PROV-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 10-S008 | My work › New arrival | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S009 | Emergency patients › New arrival | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S010 | Emergency patients › Unknown patient PROV-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S011 | My work › Emergency patients | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S012 | My work › Unknown patient PROV-# (2) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 10-S013 | My work › Unknown patient PROV-# (3) | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 10-S014 | Shift handover | apps/web/lib/app-shell/catalog.json | Built |
| 10-S015 | Shift handover › Shift handover H-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S016 | Shift handover › Solange Abena | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S017 | Shift handover › Emergency patients | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S018 | Shift handover › Solange Abena (2) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S019 | Shift handover › Solange Abena (3) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S020 | Shift handover › Solange Abena (4) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S021 | Shift handover › Solange Abena (5) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S022 | Shift handover › Solange Abena (6) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S023 | Shift handover › Solange Abena (7) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S024 | Shift handover › Solange Abena (8) | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 10-S025 | Resuscitation | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S026 | Observation beds | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S027 | Leaving the department | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S028 | Stock requests | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S029 | My work › Resuscitation | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S030 | My work › Observation beds | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S031 | Resuscitation › Unknown patient PROV-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S032 | Observation beds › Solange Abena | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S033 | Leaving the department › Rosine Kamga | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S034 | Stock requests › REQ-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S035 | Resuscitation › Emergency patients | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S036 | Resuscitation › Unknown patient PROV-# (2) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S037 | Resuscitation › Unknown patient PROV-# (3) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S038 | Resuscitation › Unknown patient PROV-# (4) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S039 | Resuscitation › Unknown patient PROV-# (5) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S040 | Resuscitation › Unknown patient PROV-# (6) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S041 | Resuscitation › Unknown patient PROV-# (7) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S042 | Resuscitation › Unknown patient PROV-# (8) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S043 | Observation beds › Emergency patients | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S044 | Observation beds › Solange Abena (2) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S045 | Observation beds › Solange Abena (3) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S046 | Observation beds › Solange Abena (4) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S047 | Observation beds › Solange Abena (5) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S048 | Observation beds › Solange Abena (6) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S049 | Observation beds › Solange Abena (7) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S050 | Observation beds › Solange Abena (8) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S051 | Leaving the department › Emergency patients | apps/web/lib/app-shell/role-nav.json | Built |
| 10-S052 | Leaving the department › Rosine Kamga (2) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S053 | Leaving the department › Rosine Kamga (3) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S054 | Leaving the department › Rosine Kamga (4) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S055 | Leaving the department › Rosine Kamga (5) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S056 | Leaving the department › Rosine Kamga (6) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S057 | Leaving the department › Rosine Kamga (7) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S058 | Leaving the department › Rosine Kamga (8) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S059 | Resuscitation › Unknown patient PROV-# (9) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S060 | Observation beds › Solange Abena (9) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S061 | Leaving the department › Rosine Kamga (9) | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 10-S062 | Reports and registers | apps/web/components/dashboards/triage/emergency/ed-config.ts | Old-CSS? |
| 10-S063 | Emergency settings | apps/web/components/dashboards/triage/emergency/ed-config.ts | Old-CSS? |
| 10-S064 | Emergency settings › Emergency settings | apps/web/components/dashboards/triage/emergency/ed-config.ts | Old-CSS? |
| 10-S065 | Emergency settings › Emergency settings (2) | apps/web/components/dashboards/triage/emergency/ed-config.ts | Old-CSS? |
| 10-S066 | Emergency settings › Emergency settings (3) | apps/web/components/dashboards/triage/emergency/ed-config.ts | Old-CSS? |
| 10-S067 | Emergency settings › Emergency settings (4) | apps/web/components/dashboards/triage/emergency/ed-config.ts | Old-CSS? |
| 10-F001 | Ambulance pre-alert | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F002 | Identity and contacts | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F003 | Link to an existing record | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F004 | Attach file | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F005 | Write handover | apps/web/components/dashboards/doctor/drawn/DoctorHandover.tsx | Old-CSS? |
| 10-F006 | Reassessment | apps/web/app/ui/printables/catalog-emr.json | Old-CSS? |
| 10-F007 | Second opinion on priority | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F008 | Escalate | apps/web/components/drawn-support/register/spec16.ts | Built |
| 10-F009 | New stock request | apps/web/lib/hr/people/catalogue.ts | Built |
| 10-F010 | Start resuscitation | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F011 | Change bed | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F012 | Back to treatment | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F013 | Cancel request | apps/web/lib/hr/people/catalogue.ts | Built |
| 10-F014 | Emergency access | apps/web/lib/app-shell/catalog.json | Built |
| 10-F015 | Care note | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F016 | Timed entry | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F017 | End resuscitation | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F018 | Record dose given | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F019 | Observation review | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F020 | Declare incident alert | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-F021 | Declare mass casualty | apps/web/components/dashboards/triage/emergency/ed-forms.ts | Old-CSS? |
| 10-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |

### 11-payroll

Drawn wrapper used by: apps/web/components/drawn/Dw11.tsx, apps/web/components/hr/dw/Dw.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 11-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 11-S002 | Monthly payroll | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S003 | Approvals | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S004 | Staff pay files | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S005 | Salary structures | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S006 | Allowances | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S007 | Overtime | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S008 | Changes this month | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S009 | Advances and court | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S010 | Statutory deductions | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S011 | Payment files | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S012 | Account changes | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S013 | Payslips | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S014 | Declarations and entries | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S015 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 11-S016 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 11-S017 | Pay questions | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S018 | Part-month pay | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S019 | Final settlement calculation | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S020 | Bank file layouts | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S021 | Notifications | apps/web/components/support-clinics/register/words.ts | Drawn-only |
| 11-S022 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 11-S023 | My work › Monthly payroll | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S024 | My work › Staff pay files | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S025 | My work › Waiting for approval | apps/web/lib/hr/people/catalogue.ts | Built |
| 11-S026 | My work › Overtime | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S027 | Approvals › Overtime OT-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S028 | Staff pay files › Aline Ngo Bassong | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S029 | Salary structures › A#· Support staff | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S030 | Allowances › Allowance AL-T# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S031 | Overtime › Overtime OT-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S032 | Changes this month › Change of the month ADJ-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S033 | Advances and court › Advance or deduction LN-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S034 | Account changes › Account change ACC-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S035 | Pay questions › Question Q-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S036 | Part-month pay › Joseph Ekwalla | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S037 | Final settlement calculation › Paul Essono | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S038 | Bank file layouts › Sample bank | — | Missing |
| 11-S039 | Approvals › Overtime | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S040 | Salary structures › Aline Meka | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-S041 | Salary structures › Staff pay files | apps/web/lib/app-shell/role-nav.json | Built |
| 11-S042 | Salary structures › Allowance AL-T# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 11-F001 | Calculate a month | apps/web/lib/hr/pay-i18n.ts | Old-CSS? |
| 11-F002 | Propose a grade | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F003 | New allowance type | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F004 | Give an allowance | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F005 | Overtime | apps/web/lib/app-shell/role-nav.json | Built |
| 11-F006 | Change of the month | apps/web/lib/hr/pay-i18n.ts | Old-CSS? |
| 11-F007 | Advance or deduction | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F008 | Propose new rates | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F009 | Payment account change | apps/web/lib/app-shell/role-dashboard.mjs | Built |
| 11-F010 | Add | apps/web/components/drawn-support/register/spec16.ts | Built |
| 11-F011 | New settlement | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F012 | Add a bank | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F013 | Change grade or step | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-F014 | Final settlement | apps/web/lib/app-shell/role-nav.json | Built |
| 11-F015 | Change grade A1 | — | Missing |
| 11-F016 | Answer | apps/web/components/drawn-support/register/spec17.ts | Built |
| 11-F017 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 11-F018 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 11-F019 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 11-F020 | Check | apps/web/components/drawn-support/area-homes.ts | Built |
| 11-F021 | Put into use | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 11-F022 | Ask about my pay | apps/web/components/hr/pay/forms.tsx | Old-CSS? |
| 11-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |

### 12-director

Drawn wrapper used by: apps/web/components/dashboards/dw/dw.tsx, apps/web/components/drawn/Dw12.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 12-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 12-S002 | Approvals | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S003 | Money | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S004 | Hospital activity | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S005 | Departments | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S006 | Staff | apps/web/lib/app-shell/catalog.json | Built |
| 12-S007 | Supplies | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S008 | Quality and safety | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S009 | Action follow-up | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S010 | Announcements | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S011 | Delegation | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S012 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 12-S013 | Hospital settings | apps/web/lib/app-shell/catalog.json | Built |
| 12-S014 | Director’s account | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S015 | Notifications | apps/web/components/dashboards/dw/dw-inbox.tsx | Drawn-only |
| 12-S016 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 12-S017 | My work › December payroll, #staff | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 12-S018 | My work › Announcements | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S019 | My work › Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 12-S020 | My work › Approvals | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S021 | My work › Money | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S022 | My work › Hospital activity | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S023 | My work › Quality and safety | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S024 | My work › Supplies | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S025 | Approvals › December payroll, #staff | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 12-S026 | Money › Closing of # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 12-S027 | Departments › Outpatients | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S028 | Supplies › Anaesthesia consumables, #months | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 12-S029 | Quality and safety › Patient fall in ward B | — | Missing |
| 12-S030 | Reports › Monthly activity report to the district | — | Missing |
| 12-S031 | Director’s account › # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 12-S032 | Supplies › Approvals | apps/web/lib/app-shell/role-nav.json | Built |
| 12-S033 | Reports › Approvals | apps/web/lib/app-shell/role-nav.json | Built |
| 12-F001 | New action | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F002 | Report an incident | apps/web/components/support-clinics/spec-18.ts | Built |
| 12-F003 | Review emergency access | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F004 | Mark done | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F005 | New announcement | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F006 | Name an acting director | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F007 | Record an entry | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F008 | Approve | apps/web/components/drawn-support/register/spec17.ts | Built |
| 12-F009 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 12-F010 | Ask for more information | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F011 | Change head of department | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-F012 | Assign | apps/web/components/drawn-support/area-homes.ts | Built |
| 12-F013 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 12-F014 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 12-F015 | Confirm | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 12-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 12-D002 | Revenue this month | — | Missing |
| 12-D003 | Cash and bank | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-D004 | Owed by insurers | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-D005 | Owed to suppliers | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-D006 | Outpatients | apps/web/lib/app-shell/role-nav.json | Built |
| 12-D007 | Emergencies | apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx | Old-CSS? |
| 12-D008 | Admissions | apps/web/lib/app-shell/job-nav.json | Built |
| 12-D009 | Operations | apps/web/lib/app-shell/catalog.json | Built |
| 12-D010 | Employed | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-D011 | On duty now | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-D012 | On leave today | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 12-D013 | Posts vacant | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |

### 15-administration-it

Drawn wrapper used by: apps/web/components/drawn/Dw15.tsx, apps/web/components/hospital-areas/drawn.tsx, apps/web/components/identity-and-access/Drawn15.tsx, apps/web/components/identity-and-access/admin-it/AdminItScreen.tsx, apps/web/components/identity-and-access/admin-it/Pages.tsx, apps/web/components/identity-and-access/admin-it/Register.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 15-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 15-S002 | Staff accounts | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S003 | Onboarding and verification | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S004 | Roles and permissions | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S005 | Clinical privileges | apps/web/components/identity-and-access/ScreensWorkbench.tsx | Built |
| 15-S006 | Access reviews | apps/web/lib/app-shell/catalog.json | Built |
| 15-S007 | Sessions and devices signed in | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S008 | Emergency access review | apps/web/components/identity-and-access/ScreensWorkbench.tsx | Built |
| 15-S009 | Access requests | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S010 | Facility hierarchy | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S011 | Locations | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S012 | Service catalogue | apps/web/lib/app-shell/catalog.json | Built |
| 15-S013 | Configuration changes | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S014 | Forms and document templates | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S015 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 15-S016 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 15-S017 | Notifications | apps/web/components/identity-and-access/admin-it/Pages.tsx | Drawn-only |
| 15-S018 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 15-S019 | My work › Yves Kamdem | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 15-S020 | My work › Staff accounts | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S021 | My work › Onboarding and verification | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S022 | My work › Roles and permissions | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S023 | Staff accounts › Alice Tabi | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S024 | Onboarding and verification › Yves Kamdem | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S025 | Roles and permissions › Nurse | apps/web/components/drawn-support/area-homes.ts | Built |
| 15-S026 | Clinical privileges › Dr Paul Manga | apps/web/components/identity-and-access/ScreensWorkbench.tsx | Detail (register found; verify record page) |
| 15-S027 | Access reviews › Marc Ondoa | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 15-S028 | Sessions and devices signed in › Alice Tabi | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S029 | Emergency access review › Dr Paul Manga | apps/web/components/identity-and-access/ScreensWorkbench.tsx | Detail (register found; verify record page) |
| 15-S030 | Access requests › Alice Tabi | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S031 | Facility hierarchy › Padre Pio Hospital | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S032 | Locations › MED-W | apps/web/lib/identity-and-access/admin-it/admin-it.test.mjs | Built |
| 15-S033 | Service catalogue › General consultation | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 15-S034 | Configuration changes › Cashier shift length #h → #h | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S035 | Forms and document templates › Discharge summary | apps/web/app/ui/catalog/screen-contract.mjs | Old-CSS? |
| 15-S036 | Audit search | apps/web/lib/app-shell/catalog.json | Built |
| 15-S037 | Clinical record history | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S038 | Retention, holds and disposal | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S039 | Consent directives | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S040 | Disclosure requests | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S041 | Privacy requests and incidents | apps/web/lib/app-shell/catalog.json | Built |
| 15-S042 | My work › Audit search | apps/web/lib/app-shell/catalog.json | Built |
| 15-S043 | My work › Clinical record history | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S044 | Audit search › Alice Tabi | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 15-S045 | Clinical record history › Consultation PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S046 | Retention, holds and disposal › Cashier receipts # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S047 | Consent directives › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S048 | Disclosure requests › CNPS | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-S049 | Privacy requests and incidents › Correction request | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-S050 | Terminology | apps/web/lib/app-shell/catalog.json | Built |
| 15-S051 | Formulary | apps/web/lib/app-shell/catalog.json | Built |
| 15-S052 | Clinical rule packages | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S053 | Content validation | apps/web/lib/app-shell/catalog.json | Built |
| 15-S054 | Message templates and routing | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S055 | My work › Terminology | apps/web/lib/app-shell/catalog.json | Built |
| 15-S056 | My work › Formulary | apps/web/lib/app-shell/catalog.json | Built |
| 15-S057 | My work › Clinical rule packages | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S058 | Terminology › ICD-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 15-S059 | Formulary › Paracetamol | apps/web/lib/synthetic-preview/backend.mjs | Old-CSS? |
| 15-S060 | Clinical rule packages › Allergy and interaction checks | — | Missing |
| 15-S061 | Content validation › Allergy and interaction checks | — | Missing |
| 15-S062 | Message templates and routing › Critical result | apps/web/lib/app-shell/catalog.json | Built |
| 15-S063 | Devices and gateways | apps/web/lib/app-shell/catalog.json | Built |
| 15-S064 | Device enrolment and mapping | apps/web/lib/app-shell/catalog.json | Built |
| 15-S065 | Patient and device links | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S066 | Device data held back | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S067 | Partner integrations | apps/web/lib/app-shell/job-nav.json | Built |
| 15-S068 | Developer applications | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S069 | Message monitor | apps/web/lib/app-shell/job-nav.json | Built |
| 15-S070 | Mapping and contract checks | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S071 | Held messages and replay | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S072 | Offline and pending changes | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S073 | Sync conflicts | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S074 | Ownership transfer and history | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S075 | Service interruptions | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S076 | Service health | apps/web/lib/app-shell/catalog.json | Built |
| 15-S077 | IT incidents | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S078 | Backups | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S079 | Recovery | apps/web/lib/app-shell/catalog.json | Built |
| 15-S080 | Delivery failures | apps/web/lib/app-shell/catalog.json | Built |
| 15-S081 | Sites and cells | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S082 | New hospital set-up | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S083 | Version rollout | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S084 | My work › Devices and gateways | apps/web/lib/app-shell/catalog.json | Built |
| 15-S085 | My work › Device enrolment and mapping | apps/web/lib/app-shell/catalog.json | Built |
| 15-S086 | My work › Patient and device links | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S087 | Devices and gateways › Vital signs monitor VS-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 15-S088 | Device enrolment and mapping › SN-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 15-S089 | Patient and device links › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S090 | Device data held back › RAW-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S091 | Partner integrations › OHN | apps/web/lib/app-shell/job-nav.json | Built |
| 15-S092 | Developer applications › Lab analyser bridge | — | Missing |
| 15-S093 | Message monitor › c-# | apps/web/lib/app-shell/job-nav.json | Detail (register found; verify record page) |
| 15-S094 | Mapping and contract checks › Lab result to OHN | — | Missing |
| 15-S095 | Held messages and replay › result.verified # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S096 | Offline and pending changes › PP-#observations | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S097 | Sync conflicts › PP-#contact | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S098 | Ownership transfer and history › Ward server A | — | Missing |
| 15-S099 | Service interruptions › Internet link | — | Missing |
| 15-S100 | Service health › Clinical | apps/web/components/drawn-support/register/spec17.ts | Built |
| 15-S101 | IT incidents › Slow operations service | — | Missing |
| 15-S102 | Backups › # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S103 | Recovery › # | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 15-S104 | Delivery failures › Appointment reminder | — | Missing |
| 15-S105 | Sites and cells › Padre Pio Hospital | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S106 | New hospital set-up › New clinic | apps/web/lib/nutrition/i18n.ts | Old-CSS? |
| 15-S107 | Version rollout › # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 15-S108 | My work › Configuration changes | apps/web/lib/app-shell/role-nav.json | Built |
| 15-S109 | My work › Access reviews | apps/web/lib/app-shell/catalog.json | Built |
| 15-F001 | New account | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F002 | Suspend | apps/web/components/drawn-support/register/spec17.ts | Built |
| 15-F003 | Approve | apps/web/components/drawn-support/register/spec17.ts | Built |
| 15-F004 | Reactivate | apps/web/components/drawn-support/register/spec17.ts | Built |
| 15-F005 | Start onboarding | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F006 | Record identity check | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F007 | New role | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F008 | Propose a change | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F009 | New privilege | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F010 | Renew | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F011 | Start a review | apps/web/lib/identity-and-access/admin-it/bindings.ts | Drawn-only |
| 15-F012 | Keep the access | apps/web/lib/identity-and-access/admin-it/bindings.ts | Drawn-only |
| 15-F013 | End this session | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F014 | Request access | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F015 | Add | apps/web/components/drawn-support/register/spec16.ts | Built |
| 15-F016 | Close | apps/web/components/drawn-support/DualPreview.tsx | Built |
| 15-F017 | New location | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F018 | Stop using | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F019 | New service | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F020 | Prepare a change | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F021 | New template | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F022 | New version | apps/web/components/support-clinics/spec-18.ts | Built |
| 15-F023 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 15-F024 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 15-F025 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 15-F026 | Change job or department | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F027 | Close account | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F028 | Retire | apps/web/components/hospital-areas/text.ts | Built |
| 15-F029 | Withdraw | apps/web/components/identity-and-access/GrantAdminWorkbench.tsx | Built |
| 15-F030 | Remove the access | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F031 | Device lost: block it | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F032 | Flag for follow-up | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F033 | New review | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F034 | Put a hold | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F035 | Capture consent | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F036 | Verify before use | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F037 | New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 15-F038 | Record one | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F039 | Record what was done | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F040 | Justified | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F041 | Propose disposal | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F042 | Withdrawal asked | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F043 | Add a local term | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F044 | Add a product | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F045 | New package | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F046 | New validation | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F047 | Record a test run | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F048 | New message | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F049 | Change wording | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F050 | Stop (status only, never deleted) | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F051 | Clinical sign-off | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F052 | Stop | apps/web/components/drawn-support/register/spec16.ts | Built |
| 15-F053 | Take out of use | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F054 | Enrol a device | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F055 | Link a device | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F056 | End the link | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F057 | Correct and release | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F058 | New partner | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F059 | Register an application | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F060 | Renew secret | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F061 | New mapping | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F062 | Run the test cases | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F063 | Propose a replay | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F064 | Resolve | apps/web/components/drawn-support/register/connect-transport.ts | Built |
| 15-F065 | New transfer | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F066 | Declare an interruption | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F067 | Explore logs and traces | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F068 | Open an incident | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F069 | Declare | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F070 | Add to the timeline | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F071 | Record a restore test | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F072 | New recovery plan | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F073 | Record qualification | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F074 | Set up a hospital | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F075 | New rollout | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F076 | Start with first sites | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F077 | Run diagnostics | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F078 | Reject (kept in the log) | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F079 | Revoke | apps/web/components/identity-and-access/GrantAdminWorkbench.tsx | Built |
| 15-F080 | Put aside | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F081 | Abandon | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-F082 | Discard with a reason | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F083 | Service recovered | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F084 | Told another way | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-F085 | Plan a migration | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 15-D002 | Verify integrity | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D003 | Send for validation | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D004 | View API catalogue | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D005 | Send again (no duplicate) | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D006 | Send now | apps/web/lib/hr/people/catalogue.ts | Built |
| 15-D007 | Freeze the source | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D008 | Back up now | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D009 | Ask for approval | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 15-D010 | Try again | apps/web/components/drawn-support/support-text.ts | Built |
| 15-D011 | Send for approval | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 15-D012 | Data erasure requests (security officer, director, admin): record, approve by another person, carry out. | — | Missing |
| 15-D013 | Module competency (admin, content lead, director): add, confirm by another person, withdraw. | — | Missing |

### 16-blood-bank-mortuary

Drawn wrapper used by: apps/web/components/drawn/Dw16.tsx, apps/web/components/drawn-support/AreaHome.tsx, apps/web/components/drawn-support/register/RegisterApp.tsx, apps/web/components/drawn-support/register/RegisterPages.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 16-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S002 | Donors and collection | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S003 | Unit intake and screening | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S004 | Blood unit inventory | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S005 | Blood requests | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S006 | Compatibility and reservation | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S007 | Issue and return | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S008 | Transfusion reactions | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S009 | Discard register | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S010 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 16-S011 | Notifications | apps/web/components/support-clinics/register/words.ts | Drawn-only |
| 16-S012 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 16-S013 | My work › Paul Ndi | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S014 | My work › Donors and collection | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S015 | My work › Unit intake and screening | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S016 | My work › Blood unit inventory | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S017 | Donors and collection › Paul Ndi | apps/web/components/drawn-support/register/spec16.ts | Detail (register found; verify record page) |
| 16-S018 | Unit intake and screening › Donor DON-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S019 | Blood unit inventory › U-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S020 | Blood requests › PP-# | apps/web/components/drawn-support/register/spec16.ts | Detail (register found; verify record page) |
| 16-S021 | Compatibility and reservation › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S022 | Issue and return › U-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S023 | Transfusion reactions › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S024 | Discard register › U-# | apps/web/components/drawn-support/register/spec16.ts | Detail (register found; verify record page) |
| 16-S025 | Bedside verification | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S026 | Transfusion monitoring | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S027 | My work › Blood requests | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S028 | My work › Bedside verification | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S029 | My work › Transfusion monitoring | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S030 | Bedside verification › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S031 | Transfusion monitoring › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S032 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 16-S033 | My work › Compatibility and reservation | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S034 | Settings › Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 16-S035 | Mortuary register | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S036 | Mortuary intake | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S037 | Storage and custody transfer | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S038 | Release review | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S039 | Handover record | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S040 | My work › Mortuary register | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S041 | My work › Mortuary intake | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-S042 | My work › Storage and custody transfer | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S043 | Mortuary register › Mortuary register › Open | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S044 | Mortuary intake › Ebenezer Tamba | apps/web/components/drawn-support/register/spec16.ts | Detail (register found; verify record page) |
| 16-S045 | Storage and custody transfer › Ebenezer Tamba | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S046 | Release review › Ebenezer Tamba | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S047 | Handover record › Ebenezer Tamba | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 16-S048 | My work › Release review | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-S049 | My work › Transfusion reactions | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-F001 | New donor | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F002 | Receive a unit | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F003 | Record screening results | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F004 | Add a unit | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F005 | Hold the unit | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F006 | Request blood | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F007 | New cross-match | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F008 | Second check | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F009 | Issue a unit | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F010 | Hand over to ward | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F011 | Report a reaction | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F012 | Record a discard | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F013 | Witness the destruction | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F014 | Refuse donor | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F015 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 16-F016 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 16-F017 | Reject unit | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F018 | Discard | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F019 | Cannot supply | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F020 | Release the reservation | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F021 | Start a check | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F022 | Witness confirms identity and group | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F023 | Start a transfusion | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F024 | Record observations | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F025 | Stop: does not match | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F026 | Finish | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F027 | Suspected reaction: stop | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F028 | Record identification | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F029 | New intake | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F030 | Receive the body | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F031 | Move a body | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F032 | Receiver confirms | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F033 | Ask for release | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F034 | Check the documents | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F035 | Record handover | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F036 | Sign the handover | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F037 | Police notified | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F038 | Refuse: document missing | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-F039 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 16-D001 | Record eligibility | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-D002 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 16-D003 | Accept request | apps/web/components/drawn-support/register/spec16.ts | Built |
| 16-D004 | Start investigation | apps/web/components/drawn-support/register/spec16.ts | Built |

### 17-insurance-referrals-transport

Drawn wrapper used by: apps/web/components/drawn/Dw17.tsx, apps/web/components/drawn-support/AreaHome.tsx, apps/web/components/drawn-support/register/RegisterApp.tsx, apps/web/components/drawn-support/register/RegisterPages.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 17-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S002 | Payers and plans | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S003 | Eligibility | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S004 | Authorisation requests | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S005 | Authorisation tracking | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S006 | Claim preparation | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S007 | Submission and answers | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S008 | Appeals and settlement | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S009 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 17-S010 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 17-S011 | Notifications | apps/web/components/support-clinics/register/words.ts | Drawn-only |
| 17-S012 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 17-S013 | My work › CNPS | apps/web/lib/hr/people/catalogue.ts | Built |
| 17-S014 | My work › Payers and plans | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S015 | My work › Eligibility | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S016 | My work › Authorisation requests | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S017 | Payers and plans › CNPS | apps/web/lib/hr/people/catalogue.ts | Built |
| 17-S018 | Eligibility › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S019 | Authorisation requests › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S020 | Authorisation tracking › PA-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S021 | Claim preparation › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S022 | Submission and answers › CLM-# | apps/web/components/drawn-support/register/spec17.ts | Detail (register found; verify record page) |
| 17-S023 | Appeals and settlement › CLM-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S024 | My work › Claim preparation | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S025 | My work › Appeals and settlement | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S026 | Referral preparation | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S027 | Referral worklist | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S028 | Acceptance | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S029 | Follow-up and closure | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S030 | My work › Referral preparation | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S031 | My work › Referral worklist | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S032 | Referral preparation › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S033 | Referral worklist › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S034 | Acceptance › RFL-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S035 | Follow-up and closure › RPR-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S036 | Transition handover | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S037 | Transport requests | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S038 | My work › Acceptance | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S039 | Transition handover › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S040 | Transport requests › PP-# | apps/web/components/drawn-support/register/spec17.ts | Detail (register found; verify record page) |
| 17-S041 | Dispatch board | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S042 | Dispatch assignment | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S043 | Trips and handover | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S044 | Delays and exceptions | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S045 | Fleet | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S046 | My work › Dispatch board | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S047 | My work › Transport requests | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S048 | My work › Dispatch assignment | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S049 | Dispatch board › AMB-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S050 | Dispatch assignment › TRQ-# | apps/web/components/drawn-support/register/spec17.ts | Detail (register found; verify record page) |
| 17-S051 | Trips and handover › ASN-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S052 | Delays and exceptions › AMB-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 17-S053 | Fleet › LT-#AA | apps/web/components/drawn-support/register/spec17.ts | Detail (register found; verify record page) |
| 17-S054 | Vehicle checks | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-S055 | My work › Trips and handover | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S056 | My work › Delays and exceptions | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-S057 | Vehicle checks › AMB-# | apps/web/components/drawn-support/register/spec17.ts | Detail (register found; verify record page) |
| 17-F001 | New payer or plan | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F002 | Suspend | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F003 | Check eligibility | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F004 | Record covered | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F005 | New request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F006 | Send to payer | apps/web/components/drawn-support/register/connect-insurance.ts | Built |
| 17-F007 | Follow a request | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F008 | Chase the payer | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F009 | New claim | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F010 | Check the claim | apps/web/components/drawn-support/register/connect-insurance.ts | Built |
| 17-F011 | Record a submission | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F012 | Paid in full | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F013 | New appeal | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F014 | Send appeal | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F015 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 17-F016 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 17-F017 | Record not covered | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F018 | Record the answer | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F019 | Partly paid or refused | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F020 | Prepare a referral | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F021 | Sign the referral | apps/web/components/drawn-support/register/connect-referrals.ts | Built |
| 17-F022 | Record a referral | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F023 | Review a referral | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F024 | Accept | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-F025 | Record news | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F026 | Patient refuses | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F027 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-F028 | Close | apps/web/components/drawn-support/DualPreview.tsx | Built |
| 17-F029 | New handover | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F030 | Patient leaves | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F031 | New follow-up | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F032 | Ask for transport | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F033 | Cancel | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-F034 | New assignment | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F035 | Equipment checked | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F036 | Start a trip | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F037 | Report | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 17-F038 | Escalate | apps/web/components/drawn-support/register/spec16.ts | Built |
| 17-F039 | Add a vehicle | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F040 | Send for service | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F041 | Out of service | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F042 | Resolve | apps/web/components/drawn-support/register/connect-transport.ts | Built |
| 17-F043 | Add an event | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F044 | New check | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F045 | Sign the check | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-F046 | Report a fault | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 17-D002 | Take charge | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-D003 | Mark busy | apps/web/components/drawn-support/register/spec17.ts | Built |
| 17-D004 | Accept | apps/web/components/drawn-support/area-homes.ts | Built |
| 17-D005 | Trip costs (dispatcher, crew, director): add, approve by another person. | — | Missing |
| 17-D006 | Referral follow-up: Escalate and Answered steps. | — | Missing |

### 18-support-services-clinics

Drawn wrapper used by: apps/web/components/drawn/Dw18.tsx, apps/web/components/drawn-support/AreaHome.tsx, apps/web/components/support-clinics/register/Workspace.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 18-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S002 | Patients and diets | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S003 | Diet orders | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S004 | Meal production | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S005 | Meal delivery | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S006 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 18-S007 | Notifications | apps/web/components/support-clinics/register/words.ts | Drawn-only |
| 18-S008 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 18-S009 | My work › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 18-S010 | My work › Patients and diets | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S011 | My work › Diet orders | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S012 | My work › Meal production | apps/web/components/drawn-support/area-homes.ts | Built |
| 18-S013 | Patients and diets › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 18-S014 | Diet orders › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 18-S015 | Meal production › Lunch | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S016 | Meal delivery › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S017 | My work › Meal delivery | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S018 | Obstetrics and gynaecology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S019 | Paediatrics and neonatology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S020 | Cardiology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S021 | Dentistry | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S022 | Dermatology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S023 | Chronic disease and endocrinology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S024 | Oncology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S025 | Rehabilitation | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S026 | Work orders | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S027 | Obstetrics and gynaecology › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S028 | Paediatrics and neonatology › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S029 | Cardiology › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S030 | Dentistry › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S031 | Dermatology › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S032 | Chronic disease and endocrinology › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S033 | Oncology › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S034 | Rehabilitation › PP-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S035 | Work orders › Suction pump # | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S036 | Equipment register | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S037 | Commissioning | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S038 | Maintenance records | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S039 | Return to service or retirement | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S040 | My work › Equipment register | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S041 | My work › Commissioning | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S042 | My work › Work orders | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S043 | Equipment register › Ultrasound # | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S044 | Commissioning › Ultrasound # | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S045 | Maintenance records › WO-# | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S046 | Return to service or retirement › Suction pump # | apps/web/components/support-clinics/spec-18.ts | Detail (register found; verify record page) |
| 18-S047 | My work › Obstetrics and gynaecology | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S048 | Hospital operations | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S049 | Clinical analytics | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S050 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 18-S051 | Hospital operations › Outpatient visits | — | Missing |
| 18-S052 | Clinical analytics › Antenatal fourth visit | — | Missing |
| 18-S053 | Settings › Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 18-S054 | Settings › Settings (2) | apps/web/components/drawn-support/register/icons.ts | Built |
| 18-S055 | Settings › Settings (3) | apps/web/components/drawn-support/register/icons.ts | Built |
| 18-S056 | Settings › Settings (4) | apps/web/components/drawn-support/register/icons.ts | Built |
| 18-S057 | Financial analytics | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S058 | Report catalogue | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S059 | Prepare and submit reports | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S060 | My work › Hospital operations | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S061 | My work › Clinical analytics | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S062 | My work › Financial analytics | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S063 | Financial analytics › Receipts | apps/web/lib/app-shell/role-nav.json | Built |
| 18-S064 | Report catalogue › Monthly activity | apps/web/components/statistics/i18n-reports.ts | Old-CSS? |
| 18-S065 | Prepare and submit reports › Monthly disease report | — | Missing |
| 18-S066 | Reporting areas | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S067 | Data needing attention | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S068 | Report archive | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S069 | Report forms | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-S070 | Reporting areas › Maternity | apps/web/lib/app-shell/role-nav.json | Built |
| 18-S071 | Data needing attention › Missing sex | — | Missing |
| 18-S072 | Report archive › Monthly disease report October | — | Missing |
| 18-S073 | Report forms › Monthly disease report | — | Missing |
| 18-F001 | Add a patient | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F002 | Update fasting | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F003 | New diet order | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F004 | Check restrictions and allergies | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F005 | Plan a meal | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F006 | Close the list at cut-off | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F007 | Discharged: close | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F008 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 18-F009 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 18-F010 | Confirm delivered | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F011 | Enrol a patient | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F012 | Report a fault | apps/web/components/drawn-support/register/spec17.ts | Built |
| 18-F013 | Register equipment | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F014 | Mark unsafe | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F015 | Commission | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F016 | Record tests | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F017 | Write a record | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F018 | Sign the record | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F019 | Ask for return | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F020 | Sign the assessment | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F021 | Reject | apps/web/components/drawn-support/register/spec16.ts | Built |
| 18-F022 | Return to service | apps/web/components/drawn-support/register/spec17.ts | Built |
| 18-F023 | Run the report | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F024 | Add a report | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F025 | Add a figure | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F026 | Enter paper register total | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F027 | Raise a check | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F028 | Ask for correction | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F029 | New report | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F030 | Send for approval | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 18-F031 | New version | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F032 | Retire | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-F033 | Validate | apps/web/components/drawn-support/register/RegisterApp.tsx | Drawn-only |
| 18-F034 | Corrected | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 18-D002 | Start work | apps/web/components/support-clinics/spec-18.ts | Built |
| 18-D003 | Meal substitutions, Kitchen incidents (diet, kitchen). | — | Missing |
| 18-D004 | Indicators and Report schedules (statistician, director, department head). | — | Missing |
| 18-D005 | Diet orders: Change the diet. Work orders: Escalate overdue, Resume work. | — | Missing |

### 19-health-programmes

Drawn wrapper used by: apps/web/components/drawn/Dw19.tsx, apps/web/components/drawn-support/AreaHome.tsx, apps/web/components/programmes/drawn/Frame.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 19-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S002 | Malaria overview | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S003 | Fever screening | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S004 | Malaria test and result | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S005 | Malaria case register | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S006 | Case classification | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S007 | Treatment and care plan | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S008 | Severe case admission | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S009 | Outcome and follow-up | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S010 | Malaria prevention in pregnancy | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S011 | Malaria vaccine | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S012 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 19-S013 | Notifications | apps/web/components/programmes/drawn/Pages.tsx | Drawn-only |
| 19-S014 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 19-S015 | My work › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 19-S016 | My work › Malaria overview | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S017 | My work › Fever screening | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S018 | My work › Malaria test and result | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S019 | Malaria overview › Medicine | apps/web/lib/identity-and-access/admin-it/admin-it.test.mjs | Built |
| 19-S020 | Fever screening › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S021 | Malaria test and result › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S022 | Malaria case register › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S023 | Case classification › MAL-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S024 | Treatment and care plan › MAL-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S025 | Severe case admission › MAL-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S026 | Outcome and follow-up › MAL-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S027 | Malaria prevention in pregnancy › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S028 | Malaria vaccine › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S029 | Disease surveillance | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S030 | Case signals | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S031 | Notifiable case | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S032 | Case list | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S033 | Notifiable laboratory results | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S034 | Investigation and assignment | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S035 | Contacts and exposure | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S036 | Outcome, death and referral link | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S037 | Weekly and zero reporting | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S038 | Facility malaria report | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S039 | District feedback | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S040 | Test and medicine stock | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S041 | My work › Disease surveillance | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S042 | My work › Case signals | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S043 | My work › Notifiable case | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S044 | Disease surveillance › Cholera | — | Missing |
| 19-S045 | Case signals › Automatic | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S046 | Notifiable case › Measles | — | Missing |
| 19-S047 | Case list › Measles | — | Missing |
| 19-S048 | Notifiable laboratory results › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S049 | Investigation and assignment › MAL-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S050 | Contacts and exposure › NOT-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S051 | Outcome, death and referral link › NOT-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S052 | Weekly and zero reporting › #W# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S053 | Facility malaria report › November # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S054 | District feedback › District | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S055 | Test and medicine stock › Rapid tests | — | Missing |
| 19-S056 | Community and event surveillance | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S057 | Community interventions | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S058 | Community visits | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S059 | My work › Community and event surveillance | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S060 | My work › Community interventions | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S061 | My work › Community visits | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-S062 | Community and event surveillance › Bonanjo | — | Missing |
| 19-S063 | Community interventions › Bonanjo | — | Missing |
| 19-S064 | Community visits › Bonanjo | — | Missing |
| 19-S065 | Coverage dashboard | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S066 | Health ID and coverage lookup | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S067 | Assisted enrolment | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S068 | Coverage on service date | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S069 | Benefit estimate | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S070 | Pre-authorisation and reservation | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S071 | Check-in coverage exceptions | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S072 | Covered services used | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S073 | Waiver and social support | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S074 | Membership and renewal | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S075 | Coverage complaints and appeals | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S076 | Use and access report | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S077 | My work › Coverage dashboard | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S078 | My work › Health ID and coverage lookup | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 19-S079 | My work › Assisted enrolment | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S080 | Coverage dashboard › Patients covered | apps/web/components/billing-and-cashier/cx/Insurance.tsx | Old-CSS? |
| 19-S081 | Health ID and coverage lookup › OHN-# | apps/web/lib/app-shell/job-nav.json | Detail (register found; verify record page) |
| 19-S082 | Assisted enrolment › PP-# | apps/web/lib/app-shell/job-nav.json | Detail (register found; verify record page) |
| 19-S083 | Coverage on service date › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S084 | Benefit estimate › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S085 | Pre-authorisation and reservation › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S086 | Check-in coverage exceptions › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S087 | Covered services used › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S088 | Waiver and social support › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S089 | Membership and renewal › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S090 | Coverage complaints and appeals › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S091 | Use and access report › November # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S092 | Charges, invoices and claims | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S093 | Payer and revenue dashboard | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S094 | Receivables and ageing | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S095 | Remittance matching | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S096 | Credit notes and recoveries | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S097 | Cost centres and service costing | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S098 | Financing and spending report | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S099 | My work › Charges, invoices and claims | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S100 | My work › Payer and revenue dashboard | apps/web/lib/app-shell/job-nav.json | Built |
| 19-S101 | My work › Receivables and ageing | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S102 | Charges, invoices and claims › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 19-S103 | Payer and revenue dashboard › CNPS | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-S104 | Receivables and ageing › CNPS | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-S105 | Remittance matching › CNPS | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-S106 | Credit notes and recoveries › CLM-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S107 | Cost centres and service costing › Maternity | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S108 | Financing and spending report › November # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S109 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 19-S110 | My work › Facility malaria report | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S111 | National exchange connection | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S112 | Data sharing and consent | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S113 | Code and national mappings | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S114 | Outgoing messages and receipts | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S115 | Exchange errors | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-S116 | National feedback and policy updates | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S117 | Exchange reconciliation and ownership | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S118 | Patient linkage and merge review | apps/web/lib/app-shell/role-nav.json | Built |
| 19-S119 | National exchange connection › PPH-DLA | — | Missing |
| 19-S120 | Data sharing and consent › Disease reports | — | Missing |
| 19-S121 | Code and national mappings › Malaria confirmed | — | Missing |
| 19-S122 | Outgoing messages and receipts › Weekly report W# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S123 | Exchange errors › OBX-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 19-S124 | National feedback and policy updates › Ministry | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-S125 | Exchange reconciliation and ownership › November # | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-S126 | Patient linkage and merge review › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 19-F001 | New screening | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F002 | Sign | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F003 | Order a test | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F004 | Record result | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F005 | Open a case | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F006 | Close the episode | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F007 | Classify | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F008 | Send to verify | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F009 | New plan | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F010 | Record | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F011 | Confirm | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 19-F012 | Record outcome | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F013 | Record dose | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F014 | Record a vaccination | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F015 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 19-F016 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 19-F017 | Start investigation | apps/web/components/drawn-support/register/spec16.ts | Built |
| 19-F018 | Report a signal | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F019 | Make a case | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F020 | New notification | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F021 | Verify | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F022 | Add a case | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F023 | Correct | apps/web/components/drawn-support/register/RegisterApp.tsx | Drawn-only |
| 19-F024 | Review and notify | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F025 | Assign | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F026 | Add a contact | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F027 | Record a follow-up | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F028 | Link | apps/web/components/drawn-support/AreaHome.tsx | Built |
| 19-F029 | New week | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F030 | Missing: send now | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F031 | New report | apps/web/components/support-clinics/spec-18.ts | Built |
| 19-F032 | Record action | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F033 | Ask the stock office | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F034 | Dismiss with reason | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F035 | Close | apps/web/components/drawn-support/DualPreview.tsx | Built |
| 19-F036 | Not notifiable | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F037 | Became ill | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F038 | Finished | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F039 | Report an event | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F040 | Plan an intervention | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F041 | Record results | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F042 | Record a visit | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F043 | Look up | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F044 | Link to the record | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F045 | Enrol | apps/web/components/support-clinics/connections-18.ts | Drawn-only |
| 19-F046 | Send | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F047 | Check | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F048 | New estimate | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F049 | Patient accepts | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F050 | New reservation | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F051 | Resolve | apps/web/components/drawn-support/register/connect-transport.ts | Built |
| 19-F052 | Request | apps/web/components/drawn-support/register/connect-transport.ts | Built |
| 19-F053 | Record renewal | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F054 | Investigate | apps/web/lib/app-shell/role-dashboard.mjs | Built |
| 19-F055 | No match | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F056 | Patient declines | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F057 | Capture a charge | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F058 | Invoice | apps/web/lib/app-shell/catalog.json | Built |
| 19-F059 | Chase | apps/web/components/drawn-support/register/spec17.ts | Built |
| 19-F060 | Record a payment | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F061 | Match | apps/web/lib/app-shell/role-dashboard.mjs | Built |
| 19-F062 | New note | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F063 | Approve | apps/web/components/drawn-support/register/spec17.ts | Built |
| 19-F064 | Add a centre | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F065 | Update | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F066 | Settled | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F067 | Ask write-off | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F068 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F069 | Close the period | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F070 | Test | apps/web/components/drawn-support/area-homes.ts | Built |
| 19-F071 | Suspend | apps/web/components/drawn-support/register/spec17.ts | Built |
| 19-F072 | Add a mapping | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F073 | Change | apps/web/components/drawn-support/register/RegisterApp.tsx | Drawn-only |
| 19-F074 | Receipt recorded | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F075 | Send again | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F076 | Fix and resend | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F077 | Acknowledge | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F078 | Explain the difference | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F079 | Propose | apps/web/components/support-clinics/spec-18.ts | Built |
| 19-F080 | Same person: link | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-F081 | Abandon | apps/web/lib/hr/people/catalogue.ts | Built |
| 19-F082 | Different people | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 19-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 19-D002 | Start | apps/web/components/drawn-support/register/spec16.ts | Built |
| 19-D003 | Cover tariffs (finance, coverage, director): propose, approve by another person, retire. | — | Missing |

### 20-patient-portal-staff-phone

Drawn wrapper used by: apps/web/components/drawn/Dw20.tsx, apps/web/components/patient-portal/PatientPortal.tsx, apps/web/components/patient-portal/PortalAdminDrawn.tsx, apps/web/components/patient-portal/PortalPublic.tsx, apps/web/components/patient-portal/ProxyAccessWorkbench.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 20-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 20-S002 | My care | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S003 | My health record | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S004 | Book an appointment | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S005 | My appointments | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S006 | Messages to the care team | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S007 | Family access | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S008 | My bills | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S009 | Preferences and corrections | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S010 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 20-S011 | Notifications | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S012 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 20-S013 | My work › Consultation with Dr Ewane | — | Missing |
| 20-S014 | My work › My care | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S015 | My work › My health record | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S016 | My work › Book an appointment | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S017 | My care › Consultation with Dr Ewane | — | Missing |
| 20-S018 | My health record › Allergy: penicillin | — | Missing |
| 20-S019 | My appointments › General consultation | apps/web/components/analytics/director/DirectorWorkspace.tsx | Old-CSS? |
| 20-S020 | Messages to the care team › My doctor | — | Missing |
| 20-S021 | Family access › Sarah Tamba | apps/web/components/patient-portal/portal-text.ts | Detail (register found; verify record page) |
| 20-S022 | My bills › FAC-# | apps/web/components/patient-portal/portal-text.ts | Detail (register found; verify record page) |
| 20-S023 | Preferences and corrections › Language | apps/web/components/drawn-support/AreaHome.tsx | Built |
| 20-S024 | My work › My appointments | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S025 | My tasks | apps/web/components/nursing/MyNursingTasks.tsx | Old-CSS? |
| 20-S026 | Alerts | apps/web/app/api/clinical/observation-governance/alerts/route.ts | Old-CSS? |
| 20-S027 | Rounds and notes | apps/web/components/wards-maternity/ward-record-spec.ts | Old-CSS? |
| 20-S028 | My staff card | — | Missing |
| 20-S029 | Clock in and out | — | Missing |
| 20-S030 | My leave | apps/web/components/hr/MyLeave.tsx | Old-CSS? |
| 20-S031 | Results I ordered | — | Missing |
| 20-S032 | My certificates | — | Missing |
| 20-S033 | Staff directory | apps/web/lib/app-shell/catalog.json | Built |
| 20-S034 | My profile and settings | — | Missing |
| 20-S035 | Offline entries on this phone | — | Missing |
| 20-S036 | My work › My tasks | apps/web/components/nursing/MyNursingTasks.tsx | Old-CSS? |
| 20-S037 | My work › Alerts | apps/web/app/api/clinical/observation-governance/alerts/route.ts | Old-CSS? |
| 20-S038 | My work › Rounds and notes | apps/web/components/wards-maternity/ward-record-spec.ts | Old-CSS? |
| 20-S039 | My tasks › Observations bed MED-# | apps/web/components/nursing/MyNursingTasks.tsx | Detail (register found; verify record page) |
| 20-S040 | Alerts › Critical result: potassium # | apps/web/app/api/clinical/observation-governance/alerts/route.ts | Detail (register found; verify record page) |
| 20-S041 | Rounds and notes › PP-# | apps/web/components/wards-maternity/ward-record-spec.ts | Detail (register found; verify record page) |
| 20-S042 | My staff card › Alice Tabi | — | Missing |
| 20-S043 | Clock in and out › # | — | Missing |
| 20-S044 | My leave › Annual | apps/web/lib/hr/people/catalogue.ts | Built |
| 20-S045 | Results I ordered › PP-# | — | Missing |
| 20-S046 | My certificates › Nursing licence | — | Missing |
| 20-S047 | Staff directory › Dr Carine Ewane | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 20-S048 | My profile and settings › +# | — | Missing |
| 20-S049 | Offline entries on this phone › Observations PP-# | — | Missing |
| 20-S050 | Self check-in | apps/web/components/patient-portal/PortalPublic.tsx | Drawn-only |
| 20-S051 | Waiting room display | apps/web/components/patient-portal/PortalPublic.tsx | Drawn-only |
| 20-S052 | Verify a document | apps/web/components/patient-portal/PortalPublic.tsx | Drawn-only |
| 20-S053 | My work › Waiting room display | apps/web/components/patient-portal/PortalPublic.tsx | Drawn-only |
| 20-S054 | Waiting room display › A# | apps/web/components/patient-portal/PortalPublic.tsx | Detail (register found; verify record page) |
| 20-S055 | Portal invitations | apps/web/lib/app-shell/role-nav.json | Built |
| 20-S056 | Installer | apps/web/components/patient-portal/PortalAdminDrawn.tsx | Drawn-only |
| 20-S057 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 20-S058 | My work › Portal invitations | apps/web/lib/app-shell/role-nav.json | Built |
| 20-S059 | My work › Family access | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-S060 | My work › Installer | apps/web/components/patient-portal/PortalAdminDrawn.tsx | Drawn-only |
| 20-S061 | Portal invitations › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 20-S062 | Installer › Server check | apps/web/components/record-detail/guard.ts | Old-CSS? |
| 20-F001 | Report a mistake | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F002 | Ask for a slot | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F003 | Check in | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F004 | Write | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F005 | Reply | apps/web/components/patient-portal/PatientPortal.tsx | Drawn-only |
| 20-F006 | Add a proxy | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F007 | Ask about this bill | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F008 | Ask for a change | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F009 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 20-F010 | Ask to move | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-F011 | Cancel | apps/web/components/drawn-support/area-homes.ts | Built |
| 20-F012 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 20-F013 | Add a task | — | Missing |
| 20-F014 | Done | apps/web/components/drawn-support/support-text.ts | Built |
| 20-F015 | I have read it and will act | — | Missing |
| 20-F016 | New note | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 20-F017 | Sign | apps/web/components/drawn-support/area-homes.ts | Built |
| 20-F018 | Report the card lost | — | Missing |
| 20-F019 | Clock in | apps/web/app/ui/printables/catalog-hr.json | Old-CSS? |
| 20-F020 | Clock out | apps/web/components/hr/AttendanceImport.tsx | Old-CSS? |
| 20-F021 | Ask for leave | apps/web/components/dashboards/doctor/drawn/DoctorWorkday.tsx | Old-CSS? |
| 20-F022 | Withdraw | apps/web/components/patient-portal/PortalStaffDesk.tsx | Built |
| 20-F023 | Mark reviewed | — | Missing |
| 20-F024 | Add | apps/web/components/drawn-support/register/spec16.ts | Built |
| 20-F025 | Send the renewal | — | Missing |
| 20-F026 | Change my PIN | apps/web/components/profile/profile-ui.tsx | Old-CSS? |
| 20-F027 | Hand to colleague | — | Missing |
| 20-F028 | Not my patient: forward | — | Missing |
| 20-F029 | Discard draft | apps/web/components/OperationsWorkbench.tsx | Old-CSS? |
| 20-F030 | Ask a correction | — | Missing |
| 20-F031 | Change | apps/web/components/drawn-support/register/RegisterApp.tsx | Drawn-only |
| 20-F032 | Discard | apps/web/components/drawn-support/register/spec16.ts | Built |
| 20-F033 | Enter a code | apps/web/components/patient-portal/PortalPublic.tsx | Drawn-only |
| 20-F034 | Invite a patient | apps/web/components/patient-portal/PortalStaffDesk.tsx | Built |
| 20-F035 | Send the invitation | apps/web/components/patient-portal/PortalStaffDesk.tsx | Built |
| 20-F036 | Approve after checking | — | Missing |
| 20-F037 | Record a step | apps/web/components/patient-portal/PortalAdminDrawn.tsx | Drawn-only |
| 20-D001 | Mark as seen | apps/web/components/patient-portal/portal-text.ts | Drawn-only |
| 20-D002 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 20-D003 | Close | apps/web/components/drawn-support/DualPreview.tsx | Built |
| 20-D004 | Send now | apps/web/lib/hr/people/catalogue.ts | Built |
| 20-D005 | Start | apps/web/components/drawn-support/register/spec16.ts | Built |
| 20-D006 | Lock the app now | — | Missing |

### 21-records-corrections

Drawn wrapper used by: apps/web/components/drawn/Dw21.tsx, apps/web/components/registry/RegistryWorkbench.tsx, apps/web/components/support-clinics/register/Workspace.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 21-S001 | My work | apps/web/components/drawn-support/area-homes.ts | Built |
| 21-S002 | Possible duplicate patients | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S003 | Merge approval and history | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S004 | Document workbench | apps/web/lib/app-shell/job-nav.json | Built |
| 21-S005 | Signature and amendment | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S006 | Document archive and print | apps/web/lib/app-shell/catalog.json | Built |
| 21-S007 | Reports | apps/web/components/drawn-support/register/RegisterPage.tsx | Built |
| 21-S008 | Notifications | apps/web/components/support-clinics/register/words.ts | Drawn-only |
| 21-S009 | Help | apps/web/components/drawn-support/register/connect-util.ts | Built |
| 21-S010 | My work › PP-# | apps/web/components/drawn-support/area-homes.ts | Detail (register found; verify record page) |
| 21-S011 | My work › Possible duplicate patients | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S012 | My work › Merge approval and history | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S013 | My work › Document workbench | apps/web/lib/app-shell/job-nav.json | Built |
| 21-S014 | Possible duplicate patients › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 21-S015 | Merge approval and history › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 21-S016 | Document workbench › PP-# | apps/web/lib/app-shell/job-nav.json | Detail (register found; verify record page) |
| 21-S017 | Signature and amendment › DOC-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 21-S018 | Document archive and print › DOC-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 21-S019 | Allergy status correction | apps/web/lib/app-shell/catalog.json | Built |
| 21-S020 | Medication reassessment | apps/web/lib/app-shell/catalog.json | Built |
| 21-S021 | My work › Signature and amendment | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S022 | My work › Allergy status correction | apps/web/lib/app-shell/catalog.json | Built |
| 21-S023 | My work › Medication reassessment | apps/web/lib/app-shell/catalog.json | Built |
| 21-S024 | Allergy status correction › PP-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 21-S025 | Medication reassessment › PP-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 21-S026 | Observations to verify | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-S027 | Observation correction | apps/web/lib/app-shell/catalog.json | Built |
| 21-S028 | Administration correction | apps/web/lib/app-shell/catalog.json | Built |
| 21-S029 | My work › Observations to verify | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-S030 | My work › Observation correction | apps/web/lib/app-shell/catalog.json | Built |
| 21-S031 | My work › Administration correction | apps/web/lib/app-shell/catalog.json | Built |
| 21-S032 | Observations to verify › PP-# | apps/web/components/records/spec-21.ts | Detail (register found; verify record page) |
| 21-S033 | Observation correction › PP-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 21-S034 | Administration correction › PP-# | apps/web/lib/app-shell/catalog.json | Detail (register found; verify record page) |
| 21-S035 | Doctor and room availability | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S036 | Waiting list and moves | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S037 | My work › Doctor and room availability | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S038 | My work › Waiting list and moves | apps/web/lib/app-shell/role-nav.json | Built |
| 21-S039 | Doctor and room availability › Dr Carine Ewane | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 21-S040 | Waiting list and moves › PP-# | apps/web/lib/app-shell/role-nav.json | Detail (register found; verify record page) |
| 21-S041 | Stock transfer between stores | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-S042 | Return to store or supplier | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-S043 | My work › Stock transfer between stores | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-S044 | My work › Return to store or supplier | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-S045 | Stock transfer between stores › Main store | — | Missing |
| 21-S046 | Return to store or supplier › Medicine ward | — | Missing |
| 21-S047 | Settings | apps/web/components/drawn-support/register/icons.ts | Built |
| 21-S048 | My work › Document archive and print | apps/web/lib/app-shell/catalog.json | Built |
| 21-F001 | Report a duplicate | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F002 | Same person: propose merge | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F003 | Propose a merge | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F004 | Approve the merge | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F005 | New document | apps/web/components/clinical-documents/ClinicalDocuments.tsx | Old-CSS? |
| 21-F006 | Print a copy | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F007 | Different people | apps/web/lib/programmes/drawn/spec.generated.ts | Built |
| 21-F008 | Correct details | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 21-F009 | Attach a file | apps/web/components/drawn-support/register/text.ts | Drawn-only |
| 21-F010 | Refuse | apps/web/components/drawn-support/area-homes.ts | Built |
| 21-F011 | Discard | apps/web/components/drawn-support/register/spec16.ts | Built |
| 21-F012 | Release to patient | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F013 | Sign | apps/web/components/drawn-support/area-homes.ts | Built |
| 21-F014 | Ask to correct | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F015 | Confirm the correction | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F016 | Continue | apps/web/components/registry/PatientAttributes.tsx | Built |
| 21-F017 | Change dose or route | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F018 | Stop | apps/web/components/drawn-support/register/spec16.ts | Built |
| 21-F019 | Verify | apps/web/components/registry/ProvisionalIdentity.tsx | Built |
| 21-F020 | Correct a reading | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F021 | Correct an entry | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F022 | Countersign | apps/web/components/forms-and-documents/DocumentSigningPanel.tsx | Old-CSS? |
| 21-F023 | Reject | apps/web/components/drawn-support/register/spec16.ts | Built |
| 21-F024 | Measure again | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F025 | Add a slot | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F026 | Stop bookings | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F027 | Add to the list | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F028 | Give a slot | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F029 | Remove | apps/web/components/support-clinics/register/Workspace.tsx | Drawn-only |
| 21-F030 | New transfer | apps/web/lib/identity-and-access/admin-it/spec.ts | Built |
| 21-F031 | Send | apps/web/components/drawn-support/area-homes.ts | Built |
| 21-F032 | New return | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F033 | Accept into stock | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-F034 | Accept to quarantine | apps/web/components/records/spec-21.ts | Old-CSS? |
| 21-D001 | HÔPITAL PADRE PIO | apps/web/lib/identity-and-access/admin-it/text.ts | Drawn-only |
| 21-D002 | Ready to sign | apps/web/components/records/spec-21.ts | Old-CSS? |

### 22-account-recovery-and-role

Drawn wrapper used by: apps/web/components/drawn/Dw22.tsx, apps/web/components/hr/pay/RoleChoice.tsx

| ID | Drawn name | App file | Status |
|---|---|---|---|
| 22-1 | Both screens built, English and French | apps/web/app/login + staff-signin (drawn-22) | Built (per handover; G-S03 drawn-only) |
| 22-2 | Phone width, keyboard and screen reader | apps/web/app/login + staff-signin (drawn-22) | Built (per handover; G-S03 drawn-only) |
| 22-3 | Wrong or expired code, mismatch and locked account messages | apps/web/app/login + staff-signin (drawn-22) | Built (per handover; G-S03 drawn-only) |
| 22-4 | Audit record in the same transaction | apps/web/app/login + staff-signin (drawn-22) | Built (per handover; G-S03 drawn-only) |
