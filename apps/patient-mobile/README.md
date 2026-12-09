# apps/patient-mobile

Expo app. M18 patient portal on the phone: home, shared (released) documents, appointments with a booking request, messages with replies, and a switch to the people the patient was granted access to (no typed reference).

Not in this app (on the web portal only, and said so in the app's More tab): bills and payments, preferences, correction requests.

Sign-in is OIDC authorization code with PKCE against the issuer in `EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER`. With no configuration the app stays on its locked shell.

## Configuration

Set before `expo start` or `expo export`:

| Variable | Synthetic stack value |
| --- | --- |
| `EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER` | `https://oidc-synthetic.test` |
| `EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID` | `medicuria-synthetic-patient-mobile` |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_API` | optional for the patient app: `https://offline-api-synthetic.test:13443/api/v1/offline` |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE` | optional for the patient app: `medicuria-synthetic-offline` |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_API` | `https://portal-api-synthetic.test:13443/api/v1/portal` (patient app) |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE` | `medicuria-synthetic-portal` (patient app) |
| `EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK` | unset or anything but `false`: the "synthetic stack, not for real patient data" note is shown. Set `false` only on a build pointed at the live issuer |
| `EXPO_PUBLIC_MEDICURIA_WEB_ORIGIN` | optional, `https://<web host>`: the offline panel links to the web conflict review page; without it the panel names the page in words |

The device must resolve those `.test` names, reach the issuer on port 443 and trust the stack's throw-away CA. Start the stack with `MEDICURIA_E2E_BFF_BACKENDS=1 deploy/synthetic/e2e/up-e2e.sh`.

The patient app needs the issuer, its client ID and the portal pair; the offline pair is optional.

Sign-in uses an ephemeral browser session and `prompt=login`. Sign-out revokes every token at the issuer's `revocation_endpoint` and opens its `end_session_endpoint` when discovery advertises them; the issuer must accept `org.medicuria.patient://oauth/logout` as a post-logout redirect.

Screen capture: `plugins/withSecureWindow.js` sets Android `FLAG_SECURE` once it is listed in the app config plugins. iOS screenshot blocking needs `expo-screen-capture`, which is not a dependency.

## Commands

`npm run typecheck` and `npx expo export --platform android`, from this directory. Metro resolves `@medicuria/ux-core` to source, so no build of that package is needed.

## Not done yet

- `org.medicuria.patient` is a placeholder identifier. Store builds need real Apple and Android signing identities and a registered identifier.
- Never run on a device or emulator. Bundling is verified; native behaviour is not.
- Offline changes are shown as received and pending until the owning clinical domain confirms them. No domain publisher exists yet, so none reach confirmed.
- M18 stays dark (`module_not_authorized`) until Issue #71 authorization, and portal-core has no patient identity resolver (`patient_identity_unverified`). The app reports both instead of showing data.
