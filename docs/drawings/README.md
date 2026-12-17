# Medicuria dashboard drawings (handover, 17 December 2026)

Zipped copy: unzip **both** `part1-of-2` and `part2-of-2` into the same folder. The desktop drawings are all there; the phone app and design sketches are left out on purpose.

## Integrator: read in this order
1. `INTEGRATOR-GUIDE.md`: how to build, the 17 December visual rules, acceptance.
2. `WEB-HANDOVER.md`: what was audited and what is not proven.
3. `COLOURS.md` and `SHARED-STYLE.css`.
4. `0-letterhead.html`: every printed document.
5. For each workspace below: `.html` (the specification), `.INTEGRATION.md`, `.theme.css`, `.icons.svg`. For the doctor read `2-doctor.HANDOVER.md` first.

Build from these. Compare the app against them. Do not edit them. Open a file directly in a browser.
Close the drawing's sign-in cover (or in the console: `document.getElementById('gate')?.remove()`).

| File | Role |
|---|---|
| 0-letterhead.html | Universal letterhead and footer for EVERY printed document (approved). It replaces the letterheads inside the other drawings; each document keeps its own content. No national header. |
| 1-cashier-billing-finance.html | Cashier, Billing officer, Finance manager (selector bottom left) |
| 2-doctor.html | Doctor |
| 3-nurse.html | Nurse |
| 4-reception.html | Reception |
| 5-pharmacy.html | Pharmacy: prescription detail, drug detail, stock count, out of stock, interaction list, expiry list and batch detail |
| 6-laboratory.html | Laboratory |
| 7-stock-office.html | Stock office: storekeeper, stores manager, procurement, department requester, auditor (approved). See STOCK-AUDIT.md (what the app has) and STOCK-CHECKLIST.md (what it must do). Medical consumables are held by the stock office. |
| 9-hr.html | Human resources and payroll: HR officer, HR manager, department head, staff self-service, payroll, director, occupational health (approved 16 December 2026; full 360 staff profile added the same day). Gap list closed and this version approved 16 December (HR-GAPS.md). Not yet tested: paper printing, real phones, accessibility, French proofreading. Pay rates and rules are samples. |
| 10-emergency.html | Emergency department and triage (approved 16 December 2026; see EMERGENCY-GAPS.md) |
| 11-payroll.html | Payroll: structures, deductions, overtime, allowances, monthly run, approval, payment files (approved 16 December 2026; PAYROLL-GAPS.md) |
| 12-director.html | Hospital director (approved 16 December 2026; DIRECTOR-GAPS.md) |
| 13-theatre.html | Theatre, anaesthesia, WHO checklist, recovery and sterilisation (approved 16 December 2026; THEATRE-GAPS.md) |
| 14-wards-maternity.html | Wards and maternity (approved 16 December 2026; see WARDS-GAPS.md) |
| 15-administration-it.html | Users, access, hospital set-up, content, audit, privacy, devices, integration, backups and recovery |
| 16-blood-bank-mortuary.html | Blood bank and mortuary |
| 17-insurance-referrals-transport.html | Insurance claims, referrals, ambulance and transport |
| 18-support-services-clinics.html | Diets, equipment, specialty clinics, analytics and reporting |
| 19-health-programmes.html | Malaria, disease surveillance, health coverage, payer finance, national exchange |
| 20-patient-portal-staff-phone.html | Patient portal, staff phone app, self check-in, waiting screen, document check, installer |
| 21-records-corrections.html | Duplicate patients, documents, corrections, availability, waiting list, stock transfers and returns |
| 22-account-recovery-and-role.html | Account recovery, and choosing facility, job and shift |
| mobile/22-staff-phone-app.html | **Parked, not part of this handover**: staff phone app |

Files 15 to 21 were drawn and approved on 16 December 2026. Each register screen has a list, record page, forms, approvals, history, printed copy and settings. Specialised layouts (for example a tooth chart or a dispatch map) are drawn as fields and lists, not as custom graphics.

## Not to build from
`mobile/` (parked), `patient-list-*.html` (design sketches the owner did not accept), the `.csv` files (sample downloads made while testing).

## Building from these
Read INTEGRATOR-GUIDE.md. Each drawing has `.INTEGRATION.md` (screens, forms, items, checklist), `.theme.css` (styling) and `.icons.svg`.

## Decided by the owner: do not ask again
- Implement all of them, 6 agents, demo and live. 100% parity: copy the styling, layout and wording.
- Do not change anything else without the owner's consent. Nothing that exists in the app today may disappear.
- Sample data: demo AND live (owner: "Live too, I accept"). Back up first; mark sample records clearly.
- Pharmacy keeps its original look. Prescription detail and drug detail pages are approved.
- Cashier home: the only chart is "To collect, by category". The other homes stay as drawn.
- Reports pages: documents to preview and print come first, charts after.

## Rules that answer the usual questions
- A drawing and the app clash, or a drawing lacks an app feature (example: "Register patient" for nurses): keep the app feature.
- "To be built" labels: build the backend for real (contract first). Never show a mock as working. Report what is not built.
- "Preview as", "Show state" and "new" label toggles are preview controls, not product.
- Names, figures, prices, doses and dosing text are samples, not clinical guidance. Real values come from the server.
- Permissions are checked on the server; each role sees only its own screens. Gated modules (insurance and others) are not switched on by builders.
- Text in English and French. Patient sex is male or female only.
- Phones: must not be worse than today's app. The pharmacy drawing has no readable phone layout; use the app's existing responsive behaviour there.
- Sign-in stays as it is. Demo first, verify, then live, following AGENTS.md. One writer in D:\Medicuria at a time.
- Account numbers (for example mobile money 5311 or 5521) are not changed until the owner's accountant confirms.

## Stock requests (approved, "Yes, send them")
- Files 1 to 6 now each have a "Stock requests" page; 7-stock-office.html is rebuilt (request, picking and receiving queues, full record pages, reconciliations, suppliers and supplier categories). Replace anything built from the earlier stock office.
- A department request must appear in the stock office request queue and its status must flow back. SYNC-CONTRACT.md gives the fields and states. In the app this is a real server record, not browser storage.
- Not drawn: camera scanning, supplier payments, posting to the accounts. Sample dates differ between drawings.

## Imaging and notifications (approved, "Yes, send both")
- 8-imaging.html: radiology and echography. IMAGING-AUDIT.md says what the app has and lacks. Imaging modules are gated: do not switch a gate on or invent a reference.
- All of 1-8 now have a bell preview, a Notifications page, a notification detail page and notification settings. Urgent ones cannot be turned off.
- Fix first, patient safety: imaging.critical_finding has no consumer in the app. The hardcoded second reader should be a setting (default unchanged).
- Screens in 8 are English only; build French and English.
