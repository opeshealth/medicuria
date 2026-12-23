#!/usr/bin/env node
// SAMPLE DATA (SYNTHETIC-DEMO). Loads the sample records of the owner's six workspace drawings (deploy/synthetic/demo-data/drawings-sample.json)
// into a Medicuria installation ONLY through the same BFF routes the screens call, as the real role for each step. No SQL, no database access,
// no new dependencies. Every patient's family name ends with " (SYNTHETIC-DEMO)" and every free text, evidence reference and order indication
// carries SYNTHETIC-DEMO, so staff can tell the sample records from real ones. Nothing is edited or deleted: payments, verified results and the
// other append-only records are only ever created.
//
// Idempotent: every command id and Idempotency-Key is a UUIDv5 of a fixed namespace and the record id (and, for day-bound records such as
// arrivals, triage, visits, orders and payments, today's date in Africa/Douala). A rerun on the same day replays the same commands and creates
// nothing new; a run on another day lays out that day's queues as drawn. Patients, allergies and expenses never get a second copy.
//
// Run (demo, from the repository root):
//   node deploy/synthetic/init/seed-drawings.mjs --dry-run              print the plan; no request is made
//   node deploy/synthetic/init/seed-drawings.mjs                        seed the demo (synthetic sign-in, see below)
//   node deploy/synthetic/init/seed-drawings.mjs --only=patients,lab    only some parts (names: see DOMAINS)
//   node deploy/synthetic/init/seed-drawings.mjs --target=live          live: requires the backup flag and cookie sign-in (see below)
//
// Environment (nothing secret is ever written in this file; the repository is public):
//   SEED_DRAWINGS_TARGET            demo (default) or live. Same as --target.
//   SEED_DRAWINGS_AUTH              synthetic (default on demo) or cookie (required on live).
//     synthetic: signs in as the demo personas through deploy/synthetic/e2e/demo-session.mjs, which reads
//                DEMO_WEB_ORIGIN (the demo web origin) and MEDICURIA_SYNTHETIC_ISSUER (the synthetic issuer). Demo only.
//     cookie:    SEED_DRAWINGS_WEB_ORIGIN = https origin of the web app (for example the live site), and for every role used one
//                SEED_DRAWINGS_COOKIE_<ROLE> = the Cookie header of a signed-in staff session of that role (it must hold
//                __Host-synq_ops_access and __Host-synq_ops_csrf). Sign in as each staff member in a browser and copy the cookie; the
//                script never asks for or stores a staff ID, password or PIN. <ROLE> is a key of ROLES below, upper case (REGISTRAR, DOCTOR, ...).
//                Set NODE_EXTRA_CA_CERTS if the site uses a private CA.
//   SEED_DRAWINGS_PERSONAS          optional JSON {"role":"persona"} to change the synthetic persona of a role.
//   SEED_DRAWINGS_LIVE_BACKUP_DONE  must be "yes" before any write on live (AGENTS.md: back up first).
//   SEED_DRAWINGS_ALLOW_MONEY_ON_LIVE          "yes" to take sample payments, deposits and expenses on live (held otherwise).
//   SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE  "yes" to create the SYN-DRAW-* sample prices on live (held otherwise: prices are hospital settings).
//   SEED_DRAWINGS_DATA              optional path of another sample file (default: ../demo-data/drawings-sample.json).
//   SEED_DRAWINGS_TODAY             optional YYYY-MM-DD to lay out another day (default: today in Africa/Douala).
//
// Prerequisites on the demo: MEDICURIA_SYNTHETIC_PATIENT_SCOPE=facility-registered (care staff may open newly registered patients), the
// consultation points (seed-demo-consultation-points.mjs), clinic slots (seed-demo-staff-config.mjs), the laboratory catalogue
// (seed-demo-lab-board.mjs), the approved formulary (import/formulary-cm-demo.mjs), the wards (create-demo-wards.sh) and the base billing
// configuration with the CASH tender (seed-demo-registration-payments.mjs). A refused step is printed with its code and that record stops there;
// a gated module (503 module_not_authorized) is reported once and its part is skipped. Agents never switch a gate on.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {fileURLToPath, pathToFileURL} from "node:url";
import pay from "../../../tests/helpers/pay-at-cashier.cjs";
import {INTERACTION_ACK} from "../../../apps/web/lib/medication/send-to-pharmacy.mjs";

// ---------------------------------------------------------------------------------------------------------------- fixed values
/** Fixed namespace of every seed id. Never change it: a new namespace would create every record again. */
export const NAMESPACE = "b4c7e2a0-5d13-5f6e-8a9b-0d7261776e67";
const TZ_DEFAULT = "Africa/Douala";
/** Role key -> synthetic demo persona (deploy/synthetic/init/personas.catalog, job-accounts.catalog). */
export const ROLES = Object.freeze({
  registrar: "registrar", identityAdmin: "identityadmin", scheduler: "scheduler", arrivals: "triagenurse", pointReader: "orgeditor", triageNurse: "triagenurse",
  doctor: "clinician", allergyRecorder: "allergyrecorder", authorizer: "medauthorizer", labTech: "labtech", labReceiver: "labreceiver",
  labVerifier: "labverifier", wardClerk: "wardclerk", admissionApprover: "admissionapprover", wardManager: "wardmanager", wardNurse: "wardnurse",
  handoverNurse: "jobnurse", carePlanPublisher: "nurseplanner", cashier: "cashier", billingOfficer: "billing", billingSupervisor: "billingsupervisor",
  billingConfigMaker: "billingconfigmaker", billingConfigChecker: "billingconfigchecker",
});
/** Parts of the seed, in the order they run. */
export const DOMAINS = ["billing-config", "patients", "arrivals", "appointments", "triage", "visits", "admissions", "lab", "imaging", "prescriptions", "nursing", "billing", "expenses"];
const P = {registry: "/api/registry/proxy/", scheduling: "/api/scheduling/proxy/", triage: "/api/clinical/triage/", allergies: "/api/allergies/proxy/",
  longitudinal: "/api/clinical/longitudinal/", beds: "/api/beds/proxy/", lab: "/api/lab/proxy/", imaging: "/api/imaging/proxy/", medication: "/api/medication/proxy/",
  content: "/api/content/proxy/", nursing: "/api/nursing/proxy/", billing: "/api/billing-and-cashier/proxy/"};
const SYSTEMS = {units: "urn:synthetic-demo:units", routes: "urn:synthetic-demo:routes", frequencies: "urn:synthetic-demo:frequencies", carePlan: "urn:medicuria:synthetic-demo:care-plan"};
const VITAL_UNITS = {BODY_TEMPERATURE: "°C", HEART_RATE: "/min", BP_SYSTOLIC: "mmHg", BP_DIASTOLIC: "mmHg", RESPIRATORY_RATE: "/min", SPO2_ROOM_AIR: "%", PAIN_SCORE: "/10"};
const TRIAGE_SCREEN = {ARRIVAL_REASON: "M03-S02", FIRST_LOOK: "M03-S01", QUEUE_ENQUEUE: "M03-S01", PAYMENT_CHECK: "M03-S01", QUEUE_CALL: "M03-S01", ASSESSMENT_BEGIN: "M03-S03",
  ASSESSMENT_NARRATIVE: "M03-S03", OBSERVATION_RECORD: "M03-S03", ASSESSMENT_ATTEST: "M03-S03"};
const LAB_STAGES = ["REQUESTED", "ACCEPTED", "COLLECTED", "RECEIVED", "ENTERED", "VERIFIED", "REPORTED"];
const POINT_MATCH = {general: [/^GENERAL_CONSULT_1$/, /general/i], maternity: [/MATERN/i, /matern/i], paediatrics: [/PAEDIATRIC/i, /p(a)?ediatric/i]};

