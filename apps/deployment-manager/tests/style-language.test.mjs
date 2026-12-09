// Audit DM-01..03, I18N-06, I18N-09: the deployment manager uses the shared tokens, has no moving or gradient decoration,
// keeps 44 px controls, and starts in the person's language.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");

// Updated 2026-12-09 for the owner's 8 December design (restored after a211e72fa overwrote it): the owner keeps a Warm Clinical
// :root palette in this file, a loading shimmer and a progress slide. Kept as rules: every motion stops for people who ask for
// reduced motion, colour values live only in the :root token block (or a gradient stop of the loading bars), and no 36 px control.
test("DM-01/DM-02/DM-03: motion stops on reduced motion, colours only as tokens, no 36 px control", () => {
  const css = read("src/styles.css");
  assert.ok(/@media\(prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{[^}]*animation:none!important/.test(css), "a global reduced-motion reset stops every animation");
  for (const animated of css.matchAll(/\.([\w-]+)\{[^}]*animation:(?!none)/g)) {
   assert.ok(new RegExp("prefers-reduced-motion:reduce\\)\\{\\." + animated[1] + "\\{animation:none").test(css), "." + animated[1] + " stops on reduced motion");
  }
  const outsideTokens = css.replace(/:root\{[^}]*\}/g, "").replace(/linear-gradient\((?:[^()]|\([^()]*\))*\)/g, "");
  assert.ok(!/#[0-9A-Fa-f]{6}\b/.test(outsideTokens), "colours come from the :root tokens");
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
