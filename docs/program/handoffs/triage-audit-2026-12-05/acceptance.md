# R05 triage officer acceptance test (2026-12-05)

Files:
- `tests/r05_triage_officer.browser.mjs` is the browser acceptance test against the installed demo.
- `tests/r05_triage_officer_patterns.test.mjs` is the Node companion. It checks the regex patterns and route wiring and needs no browser.

Status: written and parsed with `node --check`. The companion passes 4/4. The browser test has **not** been run, because the triage fixes are still in progress.

## How to run
Run these after the triage fixes are deployed. Run one browser suite at a time, because local CI containers share names.

```
node --test tests/r05_triage_officer_patterns.test.mjs
node tests/r05_triage_officer.browser.mjs
```

Optional environment variables:
- `MEDICURIA_UI_BASE_URL`: default `https://medicuria.hospital:13443`
- `CHROME_PATH`
- `PLAYWRIGHT_CORE_PATH`

Certificate errors are ignored. The test prints a JSON list of failures and exits non-zero if any check fails. Every check runs, even after an earlier one fails.

## Checks (spec R05-T01..T04)
1. The test signs in through `button[data-demo-role="triage-nurse"]`. Home must be `roleHomes.M03`, not the M04 or M05 home.
2. The quick actions Emergency intake, Start assessment and Reassess must be present, in EN and FR.
3. Home and M03-S01..S05 must show no visible UUIDs, no "synthetic"/"demo" wording and no "Set priority" action. This covers text, aria-label, title, placeholder and input values.
4. Loading each screen must not produce any 403/404 response.
5. Clicking a visible read-type button (open, view, refresh, print, details, and the FR equivalents) must not produce any 403/404 response.
6. The "Updated" / "Mis à jour" timestamp must change within 40 s.
7. The EN/FR toggle is checked through `?lang=`, using `<html lang>` and FR quick-action wording.
8. At widths 1440, 1024 and 375 there must be no horizontal overflow, and every control in `main` must be at least 44 px.
9. The forbidden direct link to M13-S01 (pharmacy) must be refused (401/403/404, a redirect, or an alert/denied state) and show no table rows.
10. No page errors are allowed. Mutating requests are aborted and fail the run, because the test is read-only.

## Caveats
- The FR quick-action regexes guess the translations. Adjust them to the final strings.
- The 44 px rule checks both width and height, so it may flag inline text links. Narrow the selector if the spec allows smaller inline links.
- The "every button maps to an allowed action" check covers read actions only. Write actions are not clicked, so a write button that would get a 403 for this role is not caught at runtime.
