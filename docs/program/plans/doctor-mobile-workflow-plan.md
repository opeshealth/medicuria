# Doctor workflow in the staff mobile app: build plan

Status: proposed 2026-12-10, waiting for the owner's approval. Nothing here is built yet.

## Today

The Expo staff app (`apps/staff-mobile`, shared code in `packages/mobile-runtime`) has three tabs after sign-in: Offline work (M38 status, queue, conflicts, transfers, history), Attendance (M24 gate scan) and Session. It has no patient, consultation, prescribing or results screen. Doctors use the web platform.

## Goal

A doctor signs in on the phone and can, in order: see their patients, open one, record the consultation, prescribe, order a lab test, and acknowledge results, including critical ones. Same sign-in (OIDC with PKCE), same server permission and patient checks as the web; the app holds no rule of its own.

## Screens (bottom tabs: Patients, Tasks, Results, More)

| Screen | What it shows and does | Server API (existing contract) |
| --- | --- | --- |
| My patients | Clinic queue and ward patients assigned to me; search; critical result marker | M04 encounter worklist (server-side filters still to add: date, clinician, visit type) |
| Patient | Allergies first, latest vitals, complaint, notes | `GET .../encounters/{id}/summary`, `/observations`, `/note-index` (M04-M06) |
| Consultation | Notes, diagnosis, plan; sign | `POST .../encounters/{id}/commands`; M05 notes awaiting signature |
| Prescribe | Drug, dose, route, frequency, duration; interaction screen; sign and send to pharmacy | M08 `POST /medication/orders`, `GET /orders/{id}/interaction-screen`, `/authorize` |
| Lab order | Choose test, send | M11 `POST /clinical/lab/orders` |
| Results | New and overdue results; critical results first with acknowledge | M11 `expected-results`, `/assigned`, `/overdue`; M37 alerts |
| Tasks | Notes awaiting my signature, medication reassessments | M05 `notes/awaiting-signature`, M08 `worklists/reassessment` |

## Rules carried over

- One design system: `@medicuria/ux-core` tokens, Inter, 48 px touch targets, EN/FR, no codes on screen.
- Allergy and critical-result banners use the single critical alert style.
- Nothing clinical is stored on the phone unless an M38 offline contract allows it; otherwise the action needs a connection and says so.
- Issue #71 gates stay: M08 and M11 actions that the server refuses are shown as refused, never worked around.

## Order of work (one PR each, tests first)

1. Mobile API client for the encounter, medication and lab audiences, with fail-closed handling.
2. Patients tab and Patient screen (read only).
3. Results tab with critical acknowledge.
4. Prescribe and Lab order.
5. Consultation notes and signing; Tasks tab.
6. Android build on a real handset; screenshots of every screen for the owner.

## Evidence needed before "done"

Typecheck and unit tests per PR; run against the synthetic stack on an Android device or emulator; screenshots EN and FR; one doctor journey recorded end to end.
