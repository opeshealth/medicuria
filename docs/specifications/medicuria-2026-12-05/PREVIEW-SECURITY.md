# Security correction to the extracted WP02 preview

The first publication candidate, `8b71e6712b31771f4d12ea58b4e1ec047ccd0ffa`, produced two CodeQL findings (`DOM text reinterpreted as HTML`) in the standalone WP02 shell reference. The embedded fixture's action and screen identifiers were interpolated into HTML attributes/text without escaping. Both the standard and authentication render branches consumed those strings.

The extracted `package/specifications/MEDICURIA_UIUX_WP02_Shell_Reference_r0.3.html` now escapes action/class attributes, navigation targets, and option identifier values/text through its existing HTML-escape helper. No finding was suppressed or excluded. The original ZIP and Markdown/JSON specifications are unchanged. The original manifest is retained in `package/provenance/original-bundle-sha256-manifest.json`; the active extracted manifest and `SOURCE-MANIFEST.json` identify the corrected file.

The browser regression `tests/uiux_archived_preview_security.browser.mjs` passed:

- 112 renders: all 28 screen specimens, English/French, 390px and 1280px widths.
- 12 injection cases: action/class attributes, navigation identifiers and contract identifiers; no injected nodes or executed handlers.
- Zero browser page errors, including the authentication render branch.

Executed command, using the available local Playwright/Chromium paths:

```bash
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core CHROME_PATH=/path/to/chromium node tests/uiux_archived_preview_security.browser.mjs
```

Result:

```json
{"status":"PASS","screenRenders":112,"injectionCases":12,"locales":["en","fr"],"widths":[390,1280],"pageErrors":0}
```

The exact final CodeQL result is retained in PR #533 checks. This is a historical design preview, not the installed hospital application. Its original screenshots and older test records are preserved as historical evidence.
