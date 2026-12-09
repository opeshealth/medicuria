// Design v2.2 DEC-03: controls are 44px on desktop and 48px on mobile and bedside. Independent review 2026-12-09 (REM-035) measured
// 44px text buttons at 390 CSS px on 104 scenarios. The phone breakpoint must raise the one control-height token to the bedside height.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../apps/web/app/globals.css", import.meta.url), "utf8");
const phone = [...css.matchAll(/@media\(max-width:767px\)\{([^\n]*)/g)].map(m => m[1]).join("\n");

test("desktop keeps 44px and the bedside height stays 48px", () => {
  assert.match(css, /--control-height:44px;--control-height-bedside:48px/);
});
test("at phone width the control-height token is the 48px bedside height", () => {
  assert.match(phone, /:root\{[^}]*--control-height:var\(--control-height-bedside\)/);
});
test("controls that had a fixed 44px size now follow the token", () => {
  assert.match(css, /\.locale-switch button\{min-width:var\(--control-height\);min-height:var\(--control-height\)/);
  assert.match(css, /\.shell-switcher a\{font-size:14px;min-height:var\(--control-height\)/);
  // The phone override must come after the token definition and must not be undone by a later :root rule outside print and theme blocks.
  assert.ok(css.indexOf("--control-height:var(--control-height-bedside)") > css.indexOf("--control-height:44px"));
});