// ---------------------------------------------------------------------------------------------------------------- pure helpers
/** RFC 4122 name-based UUID (version 5, SHA-1), lower case. */
export function uuidv5(name, namespace = NAMESPACE) {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  const h = createHash("sha1").update(Buffer.concat([ns, Buffer.from(String(name), "utf8")])).digest();
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}
function offsetMinutes(tz, at) {
  const parts = new Intl.DateTimeFormat("en-US", {timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"}).formatToParts(at);
  const g = t => Number(parts.find(p => p.type === t).value);
  return Math.round((Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}
/** Today's date (YYYY-MM-DD) in the time zone. */
export function localDay(tz = TZ_DEFAULT, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit"}).format(now);
}
export function addDays(day, n) { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** A local wall-clock time of a day in the time zone, as a UTC instant. */
export function localToUtc(tz, day, hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const guess = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h, m);
  let at = guess - offsetMinutes(tz, new Date(guess)) * 60000;
  at = guess - offsetMinutes(tz, new Date(at)) * 60000;   // second pass: correct across an offset change
  return new Date(at).toISOString();
}
const localHhmm = (tz, iso) => new Intl.DateTimeFormat("en-GB", {timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit"}).format(new Date(iso));

/** Problems in the sample file (empty when it is sound). */
export function validateData(d) {
  const out = [];
  const lists = {patients: d.patients, arrivals: d.arrivals, appointments: d.appointments, triage: d.triage, admissions: d.admissions, labOrders: d.labOrders,
    imagingRequests: d.imagingRequests, prescriptions: d.prescriptions, tasks: d.nursing?.tasks, carePlans: d.nursing?.carePlans, handovers: d.nursing?.handovers,
    woundEntries: d.nursing?.woundEntries, accounts: d.billing?.accounts, expenses: d.billing?.expenses};
  const seen = new Set(), seeded = new Set((d.patients ?? []).filter(p => p.seed !== false).map(p => p.id));
  if (d.marker?.text !== "SYNTHETIC-DEMO" || !String(d.marker?.nameSuffix ?? "").includes("SYNTHETIC-DEMO")) out.push("marker: SYNTHETIC-DEMO label missing");
  for (const [name, list] of Object.entries(lists)) {
    if (!Array.isArray(list)) { out.push(`${name}: missing`); continue; }
    for (const r of list) {
      if (!r.id) out.push(`${name}: record without id`);
      else if (seen.has(r.id)) out.push(`${name}: duplicate id ${r.id}`); else seen.add(r.id);
      if (r.sample !== true) out.push(`${r.id}: not marked sample`);
      if (r.patient !== undefined && !seeded.has(r.patient)) out.push(`${r.id}: patient ${r.patient} is not a seeded patient`);
    }
  }
  for (const p of d.patients ?? []) {
    if (!["male", "female"].includes(p.sex)) out.push(`${p.id}: sex must be male or female, got ${p.sex}`);
    if (!p.given || !p.family) out.push(`${p.id}: name missing`);
    if (!p.dateOfBirth && !Number.isInteger(p.estimatedAgeYears)) out.push(`${p.id}: date of birth or estimated age missing`);
  }
  for (const rx of d.prescriptions ?? []) for (const it of rx.items ?? []) if (!d.medicines?.[it.medicine]) out.push(`${rx.id}: medicine ${it.medicine} not in medicines`);
  const prices = new Set((d.billing?.prices ?? []).map(p => p.code));
  for (const a of d.billing?.accounts ?? []) for (const c of a.charges ?? []) if (!prices.has(c.code)) out.push(`${a.id}: charge code ${c.code} has no sample price`);
  for (const o of d.labOrders ?? []) if (!LAB_STAGES.includes(o.stage)) out.push(`${o.id}: unknown stage ${o.stage}`);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- plan
/**
 * The ordered plan: one line per command the seed would send, with its role and idempotency key. Keys of day-bound records include the day.
 * Steps marked skip are held (money or sample prices on live without the owner's flags, or records the sample file excludes).
 */
export function buildPlan(d, {today, target = "demo", env = {}}) {
  const plan = [], live = target === "live";
  const moneyHeld = live && env.SEED_DRAWINGS_ALLOW_MONEY_ON_LIVE !== "yes";
  const tariffHeld = live && env.SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE !== "yes";
  const k = keys(today);
  const add = (domain, record, action, role, key, extra = {}) => plan.push({domain, record, action, role, key, ...extra});
  for (const l of d.billing.ledgerAccounts) add("billing-config", l.code, "ledger account", "billingConfigMaker", null, {skip: tariffHeld});
  for (const p of d.billing.prices) add("billing-config", p.code, "charge code and price", "billingConfigMaker", null, {skip: tariffHeld});
  for (const p of d.patients) {
    if (p.seed === false) { add("patients", p.id, "not registered", null, null, {skip: true, why: p.skipReason}); continue; }
    add("patients", p.id, "register", "registrar", k.fixed("patient", p.id));
    if (p.identity === "VERIFIED") add("patients", p.id, "verify identity", "identityAdmin", k.fixed("verify", p.id));
    for (const [i, a] of (p.allergies?.items ?? []).entries()) add("patients", p.id, "record allergy " + a.substance, "allergyRecorder", k.fixed("allergy", p.id, i));
    if (p.allergies?.state === "NO_KNOWN_ALLERGIES") add("patients", p.id, "no known allergies", "doctor", k.fixed("nka", p.id));
  }
  for (const a of d.arrivals) add("arrivals", a.id, "arrival " + a.ticketAsDrawn, "arrivals", k.day("arrival", a.id));
  for (const a of d.appointments) {
    add("appointments", a.id, "identity proof and book " + addDays(today, a.dayOffset) + " " + a.time, "registrar", k.day("appointment", a.id));
    if (["CONFIRMED", "ARRIVED", "NO_SHOW"].includes(a.state)) add("appointments", a.id, "confirm", "scheduler", k.day("appointment-confirm", a.id));
    if (a.state === "ARRIVED") add("appointments", a.id, "arrive", "scheduler", k.day("appointment-arrive", a.id));
    if (a.state === "NO_SHOW") add("appointments", a.id, "no-show", "scheduler", k.day("appointment-no-show", a.id));
  }
  for (const t of d.triage) {
    add("triage", t.id, "intake", "triageNurse", k.day("triage-case", t.id));
    for (const action of triageActions(t, 1)) add("triage", t.id, action.label, "triageNurse", k.day("triage", t.id, action.label));
    if (t.target === "SIGNED") {
      add("triage", t.id, "registration fee paid (account, charge, invoice, cash)", "cashier", k.day("reg-fee", t.id), {money: true, skip: moneyHeld || tariffHeld});
      for (const action of triageActions(t, 2)) add("triage", t.id, action.label, "triageNurse", k.day("triage", t.id, action.label));
    }
  }
  for (const pid of visitPatients(d)) add("visits", pid, "open visit (provision, check in, activate)", "wardClerk", k.day("encounter", pid));
  for (const a of d.admissions) add("admissions", a.id, `admit to ${a.wardCode} bed ${a.bed}`, "doctor", k.day("admission", a.id));
  for (const o of d.labOrders) {
    add("lab", o.id, "order", "doctor", k.day("lab", o.id, "order"));
    const at = LAB_STAGES.indexOf(o.stage);
    for (const [i, s] of LAB_STAGES.entries()) if (i >= 1 && i <= at) add("lab", o.id, s.toLowerCase(), labRole(s), k.day("lab", o.id, s));
  }
  for (const r of d.imagingRequests) add("imaging", r.id, "request " + r.procedureDisplay, "doctor", k.day("imaging", r.id));
  for (const rx of d.prescriptions) for (const [i, it] of rx.items.entries()) {
    add("prescriptions", rx.id, "draft", "doctor", k.day("rx", rx.id, i, "draft"), {item: it.medicine});
    add("prescriptions", rx.id, "assess, check and authorize", "authorizer", k.day("rx", rx.id, i, "authorize"), {item: it.medicine});
  }
  for (const t of d.nursing.tasks) add("nursing", t.id, "task " + t.text, "wardNurse", k.day("task", t.id));
  for (const c of d.nursing.carePlans) add("nursing", c.id, "care plan" + (c.publish ? " (published)" : " (draft)"), "wardNurse", k.day("care-plan", c.id));
  for (const h of d.nursing.handovers) add("nursing", h.id, "handover to the ward nurse", "handoverNurse", k.day("handover", h.id));
  for (const w of d.nursing.woundEntries) add("nursing", w.id, "wound check entry", "wardNurse", k.day("ward-check", w.id));
  // Accounts and expenses use the sample charge codes and ledger accounts: held with them.
  add("billing", "cash shift", "open the cashier's shift if none is open", "cashier", null, {money: true, skip: moneyHeld || tariffHeld});
  for (const a of d.billing.accounts) {
    add("billing", a.id, "account and charges", "cashier", k.day("account", a.id), {skip: tariffHeld});
    if (a.invoice) add("billing", a.id, "invoice " + a.invoice.state.toLowerCase(), "billingOfficer", k.day("invoice", a.id), {money: a.invoice.state === "PAID", skip: tariffHeld || (a.invoice.state === "PAID" && moneyHeld)});
    if (a.deposit) add("billing", a.id, "deposit " + a.deposit.amountMinor, "cashier", k.day("deposit", a.id), {money: true, skip: moneyHeld || tariffHeld});
  }
  for (const e of d.billing.expenses) add("expenses", e.id, `expense ${e.refAsDrawn} ${e.state.toLowerCase()}`, "billingOfficer", k.fixed("expense", e.id), {money: e.state === "PAID", skip: tariffHeld || (moneyHeld && e.state === "PAID")});
  return plan;
}
function keys(today) {
  return {fixed: (...p) => uuidv5(["drawings", ...p].join("|")), day: (...p) => uuidv5(["drawings", today, ...p].join("|"))};
}
const labRole = s => ({ACCEPTED: "labTech", COLLECTED: "labTech", RECEIVED: "labReceiver", ENTERED: "labTech", VERIFIED: "labVerifier", REPORTED: "labVerifier"})[s] ?? "doctor";
function triageActions(t, phase) {
  if (phase === 1) return [{label: "ARRIVAL_REASON", action: "ARRIVAL_REASON"}, {label: "FIRST_LOOK", action: "FIRST_LOOK"}, {label: "QUEUE_ENQUEUE", action: "QUEUE_ENQUEUE"}];
  return [{label: "PAYMENT_CHECK", action: "PAYMENT_CHECK"}, {label: "QUEUE_CALL", action: "QUEUE_CALL"}, {label: "ASSESSMENT_BEGIN", action: "ASSESSMENT_BEGIN"},
    {label: "ASSESSMENT_NARRATIVE", action: "ASSESSMENT_NARRATIVE"}, ...Object.keys(t.vitals ?? {}).map(code => ({label: "OBSERVATION_RECORD " + code, action: "OBSERVATION_RECORD", code})),
    {label: "ASSESSMENT_ATTEST", action: "ASSESSMENT_ATTEST"}];
}
/** Patients that need an open visit (encounter): every order, admission and ward record belongs to one. */
function visitPatients(d) {
  const s = new Set([...d.admissions, ...d.labOrders, ...d.imagingRequests, ...d.prescriptions, ...d.nursing.tasks, ...d.nursing.carePlans, ...d.nursing.handovers, ...d.nursing.woundEntries].map(r => r.patient));
  return [...s];
}

// ---------------------------------------------------------------------------------------------------------------- sessions
/** A staff session from a browser cookie (SEED_DRAWINGS_COOKIE_<ROLE>), calling only SEED_DRAWINGS_WEB_ORIGIN. */
export function cookieSession(role, {env = process.env, fetchImpl = globalThis.fetch} = {}) {
  const origin = String(env.SEED_DRAWINGS_WEB_ORIGIN || "").replace(/\/$/, "");
  const u = origin ? new URL(origin) : null;
  if (!u || u.protocol !== "https:" || u.pathname !== "/" && u.pathname !== "" || u.search || u.username) throw new Error("SEED_DRAWINGS_WEB_ORIGIN must be an https origin");
  const cookie = env["SEED_DRAWINGS_COOKIE_" + role.toUpperCase()];
  if (!cookie) throw new Error(`no session for role ${role}: set SEED_DRAWINGS_COOKIE_${role.toUpperCase()}`);
  const jar = Object.fromEntries(cookie.split(";").map(c => c.trim().split("=")).filter(x => x[0]).map(([n, ...v]) => [n, v.join("=")]));
  let actorId = null;
  try { actorId = JSON.parse(Buffer.from(String(jar["__Host-synq_ops_access"]).split(".")[1], "base64url").toString("utf8")).sub ?? null; } catch { actorId = null; }
  const call = async (method, path, body, extra = {}) => {
    if (!path.startsWith("/api/")) throw new Error("refused path " + path);
    const headers = {cookie, accept: "application/json", ...extra};
    let payload;
    if (method === "POST") {
      payload = JSON.stringify(body ?? {});
      Object.assign(headers, {origin: u.origin, "x-synq-ops-csrf": jar["__Host-synq_ops_csrf"] ?? "", "content-type": "application/json",
        "idempotency-key": extra["idempotency-key"] || body?.commandId});
    }
    const r = await fetchImpl(u.origin + path, {method, headers, body: payload, redirect: "manual"});
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text.slice(0, 300); }
    return {status: r.status, data, ok: r.status >= 200 && r.status < 300};
  };
  return {persona: role, actorId, get: p => call("GET", p), post: (p, b, h) => call("POST", p, b, h)};
}
async function syntheticSessions(env) {
  const {signIn} = await import(new URL("../e2e/demo-session.mjs", import.meta.url).href);
  const personas = {...ROLES, ...(env.SEED_DRAWINGS_PERSONAS ? JSON.parse(env.SEED_DRAWINGS_PERSONAS) : {})};
  return async role => {
    const s = await signIn(personas[role]);
    // demo-session takes the Idempotency-Key from the body's commandId; pass ours explicitly.
    return {persona: s.persona, actorId: s.actorId, get: p => s.get(p), post: (p, b, h) => s.post(p, b, h)};
  };
}

// ---------------------------------------------------------------------------------------------------------------- run
/**
 * Runs the seed. dryRun prints the plan and makes no request at all. sessionFor(role) returns {get, post, actorId}; by default it comes from
 * SEED_DRAWINGS_AUTH. Returns {plan, counts}.
 */
export async function run({data, dryRun = false, today, target = "demo", env = process.env, only = null, sessionFor = null, fetchImpl = globalThis.fetch, log = console.log, now = null}) {
  const problems = validateData(data);
  if (problems.length) throw new Error("sample file refused:\n  " + problems.join("\n  "));
  const tz = data.timeZone || TZ_DEFAULT;
  today = today || localDay(tz, now ?? new Date());
  const plan = buildPlan(data, {today, target, env});
  const wanted = d => !only || only.includes(d);
  if (dryRun) {
    log(`DRY RUN: ${target}, day ${today} (${tz}). No request is made.`);
    for (const s of plan) if (wanted(s.domain)) log(`${s.skip ? "HOLD" : "PLAN"} ${s.domain.padEnd(14)} ${s.record} ${s.action}${s.item ? " (" + s.item + ")" : ""} as ${s.role ?? "-"}${s.key ? " key " + s.key : ""}${s.why ? " - " + s.why : ""}`);
    const counts = {};
    for (const s of plan) if (wanted(s.domain)) counts[s.domain] = (counts[s.domain] ?? 0) + 1;
    log("planned commands per part: " + JSON.stringify(counts));
    return {plan, counts};
  }
  if (target === "live" && env.SEED_DRAWINGS_LIVE_BACKUP_DONE !== "yes") throw new Error("live: back up first (pg_dumpall and the secrets volume), then set SEED_DRAWINGS_LIVE_BACKUP_DONE=yes");
  if (!sessionFor) {
    const auth = env.SEED_DRAWINGS_AUTH || (target === "live" ? "cookie" : "synthetic");
    if (target === "live" && auth !== "cookie") throw new Error("live: only cookie sign-in (SEED_DRAWINGS_AUTH=cookie); the synthetic personas are demo only");
    sessionFor = auth === "cookie" ? role => cookieSession(role, {env, fetchImpl}) : await syntheticSessions(env);
  }
  const ctx = new Context({data, today, tz, target, env, sessionFor, log, now, plan});
  for (const domain of DOMAINS) {
    if (!wanted(domain)) continue;
    log(`--- ${domain}`);
    try { await STEPS[domain](ctx); } catch (e) { ctx.count(domain, "failed"); log(`${domain}: STOPPED ${e.message}`); }
  }
  log("result per part: " + JSON.stringify(ctx.counts));
  return {plan, counts: ctx.counts};
}

class Context {
  constructor({data, today, tz, target, env, sessionFor, log, now, plan}) {
    Object.assign(this, {d: data, today, tz, target, env, log, plan, k: keys(today), counts: {}, sessions: new Map(), gated: new Set()});
    this.sessionFor = sessionFor;
    this.nowFn = () => (now ? new Date(now) : new Date());
    this.patient = new Map(); this.encounter = new Map(); this.triageCase = new Map(); this.revision = new Map();
    this.live = target === "live";
    this.moneyHeld = this.live && env.SEED_DRAWINGS_ALLOW_MONEY_ON_LIVE !== "yes";
    this.tariffHeld = this.live && env.SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE !== "yes";
    this.mark = data.marker.text;
  }
  async s(role) { if (!this.sessions.has(role)) this.sessions.set(role, await this.sessionFor(role)); return this.sessions.get(role); }
  count(domain, what) { (this.counts[domain] ??= {})[what] = (this.counts[domain][what] ?? 0) + 1; }
  at(hhmm, dayOffset = 0) { return localToUtc(this.tz, addDays(this.today, dayOffset), hhmm); }
  /** An instant that has already happened: drawn times later than now are moved to one minute ago (services refuse future observations). */
  past(hhmm, dayOffset = 0) { const t = Date.parse(this.at(hhmm, dayOffset)), n = this.nowFn().getTime() - 60000; return new Date(Math.min(t, n)).toISOString(); }
  /** POST with an explicit Idempotency-Key. Returns the reply; notes a gated module. */
  async post(role, path, body, key) {
    const r = await (await this.s(role)).post(path, body, {"idempotency-key": key});
    if (r.status === 503 && /module_not_authorized/.test(JSON.stringify(r.data))) this.gated.add(path.split("/").slice(0, 3).join("/"));
    return r;
  }
  async get(role, path) { return (await this.s(role)).get(path); }
  gatedFor(prefix) { return [...this.gated].some(g => prefix.startsWith(g)); }
  refusal(r) { return `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`; }
}
const rowsOf = d => Array.isArray(d) ? d : (d?.items ?? d?.rows ?? []);
const replayed = r => r.status === 409 && /command_id_reused|already|duplicate|replay/i.test(JSON.stringify(r.data));
const pace = ms => new Promise(r => setTimeout(r, ms));
async function paced(call) { for (let i = 0; ; i++) { const r = await call(); if (r.status !== 429 || i >= 6) return r; await pace(4000 * (i + 1)); } }
function legalName(ctx, p) { return `${p.given} ${p.family}${ctx.d.marker.nameSuffix}`; }
const patientOf = (ctx, id) => ctx.patient.get(id);

// ---------------------------------------------------------------------------------------------------------------- the parts
const STEPS = {
  async "billing-config"(ctx) {
    if (ctx.tariffHeld) { ctx.log("held on live: sample prices are hospital settings (set SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE=yes to create them)"); ctx.count("billing-config", "held"); return; }
    const B = P.billing, cur = ctx.d.billing.currency;
    const entries = [
      ...ctx.d.billing.ledgerAccounts.map(l => ["ledger-accounts", {code: l.code, name: l.name, accountType: l.accountType, normalSide: l.normalSide}, l.code]),
      ...ctx.d.billing.prices.flatMap(p => [
        ["charge-codes", {code: p.code, description: `${p.name} (${ctx.mark} sample price)`, currency: cur, revenueAccountCode: "SYN-DRAW-REV"}, p.code],
        ["tariff-prices", {chargeCode: p.code, currency: cur, unitPriceMinor: p.priceMinor, effectiveFrom: localToUtc(ctx.tz, "2026-01-01", "00:00"), basisRef: `${ctx.mark} sample price from the owner's drawings - not a hospital price`}, null]]),
    ];
    for (const [kind, body, natural] of entries) {
      const name = `${kind} ${natural ?? body.chargeCode}`;
      const list = await ctx.get("billingConfigMaker", B + "config/" + kind);
      if (!list.ok) { ctx.count("billing-config", "refused"); ctx.log(`${name}: list ${ctx.refusal(list)}`); continue; }
      const rows = rowsOf(list.data);
      const same = rows.find(r => natural ? Object.values(r).includes(natural) : (r.charge_code ?? r.chargeCode) === body.chargeCode && ["ACTIVE", "DRAFT", "PROPOSED"].includes(String(r.status)));
      if (same && String(same.status) === "ACTIVE") { ctx.count("billing-config", "already active"); continue; }
      let key = same ? (same.key ?? same.code ?? same.price_id ?? same.priceId) : null;
      if (!key) {
        const made = await ctx.post("billingConfigMaker", B + "config/" + kind, body, ctx.k.fixed("billing-config", kind, natural ?? body.chargeCode));
        if (!made.ok) { ctx.count("billing-config", "refused"); ctx.log(`${name}: create ${ctx.refusal(made)}`); continue; }
        key = made.data?.key;
      }
      if (!key) { ctx.count("billing-config", "refused"); ctx.log(`${name}: no key returned`); continue; }
      const ok = await ctx.post("billingConfigChecker", `${B}config/${kind}/${encodeURIComponent(key)}/approve`, {}, ctx.k.fixed("billing-config-approve", kind, natural ?? body.chargeCode));
      ctx.count("billing-config", ok.ok ? "approved" : "refused");
      if (!ok.ok) ctx.log(`${name}: approve ${ctx.refusal(ok)}`);
    }
  },

  async patients(ctx) {
    const R = P.registry;
    let n = 0;
    for (const p of ctx.d.patients) {
      if (p.seed === false) { ctx.count("patients", "left out"); ctx.log(`${p.id}: left out - ${p.skipReason}`); continue; }
      n++;
      const name = legalName(ctx, p);
      const birth = p.dateOfBirth ? {dateOfBirth: p.dateOfBirth, estimatedAgeYears: null, birthInformation: "KNOWN"} : {dateOfBirth: null, estimatedAgeYears: p.estimatedAgeYears, birthInformation: "ESTIMATED_AGE"};
      const search = await paced(() => ctx.post("registrar", R + "search", {legalName: name, ...(p.dateOfBirth ? {dateOfBirth: p.dateOfBirth} : {})}, ctx.k.fixed("patient-search", p.id)));
      let id = rowsOf(search.data).find(h => (h.legalName ?? h.displayName ?? name) === name)?.patientId, how = "reused";
      if (!id) {
        const key = ctx.k.fixed("patient", p.id);
        const reg = await paced(() => ctx.post("registrar", R + "register", {commandId: key, legalName: name, ...birth, language: p.language, administrativeSex: p.sex, duplicateReviewCleared: true, identityDocumentType: "NONE"}, key));
        if (!reg.ok) { ctx.count("patients", "refused"); ctx.log(`${p.id}: register ${ctx.refusal(reg)}`); continue; }
        id = reg.data?.patientId; how = reg.data?.replay === true ? "reused" : "registered";
      }
      if (!id) { ctx.count("patients", "no id"); ctx.log(`${p.id}: no patient id returned`); continue; }
      ctx.patient.set(p.id, id);
      ctx.log(`${p.id}: patient ${id} (${how})`);
      ctx.count("patients", how);
      if (p.identity === "VERIFIED") {
        const rec = await ctx.get("registrar", R + "read/" + id);
        if (rec.ok && rec.data?.identityStatus !== "VERIFIED") {
          const v = await ctx.post("identityAdmin", R + "verify/" + id, {commandId: ctx.k.fixed("verify", p.id), expectedRevision: rec.data?.revision, evidenceRef: `${ctx.mark}-DRAWINGS-ID-CHECK-${String(n).padStart(4, "0")}`}, ctx.k.fixed("verify", p.id));
          if (!v.ok && !replayed(v)) ctx.log(`${p.id}: verify identity ${ctx.refusal(v)}`);
        }
      }
      await allergies(ctx, p, id);
    }
  },

  async arrivals(ctx) {
    const points = await consultationPoints(ctx);
    for (const a of ctx.d.arrivals) {
      let point = pickPoint(points, a.point);
      if (!point && a.point !== "general") { point = pickPoint(points, "general"); if (point) ctx.log(`${a.id}: no "${a.point}" consultation point is configured; recorded at ${point.code}`); }
      if (!point) { ctx.count("arrivals", "no point"); ctx.log(`${a.id}: no consultation point for "${a.point}"`); continue; }
      const key = ctx.k.day("arrival", a.id);
      const patientId = a.patient ? patientOf(ctx, a.patient) : null;
      if (a.patient && !patientId) { ctx.count("arrivals", "no patient"); continue; }
      const body = {commandId: key, pointId: point.pointId, ...(patientId ? {patientId} : {name: a.unidentifiedName + ctx.d.marker.nameSuffix}), language: "fr"};
      const r = await ctx.post("arrivals", P.triage + "arrivals", body, key);
      ctx.count("arrivals", r.ok ? "recorded" : replayed(r) ? "already there" : "refused");
      ctx.log(`${a.id} (${a.ticketAsDrawn}, drawn ${a.at}) at ${point.code ?? point.pointId}: ${r.ok ? "ticket " + (r.data?.ticket ?? r.data?.queueNumber ?? "issued") : ctx.refusal(r)}`);
    }
  },

  async appointments(ctx) {
    const S = P.scheduling, R = P.registry;
    const resources = await ctx.get("scheduler", S + "resources");
    const clinics = rowsOf(resources.data).filter(x => x.resource_type === "CLINIC" && x.status === "ACTIVE");
    if (!clinics.length) { ctx.count("appointments", "no clinic"); ctx.log("no active CLINIC resource (seed-demo-staff-config.mjs)"); return; }
    for (const a of ctx.d.appointments) {
      const p = ctx.d.patients.find(x => x.id === a.patient), id = patientOf(ctx, a.patient);
      if (!id) { ctx.count("appointments", "no patient"); continue; }
      const day = addDays(ctx.today, a.dayOffset);
      const clinic = clinics.find(c => (POINT_MATCH[a.point]?.[1] ?? /./).test(c.name ?? c.display_name ?? "")) ?? clinics[0];
      const from = localToUtc(ctx.tz, day, "00:00"), to = localToUtc(ctx.tz, addDays(day, 1), "00:00");
      const booked = [];   // this patient's appointment may sit on the drawn day or, when that day had no open slot left, up to 7 days later
      for (let extra = 0; extra <= 7; extra++) {
        const d0 = addDays(day, extra);
        booked.push(...rowsOf((await ctx.get("scheduler", S + `appointments/day?from=${localToUtc(ctx.tz, d0, "00:00")}&to=${localToUtc(ctx.tz, addDays(d0, 1), "00:00")}&limit=100`)).data));
      }
      const key = ctx.k.day("appointment", a.id);
      // Booking needs a short-lived identity proof (present-by window of at most 15 minutes, a hospital setting). The scheduling clerk issues and
      // presents it: the registry refuses a proof of a provisional patient from the clerk who registered them (second person rule).
      // DEMOGRAPHICS evidence needs a date of birth; a patient known only by an estimated age has no evidence the seed may honestly give.
      if (!p.dateOfBirth) { ctx.count("appointments", "no proof evidence"); ctx.log(`${a.id}: ${p.id} has only an estimated age; an identity proof needs a date of birth or a recorded identifier, so no booking`); continue; }
      const window = Math.floor(ctx.nowFn().getTime() / 600000);   // one proof per 10 minutes: a quick retry replays it, a later run gets a fresh one
      const proofKey = ctx.k.day("appointment-proof", a.id, window);
      const kind = {evidenceKind: "DEMOGRAPHICS", legalName: legalName(ctx, p), dateOfBirth: p.dateOfBirth};
      const proof = await ctx.post("scheduler", R + "identity-proof/" + id, {commandId: proofKey, purpose: "BOOK", ...kind}, proofKey);
      if (!proof.ok) { ctx.count("appointments", "refused"); ctx.log(`${a.id}: identity proof ${ctx.refusal(proof)}`); continue; }
      const shown = await ctx.post("scheduler", S + "patient-proofs", {token: proof.data?.token}, ctx.k.day("appointment-proof-shown", a.id, window));
      if (!shown.ok) { ctx.count("appointments", "refused"); ctx.log(`${a.id}: present proof ${ctx.refusal(shown)}`); continue; }
      const mine = booked.find(x => x.patientRef && x.patientRef === shown.data?.patientRef && !/CANCEL/.test(String(x.status)));
      let apptId = mine?.appointmentId;
      if (!apptId) {
        // The drawn time if it is still open, else the next open slot that day, else the first open slot of the next 7 days (slots in the past cannot be booked).
        const nowMs = ctx.nowFn().getTime(), want = Date.parse(localToUtc(ctx.tz, day, a.time));
        let slot = null;
        for (let extra = 0; extra <= 7 && !slot; extra++) {
          const d0 = addDays(day, extra);
          const avail = await ctx.get("scheduler", S + `resources/${clinic.id}/availability?from=${localToUtc(ctx.tz, d0, "00:00")}&to=${localToUtc(ctx.tz, addDays(d0, 1), "00:00")}`);
          const slots = (avail.data?.slots ?? []).filter(s => Date.parse(s.startsAt) > nowMs);
          slot = slots.find(s => Date.parse(s.startsAt) === want) ?? slots.find(s => Date.parse(s.startsAt) > want) ?? slots[0] ?? null;
        }
        if (!slot) { ctx.count("appointments", "no open slot"); ctx.log(`${a.id}: no open future slot within 7 days of ${day}`); continue; }
        const made = await ctx.post("scheduler", S + "appointments", {patientRef: shown.data?.patientRef, proofId: shown.data?.proofId, slotId: slot.slotId}, key);
        if (!made.ok) { ctx.count("appointments", "refused"); ctx.log(`${a.id}: book ${ctx.refusal(made)}`); continue; }
        apptId = made.data?.appointmentId ?? made.data?.id;
        ctx.log(`${a.id}: booked ${localDay(ctx.tz, new Date(slot.startsAt))} ${localHhmm(ctx.tz, slot.startsAt)} (drawn ${day} ${a.time})`);
      }
      const steps = {CONFIRMED: ["confirm"], ARRIVED: ["confirm", "arrive"], NO_SHOW: ["confirm", "no-show"]}[a.state] ?? [];
      for (const action of steps) {
        const cur = await ctx.get("scheduler", S + "appointments/" + apptId);
        const status = String(cur.data?.status ?? "");
        if ((action === "confirm" && /CONFIRMED|ARRIVED|NO_SHOW|FULFILLED/.test(status)) || (action === "arrive" && /ARRIVED|FULFILLED/.test(status)) || (action === "no-show" && /NO_SHOW/.test(status))) continue;
        const r = await ctx.post("scheduler", S + `appointments/${apptId}/${action}`, {expectedVersion: cur.data?.version}, ctx.k.day("appointment-" + action, a.id));
        if (!r.ok) ctx.log(`${a.id}: ${action} ${ctx.refusal(r)}`);
      }
      ctx.count("appointments", "in place");
    }
  },

  async triage(ctx) {
    const stations = rowsOf((await ctx.get("triageNurse", P.triage + "stations")).data?.stations);
    const station = stations.find(s => s.active)?.id;
    if (!station) { ctx.count("triage", "no station"); ctx.log("no active triage station"); return; }
    for (const t of ctx.d.triage) {
      const id = patientOf(ctx, t.patient);
      if (!id) { ctx.count("triage", "no patient"); continue; }
      const caseId = ctx.k.day("triage-case", t.id);
      ctx.triageCase.set(t.patient, caseId);
      const read = async () => (await ctx.get("triageNurse", P.triage + `${id}/${caseId}`)).data?.case;
      if (!(await read())) {
        const key = ctx.k.day("triage-intake", t.id);
        const r = await ctx.post("triageNurse", P.triage + "intake", {caseId, commandId: key, patientId: id}, key);
        if (!r.ok && !replayed(r)) { ctx.count("triage", "refused"); ctx.log(`${t.id}: intake ${ctx.refusal(r)}`); continue; }
      }
      // Every step moves the case revision on by one from 1 (the intake). A case already past this step's revision did it in an earlier run: skip
      // it, because the service treats the same command id with another expected revision as a different command and refuses it.
      let position = 0;
      const send = async (step, extra) => {
        const c = await read(), expected = 1 + position++;
        if ((c?.revision ?? 1) > expected) return null;
        const key = ctx.k.day("triage", t.id, step.label);
        const r = await ctx.post("triageNurse", P.triage + `commands/${id}/${caseId}`, {screen: TRIAGE_SCREEN[step.action], commandId: key, expectedRevision: c?.revision ?? 1, action: step.action, ...extra}, key);
        return r.ok || replayed(r) ? null : `${step.label}: ${ctx.refusal(r)}`;
      };
      const extraFor = step => step.action === "ARRIVAL_REASON" ? {text: `${t.reason} (${ctx.mark})`}
        : step.action === "FIRST_LOOK" ? {text: "NO_EMERGENCY_SIGNS"}
        : step.action === "QUEUE_ENQUEUE" ? {reference: station}
        : step.action === "ASSESSMENT_NARRATIVE" ? {text: `Presenting complaint: ${t.reason} (${ctx.mark} sample from the drawings, not a clinical observation)`}
        : step.action === "OBSERVATION_RECORD" ? {observation: {id: ctx.k.day("triage-observation", t.id, step.code), code: step.code, value: t.vitals[step.code], unit: VITAL_UNITS[step.code] ?? "1", takenAt: ctx.nowFn().toISOString()}}   // taken during this assessment: the service refuses a time before the case began
        : {};
      let why = null;
      for (const step of triageActions(t, 1)) if (!why) why = await send(step, extraFor(step));
      if (!why && t.target === "SIGNED") {
        const paid = await registrationFee(ctx, t, id, caseId);
        if (!paid) why = "registration fee not paid (held or refused): the routine call waits for payment";
        for (const step of triageActions(t, 2)) if (!why) why = await send(step, extraFor(step));
      }
      ctx.count("triage", why ? "stopped" : "reached " + t.target);
      ctx.log(`${t.id} -> ${t.target}: ${why ? "STOPPED " + why : "reached"} (stage ${(await read())?.stage ?? "?"})`);
    }
  },

  async visits(ctx) {
    for (const pid of visitPatients(ctx.d)) {
      const id = patientOf(ctx, pid);
      if (!id) { ctx.count("visits", "no patient"); continue; }
      const list = await ctx.get("doctor", P.beds + "encounter-worklist-patient/" + id);
      const open = rowsOf(list.data).find(i => (i.stage ?? i.status) === "ACTIVE");
      if (open) { ctx.encounter.set(pid, open.encounterId); ctx.count("visits", "open visit reused"); continue; }
      const enc = ctx.k.day("encounter", pid), base = P.longitudinal + `${id}/${enc}/`;
      const summary = () => encounterState(ctx, "doctor", id, enc);
      if (!(await summary())) {
        const r = await ctx.post("wardClerk", base + "provision", {}, enc);
        if (!r.ok && !replayed(r)) { ctx.count("visits", "refused"); ctx.log(`${pid}: provision ${ctx.refusal(r)}`); continue; }
      }
      let why = null;
      // PLANNED -> check-in (still PLANNED, revision moves on) -> activate (ACTIVE). The patient worklist carries the stage and revision; the
      // summary is only readable once the visit is active. A check-in already done answers 409 and the visit goes on to activation.
      for (const op of ["encounter.checkin", "encounter.activate"]) {
        const sm = await summary();
        if (!sm) { why = `${op}: visit not on the patient's worklist`; break; }
        if (sm.stage !== "PLANNED") break;
        const r = await ctx.post("doctor", base + "encounter-commands", {commandId: ctx.k.day("encounter", pid, op), expectedRevision: sm.revision, operation: op, inputs: {}}, ctx.k.day("encounter", pid, op));
        if (!r.ok && !replayed(r) && !(op === "encounter.checkin" && r.status === 409)) { why = `${op}: ${ctx.refusal(r)}`; break; }
      }
      if (!why && (await summary())?.stage === "PLANNED") why = "visit still PLANNED after activation";
      if (why) { ctx.count("visits", "stopped"); ctx.log(`${pid}: ${why}`); continue; }
      ctx.encounter.set(pid, enc);
      ctx.count("visits", "opened");
    }
  },

  async admissions(ctx) {
    const occupancy = await ctx.get("wardManager", P.beds + "occupancy");
    const wards = rowsOf(occupancy.data?.wards);
    for (const a of ctx.d.admissions) {
      const id = patientOf(ctx, a.patient), enc = ctx.encounter.get(a.patient);
      if (!id || !enc) { ctx.count("admissions", "no visit"); ctx.log(`${a.id}: no patient or open visit`); continue; }
      const ward = pickWard(wards, a);
      if (!ward) { ctx.count("admissions", "no ward"); ctx.log(`${a.id}: no ward ${a.wardCode}`); continue; }
      const beds = rowsOf((await ctx.get("wardManager", P.beds + "board/" + ward.wardId)).data?.beds);
      if (beds.some(b => b.patientId === id)) { ctx.count("admissions", "already in bed"); continue; }
      const label = b => String(b.label ?? b.bedCode ?? b.code ?? b.name ?? "");
      const free = beds.filter(b => !b.assignmentId && b.status === "IN_SERVICE");
      const bed = free.find(b => new RegExp(`(^|\\D)0*${a.bed}$`).test(label(b))) ?? free[0];
      if (!bed) { ctx.count("admissions", "no free bed"); ctx.log(`${a.id}: no free bed in ${a.wardCode}`); continue; }
      const base = P.longitudinal + `${id}/${enc}/`;
      const command = async (role, op, inputs = {}) => {
        const sm = await encounterState(ctx, role, id, enc);
        const key = ctx.k.day("admission", a.id, op);
        const r = await ctx.post(role, base + "adt-commands", {commandId: key, expectedRevision: sm?.revision, operation: op, inputs}, key);
        return r.ok || replayed(r) ? null : `${op} as ${role}: ${ctx.refusal(r)}`;
      };
      let why = await command("doctor", "encounter.request_admission", {reason: `${a.reason} (${ctx.mark})`});
      if (!why) why = await command("admissionApprover", "encounter.approve_admission");
      if (!why) why = await command("doctor", "encounter.propose_bed", {bedId: bed.bedId});
      if (!why) {
        const key = ctx.k.day("admission", a.id, "consent");
        const r = await ctx.post("wardClerk", P.beds + "consent/" + enc, {commandId: key, patientId: id, decision: "GRANTED", basis: "PATIENT", evidenceRef: `${ctx.mark} drawings consent form`}, key);
        if (!r.ok && !replayed(r)) why = "consent: " + ctx.refusal(r);
      }
      if (!why) {
        const key = ctx.k.day("admission", a.id, "assign");
        const r = await ctx.post("wardManager", P.beds + "assign/" + bed.bedId, {commandId: key, encounterId: enc, patientId: id}, key);
        if (!r.ok && !replayed(r)) why = "bed placement: " + ctx.refusal(r);
      }
      const doctor = await ctx.s("doctor");
      if (!why && doctor.actorId) why = await command("doctor", "encounter.assign_clinician", {clinicianId: doctor.actorId});
      ctx.count("admissions", why ? "stopped" : "admitted");
      ctx.log(`${a.id} -> ${a.wardCode} bed ${label(bed) || bed.bedId}${label(bed).endsWith(a.bed) ? "" : " (drawn bed " + a.bed + " not free)"}: ${why ?? "admitted"}`);
    }
  },

  async lab(ctx) {
    const L = P.lab;
    for (const o of ctx.d.labOrders) {
      if (ctx.gatedFor(L)) { ctx.count("lab", "gated"); continue; }
      const id = patientOf(ctx, o.patient), enc = ctx.encounter.get(o.patient);
      if (!id || !enc) { ctx.count("lab", "no visit"); continue; }
      const at = LAB_STAGES.indexOf(o.stage);
      let why = null;
      const step = async (role, name, path, body, ...part) => {
        if (why) return null;
        const key = ctx.k.day("lab", o.id, name, ...part);
        const give = () => ctx.post(role, L + path, {commandId: key, ...body}, key);
        // An outpatient pays before the sample is taken. Where this script may take no money, the order stays with the cashier.
        const r = ctx.moneyHeld || name !== "COLLECTED" ? await give() : (await pay.afterPayment(give, await ctx.s("cashier"), id)).answer;
        if (!r.ok && !replayed(r)) { why = `${name}: ${ctx.refusal(r)}`; return null; }
        return r.data ?? {};
      };
      const made = await step("doctor", "order", "orders", {patientId: id, encounterId: enc, priority: o.priority, tests: o.tests, indication: `${ctx.mark} sample request from the drawings`});
      const orderId = made?.id;
      if (!orderId) { ctx.count("lab", why ? "refused" : "no id"); ctx.log(`${o.id}: ${why ?? "no order id"}`); continue; }
      const read = async () => (await ctx.get("labTech", L + "orders/" + orderId)).data ?? {};
      if (at >= 1 && (await read()).status === "REQUESTED") await step("labTech", "ACCEPTED", `orders/${orderId}/accept`, {});
      const specimens = at >= 2 ? (await read()).specimens ?? [] : [];
      if (at >= 2) for (const s of specimens) if (!["COLLECTED", "RECEIVED"].includes(s.status))
        await step("labTech", "COLLECTED", `specimens/${s.specimenId}/collect`, {identifiersVerified: ["NAME", "BIRTH_DATE"], labelReadback: s.accessionNo, containerCode: "SYNTH-TUBE", collectedAt: ctx.nowFn().toISOString()}, s.specimenId);
      if (at >= 3) for (const s of specimens) if (s.status !== "RECEIVED") await step("labReceiver", "RECEIVED", `specimens/${s.specimenId}/receive`, {labelReadback: s.accessionNo, conditionAcceptable: true}, s.specimenId);
      if (at >= 4 && !why) for (const res of o.results ?? []) {
        const s = specimens[0];
        if (!s) break;
        const key = ctx.k.day("lab", o.id, "ENTERED", res.test, res.analyte);
        const r = await ctx.post("labTech", L + `specimens/${s.specimenId}/results`, {commandId: key, testCode: res.test, analyteCode: res.analyte, valueKind: res.unit ? "QUANTITY" : "TEXT", value: res.value, ...(res.unit ? {unit: res.unit} : {}), observedAt: ctx.nowFn().toISOString()}, key);
        if (!r.ok && !replayed(r)) ctx.log(`${o.id}: result ${res.analyte} ${ctx.refusal(r)}`);   // one analyte refused does not stop the others
      }
      if (at >= 5 && !why) for (const r of (await ctx.get("labTech", L + `orders/${orderId}/results`)).data?.results ?? [])
        await step("labVerifier", "VERIFIED", `results/${r.resultId}/verifications`, {decision: "VERIFIED"}, r.resultId);
      if (at >= 6) await step("labVerifier", "REPORTED", `orders/${orderId}/report`, {});
      ctx.count("lab", why ? "stopped" : "reached " + o.stage);
      ctx.log(`${o.id} ${o.tests.join("+")} ${o.priority} -> ${o.stage}${o.critical ? " (critical result as drawn)" : ""}: ${why ?? "reached"}`);
    }
  },

  async imaging(ctx) {
    // The order form asks every question of the hospital's active screening protocol for the modality. The sample answers are "No" for
    // every question (SYNTHETIC-DEMO, as prove-order-flows.mjs answers them); a protocol that cannot be read stops the request.
    const protocols = rowsOf((await ctx.get("doctor", P.imaging + "config/screening-protocols")).data);
    const answersFor = modality => {
      const p = protocols.find(x => x.configKey === modality && x.status === "ACTIVE");
      if (!p) return null;
      const codes = Array.isArray(p.content?.questions) ? p.content.questions.map((q, i) => typeof q === "string" ? q : q?.code ?? "Q" + (i + 1)) : Object.keys(p.content ?? {});
      return Object.fromEntries(codes.map(c => [c, "No"]));
    };
    for (const q of ctx.d.imagingRequests) {
      const id = patientOf(ctx, q.patient), enc = ctx.encounter.get(q.patient);
      if (!id || !enc) { ctx.count("imaging", "no visit"); continue; }
      const key = ctx.k.day("imaging", q.id);
      const r = await ctx.post("doctor", P.imaging + "requests", {commandId: key, patientId: id, encounterId: enc, procedureSystem: "LOCAL", procedureCode: q.procedureCode,
        procedureDisplay: `${q.procedureDisplay} (${ctx.mark})`, modalityCode: q.modality, priority: q.priority, indication: `${ctx.mark} sample request from the drawings`,
        contrastRequired: false, screeningOutcome: "CLEARED", screeningAnswers: answersFor(q.modality) ?? {}}, key);
      ctx.count("imaging", r.ok || replayed(r) ? "requested" : "refused");
      if (!r.ok && !replayed(r)) ctx.log(`${q.id}: ${ctx.refusal(r)}`);
    }
  },

  async prescriptions(ctx) {
    const M = P.medication;
    const formulary = [];
    for (let page = 0; page < 50; page++) {   // the approved formulary is paged (at most 100 a page)
      const r = (await ctx.get("doctor", P.content + `formulary?status=APPROVED&size=100&page=${page}`)).data;
      const rows = rowsOf(r);
      formulary.push(...rows);
      if (rows.length < 100 || (Number.isInteger(r?.total) && formulary.length >= r.total)) break;
    }
    const entryFor = name => {
      const m = ctx.d.medicines[name], all = formulary.map(e => [e, JSON.stringify(e).toUpperCase()]);
      return (m.formularyCode && all.find(([, t]) => t.includes(m.formularyCode))?.[0]) || all.find(([, t]) => m.match.every(w => t.includes(w.toUpperCase())))?.[0] || null;
    };
    for (const rx of ctx.d.prescriptions) for (const [i, it] of rx.items.entries()) {
      const label = `${rx.id} ${it.medicine} x${it.quantity}`;
      if (ctx.gatedFor(M)) { ctx.count("prescriptions", "gated"); continue; }
      const id = patientOf(ctx, rx.patient), enc = ctx.encounter.get(rx.patient);
      if (!id || !enc) { ctx.count("prescriptions", "no visit"); continue; }
      const e = entryFor(it.medicine);
      if (!e) { ctx.count("prescriptions", "not on formulary"); ctx.log(`${label}: not on the approved formulary, skipped (no substitute strength is used)`); continue; }
      // The route is the formulary entry's own (an injection is never ordered by mouth); a route the hospital's route list lacks stops the item.
      // An entry written PARENTERAL does not say which injection: only a prescriber chooses that, so the seed leaves the item out.
      const route = {ORAL: "ORAL", INTRAVENOUS: "IV", IV: "IV", INTRAMUSCULAR: "IM", IM: "IM"}[String(e.route ?? "ORAL").toUpperCase()];
      if (!route) { ctx.count("prescriptions", "route not listed"); ctx.log(`${label}: route ${e.route} is not in the route list, skipped`); continue; }
      const orderBody = {patientId: id, encounterId: enc, formularyEntryId: e.id, formularyVersion: e.versionNo ?? e.version ?? 1, priority: rx.priority,
        dose: {value: it.dose, unitSystem: SYSTEMS.units, unitCode: "UNIT"}, route: {system: SYSTEMS.routes, code: route}, frequency: {system: SYSTEMS.frequencies, code: it.frequency}, asNeeded: false,
        duration: {value: String(it.days), unitSystem: SYSTEMS.units, unitCode: "DAY"}, dispenseQuantity: {value: String(it.quantity), unitSystem: SYSTEMS.units, unitCode: "UNIT"},
        indicationText: `${ctx.mark} sample prescription from the drawings - not a clinical indication`};
      // Earlier runs ordered every item by mouth. An injection drafted that way is still a DRAFT (refused by the rule check): revise that draft
      // to the right route instead of leaving a wrong one and adding another.
      let draft = null;
      if (route !== "ORAL") {
        for (const o of rowsOf((await ctx.get("doctor", M + "patientOrders/" + id)).data)) {
          const d = (await ctx.get("doctor", M + "detail/" + o.orderId)).data ?? {};
          const was = d.fhir?.dosageInstruction?.[0]?.route?.coding?.[0]?.code;
          if (!String(d.fhir?.medicationReference?.reference ?? "").includes(e.id) || d.encounterId !== enc) continue;
          if (was === route) { draft = {data: {orderId: o.orderId}}; break; }   // revised in an earlier run
          if (was !== "ORAL" || o.status !== "DRAFT") continue;
          const rk = ctx.k.day("rx", rx.id, i, "revise-route");
          draft = await ctx.post("doctor", M + "revise/" + o.orderId, {commandId: rk, ifVersion: d.version, ...orderBody}, rk);
          if (draft.ok || replayed(draft)) draft = {data: {orderId: o.orderId}};
          break;
        }
      }
      if (!draft) {
        const key = route === "ORAL" ? ctx.k.day("rx", rx.id, i, "draft") : ctx.k.day("rx", rx.id, i, "draft", route);
        draft = await ctx.post("doctor", M + "draft", {commandId: key, ...orderBody}, key);
      }
      const orderId = draft.data?.orderId ?? draft.data?.id;
      if (!orderId) { ctx.count("prescriptions", "refused"); ctx.log(`${label}: draft ${ctx.refusal(draft)}`); continue; }
      let why = null;
      for (const [role, verb] of [["doctor", "assess"], ["authorizer", "check"], ["authorizer", "authorize"]]) {
        const d = (await ctx.get(role, M + "detail/" + orderId)).data ?? {};
        const status = String(d.status ?? "");
        if (/AUTHORI[SZ]ED|ACTIVE|DISPENS|COMPLETED/.test(status)) break;
        if ((verb === "assess" && /ASSESSED|CHECKED/.test(status)) || (verb === "check" && /CHECKED/.test(status))) continue;
        const k2 = ctx.k.day("rx", rx.id, i, verb, d.version);   // per order version: a revised draft is assessed again
        let screening = {};
        if (verb === "authorize") {
          // The same interaction screening read the prescribing form does (apps/web/lib/medication/send-to-pharmacy.mjs). A listed interaction
          // that blocks or needs an override reason stops the item: the seed never gives a clinical override.
          const scr = await ctx.get(role, M + "interactionScreen/" + orderId);
          if (!scr.ok) { why = `interaction screening: ${ctx.refusal(scr)}`; break; }
          if (scr.data?.blocked || scr.data?.overrideRequired) { why = `interaction flagged (${scr.data?.blocked ? "blocked" : "override reason required"}), item left unauthorized`; break; }
          if (scr.data?.acknowledgementRequired) screening = {interactionAcknowledgement: INTERACTION_ACK};
        }
        const r = await ctx.post(role, M + `${verb}/${orderId}`, {commandId: k2, ifVersion: d.version, ...(verb === "authorize" ? {basisRevision: d.assessedRevision ?? d.currentRevision, ...screening} : {})}, k2);
        if (!r.ok && r.status === 409 && /review_required/.test(JSON.stringify(r.data))) {
          const rules = JSON.stringify(d.assessment ?? d.safety ?? d.review ?? d.findings ?? d.rules ?? "").slice(0, 240);
          why = `a safety rule needs a prescriber's reason (review_required); the seed gives none, item left unauthorized ${rules}`; break;
        }
        if (!r.ok && !replayed(r)) { why = `${verb}: ${ctx.refusal(r)}`; break; }
      }
      ctx.count("prescriptions", why ? "stopped" : "authorized");
      ctx.log(`${label} (drawn: ${rx.stateAsDrawn}): ${why ?? "authorized, in the pharmacy queue"}`);
    }
  },

  async nursing(ctx) {
    const N = P.nursing;
    const policies = rowsOf((await ctx.get("wardNurse", N + "policies")).data?.policies).filter(p => p.status === "ACTIVE");
    const nurse = await ctx.s("wardNurse");
    for (const t of ctx.d.nursing.tasks) {
      const id = patientOf(ctx, t.patient), enc = ctx.encounter.get(t.patient);
      if (!id || !enc) { ctx.count("nursing", "no visit"); continue; }
      const p = policies.find(x => x.categoryCode === t.category) ?? policies[0];
      if (!p) { ctx.count("nursing", "no task policy"); ctx.log(`${t.id}: no active nursing task policy`); continue; }
      const key = ctx.k.day("task", t.id);
      const made = await ctx.post("wardNurse", N + `encounters/${enc}/tasks`, {commandId: key, patientId: id, categorySystem: p.categorySystem, categoryCode: p.categoryCode,
        categoryDisplay: p.categoryDisplay ?? p.categoryCode, description: `${t.text} (${ctx.mark})`, priority: t.priority, dueAt: ctx.at(t.due)}, key);
      const taskId = made.data?.taskId ?? made.data?.id;
      if (!taskId) { ctx.count("nursing", "refused"); ctx.log(`${t.id}: ${ctx.refusal(made)}`); continue; }
      const state = async () => { const x = (await ctx.get("wardNurse", N + "tasks/" + taskId)).data ?? {}; return x.task ?? x; };
      if (t.toWardNurse && nurse.actorId) {
        let cur = await state();
        if (cur.status === "PLANNED") {
          const a = await ctx.post("wardNurse", N + `tasks/${taskId}/assign`, {commandId: ctx.k.day("task-assign", t.id), expectedVersion: cur.version ?? 0, assigneeId: nurse.actorId}, ctx.k.day("task-assign", t.id));
          if (!a.ok && !replayed(a)) ctx.log(`${t.id}: assign ${ctx.refusal(a)} (assignment needs the nurse on a published shift)`);
          cur = await state();
        }
        if (t.accept && cur.status === "ASSIGNED") {
          const a = await ctx.post("wardNurse", N + `tasks/${taskId}/accept`, {commandId: ctx.k.day("task-accept", t.id), expectedVersion: cur.version ?? 0}, ctx.k.day("task-accept", t.id));
          if (!a.ok && !replayed(a)) ctx.log(`${t.id}: accept ${ctx.refusal(a)}`);
        }
      }
      ctx.count("nursing", "task");
    }
    for (const c of ctx.d.nursing.carePlans) {
      const id = patientOf(ctx, c.patient), enc = ctx.encounter.get(c.patient);
      if (!id || !enc) { ctx.count("nursing", "no visit"); continue; }
      const key = ctx.k.day("care-plan", c.id);
      const made = await ctx.post("wardNurse", N + `encounters/${enc}/care-plans`, {commandId: key, patientId: id, content: {title: `${c.problem} (${ctx.mark})`,
        category: {system: SYSTEMS.carePlan, code: "NURSING", display: "Nursing care plan"}, goals: [{description: c.goal}], activities: [{description: c.activities}],
        reviewDate: addDays(ctx.today, c.reviewDayOffset)}}, key);
      const planId = made.data?.planId ?? made.data?.id;
      if (!planId) { ctx.count("nursing", "refused"); ctx.log(`${c.id}: ${ctx.refusal(made)}`); continue; }
      if (c.publish) {
        const cur = (await ctx.get("carePlanPublisher", N + "care-plans/" + planId)).data ?? {};   // the author never publishes their own plan
        if (!/PUBLISHED|ACTIVE/.test(String(cur.status ?? cur.plan?.status ?? ""))) {
          const r = await ctx.post("carePlanPublisher", N + `care-plans/${planId}/publish`, {commandId: ctx.k.day("care-plan-publish", c.id), expectedVersion: cur.version ?? cur.plan?.version ?? 0}, ctx.k.day("care-plan-publish", c.id));
          if (!r.ok && !replayed(r)) ctx.log(`${c.id}: publish ${ctx.refusal(r)}`);
        }
      }
      ctx.count("nursing", "care plan");
    }
    for (const h of ctx.d.nursing.handovers) {
      const id = patientOf(ctx, h.patient), enc = ctx.encounter.get(h.patient);
      if (!id || !enc || !nurse.actorId) { ctx.count("nursing", "no visit or receiver"); continue; }
      const key = ctx.k.day("handover", h.id);
      const r = await ctx.post("handoverNurse", N + `encounters/${enc}/handovers`, {commandId: key, patientId: id, receiverId: nurse.actorId, situation: h.situation, background: h.background,
        assessment: h.assessment, recommendation: `${h.recommendation} (${ctx.mark})`}, key);
      ctx.count("nursing", r.ok || replayed(r) ? "handover" : "refused");
      if (!r.ok && !replayed(r)) ctx.log(`${h.id}: ${ctx.refusal(r)}`);
    }
    for (const w of ctx.d.nursing.woundEntries) {
      const enc = ctx.encounter.get(w.patient);
      if (!enc) { ctx.count("nursing", "no visit"); continue; }
      const key = ctx.k.day("ward-check", w.id);
      const r = await ctx.post("wardNurse", N + `encounters/${enc}/ward-check-entries`, {commandId: key, kind: "WOUND", recordedAt: ctx.past(w.time, w.dayOffset), answers: w.answers}, key);
      ctx.count("nursing", r.ok || replayed(r) ? "wound entry" : "refused");
      if (!r.ok && !replayed(r)) ctx.log(`${w.id}: ${ctx.refusal(r)}`);
    }
  },

  async billing(ctx) {
    const B = P.billing, cur = ctx.d.billing.currency;
    if (ctx.tariffHeld) { ctx.count("billing", "held"); ctx.log("held on live: the sample accounts use the sample prices (SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE)"); return; }
    if (!ctx.moneyHeld) await openShift(ctx);
    for (const a of ctx.d.billing.accounts) {
      const id = patientOf(ctx, a.patient);
      if (!id) { ctx.count("billing", "no patient"); continue; }
      const account = await ctx.post("cashier", B + "accounts", {patientRef: id, currency: cur, ...(ctx.encounter.get(a.patient) ? {encounterRef: ctx.encounter.get(a.patient)} : {}),
        ...(ctx.triageCase.get(a.patient) ? {visitRef: ctx.triageCase.get(a.patient)} : {})}, ctx.k.day("account", a.id));
      const accountId = account.data?.accountId ?? (account.status === 409 ? (await openAccount(ctx, x => x.patientRef === id && (!ctx.triageCase.get(a.patient) || x.visitRef === ctx.triageCase.get(a.patient))))?.accountId : null);
      if (!accountId) { ctx.count("billing", "refused"); ctx.log(`${a.id}: account ${ctx.refusal(account)}`); continue; }
      for (const [i, c] of a.charges.entries()) {
        const ch = await ctx.post("cashier", B + "charges", {accountId, chargeCode: c.code, quantity: c.quantity, sourceKind: "SYNTHETIC_DEMO", sourceRef: ctx.k.day("charge-source", a.id, i)}, ctx.k.day("charge", a.id, i));
        if (!ch.data?.chargeId) { ctx.log(`${a.id}: charge ${c.code} ${ctx.refusal(ch)}`); continue; }
        if (c.post !== false) { const p = await ctx.post("cashier", B + `charges/${ch.data.chargeId}/post`, {}, ctx.k.day("charge-post", a.id, i)); if (!p.ok && !replayed(p)) ctx.log(`${a.id}: post ${c.code} ${ctx.refusal(p)}`); }
      }
      if (a.deposit) {
        if (ctx.moneyHeld) { ctx.count("billing", "deposit held"); }
        else {
          const r = await ctx.post("cashier", B + `folios/${accountId}/deposits`, {amountMinor: a.deposit.amountMinor, tenderCode: a.deposit.tender, note: `${ctx.mark} sample deposit from the drawings`}, ctx.k.day("deposit", a.id));
          if (!r.ok && !replayed(r)) ctx.log(`${a.id}: deposit ${ctx.refusal(r)}`);
        }
      }
      if (a.invoice) await invoiceTo(ctx, a, accountId);
      ctx.count("billing", "account");
    }
  },

  async expenses(ctx) {
    const B = P.billing;
    if (ctx.tariffHeld) { ctx.count("expenses", "held"); ctx.log("held on live: the sample expenses use the sample ledger accounts (SEED_DRAWINGS_ALLOW_SAMPLE_TARIFF_ON_LIVE)"); return; }
    for (const e of ctx.d.billing.expenses) {
      const key = ctx.k.fixed("expense", e.id);
      const made = await ctx.post("billingOfficer", B + "expenses", {vendorName: `${e.vendorName} (${ctx.mark})`, billNumber: `${ctx.mark}-${e.refAsDrawn}`, categoryCode: e.categoryCode,
        billDate: localToUtc(ctx.tz, addDays(ctx.today, e.billDayOffset), "09:00"), dueDate: localToUtc(ctx.tz, addDays(ctx.today, e.dueDayOffset), "09:00"),
        description: `${e.description} (${ctx.mark} sample from the drawings)`, netMinor: e.netMinor, taxMinor: 0, currency: ctx.d.billing.currency}, key);
      const expenseId = made.data?.expenseId ?? made.data?.id ?? made.data?.expense?.expenseId;
      if (!expenseId) { ctx.count("expenses", "refused"); ctx.log(`${e.id}: record ${ctx.refusal(made)}`); continue; }
      const read = async () => { const x = (await ctx.get("billingOfficer", B + "expenses/" + expenseId)).data ?? {}; return x.expense ?? x; };
      if (["APPROVED", "PAID"].includes(e.state)) {
        const x = await read();
        if (String(x.status) === "DRAFT") { const r = await ctx.post("billingSupervisor", B + `expenses/${expenseId}/approve`, {expectedVersion: x.version}, ctx.k.fixed("expense-approve", e.id)); if (!r.ok && !replayed(r)) ctx.log(`${e.id}: approve ${ctx.refusal(r)}`); }
      }
      if (e.state === "PAID") {
        if (ctx.moneyHeld) ctx.count("expenses", "payment held");
        else {
          const x = await read();
          if (String(x.status) !== "PAID") { const r = await ctx.post("cashier", B + `expenses/${expenseId}/pay`, {expectedVersion: x.version, tenderCode: e.tender, paymentRef: `${ctx.mark}-${e.refAsDrawn}`}, ctx.k.fixed("expense-pay", e.id)); if (!r.ok && !replayed(r)) ctx.log(`${e.id}: pay ${ctx.refusal(r)}`); }
        }
      }
      ctx.count("expenses", e.state.toLowerCase());
    }
  },
};

// ---------------------------------------------------------------------------------------------------------------- shared steps
/**
 * The ward for a drawn admission: the drawn code if the hospital has it, else the hospital's own ward of the same kind and letter
 * ("Medical A" -> "Medical Ward 01", "Surgical A" -> "Surgical Ward 01"), else the first ward of that kind with a free bed.
 */
export function pickWard(wards, a) {
  const name = w => String(w.name ?? w.wardName ?? "");
  const exact = wards.find(w => w.ward === a.wardCode) ?? wards.find(w => name(w).toLowerCase() === String(a.wardName).toLowerCase());
  if (exact) return exact;
  const [kind, letter] = String(a.wardName).split(/\s+/);
  const n = letter && /^[A-Z]$/i.test(letter) ? String(letter.toUpperCase().charCodeAt(0) - 64).padStart(2, "0") : null;
  const same = wards.filter(w => name(w).toLowerCase().startsWith(String(kind).toLowerCase()));
  return (n && same.find(w => new RegExp(`\\b0*${Number(n)}$`).test(name(w)))) ?? same.find(w => (w.free ?? 1) > 0) ?? null;
}
/** The open billing account that matches (the service keeps one open account per patient and visit). */
async function openAccount(ctx, match) {
  const r = await ctx.get("cashier", P.billing + "accounts?status=OPEN&limit=200");
  return rowsOf(r.data).find(match) ?? null;
}
/** Stage and revision of one visit, from the patient's encounter worklist (what the ward and doctor screens read). */
async function encounterState(ctx, role, patientId, encounterId) {
  const r = await ctx.get(role, P.beds + "encounter-worklist-patient/" + patientId);
  return rowsOf(r.data).find(i => i.encounterId === encounterId) ?? null;
}
async function allergies(ctx, p, id) {
  const A = P.allergies;
  if (ctx.gatedFor(A)) return;
  const state = p.allergies?.state;
  if (state !== "HAS_ALLERGIES" && state !== "NO_KNOWN_ALLERGIES") return;
  const summary = await ctx.get("doctor", A + "summary/" + id);
  if (summary.status === 503) { ctx.gated.add("/api/allergies"); ctx.log("allergies: module not authorized here, skipped"); return; }
  const text = JSON.stringify(summary.data ?? {}).toLowerCase();
  if (state === "NO_KNOWN_ALLERGIES") {
    if (summary.ok && summary.data?.assessmentState && summary.data.assessmentState !== "NOT_ASSESSED") return;
    const key = ctx.k.fixed("nka", p.id);
    const r = await ctx.post("doctor", A + "assess/" + id, {commandId: key, kind: "NO_KNOWN_ALLERGIES", sourceType: "PATIENT"}, key);
    if (!r.ok && !replayed(r)) ctx.log(`${p.id}: no known allergies ${ctx.refusal(r)}`);
    return;
  }
  for (const [i, a] of p.allergies.items.entries()) {
    if (text.includes(a.substance.toLowerCase())) continue;
    const key = ctx.k.fixed("allergy", p.id, i);
    const r = await ctx.post("allergyRecorder", A + "record/" + id, {commandId: key, type: "allergy", verificationStatus: "unconfirmed", substance: {text: a.substance},
      sourceType: "PATIENT", category: a.category, clinicalStatus: "active"}, key);
    if (!r.ok && !replayed(r)) ctx.log(`${p.id}: allergy ${a.substance} ${ctx.refusal(r)}`);
  }
}
async function consultationPoints(ctx) {
  const r = await ctx.get("pointReader", P.triage + "consultation/points");
  return rowsOf(r.data?.points ?? r.data);
}
function pickPoint(points, wanted) {
  const [code, name] = POINT_MATCH[wanted] ?? [/^$/, /^$/];
  return points.find(p => code.test(String(p.code ?? ""))) ?? points.find(p => name.test(String(p.nameEn ?? p.name ?? "")));
}
async function openShift(ctx) {
  const B = P.billing;
  const open = await ctx.get("cashier", B + "shifts?status=OPEN");
  if (rowsOf(open.data).length) return;
  const r = await ctx.post("cashier", B + "shifts", {currency: ctx.d.billing.currency, openingFloatMinor: 0}, ctx.k.day("shift"));
  if (!r.ok && !replayed(r)) ctx.log(`cash shift: ${ctx.refusal(r)}`);
}
/** Drafts (billing officer), issues (cashier: the service refuses an issue by the drafter) and, as drawn, disputes or pays the account's invoice. */
async function invoiceTo(ctx, a, accountId) {
  const B = P.billing, want = a.invoice.state;
  if (want === "PAID" && ctx.moneyHeld) { ctx.count("billing", "payment held"); return; }
  const drafted = await ctx.post("billingOfficer", B + `accounts/${accountId}/invoices`, {}, ctx.k.day("invoice", a.id));
  const inv = drafted.data?.invoice ?? drafted.data ?? {};
  const invoiceId = inv.invoiceId;
  if (!invoiceId) { ctx.log(`${a.id}: invoice ${ctx.refusal(drafted)}`); return; }
  if (want === "DRAFT") return;
  const issued = await ctx.post("cashier", B + `invoices/${invoiceId}/issue`, {}, ctx.k.day("invoice-issue", a.id));
  if (!issued.ok && !replayed(issued)) { ctx.log(`${a.id}: issue ${ctx.refusal(issued)}`); return; }
  if (want === "DISPUTED") {
    const r = await ctx.post("billingOfficer", B + `invoices/${invoiceId}/disputes`, {reason: `${a.invoice.disputeReason} (${ctx.mark})`}, ctx.k.day("invoice-dispute", a.id));
    if (!r.ok && !replayed(r)) ctx.log(`${a.id}: dispute ${ctx.refusal(r)}`);
  }
  if (want === "PAID") {
    const total = inv.totalMinor ?? issued.data?.totalMinor;
    const r = await ctx.post("cashier", B + "payments", {invoiceId, tenderCode: a.invoice.tender ?? "CASH", amountMinor: total, receivedMinor: total, businessKey: `${ctx.mark}-DRAWINGS-${ctx.k.day("payment", a.id)}`}, ctx.k.day("payment", a.id));
    if (!r.ok && !replayed(r)) ctx.log(`${a.id}: payment ${ctx.refusal(r)}`);
  }
}
/** The registration (consultation) fee of a triage visit, so the routine call is cleared by the service's own payment check. */
async function registrationFee(ctx, t, patientId, caseId) {
  if (ctx.moneyHeld || ctx.tariffHeld) return false;
  const B = P.billing, code = ctx.d.billing.prices[0].code;
  await openShift(ctx);
  const account = await ctx.post("cashier", B + "accounts", {patientRef: patientId, visitRef: caseId, currency: ctx.d.billing.currency}, ctx.k.day("reg-fee", t.id, "account"));
  // One account per visit: an earlier run already opened it, so read it back.
  const accountId = account.data?.accountId ?? (account.status === 409 ? (await openAccount(ctx, a => a.visitRef === caseId))?.accountId : null);
  if (!accountId) { ctx.log(`${t.id}: fee account ${ctx.refusal(account)}`); return false; }
  const charge = await ctx.post("cashier", B + "charges", {accountId, chargeCode: code, quantity: 1, sourceKind: "SYNTHETIC_DEMO", sourceRef: caseId}, ctx.k.day("reg-fee", t.id, "charge"));
  if (!charge.data?.chargeId) { ctx.log(`${t.id}: fee charge ${ctx.refusal(charge)}`); return false; }
  await ctx.post("cashier", B + `charges/${charge.data.chargeId}/post`, {}, ctx.k.day("reg-fee", t.id, "post"));
  const drafted = await ctx.post("billingOfficer", B + `accounts/${accountId}/invoices`, {}, ctx.k.day("reg-fee", t.id, "invoice"));
  const inv = drafted.data?.invoice ?? drafted.data ?? {};
  if (!inv.invoiceId) { ctx.log(`${t.id}: fee invoice ${ctx.refusal(drafted)}`); return false; }
  const issued = await ctx.post("cashier", B + `invoices/${inv.invoiceId}/issue`, {}, ctx.k.day("reg-fee", t.id, "issue"));
  if (!issued.ok && !replayed(issued)) { ctx.log(`${t.id}: fee issue ${ctx.refusal(issued)}`); return false; }
  const total = inv.totalMinor ?? issued.data?.totalMinor;
  const paid = await ctx.post("cashier", B + "payments", {invoiceId: inv.invoiceId, tenderCode: "CASH", amountMinor: total, receivedMinor: total, businessKey: `${ctx.mark}-DRAWINGS-${caseId}`}, ctx.k.day("reg-fee", t.id, "payment"));
  if (!paid.ok && !replayed(paid)) { ctx.log(`${t.id}: fee payment ${ctx.refusal(paid)}`); return false; }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------- command line
async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, "").split("="); return [k, v.length ? v.join("=") : true]; }));
  if (args.help) { console.log("usage: node seed-drawings.mjs [--dry-run] [--target=demo|live] [--only=" + DOMAINS.join(",") + "] [--today=YYYY-MM-DD] (environment: see the top of this file)"); return; }
  const env = process.env;
  const file = args.data || env.SEED_DRAWINGS_DATA || fileURLToPath(new URL("../demo-data/drawings-sample.json", import.meta.url));
  const data = JSON.parse(readFileSync(file, "utf8"));
  const target = String(args.target || env.SEED_DRAWINGS_TARGET || "demo");
  if (!["demo", "live"].includes(target)) throw new Error("--target must be demo or live");
  const only = args.only ? String(args.only).split(",") : null;
  if (only) for (const d of only) if (!DOMAINS.includes(d)) throw new Error(`unknown part ${d} (parts: ${DOMAINS.join(", ")})`);
  const today = args.today || env.SEED_DRAWINGS_TODAY || null;
  const {counts} = await run({data, dryRun: Boolean(args["dry-run"]), target, env, only, today});
  const failed = Object.values(counts).reduce((n, c) => n + (c.failed ?? 0), 0);
  process.exitCode = failed ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e.message); process.exit(1); });
