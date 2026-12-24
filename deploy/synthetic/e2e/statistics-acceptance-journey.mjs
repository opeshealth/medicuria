// SYNTHETIC DEMO ONLY. Statistician acceptance test 1: ONE invented patient followed end to end through the running demo, through the web tier exactly
// as the screens do, and the statistics for today compared with a reading taken before.
//   1. read today's outpatient, triage and finance figures (statistician)
//   2. register a new patient (receptionist) and record the arrival at triage
//   3. take the registration payment in cash (cashier; the billing officer drafts the invoice)
//   4. record vital signs at triage and sign the assessment (triage nurse)
//   5. close the visit without a consultation: the patient is placed on a consultation queue and removed before any consultation starts
//   6. read the figures again and assert: +1 registration, +1 triage assessment, +0 consultations completed, the payment in the finance figures
// Nothing is written to a database directly and nothing is faked: a step the web API refuses stops the script there, naming the step and the refusal.
// Every value is invented and marked SYNTHETIC; the patient stays in the demo data afterwards (there is no delete).
// The deltas are exact, so run it while nobody else is registering, triaging or taking payments in the demo.
// Needs the demo billing base (seed-demo-registration-payments.mjs), a triage station and a consultation point (seed-demo-consultation-points.mjs).
//   node deploy/synthetic/e2e/statistics-acceptance-journey.mjs
//   exit 0: every assertion held; 1: an assertion failed; 2: stopped at a step that could not be driven through the web API
import {createHash, randomUUID} from "node:crypto";
import {signIn} from "./demo-session.mjs";

