/**
 * The administration and IT pages follow their drawing: five jobs, their menus and registers, form checks, and no sample data.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {SPEC} from "./spec.ts";
import {canOpen,preparesAccounts,ADMIN_IT_SCREEN_IDS,actsFor,canCreate,checkForm,csvCell,csvText,isRegister,L2,menuFor,optionCode,pageFor,registersFor,roleForProfile,stateLook} from "./model.ts";
import {TEXT} from "./text.ts";

test("five roles, each with the drawing's menu order and its own registers", () => {
 assert.deepEqual(SPEC.people.map(p => p.id), ["admin", "security", "content", "it", "director"]);
 const m = menuFor("admin");
 assert.equal(m[0], "home");
 assert.deepEqual(m.slice(-3), ["settings", "notices", "help"]);
 assert.deepEqual(m.slice(-4, -3), ["reports"]);
 assert.ok(menuFor("it").includes("backups") && !menuFor("it").includes("settings"));
 assert.ok(menuFor("director").includes("settings"));
 for (const role of ["admin", "security", "content", "it", "director"]) for (const p of registersFor(role)) assert.ok(isRegister(p), p);
});

test("every register has fields, a state to start in, English and French words", () => {
 assert.equal(Object.keys(SPEC.screens).length, 48);
 for (const s of Object.values(SPEC.screens)) {
  assert.ok(s.f.length > 0, s.key);
  assert.ok(s.n[0] && s.n[1] && s.sub[0] && s.sub[1], s.key);
  assert.ok(SPEC.st[s.start], s.key + " start " + s.start);
  for (const a of s.acts) { assert.ok(a.en && a.fr && a.from.length, s.key + "." + a.id); if (a.to) assert.ok(SPEC.st[a.to], a.to); }
 }
});

test("no sample record, name or value is shipped", () => {
 const text = JSON.stringify(SPEC);
 for (const sample of ["Alice Tabi", "Yves Kamdem", "Paul Etoga", "PP-001877", "Marc Ondoa", "RAW-5512"]) assert.ok(!text.includes(sample), sample);
});

test("a screen id opens its page; ?view= names a page that shares the screen", () => {
 assert.equal(pageFor("M33-S01"), "accounts");
 assert.equal(pageFor("M33-S04", "competency"), "competency");
 assert.equal(pageFor("M33-S04", "not-a-page"), "privileges");
 assert.equal(pageFor("M99-S01"), null);
 assert.ok(ADMIN_IT_SCREEN_IDS.length > 60);
});

test("the shell's role profiles map to the five drawn roles", () => {
 assert.equal(roleForProfile("R39"), "admin");
 assert.equal(roleForProfile("R41"), "security");
 assert.equal(roleForProfile("R40"), "content");
 assert.equal(roleForProfile("R44"), "it");
 assert.equal(roleForProfile("R38"), "director");
 assert.equal(roleForProfile("R01"), null);
 // The IT administrator does both jobs of the drawing: System administrator first, IT engineer for the pages only that role has.
 assert.equal(roleForProfile("JOB-ITADMINISTRATOR"), "admin");
 for(const page of menuFor("admin"))assert.equal(roleForProfile("JOB-ITADMINISTRATOR",page),"admin",page);
 for(const page of registersFor("it"))assert.equal(canOpen(roleForProfile("JOB-ITADMINISTRATOR",page),page),true,page);
 assert.equal(roleForProfile("JOB-ITADMINISTRATOR","audit"),"admin");
 assert.equal(canOpen("admin","audit"),false);
});

test("steps are offered by state and role", () => {
 const s = SPEC.screens.accounts;
 const row = {key: "x", st: "SUBMITTED", v: {}, log: [], files: []};
 assert.deepEqual(actsFor(s, row, "admin").map(a => a.id), ["ok", "no"]);
 assert.deepEqual(actsFor(s, row, "content"), []);
 assert.ok(canCreate(s, "admin") && !canCreate(s, "it"));
});

test("form checks refuse missing, negative, malformed and unconfirmed input", () => {
 const f = SPEC.screens.locations.f;
 assert.deepEqual(checkForm(f, {}), {field: "code", why: "required"});
 const ok = {code: "MED-W", name: "x", parent: "Medicine|Médecine", type: "Ward|Salle", from: "2026-12-01"};
 assert.equal(checkForm(f, ok), null);
 assert.equal(checkForm(f, {...ok, from: "01/12/2026"}).why, "date");
 const n = SPEC.screens.services.f;
 assert.equal(checkForm(n, {name: "a", dept: "IT", who: "b", price: "-5"}).why, "number");
 assert.equal(checkForm([], {}, {reason: true}).field, "why");
 assert.equal(checkForm([], {why: "x"}, {confirm: true}).why, "confirm");
 assert.equal(checkForm([{k: "t", en: "", fr: "", type: "time", opts: "", req: true}], {t: "25:00"}).why, "time");
});

test("states: colour comes from the stored code, unknown codes keep their own", () => {
 assert.equal(stateLook("ACTIVE").tone, "ok");
 assert.equal(stateLook("DRAFT").tone, "off");
 assert.equal(stateLook("HELD").tone, "urg");
 assert.equal(stateLook("SOMETHING_NEW").en, "SOMETHING_NEW");
});

test("French and English words, option halves and csv safety", () => {
 assert.equal(L2("Nurse|Infirmier", "en"), "Nurse");
 assert.equal(L2("Nurse|Infirmier", "fr"), "Infirmier");
 assert.equal(optionCode("Nurse|Infirmier"), "Nurse");
 assert.equal(csvCell("=SUM(A1)"), "\"'=SUM(A1)\"");
 assert.ok(csvText(["a"], [["b"]]).startsWith("\ufeff"));
 for (const k of Object.keys(TEXT.en)) assert.ok(k in TEXT.fr, k);
 assert.ok(!JSON.stringify(TEXT.fr).includes("undefined"));
});

test("the drawn forms: one per create, per step with input, plus the shared three", () => {
 let forms = 0;
 for (const s of Object.values(SPEC.screens)) {
  if (s.create) forms++;
  for (const a of s.acts) if (a.fields?.length || a.reason || a.confirm) forms++;
  for (const t of s.tools) if (t.fields.length) forms++;
 }
 assert.ok(forms >= 85, "forms " + forms);
});

test("the IT administrator opens the two staff pages, and no other page of the system administrator",()=>{
 assert.ok(canOpen("it","accounts")&&canOpen("it","onboarding")&&preparesAccounts("it"));
 for(const page of ["roles","privileges","reviews","emergency","settings"])assert.ok(!canOpen("it",page),page);
 for(const role of ["content","director","security"])assert.ok(!canOpen(role,"accounts"),role);
});
