// Mapping logic of the opt-in v4 demo dataset importer (deploy/synthetic/import/plan-v4.mjs). Uses the committed csv/ (PR #536); no network.
import nodeTest from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync, readdirSync} from "node:fs";
import {parseCsv, validate, buildPlan, IdMap, resolve, resolvePath, sid, doneForStage, prescriptionsForDelegate, discrepancy, HISTORICAL_STATUSES} from "../deploy/synthetic/import/plan-v4.mjs";

const DIR = new URL("../deploy/synthetic/import/csv/", import.meta.url);
// csv/ is gitignored (local demo dataset), so a CI checkout has none: dataset tests skip there instead of crashing.
const HAVE_CSV = existsSync(DIR);
const test = (name, fn) => nodeTest(name, {skip: !HAVE_CSV && fn.toString().match(/\b(tables|counts|plan|all)\b/) ? "deploy/synthetic/import/csv/ not present (gitignored)" : false}, fn);
const tables = !HAVE_CSV ? {} : Object.fromEntries(readdirSync(DIR).filter(f => f.endsWith(".csv")).map(f => [f.slice(0, -4), parseCsv(readFileSync(new URL(f, DIR), "utf8"))]));
const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));

test("csv parser keeps quoted commas, doubled quotes and CRLF, and flags short rows", () => {
  const r = parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n1\r\n');
  assert.deepEqual([...r], [{a: "x, y", b: 'say "hi"'}]);
  assert.equal(r.bad.length, 1);
});

test("committed dataset validates against its own counts", () => {
  const v = validate(tables, {counts});
  assert.deepEqual(v.errors, []);
  assert.equal(tables.patients.length, 500);
});

test("validation refuses a broken reference, a third sex value and a count mismatch", () => {
  const t = {...tables, encounters: Object.assign([{...tables.encounters[0], patient_id: "00000000-0000-4000-8000-000000000000"}, ...tables.encounters.slice(1)], {bad: []}),
    patients: Object.assign([{...tables.patients[0], sex: "other"}, ...tables.patients.slice(1)], {bad: []})};
  const v = validate(t, {counts: {...counts, triage: 1}});
  assert.ok(v.errors.some(e => e.startsWith("encounters.patient_id")));
  assert.ok(v.warnings.some(e => e.includes("neither male nor female")));
  assert.ok(v.errors.some(e => e.startsWith("triage.csv")));
});

const plan = buildPlan(tables, {labTestCodes: {"Malaria microscopy": "SYN-MAL"}, billing: true});
const all = plan.journeys.flatMap(j => j.steps.map(s => ({...s, journey: j.patient})));

test("every encounter step names that encounter's own patient", () => {
  const enc = new Map(tables.encounters.map(e => [e.id, e]));
  const encSteps = all.filter(s => s.stage === "encounter");
  assert.ok(encSteps.length > 0);
  for (const s of encSteps) {
    const e = enc.get(s.source.id);
    assert.equal(s.journey, e.patient_id);
    assert.deepEqual(s.path.find(p => p && typeof p === "object"), {$patient: e.patient_id});
  }
});

test("steps run in the handoff's dependency order within a journey", () => {
  const order = ["registry", "triage", "billing", "encounter", "orders", "allergy"];
  for (const j of plan.journeys) {
    assert.equal(j.steps[0].stage, "registry");
    const keys = new Set();
    for (const s of j.steps) { for (const n of s.needs) assert.ok(keys.has(n), `${s.key} needs ${n} which is not earlier`); keys.add(s.key); }
    const firstEnc = j.steps.findIndex(s => s.stage === "encounter"), lastTriage = j.steps.findLastIndex(s => s.stage === "triage");
    if (firstEnc >= 0 && lastTriage >= 0) assert.ok(lastTriage < firstEnc);
    for (const s of j.steps) assert.ok(order.includes(s.stage));
  }
});

