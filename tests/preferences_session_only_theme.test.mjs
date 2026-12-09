// Independent review 2026-12-09 report 09 (G-S06-T02, RC-THEME-FALLBACK): dark is preview-only. When the browser refuses to keep the
// preferences, they apply for the session only, and that session-only set never switches the dark theme on.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sessionOnlyPreferences,defaultPreferences} from "../apps/web/lib/workforce-preferences.mjs";

test("a session-only set keeps the light theme and the other choices", () => {
  const chosen = {...defaultPreferences(), theme: "dark", density: "compact", language: "fr"};
  const applied = sessionOnlyPreferences(chosen);
  assert.equal(applied.theme, "light");
  assert.equal(applied.density, "compact");
  assert.equal(applied.language, "fr");
  assert.equal(chosen.theme, "dark", "the input is not changed");
});

test("the preferences screen applies the session-only set when storage fails", () => {
  const source = readFileSync(new URL("../apps/web/app/workforce/clinical/StaffPreferences.tsx", import.meta.url), "utf8");
  assert.match(source, /catch\{applyNonclinicalPreferences\(sessionOnlyPreferences\(next\)\)/);
});
