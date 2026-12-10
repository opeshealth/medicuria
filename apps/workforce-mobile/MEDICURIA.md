# Medicuria workforce app (staff)

Imported 2026-12-10 from the owner's OpesCare Triage Expo app (`F:\claude\triage\mobile`), at the owner's request, as the separate Medicuria
staff app: doctors, nurses, triage, lab, pharmacy, cashier and accounts, wards, gate, admin and kiosk.

Done in this import:
- Medicuria logo, seal (white seal on dark screens), app icon and splash; name "Medicuria"; app ID `com.medicuria.app`; About page rewritten.
- Medicuria colours under the app's original token names (`src/theme.ts`), so layouts and styling are unchanged.
- Patient screens parked in `parked/patient-screens` for the Medicuria patient app; not deleted.

Not done yet (in progress, see the connection checklist):
- The app still calls the OPES Triage API shape (`src/api/client.ts`, `EXPO_PUBLIC_API_URL`). Each screen group is being rewired to Medicuria
  server functions with Medicuria sign-in. Until a screen is rewired it is not connected to Medicuria.
- EAS project, owner and slug are still the original Expo project; a Medicuria Expo project is needed before store builds.

Not part of the root npm workspaces (Expo SDK 58 differs from apps/staff-mobile); install and build from this folder.