test("a fixture sex other than male or female is not mapped: that patient is left out and reported", () => {
  const odd = tables.patients.filter(p => !["", "male", "female"].includes(p.sex));
  assert.ok(odd.length > 0);
  for (const p of odd) assert.ok(!plan.journeys.some(j => j.patient === p.id));
  assert.equal(plan.unimported.patients.rows, odd.length);
  for (const j of plan.journeys) { const b = j.steps[0].body; assert.ok(b.administrativeSex === undefined || ["male", "female"].includes(b.administrativeSex)); }
});

test("historical encounters are not replayed as today's visits; terminal states stay out", () => {
  const replayed = new Set(all.filter(s => s.stage === "encounter").map(s => s.source.id));
  for (const e of tables.encounters) if (HISTORICAL_STATUSES.has(e.status) || e.is_current !== "True") assert.ok(!replayed.has(e.id));
  assert.ok(plan.unimported.encounters.rows > 0);
});

test("intended endpoint states: waiting gets check-in only, admission_requested is not approved, admitted is approved", () => {
  const ops = id => all.filter(s => s.stage === "encounter" && s.source.id === id && s.body).map(s => s.body.operation);
  const pick = st => tables.encounters.find(e => e.status === st && e.is_current === "True");
  assert.deepEqual(ops(pick("waiting").id), ["encounter.checkin"]);
  assert.ok(!ops(pick("admission_requested").id).includes("encounter.approve_admission"));
  assert.ok(ops(pick("admitted").id).includes("encounter.approve_admission"));
});

