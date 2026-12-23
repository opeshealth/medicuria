# Staff and patient mobile apps: live configuration

The two Expo apps (`apps/staff-mobile`, `apps/patient-mobile`) read their server addresses and sign-in settings from `EXPO_PUBLIC_*` build variables. The repository holds values only for the synthetic stack (`.test` hosts, `medicuria-synthetic-*` clients). A store build needs the live values below and the two public clients registered on the live issuer. Every value is the hospital owner's to choose; this page names the variables and where they go and sets none of them.

With a required value missing, the app stays on its locked shell (`packages/mobile-runtime/src/controller.ts`, `readConfig`). The staff app needs the issuer, its client id and the offline pair. The patient app needs the issuer, its client id and at least one complete pair: portal, or offline. Without the optional pair for a feature (Attendance, portal pages, offline), that feature stays off. Nothing falls back to a synthetic or default address.

## Build variables (EAS environment)

`EXPO_PUBLIC_*` values are compiled into the app bundle, so they are not secrets and no secret may be put in one. Expo inlines them only when the code spells each name out, which `apps/*/nativeOffline.ts` and `apps/*/OfflinePanel.tsx` do.

Set them in the EAS environment of each app's project (`production`, and `preview` for a test build), in the Expo dashboard or with `eas env:create --environment production --name <variable> --value <value>`, then build with `eas build --environment production`. Do not add them to `app.json` or commit them.

| Variable | Staff app | Patient app | Value the owner sets |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER` | required | required | Live issuer URL, the same issuer the chart's `oidc.issuer` names |
| `EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID` | required | not read | Client id of the staff public client (template: `medicuria-staff-mobile`) |
| `EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID` | not read | required | Client id of the patient public client (template: `medicuria-patient-mobile`) |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_API` | required | portal or offline pair | HTTPS base of offline-sync-core, ending in `/api/v1/offline` |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE` | required | portal or offline pair | `services.offline-sync-core.oidcAudience` |
| `EXPO_PUBLIC_MEDICURIA_HR_API` | Attendance | not read | HTTPS base of hr-payroll-core, ending exactly in `/api/v1/hr`. Without it, or with any other form, Attendance stays off |
| `EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE` | Attendance | not read | `services.hr-payroll-core.oidcAudience` |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_API` | not used | portal or offline pair | HTTPS base of portal-core, ending in `/api/v1/portal` |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE` | not used | portal or offline pair | `services.portal-core.oidcAudience` |
| `EXPO_PUBLIC_MEDICURIA_WEB_ORIGIN` | optional | optional | `https://<workforce web host>` with no path. The offline panel then links to the web conflict review page; without it the panel names the page in words |
| `EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK` | not passed by the app today | live build | `false` on a build pointed at the live issuer. Unset or any other value keeps the "synthetic stack, not for real patient data" note |

Each audience must be the same string the matching service checks (`services.<name>.oidcAudience` in `deploy/production/chart/medicuria/values.yaml`) and one the app's client may exchange for (below).

## Public clients on the live issuer

The template is [`deploy/production/oidc/mobile_clients.template`](../../deploy/production/oidc/mobile_clients.template). It uses the synthetic issuer's line format (client id, exact redirect, allowed audiences) and is not enabled anywhere. Register the two clients on the hospital's identity provider with these settings:

| Setting | Staff app | Patient app |
| --- | --- | --- |
| Client type | Public, no client secret | Public, no client secret |
| Grant | Authorization code with PKCE (S256 required) | Authorization code with PKCE (S256 required) |
| Redirect URI (exact match, no wildcard) | `org.medicuria.staff://oauth/callback` | `org.medicuria.patient://oauth/callback` |
| Token exchange may target only | offline-sync-core and hr-payroll-core audiences | portal-core and offline-sync-core audiences |

The redirect scheme is each app's `scheme` in `app.json`; the runtime builds `<scheme>://oauth/callback`. A public client holds no secret, so its allowed audience list is its only privilege boundary: never allow the clinical, operations or any other service audience for either app. Turn off implicit and password grants for both.

## Staff self-service permissions

Staff using Attendance need, on the HR audience, the self-service permissions `m24:self_gate_scan` (scan themselves in and out at the gate) and `m24:self_workday_read` (read their own workday), and `staff:self_profile` for their own staff profile. hr-payroll-core resolves the employee from the token subject, so these reach no one else's record. They carry no approve, manage or record permission and do not open the HR module in the web menu. Attendants scanning a badge need `m24:gate_record` instead, granted per person. Configure the live identity provider to issue them; the synthetic stack does the same in `deploy/synthetic/init/staff-self-profile.sh`. Each self-service user also needs one active, linked M24 employment record ([gate attendance](M24_GATE_ATTENDANCE.md)).

## Before a store release

- Build with the live EAS environment and sign in on a real device with each app.
- Confirm the staff app gets an offline and an HR token, and the patient app a portal and an offline token, and that the issuer refuses any other audience (`invalid_target`).
- Confirm a redirect other than the exact URI is refused.
- Record the device, build and result as evidence; a configured build is not an accepted release.

## Evaluation builds for the synthetic demo

The public synthetic demo serves its issuer and the three APIs the apps use under its own web address
(`deploy/synthetic/e2e/edge-routes.mjs`, issuer `<web host>/oidc`, APIs `<web host>/api/v1/{portal,hr,offline}`). Every patient there is invented.
The build values are stored in the Expo project's `preview` environment (EAS environment variables of the staff and patient projects),
not in this repository. Build the `preview` profile (Android APK). The apps register the redirects `com.medicuria.staff://oauth/callback`
and `com.medicuria.patient://oauth/callback`; the staff client may exchange for the offline and HR audiences, the patient client for portal
and offline. The synthetic issuer has no `end_session_endpoint` or `revocation_endpoint`, so sign-out clears the app and does not end the
issuer session.

## Workforce app (`apps/workforce-mobile`, every job, phones, tablets and iPad)

Set these in the EAS environment `production` of its Expo project; the `hospital` profile (installable Android file) and the `production` profile (store) read them.
Nothing is written in `eas.json`. A build without the first four shows "This app is not ready yet" with the code in the last column.

| Variable | Needed | Value the owner sets | Code |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_MEDICURIA_SERVER` | yes | The hospital's own https address, without a path. Sign-in (`/oidc`), gateway (`/api/mobile/v1`), offline sync (`/api/v1/offline`), name and seal are found under it | A1, A4 |
| `EXPO_PUBLIC_MEDICURIA_CLIENT_ID` | yes | The workforce public client registered on the hospital's sign-in service, redirect `com.medicuria.app://oauth/callback` | A2 |
| `EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE` | yes | The mobile gateway audience that client may exchange for | A3 |
| `EXPO_PUBLIC_MEDICURIA_ISSUER_ALIASES` | while it applies | Older names the sign-in service still gives itself, comma separated. The app then accepts that name but still calls only the hospital's address | |
| `EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE` | for offline sync | The offline service audience | |
| `EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER`, `_GATEWAY_URL`, `_OFFLINE_API` | no | Only when one address is not under the hospital's address | |
| `EXPO_PUBLIC_MEDICURIA_DEMO` | never for a hospital | `1` shows job buttons on a training server | |