const ZONE = process.env.STAT_ZONE || "Africa/Douala";
const CUR = "XAF", REG_CODE = "SYN-DEMO-REGISTRATION";
const localDay = () => new Intl.DateTimeFormat("en-CA", {timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
const say = o => console.log(JSON.stringify(o));
const brief = d => (typeof d === "string" ? d : JSON.stringify(d ?? null)).slice(0, 220);
let failed = 0;
function check(name, pass, detail) { if (!pass) failed++; say({check: name, result: pass ? "PASS" : "FAIL", ...detail}); }
function stop(step, reason) {
  say({step, result: "STOPPED", reason});
  say({summary: "STOPPED", step, note: "This step could not be driven through the web API. Nothing after it was attempted and no figure was asserted."});
  process.exit(2);
}
/** Runs one call of a step; a refusal stops the script with the step, the persona, the status and what the service said. */
async function must(step, who, promise) {
  let r;
  try { r = await promise; } catch (e) { stop(step, `${who}: no answer (${e.message})`); }
  if (!r.ok) stop(step, `${who}: HTTP ${r.status} ${brief(r.data)}`);
  return r;
}

// ---- the figures
const AREAS = ["outpatient", "triage", "finance"];
async function reading(stat, day, label) {
  const out = {};
  for (const area of AREAS) {
    const r = await stat.get(`/api/statistics/${area}?from=${day}&to=${day}&zone=${encodeURIComponent(ZONE)}`);
    if (r.status !== 200 || !Array.isArray(r.data?.rows)) stop(`${label} reading of ${area}`, `statistician: HTTP ${r.status} ${brief(r.data)}`);
    out[area] = r.data;
  }
  return out;
}
const sameBreakdown = (a, b) => { const x = Object.keys(a ?? {}), y = Object.keys(b ?? {}); return x.length === y.length && x.every(k => String(a[k]) === String(b[k])); };
/** One figure of a reading: the decimal string, or why there is none. An absent row is reported as absent, never as zero. */
function figure(read, area, indicator, breakdown = {}) {
  const res = read[area];
  const row = res.rows.find(r => r.indicator === indicator && sameBreakdown(r.breakdown, breakdown));
  if (row) return row.status === "OBSERVED" && row.value !== null ? {state: "OBSERVED", value: String(row.value)} : {state: row.status, value: null};
  const nc = (res.notCaptured ?? []).find(n => n.key === indicator);
  return nc ? {state: "NOT_CAPTURED:" + nc.reason, value: null} : {state: "ABSENT", value: null};
}
/** after - before as an exact decimal string (both are decimal strings of the contract). */
function minus(a, b) {
  const scale = Math.max((a.split(".")[1] ?? "").length, (b.split(".")[1] ?? "").length);
  const big = s => { const [i, f = ""] = s.split("."); return BigInt(i + f.padEnd(scale, "0")); };
  const d = big(a) - big(b), neg = d < 0n, t = (neg ? -d : d).toString().padStart(scale + 1, "0");
  const text = scale ? t.slice(0, -scale) + "." + t.slice(-scale) : t;
  return (neg ? "-" : "") + (scale ? text.replace(/\.?0+$/, "") || "0" : text);
}
/**
 * Asserts the change of one figure. A figure that is not captured, missing or undefined on either side fails with that word: it is not counted as zero.
 * `absentBeforeIsZero` is for the rows a service only sends once there is something to send (an amount in a currency with no payment yet today).
 */
function delta(name, before, after, area, indicator, breakdown, expected, {absentBeforeIsZero = false} = {}) {
  const b = figure(before, area, indicator, breakdown), a = figure(after, area, indicator, breakdown);
  const b0 = b.state === "ABSENT" && absentBeforeIsZero ? "0" : b.value;
  if (b0 === null || a.value === null) { check(name, false, {indicator, breakdown, before: b.state, after: a.state, expected, reason: "the figure was not readable as a recorded number on both sides"}); return; }
  const d = minus(a.value, b0);
  check(name, minus(d, expected) === "0", {indicator, breakdown, before: b.state === "ABSENT" ? "no row (taken as 0)" : b.value, after: a.value, delta: d, expected});
}

// ---- 1. before
const day = localDay();
const stat = await signIn("analyticsviewer");
const before = await reading(stat, day, "first");
say({step: "1 reading before", result: "DONE", day, zone: ZONE});

// ---- 2. registration and arrival
const registrar = await signIn("registrar");
const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
const legalName = `Synthetic Statjourney ${stamp}`;
const reg = await must("2 register the patient", "receptionist", registrar.post("/api/registry/proxy/register", {commandId: randomUUID(), legalName, dateOfBirth: "1990-01-01",
  estimatedAgeYears: null, birthInformation: "KNOWN", language: "en", administrativeSex: "female", duplicateReviewCleared: true, identityDocumentType: "NONE"}));
const patientId = reg.data?.patientId;
if (reg.status !== 201 || typeof patientId !== "string") stop("2 register the patient", `receptionist: HTTP ${reg.status} without a new patient (${brief(reg.data)})`);
say({step: "2 register the patient", result: "DONE", patientId, legalName, note: "SYNTHETIC patient, invented name and date of birth"});
const caseId = randomUUID();
await must("2 record the arrival at triage", "receptionist", registrar.post("/api/clinical/triage/intake", {caseId, commandId: randomUUID(), patientId}));
say({step: "2 record the arrival at triage", result: "DONE", caseId});

// ---- triage commands (the screen each command belongs to: the web tier refuses a command sent from another screen)
const nurse = await signIn("triagenurse");
const SCREEN = {ARRIVAL_REASON: "M03-S02", FIRST_LOOK: "M03-S01", QUEUE_ENQUEUE: "M03-S01", PAYMENT_CHECK: "M03-S01", QUEUE_CALL: "M03-S01", ASSESSMENT_BEGIN: "M03-S03",
  ASSESSMENT_NARRATIVE: "M03-S03", OBSERVATION_RECORD: "M03-S03", ASSESSMENT_ATTEST: "M03-S03"};
async function triage(step, action, extra = {}) {
  const read = await must(step, "triage nurse (reading the case)", nurse.get(`/api/clinical/triage/${patientId}/${caseId}`));
  const revision = read.data?.case?.revision;
  if (!Number.isSafeInteger(revision)) stop(step, `triage nurse: the case could not be read (${brief(read.data)})`);
  await must(`${step}: ${action}`, "triage nurse", nurse.post(`/api/clinical/triage/commands/${patientId}/${caseId}`, {screen: SCREEN[action], commandId: randomUUID(), expectedRevision: revision, action, ...extra}));
}
const stations = (await must("3 triage station", "triage nurse", nurse.get("/api/clinical/triage/stations"))).data?.stations ?? [];
const station = stations.find(s => s.active)?.id;
if (!station) stop("3 triage station", "no active triage station in the demo");
await triage("3 before payment", "ARRIVAL_REASON", {text: "Acceptance journey of the statistics workspace (SYNTHETIC)"});
await triage("3 before payment", "FIRST_LOOK", {text: "NO_EMERGENCY_SIGNS"});
await triage("3 before payment", "QUEUE_ENQUEUE", {reference: station});
say({step: "3 triage queue", result: "DONE"});

// ---- 3. the registration payment, as the real roles: the cashier opens the account, adds and posts the charge and takes the payment; the billing officer
// drafts the invoice and the cashier issues it (the service refuses an issue by the person who drafted it).
const cashier = await signIn("cashier"), billing = await signIn("billing");
const M19 = "/api/billing-and-cashier/proxy/";
const key = (...p) => { const h = createHash("sha256").update(p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const pay = (name, who, session, path, body) => must("3 payment: " + name, who, session.post(M19 + path, body, {"idempotency-key": key(name, session.persona, caseId)}));
const shifts = await must("3 payment: cash shift", "cashier", cashier.get(M19 + "shifts?status=OPEN"));
if (!(Array.isArray(shifts.data) && shifts.data.length)) await must("3 payment: open a cash shift", "cashier", cashier.post(M19 + "shifts", {currency: CUR, openingFloatMinor: 0}));
const account = (await pay("account", "cashier", cashier, "accounts", {patientRef: patientId, visitRef: caseId, currency: CUR})).data;
const charge = (await pay("charge", "cashier", cashier, "charges", {accountId: account.accountId, chargeCode: REG_CODE, quantity: 1, sourceKind: "SYNTHETIC_DEMO", sourceRef: caseId})).data;
await pay("post the charge", "cashier", cashier, `charges/${charge.chargeId}/post`, {});
const invoice = (await pay("draft the invoice", "billing officer", billing, `accounts/${account.accountId}/invoices`, {})).data;
await pay("issue the invoice", "cashier", cashier, `invoices/${invoice.invoiceId}/issue`, {});
const totalMinor = invoice.totalMinor;
if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) stop("3 payment: invoice total", `the invoice has no positive total (${brief(invoice)})`);
const payment = (await pay("take the payment", "cashier", cashier, "payments", {invoiceId: invoice.invoiceId, tenderCode: "CASH", amountMinor: totalMinor, receivedMinor: totalMinor, businessKey: "SYN-STAT-JOURNEY-" + caseId})).data;
say({step: "3 payment", result: "DONE", invoiceId: invoice.invoiceId, amountMinor: totalMinor, currency: CUR, tender: "CASH", paymentStatus: payment?.status ?? null});

// ---- 4. vital signs and the signed assessment
await triage("4 triage", "PAYMENT_CHECK");
await triage("4 triage", "QUEUE_CALL");
await triage("4 triage", "ASSESSMENT_BEGIN");
await triage("4 triage", "ASSESSMENT_NARRATIVE", {text: "Presenting complaint: none, acceptance journey (SYNTHETIC demo)"});
const VITALS = [["BODY_TEMPERATURE", "°C", "36.8"], ["HEART_RATE", "/min", "76"], ["BP_SYSTOLIC", "mmHg", "122"], ["BP_DIASTOLIC", "mmHg", "78"], ["RESPIRATORY_RATE", "/min", "16"], ["SPO2_ROOM_AIR", "%", "98"], ["PAIN_SCORE", "/10", "0"]];
for (const [code, unit, value] of VITALS) await triage("4 triage vital signs", "OBSERVATION_RECORD", {observation: {id: randomUUID(), code, value, unit, takenAt: new Date().toISOString()}});
await triage("4 triage", "ASSESSMENT_ATTEST");
say({step: "4 vital signs recorded and assessment signed", result: "DONE", vitals: VITALS.length, note: "invented values, not clinical observations"});

// ---- 5. close the visit without a consultation. In this software a visit is one consultation queue entry; a triage case can only be closed after a
// handover, and that command is not offered by the web tier. So the patient is queued at a consultation point and removed before a consultation starts.
const Q = "/api/clinical/triage/consultation/";
let points = await nurse.get(Q + "points");
if (!points.ok) points = await must("5 consultation points", "facility administrator", (await signIn("orgeditor")).get(Q + "points"));
const active = (points.data?.points ?? []).filter(p => p.active !== false);
const point = active.find(p => p.code === "GENERAL_CONSULT_1") ?? active[0];
if (!point) stop("5 consultation points", "the demo has no active consultation point (run seed-demo-consultation-points.mjs)");
const queued = await must("5 place the patient on the consultation queue", "triage nurse", nurse.post(Q + "queue", {patientId, source: "TRIAGE", pointId: point.pointId, triageCaseId: caseId}));
if (queued.status === 202 || !queued.data?.entryId) stop("5 place the patient on the consultation queue", `the service holds the patient back (state ${queued.data?.state ?? "unknown"}), so there is no visit to close`);
const entryId = queued.data.entryId;
const live = await must("5 read the consultation queue", "triage nurse", nurse.get(Q + "queue?pointId=" + point.pointId));
const entry = (live.data?.entries ?? []).find(e => e.entryId === entryId);
if (!entry) stop("5 read the consultation queue", "the new queue entry is not visible to the triage nurse, so it cannot be closed with its revision");
const removed = await must("5 remove the visit before a consultation", "triage nurse", nurse.post(Q + "queue/" + entryId, {action: "REMOVE", expectedRevision: entry.revision,
  reason: "SYNTHETIC acceptance journey: visit closed without a consultation"}));
if (removed.data?.state !== "REMOVED") stop("5 remove the visit before a consultation", `the entry is ${removed.data?.state ?? "in an unknown state"}, not removed`);
say({step: "5 visit closed without a consultation", result: "DONE", point: point.code, entryState: removed.data.state});

// ---- 6. after, and the assertions
const after = await reading(stat, day, "second");
if (localDay() !== day) say({note: "The local day changed while the journey ran; today's figures no longer cover every step, so the assertions below may fail for that reason alone."});
delta("registration: +1 patient registered", before, after, "outpatient", "outpatient.registrations", {}, "1");
delta("registration: +1 triage arrival", before, after, "triage", "triage.arrivals", {}, "1");
delta("triage: +1 assessment started", before, after, "triage", "triage.assessments_started", {}, "1");
delta("triage: +1 assessment signed", before, after, "triage", "triage.assessments_completed", {}, "1");
delta("consultations: +0 completed", before, after, "outpatient", "outpatient.consultations_completed", {}, "0");
delta("consultations: +0 started", before, after, "outpatient", "outpatient.consultations_started", {}, "0");
delta("visit: +1 queued at a consultation point", before, after, "outpatient", "outpatient.visits_queued", {}, "1");
delta("visit: +1 removed before a consultation started", before, after, "outpatient", "outpatient.removed_before_consultation", {}, "1");
delta("finance: +1 payment confirmed", before, after, "finance", "finance.payments_confirmed", {}, "1");
delta("finance: +1 invoice issued", before, after, "finance", "finance.invoices_issued", {}, "1");
// The amount is reported in whole currency units; the minor-unit digits are the facility's own (XAF has none). They are read from the figures themselves:
// the change must be the payment at one of the digit counts a currency can have, and it is printed with the count that matched.
{
  const by = {currency: CUR};
  const b = figure(before, "finance", "finance.collected_amount", by), a = figure(after, "finance", "finance.collected_amount", by);
  const b0 = b.state === "ABSENT" ? "0" : b.value;
  if (b0 === null || a.value === null) check("finance: the payment is in the amount collected", false, {before: b.state, after: a.state, reason: "the amount collected was not readable as a recorded number on both sides"});
  else {
    const d = minus(a.value, b0);
    const digits = [0, 1, 2, 3].find(n => { const s = String(totalMinor).padStart(n + 1, "0"); return minus(d, n ? s.slice(0, -n) + "." + s.slice(-n) : s) === "0"; });
    check("finance: the payment is in the amount collected", digits !== undefined, {indicator: "finance.collected_amount", breakdown: by, before: b.state === "ABSENT" ? "no row (taken as 0)" : b.value, after: a.value, delta: d, paidMinor: totalMinor, minorDigits: digits ?? null});
    const cash = {currency: CUR, category: "CASH"};
    const cb = figure(before, "finance", "finance.collected_amount", cash), ca = figure(after, "finance", "finance.collected_amount", cash);
    const cb0 = cb.state === "ABSENT" ? "0" : cb.value;
    check("finance: the payment is in the cash collected", cb0 !== null && ca.value !== null && minus(minus(ca.value, cb0), d) === "0",
      {indicator: "finance.collected_amount", breakdown: cash, before: cb.state === "ABSENT" ? "no row (taken as 0)" : cb.value, after: ca.value ?? ca.state, expectedDelta: d});
  }
}
say({summary: failed ? "FAILED" : "ALL PASSED", failed, patientId, caseId, day, note: "SYNTHETIC patient left in the demo data"});
process.exit(failed ? 1 : 0);
