#!/usr/bin/env node
// SYNTHETIC-DEMO ONLY. Opt-in importer for the owner's MEDICURIA Demo Dataset v4 (500 fictional patients), through the owner services' APIs.
// Spec: the dataset's APPLICATION-IMPORT-HANDOFF.md. Planning lives in plan-v4.mjs (pure, tested by tests/demo_import_v4.test.mjs).
//
//   node run-v4.mjs --dataset <dir> --dry-run                 validate, print the planned call sequence, write nothing to any service
//   node run-v4.mjs --dataset <dir> --apply --out <dir>       import (needs MEDICURIA_DEMO_IMPORT_V4=1 and the stack's synthetic keys)
//   options: --limit N (first N patients), --stages registry,triage,billing,encounter,allergy,orders, --show N (dry-run calls to print)
//
// <dir> holds csv/*.csv and COVERAGE.json (the extracted archive), or is deploy/synthetic/import (csv/ committed by PR #536) with
// COVERAGE.json given by --coverage. Outputs in --out: receipt-v4.json (every step: source, service id, command id, status, revision,
// readback), id-map-v4.json (source -> service ids), discrepancy-v4.json (against COVERAGE.json), prescriptions-mapped.json (for
// prescriptions-v4.mjs). A refused step stops its journey: the steps that need it are recorded as blocked, never skipped as success.
// Command ids derive from fixture ids, so a rerun replays and resumes; it never duplicates.
import {readFileSync, writeFileSync, existsSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {createSign, randomUUID, createPrivateKey} from "node:crypto";
import {parseCsv, validate, buildPlan, IdMap, resolve, resolvePath, doneForStage, prescriptionsForDelegate, discrepancy, DATASET} from "./plan-v4.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf("--" + name); return i < 0 ? dflt : args[i + 1]; };
const flag = name => args.includes("--" + name);
const dir = opt("dataset");
if (!dir) { console.error("usage: run-v4.mjs --dataset <dir> (--dry-run | --apply --out <dir>) [--coverage file] [--limit N] [--stages a,b]"); process.exit(2); }
const apply = flag("apply"), dry = !apply;
if (apply && process.env.MEDICURIA_DEMO_IMPORT_V4 !== "1") { console.error("refused: set MEDICURIA_DEMO_IMPORT_V4=1 to import into the synthetic demo (opt-in, never CI)"); process.exit(3); }

const csvDir = existsSync(join(dir, "csv")) ? join(dir, "csv") : dir;
const tables = {};
for (const f of readdirSync(csvDir).filter(f => f.endsWith(".csv"))) tables[f.slice(0, -4)] = parseCsv(readFileSync(join(csvDir, f), "utf8"));
const coverageFile = opt("coverage", join(dir, "COVERAGE.json"));
const coverage = existsSync(coverageFile) ? JSON.parse(readFileSync(coverageFile, "utf8")) : null;
if (!coverage) console.warn(`warning: no COVERAGE.json at ${coverageFile}; counts are not checked`);

const {errors, warnings} = validate(tables, coverage);
for (const w of warnings) console.warn("warning:", w);
if (errors.length) { for (const e of errors) console.error("invalid:", e); console.error(`${errors.length} validation error(s); nothing imported`); process.exit(4); }
console.log(`dataset valid: ${Object.keys(tables).length} tables, ${tables.patients.length} patients, ${tables.encounters.length} encounters`);

const env = process.env;
const plan = buildPlan(tables, {
  labTestCodes: env.LAB_TEST_MAP ? JSON.parse(readFileSync(env.LAB_TEST_MAP, "utf8")) : {},
  priorityLabels: env.PRIORITY_MAP ? JSON.parse(env.PRIORITY_MAP) : null,
  station: env.STATION, billing: env.BILLING === "1"});
const stages = opt("stages") ? new Set(opt("stages").split(",")) : null;
let journeys = plan.journeys;
if (Number(opt("limit", 0)) > 0) journeys = journeys.slice(0, Number(opt("limit")));
const stepCount = journeys.reduce((a, j) => a + j.steps.length, 0);
console.log(`plan: ${journeys.length} patient journeys, ${stepCount} steps; unimported:`, JSON.stringify(Object.fromEntries(Object.entries(plan.unimported).map(([k, v]) => [k, v.rows]))));

if (dry) {
  const show = Number(opt("show", 40));
  const fake = new IdMap(); for (const j of journeys) fake.setPatient(j.patient, `<service-id of ${j.patient.slice(0, 8)}>`);
  let n = 0;
  for (const j of journeys) for (const s of j.steps) {
    if (stages && !stages.has(s.stage)) continue;
    if (n++ >= show) continue;
    const path = s.path ? resolvePath(s.path, fake) : `billing-v4.${s.billing.op}`;
    const body = s.body ? JSON.stringify(resolve(s.body, fake, {revision: "<rev>", now: "<import time>"})) : "";
    console.log(`${String(n).padStart(5)} ${s.stage.padEnd(9)} ${s.persona.padEnd(13)} ${(s.method ?? "CALL").padEnd(4)} ${path} ${body.length > 160 ? body.slice(0, 157) + "..." : body}  needs=[${s.needs.join(",")}]`);
  }
  if (n > show) console.log(`  ... ${n - show} more step(s) (--show N)`);
  const byStage = {}; for (const j of journeys) for (const s of j.steps) byStage[s.stage] = (byStage[s.stage] ?? 0) + 1;
  console.log("steps by stage:", JSON.stringify(byStage));
  const report = discrepancy(coverage, tables, plan, {steps: {}});
  if (opt("out")) writeFileSync(join(opt("out"), "discrepancy-v4.dry-run.json"), JSON.stringify(report, null, 1));
  console.log("dry run: no service was called");
  process.exit(0);
}

// ---- apply ----
const OUT = opt("out", "/out");
const ids = Object.fromEntries(readFileSync(env.MEDICURIA_IMPORT_IDS_ENV ?? "/s/probe/ids.env", "utf8").split("\n").filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const KEY = createPrivateKey({key: readFileSync(env.MEDICURIA_IMPORT_SIGNING_KEY ?? "/s/probe/signing.pk8"), format: "der", type: "pkcs8"});
const personasFile = env.MEDICURIA_IMPORT_PERSONAS ?? "/s/issuer/personas.txt";
const catalog = existsSync(personasFile) ? Object.fromEntries(readFileSync(personasFile, "utf8").split("\n").filter(l => l.includes("|")).map(l => { const c = l.split("|"); return [c[0], c[2]]; })) : {};
// Commissioned synthetic personas only (init/secrets.sh). Fixture staff numbers are never used as bearer identities.
const ACTORS = {registrar: env.REGISTRAR_ACTOR ?? catalog.registrar ?? ids.ACTOR, doctor: ids.CLINICIAN, admitApprover: ids.ADMITAPPROVER, nurse: env.NURSE_ACTOR ?? catalog.triagenurse, labOrderer: env.LAB_ORDER_ACTOR ?? catalog.labordering};
for (const [k, v] of Object.entries(ACTORS)) if (!v) { console.error(`persona ${k} has no actor id (ids.env / ${personasFile} / env)`); process.exit(5); }
const CLINICAL = env.CLINICAL_URL ?? "http://clinical-core:8480";
const ISSUER = env.ISSUER ?? env.MEDICURIA_SYNTHETIC_ISSUER ?? "https://oidc-synthetic.test";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(actor) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({alg: "RS256", typ: "at+jwt", kid: ids.KID});
  const p = b64({iss: ISSUER, aud: "medicuria-synthetic-clinical", sub: actor, tenant_id: ids.TENANT, facility_id: ids.FACILITY, jti: randomUUID().replaceAll("-", ""), iat: now, nbf: now, exp: now + 300, auth_time: now, mfa: true, synthetic: true});
  const s = createSign("RSA-SHA256"); s.update(h + "." + p); return h + "." + p + "." + s.sign(KEY).toString("base64url");
}
async function call(method, path, persona, body) {
  const headers = {Authorization: "Bearer " + token(ACTORS[persona]), Accept: "application/json"};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  try {
    const r = await fetch(CLINICAL + path, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
    return {status: r.status, body: j};
  } catch (e) { return {status: 0, body: String(e)}; }
}
const BILLING = env.BILLING === "1" ? await import("./billing-v4.mjs") : null;
if (BILLING) await BILLING.configure();

const receiptFile = join(OUT, "receipt-v4.json"), mapFile = join(OUT, "id-map-v4.json");
const receipt = existsSync(receiptFile) ? JSON.parse(readFileSync(receiptFile, "utf8")) : {dataset: DATASET, startedAt: new Date().toISOString(), steps: {}};
receipt.note = "Command times are import times set by the server. Fixture times appear only as fixtureTime. No table, projection or audit row was written directly.";
const idMap = new IdMap(existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, "utf8")) : {});
const save = () => { writeFileSync(receiptFile, JSON.stringify(receipt, null, 1)); writeFileSync(mapFile, JSON.stringify(idMap, null, 1)); };
const OK = new Set(["ok", "replayed", "skipped_done"]);

