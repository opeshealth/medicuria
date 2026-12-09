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
| `EXPO_PUBLIC_MEDICURIA_WEB_ORIGIN` | optional, `https://<web host>`: the offline panel links to the web conflict review page; without it the panel names the page in words |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_API` | `https://portal-api-synthetic.test:13443/api/v1/portal` (patient app) |
| `EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE` | `medicuria-synthetic-portal` (patient app) |

The device must resolve those `.test` names, reach the issuer on port 443 and trust the stack's throw-away CA. Start the stack with `MEDICURIA_E2E_BFF_BACKENDS=1 deploy/synthetic/e2e/up-e2e.sh`.

## Gate attendance

Configure `EXPO_PUBLIC_MEDICURIA_HR_API` with the deployed HTTPS M24 base ending in `/api/v1/hr`. Set `EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE` to the issuer's audience for that service. The staff app uses its existing PKCE session to request that audience. Provision a verified staff identity, active device enrollment and the facility role grants. Each staff member using self-service needs one active, linked M24 employment record.

The employee selects entry or exit and scans the gate poster. An attendant selects entry or exit on their enrolled handset, checks the printed staff ID, and scans its badge QR. The two modes require `m24:self_gate_scan` and `m24:gate_record` respectively. Grant `m24:self_workday_read` to show the user's staff ID, today's shifts and last recorded crossing. A successful punch displays the server time. The app preserves an unconfirmed scan in device secure storage, scoped to employee, site and handset. Only an explicit retry resubmits it. Losing Wi-Fi leaves the last recorded crossing intact.

Staff self-scans require the configured hospital witness to be reachable. For assisted scans install a build containing the local `MedicuriaGateWitness` module and configure the handset through device management:

- On Android, deploy the client identity into Android KeyChain and grant the app's package access to its alias. Set the managed application restrictions `MedicuriaGateOrigin` to the exact HTTPS origin and `MedicuriaGateIdentityAlias` to that alias.
- On iOS, provision a client identity accessible to the signed app's keychain access group. Set the managed app configuration `MedicuriaGateOrigin` and `MedicuriaGateIdentitySHA256` to the exact origin and lowercase SHA-256 fingerprint of the leaf certificate. Confirm identity visibility on the actual installation.
- On both platforms, the system must trust the gate HTTPS server. Enrol the handset's certificate with the facility witness. The managed transport sends the opaque challenge only to the configured origin and rejects redirects. Turn off recording access for lost handsets and replace revoked staff badges through the M24 workflow.

Verify the real printed cards and gate poster, camera permissions, off-network denial and entry/exit receipts on each supported device before site rollout. Native certificate access depends on the deployment's device management and signing configuration.

## Commands

`npm run typecheck` and `npx expo export --platform android`, from this directory. Metro resolves `@medicuria/ux-core` to source, so no build of that package is needed.

## Not done yet

- `com.medicuria.staff` is the registered identifier (owner decision, 9 December 2026). Store builds need real Apple and Android signing identities and a registered identifier.
- Never run on a device or emulator. Bundling is verified; native behaviour is not.
- Offline changes are shown as received and pending until the owning clinical domain confirms them. No domain publisher exists yet, so none reach confirmed.
- M18 stays dark (`module_not_authorized`) until Issue #71 authorization, and portal-core has no patient identity resolver (`patient_identity_unverified`). The app reports both instead of showing data.

## Releases, versioning and over-the-air updates

Expo project: `@opesware/medicuria-staff` (ID `97bedece-77ee-48f8-8427-2eb55152bbf8`). App identifier: `com.medicuria.staff`; sign-in redirect `com.medicuria.staff://oauth/callback`, sign-out `com.medicuria.staff://oauth/logout`.

- **Version** (`expo.version` in app.json, semantic, now 1.0.0) is the version users see. Raise it whenever native code or native settings change: a new or upgraded native module, a permission, a plugin, or an app.json field outside JavaScript.
- **Build numbers** (iOS buildNumber, Android versionCode) are kept by EAS (`appVersionSource: remote`), and every production build increases them by itself (`autoIncrement`). Do not set them in app.json.
- **Runtime version** follows the app version (`runtimeVersion.policy: appVersion`). An over-the-air update only reaches installed builds with the same version, so JavaScript can never land on a binary missing the native code it needs.
- **Channels:** the `preview` build profile installs on test phones (`distribution: internal`, Android APK); the `production` profile is the store build (Android app bundle). Each build listens to the channel with its own name.

Commands, from this folder:

| Step | Command |
|---|---|
| Test build | `npx eas-cli build --profile preview --platform android` |
| Store build | `npx eas-cli build --profile production --platform all` |
| Upload to the stores | `npx eas-cli submit --profile production --platform all` |
| Over-the-air update to test phones | `npx eas-cli update --channel preview --message "<what changed>"` |
| Over-the-air update to store users | `npx eas-cli update --channel production --message "<what changed>"` |
| Undo a bad update | `npx eas-cli update:rollback` |

Live server values (`EXPO_PUBLIC_MEDICURIA_*`, see Configuration) are set per EAS environment (`preview`, `production`) with `npx eas-cli env:create`, not in this repository. Set `EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK=false` only for a real, non-synthetic issuer.
