// Checks the drawings' sample data (deploy/synthetic/demo-data/drawings-sample.json) and the seed script's plan, without any server.
// Run: node --test tests/seed_drawings.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {uuidv5, localToUtc, localDay, addDays, validateData, buildPlan, run, cookieSession, ROLES, pickWard} from "../deploy/synthetic/init/seed-drawings.mjs";

const DATA_PATH = fileURLToPath(new URL("../deploy/synthetic/demo-data/drawings-sample.json", import.meta.url));
const data = () => JSON.parse(readFileSync(DATA_PATH, "utf8"));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function records(d) {
  return [...d.patients, ...d.arrivals, ...d.appointments, ...d.triage, ...d.admissions, ...d.labOrders, ...d.imagingRequests, ...d.prescriptions,
    ...d.nursing.tasks, ...d.nursing.carePlans, ...d.nursing.handovers, ...d.nursing.woundEntries, ...d.billing.accounts, ...d.billing.expenses];
}

test("patient sex is male or female only", () => {
  for (const p of data().patients) assert.ok(["male", "female"].includes(p.sex), `${p.id}: ${p.sex}`);
});

test("every person and record is marked as sample, and the marker is the synthetic seed's label", () => {
  const d = data();
  assert.equal(d.marker.text, "SYNTHETIC-DEMO");
  assert.ok(d.marker.nameSuffix.includes("SYNTHETIC-DEMO"));
  for (const r of records(d)) assert.equal(r.sample, true, `${r.id} is not marked sample`);
  for (const l of d.billing.ledgerAccounts) assert.ok(l.code.startsWith("SYN-") && l.name.includes("SYNTHETIC-DEMO"), l.code);
  for (const p of d.billing.prices) assert.ok(p.code.startsWith("SYN-DRAW-"), p.code);
});

