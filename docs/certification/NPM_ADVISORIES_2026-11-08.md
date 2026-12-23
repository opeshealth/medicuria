# npm advisories and upgrade path (security review F-04)

Engineering evidence only. Source: `npm audit --package-lock-only` (registry data of 2026-11-08), repo lock at main a75eabbc.

## Counts
| | total | low | moderate | high | critical |
|---|---|---|---|---|---|
| Before (main a75eabbc) | 15 | 1 | 12 | 2 | 0 |
| After this PR (postcss override) | 14 | 1 | 12 | 1 | 0 |

`npm audit fix` (non-breaking) was run with `--package-lock-only`: it changes no vulnerable version (only glob 13.0.6 -> 13.0.7, still inside the vulnerable range, plus hoisting reshuffles of identical versions), so it was NOT applied.

## Applied: PostCSS (high, GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849)
`@expo/metro-config@54.0.0` pins `postcss ~8.4.32` (resolved 8.4.49). Root `package.json` `overrides: { "postcss": "^8.5.23" }` moves it to 8.5.32 (same major; `next` already used 8.5.23, which is now deduped to the same copy). Lock diff is only the postcss entries. Verified: `npm ci --ignore-scripts` clean, `npm run check:ux` 298/298 pass, `npm run check:source` all PASS, `next build` of apps/web succeeds. Risk: Metro (mobile bundler) runs with PostCSS 8.5 instead of 8.4 for CSS handling; native/Metro bundling was not run here (no device or Expo build in this environment). Drop the override once Expo is bumped (below).

## Remaining: image-size (high, GHSA-5p2g-fcmc-qvqq, GHSA-w3rx-r6r6-pgpr) and 12 moderate/1 low
All are transitive build tooling of `expo@54.0.0` (`@expo/cli`, `@expo/config*`, `@expo/metro-config`, `@expo/fingerprint`, `expo-asset`, `expo-constants`, `expo-modules-autolinking`, `glob`, `minimatch`, `deepmerge`, `expo`). They are dev/build-time (Metro, CLI), not shipped in the app bundle or the Next web app.

- image-size 1.2.1 comes from `metro@0.83.1` (`node_modules/metro/src/Assets.js:6` does `require("image-size")`); the fix is `>=2.0.3`, a major bump. Overriding it is not safe: v2 changed its API (CJS build exports `imageSize`/`default` on an object, file reads moved to `image-size/fromFile`), so Metro 0.83's call would break. Not applied.
- `npm audit fix --force` proposes `expo@58.0.23` (four majors above 54). Trial in a scratch branch: `npm install --package-lock-only` resolves, but audit still reports 6 (5 moderate, 1 high) and the SDK requires a matching React Native, React and `react-native-safe-area-context` set (`npx expo install --fix`), which changes the locked native shells (`tests/test_locked_mobile_shells.py`). No native build or device test is available here, so the bump was NOT attempted as a PR.

## Exact upgrade path (needs owner decision and a native build lane)
1. Choose target Expo SDK (e.g. 55 -> 58 stepwise per Expo's upgrade guide); read each SDK's breaking changes.
2. In `apps/staff-mobile` and `apps/patient-mobile`: bump `expo`, then `npx expo install --fix` to align `react-native`, `react`, `react-native-safe-area-context`, `@types/react`.
3. Regenerate the lock with `npm install`, re-run `npm audit`, remove the postcss override if no longer needed.
4. Gates: `npm ci`, `npm run check:ux`, `npm run check:source`, `tsc` for both apps, then `expo prebuild`/EAS build and device smoke (offline queue, secure-store, AsyncStorage seams).
Risk: native module ABI changes, locked-shell test updates, offline-sync behaviour on device. Severity of the residual: Low-Med (build-time DoS/path issues in tooling), per F-04.

## Gate and explicit exception
`registers/certification/gating.json` keeps `dependency_audit_fail_on = "high"` (not weakened). The one remaining high advisory (image-size, GHSA-5p2g-fcmc-qvqq and GHSA-w3rx-r6r6-pgpr) is covered by a time-boxed entry in `registers/certification/audit_exceptions.json`: build-time only (Metro under expo 54), breaking Expo bump needed, owner "Integration lead (mobile/Expo upgrade owner)", granted 2026-11-08, **expires 2026-12-08**. `audit_deps.py` honours an exception only when the package matches, every advisory id currently reported for it is listed, reason and owner are set, and it is unexpired; a new advisory or an expired entry makes the gate fail at `high` again. Tests: `tests/certification/test_certification_tools.py::AuditExceptions` (non-excepted high fails, expired fails, new advisory on excepted package fails, missing owner/reason ignored, valid exception downgraded and recorded).

## Update 2026-12-02: new advisories
The gate failed on PR 518 on newly published advisories; that PR changes no dependencies. `npm audit --package-lock-only` on main `0415168d`:

| | total | low | moderate | high | critical |
|---|---|---|---|---|---|
| Before | 13 | 1 | 8 | 3 | 1 |
| After | 11 | 1 | 8 | 2 | 0 |

- `cross-spawn` 7.0.6 -> 7.1.2 (critical, GHSA-ghv9-86vm-4v8m) and `ws` 6.2.6 -> 6.2.7, 7.5.13 -> 7.5.14, 8.22.1 -> 8.23.1 (high, GHSA-37g9-w4hg-h9qr): fixed, inside the ranges their dependents declare.
- `tar` 7.5.22 -> 7.5.24: the newest 7.x, 19 advisories remain. They are fixed only in tar 8. With tar 8.1.0, Expo CLI 54.0.0's file call works, but its stream call (`build/src/utils/npm.js`) fails because `extract` returns a Promise instead of a writable stream. Not overridden. Covered by a time-boxed exception that names all 19 advisories and expires 2027-01-01, accepted by the repository owner.
- `image-size`: unchanged. Its exception expires 2026-12-08 and was not extended here.

## Update 2026-12-03: image-size remediated
Metro 0.83.1 now resolves `image-size` to the workspace package `packages/image-size-adapter`. It passes bytes to `image-size` 2.3.0, above the fixed version 2.0.3, through the synchronous call Metro makes. `npm audit --package-lock-only` no longer reports `image-size`, and its exception is removed. The only remaining high finding is `tar`, under its own exception until 2027-01-01. Checks on the integration computer: `node --test tests/image_size_adapter.test.mjs` 3/3, and Android `expo export` of both mobile apps. iOS bundles and native builds were not run. Remove the adapter when an Expo upgrade brings a Metro that does not need it.

## Update 2026-12-23: plist
`plist` below 5.0.1 was reported high and, through it, 12 Expo build packages (13 high in all). `plist` writes Apple settings files while an app is being built; it is
not in the app. Root `overrides` now takes `plist` ^5.0.1 (3.1.1 -> 5.2.2), the only package that moves. `npm audit --package-lock-only`: 13 high -> 0 high, 7 moderate left
(`glob` and `minimatch` in the Expo build tools). `npm ci --dry-run` accepts the lock. In `apps/workforce-mobile` (own lock) the same override and the fixes inside declared
ranges leave 2 high: `css-select` and `domutils`, which `react-native-svg` uses only to read style sheets inside an SVG file (`react-native-svg/css`); the app never imports that part.
With plist 5.2.2 installed there, `simple-plist` and `@expo/plist` write and read back a settings file unchanged. An iPhone or iPad build was not run.
