// Independent review 2026-12-09 report 09 (G-S12-T01, RC-HELP-LINK): the retired or unavailable page offers help (G-S11) beside the way back.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source = readFileSync(new URL("../apps/web/app/workforce/clinical/HelpAndSafeNavigation.tsx", import.meta.url), "utf8");
const notFound = source.slice(source.indexOf('if(mode==="notFound")'), source.indexOf("const term="));

test("the unavailable page links to the registered help screen", () => {
  assert.match(notFound, /href=\{screenPath\("G-S11"\)\}/);
  assert.match(notFound, /href="\/workforce"/, "the way back stays");
});

test("the help link is labelled in English and French", () => {
  assert.match(source, /en:\{[^}]*help:"Get help"/);
  assert.match(source, /fr:\{[^}]*help:"Obtenir de l'aide"/);
});