test("no duplicate ids across all records", () => {
  const ids = records(data()).map(r => r.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(dup, []);
});

test("every patient referenced exists and is one the seed registers", () => {
  const d = data(), seeded = new Set(d.patients.filter(p => p.seed !== false).map(p => p.id));
  for (const r of records(d)) if (r.patient !== undefined) assert.ok(seeded.has(r.patient), `${r.id} -> ${r.patient}`);
});

test("birth details, times and codes are well formed", () => {
  const d = data(), meds = new Set(Object.keys(d.medicines)), prices = new Set(d.billing.prices.map(p => p.code)), ledger = new Set(d.billing.ledgerAccounts.map(l => l.code));
  for (const p of d.patients) {
    assert.ok((p.dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(p.dateOfBirth) && !p.estimatedAgeYears) || (!p.dateOfBirth && Number.isInteger(p.estimatedAgeYears)), p.id);
    assert.ok(["en", "fr"].includes(p.language), p.id);
    assert.ok(["VERIFIED", "PROVISIONAL"].includes(p.identity), p.id);
  }
  for (const r of [...d.arrivals, ...d.appointments, ...d.triage, ...d.labOrders, ...d.prescriptions])
    for (const k of ["at", "time", "arrivedAt", "orderedAt"]) if (r[k] !== undefined) assert.match(r[k], /^([01]\d|2[0-3]):[0-5]\d$/, `${r.id}.${k}`);
  for (const rx of d.prescriptions) for (const it of rx.items) assert.ok(meds.has(it.medicine), `${rx.id}: ${it.medicine}`);
  for (const a of d.billing.accounts) for (const c of a.charges) assert.ok(prices.has(c.code), `${a.id}: ${c.code}`);
  for (const e of d.billing.expenses) assert.ok(ledger.has(e.categoryCode), `${e.id}: ${e.categoryCode}`);
  assert.ok(d.labOrders.some(o => o.critical && o.results?.some(r => r.value === "6.8")), "one critical result as drawn");
  assert.deepEqual(validateData(d), []);
});

test("validateData refuses a third sex value, a missing patient and a duplicate id", () => {
  const d = data();
  d.patients[0].sex = "unknown";
  d.arrivals[0].patient = "pt-nobody";
  d.triage[1].id = d.triage[0].id;
  const problems = validateData(d).join("\n");
  assert.match(problems, /sex/);
  assert.match(problems, /pt-nobody/);
  assert.match(problems, /duplicate id/);
});

test("UUIDv5 matches the RFC 4122 example and is stable", () => {
  assert.equal(uuidv5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8"), "2ed6657d-e927-568b-95e1-2665a8aea6a2");
  assert.equal(uuidv5("x"), uuidv5("x"));
  assert.match(uuidv5("x"), UUID);
});

test("drawn times are local Africa/Douala times of the seed day", () => {
  assert.equal(localToUtc("Africa/Douala", "2026-12-13", "10:02"), "2026-12-13T09:02:00.000Z");
  assert.equal(localToUtc("Africa/Douala", "2026-12-13", "00:30"), "2026-12-12T23:30:00.000Z");
  assert.equal(localDay("Africa/Douala", new Date("2026-12-12T23:30:00Z")), "2026-12-13");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("dry run makes no request and plans every record", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => { calls.push([url, init]); return new Response("{}", {status: 200}); };
  const lines = [];
  const result = await run({data: data(), dryRun: true, today: "2026-12-13", target: "demo", env: {}, fetchImpl: fakeFetch, log: l => lines.push(l)});
  assert.equal(calls.length, 0);
  const d = data(), text = lines.join("\n");
  for (const r of records(d)) if (r.seed !== false) assert.ok(text.includes(r.id), `plan misses ${r.id}`);
  assert.ok(!text.includes("pt-ruth-ewane-duplicate register"), "the deliberate duplicate is not registered");
  assert.equal(result.plan.filter(s => s.domain === "patients" && s.action === "register").length, d.patients.filter(p => p.seed !== false).length);
  assert.equal(result.plan.filter(s => s.domain === "lab" && s.action === "order").length, d.labOrders.length);
  assert.equal(result.plan.filter(s => s.domain === "prescriptions" && s.action === "draft").length, d.prescriptions.reduce((n, rx) => n + rx.items.length, 0));
  for (const s of result.plan) if (s.key) assert.match(s.key, UUID, `${s.domain} ${s.action}`);
});

test("record keys are fixed, and day-bound records get a new key on another day", () => {
  const d = data();
  const a = buildPlan(d, {today: "2026-12-13", target: "demo", env: {}}), b = buildPlan(d, {today: "2026-12-14", target: "demo", env: {}});
  const key = (plan, domain, action, id) => plan.find(s => s.domain === domain && s.action === action && s.record === id)?.key;
  assert.equal(key(a, "patients", "register", "pt-marie-tabi"), key(b, "patients", "register", "pt-marie-tabi"));
  assert.notEqual(key(a, "triage", "intake", "tr-marie"), key(b, "triage", "intake", "tr-marie"));
  assert.deepEqual(buildPlan(d, {today: "2026-12-13", target: "demo", env: {}}).map(s => s.key), a.map(s => s.key));
});

test("on live, money and sample tariff steps are held unless the owner's flags are set", () => {
  const d = data();
  const held = buildPlan(d, {today: "2026-12-13", target: "live", env: {}});
  assert.ok(held.filter(s => s.money || s.domain === "billing-config").every(s => s.skip), "money steps run on live without the flag");
  const allowed = buildPlan(d, {today: "2026-12-13", target: "live", env: {SEED_DRAWINGS_ALLOW_MONEY_ON_LIVE: "yes", SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE: "yes"}});
  assert.ok(allowed.filter(s => s.money).every(s => !s.skip));
});

test("a real run against a fake server calls only the web origin, sends idempotency keys and repeats the same keys on a rerun", async () => {
  const origin = "https://hospital.example.test";
  const runOnce = async () => {
    const calls = [];
    const fakeFetch = async (url, init = {}) => {
      calls.push({url: String(url), method: init.method || "GET", headers: init.headers || {}, body: init.body});
      return new Response(JSON.stringify({}), {status: 200, headers: {"content-type": "application/json"}});
    };
    const env = {SEED_DRAWINGS_WEB_ORIGIN: origin};
    for (const r of Object.keys(ROLES)) env["SEED_DRAWINGS_COOKIE_" + r.toUpperCase()] = "__Host-synq_ops_access=x.e30.y; __Host-synq_ops_csrf=c";
    const sessionFor = role => cookieSession(role, {env, fetchImpl: fakeFetch});
    await run({data: data(), dryRun: false, today: "2026-12-13", target: "demo", env, sessionFor, log: () => {}, now: new Date("2026-12-13T07:00:00Z")});
    return calls;
  };
  const first = await runOnce(), second = await runOnce();
  assert.ok(first.length > 0);
  for (const c of first) assert.ok(c.url.startsWith(origin + "/api/"), c.url);
  const posts = first.filter(c => c.method === "POST");
  assert.ok(posts.length > 0);
  for (const c of posts) assert.match(c.headers["idempotency-key"], UUID, c.url);
  assert.deepEqual(second.filter(c => c.method === "POST").map(c => c.headers["idempotency-key"]), posts.map(c => c.headers["idempotency-key"]));
});

test("a drawn ward maps to the hospital's ward of the same kind and letter when its code does not exist", () => {
  const wards = [{ward: "SYN-W1", name: "SYNTHETIC ward", free: 1}, {ward: "W-01", name: "Medical Ward 01", free: 4}, {ward: "W-02", name: "Medical Ward 02", free: 4}, {ward: "W-05", name: "Surgical Ward 01", free: 4}];
  assert.equal(pickWard(wards, {wardCode: "MED-A", wardName: "Medical A"}).ward, "W-01");
  assert.equal(pickWard(wards, {wardCode: "MED-B", wardName: "Medical B"}).ward, "W-02");
  assert.equal(pickWard(wards, {wardCode: "SURG-A", wardName: "Surgical A"}).ward, "W-05");
  assert.equal(pickWard([{ward: "MED-A", name: "Anything"}], {wardCode: "MED-A", wardName: "Medical A"}).ward, "MED-A");
  assert.equal(pickWard(wards, {wardCode: "MAT-A", wardName: "Maternity A"}), null);
});
