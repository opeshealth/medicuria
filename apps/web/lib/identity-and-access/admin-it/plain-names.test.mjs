// Delivery failures, Backups and Recovery name things in words: never a template code or a backup identifier (browser walk, 25 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {partWord, stateWord} from "../../../components/reliability/state-words.ts";
import {SPEC} from "./spec.ts";

const ts = createRequire(new URL("../../../package.json", import.meta.url))("typescript");
/** A TypeScript file run with the given stand-ins for what it imports. */
function load(path, stubs) {
  const js = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
  const module = {exports: {}};
  new Function("exports", "require", "module", js)(module.exports, name => stubs[name] ?? {}, module);
  return module.exports;
}
const s = v => v == null ? "" : String(v);
const shared = {s, plain: s, arr: v => v ?? [], when: s, stateOf: s, versions: new Map(), row: (key, st, v, x = {}) => ({key, st, v, ...x})};
const words = {partWord, stateWord};
const notices = load("../../app-shell/notice-words.ts", {});
const {DELIVERY} = load("./bindings/messages.ts", {"./shared": shared, "../../../../components/reliability/state-words": words, "../../../app-shell/notice-words": notices});
const {BACKUPS, RECOVERY} = load("./bindings/reliability.ts", {"../spec.ts": {SPEC}, "./shared": shared, "../../../../components/reliability/state-words": words});
const ctx = lang => ({lang, who: s, patient: s});
const ID = "7819b580-3c6c-3910-bd68-46d9b28a4514";

test("a failed message is named in words, in both languages", () => {
  for (const ref of ["M11_SPECIMEN_REJECTED", "M11_REPORT_RELEASED", "M11_REPORT_AMENDED"]) for (const lang of ["en", "fr"]) {
    const r = DELIVERY.map({item_id: "1", template_ref: ref, channel: "INTERNAL"}, ctx(lang));
    assert.doesNotMatch(r.v.msg + r.title, /M11|_/);
  }
});
test("a backup says which part of the system it holds, without its identifier", () => {
  assert.equal(BACKUPS.map({id: "1", snapshotId: "identity-" + ID, kind: "FULL", status: "VERIFIED"}, ctx("en")).v.what, "Staff accounts · Full");
  assert.equal(BACKUPS.map({id: "1", kind: "FULL", sizeBytes: 40000}, ctx("en")).v.size, "40 kB");
});
test("a recovery without a target time names the backup it starts from in words", () => {
  assert.equal(RECOVERY.map({id: "1", baseSnapshot: "clinical-" + ID}, ctx("fr")).v.point, "Soins aux patients");
});
// An access request, a form template and a place show words of one language (seen on the demo: "Allergy:read, Incident:read…", "French and English|Français et anglais", "Medicine|Médecine").
const spec = load("./spec.ts", {});
const reads = load("./bindings/facility-reads.ts", {"./shared": shared, "../model.ts": {L2: (o, l) => o.split("|")[l === "fr" ? 1 : 0], optionCode: o => o.split("|")[0]}, "../spec.ts": spec, "../../../../components/reliability/state-words": words});
test("a stored choice is shown in the reader's language, kept by its half or whole", () => {
  assert.equal(reads.departmentWord("Medicine", "fr"), "Médecine");
  assert.equal(reads.departmentWord("Medicine|Médecine", "en"), "Medicine");
  const {TEMPLATES} = load("./bindings/templates.ts", {"./shared": shared, "./facility-reads": reads, "../spec.ts": spec, "../../../../components/reliability/state-words": words, "../../../app-shell/workforce-routes.mjs": {screenPath: s}});
  assert.equal(TEMPLATES.map({id: "1", status: "DRAFT", version: 1, fields: {language: "French and English|Français et anglais"}}, ctx("fr")).v.lang, "Français et anglais");
});
test("an access request is named by its job only when its rights are exactly that job's", async () => {
  const jobs = [{code: "x", name_en: "Anaesthetist", name_fr: "Anesthésiste", permissions: ["b:read", "a:read"]}];
  const {REQUESTS} = load("./bindings/access-requests.ts", {"./shared": shared, "../spec.ts": spec, "./choices": {choices: () => ({})}, "../../../../components/reliability/state-words": words,
    "../../staff-accounts": {readJobs: async () => ({ok: true, data: {jobs}})}, "./identity-calls": {grantList: async () => ({ok: true, items: []})}});
  await REQUESTS.read();
  assert.equal(REQUESTS.map({request_id: "1", permissions: ["a:read", "b:read"]}, ctx("fr")).v.what, "Anesthésiste");
  assert.notEqual(REQUESTS.map({request_id: "1", permissions: ["a:read", "b:read", "c:write"]}, ctx("fr")).v.what, "Anesthésiste");
});
