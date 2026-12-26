# Pharmacy dispensing

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/07-prescription-payment-and-pharmacy.md). All modules: [module table](README.md).

## What it is for

Shows prescriptions in the pharmacy queue, reserves stock, dispenses and hands over, and keeps batch and expiry traceable.

## Who uses it

- Pharmacists and pharmacy technicians.
- Jobs with its pages in their menu: Pharmacist, Pharmacy technician.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The prescription arrives by itself. The pharmacist checks it, prepares it and releases it.
- An outpatient pays before the medicine is handed over (`m13.dispensing.medicinesWaitForPayment`, on). Admitted and emergency patients never wait.
- A part supply leaves the rest owed. A medicine given in error is recorded as such.
- A controlled medicine needs a second person before release and a witness at handover.
- Returns wait in quarantine. Counts and corrections keep their reason.
- A recalled batch stays held and cannot be released.
- Medicine lists are never deleted; an administrator changes their status.
- If the reply to a release is lost, the medicine is not given twice: the case goes to reconciliation.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Dispensing queue | `/workforce/pharmacy/dispensing-queue` | Patient, authorized prescription, priority, reservation and release status | Open dispensing workbench |
| Dispensing workbench | `/workforce/pharmacy/dispensing-workbench` | Order, quantity, batch, expiry, substitution approval, preparation checks | Reserve selected stock |
| Clinical release review | `/workforce/pharmacy/clinical-release-review` | Dispense ID, order version, safety review, ticket expiry and current decision | Consume release authorization |
| Dispensing handover | `/workforce/pharmacy/dispensing-handover` | Durable authorization, patient or recipient check, quantity and instructions | Confirm physical handover |
| Dispensing exceptions | `/workforce/pharmacy/dispensing-exceptions` | Unknown response, consumed ticket, actual handover evidence, stock discrepancy | Submit reconciled outcome |
| Medication stock and expiry | `/workforce/pharmacy/medication-stock-and-expiry` | Product, batch, location, available and reserved quantity, expiry | Open batch record |
| Medication receipt return and adjustment | `/workforce/pharmacy/medication-receipt-return-and-adjustment` | Movement type, batch, quantity, source, reason and approval | Submit stock movement |

Other pages in the menus: Inventory, Reports, Settings.

## Settings

16 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m13.counselling.blocksHandover` | Counselling must be done before the hand-over | off | on a page |
| `m13.counselling.requiredFor` | Patients put on the Counselling page when stock is reserved | `["NEW_MEDICINE", "CONTROLLED"]` | on a page |
| `m13.dispensing.medicinesWaitForPayment` | Medicines wait for payment: an outpatient pays before the medicine is handed over | on | on a page |
| `m13.dispensing.notSuppliedReasons` | Reasons for not supplying a prescription | `["BOUGHT_OUTSIDE", "NO_MONEY", "PATIENT_REFUSED", "OUT_OF...` | on a page |
| `m13.dispensing.partialReasonRequired` | Giving less than ordered needs a reason | on | on a page |
| `m13.dispensing.partialReasons` | Reasons allowed for giving less than ordered | `["LOW_STOCK", "PATIENT_ASKED_PART", "DOCTOR_CHANGED", "AL...` | on a page |
| `m13.dispensing.quarantinePlaces` | Places that may receive expired or recalled stock | `[]` | on a page |
| `m13.dispensing.recipientNameRequired` | Name of the person who collects the medicine | `CONTROLLED` | on a page |
| `m13.dispensing.returnDefault` | A medicine brought back by a patient | `DESTROY` | on a page |
| `m13.dispensing.secondCheckScope` | Medicines that need a second person before release | `["CONTROLLED"]` | on a page |
| `m13.dispensing.substitutionSecondPerson` | A change of medicine needs a second person | `NOT_APPROVED_SUBSTITUTE` | on a page |
| `m13.dispensing.technicianMayDispense` | Pharmacy technicians may dispense ordinary medicines | on | on a page |
| `m13.facilityTimeZone` | Pharmacy time zone (from M02) | none (the hospital enters it) | on a page |
| `m13.governedConfig` | Controlled medicine rules, reasons and checks | none (the hospital enters it) | on a page |
| `m13.handover.witnessJobs` | Jobs that may witness a controlled medicine at the pharmacy | `["jobnurse", "jobtriagenurse", "jobtheatrenurse", "jobwar...` | at installation |
| `m13.queue.prescriptionGroupMinutes` | Minutes apart medicines of one patient may arrive and share a prescription number | `60` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: pharmacy-core. Contract: 5 files, 101 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (37, in the database of pharmacy-core, schema `medicuria_pharmacy`): every table.
- Sends: own outbox, read by nobody yet.
- Receives: medication orders and stops from M08 (worker m13-feed-relay); payment state asked from M19; release asked from M08. A refused prescription is reported to M08, once per refusal, and its prescriber gets a message (needs the connection `MEDICURIA_M13_REFUSALS_*`).
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Prescriptions, changes and stops come from prescribing (M08).
- Billing (M19) charges the medicine once, when the prescription reaches the pharmacy, and says whether it is paid.
- New stock comes from stores (M22) and procurement (M21).

## Not built or not proven

- Each medicine needs a control rule (controlled or not, largest quantity). Without one, dispensing is refused. The first-day clinical set-up page lists the medicines without a rule.
- None of the 50 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M13 |
| File stem | pharmacy-dispensing |
| Issue #71 gate | `MEDICURIA_M13_ENABLED` and `MEDICURIA_M13_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m13-pharmacy-admin-requests-v1.yaml`, `medicuria-m13-pharmacy-medicine-reference-v1.yaml`, `medicuria-m13-pharmacy-order-deliveries-v1.yaml`, `medicuria-m13-pharmacy-supplier-follow-up-v1.yaml`, `medicuria-m13-pharmacy-v1.json` |
| Screens | M13-S01, M13-S02, M13-S03, M13-S04, M13-S05, M13-S06, M13-S07 |
| Requirement IDs (`registers/acceptance/specifications/pharmacy-dispensing.json`) | M13-SPEC-LIFECYCLE, M13-UX-PERSONAS, M13-UX-WORKFLOW, M13-S01-FIELDS, M13-S01-ACTION, M13-S02-FIELDS, M13-S02-ACTION, M13-S03-FIELDS, M13-S03-ACTION, M13-S04-FIELDS, M13-S04-ACTION, M13-S05-FIELDS, M13-S05-ACTION, M13-S06-FIELDS, M13-S06-ACTION, M13-S07-FIELDS, M13-S07-ACTION, M13-FLOW-W05, M13-PRINT-P06, M13-SAFETY-H03, M13-UX01, M13-UX02, M13-UX03, M13-UX04, M13-UX05, M13-UX06, M13-UX07, M13-UX08, M13-UX09, M13-UX10, M13-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/pharmacy-dispensing.json`) | M13-LIFECYCLE, M13-GATE-FUNCTIONAL, M13-GATE-API, M13-GATE-DATABASE, M13-GATE-WEB, M13-GATE-NATIVE, M13-GATE-SECURITY, M13-GATE-RELIABILITY, M13-GATE-INTEGRATION, M13-GATE-REPORTS, M13-GATE-OPERATIONS, M13-GATE-CLINICAL |
