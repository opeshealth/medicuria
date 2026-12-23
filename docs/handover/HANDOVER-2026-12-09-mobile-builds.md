# Handover: mobile app release setup and live builds, 9 December 2026

> **Older document.** Parts of it are wrong now. For the current handover, read [HANDOVER-2026-12-13.md](HANDOVER-2026-12-13.md).

Session: UI/UX and mobile audit, then mobile release setup. Written at the weekly usage limit.

## State

| Item | State |
|---|---|
| Code | On main: `39684be71` (app IDs, versioning, over-the-air updates; merged into batch 1 `7773ca886`) and `91c39ba79` (`.easignore` leaves `bun.lock` out of EAS uploads) |
| App IDs (owner decision) | `com.medicuria.staff`, `com.medicuria.patient`; sign-in redirect `com.medicuria.<app>://oauth/callback` |
| Expo account (owner decision) | `opesware`. Projects: `@opesware/medicuria-staff` (`97bedece-77ee-48f8-8427-2eb55152bbf8`), `@opesware/medicuria-patient` (`ccb840f6-801b-42cc-b1cc-13e6959044f4`) |
| Versioning | Version 1.0.0; build numbers kept remotely by EAS (`appVersionSource: remote`, `autoIncrement` on production); `runtimeVersion` follows the app version |
| Over-the-air updates | `expo-updates` 29.0.20; channels `preview` and `production` exist on both projects. Commands are in each app's README |
| Live values | Set in the EAS **preview** environment of both projects: issuer `https://app.medicuria.com/oidc`; clients `medicuria-synthetic-staff-mobile` / `medicuria-synthetic-patient-mobile`; audiences offline, HR (staff) and portal (patient); APIs `https://app.medicuria.com/api/v1/{offline,hr,portal}`; `EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK=true`. The **production** environment is still empty |
| Android keystores | Created and held by EAS (remote credentials) |
| iOS | Not started: needs the owner's Apple Developer account |

## Builds

| App | Build ID | State | APK | Size | SHA-256 |
|---|---|---|---|---|---|
| Staff 1.0.0 (versionCode 1, preview, live) | `d8928acf-4b6b-40a9-a1c0-a3115e1ee4dc` | **Finished** | https://expo.dev/artifacts/eas/uikbj1HT1CS0O0kaSQbViy3bg6hcow2vTHfmG81mYrE.apk | 84,878,392 bytes | `331f56407554aa37ef69bf505f40c084dcfaa03d538e62d9b5089ef06568d6a9` |
| Patient 1.0.0 (versionCode 1, preview, live) | `283f3b75-b347-452d-95a4-bd549a7750d5` | **Finished** | https://expo.dev/artifacts/eas/iWQ5gkHGDvduUPMZKzPiOpTcwXxrAjvhCXUHeE9qX3c.apk | 61,749,230 bytes | `64e4a8efd54e6037afa936fee1fd2c36291712b52a4c25715ae0a4b596846e39` |

Both were sent on 9 December to the live deploy session for www.medicuria.com/mobile-app, asking it to host the files on the site itself; expo.dev artifact links can expire. Check that the page shows them.

How the failures were fixed:
1. **Install with the wrong installer:** the tracked `bun.lock` made EAS install with bun. `.easignore` (`91c39ba79`) leaves it out of the upload.
2. **Staff Gradle failure** (`4ff42ea3`): the gate-witness module had no `versionName`. `defaultConfig` was added in `e955934bf`.

Neither APK has been installed on a phone yet.

## Next steps

1. Done: both APK URLs, sizes and hashes were sent to the live deploy session ("Platform audit and UI/UX cleanup", `local_dc7b0616-64a2-486b-8d63-304f328aa1c6`). It publishes them on medicuria.com/mobile-app with version, size, SHA-256 and date. If a build fails again, read its "Install dependencies" or "Run gradlew" log on expo.dev.
2. Install each APK on a real Android phone and run the device test script in `E:\medicabria\upgrade\mobile_audit_report_2026-12-09.md` section 7. Record the evidence in the M18, M24 and M38 acceptance matrices. All scenarios stay NOT_RUN until then.
3. The patient app shows only a refusal until M18 Issue #71 authorisation is granted and `MEDICURIA_PORTAL_PATIENT_SESSION=token` is enabled on live.
4. Before store upload, the owner provides:
   - Apple Developer and Play Console accounts;
   - icon and splash art;
   - privacy policy URL, account deletion path and store health declarations;
   - production EAS environment values.
5. Sign-out is local only: the live issuer has no end_session or revocation endpoint.
6. The working folder `D:\Medicuria-mobile-preview` (a git worktree with installed packages) was used for builds. Remove it when no longer needed: `git worktree remove D:/Medicuria-mobile-preview`.

## Audit outputs (outside the repo)

`E:\medicabria\upgrade`:
- `ui_ux_audit_report_v2_2026-12-08.md`: web report, with live rounds three and four;
- `mobile_audit_plan_2026-12-09.md`;
- `mobile_audit_report_2026-12-09.md`: 57 findings;
- `ui_ux_audit_v2_registers\`.

## Owner instructions to keep

- Never undo or redesign the owner's 8 December mobile design (`a211e72fa`). Fixes stay functional; ask before any visual change.
- Only one session writes in `D:\Medicuria` at a time.
