# Drawings 16 to 20: what the app has and what it lacks (S10, 18/12/2026)

Scoped sheet: `components/drawn/Dw16..Dw20` (generated). Built with the drawing's class names: homes for M15, M27, M16, M25, M26 and programmes (`components/drawn-support/AreaHome.tsx`, `area-homes.ts`), four blood bank pages (`components/blood-bank/BloodDrawnPages.tsx`), the patient portal home (`PatientPortal.tsx` S01, Dw20).

| Area | State |
|---|---|
| 16 Blood bank | Workbench M15-S01..S06 works (kit styling, not the drawn layout). New pages: Discard register and Transfusion reactions (real reads), Donors and collection and Blood requests (no service: head, columns and disabled action only). Slips (crossmatch, issue, reaction) now open the two-view preview. No service for donors, blood requests, discard reason in the list, blood bank reports. |
| 16 Mortuary | Workbench M27-S01..S05 works (not the drawn layout). Home built. Drawn forms (police notified, seal number, claimant documents) not compared field by field. |
| 17 Insurance | Covered by `billing-and-cashier/cx/InsuranceRoute` (billing slice); not touched. Trip costs, referral Escalate/Answered not checked. |
| 17 Referrals, transport | Workbenches work. Homes built. Drawn list/detail pages, Take charge, Mark busy, Vehicle checks, Fleet list, trip costs not built. |
| 18 Nutrition | Orders, worklist, production, delivery work. Home built (Patients and diets, Diet orders). Sample print preview now two-view. Not built: cut-off close, Change the diet, meal substitution and kitchen incident pages as drawn. Clinics (M17), work orders (M23), analytics are other areas. |
| 19 Programmes | Surveillance, UHC, exchange, financing pages work. Home built from signals, coverage applications and exchange errors. Cover tariffs, weekly and zero reporting pages not compared. |
| 20 Portal (web) | Patient home drawn (Dw20). Other portal screens keep their kit styling. No seal on the portal home: the portal has no public facility-seal read. Staff phone parked. |

Not done: print-audit record for reception; nothing was run in a browser.