test("command ids are deterministic and distinct per step", () => {
  assert.equal(sid("a", "b"), sid("a", "b"));
  assert.notEqual(sid("a", "b"), sid("a", "c"));
  const cmd = all.filter(s => s.body?.commandId).map(s => s.body.commandId);
  assert.equal(new Set(cmd).size, cmd.length);
  assert.match(cmd[0], /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("lab orders use only resolved catalogue codes; others are reported unimported", () => {
  const labs = all.filter(s => s.stage === "orders");
  assert.ok(labs.every(s => s.body.tests[0] === "SYN-MAL"));
  assert.ok(Object.keys(plan.unimported.lab_orders.reasons).some(r => r.includes("LAB_TEST_MAP")));
});

test("id map resolves source patients, refuses a conflicting remap and an unmapped patient", () => {
  const m = new IdMap();
  m.setPatient("src-1", "svc-1");
  m.setPatient("src-1", "svc-1");
  assert.throws(() => m.setPatient("src-1", "svc-2"));
  assert.equal(resolvePath(["/api/v1/clinical/patients/", {$patient: "src-1"}, "/allergies"], m), "/api/v1/clinical/patients/svc-1/allergies");
  assert.deepEqual(resolve({a: {$patient: "src-1"}, r: "$rev", t: "$now", l: [{$patient: "src-1"}]}, m, {revision: 3, now: "T"}), {a: "svc-1", r: 3, t: "T", l: ["svc-1"]});
  assert.throws(() => resolve({$patient: "src-2"}, m));
});

test("encounter stage resume map", () => {
  assert.deepEqual([...doneForStage("PLANNED")], []);
  assert.deepEqual([...doneForStage("ADMITTED")].sort(), ["activate", "approve_admission", "checkin", "request_admission"]);
});

test("prescriptions export carries service patient ids and leaves unmapped patients out", () => {
  const m = new IdMap();
  const first = tables.encounters.find(e => tables.prescriptions.some(p => p.encounter_id === e.id));
  m.setPatient(first.patient_id, "svc-x");
  const {rows, unmapped} = prescriptionsForDelegate(tables, m);
  assert.ok(rows.length > 0 && rows.every(r => r.patient_id === "svc-x" && r.source_patient_id === first.patient_id));
  assert.ok(unmapped.length > 0);
});

test("discrepancy: a refused registry blocks the journey and is counted against the cohort", () => {
  const j = plan.journeys[0];
  const receipt = {steps: {[j.steps[0].key]: {outcome: "refused", status: 403, code: "registration_refused"}}};
  for (const s of j.steps.slice(1)) receipt.steps[s.key] = {outcome: "blocked", blockedBy: j.steps[0].key};
  const r = discrepancy({counts, cohorts: {}}, tables, {...plan, journeys: [j]}, receipt);
  assert.equal(r.tables.patients.refused, 1);
  assert.equal(r.cohorts[j.cohort].stopped, 1);
  assert.equal(r.tables.appointments.unimported, counts.appointments);
  assert.ok(r.tables.payroll.unimported > 0);
});

test("billing configuration is made by the administrator, approved by another person, and cash is taken by the cashier", async () => {
  const {mkdtempSync, writeFileSync} = await import("node:fs");
  const {tmpdir} = await import("node:os");
  const {join} = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "imp-v4-"));
  const cfg = {cell: "c", facility: "f"};
  for (const p of ["orgeditor", "billingapprover", "cashier", "billing"]) cfg[p] = {client: "medicuria-synthetic-import-" + p, secret: "s-" + p, actor: "actor-" + p};
  writeFileSync(join(dir, "clients.json"), JSON.stringify(cfg));
  process.env.IMPORT_CLIENTS = join(dir, "clients.json");
  const calls = [], made = new Map();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/token")) { const who = new URLSearchParams(init.body).get("client_id").replace("medicuria-synthetic-import-", ""); return new Response(JSON.stringify({access_token: "tok-" + who, expires_in: 300})); }
    const who = init.headers.Authorization.replace("Bearer tok-", ""), path = u.replace(/^.*\/billing/, "");
    calls.push({who, method: init.method, path});
    if (init.method === "GET" && path.startsWith("/config/")) return new Response(JSON.stringify([...made.values()].filter(r => r.kind === path.slice(8))));
    if (path === "/shifts" && init.method === "POST") { made.set("shift", {kind: "shift"}); return new Response("{}"); }
    if (init.method === "GET") return new Response(made.has("shift") && path.startsWith("/shifts") ? "[{}]" : "[]");
    const m = path.match(/^\/config\/([a-z-]+)$/);
    if (m) { const b = JSON.parse(init.body); const k = b.code ?? b.role ?? "price-" + b.chargeCode; made.set(m[1] + k, {kind: m[1], key: k, code: k, status: "PENDING", charge_code: b.chargeCode}); return new Response(JSON.stringify({key: k})); }
    const a = path.match(/^\/config\/([a-z-]+)\/(.+)\/approve$/);
    if (a) { made.get(a[1] + decodeURIComponent(a[2])).status = "ACTIVE"; return new Response("{}"); }
    return new Response("{}");
  };
  try {
    const billing = await import("../deploy/synthetic/import/billing-v4.mjs");
    assert.equal(billing.CONFIG_MAKER, "orgeditor");
    await billing.configure(() => {});
    const creates = calls.filter(c => c.method === "POST" && /^\/config\/[a-z-]+$/.test(c.path));
    const approves = calls.filter(c => c.path.endsWith("/approve"));
    assert.ok(creates.some(c => c.path === "/config/currencies"));
    assert.ok(creates.every(c => c.who === "orgeditor"), "only the configuration administrator creates configuration");
    assert.equal(approves.length, creates.length);
    assert.ok(approves.every(c => c.who === "billingapprover"), "a different person approves");
    assert.ok(calls.filter(c => c.path.startsWith("/shifts")).every(c => c.who === "cashier"));
    const before = calls.length;
    await billing.configure(() => {});
    assert.ok(calls.slice(before).every(c => c.method === "GET"), "a rerun creates and approves nothing");
  } finally { globalThis.fetch = realFetch; }
});

test("import client script takes only the operations permissions of each persona", () => {
  const sh = readFileSync(new URL("../deploy/synthetic/import/add-billing-clients.sh", import.meta.url), "utf8");
  assert.match(sh, /for p in orgeditor billingapprover cashier billing/);
  assert.match(sh, /tr ';' '\\n' \| grep "\^\$AUD="/);
  assert.match(sh, /grep -v '\^medicuria-synthetic-import-'/);
});
