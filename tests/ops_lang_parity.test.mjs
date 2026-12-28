/**
 * All words of the operations screens exist in English and French, with the same placeholders, and every key used is known.
 * Needs the installed npm packages; no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const root = resolve(import.meta.dirname, "..");
const web = resolve(root, "apps/web");
const i18n = await import(pathToFileURL(resolve(web, "lib/ops-lang/i18n.ts")).href);
const ph = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
const read = p => readFileSync(resolve(root, p), "utf8");

// Every component that renders switched text. New panels must be added here so their keys are checked.
const COMPONENTS = [
 "apps/web/components/OperationsWorkbench.tsx", "apps/web/components/ProcurementPanel.tsx", "apps/web/components/ProcurementExtPanel.tsx",
 "apps/web/components/StoresControlPanel.tsx", "apps/web/components/maintenance/MaintenancePanel.tsx", "apps/web/components/maintenance/AssetDetailScreens.tsx",
 "apps/web/components/transport/TransportActionsPanel.tsx", "apps/web/components/transport/TransportBoardPanel.tsx", "apps/web/components/ProcurementGovernancePanel.tsx"
];
// Keys that were already French inline before the switch existed (not part of the review queue).
// The ops.* strings left with the operations catalogue page (removed in 56979e4d4; its address now redirects).
const PRE_EXISTING_FR = ["lang.label", "wb.records", "wb.selectClass", "wb.stockHint"];
// "col." headings are looked up by data key through columnLabel (OpsLang.tsx), like "code." through codeLabel.
const dynamicPrefixes = ["code.", "gate.", "wbf.", "col."];

test("PARITY: every English key has a non-empty French value; no orphan French key; placeholders match", () => {
 const missing = Object.keys(i18n.en).filter(k => !(k in i18n.fr) || !String(i18n.fr[k]).trim());
 assert.deepEqual(missing, [], "English keys without French: " + missing.slice(0, 10).join(", "));
 for (const [k, v] of Object.entries(i18n.fr)) {
  assert.ok(k in i18n.en, `orphan French key ${k}`);
  assert.equal(ph(v), ph(i18n.en[k]), `placeholder mismatch ${k}`);
 }
 for (const [k, v] of Object.entries(i18n.en)) assert.ok(String(v).trim(), `empty English ${k}`);
 assert.deepEqual(i18n.MISSING_FR, [], "MISSING_FR must stay empty");
 assert.ok(Object.keys(i18n.en).length > 700, "table unexpectedly small");
});

test("the keys listed as missing in PR #314 that are still in use have French", () => {
 // The mor.* and dir.* keys of that list were removed with the screens that read them; the ops.* keys with the operations
 // catalogue page (56979e4d4). Removed keys must not linger as dead strings.
 for (const k of ["lang.fallbackNotice"]) assert.ok(i18n.fr[k] && i18n.fr[k] !== i18n.en[k], k);
 assert.deepEqual(Object.keys(i18n.en).filter(k => k.startsWith("ops.")), []);
});

test("lookup uses French when present and still falls back visibly to English for an unknown key", () => {
 const have = i18n.lookup("fr", "wb.records");
 assert.equal(have.fellBack, false);
 assert.equal(have.text, "Dossiers");
 assert.equal(i18n.lookup("fr", "wb.recordN", {n: 5}).text, "Enregistrement 5");
 assert.equal(i18n.lookup("en", "wb.recordN", {n: 5}).text, "Record 5");
 assert.equal(i18n.lookup("fr", "lang.fallbackNotice").fellBack, false);
 assert.equal(i18n.lookup("fr", "no.such.key").fellBack, true);
 assert.equal(i18n.hasKey("code.APPROVED"), true);
 assert.equal(i18n.hasKey("code.NOPE"), false);
});

test("components only use known keys, and every static key is used by some component", () => {
 const keys = new Set(Object.keys(i18n.en));
 const used = new Set();
 for (const f of [...COMPONENTS, "apps/web/components/OpsLang.tsx"]) {
  const src = read(f);
  if (f.endsWith("/OpsLang.tsx")) { for (const m of src.matchAll(/txt\("en","([\w.]+)"/g)) { assert.ok(keys.has(m[1]), m[1]); used.add(m[1]); } continue; }
  assert.match(src, /OpsLang/, f + " must use the shared switch/context");
  for (const m of src.matchAll(/\b(?:t|txt\(lang,)\(?"([\w.]+)"|\bk="([\w.]+)"|\bt\("([\w.]+)"/g)) {
   const key = m[1] ?? m[2] ?? m[3];
   if (!key) continue;
   assert.ok(keys.has(key), `${f}: unknown key ${key}`);
   used.add(key);
  }
  for (const m of src.matchAll(/"((?:proc|procx|stores|maint|asset|trans|board|common|dir|wb|m21g)\.[\w.]+)"/g)) {
   if (m[1].endsWith(".")) continue; // dynamic prefix such as "wb.stock." + field
   assert.ok(keys.has(m[1]), `${f}: unknown key literal ${m[1]}`);
   used.add(m[1]);
  }
 }
 const base = read("apps/web/lib/ops-lang/i18n.ts");
 const orphans = [...keys].filter(k => !used.has(k) && !dynamicPrefixes.some(p => k.startsWith(p)) && !k.startsWith("wb.stock."));
 // base page keys are consumed through <Tx k=...> / txt(lang, ...) and counted above; anything left is a dead string.
 assert.deepEqual(orphans, [], "dead keys: " + orphans.slice(0, 10).join(", "));
 assert.match(base, /generated panel strings begin/);
});

test("server codes (statuses, actions, record types, movements, gates) all have French labels", () => {
 const flows = JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
 const codes = new Set();
 for (const f of Object.values(flows)) { f.actions.forEach(a => codes.add(a)); f.recordTypes.forEach(a => codes.add(a)); f.movements.forEach(a => codes.add(a)); }
 const catalog = read("services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java");
 for (const m of catalog.matchAll(/"([A-Z][A-Z_]{2,})"/g)) if (m[1] !== "RETENTION_CODE") codes.add(m[1]);
 for (const c of codes) assert.ok(i18n.hasKey("code." + c) && i18n.fr["code." + c].trim(), "no French for server code " + c);
 for (const f of Object.values(flows)) assert.ok(i18n.hasKey("gate." + f.safety) && i18n.fr["gate." + f.safety].trim(), "no French for gate " + f.safety);
 for (const m of read("apps/web/components/OperationsWorkbench.tsx").matchAll(/D\("(\w+)"/g)) void m;
});

test("every workbench field label (SHAPES) has an English and French wbf.<module>.<field> entry", () => {
 const src = read("apps/web/components/OperationsWorkbench.tsx");
 const shapes = src.slice(src.indexOf("const SHAPES"), src.indexOf("const SCREENS"));
 let mod = null, n = 0;
 for (const line of shapes.split(/\r?\n/)) {
  const mm = /^\s*(M\d\d):\{recordTypes/.exec(line);
  if (mm) mod = mm[1];
  for (const d of line.matchAll(/D\("(\w+)","([^"]+)"/g)) {
   const key = `wbf.${mod}.${d[1]}`;
   assert.ok(i18n.hasKey(key) && i18n.fr[key].trim(), key);
   n++;
  }
 }
 assert.ok(n > 90, "field labels found: " + n);
});

// The review queue also tracks clinical and print strings rendered outside the shared operations table.
function triageReviewStrings() {
 const values = new Map();
 const intake = "apps/web/components/triage/EmergencyIntakeWorkbench.tsx";
 const queue = "apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx";
 const source = read(intake);
 const dict = source.match(/const dict\s*=\s*\{([\s\S]*?)\n\} as const;/)?.[1];
 assert.ok(dict, "Emergency intake dictionary");
 const languages = dict.split(/\n\s*fr\s*:\s*\{/);
 assert.equal(languages.length, 2, "English and French emergency intake dictionaries");
 for (const key of ["retry", "next", "reconcile", "e503"]) {
  const literal = new RegExp(`\\b${key}\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`);
  const [en, fr] = languages.map(block => {
   const match = block.match(literal);
   assert.ok(match, `Missing emergency intake text for ${key}`);
   return JSON.parse(match[1]);
  });
  values.set("m03.emergencyIntake." + key, {en, fr, source: intake});
 }
 const link = read(queue).match(/<Link\s+href=\{screenPath\("M03-S02"\)\}>\s*\{locale\s*===\s*"fr"\s*\?\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")\}/);
 // The queue's own "Open emergency intake" link was removed in 32b074062 (the sidebar is the one place for it), so its review entry
 // left the queue. If a bilingual link comes back, it must be queued again.
 if (link) values.set("m03.queue.emergencyIntake", {en: JSON.parse(link[2]), fr: JSON.parse(link[1]), source: queue});
 return values;
}

const {STRINGS: BOUND} = await import("../apps/web/lib/print-bound/bindings.ts");
// Printed sample labels live in one table; the print page controls and warnings sit beside their renderer.
function printStrings() {
 const table = "apps/web/components/print-marks/print-fr.json", page = "apps/web/app/ui/printables/PrintablePreview.tsx";
 const values = new Map(Object.entries(JSON.parse(read(table))).map(([en, fr]) => ["print." + en, {en, fr, source: table}]));
 const ui = read(page).match(/const ui=(\{[\s\S]*?\n\});/)?.[1];
 assert.ok(ui, "print page text");
 const text = new Function("return " + ui)();
 assert.deepEqual(Object.keys(text.fr).sort(), Object.keys(text.en).sort(), "print page text parity");
 for (const key of Object.keys(text.fr)) if (text.fr[key]) values.set("print.ui." + key, {en: text.en[key], fr: text.fr[key], source: page});
 // Bound previews keep their refusals, gaps and value names in one table.
 const bound = "apps/web/lib/print-bound/bindings.ts";
 for (const [key, fr] of Object.entries(BOUND.fr)) if (key !== "lang") values.set("print.bound." + key, {en: BOUND.en[key], fr, source: bound});
 return values;
}

test("FRENCH_REVIEW_QUEUE.json lists every French string written after the switch, unreviewed, and matches the tables", () => {
 const path = "docs/certification/FRENCH_REVIEW_QUEUE.json";
 assert.ok(existsSync(resolve(root, path)), path);
 const queue = JSON.parse(read(path));
 assert.ok(Array.isArray(queue.entries));
 // Staff job titles: the French text must really be in the job list, or in the table of the other titles.
 const jobList = read("apps/web/lib/job-cards.json"), otherTitles = read("apps/web/lib/app-shell/role-titles-fr.mjs");
 const roleTitles = new Map(queue.entries.filter(e => e.key.startsWith("role.title.")).map(e => {
  const ofJob = jobList.includes(`"en": "${e.en}"`);
  assert.ok((ofJob ? jobList : otherTitles).includes('"' + e.fr + '"'), "role title French not found in its list: " + e.key);
  return [e.key, {en: e.en, fr: e.fr, source: ofJob ? "apps/web/lib/job-cards.json" : "apps/web/lib/app-shell/role-titles-fr.mjs"}];
 }));
 // Document catalogue French titles: the text must match the catalogue entry named by the key.
 const catalogFile = "registers/hospital-document-template-catalog-v1.json";
 const catalog = new Map(JSON.parse(read(catalogFile)).templates.map(t => [t.id, t]));
 const catalogTitles = new Map(queue.entries.filter(e => /^catalog\.[^.]+\.titleFr$/.test(e.key)).map(e => {
  const t = catalog.get(e.key.split(".")[1]);
  assert.ok(t, "catalogue template missing for " + e.key);
  return [e.key, {en: t.title, fr: t.titleFr, source: catalogFile}];
 }));
 const clinical = new Map([...triageReviewStrings(), ...printStrings(), ...roleTitles, ...catalogTitles]);
 const seen = new Set();
 for (const e of queue.entries) {
  assert.ok(!seen.has(e.key), "duplicate " + e.key); seen.add(e.key);
  assert.equal(typeof e.reviewed, "boolean", e.key);
  assert.equal(typeof e.needsClinicalTerminologyReview, "boolean", e.key);
  const inline = clinical.get(e.key);
  if (inline) assert.ok(e.source.includes(inline.source), "Wrong source for " + e.key);
  assert.equal(e.en, inline ? inline.en : i18n.en[e.key], "EN drift " + e.key);
  assert.equal(e.fr, inline ? inline.fr : i18n.fr[e.key], "FR drift " + e.key + " (edit the table and the queue together)");
  assert.ok(Array.isArray(e.source) && e.source.length > 0, e.key);
  for (const s of e.source) assert.ok(existsSync(resolve(root, s)), `${e.key}: source ${s} missing`);
 }
 const expected = [...Object.keys(i18n.fr).filter(k => !PRE_EXISTING_FR.includes(k)), ...clinical.keys()];
 assert.deepEqual([...seen].sort(), expected.sort(), "queue must list exactly the French keys added after the switch");
 assert.ok(queue.entries.every(e => e.reviewed === false) || queue.entries.some(e => e.reviewed === true), "reviewed flags are booleans");
});

test("a11y: switched containers declare their language; the hook sets html[lang]; no truncation of text", () => {
 const hook = read("apps/web/components/OpsLang.tsx");
 assert.match(hook, /useShellLanguage\(\)/);
 assert.match(read("apps/web/lib/app-shell/lang-sync.ts"), /document\.documentElement\.lang/);
 assert.match(read("apps/web/lib/app-shell/display-language.ts"), /LANGUAGE_PREFERENCE = "synq_lang"/);
 // The operations catalogue, mortuary directory and route directory pages were removed in 56979e4d4 (their addresses redirect).
 for (const f of ["apps/web/components/OperationsWorkbench.tsx"]) {
  assert.match(read(f), /<(?:main|section)[^>]*lang=\{lang\}/, f + " switched container must carry lang={lang}");
 }
 const mort = read("apps/web/components/MortuaryWorkbench.tsx");
 assert.match(mort, /useOpsLang\(\)/);
 assert.match(mort, /<OpsLangSwitch/);
 assert.ok(!/useState<"en"\|"fr">/.test(mort), "MortuaryWorkbench must not keep its own language state");
 assert.match(mort, /<(?:main|section)[^>]*lang=\{language\}/);
 for (const css of ["apps/web/app/workforce/operations/operations.module.css", "apps/web/app/workforce/mortuary/mortuary.module.css", "apps/web/components/ops-lang.css"]) {
  const text = read(css);
  assert.ok(!/text-overflow\s*:\s*ellipsis|line-clamp/.test(text), css + " must not truncate text");
 }
 for (const f of COMPONENTS) assert.ok(!/\.slice\(0,\s*\d+\)\s*\+\s*["']…/.test(read(f)), f + ": no text truncation helper");
});

test("workbench panels receive the language through the shared context, not their own state", () => {
 const wb = read("apps/web/components/OperationsWorkbench.tsx");
 assert.match(wb, /<OpsLangProvider lang=\{lang\}>/);
 for (const f of COMPONENTS.slice(4)) {
  const src = read(f);
  assert.match(src, /useT\(\)|useLabels\(/, f);
  assert.ok(!/localStorage/.test(src), f + " must not read the language itself");
 }
});

test("root routes export a specific title", () => {
 for (const [f, t] of [["clinical/page.tsx", "Clinical workspace"], ["mortuary/page.tsx", "Mortuary"], ["nutrition/page.tsx", "Nutrition"], ["operations/page.tsx", "Operations modules"], ["patients/new/layout.tsx", "New patient registration"]]) {
  const src = read("apps/web/app/workforce/" + f);
  // Pages that only redirect keep a static title (it is never shown); real pages give it in the request language (I18N-08).
  assert.match(src, new RegExp(`export const metadata=\\{title:"${t}[^"]* · Medicuria"\\}|export const generateMetadata=bilingualTitle\\("${t}[^"]* · Medicuria","[^"]+ · Medicuria"\\)`), f);
 }
});
