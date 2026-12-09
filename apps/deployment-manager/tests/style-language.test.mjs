// Audit DM-01..03, I18N-06, I18N-09: the deployment manager uses the shared tokens, has no moving or gradient decoration,
// keeps 44 px controls, and starts in the person's language.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("DM-01/DM-02/DM-03: no shimmer, no gradient, no local colour values, no 36 px control", () => {
  const css = read("src/styles.css");
  assert.ok(!/@keyframes|animation:(?!none)|transition:(?!none)|linear-gradient/.test(css), "only the reduced-motion reset may name animation or transition");
  assert.ok(!/#[0-9A-Fa-f]{6}\b/.test(css), "colours come from the ux-core tokens written by build.cjs");
  assert.ok(!/min-height:36px/.test(css));
  const build = read("build.cjs");
  assert.ok(build.includes("tokenCss()") && build.includes("packages/ux-core/src/tokens.ts"));
});

test("I18N-06/I18N-09: the language is remembered, defaults to the browser, and the server writes it on the page", () => {
  const main = read("src/main.tsx");
  assert.ok(main.includes("useState<Language>(initialLanguage)") && main.includes("localStorage.setItem(LANGUAGE_KEY"));
  assert.ok(main.includes('navigator.language') && main.includes('dm_lang='));
  const server = read("server.mjs");
  assert.ok(server.includes("function pageLanguage(request)") && server.includes('<html lang="${pageLanguage(request)}">'));
  assert.ok(/dm_lang=\(en\|fr\)/.test(server), "only en or fr is ever written into the page");
});
