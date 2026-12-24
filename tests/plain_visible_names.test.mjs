// Owner, 22 December 2026: "I don't like to see anything demo again." Nothing a member of staff or a patient reads says demo or synthetic: not the names of
// the installed accounts, not the names the set-up writes, not the texts of the web. Keys, codes, database names and evidence references may; nobody reads them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {plainLabel, plainFields, plainLabNames, CONTENT_FIELDS, LAB_FIELDS} from "../apps/web/lib/plain-label.mjs";

const OLD = /\b(demo|synthetic|démo|démonstration|synthétiques?)\b/i;
const read = p => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const rows = p => read(p).split("\n").filter(l => l && !l.startsWith("#")).map(l => l.split("|"));

test("the installed accounts carry the job title alone", () => {
  const init = "deploy/synthetic/init/";
  for (const [, key, label] of rows(init + "personas.catalog")) { assert.doesNotMatch(label, OLD, key); assert.doesNotMatch(label, /\bM\d\d\b/, key); assert.match(label, /^\p{Lu}/u, key); }
  for (const [key, title] of rows(init + "job-accounts.catalog")) assert.doesNotMatch(title, OLD, key);
  const secrets = read(init + "secrets.sh"), block = secrets.slice(secrets.indexOf('issuer/personas.txt" <<PERS'), secrets.indexOf("\nPERS\n")).split("\n").slice(1);
  const labels = block.map(l => l.split("|")).filter(f => f.length >= 7);
  assert.ok(labels.length > 50);
  for (const [key, label] of labels) assert.doesNotMatch(label, OLD, key);
  assert.doesNotMatch(read(init + "job-accounts.sh"), /printf '%s\|SYNTHETIC/);
});

test("an installation made earlier gets the new names and nothing else changes", t => {
  const dir = mkdtempSync(join(tmpdir(), "names-")); t.after(() => rmSync(dir, {recursive: true, force: true}));
  const script = read("deploy/synthetic/init/refresh-personas.sh"), from = script.indexOf("awk -F'|' -v OFS='|' 'NR==FNR"), to = script.indexOf("# Staff self-service on the HR audience");
  assert.ok(from > 0 && to > from);
  mkdirSync(join(dir, "issuer"));
  writeFileSync(join(dir, "cat"), "# c\nM13|pharmacist|Pharmacist|existing|\n");
  writeFileSync(join(dir, "issuer/personas.txt"), "pharmacist|SYNTHETIC Pharmacist|s1|t|f|c|a=b;d=\nown|Own name|s2|t|f|c|\n");
  const run = () => spawnSync("sh", ["-c", "set -eu; OUT=.\n" + script.slice(from, to).replaceAll("/init/personas.catalog", "./cat")], {cwd: dir, encoding: "utf8"});
  for (let i = 0; i < 2; i++) { const r = run(); assert.equal(r.status, 0, r.stderr); assert.equal(read(join(dir, "issuer/personas.txt")), "pharmacist|Pharmacist|s1|t|f|c|a=b;d=\nown|Own name|s2|t|f|c|\n"); }
});

test("the names and texts the set-up writes are plain", () => {
  // Properties that end on a screen or on paper. Codes, keys and evidenceRef are not in the list.
  const shown = /\b(display|title|en|fr|name|nameEn|nameFr|labelEn|labelFr|formulation|permittedUse|description|issuerName|footerText|legalNoticeText|given|reason|note|indication|indicationText|basisRef|issuer|city|country|emergencyName|preferredName|issuingBody|changeImpact)"?\s*:\s*(["`])((?:(?!\2).)*)\2/g;
  const bad = [];
  for (const dir of ["deploy/synthetic/e2e", "deploy/synthetic/import", "deploy/synthetic/init"]) for (const f of readdirSync(dir)) {
    if (!/\.mjs$/.test(f) || dir.endsWith("e2e") && !f.startsWith("seed-")) continue;
    read(`${dir}/${f}`).split("\n").forEach((line, i) => { if (/^\s*(\/\/|\*)/.test(line)) return; for (const m of line.matchAll(shown)) if (OLD.test(m[3])) bad.push(`${f}:${i + 1} ${m[1]}: ${m[3].slice(0, 80)}`); });
  }
  assert.deepEqual(bad, []);
  const ops = read("deploy/synthetic/init/seed-demo-operations.sql");
  assert.doesNotMatch(ops, /'(title|description|sku)',\s*(left\()?'(SYNTHETIC|DEMO)/);
  const staff = read("deploy/synthetic/e2e/seed-demo-staff-config.mjs");
  assert.ok(staff.includes('"Document non fiscal"') && staff.includes('"Not a fiscal document"'), "the legal notice stays on receipts");
});

test("the texts of the web are plain", () => {
  const bad = [], skip = /synthetic-preview|node_modules|\.next|\.test\.|facility-settings\.json|demo-signin-drawn-roles\.json/;
  const walk = d => { for (const e of readdirSync(d, {withFileTypes: true})) { const p = d + "/" + e.name; if (skip.test(p)) continue; if (e.isDirectory()) walk(p); else if (/\.(tsx?|mjs|json)$/.test(e.name)) scan(p); } };
  // A text is a quoted string or JSX text with a space in it and one of the words; identifiers, routes, class names and imports have none.
  const scan = p => read(p).split("\n").forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*|\{\/\*|import )/.test(line)) return;
    for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"|>([^<>{}=;()]+)</g)) {
      const text = (m[1] ?? m[2]).trim();
      if (!/\s/.test(text) || !OLD.test(text) || /^[a-z0-9 _/-]*$/.test(text)) continue;
      bad.push(`${p}:${i + 1} ${text.slice(0, 90)}`);
    }
  });
  for (const d of ["apps/web/app", "apps/web/components", "apps/web/lib"]) walk(d);
  assert.deepEqual(bad, []);
});

test("approved names stored earlier are read without the marker; patients' names and saved values are left alone", () => {
  assert.equal(plainLabel("SYNTHETIC Paracetamol"), "Paracetamol");
  assert.equal(plainLabel("SYNTHETIC 500 mg tablet"), "500 mg tablet");
  assert.equal(plainLabel("SYNTHETIC demo use only - not clinically approved"), "Standard default, to be confirmed by the hospital");
  assert.equal(plainLabel("Registration (SYNTHETIC-DEMO tariff)"), "Registration");
  assert.equal(plainLabel("Demo use only - not clinically approved. Cameroon reference 12"), "Standard default, to be confirmed by the hospital. Cameroon reference 12");
  assert.equal(plainLabel("Amoxicillin"), "Amoxicillin");
  assert.deepEqual(plainFields({items: [{displayEn: "SYNTHETIC gram", code: "SYNTHETIC_X", patientName: "SYNTHETIC Patient", n: null}]}, CONTENT_FIELDS), {items: [{displayEn: "Gram", code: "SYNTHETIC_X", patientName: "SYNTHETIC Patient", n: null}]});
});

test("a laboratory test of an earlier set-up is read by its plain name, and the stored name is kept beside it", () => {
  assert.deepEqual(plainLabNames({versions: [{testCode: "FBC", display: "Full blood count (SYNTHETIC)"}, {testCode: "HB", display: "Haemoglobin"}]}),
    {versions: [{testCode: "FBC", display: "Full blood count", storedDisplay: "Full blood count (SYNTHETIC)"}, {testCode: "HB", display: "Haemoglobin"}]});
  assert.match(read("apps/web/app/api/lab/proxy/[...segments]/route.ts"), /route\.startsWith\("config\/"\)\?plainLabNames\(value\):plainFields\(value,LAB_FIELDS\)/);
  assert.deepEqual(plainFields({orders: [{testNames: ["SYNTHETIC Full blood count", "Urea (SYNTHETIC)"], patientName: "SYNTHETIC Patient", mainResultValueText: "SYNTHETIC x"}]}, LAB_FIELDS),
    {orders: [{testNames: ["Full blood count", "Urea"], patientName: "SYNTHETIC Patient", mainResultValueText: "SYNTHETIC x"}]});
  assert.equal((read("services/clinical-core/src/main/java/org/medicuria/laboratory/api/LabOrderReads.java").match(/plainNames\(r\.getString/g) ?? []).length, 2, "the patient's order lists too");
});

test("the files that rename stored names never switch a trigger off and never touch clinical records, money or audit rows", () => {
  const files = readdirSync("deploy/synthetic/init").filter(f => /^plain-names-.*\.sql$/.test(f));
  assert.equal(files.length, 5);
  const allowed = new Set(["public.ward_units", "public.consultation_points", "public.consultation_point_staff", "medicuria_hr.departments", "medicuria_hr.positions", "medicuria_hr.staff", "medicuria_hr.staff_profiles", "medicuria_schedule.resources", "medicuria_operations.items", "medicuria_content.code_systems"]);
  for (const f of files) {
    const sql = read("deploy/synthetic/init/" + f).replace(/^--.*$/gm, "");
    assert.doesNotMatch(sql.replaceAll("ON COMMIT DROP", ""), /session_replication_role|\b(DISABLE|DELETE|TRUNCATE|DROP|ALTER)\b/i, f);
    for (const m of sql.matchAll(/UPDATE ([a-z_]+\.[a-z_]+)/g)) assert.ok(allowed.has(m[1]), f + " " + m[1]);
    assert.ok(sql.includes("BEGIN;") && sql.trimEnd().endsWith("COMMIT;"), f);
  }
});
