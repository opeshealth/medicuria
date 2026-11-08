import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const web = resolve("apps/web");
const i18n = await import(pathToFileURL(resolve(web, "lib/ops-lang/i18n.ts")).href);
const ph = s => (s.match(/\{\w+\}/g) ?? []).sort().join();

// Reviewed baseline: keys that still have NO French. Adding French shrinks this list (update it with
// the native-speaker-reviewed string); adding an English key without French must be a conscious change.
const EXPECTED_MISSING_FR = [
 "lang.fallbackNotice", "ops.intro", "ops.warning", "ops.modulesLabel", "ops.screenCount", "ops.screenNav",
 "ops.mortuaryNavLabel", "ops.mortuaryNote", "ops.footer", "mor.intro", "mor.warning", "mor.screensLabel", "mor.footer",
 "dir.title", "dir.intro", "dir.find", "dir.module", "dir.implementation",
 "dir.sort", "dir.routesTitle", "dir.open"
].sort();

test("every French key exists in English, placeholders match, no empty values", () => {
 for (const [k, v] of Object.entries(i18n.fr)) {
  assert.ok(k in i18n.en, `orphan French key ${k}`);
  assert.ok(String(v).trim(), `empty French ${k}`);
  assert.equal(ph(v), ph(i18n.en[k]), `placeholder mismatch ${k}`);
 }
 for (const [k, v] of Object.entries(i18n.en)) assert.ok(v.trim(), `empty English ${k}`);
});

test("missing-French list is explicit and pinned (no silent gaps, no invented French)", () => {
 assert.deepEqual([...i18n.MISSING_FR].sort(), EXPECTED_MISSING_FR);
});

test("missing French falls back to English and is flagged; present French is not", () => {
 const miss = i18n.lookup("fr", "ops.intro");
 assert.equal(miss.fellBack, true);
 assert.equal(miss.text, i18n.en["ops.intro"]);
 const have = i18n.lookup("fr", "ops.title");
 assert.equal(have.fellBack, false);
 assert.equal(have.text, "Modules opérationnels");
 assert.equal(i18n.lookup("en", "ops.intro").fellBack, false);
 assert.equal(i18n.lookup("fr", "ops.screenCount", {n: 5}).text, "5 canonical screens");
});

test("components only use known keys and share the synq_lang pattern", () => {
 const keys = new Set(Object.keys(i18n.en));
 for (const f of ["components/OperationsCatalogue.tsx", "components/MortuaryDirectory.tsx", "components/OperationsWorkbench.tsx", "app/workforce/clinical/CanonicalRouteDirectory.tsx"]) {
  const src = readFileSync(resolve(web, f), "utf8");
  for (const m of src.matchAll(/\b(?:k|txt\(lang,)=?"([\w.]+)"/g)) assert.ok(keys.has(m[1]), `${f}: unknown key ${m[1]}`);
  assert.match(src, /OpsLang/, f);
 }
 const hook = readFileSync(resolve(web, "components/OpsLang.tsx"), "utf8");
 assert.match(hook, /"synq_lang"/);
 assert.match(hook, /document\.documentElement\.lang/);
 assert.match(hook, /detectLang/);
});

test("root routes export a specific title", () => {
 for (const [f, t] of [["clinical/page.tsx", "Hospital application screens"], ["mortuary/page.tsx", "Mortuary"], ["nutrition/page.tsx", "Nutrition"], ["operations/page.tsx", "Operations modules"], ["patients/new/layout.tsx", "New patient registration"]]) {
  const src = readFileSync(resolve(web, "app/workforce", f), "utf8");
  assert.match(src, new RegExp(`export const metadata=\{title:"${t}[^"]* · SYNQORIA"\}`), f);
 }
});
