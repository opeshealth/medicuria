# Detail pages audit, December 2026

The complaint was "a lot of detail pages are missing". This audit checks every list and worklist screen in `apps/web/components`. For each one it records:

- whether opening a row shows the record
- whether a read-one route exists in the BFF (`app/api/**`, `lib/**/proxy-policy.ts`)
- whether a matching handler exists in the Java service (`services/*-core`)

Before this change, almost every list opened a record only as an inline panel under the list. Nothing gave a record its own address, so a record could not be bookmarked, shared with a colleague, opened from another record, or opened in a new tab.

**Legend**

- **Page (new)**: a one-record page now exists and the list rows link to it.
- **Inline**: the list shows the record in a panel on the same screen, with no address of its own.
- **Screen**: a separate canonical screen already shows one record, handed over in memory.
- **None**: opening a row shows nothing more about the record.

## 1. Clinical and admitted-patient work

| List | Component | Before | Read-one route (BFF → service) | Now |
|---|---|---|---|---|
| Laboratory orders (all lab worklists) | `lab/LabWorkbench.tsx`, `lab/lab-kit.tsx` `OrderList` | Inline (`OrderDetails`) | `GET /api/lab/proxy/orders/{id}`, `/orders/{id}/results`, `/orders/{id}/reports`, `/results/{id}` → `clinical-core` `LabOrderService.orderDetail` | **Page (new)** `/workforce/laboratory/orders/{orderId}` |
| Laboratory results | `lab/LabResultSteps.tsx` | Inline, inside an order task | `results/{id}` | Shown on the order page (results and report versions). No separate result page. |
| Imaging requests (S01 to S07 request tables) | `imaging/ImagingWorkbench.tsx` | Inline (detail panel) | `GET /api/imaging/proxy/requests/{id}` (bookings, acquisition, reports, events) | **Page (new)** `/workforce/radiology/requests/{requestId}` |
| Medication worklist / reassessment queue | `medication/MedicationWorkbench.tsx` | Screen (M08-S05 medication order detail, handed over in memory) | `GET /api/medication/proxy/detail/{id}` → `/clinical/medication/orders/{id}` | **Page (new)** `/workforce/prescriptions/orders/{orderId}` |
| Referral worklist (all referral screens) | `referrals/ReferralWorkbench.tsx` | Inline | `GET /api/referrals/proxy/detail/{id}`, `history/{id}`, `escalations/{id}`, `links/{id}` | **Page (new)** `/workforce/referrals/records/{referralId}` |
| Encounter worklist / admissions | `encounters/EncounterWorklist.tsx` | Screen (encounter overview, M04-S02, handed over in memory) | Encounter worklist through `/api/beds/proxy`. The overview reads the longitudinal record. | Not built here. Another agent owns the encounter overview and the patient care chart. |
| Pharmacy dispensing queue | `pharmacy/PharmacyWorkbench.tsx` | Inline | `GET /api/pharmacy/proxy/dispenses/{id}` exists | Not built. Candidate for the next pass. |
| Blood bank units | `m15/BloodBankWorkbench.tsx` | Inline | `GET /api/m15/proxy/unit/{id}`, plus `screening/`, `transfusion/`, `trace/` | Not built. Candidate. |
| Nutrition orders, batches, trays | `nutrition/Orders.tsx`, `Production.tsx`, `Delivery.tsx` | Inline | `orders/{id}` (+ `/history`), `batches/{id}`, `trays/{id}` | Not built. Candidate: the order page would have a real status history. |
| Appointments | `scheduling/SchedulingWorkbench.tsx` | Screen (M02-S03 appointment detail) | `appointments/{id}`, `/links`, `/history` | Already has a detail screen. |
| Surveillance cases (programmes) | `programmes/SurveillanceWorkspace.tsx` | Inline (`CaseDetail`) | `GET /api/programmes/proxy/sur/cases/{id}` (history, signals) | Not built. Candidate. |
| Malaria care cases (programmes) | `programmes/CareWorkspace.tsx` | None | not checked further | — |

## 2. Operations and finance

