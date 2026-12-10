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

## Sign-in (2026-12-10)
- Staff sign in on Medicuria's own page (staff ID with password or PIN) in the system browser: `src/medicuria/signIn.ts`, using the shared
  `packages/mobile-runtime` OIDC code. The app exchanges the session for a mobile-gateway token only and calls `/api/mobile/v1/...`.
- After sign-in the person picks their desk (doctor, nurse, cashier...). It chooses the menu and home only; services check the person's own permissions.
- Demo buttons (`EXPO_PUBLIC_MEDICURIA_DEMO=1`, preview/live builds) sign in as the demo server's job accounts (`src/medicuria/demoAccounts.ts`).
- Public client `medicuria-synthetic-workforce-mobile`, redirect `com.medicuria.app://oauth/callback` (deploy/synthetic/init/mobile-gateway.sh).
- Tokens last 15 minutes and there is no refresh token: after that the app returns to sign-in (platform rule).
- Screens still call the old OPES paths; they move to Medicuria service paths group by group (CONNECTION-CHECKLIST.md).