let done = 0;
for (const j of journeys) {
  const threads = {};
  for (const s of j.steps) {
    if (stages && !stages.has(s.stage)) continue;
    const prev = receipt.steps[s.key];
    if (prev && OK.has(prev.outcome) && !s.thread && !s.mapsPatient) continue;   // finished on an earlier run
    const blocker = s.needs.find(k => !OK.has(receipt.steps[k]?.outcome));
    if (blocker) { receipt.steps[s.key] = {source: s.source, outcome: "blocked", blockedBy: blocker}; continue; }
    const t = s.thread ? threads[s.thread] ??= {} : {};
    if (s.skipIfStage && doneForStage(t.stage).has(s.skipIfStage)) { receipt.steps[s.key] = {source: s.source, outcome: "skipped_done", serverStage: t.stage}; continue; }
    let rec;
    if (s.billing) {
      const paid = await BILLING.payRegistration(s.billing.visitRef, idMap.patient(s.billing.patient.$patient));
      rec = {source: s.source, outcome: paid.ok ? "ok" : "refused", status: paid.steps.at(-1)?.status, code: paid.steps.at(-1)?.code, billingSteps: paid.steps};
    } else {
      const path = resolvePath(s.path, idMap);
      const body = s.body ? resolve(s.body, idMap, {revision: t.revision, now: new Date().toISOString()}) : undefined;
      const r = await call(s.method, path, s.persona, body);
      const ok = (s.okStatuses ?? [200, 201]).includes(r.status);
      rec = {source: s.source, sourcePatient: j.patient, path, commandId: body?.commandId ?? null, status: r.status, outcome: ok ? (r.body?.replay ? "replayed" : "ok") : "refused",
        revision: r.body?.revision ?? null, code: ok ? undefined : (r.body?.code ?? r.body?.title ?? r.body?.error ?? String(r.body).slice(0, 160)), ...(s.fixtureTime ? {fixtureTime: s.fixtureTime} : {})};
      if (ok && s.mapsPatient) { idMap.setPatient(s.mapsPatient, r.body.patientId); rec.servicePatient = r.body.patientId; }
      if (ok && s.capturesId && r.body?.[s.capturesId]) { rec.createdId = r.body[s.capturesId]; idMap.orders[s.source.id] = rec.createdId; }
      if (ok && s.readback) rec.readback = {revision: r.body?.revision ?? null, stage: r.body?.stage ?? null, identityStatus: r.body?.identityStatus ?? null};
      if (ok && s.setsRevision && r.body?.revision !== undefined) t.revision = r.body.revision;
      if (ok && s.setsStage) t.stage = r.body?.stage;
    }
    receipt.steps[s.key] = rec;
  }
  if (++done % 25 === 0) { save(); console.log(`progress ${done}/${journeys.length}`); }
}
save();
writeFileSync(join(OUT, "prescriptions-mapped.json"), JSON.stringify(prescriptionsForDelegate(tables, idMap).rows, null, 1));
const report = discrepancy(coverage, tables, {...plan, journeys}, receipt);
receipt.finishedAt = new Date().toISOString();
receipt.summary = Object.fromEntries(["ok", "replayed", "skipped_done", "refused", "blocked"].map(o => [o, Object.values(receipt.steps).filter(r => r.outcome === o).length]));
save();
writeFileSync(join(OUT, "discrepancy-v4.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify({summary: receipt.summary, cohorts: Object.fromEntries(Object.entries(report.cohorts).map(([c, v]) => [c, `${v.allStepsOk}/${v.patients}`]))}, null, 1));