| List | Component | Before | Read-one route (BFF → service) | Now |
|---|---|---|---|---|
| Invoices (invoice review and issue) | `m19/Screens.tsx` `S03` | Inline | `GET /api/m19/proxy/invoices/{id}` → `BillingApi.java:63`, `BillingService.invoiceDetail` (lines, allocations, payments) | **Page (new)** `/workforce/billing/invoices/{invoiceId}` |
| Payments / receipts | `m19/Screens.tsx` `S05` | Pick from a list, then receipt inline | `GET /api/m19/proxy/payments/{id}` (allowed but unused before), `/payments/{id}/receipt` → `BillingApi.java:76/78` | **Page (new)** `/workforce/billing/payments/{paymentId}`. The invoice page links to each payment. |
| Billing accounts | `m19/Screens.tsx` | Inline | `accounts/{id}` (+ `/clearance`) | Not built. Candidate. |
| Mortuary register (all mortuary screens) | `MortuaryWorkbench.tsx` | Inline | `GET /api/operations/proxy/M27/cases/{id}` (allowed but unused before), plus `/custody`, `/holds`, `/approvals`, `/audit` → `MortuaryApi.java:25…76` | **Page (new)** `/workforce/mortuary/cases/{caseId}` |
| Maintenance work orders (M23 work orders) | `OperationsWorkbench.tsx` (M23) | Inline | `GET /api/operations/proxy/M23/items/{id}` and `/details` → `OperationsApi.java:32/44` | **Page (new)** `/workforce/maintenance/work-orders/{workOrderId}` (work-order records only) |
| Stores inventory (M22 stock items) | `OperationsWorkbench.tsx` (M22), `StoresControlPanel.tsx` | Inline | `GET /api/operations/proxy/M22/items/{id}`, `/details`, `/balances` → `OperationsApi.java:32/44/62` | **Page (new)** `/workforce/stores/items/{itemId}` (stock-item records only) |
| Maintenance assets (M23 assets) | `OperationsWorkbench.tsx`, `maintenance/AssetDetailScreens.tsx` | Screen (asset detail and commissioning) | `items/{id}`, `assets/{id}/history` | Already has a detail screen. |
| Procurement requisitions (M21) | `OperationsWorkbench.tsx` + `ProcurementPanel.tsx` | Inline | `M21/procurement/{itemId}` | Not built. Candidate. |
| Documents (M31) | `m31/DocumentArchive.tsx` | Inline (print panel) | `M31/documents/{itemId}` (versions, prints) | Not built. Candidate. |
| Staff directory | `hr/Directory.tsx` | Screen (employment, `?staffId=`) | `GET /api/hr/proxy/staff/{id}` | Already has a detail screen. |
| Insurance claims and authorizations | `insurance/InsuranceWorkbench.tsx` | Inline (`InsuranceRecord`) | `claim/{id}`, `authorization/{id}`, `claim-history/{id}`, `auth-history/{id}` | Not built. Candidate: it has a real history. |
| Transport trips | `transport/TransportBoardPanel.tsx` | Inline timeline | `M25/transport/trips/{id}/timeline` only | Not built: no read-one route for the trip itself (see section 3). |

## 3. Records with no read-one route (no page built)

| Record | List that shows it | Missing backend route |
|---|---|---|
| Patient folio (inpatient running bill) | `m19/PatientFoliosScreen.tsx` | The BFF allows `folios/{id}`, `worklists/patient-debt` and `deposits`, but no Java handler exists in any service. The screen reaches nothing. Needed: `GET /api/v1/operations/M19/billing/folios/{accountId}`. |
| Refund | `m19/Screens.tsx` refunds table | Only `GET /refunds` exists (`BillingApi.java:82`). Needed: `GET …/billing/refunds/{refundId}`, plus a BFF allow-list entry. |
| Insurance coverage | `insurance/InsuranceWorkbench.tsx` (M20-S01) | Only `eligibility/{id}` exists. Needed: `GET …/insurance/coverages/{id}`. |
| Scheduling slot, waitlist entry, resource | `scheduling/SchedulingWorkbench.tsx` | The BFF allows `slots/{id}`, `waitlist/{id}` and `resources/{id}`. `SchedulingApi` has only `/{collection}` and `/{collection}/page`. Needed: the three `GET /{collection}/{id}` handlers. |
| Transport trip | `transport/TransportBoardPanel.tsx` | Only the timeline and events exist. Needed: `GET /api/v1/operations/M25/transport/trips/{tripId}` returning the trip header (vehicle, crew, origin, destination, state). |

## 4. What every new page does

- **Address and back link:** a readable address under the work area's existing family, never a module code. The page opens with a link back to the list it came from.
- **Reference check:** the record reference is checked twice, on the server (`guardRecordPage`) and again before the browser reads anything (`useRecord`). A malformed reference gives "not found" and nothing is fetched. A role that cannot open the owning work area goes back to its own workspace, as the list screens do.
- **Page content:** one h1, then:
  - a summary of the fields as the service returned them; an empty field reads "Not recorded"
  - the record's history where the service keeps one: imaging events, prescription versions, referral status history, mortuary audit, and the laboratory's time-stamped steps
  - related links: the patient chart (handed over in memory, never in the address) and the source list
- **Failure states:** separate wording, in English and French, for not found, not permitted, signed out, switched off, not set up, offline and unavailable.
- **Actions:** pages are read-only. The one exception is the laboratory order page. Its next step (collect, receive, enter, verify, report) opens the existing laboratory screen with the order carried in memory, exactly as the worklist does. No write is duplicated.
- **Privacy:** nothing about the record goes to browser storage, cookies, logs or analytics.

Tests: `tests/detail_pages.test.mjs`.
