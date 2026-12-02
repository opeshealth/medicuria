# apps/staff-mobile

Expo app. M38 offline synchronization for staff: status, pending queue (created only through approved contracts), and read-only conflicts, transfers and history.

Sign-in is OIDC authorization code with PKCE against the issuer in `EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER`. With no configuration the app stays on its locked shell.

## Configuration

Set before `expo start` or `expo export`:

| Variable | Synthetic stack value |
| --- | --- |
| `EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER` | `https://oidc-synthetic.test` |
| `EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID` | `medicuria-synthetic-staff-mobile` |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_API` | `https://offline-api-synthetic.test:13443/api/v1/offline` |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE` | `medicuria-synthetic-offline` |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_API` | `https://portal-api-synthetic.test:13443/api/v1/portal` (patient app) |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE` | `medicuria-synthetic-portal` (patient app) |

The device must resolve those `.test` names, reach the issuer on port 443 and trust the stack's throw-away CA. Start the stack with `MEDICURIA_E2E_BFF_BACKENDS=1 deploy/synthetic/e2e/up-e2e.sh`.

## Commands

`npm run typecheck` and `npx expo export --platform android`, from this directory. Metro resolves `@medicuria/ux-core` to source, so no build of that package is needed.

## Not done yet

- `org.medicuria.staff` is a placeholder identifier. Store builds need real Apple and Android signing identities and a registered identifier.
- Never run on a device or emulator. Bundling is verified; native behaviour is not.
- Offline changes are shown as received and pending until the owning clinical domain confirms them. No domain publisher exists yet, so none reach confirmed.
- M18 stays dark (`module_not_authorized`) until Issue #71 authorization, and portal-core has no patient identity resolver (`patient_identity_unverified`). The app reports both instead of showing data.
