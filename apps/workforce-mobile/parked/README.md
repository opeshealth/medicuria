# Parked patient screens

These are the patient screens of the original app (sign-in, home, ticket, check-in, booking, records, Health ID, pay, profile and the rest),
kept exactly as they were. They are not routed in this staff app: the owner asked on 2026-12-10 for patient login and the patient dashboard to
move to the Medicuria patient app (apps/patient-mobile). Port them there; do not delete them.

## Where each screen went (2026-12-10)

Ported to `apps/patient-mobile/ported/` (same layouts and Medicuria colours; data from portal-core `/api/v1/portal/me/...`).
Opened from the patient app's Home tiles and its More tab (`apps/patient-mobile/Root.tsx`).

| Parked screen | In the patient app | portal-core |
|---|---|---|
| `sign-in.tsx` | Navy welcome card (`SignInHero`) above the app's Medicuria OIDC sign-in. The phone-code (OTP) step is dropped. | sign-in service, not portal-core |
| `register.tsx` | Not ported: accounts are opened by the hospital (wording kept in `ported/copy.ts`) | none for patients |
| `home.tsx` | `PatientDashboard`, above the existing portal home on the Home tab | `GET me/queue-status` |
| `ticket.tsx` | `TicketScreen` | `GET me/queue-status` |
| `check-in.tsx`, `appointment/[id].tsx` | `AppointmentsScreen`, `AppointmentScreen` (check in, cancel) | `GET me/appointments`, `GET me/appointments/{id}`, `POST .../check-in`, `POST .../cancel` |
| `book.tsx` | Merged: the existing Visits tab already asks for appointments | `GET me/appointments/services`, `POST me/appointments` |
| `records.tsx` | Merged: the existing Records tab (shared documents) | `GET me/record` |
| `pay.tsx` | `PayScreen` | `GET me/bills`, `POST me/bills/pay` |
| `profile.tsx` | `ProfileScreen` (language and contact channels); family = the existing person switch on the portal home | `GET/POST me/preferences`, `GET me/home` |
| `accessibility.tsx` | `DisplayScreen` (text size, high contrast, kept on the phone) | none |
| `health-id.tsx`, `edit-profile.tsx`, `feedback.tsx`, `notifications.tsx`, `room-changed.tsx` | `UnavailableScreen`: "not available yet" in EN/FR | none yet |
| `_layout.tsx` | Replaced by the patient app's own navigation (no expo-router) | — |
